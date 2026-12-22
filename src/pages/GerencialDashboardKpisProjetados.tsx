/**
 * Página Dashboard de KPIs Projetados (Menu Planejamento).
 *
 * Camada de apresentação sobre a lib dashboardKpisProjetados (fonte única de
 * cálculo), que por sua vez deriva da MESMA cadeia do Planejamento Financeiro
 * 12 Meses: calcularDetalhePorConta → calcularDreProjecao →
 * calcularFluxoCaixaProjecao, a partir de projecaoExibida (cenário ativo,
 * fallback Base) + premissasEfetivas.saldoInicialCaixa.
 *
 * Conteúdo: KPIs da projeção (receita, despesas, resultado, margem, ponto de
 * equilíbrio, caixa acumulado, liquidez projetada), seleção de cenários
 * (chips Base + salvos), gráficos Recharts, comparativo Projetado × Realizado
 * com semáforo por mês (verde ≤5%, âmbar ≤15%, vermelho >15%) e aviso
 * orientador quando não há lançamentos.
 *
 * Padrão das telas gerenciais: empresa/grupo pelo FilterContext (NUNCA
 * useParams().id), impressão vertical/horizontal via lib/impressao e Excel
 * via BotaoExportarExcel (seções folha viram abas).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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
  Wallet,
  Percent,
  Droplets,
  FolderSearch,
  Printer,
  ClipboardList,
} from 'lucide-react'
import {
  calcularHistoricoAno,
  premissasPadrao,
  projetar,
  type Premissas,
  type HistoricoAno,
  type PlanejamentoFinanceiroResultado,
} from '@/lib/planejamentoFinanceiroCalculo'
import {
  calcularKpisProjetados,
  calcularComparativoPxR,
  corStatusDesvio,
  labelStatusDesvio,
  type LinhaPxR,
  type StatusDesvio,
} from '@/lib/dashboardKpisProjetados'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import type { LancamentoRecord, ContaRecord, PlanoContaRecord } from '@/types/finance'
import {
  GraficoProjecaoMensal,
  GraficoComposicaoDespesas,
} from '@/components/planejamentoFinanceiro/GraficosPlanejamentoFinanceiro'
import {
  CenariosPlanejamento,
  type CenarioChip,
} from '@/components/planejamentoFinanceiro/CenariosPlanejamento'
import { PainelPremissas } from '@/components/planejamentoFinanceiro/PainelPremissas'
import {
  calcularDetalhePorConta,
  calcularDreProjecao,
  calcularFluxoCaixaProjecao,
  type DetalheContasResultado,
} from '@/lib/planejamentoFinanceiroDetalhe'
import { cenariosPlanejamentoService } from '@/services/cenariosPlanejamentoService'
import type { CenarioPlanejamentoRecord } from '@/types/finance'
import {
  calcularDrillDownCentros,
  ROTULO_SEM_CENTRO,
  type DrillDownCentros,
} from '@/lib/dashboardKpisDrillDown'
import { refiltrarPorCentro, filtrarHistoricoPorCentro } from '@/lib/dashboardKpisFiltroCentro'
import { Building2, SlidersHorizontal } from 'lucide-react'
import {
  ModalDrillDownCentros,
  type KpiDrill,
} from '@/components/dashboardKpis/ModalDrillDownCentros'
import { MousePointerClick } from 'lucide-react'

const QTDE_ANOS_PASSADOS = 4
const hoje = new Date()

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

const ROTULO_SITUACAO: Record<StatusDesvio, string> = {
  ok: 'verde',
  atencao: 'âmbar',
  critico: 'vermelho',
}

function ChipStatus({ status }: { status: StatusDesvio | null }) {
  if (!status) {
    return <span className="text-[11px] text-slate-400 dark:text-slate-500">—</span>
  }
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${corStatusDesvio[status]}`}
      title={labelStatusDesvio[status]}
    >
      {ROTULO_SITUACAO[status]}
    </span>
  )
}

export default function GerencialDashboardKpisProjetados() {
  const {
    selectedEmpresaId,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
    empresasIdsAtivas,
  } = useFilter()
  const { toast } = useToast()

  // Empresa/grupo-alvo: grupo ativo soma as empresas (NUNCA filtrar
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
  useEffect(() => {
    setAnoBase(selectedAno)
  }, [selectedAno])

  // Mapa plano_contas.id → nome do centro (mesma fonte do drill-down: a
  // matriz oficial da DRE resolve centroNome por pc.expand.centro.nome).
  // Chave do seletor = centroNome exato que o drill-down agrega.
  const mapaCentroPorPlano = useMemo(() => {
    const mapa = new Map<string, string>()
    for (const pc of planoContas) {
      const nomeCentro = pc.expand?.centro?.nome?.trim()
      if (nomeCentro) mapa.set(pc.id, nomeCentro)
    }
    return mapa
  }, [planoContas])

  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [lancamentosRealizado, setLancamentosRealizado] = useState<LancamentoRecord[]>([])
  const [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)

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
    void carregarDados()
  }, [carregarDados, recarga])

  const historico: HistoricoAno | null = useMemo(
    () => calcularHistoricoAno(lancamentos, contas, planoContas, anoBase),
    [lancamentos, contas, planoContas, anoBase],
  )

  const [premissas, setPremissas] = useState<Premissas | null>(null)
  const [chaveBasePremissas, setChaveBasePremissas] = useState('')
  const chaveBase = `${idsChave}|${anoBase}`

  // ===== Cenários (chips Base + salvos; fallback sempre Base) ==================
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

  // Ao trocar a base (empresa/grupo/ano), derivar premissas padrão.
  useEffect(() => {
    if (historico && chaveBase !== chaveBasePremissas) {
      setPremissas(premissasPadrao(historico))
      setChaveBasePremissas(chaveBase)
    }
  }, [chaveBase, chaveBasePremissas, historico])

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
          premissas: { premissas, overrides: {} },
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
    [premissas, anoBase, isGrupoAtivo, grupoAtivo, selectedEmpresaId, idsAlvo],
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

  // ===== Premissas efetivas (cenário salvo substitui as vivas) ================
  const cenarioSalvoAtivo = cenariosSalvos.find((c) => c.id === cenarioAtivo) || null
  const premissasEfetivas: Premissas | null = useMemo(() => {
    const salv = cenarioSalvoAtivo?.premissas as
      | { premissas?: Premissas; overrides?: Record<string, never> }
      | undefined
    return salv?.premissas && typeof salv.premissas === 'object' ? salv.premissas : premissas
  }, [cenarioSalvoAtivo, premissas])
  const overridesEfetivos = useMemo(() => {
    const salv = cenarioSalvoAtivo?.premissas as
      | {
          premissas?: Premissas
          overrides?: Record<string, { receita?: number; despesasFixas?: number }>
        }
      | undefined
    return salv?.overrides && typeof salv.overrides === 'object' ? salv.overrides : {}
  }, [cenarioSalvoAtivo])

  const projecao: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissas) return null
    return projetar(historico, premissas, {})
  }, [historico, premissas])

  const projecaoAtiva: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissasEfetivas) return null
    return projetar(historico, premissasEfetivas, overridesEfetivos)
  }, [historico, premissasEfetivas, overridesEfetivos])

  // O que é exibido é a projeção do cenário ativo (fallback Base).
  const projecaoExibida = projecaoAtiva ?? projecao

  // ===== Cadeia oficial: detalhe por conta → DRE → Fluxo ======================
  const detalhePorConta: DetalheContasResultado | null = useMemo(() => {
    if (!historico || !projecaoExibida) return null
    return calcularDetalhePorConta(historico, projecaoExibida, lancamentos, contas, planoContas)
  }, [historico, projecaoExibida, lancamentos, contas, planoContas])

  const historicoFiltrado: HistoricoAno | null = useMemo(() => {
    if (!historico || !centroValido || centroFiltro === 'todos') return historico
    return filtrarHistoricoPorCentro(
      historico,
      lancamentos,
      contas,
      mapaCentroPorPlano,
      centroFiltro,
    )
  }, [historico, centroFiltro, centroValido, lancamentos, contas, mapaCentroPorPlano])

  const projecaoFiltrada: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!detalhePorConta || !projecaoExibida || !premissasEfetivas || !centroValido)
      return projecaoExibida
    return refiltrarPorCentro(detalhePorConta, projecaoExibida, premissasEfetivas, centroFiltro)
  }, [detalhePorConta, projecaoExibida, premissasEfetivas, centroFiltro, centroValido])

  const dreProjecao = useMemo(() => {
    if (!detalhePorConta || !projecaoFiltrada) return null
    return calcularDreProjecao(detalhePorConta, projecaoFiltrada)
  }, [detalhePorConta, projecaoFiltrada])

  const fluxoCaixaProjecao = useMemo(() => {
    if (!detalhePorConta || !projecaoFiltrada || !premissasEfetivas) return null
    return calcularFluxoCaixaProjecao(
      detalhePorConta,
      projecaoFiltrada,
      premissasEfetivas.saldoInicialCaixa,
    )
  }, [detalhePorConta, projecaoFiltrada, premissasEfetivas])

  // ===== Drill-down por centro de custo (MESMA projeção conta a conta) ========
  // Calculado sempre no topo (nunca condicional — regra de hooks do app): deriva
  // do detalhePorConta do cenário ativo, então trocar cenário/empresa/ano
  // recalcula junto. O modal apenas consome o resultado pronto.
  const drillDownCentros: DrillDownCentros | null = useMemo(
    () => (detalhePorConta ? calcularDrillDownCentros(detalhePorConta) : null),
    [detalhePorConta],
  )
  const [drillAberto, setDrillAberto] = useState(false)
  const [kpiDrill, setKpiDrill] = useState<KpiDrill>('receita')
  const abrirDrill = useCallback((kpi: KpiDrill) => {
    setKpiDrill(kpi)
    setDrillAberto(true)
  }, [])

  // ===== KPIs + comparativo: sempre a partir da VISÃO FILTRADA ================
  // Com 'todos' é a mesma projeção inteira (comportamento idêntico ao anterior);
  // com um centro selecionado, o kpis/pxr derivam do histórico+projeção do centro.
  const kpis = useMemo(
    () =>
      historicoFiltrado && projecaoFiltrada
        ? calcularKpisProjetados(historicoFiltrado, projecaoFiltrada)
        : null,
    [historicoFiltrado, projecaoFiltrada],
  )
  const pxr = useMemo(
    () =>
      historicoFiltrado && projecaoFiltrada
        ? calcularComparativoPxR(projecaoFiltrada, historicoFiltrado)
        : null,
    [historicoFiltrado, projecaoFiltrada],
  )

  // ===== Filtro por Centro de Custo (seletor no cabeçalho) ====================
  // Valor: 'todos' ou o centroNome exatamente como a lib do drill-down o
  // produz (linha.centroNome?.trim() || 'Sem Centro'). Estado persistente:
  // trocar de cenário/empresa/ano NÃO reseta o seletor (recalcula junto).
  const [centroFiltro, setCentroFiltro] = useState('todos')

  const centrosDisponiveis: string[] = useMemo(() => {
    if (!drillDownCentros) return []
    const nomes = new Set<string>()
    for (const item of drillDownCentros.itens) nomes.add(item.centroNome)
    return Array.from(nomes).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [drillDownCentros])

  const centroValido = centroFiltro === 'todos' || centrosDisponiveis.includes(centroFiltro)

  const nomeCentroFiltrado = centroFiltro === 'todos' ? null : centroValido ? centroFiltro : null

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
          <CardContent className="space-y-2 pt-6 text-center">
            <FolderSearch className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Nenhuma empresa ou grupo ativo</p>
            <p className="text-sm text-slate-500">
              Selecione uma empresa ou grupo no filtro global para calcular os KPIs projetados.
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
          <CardContent className="space-y-3 pt-6 text-center">
            <ClipboardList className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Sem lançamentos em {anoBase}</p>
            <p className="text-sm text-slate-500">
              Os KPIs projetados derivam do histórico real do ano-base. Registre lançamentos de{' '}
              {anoBase} (ou selecione outro ano) para que a projeção dos 12 meses seguintes seja
              calculada.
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

  if (
    !historico ||
    !projecao ||
    !premissas ||
    !premissasEfetivas ||
    !kpis ||
    !projecaoExibida ||
    !projecaoFiltrada
  ) {
    return null
  }

  const kpiCards: Array<{
    titulo: string
    valor: string
    detalhe: string
    icone: typeof TrendingUp
    cor: string
    bg: string
    drill?: KpiDrill
  }> = [
    {
      titulo: 'Receita total projetada',
      valor: fmtMoeda(kpis.receitaTotal),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historicoFiltrado.receitaTotal)}`,
      icone: TrendingUp,
      cor: 'text-sky-600',
      bg: 'bg-sky-50',
      drill: 'receita',
    },
    {
      titulo: 'Despesas totais projetadas',
      valor: fmtMoeda(kpis.despesasTotais),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historicoFiltrado.despesasFixasTotal + historicoFiltrado.despesasVariaveisTotal)}`,
      icone: TrendingDown,
      cor: 'text-rose-600',
      bg: 'bg-rose-50',
      drill: 'despesas',
    },
    {
      titulo: 'Resultado projetado',
      valor: fmtMoeda(kpis.resultadoTotal),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historicoFiltrado.resultadoTotal)}`,
      icone: BarChart3,
      cor: kpis.resultadoTotal >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: kpis.resultadoTotal >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
      drill: 'resultado',
    },
    {
      titulo: 'Margem média projetada',
      valor: fmtPct(kpis.margemMediaPct),
      detalhe: `Margem média do histórico: ${fmtPct(historicoFiltrado.margemContribuicaoMediaPct)}`,
      icone: Percent,
      cor: (kpis.margemMediaPct ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: 'bg-teal-50',
    },
    {
      titulo: 'Ponto de equilíbrio médio',
      valor: kpis.pontoEquilibrioMedio === null ? '—' : fmtMoeda(kpis.pontoEquilibrioMedio),
      detalhe: `Histórico: ${historicoFiltrado.pontoEquilibrioMedio === null ? '—' : fmtMoeda(historicoFiltrado.pontoEquilibrioMedio)}`,
      icone: Landmark,
      cor: 'text-violet-600',
      bg: 'bg-violet-50',
    },
    {
      titulo: 'Caixa acumulado final',
      valor: fmtMoeda(kpis.caixaFinal),
      detalhe: `Com saldo inicial de ${fmtMoeda(premissasEfetivas.saldoInicialCaixa)}`,
      icone: Wallet,
      cor: kpis.caixaFinal >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: kpis.caixaFinal >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
    },
    {
      titulo: 'Liquidez projetada',
      valor:
        kpis.liquidezMesesCobertura === null
          ? '—'
          : `${kpis.liquidezMesesCobertura.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} meses`,
      detalhe: 'Caixa final ÷ despesa média mensal (meses de cobertura)',
      icone: Droplets,
      cor: (kpis.liquidezMesesCobertura ?? 0) >= 1 ? 'text-sky-600' : 'text-amber-600',
      bg: 'bg-cyan-50',
    },
  ]

  const chipsCenarios: CenarioChip[] = [
    { id: ID_CENARIO_BASE, nome: 'Base', cor: '#64748b', base: true },
    ...cenariosSalvos.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, base: false })),
  ]

  const emCenarioSalvo = cenarioAtivo !== ID_CENARIO_BASE && cenarioSalvoAtivo !== null

  // Situação do mês no comparativo: Futuro (mês seguinte ao atual) ou
  // Sem movimento (passado sem lançamentos).
  const anoAtualRef = new Date().getFullYear()
  const mesAtualRef = new Date().getMonth()
  const situacaoMes = (linha: LinhaPxR): 'futuro' | 'sem-movimento' => {
    const indiceMes = Number(linha.anoMes.slice(5, 7)) - 1
    const futuro =
      projecaoExibida.anoProjecao > anoAtualRef ||
      (projecaoExibida.anoProjecao === anoAtualRef && indiceMes > mesAtualRef)
    return futuro ? 'futuro' : 'sem-movimento'
  }

  return (
    <div className="space-y-6 pb-8 print:space-y-3 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />

      {/* ---------- Cenários ---------- */}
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
            Exibindo o cenário <strong>{cenarioSalvoAtivo?.nome}</strong> — todos os KPIs, gráficos
            e comparativos refletem as premissas dele.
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
          <h1 className="text-2xl font-bold tracking-tight">Dashboard de KPIs Projetados</h1>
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
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <Label htmlFor="filtro-centro" className="text-xs text-slate-500">
              Centro de custo
            </Label>
            <Select value={centroFiltro} onValueChange={setCentroFiltro}>
              <SelectTrigger id="filtro-centro" className="h-9 w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="todos">Todos os centros</SelectItem>
                {centrosDisponiveis.map((nome) => (
                  <SelectItem key={nome} value={nome}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ControleOrientacaoImpressao />
          {nomeCentroFiltrado && (
            <div className="flex items-center gap-1.5 rounded-md bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Filtrado: <strong>{nomeCentroFiltrado}</strong>
              </span>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Imprimir / Salvar PDF</span>
            <span className="lg:hidden" aria-hidden="true">
              Imprimir
            </span>
          </Button>
          <BotaoExportarExcel
            documentId="dashboard-kpis-projetados-document"
            tituloRelatorio={
              nomeCentroFiltrado
                ? `Dashboard de KPIs Projetados — Centro: ${nomeCentroFiltrado}`
                : 'Dashboard de KPIs Projetados'
            }
            nomeBaseArquivo="dashboard-kpis-projetados"
            exercicio={projecao.anoProjecao}
            desabilitado={carregando || !temDados}
          />
        </div>
      </div>

      <div id="dashboard-kpis-projetados-document" className="space-y-6 print:space-y-3">
        {/* Cabeçalho do documento (impressão/Excel) */}
        <div className="hidden print:block">
          <h2 className="text-lg font-bold text-[#0B1F3A]">Dashboard de KPIs Projetados</h2>
          <p className="text-xs text-slate-600">
            {empresaNome} • Projeção {projecao.anoProjecao} (base {anoBase}) • Cenário:{' '}
            {emCenarioSalvo ? cenarioSalvoAtivo?.nome : 'Base'}
            {nomeCentroFiltrado ? ` • Centro de custo: ${nomeCentroFiltrado}` : ''}
          </p>
        </div>

        {/* ---------- Premissas do cenário ---------- */}
        <section aria-label="Premissas do cenário">
          <Card>
            <CardContent className="pt-4">
              <h3 className="mb-3 text-sm font-semibold print:hidden">Premissas do cenário</h3>
              <PainelPremissas
                premissas={premissasEfetivas}
                historico={historico}
                onChange={setPremissas}
              />
            </CardContent>
          </Card>
        </section>

        {/* ---------- KPIs da projeção ---------- */}
        <section aria-label="KPIs da projeção" data-bloco-excel="KPIs Projetados">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {kpiCards.map((k) => {
              const Icone = k.icone
              const ehDrill = k.drill !== undefined
              return (
                <Card key={k.titulo}>
                  <CardContent className="pt-4">
                    {ehDrill ? (
                      <button
                        type="button"
                        onClick={() => abrirDrill(k.drill!)}
                        aria-label={`Abrir drill-down por centro de custo de ${k.titulo}`}
                        className="group flex w-full items-start justify-between gap-2 rounded-md text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        title="Clique para ver o detalhe por centro de custo"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-500">
                            {k.titulo}
                            <span className="ml-1.5 hidden items-center text-[10px] font-normal text-slate-400 transition-colors group-hover:text-sky-600 md:inline-flex">
                              <MousePointerClick className="mr-0.5 h-3 w-3" aria-hidden="true" />
                              detalhe por centro
                            </span>
                          </p>
                          <p
                            className={`mt-1 truncate text-xl font-bold ${k.cor} group-hover:underline decoration-dotted underline-offset-4`}
                          >
                            {k.valor}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-400">{k.detalhe}</p>
                        </div>
                        <div className={`rounded-lg p-2 ${k.bg}`}>
                          <Icone className={`h-4 w-4 ${k.cor}`} aria-hidden="true" />
                        </div>
                      </button>
                    ) : (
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
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
          <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400 print:hidden">
            <MousePointerClick className="h-3 w-3" aria-hidden="true" />
            Clique nos KPIs de Receita, Despesas ou Resultado para abrir o drill-down por centro de
            custo (mesma projeção do cenário ativo).
          </p>
        </section>

        {/* Modal de drill-down por centro de custo */}
        <ModalDrillDownCentros
          open={drillAberto}
          onOpenChange={setDrillAberto}
          kpi={kpiDrill}
          drill={drillDownCentros}
          meses={projecaoExibida.meses}
          nomeEmpresa={empresaNome}
          anoProjecao={projecaoExibida.anoProjecao}
          carregando={false}
        />

        {/* ---------- Gráficos ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardContent className="pt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Receita × Despesas × Resultado (12 meses)</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-xs print:hidden"
                  onClick={() => abrirDrill('resultado')}
                  aria-label="Abrir drill-down por centro de custo do resultado projetado"
                >
                  <MousePointerClick className="h-3 w-3" aria-hidden="true" />
                  Detalhe por centro
                </Button>
              </div>
              <GraficoProjecaoMensal meses={projecaoExibida.meses} />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Composição das despesas</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-xs print:hidden"
                  onClick={() => abrirDrill('despesas')}
                  aria-label="Abrir drill-down por centro de custo das despesas projetadas"
                >
                  <MousePointerClick className="h-3 w-3" aria-hidden="true" />
                  Detalhe por centro
                </Button>
              </div>
              <GraficoComposicaoDespesas meses={projecaoExibida.meses} />
            </CardContent>
          </Card>
        </div>

        {/* ---------- Projeção mês a mês (resumo) ---------- */}
        <section aria-label="Projeção mês a mês" data-bloco-excel="Projeção Mensal">
          <Card>
            <CardContent className="pt-4">
              <h3 className="mb-3 text-sm font-semibold">
                Projeção mês a mês — {projecaoExibida.anoProjecao}
              </h3>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="sticky left-0 bg-muted/40 text-xs">Linha</TableHead>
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
                        ['Receita projetada', 'receita'],
                        ['Despesas fixas', 'despesasFixas'],
                        ['Despesas variáveis', 'despesasVariaveis'],
                        ['Investimentos', 'investimentos'],
                        ['Resultado', 'resultado'],
                        ['Margem %', 'margemPct'],
                        ['Caixa acumulado', 'caixaAcumulado'],
                        ['Ponto de equilíbrio', 'pontoEquilibrio'],
                      ] as const
                    ).map(([nome, campo]) => (
                      <TableRow key={campo}>
                        <TableCell className="sticky left-0 bg-background text-xs font-medium">
                          {nome}
                        </TableCell>
                        {projecaoExibida.meses.map((m) => {
                          const bruto = m[campo] as number | null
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
                              {bruto === null || bruto === undefined
                                ? '—'
                                : campo === 'margemPct'
                                  ? fmtPct(bruto)
                                  : fmtMoeda(bruto)}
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
                </Table>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ---------- DRE projetada (cadeia oficial) ---------- */}
        {dreProjecao && (
          <section aria-label="DRE projetada" data-bloco-excel="DRE Projetada">
            <Card>
              <CardContent className="pt-4">
                <h3 className="mb-3 text-sm font-semibold">
                  DRE projetada — {dreProjecao.anoProjecao}
                </h3>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="sticky left-0 bg-muted/40 text-xs">Linha</TableHead>
                        {projecaoExibida.meses.map((m) => (
                          <TableHead key={m.indice} className="text-center text-xs">
                            {m.label}
                          </TableHead>
                        ))}
                        <TableHead className="text-center text-xs font-bold">TOTAL</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dreProjecao.linhas.map((l) => (
                        <TableRow key={l.titulo}>
                          <TableCell className="sticky left-0 bg-background text-xs font-medium">
                            {l.titulo}
                          </TableCell>
                          {l.valoresPorMes.map((v, i) => (
                            <TableCell
                              key={i}
                              className={`text-right text-xs tabular-nums ${l.destaque ? 'font-semibold' : ''}`}
                            >
                              {fmtMoeda(v * l.sinal)}
                            </TableCell>
                          ))}
                          <TableCell className="bg-slate-50 text-right text-xs font-semibold tabular-nums">
                            {fmtMoeda(l.total * l.sinal)}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow>
                        <TableCell className="sticky left-0 bg-background text-xs font-bold">
                          {dreProjecao.resultado.titulo}
                        </TableCell>
                        {dreProjecao.resultado.valoresPorMes.map((v, i) => (
                          <TableCell
                            key={i}
                            className={`text-right text-xs font-semibold tabular-nums ${
                              v >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {fmtMoeda(v)}
                          </TableCell>
                        ))}
                        <TableCell
                          className={`bg-slate-50 text-right text-xs font-bold tabular-nums ${
                            dreProjecao.resultado.total >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {fmtMoeda(dreProjecao.resultado.total)}
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="sticky left-0 bg-background text-xs">
                          Margem %
                        </TableCell>
                        {dreProjecao.margemPctPorMes.map((v, i) => (
                          <TableCell key={i} className="text-right text-xs tabular-nums">
                            {fmtPct(v)}
                          </TableCell>
                        ))}
                        <TableCell className="bg-slate-50 text-right text-xs tabular-nums">
                          {fmtPct(dreProjecao.margemMediaPct)}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </section>
        )}

        {/* ---------- Fluxo de caixa projetado (cadeia oficial) ---------- */}
        {fluxoCaixaProjecao && fluxoCaixaProjecao.meses && (
          <section
            aria-label="Fluxo de caixa projetado"
            data-bloco-excel="Fluxo de Caixa Projetado"
          >
            <Card>
              <CardContent className="pt-4">
                <h3 className="mb-3 text-sm font-semibold">
                  Fluxo de caixa projetado — {projecaoExibida.anoProjecao}
                </h3>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="sticky left-0 bg-muted/40 text-xs">Linha</TableHead>
                        {fluxoCaixaProjecao.meses.map((m) => (
                          <TableHead key={m.indice} className="text-center text-xs">
                            {m.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(
                        [
                          ['Entradas', 'entradas'],
                          ['Saídas', 'saidas'],
                          ['Saldo do mês', 'saldoMes'],
                          ['Saldo acumulado', 'saldoAcumulado'],
                        ] as const
                      ).map(([nome, campo]) => (
                        <TableRow key={campo}>
                          <TableCell className="sticky left-0 bg-background text-xs font-medium">
                            {nome}
                          </TableCell>
                          {fluxoCaixaProjecao.meses.map((m) => (
                            <TableCell
                              key={m.indice}
                              className={`text-right text-xs tabular-nums ${
                                campo === 'saldoAcumulado'
                                  ? m.saldoAcumulado >= 0
                                    ? 'font-semibold text-emerald-600'
                                    : 'font-semibold text-rose-600'
                                  : ''
                              }`}
                            >
                              {fmtMoeda(m[campo])}
                            </TableCell>
                          ))}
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
              </CardContent>
            </Card>
          </section>
        )}

        {/* ---------- Comparativo Projetado × Realizado (semáforo) ---------- */}
        {pxr && (
          <section
            aria-label="Comparativo Projetado x Realizado"
            data-bloco-excel="Projetado x Realizado"
          >
            <Card>
              <CardContent className="pt-4">
                <h3 className="text-sm font-semibold">
                  Comparativo Projetado × Realizado — {projecaoExibida.anoProjecao}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Realizado = lançamentos reais de {projecaoExibida.anoProjecao} (DRE Gerencial
                  oficial) · Desvio % = |projetado − realizado| ÷ |realizado|
                </p>

                <div className="mt-3 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="text-xs">Mês</TableHead>
                        <TableHead className="text-xs">Situação</TableHead>
                        <TableHead className="text-right text-xs">Receita proj.</TableHead>
                        <TableHead className="text-right text-xs">Receita real.</TableHead>
                        <TableHead className="text-right text-xs">Desv. %</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-right text-xs">Resultado proj.</TableHead>
                        <TableHead className="text-right text-xs">Resultado real.</TableHead>
                        <TableHead className="text-right text-xs">Desv. %</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pxr.map((linha) => {
                        const situacao = linha.temReal
                          ? null
                          : situacaoMes(linha) === 'futuro'
                            ? 'Futuro'
                            : 'Sem movimento'
                        return (
                          <TableRow key={linha.anoMes}>
                            <TableCell className="text-xs font-medium">
                              {linha.label}/{projecaoExibida.anoProjecao}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                              {situacao ?? <ChipStatus status={linha.statusReceita} />}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {fmtMoeda(linha.receitaProj)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {linha.temReal ? fmtMoeda(linha.receitaReal) : '—'}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {linha.temReal ? fmtPct(linha.desvioReceitaPct) : '—'}
                            </TableCell>
                            <TableCell>
                              {linha.temReal ? (
                                <ChipStatus status={linha.statusReceita} />
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {fmtMoeda(linha.resultadoProj)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {linha.temReal ? fmtMoeda(linha.resultadoReal) : '—'}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {linha.temReal ? fmtPct(linha.desvioResultadoPct) : '—'}
                            </TableCell>
                            <TableCell>
                              {linha.temReal ? (
                                <ChipStatus status={linha.statusResultado} />
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Legenda — fora da tabela p/ não virar colunas no Excel */}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Tolerância (fixa):
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />≤ 5%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                    5% a 15%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                    &gt; 15%
                  </span>
                  <span>— Futuro / Sem movimento realizado</span>
                </div>
              </CardContent>
            </Card>
          </section>
        )}

        <DocumentPrintFooter />
      </div>
    </div>
  )
}
