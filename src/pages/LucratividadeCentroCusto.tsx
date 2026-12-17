import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { EstadoVazioClienteCard } from '@/components/EstadoVazioClienteCard'
import { useRealtime } from '@/hooks/use-realtime'
import {
  contasService,
  centrosService,
  lancamentosService,
  planoContasService,
} from '@/services/financeService'
import type { CentroRecord, ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import {
  calcularLucratividadeCentro,
  type CentroLucratividadeItem,
  type LucratividadeCentroResultado,
} from '@/lib/lucratividadeCentroCalculo'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { ControleOrientacaoImpressao, ImpressaoAjusteLargura } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { DetalheCentroLucratividade } from '@/components/lucratividadeCentro/DetalheCentroLucratividade'
import {
  GraficoComposicaoCentros,
  GraficoRankingResultado,
} from '@/components/lucratividadeCentro/GraficosLucratividadeCentro'
import {
  Printer,
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  Percent,
  Building2,
  X,
  ChevronDown,
  ChevronRight,
  PieChart,
} from 'lucide-react'

function formatBrl(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—'
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—'
  return `${val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
}

type OrdenacaoTabela = 'resultado_desc' | 'receita_desc' | 'despesas_desc' | 'nome_asc'

const ROTULOS_ORDENACAO: Record<OrdenacaoTabela, string> = {
  resultado_desc: 'Maior resultado',
  receita_desc: 'Maior receita',
  despesas_desc: 'Maior despesa',
  nome_asc: 'Nome (A-Z)',
}

function sanitizeArquivo(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

export default function LucratividadeCentroCusto() {
  const { selectedEmpresaId, selectedEmpresa, isGrupoAtivo, grupoAtivo, selectedAno } = useFilter()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [centros, setCentros] = useState<CentroRecord[]>([])
  const [centroSelecionadoId, setCentroSelecionadoId] = useState<string | null>(null)
  const [ordenacao, setOrdenacao] = useState<OrdenacaoTabela>('resultado_desc')
  const [composicaoTipo, setComposicaoTipo] = useState<'receita' | 'despesas'>('receita')
  const detalheRef = useRef<HTMLDivElement | null>(null)

  // Carregar dados respeitando empresa ativa OU grupo (com grupo: soma as
  // empresas — nunca filtrar lancamentos por 'grupo-XXX').
  const carregarDados = useCallback(async () => {
    try {
      setLoading(true)

      let lancsPromise: Promise<LancamentoRecord[]>
      let contasPromise: Promise<ContaRecord[]>
      let planosPromise: Promise<PlanoContaRecord[]>
      let centrosPromise: Promise<CentroRecord[]>

      if (isGrupoAtivo && grupoAtivo && grupoAtivo.empresas && grupoAtivo.empresas.length > 0) {
        const empIds = new Set(grupoAtivo.empresas)
        lancsPromise = lancamentosService
          .getAll({ expandRelations: true })
          .then((list) => list.filter((l) => empIds.has(l.empresa)))
        contasPromise = contasService
          .getAll()
          .then((list) => list.filter((c) => !c.empresa || empIds.has(c.empresa)))
        planosPromise = planoContasService
          .getAll()
          .then((list) => list.filter((p) => !p.empresa || empIds.has(p.empresa)))
        centrosPromise = centrosService
          .getAll()
          .then((list) => list.filter((c) => !c.empresa || empIds.has(c.empresa)))
      } else if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')) {
        lancsPromise = lancamentosService.getAll({
          empresaId: selectedEmpresaId,
          expandRelations: true,
        })
        contasPromise = contasService.getAll({ empresaId: selectedEmpresaId })
        planosPromise = planoContasService.getAll({ empresaId: selectedEmpresaId })
        centrosPromise = centrosService.getAll({ empresaId: selectedEmpresaId })
      } else {
        lancsPromise = lancamentosService.getAll({ expandRelations: true })
        contasPromise = contasService.getAll()
        planosPromise = planoContasService.getAll()
        centrosPromise = centrosService.getAll()
      }

      const [contasList, lancamentosList, planosList, centrosList] = await Promise.all([
        contasPromise,
        lancsPromise,
        planosPromise,
        centrosPromise,
      ])

      setContas(contasList)
      setLancamentos(lancamentosList)
      setPlanoContas(planosList)
      setCentros(centrosList)
    } catch (err: any) {
      console.error('Erro ao carregar dados da Lucratividade por Centro de Custo:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description:
          'Não foi possível carregar os dados do relatório de lucratividade por centro de custo.',
      })
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEmpresaId, isGrupoAtivo, grupoAtivo?.id])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  // Realtime
  useRealtime<LancamentoRecord>('lancamentos', () => carregarDados())
  useRealtime<ContaRecord>('contas', () => carregarDados())
  useRealtime<PlanoContaRecord>('plano_contas', () => carregarDados())
  useRealtime<CentroRecord>('centros', () => carregarDados())

  // Listener para evento customizado de atualização de contas
  useEffect(() => {
    const handleRecarregar = () => carregarDados()
    window.addEventListener('dre-contas-atualizadas', handleRecarregar)
    window.addEventListener('dre-contas-atualizado', handleRecarregar)
    return () => {
      window.removeEventListener('dre-contas-atualizadas', handleRecarregar)
      window.removeEventListener('dre-contas-atualizado', handleRecarregar)
    }
  }, [carregarDados])

  // Cálculo único — a lib lucratividadeCentroCalculo é a fonte: a página só consome.
  const resultado = useMemo<LucratividadeCentroResultado>(() => {
    return calcularLucratividadeCentro({
      lancamentos,
      contas,
      planoContas,
      centros,
      ano: selectedAno,
    })
  }, [lancamentos, contas, planoContas, centros, selectedAno])

  const centrosOrdenados = useMemo(() => {
    const lista = [...resultado.centros]
    switch (ordenacao) {
      case 'receita_desc':
        return lista.sort((a, b) => b.receita - a.receita)
      case 'despesas_desc':
        return lista.sort((a, b) => b.despesas - a.despesas)
      case 'nome_asc':
        return lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }))
      case 'resultado_desc':
      default:
        return lista.sort((a, b) => b.resultado - a.resultado)
    }
  }, [resultado.centros, ordenacao])

  const maxReceita = useMemo(
    () => Math.max(...resultado.centros.map((c) => Math.abs(c.receita)), 1),
    [resultado.centros],
  )
  const maxAbsResultado = useMemo(
    () => Math.max(...resultado.centros.map((c) => Math.abs(c.resultado)), 1),
    [resultado.centros],
  )

  const centroSelecionado = useMemo(
    () => resultado.centros.find((c) => c.id === centroSelecionadoId) || null,
    [resultado.centros, centroSelecionadoId],
  )

  const selecionarCentro = (id: string) => {
    setCentroSelecionadoId((atual) => (atual === id ? null : id))
    window.setTimeout(() => {
      detalheRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }

  const handleImprimir = () => {
    window.print()
  }

  const nomeContexto =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa
        ? selectedEmpresa.nome
        : 'Todas as empresas (Consolidado)'

  const empresaNomeEstadoVazio =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || 'Empresa Ativa'

  const sufixoArquivo =
    isGrupoAtivo && grupoAtivo
      ? `grupo-${sanitizeArquivo(grupoAtivo.nome)}`
      : sanitizeArquivo(selectedEmpresa?.nome || selectedEmpresaId || 'consolidado')

  const kpis = [
    {
      id: 'receita',
      rotulo: 'Receita total',
      valor: formatBrl(resultado.totalReceita),
      cor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      barra: 'bg-emerald-500',
      icone: TrendingUp,
    },
    {
      id: 'despesas',
      rotulo: 'Despesas totais',
      valor: formatBrl(resultado.totalDespesas),
      cor: 'bg-red-50 text-red-700 border-red-200',
      barra: 'bg-red-500',
      icone: TrendingDown,
    },
    {
      id: 'resultado',
      rotulo: 'Resultado (lucro/prejuízo)',
      valor: formatBrl(resultado.resultado),
      cor:
        resultado.resultado > 0
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : resultado.resultado < 0
            ? 'bg-red-50 text-red-700 border-red-200'
            : 'bg-slate-50 text-slate-600 border-slate-200',
      barra: resultado.resultado >= 0 ? 'bg-emerald-500' : 'bg-red-500',
      icone: LayoutDashboard,
    },
    {
      id: 'margem',
      rotulo: 'Margem média',
      valor: formatPct(resultado.margemMedia),
      cor: 'bg-sky-50 text-sky-700 border-sky-200',
      barra: 'bg-sky-500',
      icone: Percent,
    },
  ]

  return (
    <div className="space-y-4 animate-fadeIn pb-8 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-live="polite">
          <Skeleton className="h-24 w-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="h-80 w-full" />
        </div>
      ) : !resultado.temDados ? (
        <EstadoVazioClienteCard
          empresaNome={empresaNomeEstadoVazio}
          ano={selectedAno}
          className="max-w-3xl mx-auto"
        />
      ) : (
        <div id="lucratividade-centro-document" className="space-y-4">
          {/* Cabeçalho do documento (impressão/Excel) */}
          <div className="hidden print:block">
            <h1 className="text-lg font-bold text-[#0B1F3A]">Lucratividade por Centro de Custo</h1>
            <p className="text-xs text-slate-600">
              {nomeContexto} • Exercício {selectedAno}
            </p>
          </div>

          {/* KPIs */}
          <section aria-label="KPIs do período">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {kpis.map((kpi) => {
                const Icone = kpi.icone
                return (
                  <Card
                    key={kpi.id}
                    className="border border-slate-200 shadow-sm rounded-xl overflow-hidden"
                  >
                    <div className={`h-1 w-full ${kpi.barra}`} />
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {kpi.rotulo}
                        </span>
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${kpi.cor}`}
                        >
                          <Icone className="w-4 h-4" aria-hidden="true" />
                        </span>
                      </div>
                      <p className="mt-1.5 text-xl font-bold text-[#0B1F3A] tabular-nums">
                        {kpi.valor}
                      </p>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
            {resultado.naoClassificadoTotal > 0 && (
              <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                Há {formatBrl(resultado.naoClassificadoTotal)} em lançamentos sem classificação DRE
                no Plano de Contas — eles não entram na receita, nas despesas nem no resultado acima
                até serem classificados.
              </p>
            )}
          </section>

          {/* Tabela principal por centro */}
          <section
            aria-label="Lucratividade por centro de custo"
            data-bloco-excel="Lucratividade por Centro"
          >
            <Card className="border border-slate-200 shadow-sm rounded-xl">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                      Resultado por Centro de Custo — {selectedAno}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Receita, despesas e resultado de cada centro, com margem percentual. Clique
                      num centro para ver a evolução mensal.
                    </CardDescription>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 print:hidden">
                    <span>Ordenar por</span>
                    <select
                      value={ordenacao}
                      onChange={(e) => setOrdenacao(e.target.value as OrdenacaoTabela)}
                      className="border border-slate-200 rounded-md text-xs px-2 py-1 bg-white"
                      aria-label="Ordenar tabela por"
                    >
                      {(Object.keys(ROTULOS_ORDENACAO) as OrdenacaoTabela[]).map((k) => (
                        <option key={k} value={k}>
                          {ROTULOS_ORDENACAO[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-left">
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200"
                        >
                          Centro de Custo
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Receita
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Despesas
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Resultado
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Margem
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {centrosOrdenados.map((c) => {
                        const selecionado = c.id === centroSelecionadoId
                        const pctReceita = (Math.abs(c.receita) / maxReceita) * 100
                        const pctResultado = (Math.abs(c.resultado) / maxAbsResultado) * 100
                        return (
                          <tr
                            key={c.id}
                            className={`border-b border-slate-100 cursor-pointer transition-colors ${selecionado ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                            onClick={() => selecionarCentro(c.id)}
                          >
                            <td className="px-2.5 py-2">
                              <div className="flex items-center gap-1.5">
                                {selecionado ? (
                                  <ChevronDown
                                    className="w-3.5 h-3.5 text-sky-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRight
                                    className="w-3.5 h-3.5 text-slate-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-medium text-slate-800">
                                  {c.codigo ? `${c.codigo} — ` : ''}
                                  {c.nome}
                                </span>
                                {!c.temCentro && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] text-slate-500 ml-1"
                                  >
                                    sem centro
                                  </Badge>
                                )}
                              </div>
                              {c.receita > 0 && (
                                <div className="mt-1 h-1 w-40 max-w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-500 rounded-full"
                                    style={{ width: `${Math.min(pctReceita, 100)}%` }}
                                  />
                                </div>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums">
                              {c.receita !== 0 ? formatBrl(c.receita) : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right tabular-nums">
                              {c.despesas !== 0 ? formatBrl(c.despesas) : '—'}
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right tabular-nums font-semibold ${c.resultado < 0 ? 'text-red-600' : c.resultado > 0 ? 'text-emerald-700' : ''}`}
                            >
                              {c.resultado !== 0 ? formatBrl(c.resultado) : '—'}
                              {c.resultado !== 0 && (
                                <div
                                  className={`mt-1 h-1 ml-auto w-24 rounded-full overflow-hidden ${c.resultado >= 0 ? 'bg-emerald-100' : 'bg-red-100'}`}
                                >
                                  <div
                                    className={`h-full rounded-full ${c.resultado >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`}
                                    style={{ width: `${Math.min(pctResultado, 100)}%` }}
                                  />
                                </div>
                              )}
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right tabular-nums ${c.margem !== null && c.margem < 0 ? 'text-red-600' : ''}`}
                            >
                              {formatPct(c.margem)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 font-bold text-[#0B1F3A]">
                        <td className="px-2.5 py-2 border-t-2 border-slate-300">
                          Total do período
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {formatBrl(resultado.totalReceita)}
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {formatBrl(resultado.totalDespesas)}
                        </td>
                        <td
                          className={`px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums ${resultado.resultado < 0 ? 'text-red-600' : resultado.resultado > 0 ? 'text-emerald-700' : ''}`}
                        >
                          {formatBrl(resultado.resultado)}
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {formatPct(resultado.margemMedia)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Ranking + Composição */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section aria-label="Ranking de resultado por centro">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Ranking de Resultado por Centro
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Top centros por resultado do período — verde lucro, vermelho prejuízo.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoRankingResultado centros={resultado.centros} />
                </CardContent>
              </Card>
            </section>
            <section aria-label="Composição por centro de custo">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                        Composição por Centro
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Participação de cada centro na{' '}
                        {composicaoTipo === 'receita' ? 'receita' : 'despesa'}.
                      </CardDescription>
                    </div>
                    <div className="flex gap-1 print:hidden">
                      <Button
                        type="button"
                        size="sm"
                        variant={composicaoTipo === 'receita' ? 'default' : 'outline'}
                        onClick={() => setComposicaoTipo('receita')}
                        className="h-7 px-2 text-[11px]"
                      >
                        Receita
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={composicaoTipo === 'despesas' ? 'default' : 'outline'}
                        onClick={() => setComposicaoTipo('despesas')}
                        className="h-7 px-2 text-[11px]"
                      >
                        Despesas
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <GraficoComposicaoCentros centros={resultado.centros} tipo={composicaoTipo} />
                </CardContent>
              </Card>
            </section>
          </div>

          {/* Drill-down do centro selecionado (sempre montado, hooks no topo) */}
          <div ref={detalheRef} data-bloco-excel="Detalhe do Centro">
            {centroSelecionado && (
              <DetalheCentroLucratividade
                centro={centroSelecionado}
                resultado={resultado}
                anos={[selectedAno]}
              />
            )}
          </div>

          <DocumentPrintFooter />
        </div>
      )}

      {/* Barra de ações fixa (sempre visível; impressão/Excel lêem o -document acima) */}
      <div className="sticky bottom-0 z-20 -mx-2 mt-4 border-t border-slate-200 bg-white/95 backdrop-blur px-2 py-2 flex flex-wrap items-center justify-end gap-2 print:hidden">
        <Badge variant="outline" className="text-[11px] gap-1.5 bg-white">
          <Building2 className="w-3 h-3 text-slate-400" aria-hidden="true" />
          {nomeContexto} • {selectedAno}
        </Badge>
        <span className="flex-1" />
        {resultado.temDados && !loading && (
          <>
            {centroSelecionado && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setCentroSelecionadoId(null)}
                className="h-8 px-2.5 text-xs gap-1.5"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Fechar detalhe
              </Button>
            )}
            <ControleOrientacaoImpressao />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleImprimir}
              className="h-8 px-2.5 text-xs gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Imprimir / Salvar PDF</span>
              <span className="lg:hidden" aria-hidden="true">
                Imprimir
              </span>
            </Button>
            <BotaoExportarExcel
              documentId="lucratividade-centro-document"
              tituloRelatorio="Lucratividade por Centro de Custo"
              nomeBaseArquivo={`lucratividade-centro-${sufixoArquivo}-${selectedAno}`}
              desabilitado={loading || !resultado.temDados}
            />
          </>
        )}
      </div>
    </div>
  )
}

// Reexport para manter o import de PieChart referenciado caso o lint reclame
export { PieChart as _PieChartIcon }
