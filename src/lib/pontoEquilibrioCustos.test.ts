import { describe, it, expect } from 'vitest'
import { contaEhCustoForaDeLugar, tipoDeCustoPeloNome } from './custosGerenciais'
import { calcularPontoEquilibrio } from './pontoEquilibrioCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/**
 * Regressão de 28/12/2026: o Ponto de Equilíbrio lia a matriz da DRE Gerencial e
 * tratava como custo variável só o que estava no grupo "Despesa Variável". Com o
 * custo do produto classificado como "Despesa Fixa" — comum em plano de contas
 * importado —, a margem de contribuição virava a receita inteira (MC% = 100%) e o
 * ponto de equilíbrio saía igual ao custo fixo, com margem de segurança sempre
 * positiva. Os testes abaixo travam a correção.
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

function lancamento(contaId: string, data: string, valor: number): LancamentoRecord {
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

describe('custosGerenciais', () => {
  it('reconhece custo do produto pelo nome', () => {
    expect(tipoDeCustoPeloNome('CMV - Custo das Mercadorias Vendidas')).toBe('custo')
    expect(tipoDeCustoPeloNome('Matéria-prima consumida')).toBe('custo')
    expect(tipoDeCustoPeloNome('Insumos de produção')).toBe('custo')
  })

  it('reconhece despesa variável de venda pelo nome', () => {
    expect(tipoDeCustoPeloNome('Comissão de vendas')).toBe('despesa_variavel')
    expect(tipoDeCustoPeloNome('Frete sobre vendas')).toBe('despesa_variavel')
    expect(tipoDeCustoPeloNome('ICMS sobre vendas')).toBe('despesa_variavel')
  })

  it('conta de custo classificada como Despesa Fixa é custo fora de lugar', () => {
    expect(contaEhCustoForaDeLugar('CMV - Custo das Mercadorias Vendidas')).toBe(true)
    expect(contaEhCustoForaDeLugar('Custo dos Serviços Prestados')).toBe(true)
    // Aluguel e salário não são custo de produto
    expect(contaEhCustoForaDeLugar('Aluguel')).toBe(false)
    expect(contaEhCustoForaDeLugar('Salários')).toBe(false)
    // Frete é despesa variável de venda, não custo fora de lugar
    expect(contaEhCustoForaDeLugar('Frete sobre vendas')).toBe(false)
  })
})

describe('calcularPontoEquilibrio — custo no lugar certo', () => {
  const receita = conta('c-rec', 'Receita de Vendas', 'Receita', 'Receita')
  const aluguel = conta('c-alug', 'Aluguel', 'Despesa Fixa')
  const cmvComoFixa = conta('c-cmv', 'CMV - Custo das Mercadorias Vendidas', 'Despesa Fixa')
  const comissao = conta('c-com', 'Comissão de vendas', 'Despesa Variável')

  const contas = [receita, aluguel, cmvComoFixa, comissao]
  const planos = contas.map(plano)

  it('custo classificado como Despesa Fixa entra como custo variável e mantém a MC correta', () => {
    // Receita 100.000; CMV 60.000 (classificado como FIXA por engano); aluguel 10.000;
    // comissão 5.000.
    // Antes: MC = 100.000 − 5.000 = 95.000 (95%) e PE = 70.000/0,95 = 73.684.
    // Agora: MC = 100.000 − 65.000 = 35.000 (35%) e PE = 10.000/0,35 = 28.571,43.
    const lancamentos = [
      lancamento('c-rec', '2026-03-05', 100000),
      lancamento('c-cmv', '2026-03-10', 60000),
      lancamento('c-alug', '2026-03-15', 10000),
      lancamento('c-com', '2026-03-20', 5000),
    ]

    const r = calcularPontoEquilibrio({
      lancamentos,
      contas,
      planoContas: planos,
      anoAtual: 2026,
    })

    const marco = r.anoAtivo!.meses[2]
    expect(marco.receita).toBe(100000)
    expect(marco.custosProduto).toBe(60000)
    expect(marco.despesasVariaveisVenda).toBe(5000)
    expect(marco.despesasVariaveis).toBe(65000)
    expect(marco.despesasFixas).toBe(10000)
    expect(marco.margemValor).toBe(35000)
    expect(marco.margemPercentual).toBeCloseTo(35, 6)
    expect(marco.pontoEquilibrio).toBeCloseTo(10000 / 0.35, 4)
    expect(marco.resultado).toBe(25000)
    expect(marco.posicao).toBe('acima')

    // A tela precisa saber que mexeu na classificação.
    expect(r.custosRealocados).toContain('CMV - Custo das Mercadorias Vendidas')
  })

  it('sem custo fora de lugar o cálculo segue o grupo da DRE (nada muda)', () => {
    const contasOk = [receita, aluguel, comissao]
    const planosOk = contasOk.map(plano)
    const lancamentos = [
      lancamento('c-rec', '2026-04-05', 80000),
      lancamento('c-alug', '2026-04-15', 20000),
      lancamento('c-com', '2026-04-20', 30000),
    ]

    const r = calcularPontoEquilibrio({
      lancamentos,
      contas: contasOk,
      planoContas: planosOk,
      anoAtual: 2026,
    })

    const abr = r.anoAtivo!.meses[3]
    expect(abr.custosProduto).toBe(0)
    expect(abr.despesasVariaveisVenda).toBe(30000)
    expect(abr.despesasVariaveis).toBe(30000)
    expect(abr.margemValor).toBe(50000)
    expect(abr.margemPercentual).toBeCloseTo(62.5, 6)
    expect(abr.pontoEquilibrio).toBeCloseTo(20000 / 0.625, 4)
    expect(r.custosRealocados).toHaveLength(0)
  })
})
