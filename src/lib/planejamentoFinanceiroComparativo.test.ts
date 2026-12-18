import { describe, expect, it } from 'vitest'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { premissasPadrao, projetar, type HistoricoAno } from './planejamentoFinanceiroCalculo'
import {
  TOLERANCIA_AMBAR,
  TOLERANCIA_VERDE,
  calcularComparativo,
  calcularRealizadoAno,
} from './planejamentoFinanceiroComparativo'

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

const CONTA: ContaRecord = {
  id: 'c1',
  collectionId: 'contas',
  collectionName: 'contas',
  nome: 'Conta Teste',
} as unknown as ContaRecord

function planoConta(id: string, tipo: string, contaId = 'c1'): PlanoContaRecord {
  return {
    id,
    collectionId: 'plano_contas',
    collectionName: 'plano_contas',
    conta: contaId,
    tipo,
  } as unknown as PlanoContaRecord
}

const pReceita = planoConta('p1', 'Receita')
const pFixa = planoConta('p2', 'Despesa Fixa')
const pVar = planoConta('p3', 'Despesa Variável')

function historicoFake(): HistoricoAno {
  return {
    ano: 2025,
    meses: [],
    receitaTotal: 1_200_000,
    despesasFixasTotal: 720_000,
    despesasVariaveisTotal: 240_000,
    resultadoTotal: 240_000,
    pontoEquilibrioMedio: null,
    margemContribuicaoMediaPct: null,
    crescimentoReceitaSugerido: 0,
    percVariaveisHistorico: 20,
    temDados: true,
  }
}

describe('calcularRealizadoAno', () => {
  it('agrega receita/fixas/variáveis por mês a partir da matriz DRE', () => {
    const lancamentos = [
      lanc('p1', '2026-01-10', 150_000),
      lanc('p2', '2026-02-15', 70_000),
      lanc('p3', '2026-01-20', 25_000),
    ]
    const realizado = calcularRealizadoAno(lancamentos, [CONTA], [pReceita, pFixa, pVar], 2026)
    expect(realizado.get('2026-01')).toEqual({
      receita: 150_000,
      despesasFixas: 0,
      despesasVariaveis: 25_000,
    })
    expect(realizado.get('2026-02')).toEqual({
      receita: 0,
      despesasFixas: 70_000,
      despesasVariaveis: 0,
    })
    expect(realizado.has('2026-03')).toBe(false)
  })

  it('ignora lançamentos estornados e de outro ano', () => {
    const lancamentos = [
      lanc('p1', '2026-01-10', 90_000),
      lanc('p1', '2026-01-11', 40_000, { estornado: true }),
      lanc('p1', '2025-01-10', 999_000),
    ]
    const realizado = calcularRealizadoAno(lancamentos, [CONTA], [pReceita], 2026)
    expect(realizado.get('2026-01')?.receita).toBe(90_000)
  })
})

describe('calcularComparativo', () => {
  const hist = historicoFake()
  const premissas = premissasPadrao(hist)
  const projecao = projetar(hist, premissas, {})
  const saldoInicial = premissas.saldoInicialCaixa
  const HOJE = new Date(2026, 6, 15)

  const realizado = new Map([
    [
      '2026-01',
      {
        receita: projecao.meses[0].receita * 0.96,
        despesasFixas: projecao.meses[0].despesasFixas * 1.02,
        despesasVariaveis: projecao.meses[0].despesasVariaveis,
      },
    ],
    [
      '2026-02',
      {
        receita: projecao.meses[1].receita * 1.2,
        despesasFixas: projecao.meses[1].despesasFixas,
        despesasVariaveis: projecao.meses[1].despesasVariaveis,
      },
    ],
    [
      '2026-03',
      {
        receita: projecao.meses[2].receita * 1.4,
        despesasFixas: projecao.meses[2].despesasFixas * 1.1,
        despesasVariaveis: projecao.meses[2].despesasVariaveis,
      },
    ],
  ])

  it('limite do semáforo: receita −4% (verde), +20% (vermelho), +40% com fixas +10% (vermelho)', () => {
    expect(TOLERANCIA_VERDE).toBe(5)
    expect(TOLERANCIA_AMBAR).toBe(15)
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    expect(comp.meses[0].nivel).toBe('verde')
    expect(comp.meses[1].nivel).toBe('vermelho')
    expect(comp.meses[2].nivel).toBe('vermelho')
  })

  it('mês futuro sem realizado → null e marcado futuro', () => {
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    expect(comp.meses[6].futuro).toBe(true)
    expect(comp.meses[6].realizado.receita).toBeNull()
    expect(comp.meses[6].diferenca.receita).toBeNull()
    expect(comp.meses[6].desvioPct.receita).toBeNull()
  })

  it('mês passado sem movimento → null (não zero)', () => {
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    expect(comp.meses[4].futuro).toBe(false)
    expect(comp.meses[4].realizado.receita).toBeNull()
  })

  it('diferença = realizado − planejado; desvio % coerente', () => {
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    const m0 = comp.meses[0]
    expect(m0.diferenca.receita).toBeCloseTo(m0.realizado.receita! - m0.planejado.receita, 6)
    const esperado =
      ((m0.realizado.receita! - m0.planejado.receita) / Math.abs(m0.planejado.receita)) * 100
    expect(m0.desvioPct.receita).toBeCloseTo(esperado, 6)
  })

  it('caixa acumulado realizado = saldo inicial + resultado acumulado dos meses com movimento', () => {
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    const r1 = realizado.get('2026-01')!
    const r2 = realizado.get('2026-02')!
    const res1 = r1.receita - r1.despesasFixas - r1.despesasVariaveis
    const res2 = r2.receita - r2.despesasFixas - r2.despesasVariaveis
    const esperado = saldoInicial + res1 + res2
    expect(comp.meses[1].realizado.caixaAcumulado).toBeCloseTo(esperado, 6)
  })

  it('sem nenhum realizado → temRealizado false e totais nulos', () => {
    const comp = calcularComparativo(2026, projecao.meses, new Map(), saldoInicial, HOJE)
    expect(comp.temRealizado).toBe(false)
    expect(comp.mesesComRealizado).toBe(0)
    expect(comp.totais.realizado.receita).toBeNull()
  })

  it('totais: realizado soma só meses com movimento; caixa total = último mês realizado', () => {
    const comp = calcularComparativo(2026, projecao.meses, realizado, saldoInicial, HOJE)
    const mesesComp = comp.meses.filter((m) => m.realizado.receita !== null)
    const somaReal = mesesComp.reduce((s, m) => s + (m.realizado.receita as number), 0)
    expect(comp.totais.realizado.receita).toBeCloseTo(somaReal, 6)
    expect(comp.totais.desvioPct.receita).not.toBeNull()
    const ultimo = comp.meses.filter((m) => m.realizado.caixaAcumulado !== null).at(-1)
    expect(comp.totais.realizado.caixaAcumulado).toBeCloseTo(ultimo!.realizado.caixaAcumulado!, 6)
  })

  it('override de premissa muda o planejado sem tocar o realizado', () => {
    const overrides = { '0': { receita: projecao.meses[0].receita * 2 } }
    const projecao2 = projetar(hist, premissas, overrides)
    const realFixo = realizado.get('2026-01')!.receita
    const comp = calcularComparativo(2026, projecao2.meses, realizado, saldoInicial, HOJE)
    expect(comp.meses[0].planejado.receita).toBeCloseTo(projecao.meses[0].receita * 2, 6)
    expect(comp.meses[0].realizado.receita).toBeCloseTo(realFixo, 6)
  })

  it('amostra coerente da projeção de 12 meses', () => {
    expect(projecao.meses).toHaveLength(12)
    expect(projecao.receitaTotal).toBeGreaterThan(0)
  })
})
