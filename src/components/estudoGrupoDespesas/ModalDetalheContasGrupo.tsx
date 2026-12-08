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
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { ContaComposicaoGrupo, GrupoDespesaLinha } from '@/lib/estudoGrupoDespesasCalculo'
import type { MesItem } from '@/lib/dreGerencialTypes'
import { formatarPercentualExport } from '@/lib/despesasFixasExport'
import { ControleOrientacaoImpressao } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'

function formatarMoedaBrl(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'R$ 0,00'
  return v.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

interface ModalDetalheContasGrupoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  grupo: GrupoDespesaLinha | null
  meses: MesItem[]
  nomeEmpresa: string
  ano: number | null
  carregando: boolean
}

/**
 * Detalhamento (drill-down) de um grupo de despesa: quais contas do plano
 * de contas compõem o valor do grupo no período — com valor, percentual de
 * participação e decomposição mês a mês. Deriva dos dados já carregados
 * na tela (não faz nova consulta).
 */
export function ModalDetalheContasGrupo({
  open,
  onOpenChange,
  grupo,
  meses,
  nomeEmpresa,
  ano,
  carregando,
}: ModalDetalheContasGrupoProps) {
  const contas = useMemo(() => {
    if (!grupo) return []
    return [...grupo.contasDetalhe].sort(
      (a, b) => b.totalPeriodo - a.totalPeriodo || a.nome.localeCompare(b.nome, 'pt-BR'),
    )
  }, [grupo])

  const temDados = contas.length > 0 && (grupo?.totalPeriodo ?? 0) !== 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        id="estudo-grupo-despesas-document"
        className="max-h-[90dvh] w-[95vw] max-w-4xl overflow-y-auto overscroll-contain print:max-w-none print:max-h-none"
      >
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <DialogTitle>Composição do grupo: {grupo?.grupo ?? '—'}</DialogTitle>
              <DialogDescription>
                {nomeEmpresa}
                {ano ? ` · Exercício ${ano}` : ''} · Contas do plano de contas que compõem o valor
                do grupo no período
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              <Badge variant="outline">
                {contas.length} {contas.length === 1 ? 'conta' : 'contas'}
              </Badge>
              <ControleOrientacaoImpressao />
              <BotaoExportarExcel
                documentId="estudo-grupo-despesas-document"
                tituloRelatorio="Estudo por Grupo de Despesas — Composição por Conta"
                nomeBaseArquivo="estudo-grupo-despesas"
                exercicio={ano ?? undefined}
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
            Carregando composição do grupo…
          </div>
        ) : !temDados ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum lançamento registrado para este grupo no período selecionado. O detalhamento por
            conta fica disponível quando houver lançamentos do exercício com contas deste grupo.
          </div>
        ) : (
          <div className="space-y-3 pr-2">
            <p className="text-sm text-muted-foreground">
              Total do grupo no período:{' '}
              <span className="font-semibold text-foreground">
                {formatarMoedaBrl(grupo.totalPeriodo)}
              </span>
              {grupo.percentualPeriodo !== null && (
                <> · {formatarPercentualExport(grupo.percentualPeriodo)} do faturamento</>
              )}
            </p>

            <Table>
              <TableCaption>
                Soma das contas confere com o total do grupo exibido na tela.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Conta</TableHead>
                  {meses.map((m) => (
                    <TableHead key={m.chave} className="text-right">
                      {m.rotuloCurto}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Total do período</TableHead>
                  <TableHead className="text-right">% do grupo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contas.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="align-top">
                      <div className="font-medium">
                        {c.codigo ? (
                          <span className="text-muted-foreground">{c.codigo} — </span>
                        ) : null}
                        {c.nome}
                      </div>
                      <Badge variant="secondary" className="mt-1">
                        {c.classificacao}
                      </Badge>
                    </TableCell>
                    {meses.map((m) => {
                      const valor = c.valoresPorMes[m.chave] || 0
                      return (
                        <TableCell key={m.chave} className="text-right align-top">
                          {valor !== 0 ? formatarMoedaBrl(valor) : '—'}
                        </TableCell>
                      )
                    })}
                    <TableCell className="text-right align-top font-semibold">
                      {formatarMoedaBrl(c.totalPeriodo)}
                    </TableCell>
                    <TableCell className="text-right align-top">
                      {formatarPercentualExport(c.participacaoPercentual)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Linha de total do grupo — confere com o valor exibido na tela */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-4 py-3">
              <span className="font-semibold">Total do grupo</span>
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {meses.map((m) => (
                  <span key={m.chave} className="text-xs text-muted-foreground">
                    {m.rotuloCurto}:{' '}
                    <span className="font-medium text-foreground">
                      {formatarMoedaBrl(grupo.valoresPorMes[m.chave] || 0)}
                    </span>
                  </span>
                ))}
                <span className="text-base font-bold text-foreground">
                  {formatarMoedaBrl(grupo.totalPeriodo)} · 100%
                </span>
              </span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
