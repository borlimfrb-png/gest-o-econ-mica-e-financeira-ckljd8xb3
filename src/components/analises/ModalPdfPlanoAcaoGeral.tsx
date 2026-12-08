import { useMemo } from 'react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Printer, Copy } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { formatBrl, formatPct } from '@/lib/analiseGeralCalculo'
import type { AcaoPlano } from '@/lib/analiseGeralCalculo'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { ControleOrientacaoImpressao } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'

/**
 * Modal A4 do Plano de Ação da Análise Geral (/planejamento/analise-geral):
 * imprimível via window.print() com o stylesheet global de impressão
 * (mesma mecânica do ModalPdfDiagnosticoA4).
 */

interface ModalPdfPlanoAcaoGeralProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  empresaNome: string
  ano: number
  resumo: {
    faturamento: number | null
    lucro: number | null
    margemLucroPct?: number | null
    entradasOperacionais?: number | null
    saidasOperacionais?: number | null
    geracaoOperacional?: number | null
    totalPeriodo: number | null
    saldoFinal?: number | null
  }
  plano: AcaoPlano[]
  metaLucro?: number | null
  metaFaturamento?: number | null
  metaFluxo?: number | null
}

const GRUPOS: Array<{ chave: 'Alto' | 'Médio' | 'Baixo'; rotulo: string; cor: string }> = [
  { chave: 'Alto', rotulo: 'Prioridade Alta', cor: 'bg-red-100 text-red-800 border-red-300' },
  {
    chave: 'Médio',
    rotulo: 'Prioridade Média',
    cor: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  {
    chave: 'Baixo',
    rotulo: 'Prioridade Baixa',
    cor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
]

export function ModalPdfPlanoAcaoGeral({
  open,
  onOpenChange,
  empresaNome,
  ano,
  resumo,
  plano,
  metaLucro,
  metaFaturamento,
  metaFluxo,
}: ModalPdfPlanoAcaoGeralProps) {
  const { toast } = useToast()
  const dataEmissao = useMemo(
    () =>
      new Date().toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
    [],
  )

  const grupos = useMemo(
    () =>
      GRUPOS.map((g) => ({
        ...g,
        acoes: plano.filter((a) => a.impacto === g.chave),
      })).filter((g) => g.acoes.length > 0),
    [plano],
  )

  const handlePrint = () => window.print()

  const handleCopyText = () => {
    const linhas: string[] = [
      'PLANO DE AÇÃO — ANÁLISE GERAL',
      `Empresa: ${empresaNome}`,
      `Exercício: ${ano}`,
      `Data de emissão: ${dataEmissao}`,
      '',
      'RESUMO',
      `- Faturamento: ${formatBrl(resumo.faturamento)}`,
      `- Lucro: ${formatBrl(resumo.lucro)}${
        resumo.margemLucroPct != null
          ? ` (margem líquida de ${formatPct(resumo.margemLucroPct)})`
          : ''
      }`,
      metaLucro != null && metaLucro > 0 ? `- Meta de Lucro: ${formatBrl(metaLucro)}` : '',
      metaFaturamento != null && metaFaturamento > 0
        ? `- Meta de Faturamento: ${formatBrl(metaFaturamento)}`
        : '',
      metaFluxo != null && metaFluxo > 0 ? `- Meta de Fluxo de Caixa: ${formatBrl(metaFluxo)}` : '',
      `- Fluxo de Caixa total do período: ${formatBrl(resumo.totalPeriodo)}`,
      '',
      'AÇÕES',
    ]
    for (const g of grupos) {
      linhas.push(`${g.rotulo.toUpperCase()}`)
      for (const a of g.acoes) {
        linhas.push(`- [${a.origem}] ${a.titulo}`)
        linhas.push(`  ${a.texto}`)
      }
      linhas.push('')
    }
    navigator.clipboard.writeText(linhas.filter((l) => l !== undefined).join('\n'))
    toast({
      title: 'Plano de Ação copiado',
      description: 'O texto integral do plano foi copiado para a área de transferência.',
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0 gap-0 bg-slate-100/90 border-slate-300">
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs print:hidden">
          <div>
            <DialogTitle className="text-sm font-bold text-[#0B1F3A]">
              Plano de Ação — Análise Geral (Padrão A4)
            </DialogTitle>
            <p className="text-xs text-slate-500">
              {empresaNome} · Exercício {ano}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ControleOrientacaoImpressao />
            <BotaoExportarExcel
              documentId="plano-acao-analise-geral-document"
              tituloRelatorio="Plano de Ação — Análise Geral"
              nomeBaseArquivo="plano-acao-analise-geral"
              exercicio={ano}
              desabilitado={plano.length === 0}
            />
            <Button variant="outline" size="sm" onClick={handleCopyText}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copiar texto
            </Button>
            <Button size="sm" onClick={handlePrint}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimir / PDF
            </Button>
          </div>
        </div>

        <div className="p-6 sm:p-10 bg-slate-100/60 flex justify-center print:p-0 print:bg-white">
          <div
            id="plano-acao-analise-geral-document"
            className="w-full max-w-[800px] bg-white border border-slate-300 rounded-xl shadow-lg p-8 sm:p-12 text-slate-800 text-xs leading-relaxed space-y-6 print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none print:bg-white font-sans"
          >
            {/* Cabeçalho */}
            <div className="space-y-1">
              <h1 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                Plano de Ação — Análise Geral
              </h1>
              <p className="text-slate-600">
                Empresa: <strong>{empresaNome}</strong> · Exercício: {ano} · Emitido em{' '}
                {dataEmissao}
              </p>
              <Separator className="my-3" />
            </div>

            {/* Resumo */}
            <section aria-label="Resumo do exercício" className="space-y-2">
              <h2 className="text-sm font-bold text-[#0B1F3A]">Resumo do Exercício</h2>
              <table className="w-full text-xs">
                <tbody>
                  <tr>
                    <td className="py-1 pr-4 text-slate-600">
                      Faturamento
                      {metaFaturamento != null && metaFaturamento > 0
                        ? ' (Meta: ' + formatBrl(metaFaturamento) + ')'
                        : ''}
                    </td>
                    <td className="py-1 text-right font-semibold tabular-nums">
                      {formatBrl(resumo.faturamento)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 pr-4 text-slate-600">
                      Lucro
                      {metaLucro != null && metaLucro > 0
                        ? ' (Meta: ' + formatBrl(metaLucro) + ')'
                        : ''}
                    </td>
                    <td className="py-1 text-right font-semibold tabular-nums">
                      {formatBrl(resumo.lucro)}
                      {resumo.margemLucroPct != null && (
                        <span className="text-slate-500">
                          {' '}
                          · {formatPct(resumo.margemLucroPct)}
                        </span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 pr-4 text-slate-600">
                      Fluxo de Caixa total do período
                      {metaFluxo != null && metaFluxo > 0
                        ? ' (Meta: ' + formatBrl(metaFluxo) + ')'
                        : ''}
                    </td>
                    <td className="py-1 text-right font-semibold tabular-nums">
                      {formatBrl(resumo.totalPeriodo)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            <Separator />

            {/* Ações priorizadas */}
            <section aria-label="Ações priorizadas" className="space-y-4">
              <h2 className="text-sm font-bold text-[#0B1F3A]">Ações Priorizadas</h2>
              {grupos.length === 0 ? (
                <p className="text-slate-600">
                  Nenhuma ação recomendada: indicadores, Fluxo de Caixa e Lucro em situação
                  saudável.
                </p>
              ) : (
                grupos.map((g) => (
                  <div key={g.chave} className="space-y-2">
                    <span
                      className={cn(
                        'inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                        g.cor,
                      )}
                    >
                      {g.rotulo}
                    </span>
                    <ol className="space-y-3">
                      {g.acoes.map((a, idx) => (
                        <li key={`${a.origem}-${idx}`} className="break-inside-avoid">
                          <p className="font-semibold">
                            {idx + 1}. {a.titulo}
                          </p>
                          <p className="text-slate-600">{a.texto}</p>
                          <p className="text-[10px] uppercase tracking-wide text-slate-400">
                            Origem: {a.origem}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))
              )}
            </section>

            <DocumentPrintFooter
              documentTitle="Plano de Ação — Análise Geral"
              empresaNome={empresaNome}
              exercicioAno={ano}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default ModalPdfPlanoAcaoGeral
