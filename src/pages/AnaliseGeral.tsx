import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '@/hooks/use-toast'

import { cn } from '@/lib/utils'
import { useFilter } from '@/contexts/FilterContext'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { metasLucroService } from '@/services/metasLucroService'
import {
  balancosService,
  contasService,
  dreService,
  empresasService,
  lancamentosService,
  planoContasService,
} from '@/services/financeService'
import { bscService } from '@/services/bscService'
import type {
  BalancoRecord,
  BscKpiRecord,
  ContaRecord,
  DreRecord,
  EmpresaRecord,
  LancamentoRecord,
  PlanoContaRecord,
} from '@/types/finance'

import { CATALOGO_INDICADORES } from '@/lib/catalogoApresentacaoIndicadores'
import {
  calcularAnaliseGeral,
  calcularResumoAno,
  formatBrl,
  formatPct,
  referenciaParaIndicador,
} from '@/lib/analiseGeralCalculo'
import type {
  AcaoPlano,
  AnoResumoGeral,
  ItemDiagnostico,
  StatusGeral,
} from '@/lib/analiseGeralCalculo'
import type { ReferenciaMercado } from '@/components/indicadores/benchmarkHub'
import { resolverReferenciaMercado } from '@/components/indicadores/benchmarkHub'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { CheckSquare, ChevronDown, ChevronUp, ClipboardList, FileDown, Square } from 'lucide-react'
import { CardMetaFinanceira } from '@/components/analises/CardMetaFinanceira'

import { SecaoComparativoAnos } from '@/components/analises/SecaoComparativoAnos'
import { ModalPdfPlanoAcaoGeral } from '@/components/analises/ModalPdfPlanoAcaoGeral'

// ------------------------------------------------------------------
// Semáforo
// ------------------------------------------------------------------
const CORES_STATUS: Record<StatusGeral, { dot: string; badge: string; rotulo: string }> = {
  bom: {
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    rotulo: 'Bom',
  },
  atencao: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    rotulo: 'Atenção',
  },
  ruim: {
    dot: 'bg-red-500',
    badge: 'bg-red-100 text-red-800 border-red-200',
    rotulo: 'Crítico',
  },
  sem_dados: {
    dot: 'bg-gray-400',
    badge: 'bg-gray-100 text-gray-600 border-gray-200',
    rotulo: 'Sem dados',
  },
}

const ROTULO_CATEGORIA: Record<string, string> = {
  liquidez: 'Liquidez',
  capital_giro: 'Capital de Giro',
  endividamento: 'Endividamento',
  rentabilidade: 'Rentabilidade',
  ponto_equilibrio: 'Ponto de Equilíbrio',
  valuation: 'Valuation',
  bsc: 'BSC',
  economicos_solvencia: 'Econômicos e Solvência',
}

function statusIndicador(status: string): StatusGeral {
  if (status === 'verde') return 'bom'
  if (status === 'ambar') return 'atencao'
  if (status === 'vermelho') return 'ruim'
  return 'sem_dados'
}

function sufixoUnidade(unidade: string): string {
  if (unidade === 'percentual') return '%'
  if (unidade === 'dias') return ' dias'
  if (unidade === 'multiplo') return 'x'
  return ''
}

// ------------------------------------------------------------------
// Card de indicador
// ------------------------------------------------------------------
function CardIndicador({
  sigla,
  nome,
  categoria,
  unidade,
  valor,
  status,
  benchmark,
}: {
  sigla: string
  nome: string
  categoria: string
  unidade: string
  valor: number | null
  status: StatusGeral
  benchmark: string | null
}) {
  const cor = CORES_STATUS[status]
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold" title={nome}>
            {sigla}
          </p>
          <p className="truncate text-xs text-muted-foreground" title={nome}>
            {nome}
          </p>
        </div>
        <span className={cn('mt-1 h-3 w-3 shrink-0 rounded-full', cor.dot)} aria-hidden="true" />
      </div>
      <p className="text-xl font-semibold tabular-nums">
        {valor === null || !Number.isFinite(valor)
          ? '—'
          : `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${sufixoUnidade(unidade)}`}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={cor.badge}>
          {cor.rotulo}
        </Badge>
        <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
          {ROTULO_CATEGORIA[categoria] ?? categoria}
        </Badge>
      </div>
      {benchmark && <p className="text-xs text-muted-foreground">Mercado: {benchmark}</p>}
    </Card>
  )
}

// ------------------------------------------------------------------
// Card resumo executivo
// ------------------------------------------------------------------
function CardResumo({
  titulo,
  valor,
  subtitulo,
}: {
  titulo: string
  valor: string
  subtitulo?: string
}) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{valor}</p>
      {subtitulo && <p className="mt-1 text-xs text-muted-foreground">{subtitulo}</p>}
    </Card>
  )
}

// ------------------------------------------------------------------
// Lista de diagnóstico (colapsável)
// ------------------------------------------------------------------
function ListaDiagnostico({
  titulo,
  itens,
  tom,
}: {
  titulo: string
  itens: ItemDiagnostico[]
  tom: 'bom' | 'atencao' | 'ruim'
}) {
  const [aberta, setAberta] = useState(tom !== 'bom')
  const corTitulo =
    tom === 'bom' ? 'text-emerald-700' : tom === 'ruim' ? 'text-red-700' : 'text-amber-700'
  return (
    <Card>
      <CardHeader className="pb-2">
        <button
          type="button"
          onClick={() => setAberta((a) => !a)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={aberta}
        >
          <CardTitle className={cn('text-base', corTitulo)}>
            {titulo} ({itens.length})
          </CardTitle>
          {aberta ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </CardHeader>
      {aberta && (
        <CardContent>
          {itens.length === 0 ? (
            <p className="text-sm text-muted-foreground">—</p>
          ) : (
            <ul className="space-y-2">
              {itens.map((i) => (
                <li key={i.indicadorId} className="flex items-start gap-2 text-sm">
                  <span
                    className={cn(
                      'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                      CORES_STATUS[i.status].dot,
                    )}
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{i.nome}</strong> — {i.motivo}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  )
}

// ------------------------------------------------------------------
// Página
// ------------------------------------------------------------------
export default function AnaliseGeral() {
  const { selectedEmpresaId, selectedAno, selectedEmpresa, isGrupoAtivo, grupoAtivo } = useFilter()
  const { toast } = useToast()
  const [carregando, setCarregando] = useState(true)
  const [somenteRuins, setSomenteRuins] = useState(false)
  const [planoAberto, setPlanoAberto] = useState(true)
  const [metaLucro, setMetaLucro] = useState<number | null>(null)
  const [metaFaturamento, setMetaFaturamento] = useState<number | null>(null)
  const [metaFluxo, setMetaFluxo] = useState<number | null>(null)
  const [pdfAberto, setPdfAberto] = useState(false)
  const [anosSelecionados, setAnosSelecionados] = useState<number[]>([])
  const [resumosPorAno, setResumosPorAno] = useState<Record<number, AnoResumoGeral>>({})
  const [carregandoComparativo, setCarregandoComparativo] = useState(false)

  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [bscKpis, setBscKpis] = useState<BscKpiRecord[]>([])
  const [empresaAtiva, setEmpresaAtiva] = useState<EmpresaRecord | null>(null)
  const [referenciaMercado, setReferenciaMercado] = useState<ReferenciaMercado | null>(null)

  // Empresas efetivas (uma empresa ou grupo ativo)
  const empresasEfetivas = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo) {
      const ids = grupoAtivo.empresas_ids
      return Array.isArray(ids) ? ids : []
    }
    return selectedEmpresaId ? [selectedEmpresaId] : []
  }, [isGrupoAtivo, grupoAtivo, selectedEmpresaId])

  // ---------- Benchmark (mesma resolução do HUB / apresentação) ----------
  useEffect(() => {
    let vivo = true
    if (!selectedEmpresaId) {
      setReferenciaMercado(null)
      return
    }
    resolverReferenciaMercado(selectedEmpresa?.segmento ?? null, selectedEmpresaId)
      .then((r) => {
        if (vivo) setReferenciaMercado(r)
      })
      .catch(() => {
        if (vivo) setReferenciaMercado(null)
      })
    return () => {
      vivo = false
    }
  }, [selectedEmpresaId, selectedEmpresa?.segmento])

  // ---------- carga ----------
  const carregar = useCallback(async () => {
    const ids = empresasEfetivas
    if (ids.length === 0) {
      setBalancos([])
      setDres([])
      setLancamentos([])
      setContas([])
      setPlanoContas([])
      setBscKpis([])
      setEmpresaAtiva(null)
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      const [bRes, dRes, lRes, cRes, pRes, kRes, eRes] = await Promise.allSettled([
        Promise.all(ids.map((id) => balancosService.getByEmpresa(id))),
        Promise.all(ids.map((id) => dreService.getByEmpresa(id))),
        Promise.all(
          ids.map((id) => lancamentosService.getAll({ empresaId: id, expandRelations: true })),
        ),
        Promise.all(ids.map((id) => contasService.getAll({ empresaId: id }))),
        Promise.all(ids.map((id) => planoContasService.getAll({ empresaId: id }))),
        Promise.all(ids.map((id) => bscService.getByEmpresaEAno(id, Number(selectedAno)))),
        selectedEmpresaId ? empresasService.getById(selectedEmpresaId) : Promise.resolve(null),
      ])
      const achatar = <T,>(arr: PromiseSettledResult<T[]>[]): T[] =>
        arr.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))

      const achatarPromiseAll = <T,>(arr: T[][] | T): T[] =>
        (Array.isArray(arr) ? arr : [arr]).flat() as T[]

      setBalancos(achatarPromiseAll(bRes.status === 'fulfilled' ? bRes.value : []))
      setDres(achatarPromiseAll(dRes.status === 'fulfilled' ? dRes.value : []))
      setLancamentos(achatarPromiseAll(lRes.status === 'fulfilled' ? lRes.value : []))
      setContas(achatarPromiseAll(cRes.status === 'fulfilled' ? cRes.value : []))
      setPlanoContas(achatarPromiseAll(pRes.status === 'fulfilled' ? pRes.value : []))
      setBscKpis(achatarPromiseAll(kRes.status === 'fulfilled' ? kRes.value : []))
      setEmpresaAtiva(eRes.status === 'fulfilled' ? eRes.value : null)
    } catch (err) {
      console.error('Erro ao carregar dados da Análise Geral:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os dados da Análise Geral. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [empresasEfetivas, selectedEmpresaId, selectedAno, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced(['balancos', 'dre', 'lancamentos', 'contas', 'plano_contas'], carregar)

  // ---------- Metas do ano (coleção metas_lucro, campo tipo) ----------
  useEffect(() => {
    let vivo = true
    if (!selectedEmpresaId) {
      setMetaLucro(null)
      setMetaFaturamento(null)
      setMetaFluxo(null)
      return
    }
    Promise.all(
      (['lucro', 'faturamento', 'fluxo'] as const).map((tipo) =>
        metasLucroService
          .getByEmpresaEAno(selectedEmpresaId, Number(selectedAno), tipo)
          .then((r) => r?.valor ?? null)
          .catch(() => null),
      ),
    ).then(([lucro, faturamento, fluxo]) => {
      if (!vivo) return
      setMetaLucro(lucro)
      setMetaFaturamento(faturamento)
      setMetaFluxo(fluxo)
    })
    return () => {
      vivo = false
    }
  }, [selectedEmpresaId, selectedAno])

  // ---------- Motor determinístico ----------
  const empresaIdParaMotor = selectedEmpresaId ?? empresasEfetivas[0] ?? 'sem-empresa'
  const analise = useMemo(() => {
    if (empresasEfetivas.length === 0) return null
    return calcularAnaliseGeral({
      empresaId: empresaIdParaMotor,
      ano: Number(selectedAno),
      lancamentos,
      contas,
      planoContas,
      dres,
      balancos,
      bscKpis: bscKpis.length > 0 ? bscKpis : undefined,
      metaLucro,
      metaFaturamento,
      metaFluxo,
    })
  }, [
    empresasEfetivas.length,
    empresaIdParaMotor,
    selectedAno,
    lancamentos,
    contas,
    planoContas,
    dres,
    balancos,
    bscKpis,
    metaLucro,
    metaFaturamento,
    metaFluxo,
  ])

  const temDadosPeriodo = analise?.temDados ?? false

  // ---------- Comparativo entre anos ----------
  // Anos: janela de até 6 exercícios (ano ativo − 5 … ano ativo + 1).
  const anosDisponiveis = useMemo(() => {
    const anoNum = Number(selectedAno)
    const lista: number[] = []
    for (let a = anoNum - 5; a <= anoNum + 1; a++) lista.push(a)
    return lista
  }, [selectedAno])

  const toggleAnoComparativo = (ano: number) => {
    setAnosSelecionados((prev) =>
      prev.includes(ano) ? prev.filter((a) => a !== ano) : prev.length >= 6 ? prev : [...prev, ano],
    )
  }

  // Carrega DRE/balanço/lançamentos dos anos selecionados e resume cada ano.
  useEffect(() => {
    let vivo = true
    const ids = empresasEfetivas
    const alvo = anosSelecionados.filter((a) => a !== Number(selectedAno))
    if (!selectedEmpresaId || ids.length === 0 || alvo.length === 0) {
      setResumosPorAno({})
      setCarregandoComparativo(false)
      return
    }
    setCarregandoComparativo(true)
    ;(async () => {
      const mapa: Record<number, AnoResumoGeral> = {}
      try {
        await Promise.all(
          alvo.map(async (ano) => {
            const resultados = await Promise.allSettled([
              Promise.all(ids.map((id) => dreService.getByEmpresa(id))),
              Promise.all(ids.map((id) => balancosService.getByEmpresa(id))),
              Promise.all(
                ids.map((id) =>
                  lancamentosService.getAll({ empresaId: id, expandRelations: true }),
                ),
              ),
            ])
            const dresAno = resultados[0].status === 'fulfilled' ? resultados[0].value.flat() : []
            const balancosAno =
              resultados[1].status === 'fulfilled' ? resultados[1].value.flat() : []
            const lancAno = resultados[2].status === 'fulfilled' ? resultados[2].value.flat() : []
            mapa[ano] = calcularResumoAno({
              ano,
              empresaId: empresaIdParaMotor,
              dres: dresAno,
              balancos: balancosAno,
              lancamentos: lancAno,
            })
          }),
        )
        if (vivo) setResumosPorAno(mapa)
      } finally {
        if (vivo) setCarregandoComparativo(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [empresasEfetivas, selectedEmpresaId, selectedAno, anosSelecionados, empresaIdParaMotor])

  // Anos que entram na tabela: o ativo (sempre) + os marcados com dados.
  const resumoAnoAtivo: AnoResumoGeral | null = useMemo(() => {
    if (!analise) return null
    return calcularResumoAno({
      ano: Number(selectedAno),
      empresaId: empresaIdParaMotor,
      dres,
      balancos,
      lancamentos,
    })
  }, [analise, empresaIdParaMotor, selectedAno, dres, balancos, lancamentos])

  const linhasComparativo: AnoResumoGeral[] = useMemo(() => {
    const lista: AnoResumoGeral[] = []
    if (resumoAnoAtivo) lista.push(resumoAnoAtivo)
    for (const ano of anosSelecionados) {
      if (ano === Number(selectedAno)) continue
      const r = resumosPorAno[ano]
      if (r) lista.push(r)
    }
    return lista.sort((a, b) => a.ano - b.ano)
  }, [resumoAnoAtivo, resumosPorAno, anosSelecionados, selectedAno])

  // ---------- filtro "só ruins" ----------
  const listaIndicadores = useMemo(() => {
    const base = analise?.indicadores ?? []
    if (!somenteRuins) return base
    return base.filter((i) => i.status === 'ambar' || i.status === 'vermelho')
  }, [analise, somenteRuins])

  if (!selectedEmpresaId && !isGrupoAtivo) {
    return (
      <div className="container mx-auto space-y-6 p-6">
        <h1 className="text-2xl font-bold">Análise Geral</h1>
        <Card className="p-8 text-center text-muted-foreground">
          Selecione uma empresa no filtro superior para visualizar a Análise Geral.
        </Card>
      </div>
    )
  }

  const nomeExibicao =
    selectedEmpresa?.nome ?? empresaAtiva?.nome ?? (isGrupoAtivo ? 'Grupo ativo' : '—')

  return (
    <div className="container mx-auto space-y-6 p-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Análise Geral</h1>
          <p className="text-sm text-muted-foreground">
            {nomeExibicao} · Exercício {selectedAno}
          </p>
        </div>
        {temDadosPeriodo && (
          <Button type="button" onClick={() => setPdfAberto(true)}>
            <FileDown className="h-4 w-4" aria-hidden="true" />
            Exportar PDF
          </Button>
        )}
      </div>

      {!carregando && !temDadosPeriodo && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Sem dados para o período — não há balanço, DRE ou lançamentos para o exercício{' '}
          {selectedAno}. Os cards abaixo exibem "—" até que haja lançamentos ou demonstrações
          cadastradas.
        </Card>
      )}

      {/* (a) Resumo executivo */}
      <section aria-labelledby="h-resumo">
        <h2 id="h-resumo" className="mb-3 text-lg font-semibold">
          Resumo Executivo
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CardResumo
            titulo="Faturamento"
            valor={formatBrl(analise?.faturamento)}
            subtitulo="Receita bruta do exercício (DRE)"
          />
          <CardResumo
            titulo="Lucro"
            valor={formatBrl(analise?.lucro)}
            subtitulo={
              analise?.margemLucroPct !== null && analise?.margemLucroPct !== undefined
                ? `Margem líquida: ${formatPct(analise.margemLucroPct)}`
                : 'Lucro (prejuízo) do exercício'
            }
          />
          <CardResumo
            titulo="Entradas Operacionais"
            valor={formatBrl(analise?.fluxo?.entradasOperacionais)}
            subtitulo="Fluxo de Caixa (DRE) — operacional"
          />
          <CardResumo
            titulo="Saídas Operacionais"
            valor={formatBrl(analise?.fluxo?.saidasOperacionais)}
            subtitulo="Fluxo de Caixa (DRE) — operacional"
          />
          <CardResumo
            titulo="Geração Operacional de Caixa"
            valor={formatBrl(analise?.fluxo?.geracaoOperacional)}
            subtitulo="Entradas − saídas operacionais"
          />
          <CardResumo
            titulo="Geração Financeira de Caixa"
            valor={formatBrl(analise?.fluxo?.geracaoFinanceira)}
            subtitulo="Entradas − saídas financeiras"
          />
          <CardResumo
            titulo="Fluxo de Caixa Total"
            valor={formatBrl(analise?.fluxo?.totalPeriodo)}
            subtitulo="Operacional + financeiro no período"
          />
          <CardResumo
            titulo="Saldo Final de Caixa"
            valor={formatBrl(analise?.fluxo?.saldoFinal)}
            subtitulo="Saldo acumulado ao fim do exercício"
          />
        </div>
      </section>

      {/* (b) Os 29 indicadores */}
      <section aria-labelledby="h-indicadores">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="h-indicadores" className="text-lg font-semibold">
            Indicadores ({listaIndicadores.length}/{CATALOGO_INDICADORES.length})
          </h2>
          <div className="flex items-center gap-2">
            <Switch
              id="somente-ruins"
              checked={somenteRuins}
              onCheckedChange={setSomenteRuins}
              aria-label="Mostrar apenas indicadores em atenção ou críticos"
            />
            <Label htmlFor="somente-ruins" className="cursor-pointer text-sm">
              Mostrar apenas os ruins
            </Label>
          </div>
        </div>
        {carregando ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-36 w-full" />
            ))}
          </div>
        ) : listaIndicadores.length === 0 ? (
          <Card className="p-6 text-center text-muted-foreground">
            {somenteRuins
              ? 'Nenhum indicador em situação ruim — tudo dentro do esperado.'
              : 'Sem dados para calcular os indicadores.'}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {listaIndicadores.map((ind) => (
              <CardIndicador
                key={ind.id}
                sigla={ind.sigla}
                nome={ind.nome}
                categoria={ind.categoria}
                unidade={ind.unidade}
                valor={ind.valor}
                status={statusIndicador(ind.status)}
                benchmark={referenciaParaIndicador(ind, referenciaMercado)}
              />
            ))}
          </div>
        )}
      </section>

      {/* (c) Diagnóstico */}
      {!carregando && temDadosPeriodo && (
        <section aria-labelledby="h-diagnostico" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ListaDiagnostico titulo="O que está bom" itens={analise?.bons ?? []} tom="bom" />
          <div className="space-y-4">
            <ListaDiagnostico
              titulo="O que precisa de atenção"
              itens={analise?.atencao ?? []}
              tom="atencao"
            />
            <ListaDiagnostico titulo="O que está crítico" itens={analise?.ruins ?? []} tom="ruim" />
          </div>
        </section>
      )}

      {/* (d) Metas: Lucro, Faturamento e Fluxo de Caixa */}
      {!carregando && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <CardMetaFinanceira
            empresaId={selectedEmpresaId}
            ano={Number(selectedAno)}
            tipo="lucro"
            realizado={analise?.lucro ?? null}
            meta={metaLucro}
            onMetaChange={setMetaLucro}
          />
          <CardMetaFinanceira
            empresaId={selectedEmpresaId}
            ano={Number(selectedAno)}
            tipo="faturamento"
            realizado={analise?.faturamento ?? null}
            meta={metaFaturamento}
            onMetaChange={setMetaFaturamento}
          />
          <CardMetaFinanceira
            empresaId={selectedEmpresaId}
            ano={Number(selectedAno)}
            tipo="fluxo"
            realizado={analise?.fluxoTotal ?? null}
            meta={metaFluxo}
            onMetaChange={setMetaFluxo}
          />
        </div>
      )}

      {/* (e) Comparativo entre anos */}
      <section aria-labelledby="h-comparativo">
        <h2 id="h-comparativo" className="mb-3 text-lg font-semibold">
          Comparativo entre Anos
        </h2>
        <div
          className="mb-3 flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Selecionar anos para comparar"
        >
          {anosDisponiveis.map((ano) => {
            const marcado = ano === Number(selectedAno) || anosSelecionados.includes(ano)
            const ativo = ano === Number(selectedAno)
            return (
              <button
                key={ano}
                type="button"
                onClick={() => !ativo && toggleAnoComparativo(ano)}
                disabled={ativo}
                aria-pressed={marcado}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  marcado
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background text-foreground hover:bg-muted',
                  ativo && 'cursor-default opacity-80',
                )}
              >
                {marcado && !ativo && <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />}
                {!marcado && <Square className="h-3.5 w-3.5" aria-hidden="true" />}
                {ano}
              </button>
            )
          })}
          {carregandoComparativo && (
            <span className="text-xs text-muted-foreground">Carregando…</span>
          )}
        </div>
        {anosSelecionados.length === 0 && !carregandoComparativo ? (
          <p className="text-sm text-muted-foreground">
            Marque outros anos acima para comparar Faturamento, Lucro e Fluxo de Caixa com o
            exercício {selectedAno}.
          </p>
        ) : (
          <SecaoComparativoAnos anoAtivo={Number(selectedAno)} anos={linhasComparativo} />
        )}
      </section>

      {/* (f) Plano de Ação */}
      {!carregando && temDadosPeriodo && (
        <section aria-labelledby="h-plano">
          <Card>
            <CardHeader className="pb-2">
              <button
                type="button"
                onClick={() => setPlanoAberto((a) => !a)}
                className="flex w-full items-center justify-between gap-2 text-left"
                aria-expanded={planoAberto}
              >
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5" aria-hidden="true" />
                  Plano de Ação Priorizado{' '}
                  {analise?.plano.length ? `(${analise.plano.length})` : ''}
                </CardTitle>
                {planoAberto ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </CardHeader>
            {planoAberto && (
              <CardContent>
                {(analise?.plano.length ?? 0) === 0 ? (
                  <Card className="border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    Nenhuma ação recomendada: indicadores, Fluxo de Caixa e Lucro em situação
                    saudável.
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {analise?.plano.map((acao: AcaoPlano, idx: number) => (
                      <div key={`${acao.origem}-${idx}`} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={acao.impacto === 'Alto' ? 'destructive' : 'secondary'}>
                            {acao.impacto === 'Alto' ? 'Prioridade Alta' : 'Prioridade Média'}
                          </Badge>
                          <Badge variant="outline">Origem: {acao.origem}</Badge>
                        </div>
                        <p className="mt-2 text-sm font-medium">{acao.titulo}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{acao.texto}</p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            )}
          </Card>
        </section>
      )}

      <ModalPdfPlanoAcaoGeral
        open={pdfAberto}
        onOpenChange={setPdfAberto}
        empresaNome={nomeExibicao}
        ano={Number(selectedAno)}
        resumo={{
          faturamento: analise?.faturamento ?? null,
          lucro: analise?.lucro ?? null,
          margemLucroPct: analise?.margemLucroPct ?? null,
          totalPeriodo: analise?.fluxoTotal ?? null,
        }}
        plano={analise?.plano ?? []}
        metaLucro={metaLucro}
        metaFaturamento={metaFaturamento}
        metaFluxo={metaFluxo}
      />
    </div>
  )
}
