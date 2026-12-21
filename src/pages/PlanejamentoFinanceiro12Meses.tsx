/**
 * Página Planejamento Financeiro 12 Meses (Menu Planejamento).
 *
 * Projeção de 12 meses derivada do histórico real do sistema (matriz DRE),
 * com premissas ajustáveis, tabela editável inline, KPIs, gráficos,
 * três visões derivadas da MESMA projeção ativa (cenário selecionado):
 * Conta por conta, DRE projetada e Fluxo de Caixa projetado — impressão
 * (vertical/horizontal) e exportação Excel. Tudo em memória —
 * sem persistência.
 *
 * Padrão das telas gerenciais (LucratividadeCentroCusto): empresa/grupo
 * resolvidos pelo FilterContext (NUNCA useParams().id), impressão via
 * lib/impressao, Excel via BotaoExportarExcel lendo o mesmo DOM do PDF.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { Card, CardContent } from '@/components/ui/card'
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
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { ImpressaoAjusteLargura, ControleOrientacaoImpressao } from '@/lib/impressao'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Landmark,
  FolderSearch,
  Printer,
  RotateCcw,
  ClipboardList,
  Loader2,
  Save,
} from 'lucide-react'
import {
  calcularHistoricoAno,
  premissasPadrao,
  projetar,
  type Premissas,
  type Overrides,
  type HistoricoAno,
  type PlanejamentoFinanceiroResultado,
} from '@/lib/planejamentoFinanceiroCalculo'
import { calcularComparativo, calcularRealizadoAno } from '@/lib/planejamentoFinanceiroComparativo'
import { SecaoComparativoPlanejadoRealizado } from '@/components/planejamentoFinanceiro/SecaoComparativo'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import type { LancamentoRecord, ContaRecord, PlanoContaRecord } from '@/types/finance'
import { parseNumeroBrl, formatarNumeroBrl } from '@/lib/inputValorBrl'
import {
  GraficoProjecaoMensal,
  GraficoComposicaoDespesas,
} from '@/components/planejamentoFinanceiro/GraficosPlanejamentoFinanceiro'
import { PainelPremissas } from '@/components/planejamentoFinanceiro/PainelPremissas'
import {
  CenariosPlanejamento,
  type CenarioChip,
} from '@/components/planejamentoFinanceiro/CenariosPlanejamento'
import { SecaoComparacaoCenarios } from '@/components/planejamentoFinanceiro/SecaoComparacaoCenarios'
import { SecaoContaAConta } from '@/components/planejamentoFinanceiro/SecaoContaAConta'
import {
  SecaoDreProjecao,
  SecaoFluxoCaixaProjecao,
} from '@/components/planejamentoFinanceiro/SecoesDreFluxoCaixa'
import {
  calcularDetalhePorConta,
  calcularDreProjecao,
  calcularFluxoCaixaProjecao,
  type DetalheContasResultado,
} from '@/lib/planejamentoFinanceiroDetalhe'
import { compararCenarios, type CenarioParaComparacao } from '@/lib/planejamentoFinanceiroCenarios'
import { cenariosPlanejamentoService } from '@/services/cenariosPlanejamentoService'
import type { CenarioPlanejamentoRecord } from '@/types/finance'

const QTDE_ANOS_PASSADOS = 4
const hoje = new Date()

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export default function PlanejamentoFinanceiro12Meses() {
  const {
    selectedEmpresaId,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
    empresasIdsAtivas,
  } = useFilter()
  const { toast } = useToast()

  // Empresas-alvo da projeção: grupo ativo soma as empresas (NUNCA filtrar
  // lancamentos por 'grupo-XXX'); empresa ativa é consulta direta.
  const idsAlvo = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo?.empresas && grupoAtivo.empresas.length > 0) {
      return grupoAtivo.empresas
    }
    if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')) {
      return [selectedEmpresaId]
    }
    if (empresasIdsAtivas.length > 0) return empresasIdsAtivas
    return []
  }, [isGrupoAtivo, grupoAtivo, selectedEmpresaId, empresasIdsAtivas])
  const idsChave = idsAlvo.join(',')

  const [anoBase, setAnoBase] = useState(selectedAno)
  // O filtro global de exercício muda o ano-base da projeção.
  useEffect(() => {
    setAnoBase(selectedAno)
  }, [selectedAno])

  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [lancamentosRealizado, setLancamentosRealizado] = useState<LancamentoRecord[]>([])
  const [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)

  // Realtime debounced: rajadas de edição em lançamentos reprojetam após 1,5s.
  useRealtimeDebounced('lancamentos', () => setRecarga((r) => r + 1))

  const toastRef = useRef(toast)
  toastRef.current = toast

  const carregarDados = useCallback(async () => {
    const ids = idsChave ? idsChave.split(',') : []
    if (ids.length === 0) {
      setLancamentos([])
      setContas([])
      setPlanoContas([])
      setCarregando(false)
      return
    }
    setCarregando(true)
    const dataFim = `${anoBase}-12-31`
    const dataInicioRealizado = `${anoBase + 1}-01-01`
    const dataFimRealizado = `${anoBase + 1}-12-31`
    try {
      if (ids.length === 1) {
        const [lanc, cont, plano, lancReal] = await Promise.all([
          lancamentosService.getAll({ empresaId: ids[0], dataFim }),
          contasService.getAll({ empresaId: ids[0] }),
          planoContasService.getAll({ empresaId: ids[0] }),
          lancamentosService.getAll({
            empresaId: ids[0],
            dataInicio: dataInicioRealizado,
            dataFim: dataFimRealizado,
          }),
        ])
        setLancamentos(lanc)
        setContas(cont)
        setPlanoContas(plano)
        setLancamentosRealizado(lancReal)
      } else {
        const [lanc, cont, plano, lancReal] = await Promise.all([
          lancamentosService.getAll({ empresasIds: ids, dataFim }),
          contasService.getAll(),
          planoContasService.getAll(),
          lancamentosService.getAll({
            empresasIds: ids,
            dataInicio: dataInicioRealizado,
            dataFim: dataFimRealizado,
          }),
        ])
        const idsSet = new Set(ids)
        setLancamentos(lanc)
        setContas(cont.filter((c) => !c.empresa || idsSet.has(c.empresa)))
        setPlanoContas(plano.filter((p) => !p.empresa || idsSet.has(p.empresa)))
        setLancamentosRealizado(lancReal)
      }
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível ler os lançamentos do ano-base.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [idsChave, anoBase])

  useEffect(() => {
    let ativo = true
    carregarDados().then(() => {
      if (!ativo) return
    })
    return () => {
      ativo = false
    }
  }, [carregarDados, recarga])

  const historico: HistoricoAno | null = useMemo(
    () => calcularHistoricoAno(lancamentos, contas, planoContas, anoBase),
    [lancamentos, contas, planoContas, anoBase],
  )

  const [premissas, setPremissas] = useState<Premissas | null>(null)
  const [overrides, setOverrides] = useState<Overrides>({})
  const [chaveBasePremissas, setChaveBasePremissas] = useState('')
  const chaveBase = `${idsChave}|${anoBase}`

  // ===== Cenários alternativos =================================================
  // 'base' = premissas vivas (histórico derivado + edições atuais); um id de
  // registro = premissas/overrides salvos no cenário (substituem os vivos).
  const ID_CENARIO_BASE = 'base'
  const [cenarioAtivo, setCenarioAtivo] = useState<string>(ID_CENARIO_BASE)
  const [cenariosSalvos, setCenariosSalvos] = useState<CenarioPlanejamentoRecord[]>([])
  const [cenariosCarregando, setCenariosCarregando] = useState(true)

  const carregarCenarios = useCallback(async () => {
    if (idsAlvo.length === 0) {
      setCenariosSalvos([])
      setCenariosCarregando(false)
      return
    }
    setCenariosCarregando(true)
    try {
      const lista = await cenariosPlanejamentoService.getAll({
        empresaId: isGrupoAtivo ? undefined : selectedEmpresaId || idsAlvo[0],
        grupoId: isGrupoAtivo ? grupoAtivo?.id : undefined,
        anoBase,
      })
      setCenariosSalvos(lista)
      // Cenário excluído (por outra aba) não pode ficar pendente como ativo.
      setCenarioAtivo((atual) =>
        atual !== ID_CENARIO_BASE && !lista.some((c) => c.id === atual) ? ID_CENARIO_BASE : atual,
      )
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao carregar cenários',
        description: 'Não foi possível ler os cenários salvos deste escopo.',
        variant: 'destructive',
      })
    } finally {
      setCenariosCarregando(false)
    }
    // idsChave (string) evita loop quando empresasIdsAtivas muda de referência.
  }, [idsChave, anoBase, isGrupoAtivo, grupoAtivo, selectedEmpresaId])

  useEffect(() => {
    void carregarCenarios()
  }, [carregarCenarios])

  // Ao trocar a base histórica (empresa/grupo/ano), derivar premissas padrão
  // e limpar overrides. Edições de premissa NÃO rederivam (só a base muda).
  useEffect(() => {
    if (historico && chaveBase !== chaveBasePremissas) {
      setPremissas(premissasPadrao(historico))
      setOverrides({})
      setChaveBasePremissas(chaveBase)
    }
  }, [chaveBase, chaveBasePremissas, historico])

  const projecao: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissas) return null
    return projetar(historico, premissas, overrides)
  }, [historico, premissas, overrides])

  // ===== Premissas/overrides EFETIVOS (cenário ativo sobre os vivos) ===========
  // Ao selecionar um cenário salvo, as premissas DELE substituem as vivas e
  // tudo (gráficos, tabela, KPIs, comparativo) recalcula na hora; ao voltar
  // ao Base, as vivas retornam intactas.
  const cenarioSalvoAtivo = cenariosSalvos.find((c) => c.id === cenarioAtivo) || null
  const premissasEfetivas: Premissas | null = useMemo(() => {
    const salv = cenarioSalvoAtivo?.premissas as
      | { premissas?: Premissas; overrides?: Overrides }
      | undefined
    return salv?.premissas && typeof salv.premissas === 'object' ? salv.premissas : premissas
  }, [cenarioSalvoAtivo, premissas])
  const overridesEfetivos: Overrides = useMemo(() => {
    const salv = cenarioSalvoAtivo?.premissas as
      | { premissas?: Premissas; overrides?: Overrides }
      | undefined
    return salv?.overrides && typeof salv.overrides === 'object' ? salv.overrides : overrides
  }, [cenarioSalvoAtivo, overrides])
  const emCenarioSalvo = cenarioAtivo !== ID_CENARIO_BASE && cenarioSalvoAtivo !== null
  // Edição de célula em cenário salvo: base de edição local (parte dos overrides
  // do cenário; ao salvar, o objeto completo é gravado de volta no cenário).
  const [cenarioOverridesEdicao, setCenarioOverridesEdicao] = useState<Overrides | null>(null)
  const [salvandoCenario, setSalvandoCenario] = useState(false)
  useEffect(() => {
    setCenarioOverridesEdicao(null)
  }, [cenarioAtivo])
  const overridesEdicaoEfetivos: Overrides = useMemo(
    () => cenarioOverridesEdicao ?? overridesEfetivos,
    [cenarioOverridesEdicao, overridesEfetivos],
  )
  const salvarNoCenarioAtivo = useCallback(async () => {
    if (!cenarioSalvoAtivo || !premissasEfetivas) return
    setSalvandoCenario(true)
    try {
      await cenariosPlanejamentoService.atualizar(cenarioSalvoAtivo.id, {
        premissas: {
          premissas: premissasEfetivas,
          overrides: cenarioOverridesEdicao ?? overridesEfetivos,
        },
      })
      setCenariosSalvos((l) =>
        l.map((c) =>
          c.id === cenarioSalvoAtivo.id
            ? {
                ...c,
                premissas: {
                  premissas: premissasEfetivas,
                  overrides: cenarioOverridesEdicao ?? overridesEfetivos,
                },
              }
            : c,
        ),
      )
      setCenarioOverridesEdicao(null)
      toastRef.current({
        title: 'Cenário atualizado',
        description: `Premissas salvas em "${cenarioSalvoAtivo.nome}".`,
      })
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao salvar no cenário',
        description: 'Não foi possível gravar as premissas no cenário.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoCenario(false)
    }
  }, [cenarioSalvoAtivo, premissasEfetivas, cenarioOverridesEdicao, overridesEfetivos])

  const projecaoAtiva: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissasEfetivas) return null
    return projetar(historico, premissasEfetivas, overridesEdicaoEfetivos)
  }, [historico, premissasEfetivas, overridesEdicaoEfetivos])

  // Em cenário salvo, o que é exibido é a projeção do cenário.
  // Declarado antes dos usos (detalhePorConta/DRE/Fluxo) para evitar TS2448.
  const projecaoExibida = projecaoAtiva ?? projecao

  // ===== Comparativo Planejado × Realizado (camada nova, não altera a
  // projeção): realizado = DRE real do ANO DA PROJEÇÃO (anoBase + 1), lido
  // com a mesma classificação do histórico. Recalcula sozinho quando mudam
  // premissas/overrides (planejado), filtro global (recarga/ids/ano) e
  // realtime de lançamentos (recarga).
  const comparativo = useMemo(() => {
    if (!projecaoAtiva) return null
    const anoProjecao = projecaoAtiva.anoProjecao
    const realizadoPorMes = calcularRealizadoAno(
      lancamentosRealizado,
      contas,
      planoContas,
      anoProjecao,
    )
    return calcularComparativo(
      anoProjecao,
      projecaoAtiva.meses,
      realizadoPorMes,
      premissasEfetivas?.saldoInicialCaixa ?? 0,
    )
  }, [projecaoAtiva, lancamentosRealizado, contas, planoContas, premissasEfetivas])

  // ===== Comparação lado a lado (Base + salvos) — mesma lib (projetar) ======
  const comparacaoCenarios = useMemo(() => {
    if (!historico || !historico.temDados) return null
    const lista: CenarioParaComparacao[] = []
    if (premissas) {
      lista.push({
        id: ID_CENARIO_BASE,
        nome: 'Base',
        cor: '#64748b',
        premissas,
        overrides,
        base: true,
      })
    }
    for (const c of cenariosSalvos) {
      const salv = c.premissas as { premissas?: Premissas; overrides?: Overrides } | undefined
      if (!salv?.premissas || typeof salv.premissas !== 'object') continue
      lista.push({
        id: c.id,
        nome: c.nome,
        cor: c.cor,
        premissas: salv.premissas,
        overrides: (salv.overrides && typeof salv.overrides === 'object'
          ? salv.overrides
          : {}) as Overrides,
        base: false,
      })
    }
    return lista.length > 1 ? compararCenarios(historico, lista) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historico, premissas, overrides, cenariosSalvos])

  // ===== Ações de cenário ======================================================
  const salvarComoCenario = useCallback(
    async (nome: string, cor: string) => {
      if (!premissas) return
      try {
        const registro = await cenariosPlanejamentoService.criar({
          empresa: isGrupoAtivo ? undefined : selectedEmpresaId || idsAlvo[0],
          grupo: isGrupoAtivo ? grupoAtivo?.id : undefined,
          anoBase,
          nome,
          cor,
          premissas: { premissas, overrides },
        })
        setCenariosSalvos((l) => [registro, ...l])
        setCenarioAtivo(registro.id)
        toastRef.current({
          title: 'Cenário salvo',
          description: `"${nome}" criado com as premissas atuais.`,
        })
      } catch (e) {
        console.error(e)
        toastRef.current({
          title: 'Erro ao salvar cenário',
          description: 'Não foi possível salvar o cenário.',
          variant: 'destructive',
        })
      }
    },
    [premissas, overrides, anoBase, isGrupoAtivo, grupoAtivo, selectedEmpresaId, idsAlvo],
  )

  const editarCenario = useCallback(async (id: string, nome: string, cor: string) => {
    try {
      await cenariosPlanejamentoService.atualizar(id, { nome, cor })
      setCenariosSalvos((l) => l.map((c) => (c.id === id ? { ...c, nome, cor } : c)))
      toastRef.current({ title: 'Cenário atualizado' })
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao atualizar cenário',
        description: 'Não foi possível salvar as alterações do cenário.',
        variant: 'destructive',
      })
    }
  }, [])

  // ===== Detalhamento da projeção ativa (Conta a conta, DRE, Fluxo) ============
  // Derivado da MESMA projecaoExibida (cenário selecionado): trocar cenário
  // recalcula as três visões automaticamente.
  const detalhePorConta: DetalheContasResultado | null = useMemo(() => {
    if (!historico || !projecaoExibida) return null
    return calcularDetalhePorConta(historico, projecaoExibida, lancamentos, contas, planoContas)
  }, [historico, projecaoExibida, lancamentos, contas, planoContas])

  const dreProjecao = useMemo(() => {
    if (!detalhePorConta || !projecaoExibida) return null
    return calcularDreProjecao(detalhePorConta, projecaoExibida)
  }, [detalhePorConta, projecaoExibida])

  const fluxoCaixaProjecao = useMemo(() => {
    if (!detalhePorConta || !projecaoExibida || !premissasEfetivas) return null
    return calcularFluxoCaixaProjecao(
      detalhePorConta,
      projecaoExibida,
      premissasEfetivas.saldoInicialCaixa,
    )
  }, [detalhePorConta, projecaoExibida, premissasEfetivas])

  const excluirCenario = useCallback(async (id: string) => {
    try {
      await cenariosPlanejamentoService.excluir(id)
      setCenariosSalvos((l) => l.filter((c) => c.id !== id))
      setCenarioAtivo((atual) => (atual === id ? ID_CENARIO_BASE : atual))
      toastRef.current({ title: 'Cenário excluído' })
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao excluir cenário',
        description: 'Não foi possível excluir o cenário.',
        variant: 'destructive',
      })
    }
  }, [])

  const empresaNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa
        ? selectedEmpresa.nome || selectedEmpresa.nome_fantasia || 'Empresa Ativa'
        : 'Todas as empresas (Consolidado)'

  const temDados = Boolean(historico?.temDados)

  if (idsAlvo.length === 0) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Card className="max-w-md">
          <CardContent className="pt-6 text-center space-y-2">
            <FolderSearch className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Nenhuma empresa ou grupo ativo</p>
            <p className="text-sm text-slate-500">
              Selecione uma empresa ou grupo no filtro global para montar o planejamento.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (carregando) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <Skeleton className="h-9 w-96" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  if (!temDados) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Card className="max-w-lg">
          <CardContent className="pt-6 text-center space-y-3">
            <ClipboardList className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Sem lançamentos em {anoBase}</p>
            <p className="text-sm text-slate-500">
              O planejamento deriva do histórico real do ano-base. Registre lançamentos de {anoBase}{' '}
              (ou selecione outro ano) para que a projeção dos 12 meses seguintes seja calculada.
            </p>
            <Select value={String(anoBase)} onValueChange={(v) => setAnoBase(Number(v))}>
              <SelectTrigger className="w-40" aria-label="Selecionar ano-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(
                  { length: QTDE_ANOS_PASSADOS + 1 },
                  (_, i) => hoje.getFullYear() - i,
                ).map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!historico || !projecao || !premissas || !premissasEfetivas) return null

  const kpis = [
    {
      titulo: 'Receita total projetada',
      valor: fmtMoeda(projecaoExibida.receitaTotal),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historico.receitaTotal)}`,
      icone: TrendingUp,
      cor: 'text-sky-600',
      bg: 'bg-sky-50',
    },
    {
      titulo: 'Despesas totais projetadas',
      valor: fmtMoeda(projecaoExibida.despesasTotais),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historico.despesasFixasTotal + historico.despesasVariaveisTotal)}`,
      icone: TrendingDown,
      cor: 'text-rose-600',
      bg: 'bg-rose-50',
    },
    {
      titulo: 'Lucro projetado e margem média',
      valor: fmtMoeda(projecaoExibida.resultadoTotal),
      detalhe: `Margem média: ${fmtPct(projecaoExibida.margemMediaPct)} — Histórico ${anoBase}: ${fmtMoeda(historico.resultadoTotal)}`,
      icone: BarChart3,
      cor: projecaoExibida.resultadoTotal >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: projecaoExibida.resultadoTotal >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
    },
    {
      titulo: 'Ponto de equilíbrio médio (projetado)',
      valor:
        projecaoExibida.pontoEquilibrioMedio === null
          ? '—'
          : fmtMoeda(projecaoExibida.pontoEquilibrioMedio),
      detalhe: `Histórico: ${historico.pontoEquilibrioMedio === null ? '—' : fmtMoeda(historico.pontoEquilibrioMedio)}`,
      icone: Landmark,
      cor: 'text-violet-600',
      bg: 'bg-violet-50',
    },
  ]

  const chipsCenarios: CenarioChip[] = [
    { id: ID_CENARIO_BASE, nome: 'Base', cor: '#64748b', base: true },
    ...cenariosSalvos.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, base: false })),
  ]

  return (
    <div className="space-y-6 pb-8 print:space-y-3 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />

      {/* ---------- Cenários alternativos ---------- */}
      <CenariosPlanejamento
        cenarios={chipsCenarios}
        idAtivo={cenarioAtivo}
        carregando={cenariosCarregando}
        onSalvarComo={salvarComoCenario}
        onEditar={editarCenario}
        onExcluir={excluirCenario}
        onSelect={setCenarioAtivo}
      />
      {emCenarioSalvo && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-dashed px-3 py-1.5 text-xs text-slate-600 print:hidden">
          <span>
            Exibindo o cenário <strong>{cenarioSalvoAtivo?.nome}</strong> — os gráficos, KPIs e a
            tabela mensal refletem as premissas dele.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setCenarioAtivo(ID_CENARIO_BASE)}
          >
            Voltar ao Base
          </Button>
        </div>
      )}

      {/* ---------- Cabeçalho + ações ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:mb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Planejamento Financeiro 12 Meses</h1>
          <p className="text-sm text-slate-500">
            Projeção de {projecao.anoProjecao} derivada do histórico de {anoBase} — {empresaNome}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <Label htmlFor="ano-base" className="text-xs text-slate-500">
              Ano-base
            </Label>
            <Select value={String(anoBase)} onValueChange={(v) => setAnoBase(Number(v))}>
              <SelectTrigger id="ano-base" className="h-9 w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(
                  { length: QTDE_ANOS_PASSADOS + 1 },
                  (_, i) => hoje.getFullYear() - i,
                ).map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ControleOrientacaoImpressao />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs gap-1.5"
            onClick={() => window.print()}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Imprimir / Salvar PDF</span>
            <span className="lg:hidden" aria-hidden="true">
              Imprimir
            </span>
          </Button>
          <BotaoExportarExcel
            documentId="planejamento-financeiro-document"
            tituloRelatorio="Planejamento Financeiro 12 Meses"
            nomeBaseArquivo="planejamento-financeiro"
            exercicio={projecao.anoProjecao}
            desabilitado={carregando || !temDados}
          />
        </div>
      </div>

      <div id="planejamento-financeiro-document" className="space-y-6 print:space-y-3">
        {/* Cabeçalho do documento (impressão/Excel) */}
        <div className="hidden print:block">
          <h2 className="text-lg font-bold text-[#0B1F3A]">Planejamento Financeiro 12 Meses</h2>
          <p className="text-xs text-slate-600">
            {empresaNome} • Projeção {projecao.anoProjecao} (base {anoBase})
          </p>
        </div>

        {/* ---------- Premissas ---------- */}
        <section aria-label="Premissas ajustáveis">
          <Card>
            <CardContent className="pt-4">
              <div className="mb-3 flex items-center justify-between print:hidden">
                <h3 className="text-sm font-semibold">Premissas ajustáveis</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-slate-500"
                  onClick={() => {
                    setPremissas(premissasPadrao(historico))
                    setOverrides({})
                  }}
                >
                  <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
                  Restaurar cálculo
                </Button>
              </div>
              <PainelPremissas
                premissas={premissasEfetivas}
                historico={historico}
                onChange={setPremissas}
              />
            </CardContent>
          </Card>
        </section>

        {/* ---------- KPIs ---------- */}
        <section aria-label="KPIs da projeção">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {kpis.map((k) => {
              const Icone = k.icone
              return (
                <Card key={k.titulo}>
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-500">{k.titulo}</p>
                        <p className={`mt-1 truncate text-xl font-bold ${k.cor}`}>{k.valor}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{k.detalhe}</p>
                      </div>
                      <div className={`rounded-lg p-2 ${k.bg}`}>
                        <Icone className={`h-4 w-4 ${k.cor}`} aria-hidden="true" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>

        {/* ---------- Gráficos ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardContent className="pt-4">
              <h3 className="mb-2 text-sm font-semibold">
                Receita × Despesas × Resultado (12 meses)
              </h3>
              <GraficoProjecaoMensal meses={projecaoExibida.meses} />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <h3 className="mb-2 text-sm font-semibold">Composição das despesas</h3>
              <GraficoComposicaoDespesas meses={projecaoExibida.meses} />
            </CardContent>
          </Card>
        </div>

        {/* ---------- Comparativo Planejado × Realizado ---------- */}
        {comparativo && <SecaoComparativoPlanejadoRealizado comparativo={comparativo} />}

        {/* ---------- Comparação de cenários (lado a lado) ---------- */}
        {comparacaoCenarios && (
          <SecaoComparacaoCenarios comparacao={comparacaoCenarios} idCenarioAtivo={cenarioAtivo} />
        )}

        {/* ---------- Visões do motor novo (conta a conta, DRE, Fluxo) -------
            As três visões derivam da MESMA projeção do cenário ativo
            (detalhePorConta → DRE → Fluxo): os totais batem entre si.
            Cada <section> folha vira uma aba do Excel (exportadorExcel) e
            imprime como parte do documento da página. */}
        {detalhePorConta && (
          <SecaoContaAConta
            detalhe={detalhePorConta}
            receitaAgregada={projecaoExibida.receitaTotal}
            despesasFixasAgregadas={projecaoExibida.despesasFixasTotal}
            despesasVariaveisAgregadas={projecaoExibida.despesasVariaveisTotal}
          />
        )}
        {dreProjecao && <SecaoDreProjecao dre={dreProjecao} />}
        {fluxoCaixaProjecao && <SecaoFluxoCaixaProjecao fluxo={fluxoCaixaProjecao} />}

        {/* ---------- Tabela editável ---------- */}
        <section aria-label="Projeção mês a mês">
          <Card>
            <CardContent className="pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Projeção mês a mês — {projecaoExibida.anoProjecao}
                  {emCenarioSalvo && cenarioSalvoAtivo ? (
                    <span
                      className="ml-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                      style={{ backgroundColor: cenarioSalvoAtivo.cor }}
                      aria-hidden="true"
                    />
                  ) : null}
                </h3>
                {emCenarioSalvo ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs print:hidden"
                    disabled={salvandoCenario}
                    onClick={() => void salvarNoCenarioAtivo()}
                  >
                    {salvandoCenario ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Salvar no cenário
                  </Button>
                ) : (
                  Object.keys(overrides).length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs text-slate-500 print:hidden"
                      onClick={() => setOverrides({})}
                    >
                      <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
                      Restaurar cálculo
                    </Button>
                  )
                )}
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 bg-white text-xs">Linha</TableHead>
                      {projecaoExibida.meses.map((m) => (
                        <TableHead key={m.indice} className="text-center text-xs">
                          {m.label}
                        </TableHead>
                      ))}
                      <TableHead className="text-center text-xs font-bold">TOTAL</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(
                      [
                        ['Receita projetada', 'receita', true],
                        ['Despesas fixas reajustadas', 'despesasFixas', true],
                        ['Despesas variáveis', 'despesasVariaveis', false],
                        ['Investimentos', 'investimentos', false],
                        ['Resultado projetado', 'resultado', false],
                        ['Margem %', 'margemPct', false],
                        ['Saldo de caixa acumulado', 'caixaAcumulado', false],
                        ['Ponto de equilíbrio', 'pontoEquilibrio', false],
                      ] as const
                    ).map(([nome, campo, editavel]) => (
                      <TableRow key={campo}>
                        <TableCell className="sticky left-0 bg-white text-xs font-medium">
                          {nome}
                        </TableCell>
                        {projecaoExibida.meses.map((m) => {
                          const bruto = m[campo] as number | null
                          if (editavel) {
                            const overrideAtual =
                              overridesEdicaoEfetivos[String(m.indice)]?.[
                                campo === 'receita' ? 'receita' : 'despesasFixas'
                              ]
                            const difere =
                              overrideAtual !== undefined &&
                              Math.abs(
                                (bruto ?? 0) -
                                  (m[
                                    campo === 'receita'
                                      ? 'receitaCalculada'
                                      : 'despesasFixasCalculada'
                                  ] as number),
                              ) > 0.004
                            return (
                              <TableCell key={m.indice} className="p-0.5">
                                <Input
                                  aria-label={`${nome} de ${m.label}`}
                                  inputMode="decimal"
                                  className={`h-8 px-1 text-right text-xs ${difere ? 'border-amber-400 bg-amber-50' : ''}`}
                                  value={
                                    overrideAtual !== undefined
                                      ? formatarNumeroBrl(overrideAtual)
                                      : formatarNumeroBrl(bruto ?? 0)
                                  }
                                  onChange={(e) => {
                                    const n = parseNumeroBrl(e.target.value)
                                    if (emCenarioSalvo) {
                                      // Edição vai para o cenário ativo: base local
                                      // de edição = overrides do cenário (não os vivos).
                                      setCenarioOverridesEdicao((o) => {
                                        const chave = String(m.indice)
                                        const atual = { ...(o?.[chave] ?? {}) }
                                        if (campo === 'receita') atual.receita = n ?? 0
                                        else atual.despesasFixas = n ?? 0
                                        return { ...(o ?? {}), [chave]: atual }
                                      })
                                      return
                                    }
                                    setOverrides((o) => {
                                      const chave = String(m.indice)
                                      const atual = { ...(o[chave] ?? {}) }
                                      if (campo === 'receita') atual.receita = n ?? 0
                                      else atual.despesasFixas = n ?? 0
                                      return { ...o, [chave]: atual }
                                    })
                                  }}
                                />
                              </TableCell>
                            )
                          }
                          let texto: string
                          if (bruto === null || bruto === undefined) texto = '—'
                          else if (campo === 'margemPct') texto = fmtPct(bruto)
                          else texto = fmtMoeda(bruto)
                          return (
                            <TableCell
                              key={m.indice}
                              className={`text-right text-xs tabular-nums ${
                                campo === 'resultado' && bruto !== null
                                  ? bruto >= 0
                                    ? 'text-emerald-600'
                                    : 'text-rose-600'
                                  : ''
                              }`}
                            >
                              {texto}
                            </TableCell>
                          )
                        })}
                        <TableCell className="bg-slate-50 text-right text-xs font-semibold tabular-nums">
                          {campo === 'margemPct'
                            ? fmtPct(projecaoExibida.margemMediaPct)
                            : campo === 'caixaAcumulado'
                              ? fmtMoeda(projecaoExibida.caixaFinal)
                              : campo === 'pontoEquilibrio'
                                ? projecaoExibida.pontoEquilibrioMedio === null
                                  ? '—'
                                  : fmtMoeda(projecaoExibida.pontoEquilibrioMedio)
                                : fmtMoeda(
                                    campo === 'receita'
                                      ? projecaoExibida.receitaTotal
                                      : campo === 'despesasFixas'
                                        ? projecaoExibida.despesasFixasTotal
                                        : campo === 'despesasVariaveis'
                                          ? projecaoExibida.despesasVariaveisTotal
                                          : campo === 'investimentos'
                                            ? projecaoExibida.investimentosTotal
                                            : projecaoExibida.resultadoTotal,
                                  )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="text-xs font-bold">Caixa final projetado</TableCell>
                      <TableCell
                        colSpan={12}
                        className={`text-right text-sm font-bold tabular-nums ${
                          projecaoExibida.caixaFinal >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {fmtMoeda(projecaoExibida.caixaFinal)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Receita e despesas fixas são editáveis célula a célula (célula âmbar = valor
                manual). Variáveis = % da receita projetada; resultado desconta investimentos.
              </p>
            </CardContent>
          </Card>
        </section>

        <DocumentPrintFooter />
      </div>
    </div>
  )
}
