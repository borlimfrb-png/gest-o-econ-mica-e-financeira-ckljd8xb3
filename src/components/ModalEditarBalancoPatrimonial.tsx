import { useState, useMemo } from 'react'
import { BookOpen, Calendar } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { InputValorBrl } from '@/components/ui/input-valor-brl'
import { useToast } from '@/hooks/use-toast'
import { balancosService } from '@/services/financeService'
import type { BalancoRecord, ContaRecord, TipoConta, VinculosContasBalanco } from '@/types/finance'
import { calcularBalanco, NOMES_MESES, formatBrlMil } from '@/lib/financeCalculations'

/**
 * Modal "Editar Balanço Patrimonial" (tela /empresas/:id → aba Balanço).
 *
 * Performance da digitação: TODO o estado do formulário vive AQUI DENTRO
 * (useState local + InputValorBrl), então a página AnaliseEmpresa (abas,
 * tabelas, indicadores, gerarAnaliseAutomatica) NÃO re-renderiza a cada tecla —
 * mesmo padrão do cadastro do balanço. A formatação pt-BR (R$ 1.234,56,
 * vírgula decimal) fica no InputValorBrl, e o estado continua numérico; o
 * backend só é acionado no submit.
 */

const TIPOS_VINCULO: TipoConta[] = ['Ativo', 'Passivo', 'Patrimônio Líquido', 'Receita', 'Despesa']

const CAMPOS = [
  ['caixa_equivalentes', 'Caixa e Equivalentes'],
  ['aplicacoes_financeiras', 'Aplicações Financeiras'],
  ['contas_receber', 'Contas a Receber'],
  ['estoques', 'Estoques'],
  ['impostos_recuperar', 'Impostos a Recuperar'],
  ['outros_ativo_circulante', 'Outros Ativos Circulantes'],
  ['realizavel_longo_prazo', 'Realizável a Longo Prazo'],
  ['investimentos', 'Investimentos'],
  ['imobilizado', 'Imobilizado'],
  ['intangivel', 'Intangível'],
  ['fornecedores', 'Fornecedores'],
  ['emprestimos_curto_prazo', 'Empréstimos Curto Prazo'],
  ['obrigacoes_trabalhistas', 'Obrigações Trabalhistas'],
  ['obrigacoes_tributarias', 'Obrigações Tributárias'],
  ['outros_passivo_circulante', 'Outros Passivos Circulantes'],
  ['emprestimos_longo_prazo', 'Empréstimos Longo Prazo'],
  ['outras_obrigacoes_longo_prazo', 'Outras Obrigações LP'],
  ['capital_social', 'Capital Social'],
  ['reservas_lucros', 'Reservas de Lucros'],
  ['lucros_acumulados', 'Lucros Acumulados'],
] as const satisfies readonly [keyof BalancoRecord, string][]

type CampoBalanço = (typeof CAMPOS)[number][0]

const VINCULO_VAZIO = 'nenhuma'

export interface ModalEditarBalancoPatrimonialProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  empresaId: string
  empresaNome: string
  ano: number
  /** Lista de balanços do ano (para trocar o mês dentro do modal). */
  balancos: BalancoRecord[]
  mesInicial: number
  contas: ContaRecord[]
  /** Chamado após salvar com sucesso (recarga silenciosa na tela). */
  onSalvo?: () => void
}

interface EstadoForm {
  mes: number
  valores: Partial<Record<CampoBalanço, number | null>>
  vinculos: Record<string, string>
}

export function ModalEditarBalancoPatrimonial({
  open,
  onOpenChange,
  empresaId,
  empresaNome,
  ano,
  balancos,
  mesInicial,
  contas,
  onSalvo,
}: ModalEditarBalancoPatrimonialProps) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<EstadoForm>(() => montarEstadoInicial(balancos, ano, mesInicial))

  // Cada VEZ que o modal abre, o estado local é remontado a partir do balanço
  // do mês escolhido na tela — edições não salvas são descartadas, e nada é
  // gravado antes do Salvar.
  const [abertoAntes, setAbertoAntes] = useState(false)
  if (open !== abertoAntes) {
    setAbertoAntes(open)
    if (open) {
      setForm(montarEstadoInicial(balancos, ano, mesInicial))
    }
  }

  const contasPorTipo = useMemo(() => {
    const map = new Map<TipoConta, ContaRecord[]>()
    for (const c of contas) {
      const arr = map.get(c.tipo) || []
      arr.push(c)
      map.set(c.tipo, arr)
    }
    for (const [, arr] of map) {
      arr.sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''))
    }
    return map
  }, [contas])

  // Totais ao vivo calculados do estado local (mesma conta de sempre).
  const calc = useMemo(
    () => calcularBalanco(montarBalancoParcial(form.valores, form.mes)),
    [form.valores, form.mes],
  )

  function setValor(campo: CampoBalanço, valor: number | undefined) {
    setForm((p) => ({ ...p, valores: { ...p.valores, [campo]: valor ?? null } }))
  }

  function setVinculo(campo: string, contaId: string | undefined) {
    setForm((p) => {
      const vinculos = { ...p.vinculos }
      if (contaId) vinculos[campo] = contaId
      else delete vinculos[campo]
      return { ...p, vinculos }
    })
  }

  /** Trocar o mês troca o REGISTRO: carrega os valores do balanço daquele mês. */
  function trocarMes(novoMes: number) {
    setForm(montarEstadoInicial(balancos, ano, novoMes))
  }

  async function salvar() {
    setSaving(true)
    try {
      const payload: Partial<BalancoRecord> = { mes: form.mes }
      for (const [campo] of CAMPOS) {
        payload[campo] = form.valores[campo] ?? 0
      }
      payload.vinculos_contas = form.vinculos as VinculosContasBalanco

      await balancosService.upsert(empresaId, ano, payload, form.mes)
      toast({
        title: 'Balanço salvo com sucesso!',
        description: `Os dados do Balanço Patrimonial (${NOMES_MESES[form.mes - 1]}/${ano}) foram atualizados.`,
      })
      onOpenChange(false)
      onSalvo?.()
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : 'Verifique os valores informados.'
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar balanço',
        description: mensagem,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            salvar()
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#0B1F3A]">
              Editar Balanço Patrimonial — {empresaNome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione o mês de competência e preencha os valores contábeis em R$ mil.
            </DialogDescription>
          </DialogHeader>

          <div className="py-3 px-3 bg-blue-50/80 border border-blue-200 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span className="font-bold text-slate-800 text-xs">Ano de Competência:</span>
              <span className="font-extrabold text-blue-800 text-sm">{ano}</span>
            </div>
            <div className="flex items-center gap-2">
              <Label className="font-bold text-slate-800 text-xs">Mês:</Label>
              <Select value={String(form.mes)} onValueChange={(val) => trocarMes(Number(val))}>
                <SelectTrigger className="h-8 w-36 bg-white text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NOMES_MESES.map((nomeMes, idx) => (
                    <SelectItem key={idx + 1} value={String(idx + 1)} className="text-xs">
                      {idx + 1} - {nomeMes}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="py-4 space-y-6 text-xs">
            {/* 1.1 Ativo Circulante */}
            <section className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between font-bold text-slate-800">
                <span>1.1 Ativo Circulante (Curto Prazo)</span>
                <span className="text-blue-700">
                  Subtotal: {formatBrlMil(calc.ativoCirculante)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <CampoValor
                  form={form}
                  campo="caixa_equivalentes"
                  label="Caixa e Equivalentes (R$ mil)"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="aplicacoes_financeiras"
                  label="Aplicações Financeiras (R$ mil)"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="contas_receber"
                  label="Contas a Receber (R$ mil)"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="estoques"
                  label="Estoques (R$ mil)"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="impostos_recuperar"
                  label="Impostos a Recuperar (R$ mil)"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="outros_ativo_circulante"
                  label="Outros Ativos Circulantes (R$ mil)"
                  onValor={setValor}
                />
              </div>
            </section>

            {/* 1.2 Ativo Não Circulante */}
            <section className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between font-bold text-slate-800">
                <span>1.2 Ativo Não Circulante (Longo Prazo / Permanente)</span>
                <span className="text-blue-700">
                  Subtotal: {formatBrlMil(calc.ativoNaoCirculante)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <CampoValor
                  form={form}
                  campo="realizavel_longo_prazo"
                  label="Realizável a Longo Prazo"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="investimentos"
                  label="Investimentos"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="imobilizado"
                  label="Imobilizado"
                  onValor={setValor}
                />
                <CampoValor form={form} campo="intangivel" label="Intangível" onValor={setValor} />
              </div>
            </section>

            {/* 2.1 Passivo Circulante */}
            <section className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between font-bold text-slate-800">
                <span>2.1 Passivo Circulante (Curto Prazo)</span>
                <span className="text-amber-700">
                  Subtotal: {formatBrlMil(calc.passivoCirculante)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <CampoValor
                  form={form}
                  campo="fornecedores"
                  label="Fornecedores"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="emprestimos_curto_prazo"
                  label="Empréstimos Curto Prazo"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="obrigacoes_trabalhistas"
                  label="Obrigações Trabalhistas"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="obrigacoes_tributarias"
                  label="Obrigações Tributárias"
                  onValor={setValor}
                />
                <CampoValor
                  form={form}
                  campo="outros_passivo_circulante"
                  label="Outros Passivos Circulantes"
                  onValor={setValor}
                />
              </div>
            </section>

            {/* 2.2 Passivo Não Circulante + 2.3 PL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>2.2 Passivo Não Circulante</span>
                  <span className="text-amber-700">
                    Subtotal: {formatBrlMil(calc.passivoNaoCirculante)}
                  </span>
                </div>
                <div className="space-y-2">
                  <CampoValor
                    form={form}
                    campo="emprestimos_longo_prazo"
                    label="Empréstimos Longo Prazo"
                    onValor={setValor}
                  />
                  <CampoValor
                    form={form}
                    campo="outras_obrigacoes_longo_prazo"
                    label="Outras Obrigações LP"
                    onValor={setValor}
                  />
                </div>
              </section>

              <section className="space-y-3 bg-emerald-50/50 p-3.5 rounded-xl border border-emerald-200/80">
                <div className="flex items-center justify-between font-bold text-emerald-950">
                  <span>2.3 Patrimônio Líquido</span>
                  <span className="text-emerald-700">
                    Total PL: {formatBrlMil(calc.patrimonioLiquido)}
                  </span>
                </div>
                <div className="space-y-2">
                  <CampoValor
                    form={form}
                    campo="capital_social"
                    label="Capital Social"
                    onValor={setValor}
                  />
                  <CampoValor
                    form={form}
                    campo="reservas_lucros"
                    label="Reservas de Lucros"
                    onValor={setValor}
                  />
                  <CampoValor
                    form={form}
                    campo="lucros_acumulados"
                    label="Lucros/Prejuízos Acumulados"
                    onValor={setValor}
                  />
                </div>
              </section>
            </div>

            {/* Vínculos de contas por campo */}
            <section className="space-y-3 bg-indigo-50/40 p-3.5 rounded-xl border border-indigo-200/70">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                Vínculo de Contas (opcional)
                <span className="font-normal text-[11px] text-slate-500">
                  — associe cada campo a uma conta cadastrada
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {CAMPOS.map(([campo, label]) => (
                  <div key={campo} className="space-y-1">
                    <Label className="text-[11px] text-slate-600">{label}</Label>
                    <Select
                      value={form.vinculos[campo] || VINCULO_VAZIO}
                      onValueChange={(val) =>
                        setVinculo(campo, val === VINCULO_VAZIO ? undefined : val)
                      }
                    >
                      <SelectTrigger className="h-8 text-[11px] bg-white">
                        <SelectValue placeholder="Sem vínculo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={VINCULO_VAZIO} className="text-[11px]">
                          Sem vínculo
                        </SelectItem>
                        {TIPOS_VINCULO.map((tipo) => {
                          const lista = contasPorTipo.get(tipo) || []
                          if (lista.length === 0) return null
                          return (
                            <SelectGroup key={tipo}>
                              <SelectLabel className="text-[10px] font-semibold text-slate-500 uppercase">
                                {tipo}
                              </SelectLabel>
                              {lista.map((c) => (
                                <SelectItem key={c.id} value={c.id} className="text-[11px]">
                                  {c.codigo || '—'} - {c.nome}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              {contas.length === 0 && (
                <p className="text-[11px] text-slate-500">
                  Nenhuma conta cadastrada. Crie contas em "Contas" para habilitar os vínculos.
                </p>
              )}
            </section>

            {/* Totais comparativos ao vivo */}
            <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl flex items-center justify-between text-xs font-semibold">
              <span>
                Ativo Total Calculado:{' '}
                <strong className="text-blue-800">{formatBrlMil(calc.ativoTotal)}</strong>
              </span>
              <span>
                Passivo + PL Calculado:{' '}
                <strong className="text-emerald-800">{formatBrlMil(calc.passivoEPL)}</strong>
              </span>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs h-8"
            >
              {saving ? 'Salvando...' : 'Salvar Balanço'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Campo numérico do balanço (InputValorBrl) ligado ao estado local do modal. */
function CampoValor({
  form,
  campo,
  label,
  onValor,
}: {
  form: EstadoForm
  campo: CampoBalanço
  label: string
  onValor: (campo: CampoBalanço, valor: number | undefined) => void
}) {
  return (
    <div>
      <Label className="text-[11px]">{label}</Label>
      <InputValorBrl
        value={form.valores[campo] ?? undefined}
        onValueChange={(v) => onValor(campo, v)}
        className="h-8 text-xs bg-white"
      />
    </div>
  )
}

/** Estado inicial do form: registro do mês (ou zeros quando não existe). */
function montarEstadoInicial(balancos: BalancoRecord[], ano: number, mes: number): EstadoForm {
  const existente = balancos.find((b) => b.ano === ano && (b.mes ?? 12) === mes)
  const valores: Partial<Record<CampoBalanço, number | null>> = {}
  for (const [campo] of CAMPOS) {
    valores[campo] = existente ? (existente[campo] ?? null) : null
  }
  const vinculos: Record<string, string> = {}
  if (existente?.vinculos_contas) {
    for (const [campo, contaId] of Object.entries(existente.vinculos_contas)) {
      if (contaId) vinculos[campo] = contaId
    }
  }
  return { mes, valores, vinculos }
}

/** Converte os valores do form em Partial<BalancoRecord> (0 quando vazio). */
function montarBalancoParcial(
  valores: Partial<Record<CampoBalanço, number | null>>,
  mes: number,
): Partial<BalancoRecord> {
  const parcial: Partial<BalancoRecord> = { mes }
  for (const [campo] of CAMPOS) {
    parcial[campo] = valores[campo] ?? 0
  }
  return parcial
}
