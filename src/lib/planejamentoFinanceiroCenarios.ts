/**
 * Comparação lado a lado dos cenários do Planejamento Financeiro 12 Meses —
 * camada de leitura sobre o motor existente (`projetar`): para cada cenário
 * (Base + salvos), roda a projeção com as premissas/overrides DELE e resume
 * os 5 indicadores do comparativo. NÃO é novo motor.
 */

import {
  projetar,
  type HistoricoAno,
  type Overrides,
  type Premissas,
} from './planejamentoFinanceiroCalculo'

export interface CenarioParaComparacao {
  id: string // 'base' para o cenário Base
  nome: string
  cor: string
  premissas: Premissas
  overrides: Overrides
  /** true quando é o cenário Base (nunca excluído/renomeado). */
  base: boolean
}

export interface LinhaCenario {
  receitaTotal: number
  despesasFixasTotal: number
  despesasVariaveisTotal: number
  resultadoTotal: number
  caixaFinal: number
}

export interface ComparacaoCenarios {
  /** Uma coluna por cenário, na ordem recebida (Base primeiro). */
  colunas: Array<CenarioParaComparacao & LinhaCenario>
}

export function compararCenarios(
  historico: HistoricoAno,
  cenarios: CenarioParaComparacao[],
): ComparacaoCenarios | null {
  if (!historico.temDados || cenarios.length === 0) return null
  const colunas = cenarios.map((c) => {
    const r = projetar(historico, c.premissas, c.overrides)
    return {
      id: c.id,
      nome: c.nome,
      cor: c.cor,
      base: c.base,
      premissas: c.premissas,
      overrides: c.overrides,
      receitaTotal: r.receitaTotal,
      despesasFixasTotal: r.despesasFixasTotal,
      despesasVariaveisTotal: r.despesasVariaveisTotal,
      resultadoTotal: r.resultadoTotal,
      caixaFinal: r.caixaFinal,
    }
  })
  return { colunas }
}
