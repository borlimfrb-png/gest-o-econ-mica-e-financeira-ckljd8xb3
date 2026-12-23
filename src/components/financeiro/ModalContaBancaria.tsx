/**
 * Modal de criação/edição de conta bancária (cadastro do Controle Bancário).
 * Também usado para DESATIVAR/reativar (o campo ativo fica no formulário).
 * Padrão visual do ModalTituloFinanceiro: Dialog com max-h-[90dvh]
 * overflow-y-auto overscroll-contain (corrige congelamento de scroll).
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
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { parseNumeroBrl, formatarMoedaBrl } from '@/lib/inputValorBrl'
import {
  contasBancariasService,
  type ContaBancariaRecord,
} from '@/services/controleBancarioService'

export interface ContaBancariaFormValores {
  banco: string
  agencia: string
  conta: string
  apelido: string
  cor: string
  saldo_inicial: string
  ativo: boolean
  observacoes: string
}

export const CORES_CONTA_BANCARIA = [
  '#3b82f6', // azul
  '#10b981', // esmeralda
  '#f59e0b', // âmbar
  '#ef4444', // vermelho
  '#8b5cf6', // violeta
  '#06b6d4', // ciano
  '#ec4899', // rosa
  '#84cc16', // lima
]

const vazio: ContaBancariaFormValores = {
  banco: '',
  agencia: '',
  conta: '',
  apelido: '',
  cor: CORES_CONTA_BANCARIA[0],
  saldo_inicial: '',
  ativo: true,
  observacoes: '',
}

interface Props {
  aberto: boolean
  onFechar: () => void
  conta: ContaBancariaRecord | null
  empresaId: string
  onSalvo: () => void
}

export function ModalContaBancaria({ aberto, onFechar, conta, empresaId, onSalvo }: Props) {
  const { toast } = useToast()
  const [valores, setValores] = useState<ContaBancariaFormValores>(vazio)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    if (conta) {
      setValores({
        banco: conta.banco || '',
        agencia: conta.agencia || '',
        conta: conta.conta || '',
        apelido: conta.apelido || '',
        cor: conta.cor || CORES_CONTA_BANCARIA[0],
        saldo_inicial:
          Number(conta.saldo_inicial) !== 0 ? String(Number(conta.saldo_inicial) || 0) : '',
        ativo: conta.ativo !== false,
        observacoes: conta.observacoes || '',
      })
    } else {
      setValores({ ...vazio })
    }
  }, [aberto, conta])

  const set = <K extends keyof ContaBancariaFormValores>(
    campo: K,
    valor: ContaBancariaFormValores[K],
  ) => setValores((v) => ({ ...v, [campo]: valor }))

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro global antes de cadastrar uma conta bancária.',
      })
      return
    }
    if (!valores.banco.trim()) {
      toast({ variant: 'destructive', title: 'Informe o nome do banco' })
      return
    }
    const saldoInicial = parseNumeroBrl(valores.saldo_inicial) ?? 0
    setSalvando(true)
    try {
      const dados = {
        banco: valores.banco,
        agencia: valores.agencia,
        conta: valores.conta,
        apelido: valores.apelido,
        cor: valores.cor,
        saldo_inicial: saldoInicial,
        ativo: valores.ativo,
        observacoes: valores.observacoes,
      }
      if (conta) {
        await contasBancariasService.update(conta.id, dados)
        toast({ title: 'Conta bancária atualizada' })
      } else {
        await contasBancariasService.create({ ...dados, empresa: empresaId })
        toast({ title: 'Conta bancária cadastrada' })
      }
      onSalvo()
      onFechar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao salvar conta bancária:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar conta bancária',
        description: 'Verifique os dados e tente novamente.',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{conta ? 'Editar conta bancária' : 'Nova conta bancária'}</DialogTitle>
          <DialogDescription>
            Cadastro do banco com saldo inicial — o saldo atual é calculado (inicial + entradas −
            saídas).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={salvar} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="cb-banco">Banco *</Label>
            <Input
              id="cb-banco"
              value={valores.banco}
              onChange={(e) => set('banco', e.target.value)}
              placeholder="Ex.: Banco do Brasil"
              autoComplete="off"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cb-agencia">Agência</Label>
              <Input
                id="cb-agencia"
                value={valores.agencia}
                onChange={(e) => set('agencia', e.target.value)}
                placeholder="1234-5"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cb-conta">Conta</Label>
              <Input
                id="cb-conta"
                value={valores.conta}
                onChange={(e) => set('conta', e.target.value)}
                placeholder="98765-4"
                autoComplete="off"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cb-apelido">Apelido</Label>
              <Input
                id="cb-apelido"
                value={valores.apelido}
                onChange={(e) => set('apelido', e.target.value)}
                placeholder="Ex.: Conta matriz"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cb-saldo-inicial">Saldo inicial (R$)</Label>
              <Input
                id="cb-saldo-inicial"
                value={valores.saldo_inicial}
                onChange={(e) => set('saldo_inicial', e.target.value)}
                placeholder="0,00"
                inputMode="decimal"
                autoComplete="off"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Cor de identificação</Label>
            <div
              className="flex flex-wrap items-center gap-2"
              role="radiogroup"
              aria-label="Cor da conta"
            >
              {CORES_CONTA_BANCARIA.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={valores.cor === c}
                  aria-label={`Cor ${c}`}
                  onClick={() => set('cor', c)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    valores.cor === c ? 'scale-110 border-slate-700' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Selecionada: {valores.cor} · Saldo inicial informado:{' '}
              {formatarMoedaBrl(parseNumeroBrl(valores.saldo_inicial) ?? 0)}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cb-observacoes">Observações</Label>
            <Textarea
              id="cb-observacoes"
              value={valores.observacoes}
              onChange={(e) => set('observacoes', e.target.value)}
              rows={2}
              placeholder="Observações internas (opcional)"
            />
          </div>

          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <Label htmlFor="cb-ativo" className="text-sm font-medium">
                Conta ativa
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Contas inativas saem dos cards e das listas de movimento.
              </p>
            </div>
            <Switch
              id="cb-ativo"
              checked={valores.ativo}
              onCheckedChange={(v) => set('ativo', v)}
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? 'Salvando…' : conta ? 'Salvar alterações' : 'Cadastrar conta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
