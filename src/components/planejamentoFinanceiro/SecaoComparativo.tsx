/**
 * Seção "Comparativo Planejado × Realizado" do Planejamento Financeiro
 * 12 Meses. Camada de apresentação pura sobre o motor
 * planejamentoFinanceiroComparativo — o realizado vem da matriz DRE real do
 * ano da projeção; o planejado acompanha premissas/overrides editados.
 *
 * Padrão da tela: números formatados pt-BR aqui (o motor devolve crus),
 * tabela dentro de <section> folha com data-bloco-excel → vira a aba
 * "Comparativo" no Excel do documento (exportadorExcel) e imprime como
 * parte do documento da página (id terminando em "-document").
 */

import { AlertTriangle } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  TOLERANCIA_AMBAR,
  TOLERANCIA_VERDE,
  type ComparativoResultado,
  type MesComparativo,
  type NivelDesvio,
} from '@/lib/planejamentoFinanceiroComparativo'
import { GraficoComparativoPlanejadoRealizado } from './GraficosPlanejamentoFinanceiro'

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const fmtPct = (v: number | null) =>
  v === null || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

const COR_TEXTO_NIVEL: Record<NivelDesvio, string> = {
  verde: 'text-emerald-600 dark:text-emerald-400',
  ambar: 'text-amber-600 dark:text-amber-400',
  vermelho: 'text-rose-600 dark:text-rose-400',
}

const COR_FUNDO_NIVEL: Record<NivelDesvio, string> = {
  verde: 'bg-emerald-500/10',
  ambar: 'bg-amber-500/10',
  vermelho: 'bg-rose-500/10',
}

const DOT_NIVEL: Record<NivelDesvio, string> = {
  verde: 'bg-emerald-500',
  ambar: 'bg-amber-500',
  vermelho: 'bg-rose-500',
}

const ROTULO_NIVEL: Record<NivelDesvio, string> = {
  verde: 'Dentro da tolerância',
  ambar: 'Desvio moderado',
  vermelho: 'Desvio crítico',
}

function nivelDePct(pct: number | null): NivelDesvio | null {
  if (pct === null || !Number.isFinite(pct)) return null
  const abs = Math.abs(pct)
  if (abs <= TOLERANCIA_VERDE) return 'verde'
  if (abs <= TOLERANCIA_AMBAR) return 'ambar'
  return 'vermelho'
}

const LINHAS_TABELA = [
  { campo: 'receita', nome: 'Receita' },
  { campo: 'despesasFixas', nome: 'Despesas fixas' },
  { campo: 'despesasVariaveis', nome: 'Despesas variáveis' },
  { campo: 'resultado', nome: 'Resultado' },
  { campo: 'caixaAcumulado', nome: 'Caixa acumulado' },
] as const

type CampoLinha = (typeof LINHAS_TABELA)[number]['campo']

/** Dot de situação por mês: futuro / sem movimento / nível de desvio. */
function DotSituacao({ mes }: { mes: MesComparativo }) {
  if (mes.futuro || mes.realizado.receita === null) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
        <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
        {mes.futuro ? 'Futuro' : 'Sem movimento'}
      </span>
    )
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[11px] font-medium',
        COR_TEXTO_NIVEL[mes.nivel],
      )}
      title={ROTULO_NIVEL[mes.nivel]}
    >
      <span className={cn('h-2 w-2 rounded-full', DOT_NIVEL[mes.nivel])} aria-hidden="true" />
      {ROTULO_NIVEL[mes.nivel]}
    </span>
  )
}

/** Um bloco de 4 colunas (plan. / real. / dif. / desv. %) de uma linha de mês. */
function BlocoLinha({ mes, campo }: { mes: MesComparativo; campo: CampoLinha }) {
  const real = mes.realizado[campo]
  const plan = mes.planejado[campo]
  const dif = mes.diferenca[campo]
  const desvio = mes.desvioPct[campo]
  const nivel = nivelDePct(desvio)
  const corDif = nivel ? COR_TEXTO_NIVEL[nivel] : 'text-slate-400 dark:text-slate-500'
  const fundo = nivel ? COR_FUNDO_NIVEL[nivel] : ''

  return (
    <>
      <td className={cn('px-2 py-1.5 text-right text-xs tabular-nums', fundo)}>{fmtMoeda(plan)}</td>
      <td
        className={cn(
          'px-2 py-1.5 text-right text-xs tabular-nums',
          fundo,
          real === null && 'text-slate-400 dark:text-slate-500',
        )}
      >
        {real === null ? '—' : fmtMoeda(real)}
      </td>
      <td className={cn('px-2 py-1.5 text-right text-xs tabular-nums', corDif, fundo)}>
        {real === null ? '—' : fmtMoeda(dif)}
      </td>
      <td className={cn('px-2 py-1.5 text-right text-xs tabular-nums', corDif, fundo)}>
        {real === null ? '—' : fmtPct(desvio)}
      </td>
    </>
  )
}

export function SecaoComparativoPlanejadoRealizado({
  comparativo,
}: {
  comparativo: ComparativoResultado
}) {
  if (!comparativo.temRealizado) {
    return (
      <section aria-label="Comparativo" className="mt-6">
        <Card>
          <CardContent className="pt-4">
            <h3 className="text-sm font-semibold">
              Comparativo Planejado × Realizado — {comparativo.anoProjecao}
            </h3>
            <div className="mt-3 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-500"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                  Sem realizado disponível para este ano-base
                </p>
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-200/80">
                  O comparativo usa a DRE real de {comparativo.anoProjecao} (lançamentos
                  efetivados). Ainda não há movimento realizado em {comparativo.anoProjecao} — os 12
                  meses seguem como projeção pura. Quando houver lançamentos, a comparação aparece
                  aqui automaticamente.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>
    )
  }

  return (
    <section aria-label="Comparativo" className="mt-6">
      <Card>
        <CardContent className="pt-4">
          <h3 className="text-sm font-semibold">
            Comparativo Planejado × Realizado — {comparativo.anoProjecao}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Realizado = lançamentos reais de {comparativo.anoProjecao} (DRE Gerencial oficial) ·
            Planejado = projeção com as premissas atuais · Diferença = realizado − planejado ·
            Desvio % = diferença / |planejado|
          </p>

          <div className="mt-3">
            <GraficoComparativoPlanejadoRealizado comparativo={comparativo} />
          </div>

          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="sticky left-0 bg-muted/40 text-xs">Mês</TableHead>
                  <TableHead className="text-xs">Situação</TableHead>
                  {LINHAS_TABELA.flatMap(({ campo, nome }) => [
                    <TableHead key={`${campo}-plan`} className="text-right text-xs">
                      {nome} plan.
                    </TableHead>,
                    <TableHead key={`${campo}-real`} className="text-right text-xs">
                      {nome} real.
                    </TableHead>,
                    <TableHead key={`${campo}-dif`} className="text-right text-xs">
                      {nome} dif.
                    </TableHead>,
                    <TableHead key={`${campo}-desvio`} className="text-right text-xs">
                      {nome} desv. %
                    </TableHead>,
                  ])}
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparativo.meses.map((mes) => (
                  <TableRow key={mes.anoMes}>
                    <TableCell className="sticky left-0 bg-background text-xs font-medium">
                      {mes.label}/{comparativo.anoProjecao}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <DotSituacao mes={mes} />
                    </TableCell>
                    {LINHAS_TABELA.map(({ campo }) => (
                      <BlocoLinha key={`${mes.anoMes}-${campo}`} mes={mes} campo={campo} />
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Legenda de faixas de tolerância — fora da tabela p/ não virar colunas no Excel */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Tolerância (fixa):
            </span>
            <span className="inline-flex items-center gap-1">
              <span className={cn('h-2 w-2 rounded-full', DOT_NIVEL.verde)} aria-hidden="true" />≤
              ±5%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className={cn('h-2 w-2 rounded-full', DOT_NIVEL.ambar)} aria-hidden="true" />
              ±5% a ±15%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className={cn('h-2 w-2 rounded-full', DOT_NIVEL.vermelho)} aria-hidden="true" />
              &gt; ±15%
            </span>
            <span>— sem movimento realizado</span>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
