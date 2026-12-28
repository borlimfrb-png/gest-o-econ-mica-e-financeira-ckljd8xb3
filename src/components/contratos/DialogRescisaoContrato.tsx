import { useMemo, useState } from 'react'
import { AlertTriangle, FileX2, Loader2, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type { ContratoRecord } from '@/types/finance'
import {
  calcularDataEncerramento,
  rescisaoContratoService,
  type ResultadoRescisao,
} from '@/services/rescisaoContratoService'

/**
 * Diálogo de rescisão contratual (28/12/2026).
 *
 * A cláusula quinta do contrato dá a qualquer das partes o direito de rescindir
 * com aviso prévio de 30 dias, sem multa e sem cobrar as mensalidades
 * remanescentes. Este diálogo é o que leva isso para o financeiro: mostra ao
 * usuário, ANTES de confirmar, exatamente o que vai acontecer — quais parcelas
 * caem e quais permanecem — porque apagar título a receber é irreversível.
 */
export function DialogRescisaoContrato({
  aberto,
  contrato,
  parcelas,
  onFechar,
  onConcluido,
}: {
  aberto: boolean
  contrato: ContratoRecord | null
  parcelas: Array<{
    id: string
    vencimento: string
    valor: number
    status?: string
    parcela?: number
  }>
  onFechar: () => void
  onConcluido: (resultado: ResultadoRescisao) => void
}) {
  const { toast } = useToast()
  const hoje = new Date().toISOString().slice(0, 10)
  const [dataAviso, setDataAviso] = useState(hoje)
  const [motivo, setMotivo] = useState('')
  const [processando, setProcessando] = useState(false)

  const dataEncerramento = useMemo(() => calcularDataEncerramento(dataAviso), [dataAviso])

  // Prévia do que será cancelado: pendentes com vencimento depois do encerramento.
  const previa = useMemo(() => {
    const limite = dataEncerramento
    const cancelar = parcelas.filter(
      (p) => p.status !== 'Pago' && (p.vencimento || '').slice(0, 10) > limite,
    )
    const permanecem = parcelas.filter(
      (p) => !(p.status !== 'Pago' && (p.vencimento || '').slice(0, 10) > limite),
    )
    return {
      cancelar,
      permanecem,
      valorCancelado: cancelar.reduce((s, p) => s + (Number(p.valor) || 0), 0),
      valorPermanece: permanecem.reduce((s, p) => s + (Number(p.valor) || 0), 0),
      pagas: parcelas.filter((p) => p.status === 'Pago').length,
    }
  }, [parcelas, dataEncerramento])

  const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  const formatarData = (iso?: string) => {
    if (!iso) return '—'
    const [a, m, d] = iso.slice(0, 10).split('-')
    return `${d}/${m}/${a}`
  }

  const confirmar = async () => {
    if (!contrato) return
    setProcessando(true)
    try {
      const resultado = await rescisaoContratoService.rescindir({
        contratoId: contrato.id,
        dataAviso,
        motivo,
      })
      toast({
        title: 'Contrato rescindido',
        description: `${resultado.parcelasCanceladas} parcela(s) cancelada(s) — ${fmt(resultado.valorCancelado)} que não serão cobrados. ${resultado.parcelasMantidas} mantida(s).`,
      })
      onConcluido(resultado)
      onFechar()
    } catch (err) {
      console.error('Falha ao rescindir contrato', err)
      toast({
        variant: 'destructive',
        title: 'Não foi possível rescindir',
        description: 'Nada foi alterado. Tente novamente e, se persistir, verifique as permissões.',
      })
    } finally {
      setProcessando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && !processando && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <FileX2 className="w-4 h-4 text-amber-600" />
            Encerrar contrato por rescisão
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600">
            Aplica a cláusula de rescisão: aviso prévio de 30 dias, sem multa e sem cobrança das
            mensalidades remanescentes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Data do aviso de rescisão *
              </Label>
              <Input
                type="date"
                value={dataAviso}
                onChange={(e) => setDataAviso(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Encerramento (aviso + 30 dias)
              </Label>
              <div className="h-9 flex items-center px-3 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800">
                {formatarData(dataEncerramento)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">Motivo (opcional)</Label>
            <Textarea
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: encerramento das atividades, mudança de consultoria, acordo entre as partes."
              className="text-xs resize-y"
            />
          </div>

          {/* Prévia do impacto */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200">
              <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
                O que vai acontecer
              </p>
            </div>
            <div className="p-3 space-y-2 text-xs">
              <div className="flex items-start gap-2 text-rose-800">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <p>
                  <strong>{previa.cancelar.length} parcela(s)</strong> em aberto com vencimento
                  depois de {formatarData(dataEncerramento)} serão <strong>canceladas</strong> —
                  total de <strong className="font-mono">{fmt(previa.valorCancelado)}</strong> que
                  deixa de ser cobrado.
                </p>
              </div>
              <div className="flex items-start gap-2 text-emerald-800">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <p>
                  <strong>{previa.permanecem.length} parcela(s)</strong> permanecem (
                  <span className="font-mono">{fmt(previa.valorPermanece)}</span>): as vencidas
                  dentro do aviso — serviço prestado — e <strong>{previa.pagas} já paga(s)</strong>,
                  que nunca são apagadas.
                </p>
              </div>
              {previa.cancelar.length === 0 && (
                <p className="text-[11px] text-slate-500">
                  Nenhuma parcela vence depois do encerramento: o contrato só será marcado como
                  encerrado, sem cancelar título nenhum.
                </p>
              )}
            </div>
          </div>

          {previa.cancelar.length > 0 && (
            <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="p-1.5 text-left font-semibold text-slate-600">Parcela</th>
                    <th className="p-1.5 text-left font-semibold text-slate-600">Vencimento</th>
                    <th className="p-1.5 text-right font-semibold text-slate-600">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {previa.cancelar.map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="p-1.5 text-slate-700">
                        {p.parcela ? `#${p.parcela}` : '—'}
                        <Badge variant="outline" className="ml-1.5 text-[9px] px-1 py-0">
                          cancela
                        </Badge>
                      </td>
                      <td className="p-1.5 font-mono">{formatarData(p.vencimento)}</td>
                      <td className="p-1.5 text-right font-mono">{fmt(Number(p.valor) || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[11px] text-slate-500">
            Esta ação apaga títulos a receber pendentes e não pode ser desfeita. Nenhum lançamento
            contábil é afetado.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onFechar}
            disabled={processando}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={confirmar}
            disabled={processando || !dataAviso}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
          >
            {processando ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileX2 className="w-3.5 h-3.5" />
            )}
            {processando ? 'Encerrando...' : 'Confirmar rescisão'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
