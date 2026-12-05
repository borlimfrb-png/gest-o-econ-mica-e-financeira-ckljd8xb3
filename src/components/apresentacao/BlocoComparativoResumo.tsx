/**
 * Bloco do comparativo entre anos dentro de cada resumo executivo da Tela
 * Apresentação: quando o switch "Comparar com anos anteriores" está ativo e
 * há empresa selecionada, renderiza a tabela com um ano por linha, os valores
 * das métricas do motor oficial e o Δ% vs. ano-base.
 */
import { TabelaComparativoResumo, type ColunaMetricaResumo } from './TabelaComparativoResumo'
import type { AnoResumoComparado } from '@/lib/comparativoResumosApresentacao'
import { formatCurrency, formatNumber, formatPercent } from '@/lib/financeCalculations'

const fmtMoeda = (v: number | null) => (v === null ? '—' : formatCurrency(v))
const fmtPct = (v: number | null) => (v === null ? '—' : formatPercent(v, 2))
const fmtNum = (v: number | null) => (v === null ? '—' : formatNumber(v, 2))

export function BlocoComparativoResumo({
  dadosPorAno,
  anoBase,
  colunas,
}: {
  dadosPorAno: AnoResumoComparado[]
  anoBase: number
  colunas: ColunaMetricaResumo[]
}) {
  return (
    <div className="rounded-lg border bg-muted/10 p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Comparativo entre anos selecionados
      </div>
      <TabelaComparativoResumo dadosPorAno={dadosPorAno} anoBase={anoBase} colunas={colunas} />
    </div>
  )
}

export const COLUNAS_DRE: ColunaMetricaResumo[] = [
  { chave: 'dreReceita', rotulo: 'Receitas', formatar: fmtMoeda },
  { chave: 'dreDespesas', rotulo: 'Despesas', formatar: fmtMoeda },
  { chave: 'dreLucroPrejuizo', rotulo: 'Lucro/Prejuízo', formatar: fmtMoeda },
  { chave: 'dreMargemLiquida', rotulo: 'Margem Líquida', formatar: fmtPct },
]

export const COLUNAS_FATURAMENTO: ColunaMetricaResumo[] = [
  { chave: 'fatTotal', rotulo: 'Faturamento', formatar: fmtMoeda },
]

export const COLUNAS_RENTABILIDADE: ColunaMetricaResumo[] = [
  { chave: 'rentRoe', rotulo: 'ROE', formatar: fmtNum },
  { chave: 'rentRoa', rotulo: 'ROA', formatar: fmtNum },
  { chave: 'rentMargemLiquida', rotulo: 'Margem Líquida', formatar: fmtNum },
]

export const COLUNAS_DESPESAS_FIXAS: ColunaMetricaResumo[] = [
  { chave: 'dfTotal', rotulo: 'Total do período', formatar: fmtMoeda },
  { chave: 'dfPercentualFaturamento', rotulo: '% s/ faturamento', formatar: fmtPct },
]

export const COLUNAS_DESPESAS_VARIAVEIS: ColunaMetricaResumo[] = [
  { chave: 'dvTotal', rotulo: 'Total do período', formatar: fmtMoeda },
  { chave: 'dvPercentualFaturamento', rotulo: '% s/ faturamento', formatar: fmtPct },
]

export const COLUNAS_MARGEM_CONTRIBUICAO: ColunaMetricaResumo[] = [
  { chave: 'mcValor', rotulo: 'Margem de Contribuição (R$)', formatar: fmtMoeda },
  { chave: 'mcPercentual', rotulo: 'Margem de Contribuição (%)', formatar: fmtPct },
]

export const COLUNAS_FLUXO_CAIXA: ColunaMetricaResumo[] = [
  { chave: 'fcEntradas', rotulo: 'Entradas', formatar: fmtMoeda },
  { chave: 'fcSaidas', rotulo: 'Saídas', formatar: fmtMoeda },
  { chave: 'fcSaldoPeriodo', rotulo: 'Saldo do período', formatar: fmtMoeda },
  { chave: 'fcSaldoAcumulado', rotulo: 'Saldo acumulado final', formatar: fmtMoeda },
]
