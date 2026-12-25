/**
 * Modal "Dar baixa" de um título (Contas a Pagar / Contas a Receber).
 * Padrão do projeto: Dialog com max-h-[90dvh] overflow-y-auto
 * overscroll-contain, sem overlay manual (padrão ModalPdfPlanoAcaoGeral).
 *
 * Baixas parciais acumuladas: saldo = valor − soma das baixas.
 * Estorno: excluir a baixa → título volta ao status anterior (feito pela
 * listagem: a baixa sai, o status recalcula).
 */
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from '@/hooks/use-toast'
import { formatarMoedaBrl } from '@/lib/inputValorBrl'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import type { TituloComBaixas } from '@/services/titulosService'
import { titulosService } from '@/services/titulosService'
import type { ContaBancariaLike } from '@/lib/matchContaBancaria'

interface Props {
  aberto: boolean
  onFechar: () => void
  item: TituloComBaixas | null
  tipo: 'pagar' | 'receber'
  empresaId: string
  userId: string
  onBaixado: () => void
  onExcluirBaixa: (baixaId: string) => void
  baixasDoTitulo: { id: string; valor_pago: number; data_pagamento: string }[]
  /** Contas bancárias do Controle Bancário (filtro global aplicado pela tela). */
  contasBancarias: ContaBancariaLike[]
}

const ROTULO_PARTE = { pagar: 'Fornecedor/credor', receber: 'Cliente' }

export function ModalBaixaTitulo({
  aberto,
  onFechar,
  item,
  tipo,
  empresaId,
  userId,
  onBaixado,
  onExcluirBaixa,
  baixasDoTitulo,
  contasBancarias,
}: Props) {
  const [valorTexto, setValorTexto] = useState('')
  const [dataPagamento, setDataPagamento] = useState('')
  const [forma, setForma] = useState('')
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  /** Conta de destino do movimento bancário da baixa (opcional). */
  const [contaBancaria, setContaBancaria] = useState('')

  const saldo = item?.saldo ?? 0

  useEffect(() => {
    if (aberto && item) {
      setValorTexto(String(item.saldo.toFixed(2)).replace('.', ','))
      setDataPagamento(new Date().toISOString().slice(0, 10))
      setForma(item.titulo.forma_pagamento || '')
      setObservacao('')
      // Pré-seleciona a conta bancária vinculada ao título como destino do
      // movimento da baixa — alimenta a conciliação do Controle Bancário.
      setContaBancaria(item.titulo.conta_bancaria || '')
    }
  }, [aberto, item])

  if (!item) return null

  const valorLido = parseNumeroBrl(valorTexto) ?? 0
  const valorInvalido = valorLido <= 0 || valorLido > saldo + 0.004

  const registrar = async () => {
    if (valorInvalido) return
    setSalvando(true)
    try {
      await titulosService.criarBaixa({
        empresa: item.titulo.empresa,
        user: userId,
        tipo,
        titulo_id: item.titulo.id,
        valor_pago: valorLido,
        data_pagamento: dataPagamento,
        forma: forma || undefined,
        observacao: observacao || undefined,
        conta_bancaria: contaBancaria || undefined,
      })
      toast({
        title: tipo === 'pagar' ? 'Pagamento registrado' : 'Recebimento registrado',
        description: contaBancaria
          ? `${ROTULO_PARTE[tipo]}: ${item.titulo.parte} — ${formatarMoedaBrl(valorLido)} · Movimento bancário gerado na conta (conciliação automática).`
          : `${ROTULO_PARTE[tipo]}: ${item.titulo.parte} — ${formatarMoedaBrl(valorLido)}`,
      })
      onBaixado()
      onFechar()
    } catch {
      toast({
        title: 'Erro ao registrar baixa',
        description: 'Não foi possível gravar a baixa. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {tipo === 'pagar' ? 'Dar baixa — conta a pagar' : 'Dar baixa — conta a receber'}
          </DialogTitle>
          <DialogDescription>
            {item.titulo.parte} · {item.titulo.descricao} · Vencimento{' '}
            {item.titulo.vencimento.slice(0, 10).split('-').reverse().join('/')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground text-xs">Valor original</p>
              <p className="font-medium">{formatarMoedaBrl(item.titulo.valor)}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Já baixado</p>
              <p className="font-medium">{formatarMoedaBrl(item.totalBaixado)}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Saldo</p>
              <p className="font-semibold">{formatarMoedaBrl(saldo)}</p>
            </div>
          </div>

          {baixasDoTitulo.length > 0 && (
            <div className="rounded-md border p-2 text-xs">
              <p className="text-muted-foreground mb-1">
                Baixas registradas (clique em × p/ estornar):
              </p>
              <ul className="space-y-1">
                {baixasDoTitulo.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2">
                    <span>
                      {b.data_pagamento.slice(0, 10).split('-').reverse().join('/')} ·{' '}
                      {formatarMoedaBrl(b.valor_pago)}
                    </span>
                    <button
                      type="button"
                      aria-label="Estornar baixa"
                      className="text-destructive rounded px-1 hover:bg-destructive/10"
                      onClick={() => onExcluirBaixa(b.id)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="baixa-valor">
                Valor {tipo === 'pagar' ? 'pago' : 'recebido'} (R$)
              </Label>
              <Input
                id="baixa-valor"
                inputMode="decimal"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
              />
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => setValorTexto(String(saldo.toFixed(2)).replace('.', ','))}
                >
                  Total ({formatarMoedaBrl(saldo)})
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="baixa-data">
                Data do {tipo === 'pagar' ? 'pagamento' : 'recebimento'}
              </Label>
              <Input
                id="baixa-data"
                type="date"
                value={dataPagamento}
                onChange={(e) => setDataPagamento(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="baixa-forma">
              Forma {tipo === 'pagar' ? 'de pagamento' : 'de recebimento'} (opcional)
            </Label>
            <Input
              id="baixa-forma"
              value={forma}
              onChange={(e) => setForma(e.target.value)}
              placeholder="PIX, boleto, transferência…"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="baixa-conta-bancaria">Conta bancária (opcional)</Label>
            <Select
              value={contaBancaria}
              onValueChange={(v) => setContaBancaria(v === 'none' ? '' : v)}
            >
              <SelectTrigger id="baixa-conta-bancaria">
                <SelectValue placeholder="Opcional — destino do movimento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem conta bancária</SelectItem>
                {contasBancarias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.apelido || c.banco}
                    {c.banco && c.apelido ? ` (${c.banco})` : ''}
                    {c.agencia || c.conta
                      ? ` · ${[c.agencia, c.conta].filter(Boolean).join('/')}`
                      : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="baixa-obs">Observação (opcional)</Label>
            <Textarea
              id="baixa-obs"
              rows={2}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
            />
          </div>

          {valorLido > 0 && valorLido < saldo - 0.004 && (
            <p className="text-amber-600 text-sm">
              Baixa parcial — saldo restante: {formatarMoedaBrl(saldo - valorLido)}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={registrar} disabled={salvando || valorInvalido}>
            {salvando
              ? 'Gravando…'
              : tipo === 'pagar'
                ? 'Registrar pagamento'
                : 'Registrar recebimento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalBaixaTitulo
