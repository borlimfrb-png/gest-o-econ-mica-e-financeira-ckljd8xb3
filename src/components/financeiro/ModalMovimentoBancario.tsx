/**
 * Modal de lançamento de movimento bancário (Controle Bancário).
 * Tipos: depósito (entrada), retirada (saída) e transferência entre contas.
 * Transferência é gravada como DOIS movimentos linkados por transferencia_id
 * (s| = saída na origem, e| = entrada no destino — ver controleBancarioService).
 * Campos conforme migração 0128: sem documento/observações (não existem lá).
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { parseNumeroBrl, formatarMoedaBrl } from '@/lib/inputValorBrl'
import {
  movimentosBancariosService,
  controleBancarioService,
  type ContaBancariaRecord,
  type MovimentoBancarioRecord,
  type TipoMovimentoBancario,
} from '@/services/controleBancarioService'

export interface MovimentoFormValores {
  tipo: TipoMovimentoBancario
  conta: string
  conta_destino: string
  data: string
  valor: string
  descricao: string
}

const vazio: MovimentoFormValores = {
  tipo: 'deposito',
  conta: '',
  conta_destino: '',
  data: new Date().toISOString().slice(0, 10),
  valor: '',
  descricao: '',
}

interface Props {
  aberto: boolean
  onFechar: () => void
  movimento: MovimentoBancarioRecord | null
  contas: ContaBancariaRecord[]
  empresaId: string
  onSalvo: () => void
}

function rotuloConta(c: ContaBancariaRecord | undefined): string {
  if (!c) return ''
  return [c.banco, c.agencia ? `ag. ${c.agencia}` : '', c.conta ? `c/c ${c.conta}` : '']
    .filter(Boolean)
    .join(' · ')
}

export function ModalMovimentoBancario({
  aberto,
  onFechar,
  movimento,
  contas,
  empresaId,
  onSalvo,
}: Props) {
  const { toast } = useToast()
  const [valores, setValores] = useState<MovimentoFormValores>(vazio)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    if (movimento) {
      const isTransferencia = movimento.tipo === 'transferencia'
      const sentidoSaida = (movimento.transferencia_id || '').startsWith('s|')
      setValores({
        tipo: movimento.tipo,
        // Transferência: abre pela metade saída (origem); a entrada mostra a
        // origem como conta e a metade saída como destino (não editável por parte).
        conta:
          isTransferencia && !sentidoSaida
            ? (movimento.transferencia_id || '').split('|')[2] || movimento.conta_bancaria
            : movimento.conta_bancaria,
        conta_destino: movimento.conta_bancaria,
        data: (movimento.data || '').slice(0, 10),
        valor: movimento.valor != null ? String(movimento.valor) : '',
        descricao: movimento.descricao || '',
      })
    } else {
      setValores({ ...vazio })
    }
  }, [aberto, movimento])

  const set = <K extends keyof MovimentoFormValores>(campo: K, valor: MovimentoFormValores[K]) =>
    setValores((v) => ({ ...v, [campo]: valor }))

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro global antes de lançar movimentos.',
      })
      return
    }
    if (!valores.conta) {
      toast({ variant: 'destructive', title: 'Selecione a conta bancária' })
      return
    }
    if (
      valores.tipo === 'transferencia' &&
      (!valores.conta_destino || valores.conta_destino === valores.conta)
    ) {
      toast({
        variant: 'destructive',
        title: 'Transferência inválida',
        description: 'A conta de destino deve ser diferente da conta de origem.',
      })
      return
    }
    const valor = parseNumeroBrl(valores.valor) ?? 0
    if (!(valor > 0)) {
      toast({ variant: 'destructive', title: 'Informe um valor maior que zero' })
      return
    }
    setSalvando(true)
    try {
      if (valores.tipo === 'transferencia') {
        await controleBancarioService.criarTransferencia({
          empresa: empresaId,
          contaOrigem: valores.conta,
          contaDestino: valores.conta_destino,
          data: valores.data,
          valor,
          descricao: valores.descricao,
        })
        toast({
          title: 'Transferência registrada',
          description: 'Saída na origem e entrada no destino.',
        })
      } else if (movimento && movimento.tipo !== 'transferencia') {
        await movimentosBancariosService.update(movimento.id, {
          conta_bancaria: valores.conta,
          data: valores.data,
          valor,
          descricao: valores.descricao,
        })
        toast({ title: 'Movimento atualizado' })
      } else {
        await movimentosBancariosService.create({
          empresa: empresaId,
          conta_bancaria: valores.conta,
          tipo: valores.tipo,
          data: valores.data,
          valor,
          descricao: valores.descricao,
        })
        toast({ title: 'Movimento lançado' })
      }
      onSalvo()
      onFechar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao salvar movimento:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar movimento',
        description: 'Verifique os dados e tente novamente.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const rotuloTipo: Record<TipoMovimentoBancario, string> = {
    deposito: 'Depósito (entrada)',
    retirada: 'Retirada (saída)',
    transferencia: 'Transferência entre contas',
  }
  const editandoTransferencia = Boolean(movimento && movimento.tipo === 'transferencia')

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{movimento ? 'Editar movimento' : 'Lançar movimento'}</DialogTitle>
          <DialogDescription>
            {valores.tipo === 'transferencia'
              ? 'A transferência grava a saída na conta de origem e a entrada na conta de destino.'
              : 'Movimento de entrada (depósito) ou saída (retirada) em uma conta.'}
          </DialogDescription>
        </DialogHeader>

        {editandoTransferencia && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Transferência não é editável por parte. Para corrigir, exclua a transferência e lance
            novamente com os dados corretos.
          </p>
        )}

        <form onSubmit={salvar} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="mv-tipo">Tipo de movimento *</Label>
            <Select
              value={valores.tipo}
              onValueChange={(v) => set('tipo', v as TipoMovimentoBancario)}
              disabled={Boolean(movimento)}
            >
              <SelectTrigger id="mv-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(rotuloTipo) as TipoMovimentoBancario[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {rotuloTipo[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mv-conta">
                {valores.tipo === 'transferencia' ? 'Conta de origem *' : 'Conta bancária *'}
              </Label>
              <Select
                value={valores.conta}
                onValueChange={(v) => set('conta', v)}
                disabled={editandoTransferencia}
              >
                <SelectTrigger id="mv-conta">
                  <SelectValue placeholder="Selecione…" />
                </SelectTrigger>
                <SelectContent>
                  {contas.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {rotuloConta(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {valores.tipo === 'transferencia' && (
              <div className="space-y-1.5">
                <Label htmlFor="mv-conta-destino">Conta de destino *</Label>
                <Select
                  value={valores.conta_destino}
                  onValueChange={(v) => set('conta_destino', v)}
                  disabled={editandoTransferencia}
                >
                  <SelectTrigger id="mv-conta-destino">
                    <SelectValue placeholder="Selecione…" />
                  </SelectTrigger>
                  <SelectContent>
                    {contas
                      .filter((c) => c.id !== valores.conta)
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {rotuloConta(c)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mv-data">Data *</Label>
              <Input
                id="mv-data"
                type="date"
                value={valores.data}
                onChange={(e) => set('data', e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mv-valor">Valor (R$) *</Label>
              <Input
                id="mv-valor"
                value={valores.valor}
                onChange={(e) => set('valor', e.target.value)}
                placeholder="0,00"
                inputMode="decimal"
                autoComplete="off"
                required
              />
              <p className="text-[11px] text-muted-foreground">
                Informado: {formatarMoedaBrl(parseNumeroBrl(valores.valor) ?? 0)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mv-descricao">Descrição</Label>
            <Input
              id="mv-descricao"
              value={valores.descricao}
              onChange={(e) => set('descricao', e.target.value)}
              placeholder="Ex.: Depósito de clientes"
              autoComplete="off"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || editandoTransferencia}>
              {salvando ? 'Salvando…' : movimento ? 'Salvar alterações' : 'Lançar movimento'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
