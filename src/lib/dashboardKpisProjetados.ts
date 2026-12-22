/**
 * Camada de leitura do Dashboard de KPIs Projetados — NÃO é motor novo.
 *
 * Todos os números derivam da MESMA cadeia do Planejamento Financeiro
 * 12 Meses (projetar → detalhe/DRE/Fluxo): a projeção do cenário ativo
 * (base: premissas padrão do histórico) entra aqui e sai resumida em KPIs,
 * semáforo Projetado × Realizado e linhas de tabela. Assim os totais
 * batem com a tela irmã por construção.
 */

import type { HistoricoAno, PlanejamentoFinanceiroResultado } from './planejamentoFinanceiroCalculo'

export interface KpisProjetados {
  receitaTotal: number
  despesasTotais: number
  resultadoTotal: number
  margemMediaPct: number | null
  pontoEquilibrioMedio: number | null
  caixaFinal: number
  /** Liquidez projetada: caixa final ÷ despesa média mensal (meses de cobertura). */
  liquidezMesesCobertura: number | null
}

export function calcularKpisProjetados(p: PlanejamentoFinanceiroResultado): KpisProjetados {
  const despesaMediaMensal = p.despesasTotais / 12
  return {
    receitaTotal: p.receitaTotal,
    despesasTotais: p.despesasTotais,
    resultadoTotal: p.resultadoTotal,
    margemMediaPct: p.margemMediaPct,
    pontoEquilibrioMedio: p.pontoEquilibrioMedio,
    caixaFinal: p.caixaFinal,
    liquidezMesesCobertura: despesaMediaMensal > 0 ? p.caixaFinal / despesaMediaMensal : null,
  }
}

// ===== Semáforo Projetado × Realizado =========================================
// Verde ≤5% de desvio, âmbar ≤15%, vermelho >15% — apenas para meses com
// movimento real no ano da projeção (meses sem movimento ficam sem status).

export type StatusDesvio = 'ok' | 'atencao' | 'critico'

export const TOLERANCIAS_DESVIO = { ok: 5, atencao: 15 } as const

export function statusDesvio(desvioAbsPct: number | null): StatusDesvio | null {
  if (desvioAbsPct === null || !Number.isFinite(desvioAbsPct)) return null
  if (desvioAbsPct <= TOLERANCIAS_DESVIO.ok) return 'ok'
  if (desvioAbsPct <= TOLERANCIAS_DESVIO.atencao) return 'atencao'
  return 'critico'
}

export const corStatusDesvio: Record<StatusDesvio, string> = {
  ok: 'bg-emerald-100 text-emerald-700',
  atencao: 'bg-amber-100 text-amber-700',
  critico: 'bg-rose-100 text-rose-700',
}

export const labelStatusDesvio: Record<StatusDesvio, string> = {
  ok: 'Dentro da tolerância (≤5%)',
  atencao: 'Atenção (5%–15%)',
  critico: 'Fora da tolerância (>15%)',
}

export interface LinhaPxR {
  anoMes: string
  label: string
  /** true quando o mês tem movimento real (receita ou despesas ≠ 0). */
  temReal: boolean
  receitaProj: number
  receitaReal: number
  desvioReceitaPct: number | null
  statusReceita: StatusDesvio | null
  resultadoProj: number
  resultadoReal: number
  desvioResultadoPct: number | null
  statusResultado: StatusDesvio | null
}

function desvioPct(proj: number, real: number): number | null {
  if (real === 0) return null
  return (Math.abs(proj - real) / Math.abs(real)) * 100
}

export function calcularComparativoPxR(
  projecao: PlanejamentoFinanceiroResultado,
  realizado: HistoricoAno,
): LinhaPxR[] {
  const porChave = new Map(realizado.meses.map((m) => [m.chave, m]))
  return projecao.meses.map((m) => {
    const real = porChave.get(m.anoMes)
    const temReal =
      !!real && (real.receita !== 0 || real.despesasFixas !== 0 || real.despesasVariaveis !== 0)
    const receitaReal = real?.receita ?? 0
    const resultadoReal = real?.resultado ?? 0
    const desvioReceitaPct = temReal ? desvioPct(m.receita, receitaReal) : null
    const desvioResultadoPct = temReal ? desvioPct(m.resultado, resultadoReal) : null
    return {
      anoMes: m.anoMes,
      label: m.label,
      temReal,
      receitaProj: m.receita,
      receitaReal,
      desvioReceitaPct,
      statusReceita: temReal ? statusDesvio(desvioReceitaPct) : null,
      resultadoProj: m.resultado,
      resultadoReal,
      desvioResultadoPct,
      statusResultado: temReal ? statusDesvio(desvioResultadoPct) : null,
    }
  })
}
