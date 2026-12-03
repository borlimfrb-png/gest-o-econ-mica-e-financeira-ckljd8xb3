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
import { InputValorBrl } from '@/components/ui/input-valor-brl'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import { Loader2, Save } from 'lucide-react'
import type { VeiculoTransporte } from '@/lib/formacaoPrecoTransportesCalculo'

const TIPOS = ['Caminhão', 'Carreta', 'Van', 'Carro', 'Outro']

interface Props {
  open: boolean
  veiculo: VeiculoTransporte | null // null = novo
  onSave: (dados: VeiculoTransporte) => Promise<void>
  onCancel: () => void
}

interface FormState {
  placa: string
  tipo: string
  descricao: string
  custo_depreciacao: string
  custo_seguro: string
  custo_licenciamento_ipva: string
  custo_salario_motorista: string
  custo_manutencao_fixa: string
  custo_rastreamento: string
  custo_outros_fixos: string
  consumo_km_l: string
  preco_combustivel: string
  custo_pneus_km: string
  custo_manutencao_km: string
  km_mensal: string
  dias_operacionais: string
  observacoes: string
}

const paraForm = (v: VeiculoTransporte | null): FormState => ({
  placa: v?.placa || '',
  tipo: v?.tipo || 'Caminhão',
  descricao: v?.descricao || '',
  custo_depreciacao: v?.custo_depreciacao ? String(v.custo_depreciacao) : '',
  custo_seguro: v?.custo_seguro ? String(v.custo_seguro) : '',
  custo_licenciamento_ipva: v?.custo_licenciamento_ipva ? String(v.custo_licenciamento_ipva) : '',
  custo_salario_motorista: v?.custo_salario_motorista ? String(v.custo_salario_motorista) : '',
  custo_manutencao_fixa: v?.custo_manutencao_fixa ? String(v.custo_manutencao_fixa) : '',
  custo_rastreamento: v?.custo_rastreamento ? String(v.custo_rastreamento) : '',
  custo_outros_fixos: v?.custo_outros_fixos ? String(v.custo_outros_fixos) : '',
  consumo_km_l: v?.consumo_km_l ? String(v.consumo_km_l) : '',
  preco_combustivel: v?.preco_combustivel ? String(v.preco_combustivel) : '',
  custo_pneus_km: v?.custo_pneus_km ? String(v.custo_pneus_km) : '',
  custo_manutencao_km: v?.custo_manutencao_km ? String(v.custo_manutencao_km) : '',
  km_mensal: v?.km_mensal ? String(v.km_mensal) : '',
  dias_operacionais: v?.dias_operacionais ? String(v.dias_operacionais) : '',
  observacoes: v?.observacoes || '',
})

const num = (v: string) => parseNumeroBrl(v) ?? 0

export default function DialogVeiculoTransporte({ open, veiculo, onSave, onCancel }: Props) {
  const [form, setForm] = useState<FormState>(paraForm(veiculo))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setForm(paraForm(veiculo))
  }, [open, veiculo])

  const set = (campo: keyof FormState) => (valor: string) =>
    setForm((prev) => ({ ...prev, [campo]: valor }))

  const placaOk = form.placa.trim().length >= 3

  const handleSalvar = async () => {
    if (!placaOk) return
    setSaving(true)
    try {
      await onSave({
        ...(veiculo || {}),
        placa: form.placa.trim(),
        tipo: form.tipo,
        descricao: form.descricao.trim(),
        custo_depreciacao: num(form.custo_depreciacao),
        custo_seguro: num(form.custo_seguro),
        custo_licenciamento_ipva: num(form.custo_licenciamento_ipva),
        custo_salario_motorista: num(form.custo_salario_motorista),
        custo_manutencao_fixa: num(form.custo_manutencao_fixa),
        custo_rastreamento: num(form.custo_rastreamento),
        custo_outros_fixos: num(form.custo_outros_fixos),
        consumo_km_l: num(form.consumo_km_l),
        preco_combustivel: num(form.preco_combustivel),
        custo_pneus_km: num(form.custo_pneus_km),
        custo_manutencao_km: num(form.custo_manutencao_km),
        km_mensal: num(form.km_mensal),
        dias_operacionais: num(form.dias_operacionais),
        observacoes: form.observacoes.trim(),
      })
    } finally {
      setSaving(false)
    }
  }

  const fixos =
    num(form.custo_depreciacao) +
    num(form.custo_seguro) +
    num(form.custo_licenciamento_ipva) +
    num(form.custo_salario_motorista) +
    num(form.custo_manutencao_fixa) +
    num(form.custo_rastreamento) +
    num(form.custo_outros_fixos)
  const kmMensal = num(form.km_mensal)
  const variaveis =
    (num(form.consumo_km_l) > 0 ? num(form.preco_combustivel) / num(form.consumo_km_l) : 0) +
    num(form.custo_pneus_km) +
    num(form.custo_manutencao_km)
  const custoBaseKm = kmMensal > 0 ? fixos / kmMensal + variaveis : variaveis

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{veiculo ? 'Editar veículo' : 'Novo veículo'}</DialogTitle>
          <DialogDescription>
            Cadastre os custos fixos mensais, os custos variáveis por km e a operação mensal do
            veículo. O preço do quilômetro é calculado pelo rateio dos fixos pelo km rodado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="vt-placa">Placa / Identificação *</Label>
              <Input
                id="vt-placa"
                value={form.placa}
                onChange={(e) => set('placa')(e.target.value)}
                placeholder="ABC-1234"
                autoComplete="off"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="vt-tipo">Tipo</Label>
              <Select value={form.tipo} onValueChange={set('tipo')}>
                <SelectTrigger id="vt-tipo">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="vt-descricao">Descrição</Label>
              <Input
                id="vt-descricao"
                value={form.descricao}
                onChange={(e) => set('descricao')(e.target.value)}
                placeholder="Ex.: Ford Cargo 816"
                autoComplete="off"
              />
            </div>
          </div>

          <div>
            <Label className="text-sm font-medium">Custos fixos mensais (R$)</Label>
            <div className="mt-2 grid gap-3 sm:grid-cols-4">
              {(
                [
                  ['custo_depreciacao', 'Depreciação'],
                  ['custo_seguro', 'Seguro'],
                  ['custo_licenciamento_ipva', 'Licenciamento/IPVA'],
                  ['custo_salario_motorista', 'Salário do motorista'],
                  ['custo_manutencao_fixa', 'Manutenção fixa'],
                  ['custo_rastreamento', 'Rastreamento'],
                  ['custo_outros_fixos', 'Outros'],
                ] as [keyof FormState, string][]
              ).map(([campo, rotulo]) => (
                <div key={campo} className="grid gap-1.5">
                  <Label htmlFor={`vt-${campo}`} className="text-xs text-muted-foreground">
                    {rotulo}
                  </Label>
                  <InputValorBrl
                    id={`vt-${campo}`}
                    value={parseNumeroBrl(form[campo])}
                    onValueChange={(v) => set(campo)(v === undefined ? '' : String(v))}
                  />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Total dos fixos informados:{' '}
              <span className="font-medium">
                {fixos.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </span>
              /mês
            </p>
          </div>

          <div>
            <Label className="text-sm font-medium">Custos variáveis</Label>
            <div className="mt-2 grid gap-3 sm:grid-cols-4">
              <div className="grid gap-1.5">
                <Label htmlFor="vt-consumo" className="text-xs text-muted-foreground">
                  Consumo (km/L)
                </Label>
                <InputValorBrl
                  id="vt-consumo"
                  value={parseNumeroBrl(form.consumo_km_l)}
                  onValueChange={(v) => set('consumo_km_l')(v === undefined ? '' : String(v))}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vt-preco-comb" className="text-xs text-muted-foreground">
                  Preço combustível (R$/L)
                </Label>
                <InputValorBrl
                  id="vt-preco-comb"
                  value={parseNumeroBrl(form.preco_combustivel)}
                  onValueChange={(v) => set('preco_combustivel')(v === undefined ? '' : String(v))}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vt-pneus" className="text-xs text-muted-foreground">
                  Pneus (R$/km)
                </Label>
                <InputValorBrl
                  id="vt-pneus"
                  value={parseNumeroBrl(form.custo_pneus_km)}
                  onValueChange={(v) => set('custo_pneus_km')(v === undefined ? '' : String(v))}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vt-manut-km" className="text-xs text-muted-foreground">
                  Manutenção (R$/km)
                </Label>
                <InputValorBrl
                  id="vt-manut-km"
                  value={parseNumeroBrl(form.custo_manutencao_km)}
                  onValueChange={(v) =>
                    set('custo_manutencao_km')(v === undefined ? '' : String(v))
                  }
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="vt-km-mensal">Km médio mensal *</Label>
              <InputValorBrl
                id="vt-km-mensal"
                value={parseNumeroBrl(form.km_mensal)}
                onValueChange={(v) => set('km_mensal')(v === undefined ? '' : String(v))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="vt-dias">Dias operacionais no mês</Label>
              <InputValorBrl
                id="vt-dias"
                value={parseNumeroBrl(form.dias_operacionais)}
                onValueChange={(v) => set('dias_operacionais')(v === undefined ? '' : String(v))}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="vt-obs">Observações</Label>
            <Textarea
              id="vt-obs"
              value={form.observacoes}
              onChange={(e) => set('observacoes')(e.target.value)}
              rows={2}
              placeholder="Observações sobre o veículo (opcional)"
            />
          </div>

          <div className="rounded-md border bg-muted/40 p-3 text-sm">
            <span className="font-medium">Prévia do custo base: </span>
            {kmMensal > 0 ? (
              <>
                {custoBaseKm.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/km
                <span className="text-muted-foreground">
                  {' '}
                  (fixos {custoBaseKm > 0 ? ((fixos / kmMensal / custoBaseKm) * 100).toFixed(0) : 0}
                  % · variáveis {custoBaseKm > 0 ? ((variaveis / custoBaseKm) * 100).toFixed(0) : 0}
                  %)
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">— informe o km médio mensal</span>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSalvar} disabled={saving || !placaOk}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar veículo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
