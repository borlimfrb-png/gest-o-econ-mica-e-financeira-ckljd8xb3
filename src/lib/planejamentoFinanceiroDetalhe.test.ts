import { describe, expect, it } from 'vitest'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { premissasPadrao, projetar, type HistoricoAno } from './planejamentoFinanceiroCalculo'
import {
  calcularDetalhePorConta,
  calcularDreProjecao,
  calcularFluxoCaixaProjecao,
} from './planejamentoFinanceiroDetalhe'

const EMPRESA = 'emp1'
const USER = 'u1'

let seq = 0
function lanc(
  planoContaId: string,
  data: string,
  valor: number,
  extra?: Partial<LancamentoRecord>,
): LancamentoRecord {
  seq += 1
  return {
    id: `l${seq}`,
    collectionId: 'lancamentos',
    collectionName: 'lancamentos',
    empresa: EMPRESA,
    plano_conta: planoContaId,
    data,
    valor,
    user: USER,
    ...extra,
  } as unknown as LancamentoRecord
}

function conta(id: string, nome: string): ContaRecord {
  return { id, collectionId: 'contas', collectionName: 'contas', nome } as unknown as ContaRecord
}

function planoConta(id: string, tipo: string, contaId: string): PlanoContaRecord {
  return {
    id,
    collectionId: 'plano_contas',
    collectionName: 'plano_contas',
    conta: contaId,
    tipo,
  } as unknown as PlanoContaRecord
}

// 2 receitas, 2 fixas, 1 variável — pesos desiguais para validar o rateio.
const contas = [
  conta('c1', 'Vendas Loja'),
  conta('c2', 'Vendas Online'),
  conta('c3', 'Aluguel'),
  conta('c4', 'Folha'),
  conta('c5', 'Comissões'),
]
const plano = [
  planoConta('p1', 'Receita', 'c1'),
  planoConta('p2', 'Receita', 'c2'),
  planoConta('p3', 'Despesa Fixa', 'c3'),
  planoConta('p4', 'Despesa Fixa', 'c4'),
  planoConta('p5', 'Despesa Variável', 'c5'),
]

function lancamentosAnoBase(): LancamentoRecord[] {
  // 2025: receita mensal 100 (60 loja / 40 online), fixas 50 (30 aluguel /
  // 20 folha), variável 10 → resultado 40/mês.
  const l: LancamentoRecord[] = []
  for (let m = 1; m <= 12; m += 1) {
    const data = `2025-${String(m).padStart(2, '0')}-10`
    l.push(
      lanc('p1', data, 60),
      lanc('p2', data, 40),
      lanc('p3', data, 30),
      lanc('p4', data, 20),
      lanc('p5', data, 10),
    )
  }
  return l
}

function historicoFake(): HistoricoAno {
  return {
    ano: 2025,
    meses: [],
    receitaTotal: 1_200,
    despesasFixasTotal: 600,
    despesasVariaveisTotal: 120,
    resultadoTotal: 480,
    pontoEquilibrioMedio: null,
    margemContribuicaoMediaPct: null,
    crescimentoReceitaSugerido: 0,
    percVariaveisHistorico: 10,
    temDados: true,
  }
}

function projecaoFake(): ReturnType<typeof projetar> {
  const historico = historicoFake()
  return projetar(historico, premissasPadrao(historico), {})
}

describe('calcularDetalhePorConta', () => {
  it('rateia a projeção agregada entre as contas na proporção do histórico real', () => {
    const detalhe = calcularDetalhePorConta(
      historicoFake(),
      projecaoFake(),
      lancamentosAnoBase(),
      contas,
      plano,
    )

    const receita = detalhe.blocos.find((b) => b.classificacao === 'Receita')
    expect(receita).toBeDefined()
    // 60/40 de peso entre as duas contas de receita
    const loja = receita!.contas.find((c) => c.contaId === 'c1')
    const online = receita!.contas.find((c) => c.contaId === 'c2')
    const agregadoJan = projecaoFake().meses[0].receita
    expect(loja!.valoresPorMes[0]).toBeCloseTo(agregadoJan * 0.6, 6)
    expect(online!.valoresPorMes[0]).toBeCloseTo(agregadoJan * 0.4, 6)

    // Soma das contas = agregado projetado do grupo, mês a mês
    for (let i = 0; i < 12; i += 1) {
      expect(receita!.valoresPorMes[i]).toBeCloseTo(projecaoFake().meses[i].receita, 6)
    }

    // Fixas 30/20 → pesos 60%/40% dentro do bloco
    const fixas = detalhe.blocos.find((b) => b.classificacao === 'Despesa Fixa')
    const aluguel = fixas!.contas.find((c) => c.contaId === 'c3')
    expect(aluguel!.valoresPorMes[5]).toBeCloseTo(projecaoFake().meses[5].despesasFixas * 0.6, 6)

    // Total da linha = soma dos meses
    expect(loja!.total).toBeCloseTo(
      loja!.valoresPorMes.reduce((s, v) => s + v, 0),
      6,
    )
  })

  it('conferência por mês fecha com a projeção agregada (receita+fixas+variáveis, sem investimentos)', () => {
    const detalhe = calcularDetalhePorConta(
      historicoFake(),
      projecaoFake(),
      lancamentosAnoBase(),
      contas,
      plano,
    )
    for (let i = 0; i < 12; i += 1) {
      const esperado =
        projecaoFake().meses[i].receita +
        projecaoFake().meses[i].despesasFixas +
        projecaoFake().meses[i].despesasVariaveis
      expect(detalhe.conferenciaPorMes[i]).toBeCloseTo(esperado, 6)
    }
  })

  it('contas sem histórico no grupo ficam fora do rateio', () => {
    const contasComNova = [...contas, conta('c9', 'Vendas Novas')]
    const planoComNova = [...plano, planoConta('p9', 'Receita', 'c9')]
    const detalhe = calcularDetalhePorConta(
      historicoFake(),
      projecaoFake(),
      lancamentosAnoBase(),
      contasComNova,
      planoComNova,
    )
    const receita = detalhe.blocos.find((b) => b.classificacao === 'Receita')
    expect(receita!.contas.find((c) => c.contaId === 'c9')).toBeUndefined()
    // E o bloco continua fechando com o agregado
    for (let i = 0; i < 12; i += 1) {
      expect(receita!.valoresPorMes[i]).toBeCloseTo(projecaoFake().meses[i].receita, 6)
    }
  })

  it('recalcula com outro cenário (outra projeção muda o detalhe)', () => {
    const historico = historicoFake()
    const p1 = premissasPadrao(historico)
    const projA = projetar(historico, p1, {})
    const p2 = { ...p1, crescimentoReceitaPct: 12, reajusteFixasPct: 3 }
    const projB = projetar(historico, p2, {})
    expect(projB.meses[0].receita).not.toBeCloseTo(projA.meses[0].receita, 2)

    const detalheA = calcularDetalhePorConta(historico, projA, lancamentosAnoBase(), contas, plano)
    const detalheB = calcularDetalhePorConta(historico, projB, lancamentosAnoBase(), contas, plano)
    const lojaA = detalheA.blocos
      .find((b) => b.classificacao === 'Receita')!
      .contas.find((c) => c.contaId === 'c1')!
    const lojaB = detalheB.blocos
      .find((b) => b.classificacao === 'Receita')!
      .contas.find((c) => c.contaId === 'c1')!
    expect(lojaB.valoresPorMes[0]).toBeGreaterThan(lojaA.valoresPorMes[0])
  })
})

describe('calcularDreProjecao', () => {
  it('linha de resultado fecha com resultado projetado do motor agregado', () => {
    const proj = projecaoFake()
    const detalhe = calcularDetalhePorConta(
      historicoFake(),
      proj,
      lancamentosAnoBase(),
      contas,
      plano,
    )
    const dre = calcularDreProjecao(detalhe, proj)
    for (let i = 0; i < 12; i += 1) {
      expect(dre.resultado.valoresPorMes[i]).toBeCloseTo(proj.meses[i].resultado, 6)
    }
    expect(dre.resultado.total).toBeCloseTo(proj.resultadoTotal, 6)
    // Grupos na ordem oficial e com sinal correto
    expect(dre.linhas.map((l) => l.sinal)).toEqual([1, -1, -1])
  })
})

describe('calcularFluxoCaixaProjecao', () => {
  it('entradas/saídas/saldo/acumulado coerentes com a projeção agregada', () => {
    const proj = projecaoFake()
    const detalhe = calcularDetalhePorConta(
      historicoFake(),
      proj,
      lancamentosAnoBase(),
      contas,
      plano,
    )
    const fc = calcularFluxoCaixaProjecao(
      detalhe,
      proj,
      proj.meses[0].caixaAcumulado - proj.meses[0].resultado,
    )

    for (let i = 0; i < 12; i += 1) {
      const m = fc.meses[i]
      expect(m.entradas).toBeCloseTo(proj.meses[i].receita, 6)
      expect(m.saidas).toBeCloseTo(
        proj.meses[i].despesasFixas + proj.meses[i].despesasVariaveis + proj.meses[i].investimentos,
        6,
      )
      expect(m.saldoMes).toBeCloseTo(proj.meses[i].resultado, 6)
      expect(m.saldoAcumulado).toBeCloseTo(proj.meses[i].caixaAcumulado, 6)
    }
    expect(fc.saldoFinal).toBeCloseTo(proj.caixaFinal, 6)
  })
})
