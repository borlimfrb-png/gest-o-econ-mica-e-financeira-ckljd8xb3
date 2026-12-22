/**
 * Modal de drill-down por Centro de Custo do Dashboard de KPIs Projetados.
 *
 * Recebe o drill-down JÁ calculado pela lib (derivado da mesma projeção conta
 * a conta do Planejamento Financeiro — não refaz consulta nem cálculo) e
 * apresenta: resumo por centro (receita, despesas, resultado, margem),
 * decomposição mês a mês do indicador clicado e aviso de contas não
 * classificadas (fora do resultado, igual à DRE projetada).
 *
 * Padrão de modal de impressão do app (ModalDetalheContasGrupo):
 * DialogContent com max-h-[90dvh] overflow-y-auto overscroll-contain e id
 * terminando em '-document' (main.css imprime qualquer elemento com esse
 * sufixo dentro de Dialog aberto).
 */

import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ControleOrientacaoImpressao } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import type { CentroDrillItem, DrillDownCentros } from '@/lib/dashboardKpisDrillDown'
import type { MesProjetado } from '@/lib/planejamentoFinanceiroCalculo'

export type KpiDrill = 'receita' | 'despesas' | 'resultado'

const TITULOS_KPI: Record<KpiDrill, string> = {
  receita: 'Receita total projetada',
  despesas: 'Despesas totais projetadas',
  resultado: 'Resultado projetado',
}

const COLUNAS_KPI: Record<KpiDrill, string> = {
  receita: 'Receita',
  despesas: 'Despesas',
  resultado: 'Resultado',
}

function fmtMoeda(v: number): string {
  return v.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—'
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
}

function margemCentro(c: CentroDrillItem): number | null {
  return c.receitas > 0 ? (c.resultado / c.receitas) * 100 : null
}

interface ModalDrillDownCentrosProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kpi: KpiDrill
  drill: DrillDownCentros | null
  meses: MesProjetado[]
  nomeEmpresa: string
  anoProjecao: number
  carregando: boolean
}

export function ModalDrillDownCentros({
  open,
  onOpenChange,
  kpi,
  drill,
  meses,
  nomeEmpresa,
  anoProjecao,
  carregando,
}: ModalDrillDownCentrosProps) {
  const itens = useMemo(() => (drill ? drill.itens : []), [drill])
  const temDados = itens.length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        id="dashboard-kpis-drilldown-document"
        className="max-h-[90dvh] w-[95vw] max-w-5xl overflow-y-auto overscroll-contain print:max-w-none print:max-h-none"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <DialogTitle>Drill-down por Centro de Custo — {TITULOS_KPI[kpi]}</DialogTitle>
              <DialogDescription>
                {nomeEmpresa}
                {anoProjecao ? ` · Projeção ${anoProjecao}` : ''} · Receitas, despesas e resultado
                de cada centro, derivados da mesma projeção do Planejamento Financeiro
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              {temDados && <Badge variant="outline">{itens.length} centros</Badge>}
              <ControleOrientacaoImpressao />
              <BotaoExportarExcel
                documentId="dashboard-kpis-drilldown-document"
                tituloRelatorio="Dashboard de KPIs Projetados — Drill-down por Centro de Custo"
                nomeBaseArquivo="dashboard-kpis-drilldown-centros"
                exercicio={anoProjecao ?? undefined}
                desabilitado={!temDados}
              />
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                Imprimir / PDF
              </Button>
            </div>
          </div>
        </DialogHeader>

        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Carregando projeção por centro de custo…
          </div>
        ) : !temDados || !drill ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhuma conta com centro de custo e lançamentos no histórico do ano-base. O drill-down
            fica disponível quando o plano de contas tiver contas vinculadas a centros de custo com
            movimento.
          </div>
        ) : (
          <div className="space-y-4 pr-2">
            {/* Resumo por centro */}
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="text-xs">Centro de custo</TableHead>
                  <TableHead className="text-right text-xs">Receitas (+)</TableHead>
                  <TableHead className="text-right text-xs">Despesas (–)</TableHead>
                  <TableHead className="text-right text-xs">Resultado</TableHead>
                  <TableHead className="text-right text-xs">Margem</TableHead>
                  <TableHead className="text-right text-xs">
                    % do {COLUNAS_KPI[kpi].toLowerCase()}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {itens.map((c) => (
                  <TableRow key={c.centroNome}>
                    <TableCell className="text-xs font-medium">{c.centroNome}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {c.receitas !== 0 ? fmtMoeda(c.receitas) : '—'}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {c.despesas !== 0 ? fmtMoeda(c.despesas) : '—'}
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs font-semibold tabular-nums ${
                        c.resultado >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {fmtMoeda(c.resultado)}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {fmtPct(margemCentro(c))}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {fmtPct(shareKpi(c, drill, kpi))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="text-xs font-bold">Total (todos os centros)</TableCell>
                  <TableCell className="text-right text-xs font-bold tabular-nums">
                    {fmtMoeda(drill.totais.receitas)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold tabular-nums">
                    {fmtMoeda(drill.totais.despesas)}
                  </TableCell>
                  <TableCell
                    className={`text-right text-xs font-bold tabular-nums ${
                      drill.totais.resultado >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {fmtMoeda(drill.totais.resultado)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold tabular-nums">
                    {fmtPct(
                      drill.totais.receitas > 0
                        ? (drill.totais.resultado / drill.totais.receitas) * 100
                        : null,
                    )}
                  </TableCell>
                  <TableCell className="text-right text-xs font-bold tabular-nums">100%</TableCell>
                </TableRow>
              </TableFooter>
            </Table>

            {/* Decomposição mês a mês do indicador clicado */}
            <div>
              <h4 className="mb-2 text-sm font-semibold">
                {COLUNAS_KPI[kpi]} por centro — mês a mês ({anoProjecao})
              </h4>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="sticky left-0 bg-muted/40 text-xs">
                        Centro de custo
                      </TableHead>
                      {meses.map((m) => (
                        <TableHead key={m.indice} className="text-center text-xs">
                          {m.label}
                        </TableHead>
                      ))}
                      <TableHead className="text-center text-xs font-bold">TOTAL</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itens.map((c) => {
                      const serie =
                        kpi === 'receita'
                          ? c.receitasPorMes
                          : kpi === 'despesas'
                            ? c.despesasPorMes
                            : c.resultadoPorMes
                      return (
                        <TableRow key={c.centroNome}>
                          <TableCell className="sticky left-0 bg-background text-xs font-medium">
                            {c.centroNome}
                          </TableCell>
                          {serie.map((v, i) => (
                            <TableCell
                              key={i}
                              className={`text-right text-xs tabular-nums ${
                                kpi === 'resultado' || kpi === 'receita'
                                  ? v >= 0
                                    ? ''
                                    : 'text-rose-600'
                                  : ''
                              }`}
                            >
                              {v !== 0 ? fmtMoeda(v) : '—'}
                            </TableCell>
                          ))}
                          <TableCell className="bg-slate-50 text-right text-xs font-semibold tabular-nums">
                            {fmtMoeda(serie.reduce((s, v) => s + v, 0))}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="sticky left-0 bg-background text-xs font-bold">
                        Total
                      </TableCell>
                      {meses.map((m, i) => {
                        const soma = itens.reduce((s, c) => {
                          const serie =
                            kpi === 'receita'
                              ? c.receitasPorMes
                              : kpi === 'despesas'
                                ? c.despesasPorMes
                                : c.resultadoPorMes
                          return s + (serie[i] || 0)
                        }, 0)
                        return (
                          <TableCell
                            key={m.indice}
                            className="bg-slate-50 text-right text-xs font-bold tabular-nums"
                          >
                            {soma !== 0 ? fmtMoeda(soma) : '—'}
                          </TableCell>
                        )
                      })}
                      <TableCell className="bg-slate-50 text-right text-xs font-bold tabular-nums">
                        {fmtMoeda(
                          kpi === 'receita'
                            ? drill.totais.receitas
                            : kpi === 'despesas'
                              ? drill.totais.despesas
                              : drill.totais.resultado,
                        )}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </div>

            {/* Contas não classificadas — fora do resultado (igual à DRE projetada) */}
            {drill.totais.naoClassificado !== 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                Contas sem classificação DRE no valor de {fmtMoeda(drill.totais.naoClassificado)}{' '}
                ficam fora do resultado por centro (mesma regra da DRE projetada) e não entram nas
                colunas de receitas e despesas.
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Participação do centro no indicador clicado (base = total do drill). */
function shareKpi(c: CentroDrillItem, drill: DrillDownCentros, kpi: KpiDrill): number | null {
  const base =
    kpi === 'receita'
      ? drill.totais.receitas
      : kpi === 'despesas'
        ? drill.totais.despesas
        : drill.totais.receitas // resultado: margem sobre receitas
  if (base === 0) return null
  return (
    ((kpi === 'despesas' ? c.despesas : kpi === 'receita' ? c.receitas : c.resultado) / base) * 100
  )
}
