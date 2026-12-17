import { useState, useMemo } from 'react'
import {
  contasService,
  centrosService,
  planoContasService,
  lancamentosService,
  empresasService,
} from '@/services/financeService'
import type {
  ContaRecord,
  CentroRecord,
  PlanoContaRecord,
  LancamentoRecord,
  EmpresaRecord,
} from '@/types/finance'
import { useToast } from '@/hooks/use-toast'
import { useFilter } from '@/contexts/FilterContext'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Layers, Search, Save, Trash2, ArrowRight, Loader2, AlertCircle } from 'lucide-react'
import { Switch } from '@/components/ui/switch'

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

// Código só com dígitos: "CO-042" → "042" (permite buscar "42" e achar CO-042)
function soDigitos(s: string): string {
  return (s || '').replace(/\D/g, '')
}

function parseValorMonetario(input: string): number {
  const limpo = input.replace(/[^\d]/g, '')
  if (!limpo) return 0
  return Number(limpo) / 100
}

function formatarInputMoeda(val: number): string {
  if (!val) return ''
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
}

function formatarMoeda(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return 'R$ 0,00'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
}

function formatarDataBr(dataStr?: string): string {
  if (!dataStr) return '—'
  const p = dataStr.slice(0, 10).split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : dataStr
}

interface LinhaLote {
  lanc: LancamentoRecord
  planoContaId: string
  contaId: string
  centroOriginalId: string
  data: string
  valor: number
  valorInput: string
  historico: string
  incluido: boolean
}

function isDirty(l: LinhaLote): boolean {
  const orig = l.lanc
  return (
    l.planoContaId !== orig.plano_conta ||
    l.data !== (orig.data || '').slice(0, 10) ||
    Number(l.valor || 0) !== Number(orig.valor || 0) ||
    (l.historico || '') !== (orig.historico || '')
  )
}

/** Autocomplete de conta pelo código (aceita "42", "042", "CO-042") mostrando nome. */
function SeletorContaCodigo({
  id,
  contas,
  valor,
  onChange,
  placeholder,
}: {
  id: string
  contas: ContaRecord[]
  valor: ContaRecord | null
  onChange: (c: ContaRecord | null) => void
  placeholder: string
}) {
  const [texto, setTexto] = useState('')
  const [focado, setFocado] = useState(false)

  const sugestoes = useMemo(() => {
    const q = soDigitos(texto)
    if (!q) return []
    return contas.filter((c) => c.codigo && soDigitos(c.codigo).includes(q)).slice(0, 8)
  }, [texto, contas])

  return (
    <div className="relative">
      <Input
        id={id}
        type="text"
        autoComplete="off"
        value={valor ? `${valor.codigo} - ${valor.nome}` : texto}
        onFocus={() => setFocado(true)}
        onBlur={() => setTimeout(() => setFocado(false), 150)}
        onChange={(e) => {
          setTexto(e.target.value)
          if (valor) onChange(null)
        }}
        placeholder={placeholder}
        className="h-9 text-xs bg-white"
        aria-label={placeholder}
      />
      {focado && !valor && sugestoes.length > 0 && (
        <ul
          className="absolute z-30 mt-1 w-full max-h-52 overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg"
          role="listbox"
          aria-label="Sugestões de conta"
        >
          {sugestoes.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(c)
                  setTexto('')
                  setFocado(false)
                }}
                className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-blue-50 focus:bg-blue-50 focus:outline-none"
              >
                <span className="font-semibold text-slate-700">{c.codigo}</span>
                <span className="text-slate-500"> - {c.nome}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {focado && !valor && texto && sugestoes.length === 0 && (
        <p className="absolute z-30 mt-1 w-full rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          Nenhuma conta encontrada com esse código.
        </p>
      )}
    </div>
  )
}

export function LancamentosAlterarLote() {
  const { toast } = useToast()
  const { selectedEmpresaId, empresasIdsAtivas } = useFilter()
  const [aberta, setAberta] = useState(false)

  const [contas, setContas] = useState<ContaRecord[]>([])
  const [centros, setCentros] = useState<CentroRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [empresas, setEmpresas] = useState<EmpresaRecord[]>([])

  const [contaSel, setContaSel] = useState<ContaRecord | null>(null)
  const [contaDestino, setContaDestino] = useState<ContaRecord | null>(null)
  const [mes, setMes] = useState<number>(new Date().getMonth() + 1)
  const [ano, setAno] = useState<number>(new Date().getFullYear())
  // Modo período: intervalo De/Até (mês+ano inicial e final). Padrão continua mês único.
  const [modoPeriodo, setModoPeriodo] = useState(false)
  const [mesIni, setMesIni] = useState<number>(new Date().getMonth() + 1)
  const [anoIni, setAnoIni] = useState<number>(new Date().getFullYear())
  const [mesFim, setMesFim] = useState<number>(new Date().getMonth() + 1)
  const [anoFim, setAnoFim] = useState<number>(new Date().getFullYear())

  const [linhas, setLinhas] = useState<LinhaLote[]>([])
  const [buscando, setBuscando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [jaBuscou, setJaBuscou] = useState(false)
  const [centroLote, setCentroLote] = useState<string>('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const ehGrupo = empresasIdsAtivas.length > 1
  const empresaMap = useMemo(() => new Map(empresas.map((e) => [e.id, e])), [empresas])
  const escopoLabel = ehGrupo
    ? `Grupo ativo — ${empresasIdsAtivas.length} empresas`
    : empresaMap.get(empresasIdsAtivas[0] || selectedEmpresaId || '')?.nome ||
      'Todas as empresas do seu acesso'

  const scopeOpts = useMemo(() => {
    if (empresasIdsAtivas.length > 1) return { empresasIds: empresasIdsAtivas }
    if (empresasIdsAtivas.length === 1) return { empresaId: empresasIdsAtivas[0] }
    if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-'))
      return { empresaId: selectedEmpresaId }
    return undefined
  }, [empresasIdsAtivas, selectedEmpresaId])

  const anosDisponiveis = useMemo(() => {
    const atual = new Date().getFullYear()
    const lista: number[] = []
    for (let a = atual + 1; a >= atual - 6; a--) lista.push(a)
    return lista
  }, [])

  const carregarCadastros = async () => {
    try {
      const [cList, ctList, pcList, empList] = await Promise.all([
        contasService.getAll(scopeOpts),
        centrosService.getAll(scopeOpts),
        planoContasService.getAll(scopeOpts),
        empresasService.getAll(),
      ])
      setContas(cList)
      setCentros(ctList)
      setPlanoContas(pcList)
      setEmpresas(empList)
    } catch (err) {
      console.error('Erro ao carregar cadastros da ferramenta de lote:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar cadastros',
        description: 'Não foi possível carregar contas, centros e empresas.',
      })
    }
  }

  const abrir = () => {
    setAberta(true)
    carregarCadastros()
  }

  // ===== BUSCA =====
  const buscar = async () => {
    if (!contaSel) {
      toast({
        variant: 'destructive',
        title: 'Informe a conta',
        description: 'Selecione a conta pelo código.',
      })
      return
    }
    const mIni = modoPeriodo ? mesIni : mes
    const aIni = modoPeriodo ? anoIni : ano
    const aFim = modoPeriodo ? anoFim : ano
    const mFim = modoPeriodo ? mesFim : mes
    if (modoPeriodo && (aIni > aFim || (aIni === aFim && mIni > mFim))) {
      toast({
        variant: 'destructive',
        title: 'Período inválido',
        description: 'A data inicial deve ser anterior ou igual à data final.',
      })
      return
    }
    setBuscando(true)
    try {
      const mmIni = String(mIni).padStart(2, '0')
      const inicio = `${aIni}-${mmIni}-01`
      const ultimoDia = new Date(aFim, mFim, 0).getDate()
      const fim = `${aFim}-${String(mFim).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`
      const lista = await lancamentosService.getAll({
        ...scopeOpts,
        dataInicio: inicio,
        dataFim: fim,
      })
      const filtrados = lista
        .filter((l) => l.expand?.plano_conta?.expand?.conta?.id === contaSel.id)
        .sort((a, b) => (a.data || '').localeCompare(b.data || ''))
      setLinhas(
        filtrados.map((l) => {
          const dataIso = (l.data || '').slice(0, 10)
          return {
            lanc: l,
            planoContaId: l.plano_conta,
            contaId: contaSel.id,
            centroOriginalId: l.expand?.plano_conta?.centro || '',
            data: dataIso,
            valor: Number(l.valor) || 0,
            valorInput: formatarInputMoeda(Number(l.valor) || 0),
            historico: l.historico || '',
            incluido: true,
          }
        }),
      )
      setJaBuscou(true)
      const rotuloPeriodo = modoPeriodo
        ? `${MESES[mIni - 1]}/${aIni} a ${MESES[mFim - 1]}/${aFim}`
        : `${MESES[mes - 1]}/${ano}`
      if (filtrados.length === 0) {
        toast({
          title: 'Nenhum lançamento encontrado',
          description: `A conta ${contaSel.codigo} não tem lançamentos em ${rotuloPeriodo}.`,
        })
      }
    } catch (err: any) {
      console.error('Erro na busca em lote:', err)
      toast({
        variant: 'destructive',
        title: 'Erro na busca',
        description: err?.message || 'Não foi possível buscar os lançamentos.',
      })
    } finally {
      setBuscando(false)
    }
  }

  const atualizarLinha = (id: string, patch: Partial<LinhaLote>) => {
    setLinhas((prev) => prev.map((l) => (l.lanc.id === id ? { ...l, ...patch } : l)))
  }

  const marcadas = linhas.filter((l) => l.incluido)
  const alteradas = marcadas.filter(isDirty)

  // Resolve (ou cria) o plano_conta que liga a conta a um centro de custo
  const resolverPlanoConta = async (
    contaId: string,
    centroId: string | null,
    empresaId: string,
  ): Promise<string | null> => {
    const pcs = planoContas.filter((p) => p.expand?.conta?.id === contaId)
    if (centroId) {
      const hit = pcs.find((p) => p.centro === centroId)
      if (hit) return hit.id
    }
    if (pcs[0]) return pcs[0].id
    if (!centroId) return null
    const novo = await planoContasService.create({
      empresa: empresaId,
      conta: contaId,
      centro: centroId,
    })
    setPlanoContas((prev) => [...prev, novo])
    return novo.id
  }

  // ===== AÇÕES EM LOTE (preparam as alterações; gravação é no Salvar) =====
  const moverMarcados = async () => {
    if (!contaDestino) {
      toast({ variant: 'destructive', title: 'Informe a conta de destino' })
      return
    }
    if (contaDestino.id === contaSel?.id) {
      toast({ variant: 'destructive', title: 'A conta de destino é a mesma da busca' })
      return
    }
    if (marcadas.length === 0) {
      toast({ title: 'Nenhum lançamento marcado' })
      return
    }
    try {
      let falhas = 0
      const atualizacoes: Array<{ id: string; planoContaId: string }> = []
      for (const l of marcadas) {
        const pcId = await resolverPlanoConta(
          contaDestino.id,
          l.centroOriginalId || null,
          l.lanc.empresa,
        )
        if (!pcId) {
          falhas++
          continue
        }
        atualizacoes.push({ id: l.lanc.id, planoContaId: pcId })
      }
      setLinhas((prev) =>
        prev.map((l) => {
          const hit = atualizacoes.find((a) => a.id === l.lanc.id)
          return hit ? { ...l, planoContaId: hit.planoContaId } : l
        }),
      )
      if (falhas > 0) {
        toast({
          variant: 'destructive',
          title: 'Atenção',
          description: `${falhas} lançamento(s) não pôde(m) ser movido(s): a conta de destino não tem vínculo com centro de custo. Clique em Salvar para gravar os demais.`,
        })
      } else {
        toast({
          title: 'Movimentação preparada',
          description: `${atualizacoes.length} lançamento(s) marcado(s) para a conta ${contaDestino.codigo}. Clique em Salvar alterações para gravar.`,
        })
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao preparar movimentação',
        description: err?.message,
      })
    }
  }

  const aplicarCentroLote = async () => {
    if (!centroLote) {
      toast({ variant: 'destructive', title: 'Selecione o centro de custo' })
      return
    }
    if (marcadas.length === 0) {
      toast({ title: 'Nenhum lançamento marcado' })
      return
    }
    try {
      const atualizacoes: Array<{ id: string; planoContaId: string }> = []
      for (const l of marcadas) {
        const pcId = await resolverPlanoConta(l.contaId, centroLote, l.lanc.empresa)
        if (pcId) atualizacoes.push({ id: l.lanc.id, planoContaId: pcId })
      }
      setLinhas((prev) =>
        prev.map((l) => {
          const hit = atualizacoes.find((a) => a.id === l.lanc.id)
          return hit ? { ...l, planoContaId: hit.planoContaId } : l
        }),
      )
      toast({
        title: 'Centro de custo preparado',
        description: `${atualizacoes.length} lançamento(s) marcado(s). Clique em Salvar alterações para gravar.`,
      })
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erro ao aplicar centro', description: err?.message })
    }
  }

  // ===== EXCLUSÃO EM LOTE (imediata após confirmação) =====
  const excluirMarcados = async () => {
    setExcluindo(true)
    try {
      let ok = 0
      for (const l of marcadas) {
        try {
          await lancamentosService.delete(l.lanc.id)
          ok++
        } catch (e) {
          console.error('Erro ao excluir lançamento em lote:', e)
        }
      }
      setLinhas((prev) => prev.filter((l) => !l.incluido))
      window.dispatchEvent(new CustomEvent('dre-contas-atualizado'))
      toast({
        title: 'Lançamentos excluídos',
        description: `${ok} lançamento(s) excluído(s) com sucesso.`,
      })
    } finally {
      setExcluindo(false)
      setConfirmDeleteOpen(false)
    }
  }

  // ===== GRAVAÇÃO =====
  const salvar = async () => {
    if (alteradas.length === 0) {
      toast({ title: 'Nada a salvar', description: 'Nenhum lançamento foi alterado.' })
      return
    }
    setSalvando(true)
    try {
      let ok = 0
      for (const l of alteradas) {
        try {
          await lancamentosService.update(l.lanc.id, {
            data: l.data,
            valor: l.valor,
            historico: l.historico,
            plano_conta: l.planoContaId,
          })
          ok++
        } catch (e) {
          console.error('Erro ao gravar lançamento em lote:', e)
        }
      }
      window.dispatchEvent(new CustomEvent('dre-contas-atualizado'))
      toast({
        title: 'Alterações salvas',
        description: `${ok} lançamento(s) alterado(s) com sucesso.`,
      })
      await buscar()
      setContaDestino(null)
      setCentroLote('')
    } finally {
      setSalvando(false)
    }
  }

  if (!aberta) {
    return (
      <Button
        onClick={abrir}
        variant="outline"
        className="h-9 text-xs font-semibold border-slate-300 text-slate-700 hover:bg-slate-50 gap-1.5"
      >
        <Layers className="w-3.5 h-3.5" />
        Alterar em lote
      </Button>
    )
  }

  return (
    <Card className="bg-white border-slate-200 shadow-xs" id="alterar-lote-document">
      <CardHeader className="pb-3 border-b border-slate-100">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              Alteração de Lançamentos em Lote
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-1">
              Busque pelos lançamentos de uma conta em um mês ou em um período (De–Até), edite em
              linha e grave tudo de uma vez.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setAberta(false)}
          >
            Fechar
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          <Badge variant="secondary" className="bg-blue-50 text-blue-700 border border-blue-100">
            Escopo: {escopoLabel}
          </Badge>
          <Badge
            variant="secondary"
            className="bg-slate-100 text-slate-700 border border-slate-200"
          >
            Período:{' '}
            {modoPeriodo
              ? `${MESES[mesIni - 1]}/${anoIni} a ${MESES[mesFim - 1]}/${anoFim}`
              : `${MESES[mes - 1]}/${ano}`}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {/* BUSCA */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="lote-modo-periodo" className="text-xs font-semibold text-slate-700">
              Buscar por
            </Label>
            <label
              htmlFor="lote-modo-periodo"
              className="flex items-center gap-2 h-9 px-1 text-xs text-slate-600 cursor-pointer select-none"
            >
              <Switch
                id="lote-modo-periodo"
                checked={modoPeriodo}
                onCheckedChange={(v) => setModoPeriodo(!!v)}
                aria-label="Alternar busca por período"
              />
              {modoPeriodo ? 'Período (De–Até)' : 'Mês único'}
            </label>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lote-conta" className="text-xs font-semibold text-slate-700">
              Conta (código) *
            </Label>
            <SeletorContaCodigo
              id="lote-conta"
              contas={contas}
              valor={contaSel}
              onChange={setContaSel}
              placeholder="Digite o código, ex.: 42"
            />
          </div>
          {modoPeriodo ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="lote-mes-ini" className="text-xs font-semibold text-slate-700">
                  De (mês) *
                </Label>
                <Select value={String(mesIni)} onValueChange={(v) => setMesIni(Number(v))}>
                  <SelectTrigger id="lote-mes-ini" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {MESES.map((nome, i) => (
                      <SelectItem key={i + 1} value={String(i + 1)} className="text-xs">
                        {nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lote-ano-ini" className="text-xs font-semibold text-slate-700">
                  De (ano) *
                </Label>
                <Select value={String(anoIni)} onValueChange={(v) => setAnoIni(Number(v))}>
                  <SelectTrigger id="lote-ano-ini" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {anosDisponiveis.map((a) => (
                      <SelectItem key={a} value={String(a)} className="text-xs">
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lote-mes-fim" className="text-xs font-semibold text-slate-700">
                  Até (mês) *
                </Label>
                <Select value={String(mesFim)} onValueChange={(v) => setMesFim(Number(v))}>
                  <SelectTrigger id="lote-mes-fim" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {MESES.map((nome, i) => (
                      <SelectItem key={i + 1} value={String(i + 1)} className="text-xs">
                        {nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lote-ano-fim" className="text-xs font-semibold text-slate-700">
                  Até (ano) *
                </Label>
                <Select value={String(anoFim)} onValueChange={(v) => setAnoFim(Number(v))}>
                  <SelectTrigger id="lote-ano-fim" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {anosDisponiveis.map((a) => (
                      <SelectItem key={a} value={String(a)} className="text-xs">
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="lote-mes" className="text-xs font-semibold text-slate-700">
                  Mês *
                </Label>
                <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
                  <SelectTrigger id="lote-mes" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {MESES.map((nome, i) => (
                      <SelectItem key={i + 1} value={String(i + 1)} className="text-xs">
                        {nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lote-ano" className="text-xs font-semibold text-slate-700">
                  Ano *
                </Label>
                <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
                  <SelectTrigger id="lote-ano" className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {anosDisponiveis.map((a) => (
                      <SelectItem key={a} value={String(a)} className="text-xs">
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          <Button
            onClick={buscar}
            disabled={buscando || !contaSel}
            className="h-9 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
          >
            {buscando ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Buscar lançamentos
          </Button>
        </div>

        {jaBuscou && linhas.length === 0 && (
          <Card className="border-dashed border-slate-300 bg-slate-50">
            <CardContent className="py-8 text-center">
              <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                Nenhum lançamento encontrado
              </p>
              <p className="text-xs text-slate-500 mt-1">
                A conta {contaSel?.codigo} — {contaSel?.nome} não possui lançamentos em{' '}
                {modoPeriodo
                  ? `${MESES[mesIni - 1]}/${anoIni} a ${MESES[mesFim - 1]}/${anoFim}`
                  : `${MESES[mes - 1]}/${ano}`}{' '}
                no escopo atual. Verifique o período ou o filtro global de empresa/grupo.
              </p>
            </CardContent>
          </Card>
        )}

        {linhas.length > 0 && (
          <>
            {/* AÇÕES EM LOTE */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="lote-destino" className="text-xs font-semibold text-slate-700">
                  Mover marcados para a conta
                </Label>
                <SeletorContaCodigo
                  id="lote-destino"
                  contas={contas}
                  valor={contaDestino}
                  onChange={setContaDestino}
                  placeholder="Código da conta de destino"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={moverMarcados}
                  disabled={salvando}
                  className="mt-1.5 h-8 text-xs gap-1.5"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  Preparar movimentação ({marcadas.length})
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lote-centro" className="text-xs font-semibold text-slate-700">
                  Aplicar centro de custo aos marcados
                </Label>
                <Select value={centroLote} onValueChange={setCentroLote}>
                  <SelectTrigger id="lote-centro" className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione o centro" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {centros.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.codigo ? `${c.codigo} - ` : ''}
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={aplicarCentroLote}
                  disabled={salvando || !centroLote}
                  className="mt-1.5 h-8 text-xs"
                >
                  Aplicar aos marcados
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Excluir</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmDeleteOpen(true)}
                  disabled={excluindo || marcadas.length === 0}
                  className="h-9 w-full text-xs text-red-600 border-red-200 hover:bg-red-50 gap-1.5"
                >
                  {excluindo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  Excluir marcados ({marcadas.length})
                </Button>
              </div>
            </div>

            {/* LISTA EDITÁVEL */}
            <div className="rounded-lg border border-slate-200 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="px-2 py-2 w-8">
                      <Checkbox
                        aria-label="Marcar todos os lançamentos"
                        checked={linhas.every((l) => l.incluido)}
                        onCheckedChange={(v) =>
                          setLinhas((prev) => prev.map((l) => ({ ...l, incluido: !!v })))
                        }
                      />
                    </th>
                    <th className="px-2 py-2 text-left font-semibold">Data</th>
                    <th className="px-2 py-2 text-left font-semibold">Descrição</th>
                    <th className="px-2 py-2 text-right font-semibold">Valor (R$)</th>
                    <th className="px-2 py-2 text-left font-semibold">Centro de custo</th>
                    <th className="px-2 py-2 text-left font-semibold">Tipo de despesa</th>
                    {ehGrupo && <th className="px-2 py-2 text-left font-semibold">Empresa</th>}
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => {
                    const centroAtual =
                      planoContas.find((p) => p.id === l.planoContaId)?.centro || ''
                    const tipoDespesa = l.lanc.expand?.plano_conta?.expand?.tipo_despesa?.nome
                    return (
                      <tr
                        key={l.lanc.id}
                        className="border-t border-slate-100 hover:bg-slate-50/60"
                      >
                        <td className="px-2 py-1.5">
                          <Checkbox
                            aria-label={`Incluir lançamento de ${formatarDataBr(l.data)} na gravação`}
                            checked={l.incluido}
                            onCheckedChange={(v) => atualizarLinha(l.lanc.id, { incluido: !!v })}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <Input
                            type="date"
                            aria-label="Data do lançamento"
                            value={l.data}
                            onChange={(e) => atualizarLinha(l.lanc.id, { data: e.target.value })}
                            className="h-8 w-32 text-xs bg-white"
                          />
                        </td>
                        <td className="px-2 py-1.5 min-w-52">
                          <Input
                            type="text"
                            aria-label="Descrição do lançamento"
                            value={l.historico}
                            onChange={(e) =>
                              atualizarLinha(l.lanc.id, { historico: e.target.value })
                            }
                            className="h-8 text-xs bg-white"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <Input
                            type="text"
                            inputMode="numeric"
                            aria-label="Valor do lançamento"
                            value={l.valorInput}
                            onChange={(e) => {
                              const parsed = parseValorMonetario(e.target.value)
                              atualizarLinha(l.lanc.id, {
                                valor: parsed,
                                valorInput: parsed > 0 ? formatarInputMoeda(parsed) : '',
                              })
                            }}
                            className="h-8 w-32 text-xs text-right font-semibold bg-white"
                          />
                        </td>
                        <td className="px-2 py-1.5 min-w-44">
                          <Select
                            value={centroAtual || undefined}
                            onValueChange={async (v) => {
                              try {
                                const pcId = await resolverPlanoConta(l.contaId, v, l.lanc.empresa)
                                if (pcId) atualizarLinha(l.lanc.id, { planoContaId: pcId })
                              } catch (err: any) {
                                toast({
                                  variant: 'destructive',
                                  title: 'Erro ao trocar centro',
                                  description: err?.message,
                                })
                              }
                            }}
                          >
                            <SelectTrigger
                              className="h-8 text-xs bg-white w-full"
                              aria-label="Centro de custo do lançamento"
                            >
                              <SelectValue placeholder="—" />
                            </SelectTrigger>
                            <SelectContent className="max-h-60">
                              {centros.map((c) => (
                                <SelectItem key={c.id} value={c.id} className="text-xs">
                                  {c.codigo ? `${c.codigo} - ` : ''}
                                  {c.nome}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-2 py-1.5 text-slate-600">{tipoDespesa || '—'}</td>
                        {ehGrupo && (
                          <td className="px-2 py-1.5 text-slate-600">
                            {l.lanc.expand?.empresa?.nome ||
                              empresaMap.get(l.lanc.empresa)?.nome ||
                              '—'}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* GRAVAÇÃO */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                <span className="font-semibold text-[#0B1F3A]">{alteradas.length}</span>{' '}
                lançamento(s) serão alterados ao salvar. Marcados: {marcadas.length} de{' '}
                {linhas.length}.
              </p>
              <Button
                onClick={salvar}
                disabled={salvando || alteradas.length === 0}
                className="h-9 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                {salvando ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Salvar alterações
              </Button>
            </div>
          </>
        )}
      </CardContent>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamentos marcados?</AlertDialogTitle>
            <AlertDialogDescription>
              {marcadas.length} lançamento(s) da conta {contaSel?.codigo} serão excluídos
              definitivamente. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={excluirMarcados}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              Excluir {marcadas.length} lançamento(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

export default LancamentosAlterarLote
