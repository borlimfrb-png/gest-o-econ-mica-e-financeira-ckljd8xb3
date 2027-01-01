import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useMinhaEmpresa } from '@/contexts/MinhaEmpresaContext'
import { bscService } from '@/services/bscService'
import { perfilTemAcesso } from '@/lib/permissoesPerfis'
import {
  balancosService,
  centrosService,
  contasService,
  dreService,
  lancamentosCentroService,
  lancamentosService,
  metasLancamentosService,
  planoContasService,
  tiposDespesaService,
} from '@/services/financeService'
import { contratosService } from '@/services/contratosService'
import { recebiveisService } from '@/services/recebiveisService'
import { notasFiscaisService } from '@/services/notasFiscaisService'
import type {
  BalancoRecord,
  CentroRecord,
  ContaRecord,
  DreRecord,
  LancamentoCentroRecord,
  LancamentoRecord,
  MetaLancamentoRecord,
  PlanoContaRecord,
  TipoDespesaRecord,
  ContratoRecord,
  RecebivelRecord,
  NotaFiscalRecord,
  GrupoEmpresarialRecord,
  EmpresaRecord,
  BscIniciativaRecord,
  BscKpiRecord,
} from '@/types/finance'
import { ModalGerenciarMetas } from '@/components/ModalGerenciarMetas'
import { ModalRelatorioConsolidadoGrupoA4 } from '@/components/ModalRelatorioConsolidadoGrupoA4'
import { GraficoEvolucaoScoreBsc } from '@/components/GraficoEvolucaoScoreBsc'
import { WidgetAuditoriaSeguranca } from '@/components/WidgetAuditoriaSeguranca'
import { AlertaCertificadoA1Dashboard } from '@/components/AlertaCertificadoA1Dashboard'
import { calcularEvolucaoMensalScoreBsc } from '@/lib/bscMonthlyCalculations'
import {
  calcularBalanco,
  calcularDre,
  calcularIndicadores,
  consolidarBalancoAnual,
  consolidarDreAnual,
  formatBrlMil,
  formatNumber,
  formatPercent,
  formatCnpj,
} from '@/lib/financeCalculations'
import { analisarAlertasProativos } from '@/lib/alertasProativos'
import { cn } from '@/lib/utils'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { AnimatedCounter } from '@/components/AnimatedCounter'
import {
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  AreaChart,
  Area,
  LineChart,
  Line,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Building2,
  DollarSign,
  PieChart as PieIcon,
  BarChart3,
  Scale,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  CalendarClock,
  Target,
  FolderTree,
  Check,
  Tag,
  Download,
  FileText,
  Percent,
  AlertCircle,
  Eye,
  Plus,
  Bot,
  Sparkles,
  Network,
  Printer,
  Crown,
  Layers,
  Flame,
  Clock,
  ListTodo,
  Presentation,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'

const CHART_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899']

export default function Dashboard() {
  const navigate = useNavigate()
  const {
    empresas,
    grupos,
    selectedEmpresaId,
    selectedAno,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    isLoadingEmpresas,
    empresasIdsAtivas,
    reloadEmpresas,
    erroEmpresas,
    setSelectedEmpresaId,
  } = useFilter()
  const { user, isAdmin } = useAuth()
  const { minhaEmpresa, logoUrl } = useMinhaEmpresa()

  // Permissão do módulo de Planejamento (Apenas Admin e Empresa têm acesso)
  const temAcessoPlanejamento = useMemo(() => {
    return perfilTemAcesso(user?.role, 'planejamento')
  }, [user?.role])

  // Acesso à tela de Lançamentos (agora restrito ao perfil Admin)
  const podeAcessarLancamentos = useMemo(() => {
    return perfilTemAcesso(user?.role, 'lancamentos')
  }, [user?.role])

  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])
  const [allBalancos, setAllBalancos] = useState<BalancoRecord[]>([])
  const [allDres, setAllDres] = useState<DreRecord[]>([])
  const [lancamentosCentro, setLancamentosCentro] = useState<LancamentoCentroRecord[]>([])
  const [lancamentosFinanceiros, setLancamentosFinanceiros] = useState<LancamentoRecord[]>([])
  const [tiposDespesa, setTiposDespesa] = useState<TipoDespesaRecord[]>([])
  const [centros, setCentros] = useState<CentroRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [metas, setMetas] = useState<MetaLancamentoRecord[]>([])
  const [contratos, setContratos] = useState<ContratoRecord[]>([])
  const [recebiveis, setRecebiveis] = useState<RecebivelRecord[]>([])
  const [notasFiscais, setNotasFiscais] = useState<NotaFiscalRecord[]>([])
  const [bscIniciativas, setBscIniciativas] = useState<BscIniciativaRecord[]>([])
  const [bscKpis, setBscKpis] = useState<BscKpiRecord[]>([])
  const [modalMetasOpen, setModalMetasOpen] = useState(false)
  const [modalRelatorioGrupoOpen, setModalRelatorioGrupoOpen] = useState(false)
  const [loadingData, setLoadingData] = useState<boolean>(true)
  // Distinguir "sem cadastro" de "consulta falhou": com o erro visível (e
  // botão de repetir) o usuário não fica diante de um falso "Nenhuma empresa
  // cadastrada" quando a lista veio vazia por falha de rede/rate limit.
  const [erroCarregarEmpresas, setErroCarregarEmpresas] = useState<boolean>(false)

  useEffect(() => {
    setErroCarregarEmpresas(erroEmpresas)
  }, [erroEmpresas])

  const tentarRecarregarEmpresas = async () => {
    setErroCarregarEmpresas(false)
    await reloadEmpresas()
  }

  // Seletor de empresa do cabeçalho: usa o mesmo estado global (selectedEmpresaId)
  // que já alimenta KPIs, gráficos e últimos balanços. Com grupo ativo, lista só
  // os membros do grupo; sem grupo, todas as empresas carregadas.
  const empresasSeletor = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo) {
      const idsGrupo = grupoAtivo.empresas || []
      return empresas.filter((e) => idsGrupo.includes(e.id))
    }
    return empresas
  }, [empresas, isGrupoAtivo, grupoAtivo])

  const valorSeletorEmpresa =
    selectedEmpresaId && empresasSeletor.some((e) => e.id === selectedEmpresaId)
      ? selectedEmpresaId
      : 'todas'

  const handleSelecionarEmpresaDashboard = (valor: string) => {
    if (valor === 'todas') {
      // Com grupo ativo, "todas" mantém a visão consolidada do grupo.
      setSelectedEmpresaId(isGrupoAtivo && grupoAtivo ? `grupo-${grupoAtivo.id}` : '')
      return
    }
    setSelectedEmpresaId(valor)
  }

  // Se a empresa selecionada saiu da lista (ex.: troca de grupo), limpa a seleção.
  useEffect(() => {
    if (!selectedEmpresaId || selectedEmpresaId.startsWith('grupo-')) return
    if (empresasSeletor.length === 0) return
    if (!empresasSeletor.some((e) => e.id === selectedEmpresaId)) {
      setSelectedEmpresaId('')
    }
  }, [selectedEmpresaId, empresasSeletor, setSelectedEmpresaId])

  // Cálculo da evolução mensal do Score BSC (para o Dashboard)
  const dadosEvolucaoBsc = useMemo(() => {
    if (!temAcessoPlanejamento) return null

    // Filtrar KPIs do ano e empresa/grupo
    let kpisFiltrados: BscKpiRecord[] = []
    let balancosFiltrados: BalancoRecord[] = []
    let dresFiltrados: DreRecord[] = []
    let empresasDoGrupoList: Array<{ id: string; nome: string }> | undefined = undefined
    let kpisPorEmpresaMap: Map<string, BscKpiRecord[]> | undefined = undefined

    if (selectedEmpresaId && selectedEmpresaId.startsWith('grupo-')) {
      // Grupo empresarial
      const idsEmpresasDoGrupo = grupoAtivo?.empresas || []
      kpisFiltrados = bscKpis.filter(
        (k) => k.ano === selectedAno && idsEmpresasDoGrupo.includes(k.empresa),
      )
      balancosFiltrados = allBalancos.filter((b) => idsEmpresasDoGrupo.includes(b.empresa))
      dresFiltrados = allDres.filter((d) => idsEmpresasDoGrupo.includes(d.empresa))

      empresasDoGrupoList = empresas
        .filter((e) => idsEmpresasDoGrupo.includes(e.id))
        .map((e) => ({ id: e.id, nome: e.nome }))

      kpisPorEmpresaMap = new Map<string, BscKpiRecord[]>()
      idsEmpresasDoGrupo.forEach((empId) => {
        kpisPorEmpresaMap!.set(
          empId,
          bscKpis.filter((k) => k.ano === selectedAno && k.empresa === empId),
        )
      })
    } else if (selectedEmpresaId) {
      // Empresa individual
      kpisFiltrados = bscKpis.filter(
        (k) => k.ano === selectedAno && k.empresa === selectedEmpresaId,
      )
      balancosFiltrados = allBalancos.filter((b) => b.empresa === selectedEmpresaId)
      dresFiltrados = allDres.filter((d) => d.empresa === selectedEmpresaId)
    } else {
      // Sem empresa específica (todas)
      kpisFiltrados = bscKpis.filter((k) => k.ano === selectedAno)
      balancosFiltrados = allBalancos
      dresFiltrados = allDres
    }

    return calcularEvolucaoMensalScoreBsc({
      ano: selectedAno,
      kpis: kpisFiltrados,
      balancos: balancosFiltrados,
      dres: dresFiltrados,
      isGrupo: isGrupoAtivo,
      empresasDoGrupo: empresasDoGrupoList,
      kpisPorEmpresa: kpisPorEmpresaMap,
    })
  }, [
    temAcessoPlanejamento,
    bscKpis,
    allBalancos,
    allDres,
    selectedAno,
    selectedEmpresaId,
    isGrupoAtivo,
    grupoAtivo,
    empresas,
  ])

  const loadData = async () => {
    try {
      setLoadingData(true)
      const empFilterOpts =
        empresasIdsAtivas.length > 1
          ? { empresasIds: empresasIdsAtivas }
          : empresasIdsAtivas.length === 1
            ? { empresaId: empresasIdsAtivas[0] }
            : undefined

      const [
        allB,
        allD,
        allL,
        allTd,
        allC,
        allContas,
        allPlano,
        allLancFin,
        allMetas,
        allContratos,
        allRecebiveis,
        allNotas,
        allIniciativasBsc,
        allKpisBsc,
      ] = await Promise.all([
        balancosService.getAll(),
        dreService.getAll(),
        lancamentosCentroService.getAll(empFilterOpts),
        tiposDespesaService.getAll(empFilterOpts),
        centrosService.getAll(empFilterOpts),
        contasService.getAll(empFilterOpts),
        planoContasService.getAll(empFilterOpts),
        lancamentosService.getAll({ expandRelations: true }),
        metasLancamentosService.getAll({ expandRelations: true }),
        contratosService.listar().catch(() => [] as ContratoRecord[]),
        recebiveisService.listarPorPeriodo().catch(() => [] as RecebivelRecord[]),
        notasFiscaisService.listar().catch(() => [] as NotaFiscalRecord[]),
        bscService.getAllIniciativas().catch(() => [] as BscIniciativaRecord[]),
        bscService.getAll().catch(() => [] as BscKpiRecord[]),
      ])
      setAllBalancos(allB)
      setAllDres(allD)
      setLancamentosCentro(Array.from(new Map(allL.map((i) => [i.id, i])).values()))
      setTiposDespesa(Array.from(new Map(allTd.map((i) => [i.id, i])).values()))
      setCentros(Array.from(new Map(allC.map((i) => [i.id, i])).values()))
      setContas(Array.from(new Map(allContas.map((i) => [i.id, i])).values()))
      setPlanoContas(Array.from(new Map(allPlano.map((i) => [i.id, i])).values()))
      setLancamentosFinanceiros(allLancFin)
      setMetas(allMetas)
      setContratos(allContratos)
      setRecebiveis(allRecebiveis)
      setNotasFiscais(allNotas)
      setBscIniciativas(allIniciativasBsc || [])
      setBscKpis(allKpisBsc || [])

      if (selectedEmpresaId) {
        if (selectedEmpresaId.startsWith('grupo-')) {
          const [bGrupo, dGrupo] = await Promise.all([
            balancosService.getByEmpresa(selectedEmpresaId),
            dreService.getByEmpresa(selectedEmpresaId),
          ])
          setBalancos(bGrupo)
          setDres(dGrupo)
        } else {
          setBalancos(allB.filter((b) => b.empresa === selectedEmpresaId))
          setDres(allD.filter((d) => d.empresa === selectedEmpresaId))
        }
      } else {
        setBalancos(allB)
        setDres(allD)
      }
    } catch (err) {
      console.error('Erro ao carregar dados do dashboard:', err)
    } finally {
      setLoadingData(false)
    }
  }

  // Atualiza balanços e DREs quando selectedEmpresaId muda
  useEffect(() => {
    let isMounted = true
    const updateDadosEmpresa = async () => {
      if (selectedEmpresaId && selectedEmpresaId.startsWith('grupo-')) {
        try {
          const [bGrupo, dGrupo] = await Promise.all([
            balancosService.getByEmpresa(selectedEmpresaId),
            dreService.getByEmpresa(selectedEmpresaId),
          ])
          if (isMounted) {
            setBalancos(bGrupo)
            setDres(dGrupo)
          }
        } catch (err) {
          console.error('Erro ao consolidar balanços e DRE do grupo:', err)
        }
      } else if (allBalancos.length > 0 || allDres.length > 0) {
        if (selectedEmpresaId) {
          setBalancos(allBalancos.filter((b) => b.empresa === selectedEmpresaId))
          setDres(allDres.filter((d) => d.empresa === selectedEmpresaId))
        } else {
          setBalancos(allBalancos)
          setDres(allDres)
        }
      }
    }

    updateDadosEmpresa()
    return () => {
      isMounted = false
    }
  }, [selectedEmpresaId, allBalancos, allDres])

  useEffect(() => {
    loadData()
  }, [selectedEmpresaId, empresasIdsAtivas])

  // Realtime com debounce: um evento em qualquer coleção recarrega tudo, mas
  // rajadas (importações em lote, várias coleções de uma vez) são coalescidas
  // para não estourar o rate limit do backend (429) e deixar a tela vazia.
  useRealtimeDebounced<BalancoRecord>('balancos', () => {
    loadData()
  })
  useRealtimeDebounced<DreRecord>('dre', () => {
    loadData()
  })
  useRealtimeDebounced<LancamentoCentroRecord>('lancamentos_centro', () => {
    loadData()
  })
  useRealtimeDebounced<LancamentoRecord>('lancamentos', () => {
    loadData()
  })
  useRealtimeDebounced<TipoDespesaRecord>('tipos_despesa', () => {
    loadData()
  })
  useRealtimeDebounced<CentroRecord>('centros', () => {
    loadData()
  })
  useRealtimeDebounced<ContaRecord>('contas', () => {
    loadData()
  })
  useRealtimeDebounced<PlanoContaRecord>('plano_contas', () => {
    loadData()
  })
  useRealtimeDebounced<MetaLancamentoRecord>('metas_lancamentos', () => {
    loadData()
  })
  useRealtimeDebounced<ContratoRecord>('contratos', () => {
    loadData()
  })
  useRealtimeDebounced<RecebivelRecord>('recebiveis', () => {
    loadData()
  })
  useRealtimeDebounced<RecebivelRecord>('financeiro', () => {
    loadData()
  })
  useRealtimeDebounced<NotaFiscalRecord>('notas_fiscais', () => {
    loadData()
  })
  useRealtimeDebounced<BscIniciativaRecord>('bsc_iniciativas', () => {
    loadData()
  })
  useRealtimeDebounced<BscKpiRecord>('bsc_kpis', () => {
    loadData()
  })

  // SEÇÃO / INDICADORES DE NOTAS FISCAIS (NFSe)
  const resumoNfseDashboard = useMemo(() => {
    // Filtro por empresa se selecionada
    const notasFiltradas = notasFiscais.filter((n) => {
      if (selectedEmpresaId && n.empresa !== selectedEmpresaId) return false
      return true
    })

    // Notas válidas emitidas/enviadas
    const notasEmitidas = notasFiltradas.filter(
      (n) => n.status === 'Emitida' || n.status === 'Enviada',
    )
    const notasCanceladas = notasFiltradas.filter((n) => n.status === 'Cancelada')

    // Valores
    const faturamentoTotalEmitido = notasEmitidas.reduce(
      (acc, n) => acc + (Number(n.valor_servicos) || 0),
      0,
    )
    const totalImpostosEmitidos = notasEmitidas.reduce((acc, n) => {
      const iss = Number(n.valor_iss) || 0
      const pis = Number(n.valor_pis) || 0
      const cofins = Number(n.valor_cofins) || 0
      const inss = Number(n.valor_inss) || 0
      const ir = Number(n.valor_ir) || 0
      const csll = Number(n.valor_csll) || 0
      return acc + iss + pis + cofins + inss + ir + csll
    }, 0)
    const valorLiquidoTotal = notasEmitidas.reduce(
      (acc, n) => acc + (Number(n.valor_liquido) || 0),
      0,
    )

    // Inadimplência de Emissão:
    // Clientes que possuem emitir_nota_fiscal = true (ou contratos ativos com emitir_nota = true)
    // E possuem parcelas de recebíveis vencidas (ou a vencer) que ainda NÃO possuem nota fiscal emitida vinculada.
    const empresasComEmissaoAtiva = new Set(
      empresas.filter((e) => e.emitir_nota_fiscal).map((e) => e.id),
    )

    // Adiciona também empresas que possuem contratos com emitir_nota_fiscal = true
    for (const c of contratos) {
      if (c.emitir_nota_fiscal && c.contratante) {
        empresasComEmissaoAtiva.add(c.contratante)
      }
    }

    const hojeStr = new Date().toISOString().slice(0, 10)
    const parcelasSemNotaEmitida: {
      recebivel: RecebivelRecord
      empresaNome: string
      motivoInadimplencia: string
      diasAtraso: number
    }[] = []

    let valorInadimplenciaEmissao = 0

    // Set de recebíveis ou contratos que já possuem notas fiscais emitidas
    const contratosComNotasEmitidas = new Set(
      notasEmitidas.map((n) => n.contrato).filter(Boolean) as string[],
    )
    const empresasComNotasEmitidasMesAtual = new Set<string>()
    const mesAtualIso = hojeStr.slice(0, 7)

    for (const n of notasEmitidas) {
      if ((n.data_emissao || '').slice(0, 7) === mesAtualIso) {
        empresasComNotasEmitidasMesAtual.add(n.empresa)
      }
    }

    for (const r of recebiveis) {
      if (selectedEmpresaId && r.empresa !== selectedEmpresaId) continue

      // Deve pertencer a cliente com emissão de nota ativa
      if (!empresasComEmissaoAtiva.has(r.empresa)) continue

      const emp = empresas.find((e) => e.id === r.empresa) || r.expand?.empresa
      const empNome = emp?.nome || 'Empresa'
      const vencimentoYmd = (r.vencimento || '').slice(0, 10)
      const isVencida = vencimentoYmd && vencimentoYmd < hojeStr && r.status === 'Pendente'

      // Verifica se já teve nota emitida vinculada ao contrato ou se há parcela sem nota
      const jaTemNotaContrato = r.contrato ? contratosComNotasEmitidas.has(r.contrato) : false
      const jaTemNotaEmpresaMes = empresasComNotasEmitidasMesAtual.has(r.empresa)

      if (isVencida || (!jaTemNotaContrato && !jaTemNotaEmpresaMes && r.status === 'Pendente')) {
        let diasAtraso = 0
        if (vencimentoYmd) {
          const diffMs = new Date().getTime() - new Date(vencimentoYmd).getTime()
          diasAtraso = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)))
        }

        const motivo = isVencida
          ? `Parcela ${r.parcela} vencida há ${diasAtraso} dia(s) (${vencimentoYmd}) sem NFS-e emitida`
          : `Parcela ${r.parcela} pendente com "Emitir NF = Sim" aguardando emissão de nota`

        parcelasSemNotaEmitida.push({
          recebivel: r,
          empresaNome: empNome,
          motivoInadimplencia: motivo,
          diasAtraso,
        })
        valorInadimplenciaEmissao += Number(r.valor) || 0
      }
    }

    // Mini gráfico de faturamento mensal de notas (últimos 6 meses)
    const agora = new Date()
    const anoAtual = agora.getFullYear()
    const mesAtual = agora.getMonth() // 0-11
    const NOMES_MESES_ABREV = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]

    const mesesGraficoNfse: {
      key: string
      label: string
      faturamento: number
      impostos: number
      quantidade: number
    }[] = []

    for (let i = 5; i >= 0; i--) {
      const d = new Date(anoAtual, mesAtual - i, 1)
      const y = d.getFullYear()
      const m = d.getMonth()
      const key = `${y}-${String(m + 1).padStart(2, '0')}`
      const label = `${NOMES_MESES_ABREV[m]}/${String(y).slice(2)}`
      mesesGraficoNfse.push({
        key,
        label,
        faturamento: 0,
        impostos: 0,
        quantidade: 0,
      })
    }

    const mapMesesNfse = new Map<string, (typeof mesesGraficoNfse)[0]>()
    for (const mObj of mesesGraficoNfse) {
      mapMesesNfse.set(mObj.key, mObj)
    }

    for (const n of notasEmitidas) {
      const dStr = (n.data_emissao || '').slice(0, 7)
      const mObj = mapMesesNfse.get(dStr)
      if (mObj) {
        const val = Number(n.valor_servicos) || 0
        const iss = Number(n.valor_iss) || 0
        const pis = Number(n.valor_pis) || 0
        const cofins = Number(n.valor_cofins) || 0
        const inss = Number(n.valor_inss) || 0
        const ir = Number(n.valor_ir) || 0
        const csll = Number(n.valor_csll) || 0
        mObj.faturamento += val
        mObj.impostos += iss + pis + cofins + inss + ir + csll
        mObj.quantidade += 1
      }
    }

    // Últimas 5 notas emitidas para exibição rápida
    const ultimasNotasEmitidas = [...notasFiltradas]
      .sort((a, b) => (b.numero || 0) - (a.numero || 0))
      .slice(0, 6)

    return {
      totalNotasCadastradas: notasFiltradas.length,
      totalNotasEmitidas: notasEmitidas.length,
      totalNotasCanceladas: notasCanceladas.length,
      faturamentoTotalEmitido,
      totalImpostosEmitidos,
      valorLiquidoTotal,
      aliquotaEfetivaMedia:
        faturamentoTotalEmitido > 0 ? (totalImpostosEmitidos / faturamentoTotalEmitido) * 100 : 0,
      inadimplenciaEmissaoQtd: parcelasSemNotaEmitida.length,
      inadimplenciaEmissaoValor: valorInadimplenciaEmissao,
      parcelasSemNotaEmitida: parcelasSemNotaEmitida.slice(0, 5),
      mesesGraficoNfse,
      ultimasNotasEmitidas,
    }
  }, [notasFiscais, empresas, contratos, recebiveis, selectedEmpresaId])

  // Lookup maps
  const contasMap = useMemo(() => {
    const map = new Map<string, ContaRecord>()
    for (const c of contas) map.set(c.id, c)
    return map
  }, [contas])

  const centrosMap = useMemo(() => {
    const map = new Map<string, CentroRecord>()
    for (const c of centros) map.set(c.id, c)
    return map
  }, [centros])

  const tiposMap = useMemo(() => {
    const map = new Map<string, TipoDespesaRecord>()
    for (const t of tiposDespesa) map.set(t.id, t)
    return map
  }, [tiposDespesa])

  // Balanço e DRE consolidados do ano selecionado
  const balancosDaEmpresa = useMemo(() => {
    return selectedEmpresaId ? balancos.filter((b) => b.empresa === selectedEmpresaId) : balancos
  }, [balancos, selectedEmpresaId])

  const dresDaEmpresa = useMemo(() => {
    return selectedEmpresaId ? dres.filter((d) => d.empresa === selectedEmpresaId) : dres
  }, [dres, selectedEmpresaId])

  const balancoAtual = useMemo(() => {
    return consolidarBalancoAnual(balancosDaEmpresa, selectedAno)
  }, [balancosDaEmpresa, selectedAno])

  const dreAtual = useMemo(() => {
    return consolidarDreAnual(dresDaEmpresa, selectedAno)
  }, [dresDaEmpresa, selectedAno])

  // Totais e Indicadores calculados
  const calcB = calcularBalanco(balancoAtual)
  const calcD = calcularDre(dreAtual)
  const calcInd = calcularIndicadores(balancoAtual, dreAtual)

  // APURAÇÃO DE COMPOSIÇÃO DO GRUPO (quando isGrupoAtivo === true)
  const composicaoGrupo = useMemo(() => {
    if (!isGrupoAtivo || !grupoAtivo || !grupoAtivo.empresas || grupoAtivo.empresas.length === 0) {
      return null
    }

    const empresasIds = grupoAtivo.empresas || []
    const empresasMembros = empresas.filter((e) => empresasIds.includes(e.id))

    // Calcula balanço e DRE do exercício para cada empresa do grupo
    const itens = empresasMembros.map((emp) => {
      const bList = allBalancos.filter((b) => b.empresa === emp.id)
      const dList = allDres.filter((d) => d.empresa === emp.id)

      const bEmp = consolidarBalancoAnual(bList, selectedAno)
      const dEmp = consolidarDreAnual(dList, selectedAno)

      const calcBEmp = calcularBalanco(bEmp)
      const calcDEmp = calcularDre(dEmp)

      return {
        empresa: emp,
        ativoTotal: calcBEmp.ativoTotal,
        receitaLiquida: calcDEmp.receitaLiquida,
        lucroLiquido: calcDEmp.lucroLiquido,
        patrimonioLiquido: calcBEmp.patrimonioLiquido,
        pctAtivo: 0,
        pctReceita: 0,
        pctPL: 0,
      }
    })

    const totalAtivoGrupo = itens.reduce((acc, it) => acc + it.ativoTotal, 0)
    const totalReceitaGrupo = itens.reduce((acc, it) => acc + it.receitaLiquida, 0)
    const totalPLGrupo = itens.reduce((acc, it) => acc + it.patrimonioLiquido, 0)
    const totalLucroGrupo = itens.reduce((acc, it) => acc + it.lucroLiquido, 0)

    const itensComPct = itens.map((it) => ({
      ...it,
      pctAtivo: totalAtivoGrupo > 0 ? (it.ativoTotal / totalAtivoGrupo) * 100 : 0,
      pctReceita: totalReceitaGrupo > 0 ? (it.receitaLiquida / totalReceitaGrupo) * 100 : 0,
      pctPL: totalPLGrupo > 0 ? (it.patrimonioLiquido / totalPLGrupo) * 100 : 0,
    }))

    // Empresa que mais contribui para Ativo Total
    const maiorContribuinteAtivo =
      [...itensComPct].sort((a, b) => b.ativoTotal - a.ativoTotal)[0] || null

    // Empresa que mais contribui para Receita
    const maiorContribuinteReceita =
      [...itensComPct].sort((a, b) => b.receitaLiquida - a.receitaLiquida)[0] || null

    return {
      grupo: grupoAtivo,
      qtdEmpresas: empresasMembros.length,
      empresasMembros,
      itens: itensComPct,
      totalAtivoGrupo,
      totalReceitaGrupo,
      totalPLGrupo,
      totalLucroGrupo,
      maiorContribuinteAtivo,
      maiorContribuinteReceita,
    }
  }, [isGrupoAtivo, grupoAtivo, empresas, allBalancos, allDres, selectedAno])

  // SEÇÃO METAS DE LANÇAMENTOS DO MÊS / EXERCÍCIO / TRIMESTRE
  const cardsMetasCalculados = useMemo(() => {
    const agora = new Date()
    const anoAtual = agora.getFullYear()
    const mesAtual = agora.getMonth() + 1
    const diaAtual = agora.getDate()

    const metasFiltradas = metas.filter((m) => {
      const isAtiva = m.ativo ?? true
      if (!isAtiva) return false
      if (selectedEmpresaId && m.empresa !== selectedEmpresaId) return false
      return true
    })

    const nomesMesesLista = [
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

    return metasFiltradas.map((meta) => {
      const isTrimestral = meta.periodo === 'Trimestral'
      const isAnual = meta.periodo === 'Anual'
      const emp = meta.expand?.empresa || empresas.find((e) => e.id === meta.empresa)
      const empNome = emp?.nome || 'Empresa'

      const centroObj =
        meta.expand?.centro || (meta.centro ? centrosMap.get(meta.centro) : undefined)
      const centroNome = centroObj
        ? centroObj.codigo
          ? `${centroObj.codigo} ${centroObj.nome}`
          : centroObj.nome
        : null

      // Meses correspondentes se for trimestral / anual
      let mesesDoPeriodo: number[] = []
      if (isAnual) {
        mesesDoPeriodo = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      } else if (isTrimestral) {
        const qStr = meta.trimestre || 'Q1'
        const qNum = parseInt(qStr.replace('Q', ''), 10) || 1
        mesesDoPeriodo = [(qNum - 1) * 3 + 1, (qNum - 1) * 3 + 2, (qNum - 1) * 3 + 3]
      } else {
        mesesDoPeriodo = [meta.mes]
      }

      // Filtrar lançamentos da meta
      const lancamentosMeta = lancamentosFinanceiros.filter((l) => {
        if (l.empresa !== meta.empresa) return false
        if (!l.data) return false
        const anoLanc = parseInt(l.data.slice(0, 4), 10)
        const mesLanc = parseInt(l.data.slice(5, 7), 10)
        if (anoLanc !== meta.ano) return false
        if (!mesesDoPeriodo.includes(mesLanc)) return false

        const pc = l.expand?.plano_conta || planoContas.find((p) => p.id === l.plano_conta)
        const conta = pc?.expand?.conta || (pc?.conta ? contasMap.get(pc.conta) : undefined)
        if (conta?.tipo !== meta.tipo) return false

        if (meta.centro) {
          const centroDoPlano = pc?.expand?.centro?.id || pc?.centro
          if (centroDoPlano !== meta.centro) return false
        }

        return true
      })

      const realizado = lancamentosMeta.reduce((acc, l) => acc + (Number(l.valor) || 0), 0)
      const atingimentoPct = meta.valor > 0 ? (realizado / meta.valor) * 100 : 0

      // Projeção para trimestral e anual
      let projecaoValor: number | null = null
      let projecaoPct: number | null = null
      let statusCor: 'green' | 'amber' | 'red' = 'red'

      if (isAnual) {
        // Meta Anual: Realizado acumulado até o mês atual. Projeção = (realizado / meses decorridos) * 12
        let mesesDecorridos = 0
        if (anoAtual > meta.ano) {
          mesesDecorridos = 12
        } else if (anoAtual < meta.ano) {
          mesesDecorridos = 0
        } else {
          // Mesmo ano: meses passados inteiros + fração do mês atual
          const totalDiasMes = new Date(anoAtual, mesAtual, 0).getDate()
          const fracaoMes = Math.min(1, Math.max(0.1, diaAtual / totalDiasMes))
          mesesDecorridos = mesAtual - 1 + fracaoMes
        }

        if (mesesDecorridos > 0 && realizado > 0) {
          projecaoValor = (realizado / mesesDecorridos) * 12
          projecaoPct = meta.valor > 0 ? (projecaoValor / meta.valor) * 100 : 0
        } else {
          projecaoValor = realizado
          projecaoPct = atingimentoPct
        }

        // Indicador tricolor: 🟢 projeção ≥ 100%, 🟠 70-99%, 🔴 < 70%
        if ((projecaoPct ?? 0) >= 100) {
          statusCor = 'green'
        } else if ((projecaoPct ?? 0) >= 70) {
          statusCor = 'amber'
        } else {
          statusCor = 'red'
        }
      } else if (isTrimestral) {
        let mesesDecorridos = 0
        if (anoAtual > meta.ano) {
          mesesDecorridos = 3
        } else if (anoAtual < meta.ano) {
          mesesDecorridos = 0
        } else {
          // Mesmo ano
          for (const m of mesesDoPeriodo) {
            if (mesAtual > m) {
              mesesDecorridos += 1
            } else if (mesAtual === m) {
              // Mês corrente: fração dos dias passados do mês
              const totalDiasMes = new Date(anoAtual, mesAtual, 0).getDate()
              const fracaoMes = Math.min(1, Math.max(0.1, diaAtual / totalDiasMes))
              mesesDecorridos += fracaoMes
            }
          }
        }

        if (mesesDecorridos > 0 && realizado > 0) {
          projecaoValor = (realizado / mesesDecorridos) * 3
          projecaoPct = meta.valor > 0 ? (projecaoValor / meta.valor) * 100 : 0
        } else {
          projecaoValor = realizado
          projecaoPct = atingimentoPct
        }

        if ((projecaoPct ?? 0) >= 100) {
          statusCor = 'green'
        } else if ((projecaoPct ?? 0) >= 70) {
          statusCor = 'amber'
        } else {
          statusCor = 'red'
        }
      } else {
        // Indicador mensal padrão: verde ≥100%, âmbar 70-99%, vermelho <70%
        if (atingimentoPct >= 100) {
          statusCor = 'green'
        } else if (atingimentoPct >= 70) {
          statusCor = 'amber'
        } else {
          statusCor = 'red'
        }
      }

      // Sparkline de evolução diária (apenas para metas do mês corrente, quando mensal)
      const isMesCorrente =
        !isTrimestral && !isAnual && meta.ano === anoAtual && meta.mes === mesAtual
      let sparklineData: { dia: number; valorAcumulado: number; pctAcumulado: number }[] = []

      if (isMesCorrente) {
        // Mapear cada dia de 1 até hoje
        const mapaDias = new Map<number, number>()
        for (let d = 1; d <= diaAtual; d++) {
          mapaDias.set(d, 0)
        }

        for (const l of lancamentosMeta) {
          const diaLanc = parseInt(l.data.slice(8, 10), 10)
          if (diaLanc >= 1 && diaLanc <= diaAtual) {
            mapaDias.set(diaLanc, (mapaDias.get(diaLanc) || 0) + (Number(l.valor) || 0))
          }
        }

        let somaAcumulada = 0
        for (let d = 1; d <= diaAtual; d++) {
          somaAcumulada += mapaDias.get(d) || 0
          const pctAcum = meta.valor > 0 ? (somaAcumulada / meta.valor) * 100 : 0
          sparklineData.push({
            dia: d,
            valorAcumulado: somaAcumulada,
            pctAcumulado: Number(pctAcum.toFixed(1)),
          })
        }
      }

      const mesNome = nomesMesesLista[meta.mes - 1] || `Mês ${meta.mes}`
      const periodoLabel = isTrimestral
        ? `${meta.trimestre || 'Q1'}/${meta.ano}`
        : isAnual
          ? `Ano ${meta.ano}`
          : `${mesNome}/${meta.ano}`

      return {
        ...meta,
        empresaNome: empNome,
        centroNome,
        mesNome,
        isAnual,
        periodoLabel,
        isTrimestral,
        isMesCorrente,
        sparklineData,
        realizado,
        atingimentoPct,
        projecaoValor,
        projecaoPct,
        statusCor,
      }
    })
  }, [
    metas,
    selectedEmpresaId,
    lancamentosFinanceiros,
    planoContas,
    contasMap,
    centrosMap,
    empresas,
  ])

  // Exportação CSV do Resumo de Metas
  const exportarResumoMetasCsv = () => {
    if (cardsMetasCalculados.length === 0) return

    const headers = [
      'Empresa',
      'Tipo',
      'Centro de Custo',
      'Período',
      'Referência',
      'Ano',
      'Valor Meta (R$)',
      'Realizado (R$)',
      'Atingimento (%)',
      'Projeção Trimestre (R$)',
      'Status',
    ]

    const rows = cardsMetasCalculados.map((m) => {
      const statusTexto =
        m.statusCor === 'green' ? 'No Alvo' : m.statusCor === 'amber' ? 'Atenção' : 'Em Risco'
      return [
        `"${m.empresaNome.replace(/"/g, '""')}"`,
        `"${m.tipo}"`,
        `"${(m.centroNome || 'Geral').replace(/"/g, '""')}"`,
        `"${m.isTrimestral ? 'Trimestral' : m.isAnual ? 'Anual' : 'Mensal'}"`,
        `"${m.isTrimestral ? m.trimestre : m.isAnual ? `Ano ${m.ano}` : m.mesNome}"`,
        m.ano,
        m.valor.toFixed(2),
        m.realizado.toFixed(2),
        m.atingimentoPct.toFixed(2),
        m.projecaoValor !== null ? m.projecaoValor.toFixed(2) : '',
        `"${statusTexto}"`,
      ].join(';')
    })

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `resumo_metas_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // SEÇÃO COMPARATIVO ENTRE EMPRESAS (MÊS ATUAL)
  const dadosComparativoEmpresas = useMemo(() => {
    const now = new Date()
    const anoAtual = now.getFullYear()
    const mesAtual = now.getMonth() // 0-11
    const mmAtualStr = String(mesAtual + 1).padStart(2, '0')
    const anoMesAtualKey = `${anoAtual}-${mmAtualStr}`

    const NOMES_MESES_ABREV = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]
    const nomeMesAtual = `${NOMES_MESES_ABREV[mesAtual]}/${anoAtual}`

    const CORES_EMPRESAS = [
      '#2563EB',
      '#10B981',
      '#F59E0B',
      '#8B5CF6',
      '#EC4899',
      '#06B6D4',
      '#F97316',
      '#14B8A6',
      '#6366F1',
      '#84CC16',
    ]

    const dados = empresas.map((emp, idx) => {
      const lancs = lancamentosFinanceiros.filter(
        (l) => l.empresa === emp.id && (l.data || '').slice(0, 7) === anoMesAtualKey,
      )
      const totalMes = lancs.reduce((acc, l) => acc + (Number(l.valor) || 0), 0)

      return {
        empresaId: emp.id,
        nome: emp.nome,
        nomeCurto: emp.nome.length > 15 ? emp.nome.slice(0, 13) + '...' : emp.nome,
        segmento: emp.segmento,
        total: totalMes,
        qtd: lancs.length,
        color: CORES_EMPRESAS[idx % CORES_EMPRESAS.length],
      }
    })

    const totalGeral = dados.reduce((acc, d) => acc + d.total, 0)

    return {
      dados,
      nomeMesAtual,
      totalGeral,
    }
  }, [empresas, lancamentosFinanceiros])

  // PAINEL: FLUXO DE RECEBIMENTOS (Próximos 12 meses, Cards de status e Parcelas em aberto)
  const painelFluxoRecebimentos = useMemo(() => {
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const hojeStr = hoje.toISOString().slice(0, 10)
    const mesAtualStr = hojeStr.slice(0, 7)
    const anoAtual = hoje.getFullYear()
    const mesAtual = hoje.getMonth() // 0-11

    const nomesMesesAbrev = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]

    const nomesMesesCompletos = [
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

    // Previsão para os próximos 12 meses (incluindo o atual)
    const mesesProximos12: {
      key: string // YYYY-MM
      label: string // Mês/Ano (ex: Jan/25)
      labelCompleto: string // Mês/Ano completo (ex: Janeiro/2025)
      totalPrevisto: number
      quantidade: number
    }[] = []

    for (let i = 0; i < 12; i++) {
      const d = new Date(anoAtual, mesAtual + i, 1)
      const y = d.getFullYear()
      const m = d.getMonth()
      const key = `${y}-${String(m + 1).padStart(2, '0')}`
      const label = `${nomesMesesAbrev[m]}/${String(y).slice(2)}`
      const labelCompleto = `${nomesMesesCompletos[m]}/${y}`
      mesesProximos12.push({
        key,
        label,
        labelCompleto,
        totalPrevisto: 0,
        quantidade: 0,
      })
    }

    const mapMeses = new Map<string, (typeof mesesProximos12)[0]>()
    for (const mObj of mesesProximos12) {
      mapMeses.set(mObj.key, mObj)
    }

    // Filtrar recebíveis respeitando empresa/grupo selecionado
    const recebiveisFiltrados = recebiveis.filter((r) => {
      if (selectedEmpresaId) {
        if (selectedEmpresaId.startsWith('grupo-')) {
          if (!grupoAtivo?.empresas?.includes(r.empresa)) return false
        } else if (r.empresa !== selectedEmpresaId) {
          return false
        }
      }
      return true
    })

    // Itens em aberto (não baixados/não quitados, status Pendente)
    const recebiveisEmAberto = recebiveisFiltrados.filter((r) => r.status === 'Pendente')

    let totalAReceber = 0
    let totalVencendoMes = 0
    let totalAtrasado = 0
    let qtdAtrasada = 0
    let qtdVencendoMes = 0

    // Mapeamento de contratos e empresas para tabela
    const contratosMap = new Map<string, ContratoRecord>()
    for (const c of contratos) contratosMap.set(c.id, c)

    const empresasLocalMap = new Map<string, EmpresaRecord>()
    for (const emp of empresas) empresasLocalMap.set(emp.id, emp)

    const parcelasEmAbertoDetalhadas: Array<{
      recebivel: RecebivelRecord
      contratoNumero: string
      clienteNome: string
      vencimentoStr: string
      valor: number
      isVencida: boolean
      diasAtraso: number
      venceNoMes: boolean
    }> = []

    for (const r of recebiveisEmAberto) {
      const val = Number(r.valor) || 0
      const vencYmd = (r.vencimento || '').slice(0, 10)
      const mesVenc = vencYmd.slice(0, 7)

      totalAReceber += val

      const isVencida = Boolean(vencYmd && vencYmd < hojeStr)
      let diasAtraso = 0
      if (isVencida && vencYmd) {
        const diffMs = hoje.getTime() - new Date(vencYmd).getTime()
        diasAtraso = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
        totalAtrasado += val
        qtdAtrasada += 1
      }

      const venceNoMes = mesVenc === mesAtualStr
      if (venceNoMes) {
        totalVencendoMes += val
        qtdVencendoMes += 1
      }

      // Distribuição no gráfico de 12 meses (apenas parcelas não vencidas ou do mês em diante)
      const mesObj = mapMeses.get(mesVenc)
      if (mesObj) {
        mesObj.totalPrevisto += val
        mesObj.quantidade += 1
      }

      // Dados para tabela detalhada
      const contratoObj =
        r.expand?.contrato || (r.contrato ? contratosMap.get(r.contrato) : undefined)
      const empObj = r.expand?.empresa || empresasLocalMap.get(r.empresa)
      const contratanteObj = contratoObj?.contratante
        ? empresasLocalMap.get(contratoObj.contratante)
        : undefined

      const contratoNumero =
        contratoObj?.numero || (r.contrato ? `Contrato #${r.contrato.slice(0, 6)}` : 'Direto')
      const clienteNome = contratanteObj?.nome || empObj?.nome || 'Cliente'

      parcelasEmAbertoDetalhadas.push({
        recebivel: r,
        contratoNumero,
        clienteNome,
        vencimentoStr: vencYmd,
        valor: val,
        isVencida,
        diasAtraso,
        venceNoMes,
      })
    }

    // Ordenar parcelas em aberto por vencimento (mais antigas/vencidas primeiro)
    parcelasEmAbertoDetalhadas.sort((a, b) => {
      const va = a.vencimentoStr || '9999-99-99'
      const vb = b.vencimentoStr || '9999-99-99'
      return va.localeCompare(vb)
    })

    const totalPrevisto12Meses = mesesProximos12.reduce((acc, m) => acc + m.totalPrevisto, 0)
    const totalTitulos12Meses = mesesProximos12.reduce((acc, m) => acc + m.quantidade, 0)
    const temDadosGerais = recebiveisFiltrados.length > 0
    const temDadosGrafico = totalPrevisto12Meses > 0

    return {
      meses: mesesProximos12,
      totalAReceber,
      totalVencendoMes,
      totalAtrasado,
      qtdAtrasada,
      qtdVencendoMes,
      totalEmAberto: recebiveisEmAberto.length,
      totalPrevisto12Meses,
      totalTitulos12Meses,
      temDadosGerais,
      temDadosGrafico,
      parcelasEmAberto: parcelasEmAbertoDetalhadas,
    }
  }, [recebiveis, contratos, empresas, selectedEmpresaId, grupoAtivo])

  // CURVA DE RECEBIMENTO PREVISTO (Compatibilidade de referência)
  const dadosCurvaRecebimento = useMemo(() => {
    return {
      meses: painelFluxoRecebimentos.meses.slice(0, 6),
      totalPrevisto6Meses: painelFluxoRecebimentos.meses
        .slice(0, 6)
        .reduce((acc, m) => acc + m.totalPrevisto, 0),
      totalTitulosPrevistos: painelFluxoRecebimentos.meses
        .slice(0, 6)
        .reduce((acc, m) => acc + m.quantidade, 0),
      temDados: painelFluxoRecebimentos.temDadosGrafico,
    }
  }, [painelFluxoRecebimentos])

  // Distribuição de gastos por tipo de despesa (todos os lançamentos do usuário)
  const dataGastosPorTipo = useMemo(() => {
    const map = new Map<string, number>()
    for (const l of lancamentosCentro) {
      if (!l.tipo_despesa) continue
      const cur = map.get(l.tipo_despesa) || 0
      map.set(l.tipo_despesa, cur + (Number(l.valor) || 0))
    }
    const total = Array.from(map.values()).reduce((acc, v) => acc + v, 0)
    return {
      data: Array.from(map.entries())
        .map(([tipoId, value], idx) => ({
          name: tiposDespesa.find((t) => t.id === tipoId)?.nome || 'Sem tipo',
          value,
          color: CHART_COLORS[idx % CHART_COLORS.length],
        }))
        .filter((d) => d.value > 0)
        .sort((a, b) => b.value - a.value),
      total,
    }
  }, [lancamentosCentro, tiposDespesa])

  // Contas vinculadas ao balanço do exercício selecionado
  const contasVinculadasBalançoIds = useMemo(() => {
    if (!balancoAtual?.vinculos_contas) return null
    const ids = Object.values(balancoAtual.vinculos_contas).filter(Boolean) as string[]
    return ids.length > 0 ? new Set(ids) : null
  }, [balancoAtual])

  const matrizPlanoItens = useMemo(() => {
    if (!contasVinculadasBalançoIds) return planoContas
    const filtrados = planoContas.filter((p) => contasVinculadasBalançoIds.has(p.conta))
    return filtrados.length > 0 ? filtrados : planoContas
  }, [planoContas, contasVinculadasBalançoIds])

  const matrizContas = useMemo(() => {
    const contasIds = Array.from(new Set(matrizPlanoItens.map((p) => p.conta)))
    const lista = contasIds
      .map((id) => contasMap.get(id))
      .filter((c): c is ContaRecord => Boolean(c))
    return lista.sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''))
  }, [matrizPlanoItens, contasMap])

  const matrizCentros = useMemo(() => {
    return [...centros].sort((a, b) => {
      const codA = a.codigo || ''
      const codB = b.codigo || ''
      if (codA && codB) return codA.localeCompare(codB)
      return a.nome.localeCompare(b.nome)
    })
  }, [centros])

  const vinculosMatrizMap = useMemo(() => {
    const map = new Map<string, PlanoContaRecord>()
    for (const item of matrizPlanoItens) {
      map.set(`${item.conta}_${item.centro}`, item)
    }
    return map
  }, [matrizPlanoItens])

  // RESUMO DE LANÇAMENTOS POR EMPRESA
  const resumoLancamentosEmpresa = useMemo(() => {
    if (!selectedEmpresaId) return null

    const lancamentosDaEmpresa = lancamentosFinanceiros.filter(
      (l) => l.empresa === selectedEmpresaId,
    )

    const now = new Date()
    const anoAtual = now.getFullYear()
    const mesAtual = now.getMonth() // 0-11

    const mmAtualStr = String(mesAtual + 1).padStart(2, '0')
    const anoMesAtualKey = `${anoAtual}-${mmAtualStr}`

    const dataMesAnterior = new Date(anoAtual, mesAtual - 1, 1)
    const anoAnterior = dataMesAnterior.getFullYear()
    const mesAnterior = dataMesAnterior.getMonth()
    const mmAntStr = String(mesAnterior + 1).padStart(2, '0')
    const anoMesAnteriorKey = `${anoAnterior}-${mmAntStr}`

    let totalMesAtual = 0
    let totalMesAnterior = 0
    let qtdMesAtual = 0
    let qtdMesAnterior = 0

    const mesesUltimos6: {
      key: string
      label: string
      ativo: number
      passivo: number
      receita: number
      despesa: number
      pl: number
      outros: number
      total: number
    }[] = []

    const nomesMesesAbrev = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]

    for (let i = 5; i >= 0; i--) {
      const d = new Date(anoAtual, mesAtual - i, 1)
      const y = d.getFullYear()
      const m = d.getMonth()
      const key = `${y}-${String(m + 1).padStart(2, '0')}`
      const label = `${nomesMesesAbrev[m]}/${String(y).slice(2)}`
      mesesUltimos6.push({
        key,
        label,
        ativo: 0,
        passivo: 0,
        receita: 0,
        despesa: 0,
        pl: 0,
        outros: 0,
        total: 0,
      })
    }

    const mapMeses = new Map<string, (typeof mesesUltimos6)[0]>()
    for (const mObj of mesesUltimos6) {
      mapMeses.set(mObj.key, mObj)
    }

    for (const l of lancamentosDaEmpresa) {
      const val = Number(l.valor) || 0
      const dStr = (l.data || '').slice(0, 7)
      if (!dStr) continue

      if (dStr === anoMesAtualKey) {
        totalMesAtual += val
        qtdMesAtual += 1
      }
      if (dStr === anoMesAnteriorKey) {
        totalMesAnterior += val
        qtdMesAnterior += 1
      }

      const mesObj = mapMeses.get(dStr)
      if (mesObj) {
        mesObj.total += val
        const pc = l.expand?.plano_conta || planoContas.find((p) => p.id === l.plano_conta)
        const conta = pc?.expand?.conta || (pc?.conta ? contasMap.get(pc.conta) : undefined)
        const tipoConta = conta?.tipo

        if (tipoConta === 'Ativo') {
          mesObj.ativo += val
        } else if (tipoConta === 'Passivo') {
          mesObj.passivo += val
        } else if (tipoConta === 'Receita') {
          mesObj.receita += val
        } else if (tipoConta === 'Despesa') {
          mesObj.despesa += val
        } else if (tipoConta === 'Patrimônio Líquido') {
          mesObj.pl += val
        } else {
          mesObj.outros += val
        }
      }
    }

    let variacaoPercentual: number | null = null
    if (totalMesAnterior > 0) {
      variacaoPercentual = ((totalMesAtual - totalMesAnterior) / totalMesAnterior) * 100
    } else if (totalMesAtual > 0 && totalMesAnterior === 0) {
      variacaoPercentual = 100
    } else if (totalMesAtual === 0 && totalMesAnterior === 0) {
      variacaoPercentual = 0
    }

    const nomeMesAtual = `${nomesMesesAbrev[mesAtual]}/${anoAtual}`
    const nomeMesAnterior = `${nomesMesesAbrev[mesAnterior]}/${anoAnterior}`

    return {
      totalMesAtual,
      totalMesAnterior,
      qtdMesAtual,
      qtdMesAnterior,
      variacaoPercentual,
      nomeMesAtual,
      nomeMesAnterior,
      dadosUltimos6Meses: mesesUltimos6,
      totalLancamentosEmpresa: lancamentosDaEmpresa.length,
    }
  }, [selectedEmpresaId, lancamentosFinanceiros, planoContas, contasMap])

  // Gráficos Composição
  const dataComposicaoAtivo = [
    { name: 'Ativo Circulante', value: calcB.ativoCirculante, color: '#2563EB' },
    { name: 'Ativo Não Circulante', value: calcB.ativoNaoCirculante, color: '#0EA5E9' },
  ].filter((d) => d.value > 0)

  const dataComposicaoPassivoPL = [
    { name: 'Passivo Circulante', value: calcB.passivoCirculante, color: '#F59E0B' },
    { name: 'Passivo Não Circulante', value: calcB.passivoNaoCirculante, color: '#8B5CF6' },
    { name: 'Patrimônio Líquido', value: calcB.patrimonioLiquido, color: '#10B981' },
  ].filter((d) => d.value > 0)

  const anosOrdenados = Array.from(new Set(balancos.map((b) => b.ano))).sort((a, b) => a - b)

  const dataEvolucaoPL = anosOrdenados.map((ano) => {
    const b = consolidarBalancoAnual(balancosDaEmpresa, ano)
    const c = calcularBalanco(b)
    return {
      ano: String(ano),
      pl: c.patrimonioLiquido,
      ativo: c.ativoTotal,
    }
  })

  const dataEvolucaoReceitaLucro = anosOrdenados.map((ano) => {
    const d = consolidarDreAnual(dresDaEmpresa, ano)
    const c = calcularDre(d)
    return {
      ano: String(ano),
      receitaLiquida: c.receitaLiquida,
      lucroLiquido: c.lucroLiquido,
    }
  })

  interface AlertaMetaRiscoItem {
    id: string
    titulo: string
    descricao: string
    severidade: 'amber' | 'red' | 'blue' // amber = laranja, red = vermelho, blue = renovação contrato
    atingimentoPct?: number
    diasRestantes: number
    tipoAlerta?: 'meta' | 'contrato' | 'mes_aberto'
    contratoId?: string
    contratanteId?: string
    empresaId?: string
    mesAbertoNum?: number
    anoAbertoNum?: number
  }

  // EVOLUÇÃO 2: Planos de Ação BSC Vencidos e Vencendo em 7 dias (Módulo Planejamento)
  // Exibido apenas se usuário tiver perfil com acesso a 'planejamento' (Admin e Empresa)
  const alertasPlanosBsc = useMemo<AlertaMetaRiscoItem[]>(() => {
    if (!temAcessoPlanejamento) return []

    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const hojeStr = hoje.toISOString().slice(0, 10)

    const daqui7Dias = new Date(hoje)
    daqui7Dias.setDate(daqui7Dias.getDate() + 7)
    const daqui7DiasStr = daqui7Dias.toISOString().slice(0, 10)

    const lista: AlertaMetaRiscoItem[] = []

    // Filtrar pela empresa selecionada (ou todas se nenhuma ou grupo)
    const iniciativasFiltradas = bscIniciativas.filter((ini) => {
      if (ini.status === 'concluida' || !ini.prazo) return false
      if (selectedEmpresaId) {
        if (selectedEmpresaId.startsWith('grupo-')) {
          if (!grupoAtivo?.empresas?.includes(ini.empresa)) return false
        } else if (ini.empresa !== selectedEmpresaId) {
          return false
        }
      }
      return true
    })

    for (const ini of iniciativasFiltradas) {
      const prazoStr = ini.prazo.slice(0, 10)
      const emp = empresas.find((e) => e.id === ini.empresa)
      const empNome = emp?.nome || 'Empresa'

      const [anoP, mesP, diaP] = prazoStr.split('-').map(Number)
      const dataPrazo = new Date(anoP, mesP - 1, diaP)
      dataPrazo.setHours(0, 0, 0, 0)

      const diffTime = dataPrazo.getTime() - hoje.getTime()
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

      const prazoFormatado = `${String(diaP).padStart(2, '0')}/${String(mesP).padStart(2, '0')}/${anoP}`

      // Prazo vencido (< hoje) -> Severidade VERMELHA / destaque visual crítico
      if (prazoStr < hojeStr) {
        const diasAtraso = Math.abs(diffDays)
        lista.push({
          id: `bsc-vencido-${ini.id}`,
          titulo: `Plano Vencido: ${ini.titulo} (${empNome})`,
          descricao: `A iniciativa estratégica do BSC expirou há ${diasAtraso} dia(s) (prazo: ${prazoFormatado}). Responsável: ${ini.responsavel || 'Não atribuído'}. Progresso atual: ${ini.progresso ?? 0}%.`,
          severidade: 'red',
          diasRestantes: diffDays,
          tipoAlerta: 'meta',
          empresaId: ini.empresa,
        })
      } else if (prazoStr <= daqui7DiasStr) {
        // Vencendo nos próximos 7 dias -> Severidade Laranja / Atenção imediata
        const diasRestantes = diffDays === 0 ? 'Vence hoje' : `${diffDays} dia(s) restante(s)`
        lista.push({
          id: `bsc-vencendo-${ini.id}`,
          titulo: `Plano Vence em Breve: ${ini.titulo} (${empNome})`,
          descricao: `A iniciativa estratégica do BSC vence em ${diasRestantes} (${prazoFormatado}). Responsável: ${ini.responsavel || 'Não atribuído'}. Progresso atual: ${ini.progresso ?? 0}%.`,
          severidade: 'amber',
          diasRestantes: diffDays,
          tipoAlerta: 'meta',
          empresaId: ini.empresa,
        })
      }
    }

    return lista
  }, [temAcessoPlanejamento, bscIniciativas, selectedEmpresaId, grupoAtivo, empresas])

  // Estatísticas específicas de planos BSC para card de destaque visual
  const estatisticasPlanosBscDashboard = useMemo(() => {
    if (!temAcessoPlanejamento) return null
    const hojeStr = new Date().toISOString().slice(0, 10)
    const daqui7Dias = new Date()
    daqui7Dias.setDate(daqui7Dias.getDate() + 7)
    const daqui7DiasStr = daqui7Dias.toISOString().slice(0, 10)

    const daEmpresa = bscIniciativas.filter((i) => {
      if (i.status === 'concluida') return false
      if (selectedEmpresaId) {
        if (selectedEmpresaId.startsWith('grupo-')) {
          if (!grupoAtivo?.empresas?.includes(i.empresa)) return false
        } else if (i.empresa !== selectedEmpresaId) {
          return false
        }
      }
      return true
    })

    const vencidos = daEmpresa.filter((i) => i.prazo && i.prazo.slice(0, 10) < hojeStr)
    const vencendo7Dias = daEmpresa.filter((i) => {
      if (!i.prazo) return false
      const p = i.prazo.slice(0, 10)
      return p >= hojeStr && p <= daqui7DiasStr
    })

    return {
      totalPendentes: daEmpresa.length,
      vencidos,
      vencendo7Dias,
      totalAlerta: vencidos.length + vencendo7Dias.length,
    }
  }, [temAcessoPlanejamento, bscIniciativas, selectedEmpresaId, grupoAtivo])

  // Alertas de Renovação de Contratos (vencendo em 30 dias ou menos)
  const alertasContratosRenovacao = useMemo<AlertaMetaRiscoItem[]>(() => {
    const lista: AlertaMetaRiscoItem[] = []
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)

    for (const c of contratos) {
      if (selectedEmpresaId && c.contratante !== selectedEmpresaId) continue

      let dataFimStr = c.data_final ? c.data_final.slice(0, 10) : ''
      if (!dataFimStr && c.data_inicio) {
        const [sy, sm, sd] = c.data_inicio.slice(0, 10).split('-').map(Number)
        const tDate = new Date(
          sy || hoje.getFullYear(),
          (sm || 1) - 1 + Number(c.quantidade_meses || 12),
          sd || 1,
        )
        dataFimStr = `${tDate.getFullYear()}-${String(tDate.getMonth() + 1).padStart(2, '0')}-${String(tDate.getDate()).padStart(2, '0')}`
      }

      if (!dataFimStr) continue

      const [ano, mes, dia] = dataFimStr.split('-').map(Number)
      const dataFim = new Date(ano, mes - 1, dia)
      dataFim.setHours(0, 0, 0, 0)

      const diffTime = dataFim.getTime() - hoje.getTime()
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

      // Notificar se for vigente e faltar 30 dias ou menos
      if (diffDays >= 0 && diffDays <= 30) {
        const emp = c.expand?.contratante || empresas.find((e) => e.id === c.contratante)
        const empNome = emp?.nome || 'Empresa'
        const partes = dataFimStr.split('-')
        const dataBr = partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : dataFimStr
        const diasTexto = diffDays === 0 ? 'hoje' : diffDays === 1 ? '1 dia' : `${diffDays} dias`

        lista.push({
          id: `contrato-renovacao-${c.id}`,
          titulo: `Contrato com ${empNome} vence em ${diasTexto} (${dataBr})`,
          descricao: `O contrato de prestação de serviços com ${empNome} está próximo da vigência final. Clique em Renovar para abrir o formulário pré-preenchido.`,
          severidade: 'amber',
          diasRestantes: diffDays,
          tipoAlerta: 'contrato',
          contratoId: c.id,
          contratanteId: c.contratante,
        })
      }
    }

    return lista
  }, [contratos, selectedEmpresaId, empresas])

  // Alertas de Metas em Risco (Critérios específicos do requisito 1)
  const alertasMetasEmRisco = useMemo<AlertaMetaRiscoItem[]>(() => {
    const lista: AlertaMetaRiscoItem[] = []
    const agora = new Date()
    const anoAtual = agora.getFullYear()
    const mesAtual = agora.getMonth() + 1 // 1-12
    const diaAtual = agora.getDate()
    const totalDiasNoMes = new Date(anoAtual, agora.getMonth() + 1, 0).getDate()
    const diasRestantesMes = totalDiasNoMes - diaAtual

    // Trimestre atual
    const trimAtualNum = Math.floor((mesAtual - 1) / 3) + 1
    const trimAtualStr = `Q${trimAtualNum}` as const
    const mesesDoTrimestre = [
      (trimAtualNum - 1) * 3 + 1,
      (trimAtualNum - 1) * 3 + 2,
      (trimAtualNum - 1) * 3 + 3,
    ]
    const ultimoMesTrimestre = mesesDoTrimestre[2]
    const ultimoDiaTrimestre = new Date(anoAtual, ultimoMesTrimestre, 0).getDate()
    const fimTrimestreDate = new Date(anoAtual, ultimoMesTrimestre - 1, ultimoDiaTrimestre)
    const diffTimeTrimestre = fimTrimestreDate.getTime() - agora.getTime()
    const diasRestantesTrimestre = Math.max(0, Math.ceil(diffTimeTrimestre / (1000 * 60 * 60 * 24)))

    // Filtrar metas ativas do período corrente (mensais do mês atual OU trimestrais do trimestre atual OU anuais do ano atual)
    const metasCorrentes = metas.filter((m) => {
      const isAtiva = m.ativo ?? true
      if (!isAtiva) return false
      if (m.ano !== anoAtual) return false
      if (selectedEmpresaId && m.empresa !== selectedEmpresaId) return false

      const isTrimestral = m.periodo === 'Trimestral'
      const isAnual = m.periodo === 'Anual'
      if (isAnual) return true
      if (isTrimestral) {
        return m.trimestre === trimAtualStr
      }
      return m.mes === mesAtual
    })

    for (const meta of metasCorrentes) {
      const isTrimestral = meta.periodo === 'Trimestral'
      const isAnual = meta.periodo === 'Anual'
      const emp = meta.expand?.empresa || empresas.find((e) => e.id === meta.empresa)
      const empNome = emp?.nome || 'Empresa'
      const centroObj =
        meta.expand?.centro || (meta.centro ? centrosMap.get(meta.centro) : undefined)
      const centroLabel = centroObj
        ? ` · ${centroObj.codigo ? `${centroObj.codigo} ` : ''}${centroObj.nome}`
        : ''
      const periodoTag = isAnual
        ? ` [Anual ${meta.ano}]`
        : isTrimestral
          ? ` [Trimestral ${meta.trimestre}]`
          : ''
      const nomeIdentificador = `Meta de ${meta.tipo}${centroLabel}${periodoTag} (${empNome})`

      // Calcular realizado da meta respeitando tipo e centro vinculado
      const lancs = lancamentosFinanceiros.filter((l) => {
        if (l.empresa !== meta.empresa) return false
        if (!l.data) return false
        const anoLanc = parseInt(l.data.slice(0, 4), 10)
        const mesLanc = parseInt(l.data.slice(5, 7), 10)
        if (anoLanc !== meta.ano) return false

        if (isAnual) {
          // Todos os meses até o atual
          if (mesLanc > mesAtual) return false
        } else if (isTrimestral) {
          if (!mesesDoTrimestre.includes(mesLanc)) return false
        } else {
          if (mesLanc !== meta.mes) return false
        }

        const pc = l.expand?.plano_conta || planoContas.find((p) => p.id === l.plano_conta)
        const conta = pc?.expand?.conta || (pc?.conta ? contasMap.get(pc.conta) : undefined)
        if (conta?.tipo !== meta.tipo) return false

        if (meta.centro) {
          const centroDoPlano = pc?.expand?.centro?.id || pc?.centro
          if (centroDoPlano !== meta.centro) return false
        }
        return true
      })

      const realizado = lancs.reduce((acc, l) => acc + (Number(l.valor) || 0), 0)
      const pct = meta.valor > 0 ? (realizado / meta.valor) * 100 : 0
      const temLancamentos = lancs.length > 0 && realizado > 0

      if (isAnual) {
        // Regra Anual: < 50% faltando 3 meses ou menos para o fim do ano
        const mesesRestantesAno = 12 - mesAtual
        if (pct < 50 && mesesRestantesAno <= 3) {
          lista.push({
            id: `meta-risco-anual-${meta.id}`,
            titulo: `Meta Anual em risco: ${nomeIdentificador} está em ${formatPercent(
              pct,
              0,
            )} faltando ${mesesRestantesAno} ${mesesRestantesAno === 1 ? 'mês' : 'meses'}`,
            descricao: `Realizado acumulado de ${formatBrlMil(realizado)} de ${formatBrlMil(
              meta.valor,
            )} (${formatPercent(pct, 1)}). Faltam apenas ${mesesRestantesAno} ${
              mesesRestantesAno === 1 ? 'mês' : 'meses'
            } para o encerramento do exercício ${meta.ano}.`,
            severidade: 'amber',
            atingimentoPct: pct,
            diasRestantes: mesesRestantesAno * 30,
          })
        }
      } else if (isTrimestral) {
        // Regra Trimestral: menos de 50% e faltando menos de 15 dias para o fim do trimestre
        if (pct < 50 && diasRestantesTrimestre <= 15) {
          lista.push({
            id: `meta-risco-trim-${meta.id}`,
            titulo: `Meta Trimestral em risco: ${nomeIdentificador} está em ${formatPercent(
              pct,
              0,
            )} faltando ${diasRestantesTrimestre} ${diasRestantesTrimestre === 1 ? 'dia' : 'dias'}`,
            descricao: `Realizado acumulado de ${formatBrlMil(realizado)} de ${formatBrlMil(
              meta.valor,
            )} (${formatPercent(pct, 1)}). Faltam apenas ${diasRestantesTrimestre} ${
              diasRestantesTrimestre === 1 ? 'dia' : 'dias'
            } para o encerramento do trimestre (${meta.trimestre}/${meta.ano}).`,
            severidade: 'amber',
            atingimentoPct: pct,
            diasRestantes: diasRestantesTrimestre,
          })
        }
      } else {
        // Critério 2 (Vermelho): Meta com 0% de atingimento e mais de 15 dias do mês já passados
        if (!temLancamentos && diaAtual > 15) {
          lista.push({
            id: `meta-zero-${meta.id}`,
            titulo: `Atenção: ${nomeIdentificador} ainda não teve lançamentos este mês`,
            descricao: `Passaram-se ${diaAtual} dias do mês e nenhum lançamento de ${meta.tipo.toLowerCase()} foi registrado para esta meta de ${formatBrlMil(
              meta.valor,
            )}.`,
            severidade: 'red',
            atingimentoPct: 0,
            diasRestantes: diasRestantesMes,
          })
          continue
        }

        // Critério 1 (Laranja/Amber): Meta com menos de 50% de atingimento E faltando 5 dias ou menos para o fim do mês
        if (pct < 50 && diasRestantesMes <= 5) {
          lista.push({
            id: `meta-risco-${meta.id}`,
            titulo: `Meta em risco: ${nomeIdentificador} está em ${formatPercent(
              pct,
              0,
            )} faltando ${diasRestantesMes} ${diasRestantesMes === 1 ? 'dia' : 'dias'}`,
            descricao: `Realizado de ${formatBrlMil(realizado)} de ${formatBrlMil(
              meta.valor,
            )} (${formatPercent(pct, 1)}). Faltam apenas ${diasRestantesMes} ${
              diasRestantesMes === 1 ? 'dia' : 'dias'
            } para encerrar o mês.`,
            severidade: 'amber',
            atingimentoPct: pct,
            diasRestantes: diasRestantesMes,
          })
        }
      }
    }

    return lista
  }, [
    metas,
    selectedEmpresaId,
    empresas,
    centrosMap,
    lancamentosFinanceiros,
    planoContas,
    contasMap,
  ])

  // Alertas de Meses com Balanço/DRE em Aberto (fechado = false)
  const alertasMesesEmAberto = useMemo<AlertaMetaRiscoItem[]>(() => {
    const NOMES_MESES = [
      '',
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

    // Agrupa competências não fechadas por empresa + ano
    const empresasAnalisadas = selectedEmpresaId
      ? empresas.filter((e) => e.id === selectedEmpresaId)
      : empresas

    const lista: AlertaMetaRiscoItem[] = []

    for (const emp of empresasAnalisadas) {
      // Pega balanços e dres da empresa para o ano selecionado
      const balancosEmpAno = allBalancos.filter(
        (b) => b.empresa === emp.id && b.ano === selectedAno && b.mes && b.mes >= 1 && b.mes <= 12,
      )
      const dresEmpAno = dres.filter(
        (d) => d.empresa === emp.id && d.ano === selectedAno && d.mes && d.mes >= 1 && d.mes <= 12,
      )

      // Identifica os meses com registros lançados mas não fechados (fechado === false ou ausente/indefinido)
      const mesesComRegistro = new Set<number>()
      for (const b of balancosEmpAno) mesesComRegistro.add(b.mes!)
      for (const d of dresEmpAno) mesesComRegistro.add(d.mes!)

      const mesesAbertos: {
        mesNum: number
        mesNome: string
        temBalanco: boolean
        temDre: boolean
      }[] = []

      for (const mesNum of Array.from(mesesComRegistro).sort((a, b) => a - b)) {
        const b = balancosEmpAno.find((item) => item.mes === mesNum)
        const d = dresEmpAno.find((item) => item.mes === mesNum)

        const balancoAberto = b ? b.fechado !== true : false
        const dreAberto = d ? d.fechado !== true : false

        if (balancoAberto || dreAberto) {
          mesesAbertos.push({
            mesNum,
            mesNome: NOMES_MESES[mesNum] || `Mês ${mesNum}`,
            temBalanco: !!b,
            temDre: !!d,
          })
        }
      }

      if (mesesAbertos.length > 0) {
        const nomesMesesStr = mesesAbertos.map((m) => m.mesNome).join(', ')
        lista.push({
          id: `mes-aberto-${emp.id}-${selectedAno}`,
          titulo: `${mesesAbertos.length} competência(s) em aberto em ${selectedAno} (${emp.nome})`,
          descricao: `Meses com balanço/DRE pendentes de fechamento contábil: ${nomesMesesStr}. Faça o fechamento para consolidar os resultados no Patrimônio Líquido.`,
          severidade: 'amber',
          diasRestantes: 0,
          tipoAlerta: 'mes_aberto',
          empresaId: emp.id,
          anoAbertoNum: selectedAno,
          mesAbertoNum: mesesAbertos[0]?.mesNum,
        })
      }
    }

    return lista
  }, [selectedEmpresaId, empresas, allBalancos, dres, selectedAno])

  // Combina alertas de meses em aberto, contratos e metas em risco
  const todosAlertasInteligentes = useMemo(() => {
    // Alertas proativos de saúde financeira (Kanitz, Liquidez, Fleuriet, Margem, Endividamento)
    const alertasIndicadores: AlertaMetaRiscoItem[] = []
    const empresasParaAnalise = selectedEmpresaId
      ? empresas.filter((e) => e.id === selectedEmpresaId)
      : empresas

    for (const emp of empresasParaAnalise) {
      const bList = allBalancos.filter((b) => b.empresa === emp.id)
      const dList = dres.filter((d) => d.empresa === emp.id)
      const proativo = analisarAlertasProativos(bList, dList, selectedAno, emp)

      for (const a of proativo.alertasCriticos) {
        alertasIndicadores.push({
          id: `proativo-${emp.id}-${a.id}`,
          titulo: `${a.indicadorNome}: ${a.titulo} (${emp.nome})`,
          descricao: a.descricao,
          severidade: a.nivel === 'critico' ? 'red' : 'amber',
          diasRestantes: 0,
          tipoAlerta: 'meta',
          empresaId: emp.id,
        })
      }
    }

    return [
      ...alertasPlanosBsc,
      ...alertasIndicadores,
      ...alertasMesesEmAberto,
      ...alertasContratosRenovacao,
      ...alertasMetasEmRisco,
    ]
  }, [
    alertasPlanosBsc,
    empresas,
    selectedEmpresaId,
    allBalancos,
    dres,
    selectedAno,
    alertasMesesEmAberto,
    alertasContratosRenovacao,
    alertasMetasEmRisco,
  ])

  const [mostrarTodosAlertas, setMostrarTodosAlertas] = useState(false)
  const alertasVisiveis = mostrarTodosAlertas
    ? todosAlertasInteligentes
    : todosAlertasInteligentes.slice(0, 4)

  const scrollToMetas = () => {
    const el = document.getElementById('secao-metas-dashboard')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  // Lista de Últimos Balanços
  const ultimosBalancosList = allBalancos.slice(0, 5).map((b) => {
    const emp = empresas.find((e) => e.id === b.empresa)
    const cb = calcularBalanco(b)
    const lc = cb.passivoCirculante > 0 ? cb.ativoCirculante / cb.passivoCirculante : null
    return {
      id: b.id,
      empresaId: b.empresa,
      empresaNome: emp?.nome || 'Empresa',
      segmento: emp?.segmento || 'Outros',
      cnpj: emp?.cnpj || '',
      ano: b.ano,
      ativoTotal: cb.ativoTotal,
      passivoTotal: cb.passivoTotal,
      pl: cb.patrimonioLiquido,
      liquidezCorrente: lc,
    }
  })

  if (isLoadingEmpresas || (loadingData && empresas.length === 0)) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-medium">Carregando painel de indicadores...</p>
        </div>
      </div>
    )
  }

  if (empresas.length === 0) {
    // Consulta falhou (rede / rate limit): mostrar erro com retry em vez do
    // falso "Nenhuma empresa cadastrada" — a lista pode existir no banco.
    if (erroCarregarEmpresas) {
      return (
        <div className="bg-white rounded-2xl border border-amber-200 p-12 text-center max-w-lg mx-auto mt-8 shadow-sm">
          <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[#0B1F3A]">
            Não foi possível carregar as empresas
          </h3>
          <p className="text-xs text-slate-500 mt-2 mb-6">
            A consulta às empresas falhou (instabilidade de rede ou limite de requisições). As
            empresas cadastradas continuam no banco — tente novamente.
          </p>
          <Button
            onClick={tentarRecarregarEmpresas}
            disabled={isLoadingEmpresas}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs"
          >
            {isLoadingEmpresas ? 'Recarregando...' : 'Tentar novamente'}
          </Button>
        </div>
      )
    }
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-lg mx-auto mt-8 shadow-sm">
        <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Building2 className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-[#0B1F3A]">Nenhuma empresa cadastrada</h3>
        <p className="text-xs text-slate-500 mt-2 mb-6">
          Cadastre sua primeira empresa cliente para iniciar o diagnóstico financeiro e balanços
          patrimoniais.
        </p>
        <Button asChild className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs">
          <Link to="/empresas">Cadastrar Primeira Empresa</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* ========================================================================= */}
      {/* ALERTA DE VENCIMENTO DO CERTIFICADO DIGITAL A1 (EXCLUSIVO ADMIN)          */}
      {/* ========================================================================= */}
      {isAdmin && (
        <AlertaCertificadoA1Dashboard
          isAdmin={isAdmin}
          empresaId={
            selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
              ? selectedEmpresaId
              : empresas[0]?.id || null
          }
          empresaNome={
            selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
              ? selectedEmpresa?.nome
              : empresas[0]?.nome || null
          }
        />
      )}

      {/* ========================================================================= */}
      {/* WIDGET / RESUMO MENSAL DE AUDITORIA DE SEGURANÇA (EXCLUSIVO ADMIN)        */}
      {/* ========================================================================= */}
      {isAdmin && <WidgetAuditoriaSeguranca isAdmin={isAdmin} />}

      {/* ========================================================================= */}
      {/* DESTAQUE VISUAL: PLANOS DE AÇÃO BSC VENCIDOS / A VENCER (PLANEJAMENTO)   */}
      {/* ========================================================================= */}
      {temAcessoPlanejamento &&
        estatisticasPlanosBscDashboard &&
        estatisticasPlanosBscDashboard.vencidos.length > 0 && (
          <div className="bg-gradient-to-r from-red-600 via-rose-700 to-red-800 text-white rounded-2xl p-4 sm:p-5 shadow-md border border-red-500/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-pulse-subtle">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-white/20 border border-white/30 text-white flex items-center justify-center shrink-0 shadow-inner">
                <Flame className="w-6 h-6 text-red-100" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-base sm:text-lg tracking-tight">
                    {estatisticasPlanosBscDashboard.vencidos.length === 1
                      ? '1 Plano de Ação Estratégico com Prazo Vencido'
                      : `${estatisticasPlanosBscDashboard.vencidos.length} Planos de Ação Estratégicos com Prazo Vencido`}
                  </span>
                  <Badge className="bg-red-950/80 text-red-200 border-red-400/40 text-[10px] font-bold uppercase tracking-wider">
                    Balanced Scorecard
                  </Badge>
                  {estatisticasPlanosBscDashboard.vencendo7Dias.length > 0 && (
                    <Badge className="bg-amber-400 text-slate-950 font-bold text-[10px]">
                      +{estatisticasPlanosBscDashboard.vencendo7Dias.length} vencendo em 7 dias
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-red-100/90 mt-1 max-w-2xl leading-relaxed">
                  Existem iniciativas vinculadas a metas corporativas da{' '}
                  <strong>{selectedEmpresa?.nome || 'empresa ativa'}</strong> que ultrapassaram a
                  data limite acordada. Acesse o painel do BSC para atualizar o status, redistribuir
                  responsáveis ou repactuar prazos.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
              <Button
                onClick={() => navigate('/planejamento/bsc?aba=planos_acao')}
                className="bg-white hover:bg-red-50 text-red-700 font-bold text-xs h-9 px-4 rounded-xl shadow-sm gap-2 w-full md:w-auto"
              >
                <ListTodo className="w-4 h-4 text-red-600" />
                <span>Ver Planos de Ação no BSC</span>
                <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
              </Button>
            </div>
          </div>
        )}

      {/* Banner Destaque: Agente de Diagnóstico IA */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#132E54] to-blue-900 rounded-2xl p-4 sm:p-5 text-white shadow-md border border-blue-800/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-blue-600/30 border border-blue-400/30 text-blue-300 flex items-center justify-center shrink-0 shadow-inner">
            <Bot className="w-6 h-6 text-blue-200" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-base sm:text-lg tracking-tight">
                Diagnóstico & Estratégia de Resultados com IA
              </span>
              <span className="text-[10px] uppercase font-bold bg-blue-400/20 text-blue-200 border border-blue-400/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-blue-300" />
                Skip Cloud Native Agent
              </span>
            </div>
            <p className="text-xs text-blue-200/80 mt-0.5 max-w-2xl leading-relaxed">
              Consulte nosso Agente de IA para uma análise holística do Balanço, DRE, Modelo
              Fleuriet, Termômetro de Kanitz e saiba exatamente qual é o melhor plano para alavancar
              os resultados da sua empresa.
            </p>
          </div>
        </div>
        <Button
          onClick={() => navigate('/agente-ia')}
          className="bg-blue-500 hover:bg-blue-600 text-white font-semibold text-xs h-9 px-4 rounded-xl gap-2 shadow-sm shrink-0 w-full md:w-auto"
        >
          <Bot className="w-4 h-4" />
          <span>Falar com o Agente de IA</span>
        </Button>
      </div>

      {/* Modal Gerenciar Metas */}
      <ModalGerenciarMetas
        open={modalMetasOpen}
        onOpenChange={setModalMetasOpen}
        empresas={empresas}
        centros={centros}
        metas={metas}
        selectedEmpresaId={selectedEmpresaId}
        selectedAno={selectedAno}
        onMetaChanged={loadData}
      />

      {/* Modal Relatório Consolidado A4 do Grupo em PDF */}
      <ModalRelatorioConsolidadoGrupoA4
        open={modalRelatorioGrupoOpen}
        onOpenChange={setModalRelatorioGrupoOpen}
        grupo={grupoAtivo}
        empresas={empresas}
        selectedAnoInicial={selectedAno}
        minhaEmpresa={minhaEmpresa}
        logoUrl={logoUrl}
      />

      {/* Seletor de empresa (filtra KPIs, gráficos e últimos balanços) */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 shadow-2xs">
        <Label htmlFor="seletor-empresa-dashboard" className="text-xs font-semibold text-slate-700">
          Empresa
        </Label>
        <Select value={valorSeletorEmpresa} onValueChange={handleSelecionarEmpresaDashboard}>
          <SelectTrigger
            id="seletor-empresa-dashboard"
            className="w-full sm:w-96 h-9 text-xs bg-white"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas" className="text-xs">
              {isGrupoAtivo ? 'Todas as empresas do grupo' : 'Todas as empresas'}
            </SelectItem>
            {empresasSeletor.map((e) => (
              <SelectItem key={e.id} value={e.id} className="text-xs">
                {e.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Banner Empresa / Grupo Selecionado */}
      {selectedEmpresa && (
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isGrupoAtivo
                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                  : 'bg-blue-50 text-blue-700'
              }`}
            >
              {isGrupoAtivo ? <Network className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[#0B1F3A]">{selectedEmpresa.nome}</h2>
                {isGrupoAtivo ? (
                  <Badge className="text-[11px] font-bold bg-indigo-50 text-indigo-700 border-indigo-200">
                    Grupo Consolidado ({grupoAtivo?.empresas?.length || 0} emp.)
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="text-[11px] font-semibold bg-blue-50 text-blue-700 border-blue-200"
                  >
                    {selectedEmpresa.segmento}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[#5B6B7F]">
                {isGrupoAtivo
                  ? `Visão Econômica Consolidada · Exercício de Referência: `
                  : `CNPJ: ${formatCnpj(selectedEmpresa.cnpj)} · Exercício de Referência: `}
                <span className="font-semibold text-slate-700">{selectedAno}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            {isGrupoAtivo && grupoAtivo && (
              <Button
                size="sm"
                onClick={() => setModalRelatorioGrupoOpen(true)}
                className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold gap-1.5 shadow-xs h-8"
              >
                <Printer className="w-3.5 h-3.5" />
                Relatório Consolidado (PDF)
              </Button>
            )}

            <Button
              asChild
              size="sm"
              className="text-xs bg-[#0B1F3A] hover:bg-[#142850] text-white font-semibold h-8 shadow-xs gap-1.5"
            >
              <Link to="/analise-economica-financeira">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                Análise Econômica e Financeira
              </Link>
            </Button>

            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-blue-200 hover:bg-blue-50 text-blue-700 font-medium h-8"
            >
              <Link to="/indicadores/apresentacao">
                <Presentation className="w-3.5 h-3.5" />
                Apresentação
              </Link>
            </Button>

            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-blue-200 hover:bg-blue-50 text-blue-700 font-medium h-8"
            >
              <Link to={`/empresas/${selectedEmpresa.id}`}>
                Ver Análise Completa <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CARD DE COMPOSIÇÃO DO GRUPO (APENAS QUANDO UM GRUPO ESTÁ SELECIONADO) */}
      {/* ========================================================================= */}
      {isGrupoAtivo && composicaoGrupo && (
        <Card className="bg-gradient-to-br from-white via-indigo-50/20 to-slate-50 border-indigo-200 shadow-xs overflow-hidden">
          <CardHeader className="p-4 pb-3 border-b border-indigo-100 bg-indigo-50/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-600 text-white shadow-xs">
                  <Network className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-bold text-indigo-950">
                      Composição do Grupo Econômico
                    </CardTitle>
                    <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-[10px] font-bold">
                      {composicaoGrupo.qtdEmpresas}{' '}
                      {composicaoGrupo.qtdEmpresas === 1 ? 'empresa membro' : 'empresas membros'}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-slate-600 mt-0.5">
                    Visão de concentração patrimonial e contribuição de faturamento de cada empresa
                    no exercício de {selectedAno}
                  </CardDescription>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setModalRelatorioGrupoOpen(true)}
                  className="h-8 text-xs font-semibold text-indigo-700 hover:text-indigo-800 bg-white hover:bg-indigo-50 border-indigo-200 gap-1.5 shadow-2xs"
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Relatório Consolidado (PDF)</span>
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs font-semibold text-slate-600 hover:text-indigo-700"
                >
                  <Link to="/cadastro/grupos-empresariais">Gerenciar Grupos</Link>
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4 pt-4 space-y-4">
            {/* Linha de Destaques: Maior Ativo e Maior Receita */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Maior Contribuição em Ativo */}
              <div className="p-3 bg-white rounded-xl border border-indigo-100/90 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-500" />
                    Maior Participação em Ativo Total
                  </span>
                  {composicaoGrupo.maiorContribuinteAtivo && (
                    <Badge className="bg-blue-50 text-blue-700 border-blue-200 font-bold text-xs">
                      {formatPercent(composicaoGrupo.maiorContribuinteAtivo.pctAtivo, 1)} do grupo
                    </Badge>
                  )}
                </div>

                {composicaoGrupo.maiorContribuinteAtivo ? (
                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-indigo-600" />
                        {composicaoGrupo.maiorContribuinteAtivo.empresa.nome}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        CNPJ: {formatCnpj(composicaoGrupo.maiorContribuinteAtivo.empresa.cnpj)} ·{' '}
                        {composicaoGrupo.maiorContribuinteAtivo.empresa.segmento}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-black text-indigo-950 font-mono block">
                        {formatBrlMil(composicaoGrupo.maiorContribuinteAtivo.ativoTotal)}
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        Ativo sob gestão
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">Sem dados de balanço para o ano.</p>
                )}
              </div>

              {/* Maior Contribuição em Receita */}
              <div className="p-3 bg-white rounded-xl border border-indigo-100/90 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-emerald-500" />
                    Maior Participação em Receita
                  </span>
                  {composicaoGrupo.maiorContribuinteReceita && (
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 font-bold text-xs">
                      {formatPercent(composicaoGrupo.maiorContribuinteReceita.pctReceita, 1)} do
                      faturamento
                    </Badge>
                  )}
                </div>

                {composicaoGrupo.maiorContribuinteReceita ? (
                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-emerald-600" />
                        {composicaoGrupo.maiorContribuinteReceita.empresa.nome}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        CNPJ: {formatCnpj(composicaoGrupo.maiorContribuinteReceita.empresa.cnpj)} ·{' '}
                        {composicaoGrupo.maiorContribuinteReceita.empresa.segmento}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-black text-emerald-900 font-mono block">
                        {formatBrlMil(composicaoGrupo.maiorContribuinteReceita.receitaLiquida)}
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        Receita Líquida
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">Sem dados de DRE para o ano.</p>
                )}
              </div>
            </div>

            {/* Mini Lista / Barras de Contribuição de cada Empresa */}
            <div className="space-y-2 pt-1 border-t border-indigo-100/60">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Distribuição de Ativo e Receita por Empresa Membro
              </span>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {composicaoGrupo.itens.map((it) => (
                  <div
                    key={it.empresa.id}
                    className="p-2.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs space-y-2 hover:border-indigo-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h5 className="text-xs font-bold text-[#0B1F3A] truncate">
                          {it.empresa.nome}
                        </h5>
                        <span className="text-[10px] text-slate-500">
                          {it.empresa.segmento || 'Geral'}
                        </span>
                      </div>
                      <Badge variant="outline" className="text-[10px] text-slate-600 shrink-0">
                        {formatPercent(it.pctAtivo, 0)} Ativo
                      </Badge>
                    </div>

                    {/* Barra de Ativo */}
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-500">Ativo:</span>
                        <span className="font-mono font-bold text-indigo-900">
                          {formatBrlMil(it.ativoTotal)} ({formatPercent(it.pctAtivo, 1)})
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.max(0, it.pctAtivo))}%` }}
                        />
                      </div>
                    </div>

                    {/* Barra de Receita */}
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-500">Receita:</span>
                        <span className="font-mono font-bold text-emerald-800">
                          {formatBrlMil(it.receitaLiquida)} ({formatPercent(it.pctReceita, 1)})
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, Math.max(0, it.pctReceita))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Grid de KPIs - 2 colunas mobile, 6 colunas desktop com densidade calibrada */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {/* Ativo Total */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Ativo Total
            </span>
            <div className="p-1 bg-blue-50 text-blue-600 rounded-md">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-extrabold text-[#0B1F3A] tracking-tight">
            <AnimatedCounter value={calcB.ativoTotal} formatter={(v) => formatBrlMil(v)} />
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Recursos sob gestão</p>
        </Card>

        {/* Passivo Total */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Passivo Total
            </span>
            <div className="p-1 bg-amber-50 text-amber-600 rounded-md">
              <Scale className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-extrabold text-[#0B1F3A] tracking-tight">
            <AnimatedCounter value={calcB.passivoTotal} formatter={(v) => formatBrlMil(v)} />
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Capital terceiros</p>
        </Card>

        {/* Patrimônio Líquido */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Patrimônio Líq.
            </span>
            <div className="p-1 bg-emerald-50 text-emerald-600 rounded-md">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1 text-lg sm:text-xl font-extrabold text-[#0B1F3A] tracking-tight">
            <AnimatedCounter value={calcB.patrimonioLiquido} formatter={(v) => formatBrlMil(v)} />
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Capital próprio</p>
        </Card>

        {/* Liquidez Corrente */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Liquidez Corr.
            </span>
            <span
              className={`text-[9.5px] font-bold px-1 py-0.2 rounded ${
                (calcInd.liquidezCorrente || 0) >= 1.0
                  ? 'bg-emerald-50 text-emerald-700'
                  : (calcInd.liquidezCorrente || 0) >= 0.8
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-red-50 text-red-700'
              }`}
            >
              AC / PC
            </span>
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-extrabold tracking-tight ${
              calcInd.liquidezCorrente === null
                ? 'text-slate-400'
                : calcInd.liquidezCorrente >= 1.0
                  ? 'text-emerald-600'
                  : calcInd.liquidezCorrente >= 0.8
                    ? 'text-amber-500'
                    : 'text-red-600'
            }`}
          >
            {calcInd.liquidezCorrente !== null ? (
              <AnimatedCounter
                value={calcInd.liquidezCorrente}
                formatter={(v) => formatNumber(v, 2)}
              />
            ) : (
              '—'
            )}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {calcInd.liquidezCorrente === null
              ? 'Sem dados'
              : calcInd.liquidezCorrente >= 1.0
                ? 'Adequada (≥1,0)'
                : calcInd.liquidezCorrente >= 0.8
                  ? 'Atenção moderada'
                  : 'Insuficiência (<0,8)'}
          </p>
        </Card>

        {/* ROE */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              ROE (Retorno PL)
            </span>
            <span className="text-[9.5px] font-bold text-slate-500">LL / PL</span>
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-extrabold tracking-tight ${
              calcInd.roe === null
                ? 'text-slate-400'
                : calcInd.roe >= 0
                  ? 'text-emerald-600'
                  : 'text-red-600'
            }`}
          >
            {calcInd.roe !== null ? (
              <AnimatedCounter value={calcInd.roe} formatter={(v) => formatPercent(v)} />
            ) : (
              '—'
            )}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Rentabilidade do capital</p>
        </Card>

        {/* Margem Líquida */}
        <Card className="p-3 bg-white border-slate-200/90 shadow-2xs hover:border-slate-300 hover:shadow-xs transition-all duration-150">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Margem Líquida
            </span>
            <span className="text-[9.5px] font-bold text-slate-500">LL / Rec</span>
          </div>
          <div
            className={`mt-1 text-lg sm:text-xl font-extrabold tracking-tight ${
              calcInd.margemLiquida === null
                ? 'text-slate-400'
                : calcInd.margemLiquida >= 0
                  ? 'text-emerald-600'
                  : 'text-red-600'
            }`}
          >
            {calcInd.margemLiquida !== null ? (
              <AnimatedCounter value={calcInd.margemLiquida} formatter={(v) => formatPercent(v)} />
            ) : (
              '—'
            )}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Eficiência operacional</p>
        </Card>
      </div>

      {/* ========================================================================= */}
      {/* SEÇÃO 1: ALERTAS INTELIGENTES (CONTRATOS A VENCER E METAS EM RISCO) */}
      {/* ========================================================================= */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            Alertas Inteligentes
            {todosAlertasInteligentes.length > 0 && (
              <Badge
                className={`text-[10px] font-semibold ${
                  todosAlertasInteligentes.some((a) => a.severidade === 'red')
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                {todosAlertasInteligentes.length} alerta(s) ativo(s)
              </Badge>
            )}
          </h2>

          {todosAlertasInteligentes.length > 4 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMostrarTodosAlertas((prev) => !prev)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 h-7 px-2"
            >
              {mostrarTodosAlertas
                ? 'Mostrar menos'
                : `Ver todos (${todosAlertasInteligentes.length})`}
            </Button>
          )}
        </div>

        {todosAlertasInteligentes.length === 0 ? (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-3 shadow-2xs">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-emerald-900">
                Tudo em dia com metas e contratos ✓
              </p>
              <p className="text-[11px] text-emerald-700">
                Nenhuma meta com risco de não atingimento e nenhum contrato próximo do vencimento
                nos próximos 30 dias.
              </p>
            </div>
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              alertasVisiveis.length === 1
                ? 'grid-cols-1'
                : alertasVisiveis.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : alertasVisiveis.length === 3
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {alertasVisiveis.map((alerta) => {
              const isRed = alerta.severidade === 'red'
              const isContrato = alerta.tipoAlerta === 'contrato'
              const isMesAberto = alerta.tipoAlerta === 'mes_aberto'

              const cardBg = isRed
                ? 'bg-red-50/80 border-red-300 hover:bg-red-100/70'
                : 'bg-amber-50/80 border-amber-300 hover:bg-amber-100/70'
              const iconBoxBg = isRed ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
              const titleColor = isRed ? 'text-red-950' : 'text-amber-950'
              const descColor = isRed ? 'text-red-800' : 'text-amber-800'

              if (alerta.id.startsWith('bsc-')) {
                const isVencido = alerta.id.startsWith('bsc-vencido-')
                return (
                  <div
                    key={alerta.id}
                    className={`text-left p-3.5 rounded-xl border shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2.5 ${cardBg}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${iconBoxBg}`}
                      >
                        <Flame className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <Badge
                            className={`text-[9px] font-bold px-1.5 py-0 ${
                              isVencido
                                ? 'bg-red-200/80 text-red-950 border-red-300'
                                : 'bg-amber-200/80 text-amber-950 border-amber-300'
                            }`}
                          >
                            {isVencido ? 'Plano BSC Vencido' : 'Plano BSC a Vencer (7d)'}
                          </Badge>
                        </div>
                        <p className={`text-xs font-bold leading-snug line-clamp-2 ${titleColor}`}>
                          {alerta.titulo}
                        </p>
                        <p className={`text-[11px] mt-1 line-clamp-2 ${descColor}`}>
                          {alerta.descricao}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[10px] font-semibold">
                      <span
                        className={
                          isVencido ? 'text-red-700 font-bold' : 'text-amber-800 font-bold'
                        }
                      >
                        {isVencido ? 'Prazo Expirado' : 'Ação Necessária'}
                      </span>
                      <Button
                        asChild
                        size="sm"
                        className={`h-7 text-xs font-bold px-2.5 shadow-xs gap-1 ${
                          isVencido
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                        }`}
                      >
                        <Link to="/planejamento/bsc?aba=planos_acao">
                          <ListTodo className="w-3.5 h-3.5" />
                          Planos de Ação <ArrowRight className="w-3 h-3 ml-0.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                )
              }

              if (alerta.id.startsWith('proativo-')) {
                return (
                  <div
                    key={alerta.id}
                    className={`text-left p-3.5 rounded-xl border shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2.5 ${cardBg}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${iconBoxBg}`}
                      >
                        <Bot className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <Badge
                            className={`text-[9px] font-bold px-1.5 py-0 ${
                              isRed
                                ? 'bg-red-200/60 text-red-900 border-red-300'
                                : 'bg-amber-200/60 text-amber-900 border-amber-300'
                            }`}
                          >
                            Indicador Crítico (IA)
                          </Badge>
                        </div>
                        <p className={`text-xs font-bold leading-snug line-clamp-2 ${titleColor}`}>
                          {alerta.titulo}
                        </p>
                        <p className={`text-[11px] mt-1 line-clamp-2 ${descColor}`}>
                          {alerta.descricao}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[10px] font-semibold">
                      <span className="text-slate-600 font-bold">Exercício {selectedAno}</span>
                      <Button
                        asChild
                        size="sm"
                        className="h-7 text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold px-2.5 shadow-xs gap-1"
                      >
                        <Link to="/agente-ia">
                          <Bot className="w-3.5 h-3.5" />
                          Diagnóstico IA <ArrowRight className="w-3 h-3 ml-0.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                )
              }

              if (isMesAberto) {
                return (
                  <div
                    key={alerta.id}
                    className={`text-left p-3.5 rounded-xl border shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2.5 ${cardBg}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${iconBoxBg}`}
                      >
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <Badge className="text-[9px] bg-amber-200/60 text-amber-900 border-amber-300 font-bold px-1.5 py-0">
                            Competência em Aberto
                          </Badge>
                        </div>
                        <p className={`text-xs font-bold leading-snug line-clamp-2 ${titleColor}`}>
                          {alerta.titulo}
                        </p>
                        <p className={`text-[11px] mt-1 line-clamp-2 ${descColor}`}>
                          {alerta.descricao}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[10px] font-semibold">
                      <span className="text-amber-800 font-bold">
                        Exercício {alerta.anoAbertoNum || selectedAno}
                      </span>
                      <Button
                        asChild
                        size="sm"
                        className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 shadow-xs"
                      >
                        <Link
                          to={`/empresas/${alerta.empresaId || selectedEmpresaId}?aba=comparativo-mensal`}
                        >
                          Comparativo Mensal <ArrowRight className="w-3 h-3 ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                )
              }

              if (isContrato) {
                return (
                  <div
                    key={alerta.id}
                    className={`text-left p-3.5 rounded-xl border shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2.5 ${cardBg}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${iconBoxBg}`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <Badge className="text-[9px] bg-amber-200/60 text-amber-900 border-amber-300 font-bold px-1.5 py-0">
                            Contrato a Vencer
                          </Badge>
                        </div>
                        <p className={`text-xs font-bold leading-snug line-clamp-2 ${titleColor}`}>
                          {alerta.titulo}
                        </p>
                        <p className={`text-[11px] mt-1 line-clamp-2 ${descColor}`}>
                          {alerta.descricao}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-black/5 text-[10px] font-semibold">
                      <span className="text-amber-800 font-bold">
                        {alerta.diasRestantes === 0
                          ? 'Vence hoje'
                          : `${alerta.diasRestantes}d restantes`}
                      </span>
                      <Button
                        asChild
                        size="sm"
                        className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 shadow-xs"
                      >
                        <Link to="/contratos">
                          Renovar <ArrowRight className="w-3 h-3 ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                )
              }

              return (
                <button
                  key={alerta.id}
                  type="button"
                  onClick={scrollToMetas}
                  className={`text-left p-3.5 rounded-xl border shadow-2xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-2 ${cardBg}`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${iconBoxBg}`}
                    >
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <Badge
                          className={`text-[9px] font-bold px-1.5 py-0 ${
                            isRed
                              ? 'bg-red-200/60 text-red-900 border-red-300'
                              : 'bg-amber-200/60 text-amber-900 border-amber-300'
                          }`}
                        >
                          Meta em Risco
                        </Badge>
                      </div>
                      <p className={`text-xs font-bold leading-snug line-clamp-2 ${titleColor}`}>
                        {alerta.titulo}
                      </p>
                      <p className={`text-[11px] mt-1 line-clamp-2 ${descColor}`}>
                        {alerta.descricao}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-black/5 text-[10px] font-semibold text-slate-600">
                    <span className="flex items-center gap-1 text-blue-700">
                      Ver meta na seção abaixo <ArrowRight className="w-3 h-3" />
                    </span>
                    <span className={isRed ? 'text-red-700 font-bold' : 'text-amber-700 font-bold'}>
                      {isRed
                        ? '0% Realizado'
                        : `${(alerta.atingimentoPct ?? 0).toFixed(0)}% Atingido`}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* BLOCO BALANCED SCORECARD — EVOLUÇÃO DO SCORE BSC (ADMIN E EMPRESA)       */}
      {/* ========================================================================= */}
      {temAcessoPlanejamento && dadosEvolucaoBsc && (
        <div id="secao-score-bsc-dashboard" className="scroll-mt-6">
          <GraficoEvolucaoScoreBsc
            dadosEvolucao={dadosEvolucaoBsc}
            empresaNome={
              isGrupoAtivo
                ? `${grupoAtivo?.nome || 'Grupo Empresarial'} (Consolidado)`
                : selectedEmpresa?.nome || 'Empresa Ativa'
            }
            isGrupo={isGrupoAtivo}
            ano={selectedAno}
            loading={loadingData}
          />
        </div>
      )}

      {/* ========================================================================= */}
      {/* SEÇÃO METAS DE LANÇAMENTOS (ABAIXO DOS KPIS E ALERTAS, ANTES DOS GRÁFICOS) */}
      {/* ========================================================================= */}
      <Card id="secao-metas-dashboard" className="bg-white border-slate-200 shadow-2xs scroll-mt-6">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <Target className="w-4 h-4 text-blue-600" />
              Metas de Lançamentos (Mensais, Trimestrais e Anuais)
              {cardsMetasCalculados.length > 0 && (
                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-semibold">
                  {cardsMetasCalculados.length} ativa(s)
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Acompanhamento de metas mensais, trimestrais e anuais com evolução diária (sparkline)
              e projeção automática
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportarResumoMetasCsv}
              className="text-xs border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5 font-medium"
              title="Exportar resumo de metas em arquivo CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Exportar CSV
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setModalMetasOpen(true)}
              className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold self-start sm:self-auto gap-1.5 shrink-0 shadow-xs"
            >
              <Target className="w-3.5 h-3.5" />
              Gerenciar Metas
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {cardsMetasCalculados.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                <Target className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-slate-700">Nenhuma meta ativa cadastrada</p>
              <p className="text-[11px] text-slate-500 mt-0.5 max-w-sm mb-3">
                Cadastre metas mensais ou trimestrais de receitas ou despesas para acompanhar o
                progresso, atingimento e projeção em tempo real.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => setModalMetasOpen(true)}
                variant="outline"
                className="text-xs border-blue-200 text-blue-700 hover:bg-blue-50 font-semibold"
              >
                Definir Nova Meta
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {cardsMetasCalculados.map((m) => {
                const corBadge =
                  m.statusCor === 'green'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : m.statusCor === 'amber'
                      ? 'bg-amber-50 text-amber-700 border-amber-300'
                      : 'bg-red-50 text-red-700 border-red-300'

                const corProgresso =
                  m.statusCor === 'green'
                    ? 'bg-emerald-500'
                    : m.statusCor === 'amber'
                      ? 'bg-amber-500'
                      : 'bg-red-500'

                const borderCard =
                  m.statusCor === 'green'
                    ? 'border-emerald-200 hover:border-emerald-300'
                    : m.statusCor === 'amber'
                      ? 'border-amber-200 hover:border-amber-300'
                      : 'border-red-200 hover:border-red-300'

                const lineColor =
                  m.statusCor === 'green'
                    ? '#10B981'
                    : m.statusCor === 'amber'
                      ? '#F59E0B'
                      : '#EF4444'

                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl bg-white border ${borderCard} shadow-2xs hover:shadow-md transition-all flex flex-col justify-between`}
                  >
                    <div>
                      {/* Topo do Card da Meta */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className="text-xs font-bold text-[#0B1F3A] truncate"
                            title={
                              m.centroNome
                                ? `Meta de ${m.tipo} · ${m.centroNome} (${m.empresaNome})`
                                : `Meta de ${m.tipo} (${m.empresaNome})`
                            }
                          >
                            Meta de {m.tipo}
                            {m.centroNome && (
                              <span className="font-semibold text-blue-700 ml-1">
                                · {m.centroNome}
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500 font-medium flex items-center gap-1.5 flex-wrap">
                            <span>{m.empresaNome}</span>
                            <span>·</span>
                            <span className="font-semibold text-slate-700">{m.periodoLabel}</span>
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Badge
                            variant="secondary"
                            className={`text-[9px] font-semibold px-1.5 py-0 ${
                              m.isTrimestral
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : m.isAnual
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {m.isTrimestral ? 'Trimestral' : m.isAnual ? 'Anual' : 'Mensal'}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[9px] font-bold px-1.5 py-0 ${
                              m.tipo === 'Receita'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {m.tipo}
                          </Badge>
                        </div>
                      </div>

                      {/* Valores: Meta vs Realizado */}
                      <div className="mt-3 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">
                            {m.isTrimestral
                              ? 'Meta Trimestral:'
                              : m.isAnual
                                ? 'Meta Anual:'
                                : 'Meta Estipulada:'}
                          </span>
                          <span className="font-bold text-slate-700">{formatBrlMil(m.valor)}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">
                            {m.isTrimestral || m.isAnual ? 'Realizado Acumulado:' : 'Realizado:'}
                          </span>
                          <span className="font-extrabold text-[#0B1F3A]">
                            {formatBrlMil(m.realizado)}
                          </span>
                        </div>
                        {/* Projeção (para trimestrais e anuais) */}
                        {(m.isTrimestral || m.isAnual) && (
                          <div className="pt-1.5 mt-1 border-t border-dashed border-slate-100 flex items-center justify-between text-xs">
                            <span className="text-slate-500 flex items-center gap-1">
                              <TrendingUp
                                className={`w-3 h-3 ${m.isAnual ? 'text-emerald-600' : 'text-purple-600'}`}
                              />
                              {m.isAnual ? 'Projeção Anual:' : 'Projeção Trimestre:'}
                            </span>
                            <span
                              className={`font-bold ${m.isAnual ? 'text-emerald-900' : 'text-purple-900'}`}
                            >
                              {formatBrlMil(m.projecaoValor ?? 0)} (
                              {formatPercent(m.projecaoPct ?? 0, 0)})
                            </span>
                          </div>
                        )}{' '}
                      </div>

                      {/* Barra de Progresso Visual */}
                      <div className="mt-2.5">
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${corProgresso}`}
                            style={{ width: `${Math.min(m.atingimentoPct, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Mini Gráfico de Linha (Sparkline) para metas do mês corrente */}
                      {m.isMesCorrente && m.sparklineData && m.sparklineData.length > 0 ? (
                        <div className="mt-2.5 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium mb-1">
                            <span>Evolução diária (Dia 1 ao {m.sparklineData.length})</span>
                            <span className="text-slate-600 font-semibold">
                              {m.sparklineData[m.sparklineData.length - 1]?.pctAcumulado}%
                            </span>
                          </div>
                          <div className="h-[60px] w-full">
                            <ResponsiveContainer width="100%" height={60}>
                              <LineChart
                                data={m.sparklineData}
                                margin={{ top: 4, right: 4, left: 4, bottom: 4 }}
                              >
                                <RechartsTooltip
                                  content={({ active, payload }) => {
                                    if (active && payload && payload.length) {
                                      const d = payload[0].payload
                                      return (
                                        <div className="bg-[#0B1F3A] text-white text-[11px] rounded-md px-2 py-1 shadow-md">
                                          <p className="font-semibold">Dia {d.dia}</p>
                                          <p className="text-emerald-300">
                                            {formatBrlMil(d.valorAcumulado)} ({d.pctAcumulado}%)
                                          </p>
                                        </div>
                                      )
                                    }
                                    return null
                                  }}
                                />
                                <Line
                                  type="monotone"
                                  dataKey="pctAcumulado"
                                  stroke={lineColor}
                                  strokeWidth={2}
                                  dot={false}
                                  isAnimationActive={true}
                                />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      ) : !m.isTrimestral ? (
                        <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400 text-center">
                          Meta de {m.mesNome}/{m.ano}
                        </div>
                      ) : null}
                    </div>

                    {/* Rodapé: % de Atingimento e Badge */}
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-500">Atingimento:</span>
                      <Badge className={`text-[11px] font-bold border px-2 py-0.5 ${corBadge}`}>
                        {formatPercent(m.atingimentoPct, 1)}
                      </Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Gráficos de Composição e Evolução */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Composição do Ativo (Donut) */}
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center justify-between">
              <span className="flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-blue-600" />
                Composição do Ativo
              </span>
              <span className="text-xs font-normal text-slate-500">
                Total: {formatBrlMil(calcB.ativoTotal)}
              </span>
            </CardTitle>
            <CardDescription className="text-xs">
              Divisão entre Ativo Circulante (curto prazo) e Não Circulante (longo
              prazo/imobilizado)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {dataComposicaoAtivo.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dataComposicaoAtivo}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {dataComposicaoAtivo.map((entry, index) => (
                        <Cell key={`cell-a-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(val: any) => [formatBrlMil(Number(val)), 'Valor']}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      formatter={(val, entry: any) => {
                        const total = calcB.ativoTotal || 1
                        const pct = ((entry.payload.value / total) * 100).toFixed(1)
                        return (
                          <span className="text-xs font-medium text-slate-700">
                            {val}: {formatBrlMil(entry.payload.value)} ({pct}%)
                          </span>
                        )
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                Sem dados de balanço para {selectedAno}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Composição Passivo + PL (Donut) */}
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center justify-between">
              <span className="flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-blue-600" />
                Estrutura de Capital (Passivo + PL)
              </span>
              <span className="text-xs font-normal text-slate-500">
                Total: {formatBrlMil(calcB.passivoTotal + calcB.patrimonioLiquido)}
              </span>
            </CardTitle>
            <CardDescription className="text-xs">
              Origem dos recursos: Terceiros (Circulante/Não Circulante) vs Próprios (PL)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {dataComposicaoPassivoPL.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dataComposicaoPassivoPL}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {dataComposicaoPassivoPL.map((entry, index) => (
                        <Cell key={`cell-p-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(val: any) => [formatBrlMil(Number(val)), 'Valor']}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      formatter={(val, entry: any) => {
                        const total = calcB.passivoTotal + calcB.patrimonioLiquido || 1
                        const pct = ((entry.payload.value / total) * 100).toFixed(1)
                        return (
                          <span className="text-xs font-medium text-slate-700">
                            {val}: {formatBrlMil(entry.payload.value)} ({pct}%)
                          </span>
                        )
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                Sem dados de balanço para {selectedAno}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Evolução Histórica do Patrimônio Líquido e Ativo */}
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Evolução Patrimonial (Ativo e PL)
            </CardTitle>
            <CardDescription className="text-xs">
              Crescimento do Ativo Total e Patrimônio Líquido ao longo dos exercícios
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {dataEvolucaoPL.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={dataEvolucaoPL}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="colorAtivo" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="colorPL" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="ano" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                    />
                    <RechartsTooltip formatter={(val: any) => [formatBrlMil(Number(val)), '']} />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="ativo"
                      name="Ativo Total"
                      stroke="#2563EB"
                      fillOpacity={1}
                      fill="url(#colorAtivo)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="pl"
                      name="Patrimônio Líquido"
                      stroke="#10B981"
                      fillOpacity={1}
                      fill="url(#colorPL)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                Sem histórico de balanços
              </div>
            )}
          </CardContent>
        </Card>

        {/* Receita Líquida vs Lucro Líquido (Histórico) */}
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              Receita Líquida vs Lucro Líquido
            </CardTitle>
            <CardDescription className="text-xs">
              Comparação anual do faturamento com o resultado final da operação (DRE)
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {dataEvolucaoReceitaLucro.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dataEvolucaoReceitaLucro}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                    <XAxis dataKey="ano" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                    />
                    <RechartsTooltip formatter={(val: any) => [formatBrlMil(Number(val)), '']} />
                    <Legend />
                    <Bar
                      dataKey="receitaLiquida"
                      name="Receita Líquida"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="lucroLiquido"
                      name="Lucro Líquido"
                      fill="#10B981"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                Sem histórico de DRE
              </div>
            )}
          </CardContent>
        </Card>

        {/* Distribuição de Gastos por Tipo de Despesa (Donut) */}
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center justify-between">
              <span className="flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-blue-600" />
                Gastos por Tipo de Despesa
              </span>
              <span className="text-xs font-normal text-slate-500">
                Total: {formatBrlMil(dataGastosPorTipo.total)}
              </span>
            </CardTitle>
            <CardDescription className="text-xs">
              Distribuição dos lançamentos de centros de custo agrupados por tipo de despesa.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            {dataGastosPorTipo.data.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dataGastosPorTipo.data}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={90}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {dataGastosPorTipo.data.map((entry, index) => (
                        <Cell key={`cell-g-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(val: any) => [formatBrlMil(Number(val)), 'Valor']}
                    />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      formatter={(val, entry: any) => {
                        const total = dataGastosPorTipo.total || 1
                        const pct = ((entry.payload.value / total) * 100).toFixed(1)
                        return (
                          <span className="text-xs font-medium text-slate-700">
                            {val}: {formatBrlMil(entry.payload.value)} ({pct}%)
                          </span>
                        )
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                Nenhum lançamento registrado
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ========================================================================= */}
      {/* SEÇÃO: PAINEL DE NOTAS FISCAIS EMITIDAS (NFSE)                           */}
      {/* ========================================================================= */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              Painel de Notas Fiscais (NFS-e)
              {selectedEmpresa && (
                <Badge
                  variant="outline"
                  className="ml-1 bg-blue-50 text-blue-700 border-blue-200 text-[11px] font-semibold"
                >
                  {selectedEmpresa.nome}
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Resumo de notas emitidas, faturamento tributável, impostos apurados, inadimplência de
              emissão e histórico recente
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-blue-200 hover:bg-blue-50 text-blue-700 font-medium gap-1 shrink-0"
            >
              <Link to="/notas-fiscais">
                Gerenciar NFS-e <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {/* 4 Cards de Resumo NFSe */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Total de Notas Emitidas */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Notas Emitidas
                </span>
                <div className="p-1.5 bg-blue-100 text-blue-700 rounded-lg">
                  <FileText className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 text-xl sm:text-2xl font-bold text-[#0B1F3A] tracking-tight">
                <AnimatedCounter
                  value={resumoNfseDashboard.totalNotasEmitidas}
                  formatter={(v) => `${v} notas`}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {resumoNfseDashboard.totalNotasCanceladas > 0
                  ? `${resumoNfseDashboard.totalNotasCanceladas} nota(s) cancelada(s)`
                  : 'Nenhuma nota cancelada'}
              </p>
            </div>

            {/* 2. Faturamento Total em Notas */}
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-emerald-50/70 to-teal-50/40 border border-emerald-200 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                  Faturamento NFS-e
                </span>
                <div className="p-1.5 bg-emerald-600 text-white rounded-lg shadow-2xs">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 text-xl sm:text-2xl font-black text-emerald-950 tracking-tight">
                <AnimatedCounter
                  value={resumoNfseDashboard.faturamentoTotalEmitido}
                  formatter={(v) => formatBrlMil(v)}
                />
              </div>
              <p className="text-[11px] text-emerald-700 mt-1">
                Líquido: {formatBrlMil(resumoNfseDashboard.valorLiquidoTotal)}
              </p>
            </div>

            {/* 3. Valor Total de Impostos */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Impostos Apurados
                </span>
                <div className="p-1.5 bg-amber-100 text-amber-700 rounded-lg">
                  <Percent className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 text-xl sm:text-2xl font-bold text-amber-700 tracking-tight">
                <AnimatedCounter
                  value={resumoNfseDashboard.totalImpostosEmitidos}
                  formatter={(v) => formatBrlMil(v)}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Alíquota efetiva:{' '}
                <span className="font-semibold text-slate-700">
                  {formatPercent(resumoNfseDashboard.aliquotaEfetivaMedia, 1)}
                </span>
              </p>
            </div>

            {/* 4. Inadimplência de Emissão */}
            <div
              className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                  ? 'bg-rose-50/70 border-rose-300'
                  : 'bg-emerald-50/50 border-emerald-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                      ? 'text-rose-800'
                      : 'text-emerald-800'
                  }`}
                >
                  Inadimplência de Emissão
                </span>
                <div
                  className={`p-1.5 rounded-lg ${
                    resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {resumoNfseDashboard.inadimplenciaEmissaoQtd > 0 ? (
                    <AlertCircle className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                </div>
              </div>
              <div
                className={`mt-2 text-xl sm:text-2xl font-bold tracking-tight ${
                  resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                    ? 'text-rose-700 font-black'
                    : 'text-emerald-700 font-bold'
                }`}
              >
                {resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                  ? formatBrlMil(resumoNfseDashboard.inadimplenciaEmissaoValor)
                  : 'Zero Pendências'}
              </div>
              <p
                className={`text-[11px] mt-1 ${
                  resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                    ? 'text-rose-700 font-medium'
                    : 'text-emerald-700'
                }`}
              >
                {resumoNfseDashboard.inadimplenciaEmissaoQtd > 0
                  ? `${resumoNfseDashboard.inadimplenciaEmissaoQtd} parcela(s) pendente(s) de NFS-e`
                  : 'Todos clientes com "Emitir NF" em dia'}
              </p>
            </div>
          </div>

          {/* Gráfico Mensal de Faturamento NFSe + Lista das Últimas Notas Emitidas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            {/* Gráfico de Faturamento Mensal (7 colunas) */}
            <div className="lg:col-span-7 space-y-2">
              <div className="flex items-center justify-between text-xs px-1">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                  Faturamento Mensal de Notas Fiscais (Últimos 6 Meses)
                </span>
                <span className="text-[11px] text-slate-400">Valores em Reais (R$)</span>
              </div>
              <div className="h-64 w-full bg-slate-50/50 rounded-xl p-3 border border-slate-100">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={resumoNfseDashboard.mesesGraficoNfse}
                    margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748B' }}
                      tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                    />
                    <RechartsTooltip
                      formatter={(val: any, name: any) => [formatBrlMil(Number(val)), name]}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                    <Bar
                      dataKey="faturamento"
                      name="Faturamento NFS-e"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="impostos"
                      name="Impostos Retidos/Devidos"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Lista das Últimas Notas Emitidas com Status (5 colunas) */}
            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center justify-between text-xs px-1">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  Últimas Notas Fiscais
                </span>
                <Link
                  to="/notas-fiscais"
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Ver todas ({resumoNfseDashboard.totalNotasCadastradas})
                </Link>
              </div>

              {resumoNfseDashboard.ultimasNotasEmitidas.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200 p-4">
                  <FileText className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-xs font-bold text-slate-700">Nenhuma nota fiscal emitida</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 max-w-xs mb-3">
                    Emita suas primeiras NFS-e a partir dos contratos e recebíveis financeiros.
                  </p>
                  <Button
                    asChild
                    size="sm"
                    className="h-7 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                  >
                    <Link to="/notas-fiscais">Ir para NFS-e</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {resumoNfseDashboard.ultimasNotasEmitidas.map((nota) => {
                    const isCancelada = nota.status === 'Cancelada'
                    const isDebito = nota.tipo_documento === 'Debito'
                    const isCredito = nota.tipo_documento === 'Credito'

                    return (
                      <div
                        key={nota.id}
                        className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 text-xs shadow-2xs ${
                          isCancelada
                            ? 'bg-red-50/40 border-red-200'
                            : isDebito
                              ? 'bg-amber-50/30 border-amber-200'
                              : isCredito
                                ? 'bg-purple-50/30 border-purple-200'
                                : 'bg-white border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-blue-700">
                              #{nota.numero}
                            </span>
                            {isDebito && (
                              <Badge className="text-[9px] bg-amber-100 text-amber-900 border-amber-300 font-bold px-1 py-0">
                                Débito
                              </Badge>
                            )}
                            {isCredito && (
                              <Badge className="text-[9px] bg-purple-100 text-purple-900 border-purple-300 font-bold px-1 py-0">
                                Crédito
                              </Badge>
                            )}
                            <Badge
                              className={`text-[9px] font-bold px-1.5 py-0 ${
                                isCancelada
                                  ? 'bg-red-100 text-red-800 border-red-300'
                                  : nota.status === 'Emitida'
                                    ? 'bg-blue-100 text-blue-800 border-blue-300'
                                    : nota.status === 'Enviada'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : 'bg-slate-100 text-slate-800 border-slate-300'
                              }`}
                            >
                              {nota.status}
                            </Badge>
                          </div>
                          <p
                            className="font-semibold text-slate-900 truncate mt-0.5 text-[11px]"
                            title={nota.tomador_razao_social || 'Cliente'}
                          >
                            {nota.tomador_razao_social || 'Cliente'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {nota.data_emissao ? nota.data_emissao.slice(0, 10) : '—'}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`font-mono font-bold text-xs block ${
                              isCancelada ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {formatBrlMil(nota.valor_liquido || nota.valor_servicos)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            ISS: {formatBrlMil(nota.valor_iss || 0)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Se houver parcelas com inadimplência de emissão, exibe detalhe de alerta */}
          {resumoNfseDashboard.parcelasSemNotaEmitida.length > 0 && (
            <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span className="text-xs font-bold text-rose-900">
                    Atenção Fiscal: Parcelas de clientes com emissão obrigatória pendentes de NFS-e
                  </span>
                </div>
                <Button
                  asChild
                  size="sm"
                  className="h-6 text-[11px] bg-rose-600 hover:bg-rose-700 text-white font-semibold px-2"
                >
                  <Link to="/notas-fiscais">Emitir Notas Pendentes</Link>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {resumoNfseDashboard.parcelasSemNotaEmitida.map((item) => (
                  <div
                    key={item.recebivel.id}
                    className="p-2 rounded-lg bg-white border border-rose-200 text-xs flex items-center justify-between shadow-2xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate text-[11px]">
                        {item.empresaNome}
                      </p>
                      <p className="text-[10px] text-rose-700 truncate">
                        {item.motivoInadimplencia}
                      </p>
                    </div>
                    <span className="font-mono font-bold text-rose-900 ml-2 shrink-0">
                      {formatBrlMil(item.recebivel.valor)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* SEÇÃO: PAINEL FLUXO DE RECEBIMENTOS (PRÓXIMOS 12 MESES - RECEBÍVEIS)     */}
      {/* ========================================================================= */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              Painel: Fluxo de Recebimentos
              {isGrupoAtivo && (
                <Badge
                  variant="outline"
                  className="ml-1 bg-indigo-50 text-indigo-700 border-indigo-200 text-[11px] font-semibold"
                >
                  Grupo: {grupoAtivo?.nome || 'Consolidado'}
                </Badge>
              )}
              {!isGrupoAtivo && selectedEmpresa && (
                <Badge
                  variant="outline"
                  className="ml-1 bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] font-semibold"
                >
                  {selectedEmpresa.nome}
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Gestão de títulos a receber gerados pelos contratos de prestação de serviços com
              previsão de 12 meses.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-slate-200 hover:bg-slate-50 text-slate-700 font-medium gap-1 shrink-0"
            >
              <Link to="/contratos">
                Contratos <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-emerald-200 hover:bg-emerald-50 text-emerald-700 font-medium gap-1 shrink-0"
            >
              <Link to="/baixa-recebiveis">
                Baixa de Títulos <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-5">
          {/* 3 CARDS OBRIGATÓRIOS: Total a Receber, Vencendo no Mês, Atrasado */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Card 1: Total a Receber (em aberto) */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50/90 to-teal-50/40 border border-emerald-200/80 flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Total a Receber (Em Aberto)
                </span>
                <div className="text-2xl font-black text-emerald-950 tracking-tight mt-0.5">
                  <AnimatedCounter
                    value={painelFluxoRecebimentos.totalAReceber}
                    formatter={(v) => formatBrlMil(v)}
                  />
                </div>
                <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                  {painelFluxoRecebimentos.totalEmAberto} parcela(s) pendente(s)
                </p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <DollarSign className="w-6 h-6" />
              </div>
            </div>

            {/* Card 2: Vencendo no Mês */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-blue-50/90 to-sky-50/40 border border-blue-200/80 flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider block">
                  Vencendo no Mês
                </span>
                <div className="text-2xl font-black text-blue-950 tracking-tight mt-0.5">
                  <AnimatedCounter
                    value={painelFluxoRecebimentos.totalVencendoMes}
                    formatter={(v) => formatBrlMil(v)}
                  />
                </div>
                <p className="text-[11px] text-blue-700 mt-1 font-medium">
                  {painelFluxoRecebimentos.qtdVencendoMes} parcela(s) com vencimento este mês
                </p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Calendar className="w-6 h-6" />
              </div>
            </div>

            {/* Card 3: Atrasado (card vermelho quando > 0) */}
            <div
              className={cn(
                'p-4 rounded-xl border flex items-center justify-between transition-colors shadow-xs',
                painelFluxoRecebimentos.totalAtrasado > 0
                  ? 'bg-gradient-to-br from-rose-50 to-red-100/60 border-red-300 text-red-950'
                  : 'bg-slate-50 border-slate-200 text-slate-800',
              )}
            >
              <div>
                <span
                  className={cn(
                    'text-[11px] font-bold uppercase tracking-wider block',
                    painelFluxoRecebimentos.totalAtrasado > 0 ? 'text-red-800' : 'text-slate-500',
                  )}
                >
                  Atrasado (Vencido e Não Baixado)
                </span>
                <div
                  className={cn(
                    'text-2xl font-black tracking-tight mt-0.5',
                    painelFluxoRecebimentos.totalAtrasado > 0 ? 'text-red-900' : 'text-slate-700',
                  )}
                >
                  <AnimatedCounter
                    value={painelFluxoRecebimentos.totalAtrasado}
                    formatter={(v) => formatBrlMil(v)}
                  />
                </div>
                <p
                  className={cn(
                    'text-[11px] mt-1 font-medium',
                    painelFluxoRecebimentos.totalAtrasado > 0
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-500',
                  )}
                >
                  {painelFluxoRecebimentos.qtdAtrasada > 0
                    ? `⚠️ ${painelFluxoRecebimentos.qtdAtrasada} título(s) em atraso!`
                    : 'Nenhum título vencido pendente'}
                </p>
              </div>
              <div
                className={cn(
                  'w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-xs text-white',
                  painelFluxoRecebimentos.totalAtrasado > 0 ? 'bg-red-600' : 'bg-slate-400',
                )}
              >
                <AlertCircle className="w-6 h-6" />
              </div>
            </div>
          </div>

          {/* Estado Vazio Geral: sem nenhum título para a empresa/grupo */}
          {!painelFluxoRecebimentos.temDadosGerais ? (
            <div className="py-12 flex flex-col items-center justify-center text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <TrendingUp className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                Nenhum título ou recebível encontrado
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mb-4">
                Você pode gerar automaticamente as parcelas e títulos a receber cadastrando um novo
                contrato de prestação de serviços.
              </p>
              <Button
                asChild
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs gap-1.5"
              >
                <Link to="/contratos">
                  <FileText className="w-3.5 h-3.5" /> Ir para Contratos e Gerar Títulos
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Gráfico Recharts (Área / Barras) com Previsão de Entrada para os Próximos 12 Meses */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs px-1">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    Previsão de Entrada por Mês (Próximos 12 Meses)
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    Total projetado no período:{' '}
                    <strong className="text-emerald-700 font-bold">
                      {formatBrlMil(painelFluxoRecebimentos.totalPrevisto12Meses)}
                    </strong>{' '}
                    ({painelFluxoRecebimentos.totalTitulos12Meses} parcelas)
                  </span>
                </div>

                <div className="h-72 w-full bg-slate-50/60 rounded-xl p-3 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={painelFluxoRecebimentos.meses}
                      margin={{ top: 15, right: 15, left: 0, bottom: 10 }}
                    >
                      <defs>
                        <linearGradient id="corRecebimentos" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                      />
                      <RechartsTooltip
                        formatter={(val: any) => [formatBrlMil(Number(val)), 'Previsão de Entrada']}
                        labelFormatter={(_label, payload) => {
                          if (payload && payload[0]) {
                            return `Período: ${payload[0].payload.labelCompleto}`
                          }
                          return ''
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="totalPrevisto"
                        name="Previsão de Recebimento"
                        stroke="#059669"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#corRecebimentos)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Tabela de parcelas em aberto ordenada por vencimento */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-blue-600" />
                    Parcelas em Aberto ({painelFluxoRecebimentos.parcelasEmAberto.length})
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Ordenado por data de vencimento
                  </span>
                </div>

                {painelFluxoRecebimentos.parcelasEmAberto.length === 0 ? (
                  <div className="py-6 text-center bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-500">
                    Nenhuma parcela em aberto no momento. Todos os títulos constam como baixados!
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                    <div className="max-h-72 overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] sticky top-0 z-10">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold">Descrição / Parcela</th>
                            <th className="py-2.5 px-3 font-semibold">Contrato / Cliente</th>
                            <th className="py-2.5 px-3 font-semibold text-center">Vencimento</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Valor</th>
                            <th className="py-2.5 px-3 font-semibold text-center">Situação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {painelFluxoRecebimentos.parcelasEmAberto.slice(0, 15).map((item) => (
                            <tr
                              key={item.recebivel.id}
                              className={cn(
                                'hover:bg-slate-50/80 transition-colors',
                                item.isVencida && 'bg-rose-50/40',
                              )}
                            >
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">
                                  {item.recebivel.descricao || `Parcela ${item.recebivel.parcela}`}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Parcela {item.recebivel.parcela}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-slate-800 truncate max-w-[200px]">
                                  {item.clienteNome}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {item.contratoNumero}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="font-mono text-xs font-medium text-slate-700">
                                  {item.vencimentoStr
                                    ? item.vencimentoStr.split('-').reverse().join('/')
                                    : '—'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span className="font-semibold text-slate-900 font-mono">
                                  {formatBrlMil(item.valor)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {item.isVencida ? (
                                  <Badge
                                    variant="destructive"
                                    className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5"
                                  >
                                    Vencida há {item.diasAtraso}d
                                  </Badge>
                                ) : item.venceNoMes ? (
                                  <Badge
                                    variant="outline"
                                    className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-semibold px-1.5 py-0.5"
                                  >
                                    Vence este mês
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="bg-slate-100 text-slate-700 border-slate-200 text-[10px] font-medium px-1.5 py-0.5"
                                  >
                                    A vencer
                                  </Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {painelFluxoRecebimentos.parcelasEmAberto.length > 15 && (
                      <div className="py-2 px-3 bg-slate-50/90 border-t border-slate-100 text-center text-xs text-slate-500">
                        Exibindo as primeiras 15 de{' '}
                        {painelFluxoRecebimentos.parcelasEmAberto.length} parcelas em aberto.{' '}
                        <Link
                          to="/baixa-recebiveis"
                          className="text-emerald-700 font-semibold hover:underline"
                        >
                          Ver todas e dar baixa →
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* SEÇÃO: RESUMO DE LANÇAMENTOS POR EMPRESA (COMPARATIVO E GRÁFICO 6 MESES) */}
      {/* ========================================================================= */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              Resumo de Lançamentos por Empresa
              {selectedEmpresa && (
                <Badge
                  variant="outline"
                  className="ml-1 bg-blue-50 text-blue-700 border-blue-200 text-[11px] font-semibold"
                >
                  {selectedEmpresa.nome}
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Comparativo mês a mês e histórico dos últimos 6 meses segmentado por tipo de conta
              (Ativo, Passivo, Receita, Despesa)
            </CardDescription>
          </div>

          {podeAcessarLancamentos && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="text-xs border-blue-200 hover:bg-blue-50 text-blue-700 self-start sm:self-auto font-medium gap-1 shrink-0"
            >
              <Link to="/lancamentos">
                Ir para Lançamentos <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          )}
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {!selectedEmpresaId || !resumoLancamentosEmpresa ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                <Building2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Nenhuma empresa selecionada</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Selecione uma empresa no topo do dashboard para visualizar os lançamentos do mês
                atual, comparativo com o mês anterior e gráfico segmentado por tipo de conta.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cards Comparativos Mês Atual vs Mês Anterior */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Total Mês Atual */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Mês Atual ({resumoLancamentosEmpresa.nomeMesAtual})
                    </span>
                    <Badge className="bg-blue-100 text-blue-700 border-blue-200 text-[10px] font-semibold">
                      {resumoLancamentosEmpresa.qtdMesAtual} lanç.
                    </Badge>
                  </div>
                  <div className="mt-2 text-xl font-bold text-[#0B1F3A] tracking-tight">
                    <AnimatedCounter
                      value={resumoLancamentosEmpresa.totalMesAtual}
                      formatter={(v) => formatBrlMil(v)}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Volume financeiro lançado no mês
                  </p>
                </div>

                {/* Total Mês Anterior */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Mês Anterior ({resumoLancamentosEmpresa.nomeMesAnterior})
                    </span>
                    <Badge variant="outline" className="text-[10px] font-semibold text-slate-600">
                      {resumoLancamentosEmpresa.qtdMesAnterior} lanç.
                    </Badge>
                  </div>
                  <div className="mt-2 text-xl font-bold text-slate-700 tracking-tight">
                    <AnimatedCounter
                      value={resumoLancamentosEmpresa.totalMesAnterior}
                      formatter={(v) => formatBrlMil(v)}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">Base de comparação do período</p>
                </div>

                {/* Variação Percentual */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Variação Mês a Mês
                    </span>
                    {resumoLancamentosEmpresa.variacaoPercentual !== null && (
                      <div
                        className={`p-1 rounded-md ${
                          resumoLancamentosEmpresa.variacaoPercentual >= 0
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {resumoLancamentosEmpresa.variacaoPercentual >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    className={`mt-2 text-xl font-bold tracking-tight ${
                      resumoLancamentosEmpresa.variacaoPercentual === null
                        ? 'text-slate-400'
                        : resumoLancamentosEmpresa.variacaoPercentual >= 0
                          ? 'text-emerald-600'
                          : 'text-red-600'
                    }`}
                  >
                    {resumoLancamentosEmpresa.variacaoPercentual !== null ? (
                      <>
                        {resumoLancamentosEmpresa.variacaoPercentual > 0 ? '+' : ''}
                        <AnimatedCounter
                          value={resumoLancamentosEmpresa.variacaoPercentual}
                          formatter={(v) => formatPercent(v, 1)}
                        />
                      </>
                    ) : (
                      '—'
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {resumoLancamentosEmpresa.variacaoPercentual === null
                      ? 'Sem base anterior'
                      : resumoLancamentosEmpresa.variacaoPercentual > 0
                        ? 'Crescimento em relação ao mês anterior'
                        : resumoLancamentosEmpresa.variacaoPercentual < 0
                          ? 'Redução em relação ao mês anterior'
                          : 'Estável em relação ao mês anterior'}
                  </p>
                </div>
              </div>

              {/* Gráfico de Barras Agrupadas/Empilhadas dos Últimos 6 Meses por Tipo de Conta */}
              <div className="pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                    Lançamentos por Mês (Últimos 6 Meses por Tipo de Conta)
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Total cadastrado: {resumoLancamentosEmpresa.totalLancamentosEmpresa}{' '}
                    lançamento(s)
                  </span>
                </div>

                <div className="h-68 w-full bg-slate-50/50 rounded-xl p-3 border border-slate-100">
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={resumoLancamentosEmpresa.dadosUltimos6Meses}
                      margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                      />
                      <RechartsTooltip
                        formatter={(val: any, name: any) => [formatBrlMil(Number(val)), name]}
                        labelFormatter={(label) => `Mês: ${label}`}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                      <Bar
                        dataKey="ativo"
                        name="Ativo"
                        fill="#2563EB"
                        radius={[3, 3, 0, 0]}
                        stackId="a"
                      />
                      <Bar
                        dataKey="passivo"
                        name="Passivo"
                        fill="#F59E0B"
                        radius={[3, 3, 0, 0]}
                        stackId="a"
                      />
                      <Bar
                        dataKey="receita"
                        name="Receita"
                        fill="#10B981"
                        radius={[3, 3, 0, 0]}
                        stackId="a"
                      />
                      <Bar
                        dataKey="despesa"
                        name="Despesa"
                        fill="#EF4444"
                        radius={[3, 3, 0, 0]}
                        stackId="a"
                      />
                      <Bar
                        dataKey="pl"
                        name="Patrimônio Líquido"
                        fill="#8B5CF6"
                        radius={[3, 3, 0, 0]}
                        stackId="a"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* SEÇÃO: COMPARATIVO ENTRE EMPRESAS (ABAIXO DE RESUMO DE LANÇAMENTOS) */}
      {/* ========================================================================= */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              Comparativo entre Empresas
              <Badge
                variant="outline"
                className="ml-1 bg-slate-50 text-slate-700 border-slate-200 text-[11px] font-semibold"
              >
                Mês Atual: {dadosComparativoEmpresas.nomeMesAtual}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Comparação lado a lado do total de lançamentos de cada empresa no mês corrente com
              cores distintas
            </CardDescription>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">
              Total Geral do Mês
            </span>
            <span className="text-sm font-bold text-[#0B1F3A]">
              {formatBrlMil(dadosComparativoEmpresas.totalGeral)}
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {empresas.length <= 1 ? (
            <div className="py-10 flex flex-col items-center justify-center text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                <Building2 className="w-6 h-6" />
              </div>
              <h3 className="text-xs font-bold text-[#0B1F3A]">
                Cadastre mais empresas para ver o comparativo
              </h3>
              <p className="text-[11px] text-slate-500 mt-1 max-w-sm mb-3">
                O gráfico comparativo posiciona todas as empresas do usuário lado a lado no mês
                atual. Adicione uma segunda empresa para comparar volumes.
              </p>
              <Button
                asChild
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <Link to="/empresas">Cadastrar Nova Empresa</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Gráfico de Barras Agrupadas com Recharts BarChart */}
              <div className="h-72 w-full bg-slate-50/50 rounded-xl p-3 border border-slate-100">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart
                    data={dadosComparativoEmpresas.dados}
                    margin={{ top: 15, right: 15, left: -10, bottom: 25 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="nomeCurto"
                      tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      interval={0}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748B' }}
                      tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
                    />
                    <RechartsTooltip
                      formatter={(val: any, _name: any, item: any) => [
                        formatBrlMil(Number(val)),
                        `Total (${item.payload.nome} - ${item.payload.segmento})`,
                      ]}
                      labelFormatter={(_label, payload) => {
                        if (payload && payload[0]) {
                          return `Empresa: ${payload[0].payload.nome}`
                        }
                        return ''
                      }}
                    />
                    <Bar dataKey="total" name="Total Lançado (R$)" radius={[4, 4, 0, 0]}>
                      {dadosComparativoEmpresas.dados.map((entry, index) => (
                        <Cell key={`cell-comp-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Cards de Resumo por Empresa no Mês */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 pt-1">
                {dadosComparativoEmpresas.dados.map((d) => (
                  <Link
                    key={d.empresaId}
                    to={`/dashboard/empresa/${d.empresaId}`}
                    className="p-3 bg-white rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2 hover:border-blue-300 hover:shadow-sm hover:scale-[1.01] transition-all group"
                    title={`Abrir Dashboard Exclusivo de ${d.nome}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <p
                          className="text-xs font-bold text-[#0B1F3A] group-hover:text-blue-600 truncate transition-colors"
                          title={d.nome}
                        >
                          {d.nome}
                        </p>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate">{d.segmento}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold text-slate-800 group-hover:text-blue-700 transition-colors">
                        {formatBrlMil(d.total)}
                      </p>
                      <p className="text-[10px] text-slate-400">{d.qtd} lanç.</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Seção Matriz Plano de Contas */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-blue-600" />
              Matriz Plano de Contas
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Mapeamento visual dos vínculos entre Contas (CO-xxx) e Centros de Custo (CC-xxx)
              {selectedEmpresa ? (
                <span>
                  {' '}
                  ·{' '}
                  <Link
                    to={`/dashboard/empresa/${selectedEmpresa.id}`}
                    className="text-blue-600 hover:underline font-semibold"
                    title="Ver Dashboard desta empresa"
                  >
                    {selectedEmpresa.nome}
                  </Link>{' '}
                  ({selectedAno})
                </span>
              ) : (
                ''
              )}
            </CardDescription>
          </div>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="text-xs border-blue-200 hover:bg-blue-50 text-blue-700 self-start sm:self-auto font-medium gap-1 shrink-0"
          >
            <Link to="/plano-contas">
              Gerenciar Plano <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="pt-4">
          {matrizPlanoItens.length === 0 ||
          matrizContas.length === 0 ||
          matrizCentros.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mb-3">
                <FolderTree className="w-6 h-6 text-slate-400" />
              </div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">Nenhum vínculo cadastrado</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mb-4">
                Não há dados cadastrados no Plano de Contas para compor a matriz de vínculos.
              </p>
              <Button
                asChild
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs"
              >
                <Link to="/plano-contas">Cadastrar Vínculos no Plano de Contas</Link>
              </Button>
            </div>
          ) : (
            <div>
              {/* Legenda e Totalizadores */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 text-xs text-slate-600">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                    <span className="font-medium text-slate-700">Vínculo Ativo</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-5 h-5 rounded bg-slate-100 border border-slate-200 text-slate-400" />
                    <span className="text-slate-500">Sem Vínculo</span>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {matrizContas.length} conta(s) · {matrizCentros.length} centro(s) ·{' '}
                  {matrizPlanoItens.length} vínculo(s)
                </div>
              </div>

              {/* Visualização Desktop: Grid / Tabela da Matriz */}
              <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="py-2.5 px-3 font-bold text-[#0B1F3A] sticky left-0 bg-slate-50 z-10 min-w-[220px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                        Conta
                      </th>
                      {matrizCentros.map((centro) => (
                        <th
                          key={centro.id}
                          className="py-2.5 px-3 font-semibold text-slate-700 text-center min-w-[120px]"
                          title={`${centro.codigo || '—'} - ${centro.nome} (${centro.tipo})`}
                        >
                          <div className="flex flex-col items-center">
                            <span className="font-mono text-[11px] text-blue-700 font-bold">
                              {centro.codigo || '—'}
                            </span>
                            <span className="text-[11px] text-slate-700 truncate max-w-[110px] font-medium">
                              {centro.nome}
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {matrizContas.map((conta) => (
                      <tr key={conta.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 sticky left-0 bg-white z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-800 text-[11px]">
                                {conta.codigo || '—'}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1 py-0 border-slate-200 text-slate-500 font-normal"
                              >
                                {conta.tipo}
                              </Badge>
                            </div>
                            <span
                              className="text-xs text-slate-700 font-medium truncate max-w-[210px]"
                              title={conta.nome}
                            >
                              {conta.nome}
                            </span>
                          </div>
                        </td>
                        {matrizCentros.map((centro) => {
                          const vinculo = vinculosMatrizMap.get(`${conta.id}_${centro.id}`)
                          const tipoDespesa = vinculo?.tipo_despesa
                            ? tiposMap.get(vinculo.tipo_despesa)
                            : undefined

                          return (
                            <td key={centro.id} className="py-2.5 px-3 text-center align-middle">
                              {vinculo ? (
                                <div
                                  className="inline-flex flex-col items-center justify-center p-1 rounded-md bg-emerald-50/90 border border-emerald-200 hover:bg-emerald-100 transition-colors group cursor-default"
                                  title={`Vínculo: ${vinculo.codigo || 'PC'} | ${conta.nome} ↔ ${centro.nome}${
                                    tipoDespesa ? ` (${tipoDespesa.nome})` : ''
                                  }${vinculo.descricao ? ` - ${vinculo.descricao}` : ''}`}
                                >
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white shadow-xs">
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  </span>
                                  {vinculo.codigo && (
                                    <span className="text-[9px] font-mono font-semibold text-emerald-800 mt-0.5">
                                      {vinculo.codigo}
                                    </span>
                                  )}
                                  {tipoDespesa && (
                                    <span
                                      className="text-[9px] text-slate-600 truncate max-w-[90px] mt-0.5 px-1 py-0.2 bg-white rounded border border-emerald-200/60"
                                      title={tipoDespesa.nome}
                                    >
                                      {tipoDespesa.codigo || tipoDespesa.nome}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-center w-6 h-6 rounded bg-slate-100/70 border border-slate-200/60 text-slate-300">
                                  <span className="text-xs">·</span>
                                </div>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Visualização Mobile: Lista Agrupada por Conta */}
              <div className="md:hidden space-y-3">
                {matrizContas.map((conta) => {
                  const vinculosConta = matrizCentros
                    .map((centro) => ({
                      centro,
                      vinculo: vinculosMatrizMap.get(`${conta.id}_${centro.id}`),
                    }))
                    .filter((item) => Boolean(item.vinculo))

                  return (
                    <div
                      key={conta.id}
                      className="p-3 bg-slate-50/70 rounded-xl border border-slate-200 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-blue-700 text-xs">
                            {conta.codigo || '—'}
                          </span>
                          <span className="font-semibold text-slate-800 text-xs truncate max-w-[180px]">
                            {conta.nome}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 border-slate-200 text-slate-600"
                        >
                          {conta.tipo}
                        </Badge>
                      </div>

                      {vinculosConta.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">
                          Nenhum centro vinculado a esta conta.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {vinculosConta.map(({ centro, vinculo }) => {
                            if (!vinculo) return null
                            const tipoDespesa = vinculo.tipo_despesa
                              ? tiposMap.get(vinculo.tipo_despesa)
                              : undefined

                            return (
                              <div
                                key={centro.id}
                                className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-xs shadow-2xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white shrink-0">
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-800 truncate text-[11px]">
                                      <span className="font-mono text-blue-700 mr-1">
                                        {centro.codigo || '—'}
                                      </span>
                                      {centro.nome}
                                    </p>
                                    {tipoDespesa && (
                                      <p className="text-[10px] text-slate-500 truncate flex items-center gap-1">
                                        <Tag className="w-2.5 h-2.5 text-slate-400" />
                                        {tipoDespesa.codigo || '—'} · {tipoDespesa.nome}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                {vinculo.codigo && (
                                  <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-mono px-1.5 py-0 shrink-0">
                                    {vinculo.codigo}
                                  </Badge>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabela de Últimos Balanços Lançados */}
      <Card className="bg-white border-slate-200 shadow-2xs">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-sm font-bold text-[#0B1F3A]">
              Últimos Balanços Cadastrados
            </CardTitle>
            <CardDescription className="text-xs">
              Resumo comparativo dos exercícios contábeis lançados
            </CardDescription>
          </div>
          <Button
            asChild
            size="sm"
            variant="ghost"
            className="text-xs text-blue-600 hover:text-blue-700 font-semibold"
          >
            <Link to="/empresas">
              Ver todas as empresas <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Empresa</th>
                  <th className="py-2.5 px-3">Ano</th>
                  <th className="py-2.5 px-3 text-right">Ativo Total</th>
                  <th className="py-2.5 px-3 text-right">Passivo Total</th>
                  <th className="py-2.5 px-3 text-right">Patrimônio Líquido</th>
                  <th className="py-2.5 px-3 text-center">Liquidez Corrente</th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ultimosBalancosList.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3">
                      <div>
                        <Link
                          to={`/dashboard/empresa/${row.empresaId}`}
                          className="font-semibold text-slate-800 hover:text-blue-600 block transition-colors"
                          title="Abrir Dashboard da Empresa"
                        >
                          {row.empresaNome}
                        </Link>
                        <span className="text-[11px] text-slate-400">
                          {row.segmento} · {formatCnpj(row.cnpj)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700">{row.ano}</td>
                    <td className="py-3 px-3 text-right font-medium text-slate-700">
                      {formatBrlMil(row.ativoTotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-slate-700">
                      {formatBrlMil(row.passivoTotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-emerald-700">
                      {formatBrlMil(row.pl)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                          (row.liquidezCorrente || 0) >= 1.0
                            ? 'bg-emerald-50 text-emerald-700'
                            : (row.liquidezCorrente || 0) >= 0.8
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {formatNumber(row.liquidezCorrente, 2)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] font-medium border-slate-200 hover:border-blue-300 hover:text-blue-700"
                      >
                        <Link to={`/dashboard/empresa/${row.empresaId}`}>Ver Dashboard</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
