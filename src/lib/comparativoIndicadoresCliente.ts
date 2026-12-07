/**
 * Comparativo YoY dos Indicadores-Chave (KPIs) da tela /cliente/indicadores
 * ("Indicadores-Chave (KPIs) & Vendas" do hub /analise-economica-financeira).
 *
 * Mesma convenção do comparativo dos resumos da Tela Apresentação
 * (comparativoResumosApresentacao.ts) e da Análise dos Investimentos:
 * Δ% = ((valorAnoAtual − valorAnoAnterior) ÷ |valorAnoAnterior|) × 100.
 *
 * Favorabilidade por indicador (convenção do classificarStatusIndicador):
 * - sobe = verde: liquidez, ROE, ROA e margens;
 * - sobe = vermelho: alavancagem (Dívida/PL), endividamento geral e PMR
 *   (quanto menor, melhor); PMP maior financia o giro (sobe = verde).
 *
 * Sem valor no ano anterior (ou anterior = 0) → Δ% null ("—" na tela,
 * nunca zero enganoso). Tudo frontend; formatação pt-BR fica por conta da tela.
 */
import type { ItemIndicadorFinanceiro } from '@/lib/indicadoresFinanceirosCalculo'

/** Indicadores em que a variação para CIMA é ruim (vermelho). */
const FAVORAVEL_QUANDO_MENOR = new Set(['alavancagem_divida_pl', 'endividamento_geral', 'pmr'])

/** Comparação de um KPI do exercício selecionado contra o ano anterior. */
export interface ComparacaoKpiAnoAnterior {
  id: string
  /** Valor apurado no ano anterior; null = sem dados (tela mostra "—"). */
  valorAnoAnterior: number | null
  /** Δ% ano atual vs. ano anterior; null quando não há base finita. */
  deltaPercentual: number | null
  /** true = variação boa (verde); false = ruim (vermelho); null = sem seta. */
  favoravel: boolean | null
}

function compararKpi(
  valorAtual: number | null,
  valorAnterior: number | null,
  favoravelQuandoMenor: boolean,
): Pick<ComparacaoKpiAnoAnterior, 'deltaPercentual' | 'favoravel'> {
  if (valorAtual === null || valorAnterior === null || valorAnterior === 0) {
    return { deltaPercentual: null, favoravel: null }
  }
  const delta = ((valorAtual - valorAnterior) / Math.abs(valorAnterior)) * 100
  const subiu = valorAtual > valorAnterior
  return {
    deltaPercentual: Number(delta.toFixed(2)),
    favoravel: favoravelQuandoMenor ? !subiu : subiu,
  }
}

/**
 * Mapa id → comparação YoY a partir do painel do exercício selecionado e do
 * painel recalculado com os MESMOS dados/entradas para o ano anterior.
 */
export function calcularComparativoKpisAnoAnterior(
  atual: { indicadores: ItemIndicadorFinanceiro[] },
  anterior: { indicadores: ItemIndicadorFinanceiro[] },
): Map<string, ComparacaoKpiAnoAnterior> {
  const anteriores = new Map(anterior.indicadores.map((ind) => [ind.id, ind]))
  const mapa = new Map<string, ComparacaoKpiAnoAnterior>()
  for (const ind of atual.indicadores) {
    const ant = anteriores.get(ind.id)
    const valorAnoAnterior = ant && Number.isFinite(ant.valor) ? ant.valor : null
    const { deltaPercentual, favoravel } = compararKpi(
      ind.valor,
      valorAnoAnterior,
      FAVORAVEL_QUANDO_MENOR.has(ind.id),
    )
    mapa.set(ind.id, { id: ind.id, valorAnoAnterior, deltaPercentual, favoravel })
  }
  return mapa
}

/** Valor do ano anterior formatado na unidade do indicador ("—" quando sem dados). */
export function formatValorKpiAnoAnterior(
  valor: number | null,
  unidade: ItemIndicadorFinanceiro['unidade'],
): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  const valorPtBr = valor.toFixed(2).replace('.', ',')
  if (unidade === 'percentual') return `${valorPtBr}%`
  if (unidade === 'dias') return `${valor.toFixed(0)} dias`
  return `${valorPtBr}x`
}

/** Seta ▲/▼, cor (verde = bom, vermelho = ruim) e texto do Δ% — convenção visual das telas irmãs. */
export function variacaoSetaETextoKpi(
  comp: Pick<ComparacaoKpiAnoAnterior, 'deltaPercentual' | 'favoravel'> | undefined,
): { seta: string; classeCor: string; texto: string } | null {
  if (
    !comp ||
    comp.deltaPercentual === null ||
    !Number.isFinite(comp.deltaPercentual) ||
    comp.favoravel === null
  ) {
    return null
  }
  const seta = comp.deltaPercentual >= 0 ? '▲' : '▼'
  const sinal = comp.deltaPercentual >= 0 ? '+' : ''
  return {
    seta,
    classeCor: comp.favoravel
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400',
    texto: `${sinal}${comp.deltaPercentual.toFixed(1).replace('.', ',')}%`,
  }
}
