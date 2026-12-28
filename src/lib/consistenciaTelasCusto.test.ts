import { describe, it, expect } from 'vitest'
import { calcularMargemContribuicao } from './margemContribuicaoCalculo'
import { calcularPontoEquilibrio } from './pontoEquilibrioCalculo'
import { auditarClassificacaoDre } from './auditoriaClassificacao'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/**
 * Consistência entre as telas (28/12/2026): Ponto de Equilíbrio, Margem de
 * Contribuição e Despesas Variáveis partem da mesma matriz da DRE Gerencial.
 * Quando o custo do produto está classificado como "Despesa Fixa", as três
 * precisam reagir do mesmo jeito — senão o usuário vê números diferentes para a
 * mesma empresa no mesmo mês e perde a confiança no sistema.
 */

function conta(
  id: string,
  nome: string,
  classificacao: ContaRecord['classificacao_dre'],
  tipo: ContaRecord['tipo'] = 'Despesa',
): ContaRecord {
  return {
    id,
    collectionId: 'contas',
    collectionName: 'contas',
    user: 'u-1',
    nome,
    tipo,
    classificacao_dre: classificacao,
    created: '',
  }
}

function plano(c: ContaRecord): PlanoContaRecord {
  return {
    id: `p-${c.id}`,
    collectionId: 'plano_contas',
    collectionName: 'plano_contas',
    user: 'u-1',
    conta: c.id,
    centro: 'cc-1',
    created: '',
  }
}

function lanc(contaId: string, data: string, valor: number): LancamentoRecord {
  return {
    id: `l-${contaId}-${data}`,
    collectionId: 'lancamentos',
    collectionName: 'lancamentos',
    empresa: 'emp-1',
    plano_conta: `p-${contaId}`,
    data,
    valor,
    user: 'u-1',
    created: '',
  }
}

const receita = conta('c-rec', 'Receita de Vendas', 'Receita', 'Receita')
const cmvComoFixa = conta('c-cmv', 'CMV - Custo das Mercadorias Vendidas', 'Despesa Fixa')
const aluguel = conta('c-alug', 'Aluguel', 'Despesa Fixa')
const comissao = conta('c-com', 'Comissão de vendas', 'Despesa Variável')
const juros = conta('c-jur', 'Juros sobre empréstimo', 'Despesa Fixa')

const contas = [receita, cmvComoFixa, aluguel, comissao, juros]
const planos = contas.map(plano)

// Receita 100.000 · CMV 60.000 (como Fixa) · aluguel 10.000 · comissão 5.000 · juros 2.000
const lancamentos = [
  lanc('c-rec', '2026-05-05', 100000),
  lanc('c-cmv', '2026-05-10', 60000),
  lanc('c-alug', '2026-05-15', 10000),
  lanc('c-com', '2026-05-20', 5000),
  lanc('c-jur', '2026-05-25', 2000),
]

describe('consistência do custo entre Ponto de Equilíbrio e Margem de Contribuição', () => {
  it('as duas telas chegam à mesma margem de contribuição', () => {
    const pe = calcularPontoEquilibrio({
      lancamentos,
      contas,
      planoContas: planos,
      anoAtual: 2026,
    })
    const mc = calcularMargemContribuicao({
      lancamentos,
      contas,
      planoContas: planos,
      anoAtual: 2026,
    })

    const mesPe = pe.anoAtivo!.meses[4] // maio
    const mesMc = mc.anoAtivo!.meses[4]

    // Custo 60.000 + comissão 5.000 = 65.000 de variável; aluguel 10.000 fixo.
    expect(mesPe.margemValor).toBe(35000)
    expect(mesMc.margemValor).toBe(35000)
    expect(mesPe.margemValor).toBe(mesMc.margemValor)
    expect(mesPe.margemPercentual).toBeCloseTo(mesMc.margemPercentual!, 6)
    expect(mesPe.receita).toBe(mesMc.receita)

    // As duas apontam a mesma conta de custo fora de lugar.
    expect(pe.custosRealocados).toContain('CMV - Custo das Mercadorias Vendidas')
    expect(mc.custosRealocados).toContain('CMV - Custo das Mercadorias Vendidas')
  })
})

describe('auditoria da classificação', () => {
  it('aponta custo na fixa, financeira fora do grupo e receita no grupo certo', () => {
    const r = auditarClassificacaoDre(contas, { 'c-cmv': 60000, 'c-jur': 2000 })

    const nomes = r.achados.map((a) => a.nome)
    expect(nomes).toContain('CMV - Custo das Mercadorias Vendidas')
    expect(nomes).toContain('Juros sobre empréstimo')
    // Aluguel está certo como Despesa Fixa: não pode aparecer.
    expect(nomes).not.toContain('Aluguel')
    // Comissão já está em Despesa Variável: não pode aparecer.
    expect(nomes).not.toContain('Comissão de vendas')

    const cmv = r.achados.find((a) => a.nome.startsWith('CMV'))!
    expect(cmv.classificacaoSugerida).toBe('Despesa Variável')
    expect(cmv.tipo).toBe('custo_como_fixa')
    expect(cmv.valorNoPeriodo).toBe(60000)

    const j = r.achados.find((a) => a.nome.includes('Juros'))!
    expect(j.classificacaoSugerida).toBe('Despesa Financeira')
    expect(j.tipo).toBe('financeira_fora_do_grupo')

    // Maior impacto primeiro.
    expect(r.achados[0].valorNoPeriodo).toBeGreaterThanOrEqual(r.achados[1].valorNoPeriodo)
    expect(r.valorTotalAfetado).toBe(62000)
  })

  it('plano de contas bem classificado não gera nenhum achado', () => {
    const contasOk = [
      conta('c1', 'Receita de Vendas', 'Receita', 'Receita'),
      conta('c2', 'CMV', 'Despesa Variável'),
      conta('c3', 'Aluguel', 'Despesa Fixa'),
      conta('c4', 'Juros sobre empréstimo', 'Despesa Financeira'),
      conta('c5', 'Rendimento de aplicação', 'Receita Financeira', 'Receita'),
    ]
    const r = auditarClassificacaoDre(contasOk)
    expect(r.temProblema).toBe(false)
    expect(r.achados).toHaveLength(0)
  })

  it('ignora conta escondida dos relatórios', () => {
    const escondida = {
      ...conta('c9', 'CMV - Custo das Mercadorias Vendidas', 'Despesa Fixa'),
      nao_exibir_em_nada: true,
    }
    const r = auditarClassificacaoDre([escondida])
    expect(r.achados).toHaveLength(0)
  })
})
