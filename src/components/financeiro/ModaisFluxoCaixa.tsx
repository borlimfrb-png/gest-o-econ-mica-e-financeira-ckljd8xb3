/**
 * Modais auxiliares do Fluxo de Caixa (tesouraria): confirmação de exclusão
 * de lançamento manual e edição do saldo inicial do ano
 * (config_saldo_inicial, chave empresa+ano).
 */
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { formatarMoedaBrl, parseNumeroBrl } from '@/lib/inputValorBrl'
import { caixaService, type LancamentoCaixaRecord } from '@/services/titulosService'

/** Diálogo simples de confirmação de exclusão de lançamento. */
export function DialogExcluirLancamento({
  open,
  onFechar,
  lancamento,
}: {
  open: boolean
  onFechar: () => void
  lancamento: LancamentoCaixaRecord | null
}) {
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  if (!lancamento) return null

  async function excluir() {
    if (!lancamento) return
    setSalvando(true)
    try {
      await caixaService.excluirLancamento(lancamento.id)
      toast({ title: 'Lançamento excluído com sucesso' })
      onFechar()
    } catch {
      toast({ title: 'Erro ao excluir lançamento', variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(abrir) => {
        if (!abrir) onFechar()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir lançamento</DialogTitle>
          <DialogDescription>
            Excluir a {lancamento.tipo === 'entrada' ? 'entrada' : 'saída'} de{' '}
            <span className="font-semibold">{formatarMoedaBrl(Number(lancamento.valor) || 0)}</span>{' '}
            ({lancamento.descricao || 'sem descrição'})? Esta ação não pode ser desfeita.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={excluir} disabled={salvando}>
            {salvando ? 'Excluindo…' : 'Excluir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Modal do saldo inicial do ano. */
export function ModalSaldoInicial({
  aberto,
  onFechar,
  saldoAtual,
  onSalvar,
}: {
  aberto: boolean
  onFechar: () => void
  saldoAtual: number
  onSalvar: (saldo: number) => Promise<void>
}) {
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  const valorLido = parseNumeroBrl(texto)
  const invalido = valorLido === undefined || salvando

  async function salvar() {
    if (valorLido === undefined) return
    setSalvando(true)
    try {
      await onSalvar(valorLido)
      toast({ title: 'Saldo inicial salvo com sucesso' })
      onFechar()
    } catch (e) {
      toast({
        title: 'Erro ao salvar saldo inicial',
        description: e instanceof Error ? e.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(abrir) => {
        if (!abrir) onFechar()
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Saldo inicial do ano</DialogTitle>
          <DialogDescription>
            O acumulado do ano parte deste valor. Fica gravado por empresa + ano.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="caixa-saldo-inicial">Saldo em 01/01 (R$)</Label>
          <Input
            id="caixa-saldo-inicial"
            inputMode="decimal"
            placeholder="0,00"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Saldo atual gravado: {formatarMoedaBrl(saldoAtual)}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="button" onClick={salvar} disabled={invalido}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
