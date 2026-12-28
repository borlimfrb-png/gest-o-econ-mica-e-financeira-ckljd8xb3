import { describe, it, expect } from 'vitest'
import { auditarClassificacaoDre, sugestaoPeloNome } from './auditoriaClassificacao'
import type { ContaRecord } from '@/types/finance'

/**
 * Auditoria da classificação da DRE — casos que só apareceram com dado real.
 *
 * Regressão (28/12/2026): a MEGA EPS tem "Juros sobre Aplicação Financeira" e
 * "Juros Recebidos" classificadas como RECEITA FINANCEIRA — corretíssimo. Mas o
 * auditor casava o termo "juros" (lista de despesa financeira) antes de checar
 * receita, e sugeria trocar as duas para DESPESA FINANCEIRA. Se alguém clicasse
 * em "Aplicar sugestões", o resultado financeiro invertia de sinal.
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

describe('receita financeira não vira despesa financeira', () => {
  it('"Juros sobre Aplicação Financeira" já como Receita Financeira não gera achado', () => {
    const c = conta('c1', 'Juros sobre Aplicação Financeira', 'Receita Financeira', 'Receita')
    const r = auditarClassificacaoDre([c])
    expect(r.achados).toHaveLength(0)
  })

  it('"Juros Recebidos" já como Receita Financeira não gera achado', () => {
    const c = conta('c2', 'Juros Recebidos', 'Receita Financeira', 'Receita')
    const r = auditarClassificacaoDre([c])
    expect(r.achados).toHaveLength(0)
  })

  it('receita financeira mal classificada vai para Receita Financeira, nunca para Despesa', () => {
    const c = conta('c3', 'Juros Recebidos', 'Receita', 'Receita')
    const r = auditarClassificacaoDre([c])
    expect(r.achados).toHaveLength(1)
    expect(r.achados[0].classificacaoSugerida).toBe('Receita Financeira')
    expect(r.achados[0].tipo).toBe('receita_financeira_fora_do_grupo')
  })

  it('despesa financeira de verdade continua indo para Despesa Financeira', () => {
    const c = conta('c4', 'Juros de Desconto de Títulos', 'Despesa Fixa')
    const r = auditarClassificacaoDre([c])
    expect(r.achados).toHaveLength(1)
    expect(r.achados[0].classificacaoSugerida).toBe('Despesa Financeira')
  })

  it('sugestaoPeloNome respeita a ordem receita antes de despesa', () => {
    expect(sugestaoPeloNome('Juros sobre Aplicação Financeira')).toBe('Receita Financeira')
    expect(sugestaoPeloNome('Juros Recebidos')).toBe('Receita Financeira')
    expect(sugestaoPeloNome('Juros de Desconto de Títulos')).toBe('Despesa Financeira')
    expect(sugestaoPeloNome('Tarifas Bancárias')).toBe('Despesa Financeira')
  })
})

describe('custo como despesa fixa continua funcionando', () => {
  it('CMV na fixa é trazido para variável', () => {
    const c = conta('c5', 'CMV - Custo dos Produtos Vendidos', 'Despesa Fixa')
    const r = auditarClassificacaoDre([c])
    expect(r.achados[0].classificacaoSugerida).toBe('Despesa Variável')
    expect(r.achados[0].tipo).toBe('custo_como_fixa')
  })

  it('CMV já no variável não gera achado (caso da MEGA EPS)', () => {
    const c = conta('c6', 'CMV - Custo dos Produtos Vendidos', 'Despesa Variável')
    const r = auditarClassificacaoDre([c])
    expect(r.achados).toHaveLength(0)
  })
})
