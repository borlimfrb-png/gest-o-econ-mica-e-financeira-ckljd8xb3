import { useMemo } from 'react'

import { Printer, Copy } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useToast } from '@/hooks/use-toast'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { ControleOrientacaoImpressao } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import {
  REGIMES_ROTULOS,
  type ResultadoCalculoVeiculo,
} from '@/lib/formacaoPrecoTransportesCalculo'

const fmtBrl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtNum = (v: number, casas = 2) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })
const SEM_DADO = '—'

interface ModalPdfFormacaoPrecoTransportesProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  empresaNome: string
  regime: string | null
  veiculo: ResultadoCalculoVeiculo | null
  comparativos: ResultadoCalculoVeiculo[]
  precoMaisBarato?: number | null
  precoMaisCaro?: number | null
}

export function ModalPdfFormacaoPrecoTransportes({
  open,
  onOpenChange,
  empresaNome,
  regime,
  veiculo,
  comparativos,
  precoMaisBarato,
  precoMaisCaro,
}: ModalPdfFormacaoPrecoTransportesProps) {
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

  const handlePrint = () => window.print()

  const handleCopyText = () => {
    if (!veiculo) return
    const linhas: string[] = [
      'RELATÓRIO DE FORMAÇÃO DE PREÇO — TRANSPORTES',
      `Empresa: ${empresaNome}`,
      `Emitido em: ${dataEmissao}`,
      `Regime: ${regime ?? 'Não identificado'}`,
      '',
      'DADOS DO VEÍCULO',
      `- Placa: ${veiculo.veiculo.placa}`,
      `- Tipo: ${veiculo.veiculo.tipo || SEM_DADO}`,
      `- Custos fixos mensais: ${fmtBrl(veiculo.custosFixosMensais)}`,
      `- Km mensal: ${veiculo.kmMensal > 0 ? fmtNum(veiculo.kmMensal, 0) : SEM_DADO}`,
      '',
      'DECOMPOSIÇÃO DO PREÇO DO KM',
      `- Custo fixo/km: ${fmtBrl(veiculo.decomposicao.custoFixoKm)}`,
      `- Custo variável/km: ${fmtBrl(veiculo.decomposicao.custoVariavelKm)}`,
      `- Custo base/km: ${fmtBrl(veiculo.decomposicao.custoBaseKm)}`,
      `- Custo financeiro do prazo: ${fmtBrl(veiculo.decomposicao.custoFinanceiroPrazoKm)}`,
      `- Impostos/km: ${regime ? fmtBrl(veiculo.decomposicao.impostos) : SEM_DADO}`,
      `- Margem/km: ${fmtBrl(veiculo.decomposicao.margem)}`,
      `- PREÇO FINAL DO KM: ${fmtBrl(veiculo.precoKm)}`,
    ]
    if (comparativos.length > 1) {
      linhas.push('', 'COMPARATIVO ENTRE VEÍCULOS')
      for (const r of comparativos) {
        linhas.push(`- ${r.veiculo.placa}: ${fmtBrl(r.precoKm)}`)
      }
    }
    navigator.clipboard.writeText(linhas.join('\n'))
    toast({
      title: 'Relatório copiado',
      description: 'O texto integral do relatório foi copiado para a área de transferência.',
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0 gap-0 bg-slate-100/90 border-slate-300">
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs print:hidden">
          <div>
            <DialogTitle className="text-sm font-bold text-[#0B1F3A]">
              Relatório de Formação de Preço — Transportes (Padrão A4)
            </DialogTitle>
            <p className="text-xs text-slate-500">
              {empresaNome} · {veiculo ? `Veículo ${veiculo.veiculo.placa}` : 'Sem veículo'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ControleOrientacaoImpressao />
            <BotaoExportarExcel
              documentId="formacao-preco-transportes-document"
              tituloRelatorio="Relatório de Formação de Preço — Transportes"
              nomeBaseArquivo="formacao-preco-transportes"
              desabilitado={!veiculo}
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
            id="formacao-preco-transportes-document"
            className="w-full max-w-[800px] bg-white border border-slate-300 rounded-xl shadow-lg p-8 sm:p-12 text-slate-800 text-xs leading-relaxed space-y-6 print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none print:bg-white font-sans"
          >
            {/* Cabeçalho */}
            <div className="space-y-1">
              <h1 className="text-lg font-bold tracking-tight text-[#0B1F3A]">
                Relatório de Formação de Preço — Transportes
              </h1>
              <p className="text-slate-600">
                Empresa: <strong>{empresaNome}</strong> · Emitido em {dataEmissao}
                {regime ? ` · Regime: ${regime}` : ' · Regime: Não identificado'}
              </p>
              <Separator className="my-3" />
            </div>

            {!veiculo ? (
              <p className="text-slate-600">
                Sem veículo selecionado — o relatório será gerado quando um veículo estiver
                disponível para a empresa ativa.
              </p>
            ) : (
              <>
                {/* Dados do veículo */}
                <section aria-label="Dados do veículo" className="space-y-2">
                  <h2 className="text-sm font-bold text-[#0B1F3A]">Dados do Veículo</h2>
                  <table className="w-full text-xs">
                    <tbody>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Placa</td>
                        <td className="py-1 text-right font-semibold">{veiculo.veiculo.placa}</td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Tipo</td>
                        <td className="py-1 text-right font-semibold">
                          {veiculo.veiculo.tipo || SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Custos fixos mensais</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {veiculo.custosFixosMensais > 0
                            ? fmtBrl(veiculo.custosFixosMensais)
                            : SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Km mensal</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {veiculo.kmMensal > 0 ? fmtNum(veiculo.kmMensal, 0) : SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Dias operacionais</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {veiculo.diasOperacionais > 0
                            ? fmtNum(veiculo.diasOperacionais, 0)
                            : SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Km por dia</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {veiculo.kmPorDia > 0 ? fmtNum(veiculo.kmPorDia, 1) : SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Consumo (km/L)</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {veiculo.consumoKmL > 0 ? fmtNum(veiculo.consumoKmL, 2) : SEM_DADO}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>

                <Separator />

                {/* Decomposição do preço do km */}
                <section aria-label="Decomposição do preço do km" className="space-y-2">
                  <h2 className="text-sm font-bold text-[#0B1F3A]">
                    Decomposição do Preço do Quilômetro
                  </h2>
                  <table className="w-full text-xs">
                    <tbody>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Custo fixo/km</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {fmtBrl(veiculo.decomposicao.custoFixoKm)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Custo variável/km</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {fmtBrl(veiculo.decomposicao.custoVariavelKm)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">Custo base/km</td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {fmtBrl(veiculo.decomposicao.custoBaseKm)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">
                          Custo financeiro do prazo ({fmtNum(veiculo.fatorPrazo * 100, 2)}%)
                        </td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {fmtBrl(veiculo.decomposicao.custoFinanceiroPrazoKm)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">
                          Impostos ({regime ? REGIMES_ROTULOS[regime as never] : SEM_DADO})
                        </td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {regime ? fmtBrl(veiculo.decomposicao.impostos) : SEM_DADO}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1 pr-4 text-slate-600">
                          Margem de lucro ({fmtNum(veiculo.margemPct, 1)}%)
                        </td>
                        <td className="py-1 text-right font-semibold tabular-nums">
                          {fmtBrl(veiculo.decomposicao.margem)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 break-inside-avoid">
                    <span className="text-sm font-bold text-[#0B1F3A]">Preço final do km</span>
                    <span className="text-base font-bold tabular-nums text-[#0B1F3A]">
                      {fmtBrl(veiculo.precoKm)}/km
                    </span>
                  </div>
                </section>

                <Separator />

                {/* Comparativo entre veículos */}
                {comparativos.length > 1 && (
                  <section aria-label="Comparativo entre veículos" className="space-y-2">
                    <h2 className="text-sm font-bold text-[#0B1F3A]">Comparativo entre Veículos</h2>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-300">
                          <th className="py-1 text-left text-slate-600">Veículo</th>
                          <th className="py-1 text-right text-slate-600">Custo fixo/km</th>
                          <th className="py-1 text-right text-slate-600">Custo variável/km</th>
                          <th className="py-1 text-right text-slate-600">Prazo/km</th>
                          <th className="py-1 text-right text-slate-600">Impostos/km</th>
                          <th className="py-1 text-right text-slate-600">Margem/km</th>
                          <th className="py-1 text-right text-slate-600 font-bold">Preço/km</th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparativos.map((r) => {
                          const ehBarato = precoMaisBarato != null && r.precoKm === precoMaisBarato
                          const ehCaro = precoMaisCaro != null && r.precoKm === precoMaisCaro
                          return (
                            <tr key={r.veiculo.id} className="border-b border-slate-200">
                              <td className="py-1 font-medium">
                                {r.veiculo.placa}{' '}
                                {ehBarato && (
                                  <Badge className="bg-emerald-100 text-emerald-800">
                                    Mais barato
                                  </Badge>
                                )}
                                {ehCaro && (
                                  <Badge className="bg-red-100 text-red-800">Mais caro</Badge>
                                )}
                              </td>
                              <td className="py-1 text-right tabular-nums">
                                {fmtBrl(r.decomposicao.custoFixoKm)}
                              </td>
                              <td className="py-1 text-right tabular-nums">
                                {fmtBrl(r.decomposicao.custoVariavelKm)}
                              </td>
                              <td className="py-1 text-right tabular-nums">
                                {fmtBrl(r.decomposicao.custoFinanceiroPrazoKm)}
                              </td>
                              <td className="py-1 text-right tabular-nums">
                                {r.tributos.regime ? fmtBrl(r.decomposicao.impostos) : SEM_DADO}
                              </td>
                              <td className="py-1 text-right tabular-nums">
                                {fmtBrl(r.decomposicao.margem)}
                              </td>
                              <td className="py-1 text-right tabular-nums font-semibold">
                                {fmtBrl(r.precoKm)}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </section>
                )}

                {regime === null && (
                  <p className="text-xs text-slate-500">
                    Observação: o regime de apuração da empresa não está identificado — os impostos
                    não foram calculados neste relatório.
                  </p>
                )}
              </>
            )}

            <DocumentPrintFooter
              documentTitle="Relatório de Formação de Preço — Transportes"
              empresaNome={empresaNome}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default ModalPdfFormacaoPrecoTransportes
