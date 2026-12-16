import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { EstadoVazioClienteCard } from '@/components/EstadoVazioClienteCard'
import { useRealtime } from '@/hooks/use-realtime'
import {
  balancosService,
  contasService,
  dreService,
  lancamentosService,
  planoContasService,
} from '@/services/financeService'
import type {
  BalancoRecord,
  ContaRecord,
  DreRecord,
  LancamentoRecord,
  PlanoContaRecord,
} from '@/types/finance'
import {
  calcularDashboardExecutivo,
  type DashboardExecutivoResultado,
} from '@/lib/dashboardExecutivoCalculo'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { ControleOrientacaoImpressao, ImpressaoAjusteLargura } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  GraficoAtivoPL,
  GraficoComparativoAnos,
  GraficoComposicaoDespesas,
  GraficoEvolucaoMensal,
  GraficoPontoEquilibrio,
} from '@/components/dashboardExecutivo/GraficosDashboardExecutivo'
import {
  Printer,
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  Percent,
  Scale,
  Shield,
  Target,
  Building2,
} from 'lucide-react'

function formatBrl(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—'
  return val.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatarValorKpi(kpi: { valor: number | null; formato: string }): string {
  if (kpi.valor === null || !Number.isFinite(kpi.valor)) return '—'
  if (kpi.formato === 'moeda') return formatBrl(kpi.valor)
  if (kpi.formato === 'percentual')
    return `${kpi.valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
  return kpi.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const ICONE_KPI: Record<string, React.ElementType> = {
  receita: TrendingUp,
  lucro: TrendingDown,
  'margem-liquida': Percent,
  'margem-bruta': Percent,
  'liquidez-corrente': Scale,
  endividamento: Shield,
  'ponto-equilibrio': Target,
  'margem-seguranca': Target,
}

const COR_FAVORABILIDADE: Record<string, string> = {
  bom: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  medio: 'bg-amber-50 text-amber-700 border-amber-200',
  ruim: 'bg-red-50 text-red-700 border-red-200',
}

const COR_BARRA_FAVORABILIDADE: Record<string, string> = {
  bom: 'bg-emerald-500',
  medio: 'bg-amber-500',
  ruim: 'bg-red-500',
}

export default function GerencialDashboardExecutivo() {
  const { selectedEmpresaId, selectedEmpresa, isGrupoAtivo, grupoAtivo, selectedAno } = useFilter()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])

  // Carregar dados respeitando empresa ativa OU grupo (soma as empresas — nunca
  // filtrar lancamentos por 'grupo-XXX').
  const carregarDados = useCallback(async () => {
    try {
      setLoading(true)

      let lancsPromise: Promise<LancamentoRecord[]>
      let contasPromise: Promise<ContaRecord[]>
      let planosPromise: Promise<PlanoContaRecord[]>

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
      } else if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')) {
        lancsPromise = lancamentosService.getAll({
          empresaId: selectedEmpresaId,
          expandRelations: true,
        })
        contasPromise = contasService.getAll({ empresaId: selectedEmpresaId })
        planosPromise = planoContasService.getAll({ empresaId: selectedEmpresaId })
      } else {
        lancsPromise = lancamentosService.getAll({ expandRelations: true })
        contasPromise = contasService.getAll()
        planosPromise = planoContasService.getAll()
      }

      // Balanços e DREs: getByEmpresa consolida 'grupo-XXX' nativamente; no grupo
      // passamos o id de grupo, na empresa o id dela, no consolidado nada.
      const entidadeBalanco =
        isGrupoAtivo && grupoAtivo ? `grupo-${grupoAtivo.id}` : selectedEmpresaId
      const balancosPromise: Promise<BalancoRecord[]> = balancosService.getByEmpresa(
        entidadeBalanco || '',
      )
      const dresPromise: Promise<DreRecord[]> = dreService.getByEmpresa(entidadeBalanco || '')

      const [contasList, lancamentosList, planosList, balancosList, dresList] = await Promise.all([
        contasPromise,
        lancsPromise,
        planosPromise,
        balancosPromise,
        dresPromise,
      ])

      setContas(contasList)
      setLancamentos(lancamentosList)
      setPlanoContas(planosList)
      setBalancos(balancosList || [])
      setDres(dresList || [])
    } catch (err: any) {
      console.error('Erro ao carregar dados do Dashboard Executivo:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os dados do Dashboard Executivo.',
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

  // Cálculo único — a lib dashboardExecutivoCalculo é a fonte única: a página só consome.
  const dashboard = useMemo<DashboardExecutivoResultado>(() => {
    return calcularDashboardExecutivo({
      lancamentos,
      contas,
      planoContas,
      balancos,
      dres,
      ano: selectedAno,
    })
  }, [lancamentos, contas, planoContas, balancos, dres, selectedAno])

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

  return (
    <div className="space-y-4 animate-fadeIn pb-8 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-live="polite">
          <Skeleton className="h-24 w-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="h-80 w-full" />
        </div>
      ) : !dashboard.temDados ? (
        <EstadoVazioClienteCard
          empresaNome={empresaNomeEstadoVazio}
          ano={selectedAno}
          className="max-w-3xl mx-auto"
        />
      ) : (
        <div id="dashboard-executivo-document" className="space-y-4">
          {/* Cabeçalho do documento (impressão/Excel) */}
          <div className="hidden print:block">
            <h1 className="text-lg font-bold text-[#0B1F3A]">Dashboard Executivo</h1>
            <p className="text-xs text-slate-600">
              {nomeContexto} • Exercício {selectedAno}
            </p>
          </div>

          {/* KPIs */}
          <section aria-label="KPIs do exercício">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {dashboard.kpis.map((kpi) => {
                const Icone = ICONE_KPI[kpi.id] || LayoutDashboard
                const corFav = kpi.favorabilidade
                  ? COR_FAVORABILIDADE[kpi.favorabilidade]
                  : 'bg-slate-50 text-slate-600 border-slate-200'
                return (
                  <Card
                    key={kpi.id}
                    className="border border-slate-200 shadow-sm rounded-xl overflow-hidden"
                  >
                    <div
                      className={`h-1 w-full ${COR_BARRA_FAVORABILIDADE[kpi.favorabilidade || ''] || 'bg-slate-300'}`}
                    />
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {kpi.rotulo}
                        </span>
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${corFav}`}
                        >
                          <Icone className="w-4 h-4" aria-hidden="true" />
                        </span>
                      </div>
                      <p className="mt-1.5 text-xl font-bold text-[#0B1F3A] tabular-nums">
                        {formatarValorKpi(kpi)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                        {kpi.descricao}
                      </p>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>

          {/* Evolução mensal */}
          <section aria-label="Evolução mensal de receita, despesas e lucro">
            <Card className="border border-slate-200 shadow-sm rounded-xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                  Evolução Mensal — Receita × Despesas × Lucro
                </CardTitle>
                <CardDescription className="text-xs">
                  DRE Gerencial do exercício {selectedAno}, com ponto de equilíbrio mensal.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <GraficoEvolucaoMensal serie={dashboard.serieMensal} />
              </CardContent>
            </Card>
          </section>

          {/* Composição das despesas + comparativo entre anos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section aria-label="Composição das despesas">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Composição das Despesas
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Maiores contas de despesa do exercício {selectedAno}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoComposicaoDespesas itens={dashboard.composicaoDespesas} />
                </CardContent>
              </Card>
            </section>
            <section aria-label="Comparativo entre anos">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Comparativo entre Anos
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Receita, lucro, Ativo Total e PL por exercício (até 6 anos).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoComparativoAnos itens={dashboard.comparativoAnos} />
                </CardContent>
              </Card>
            </section>
          </div>

          {/* Ativo/PL + Ponto de Equilíbrio */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section aria-label="Evolução do Ativo Total e Patrimônio Líquido">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Ativo Total × Patrimônio Líquido
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Balanços patrimoniais consolidados por exercício.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoAtivoPL itens={dashboard.comparativoAnos} />
                </CardContent>
              </Card>
            </section>
            <section aria-label="Receita versus ponto de equilíbrio por mês">
              <Card className="border border-slate-200 shadow-sm rounded-xl h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Receita × Ponto de Equilíbrio
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Meses do exercício {selectedAno} com ponto de equilíbrio apurado.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoPontoEquilibrio serie={dashboard.serieMensal} />
                </CardContent>
              </Card>
            </section>
          </div>

          {/* Tabela-resumo mensal */}
          <section aria-label="Resumo mensal com totais" data-bloco-excel="Resumo Mensal">
            <Card className="border border-slate-200 shadow-sm rounded-xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                  Resumo Mensal do Exercício {selectedAno}
                </CardTitle>
                <CardDescription className="text-xs">
                  Receita, despesas, lucro, ponto de equilíbrio e margem líquida por mês, com totais
                  do ano.
                </CardDescription>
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
                          Mês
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
                          Lucro
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Ponto de Equilíbrio
                        </th>
                        <th
                          scope="col"
                          className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                        >
                          Margem Líquida
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dashboard.serieMensal.map((m) => {
                        const margem =
                          m.receita !== 0 ? (m.lucro / Math.abs(m.receita)) * 100 : null
                        return (
                          <tr
                            key={m.mes}
                            className={`border-b border-slate-100 ${!m.temMovimento ? 'text-slate-400' : ''}`}
                          >
                            <td className="px-2.5 py-1.5 font-medium text-slate-700">{m.rotulo}</td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {m.temMovimento ? formatBrl(m.receita) : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {m.temMovimento ? formatBrl(m.despesas) : '—'}
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right tabular-nums font-medium ${m.lucro < 0 ? 'text-red-600' : m.lucro > 0 ? 'text-emerald-700' : ''}`}
                            >
                              {m.temMovimento ? formatBrl(m.lucro) : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {m.pontoEquilibrio !== null ? formatBrl(m.pontoEquilibrio) : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {margem !== null
                                ? `${margem.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
                                : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 font-bold text-[#0B1F3A]">
                        <td className="px-2.5 py-2 border-t-2 border-slate-300">Total do Ano</td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {formatBrl(dashboard.totalReceita)}
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {formatBrl(dashboard.totalDespesas)}
                        </td>
                        <td
                          className={`px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums ${dashboard.totalLucro < 0 ? 'text-red-600' : dashboard.totalLucro > 0 ? 'text-emerald-700' : ''}`}
                        >
                          {formatBrl(dashboard.totalLucro)}
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          —
                        </td>
                        <td className="px-2.5 py-2 border-t-2 border-slate-300 text-right tabular-nums">
                          {dashboard.margemLiquidaAno !== null
                            ? `${dashboard.margemLiquidaAno.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
                            : '—'}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          </section>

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
        {dashboard.temDados && !loading && (
          <>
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
              documentId="dashboard-executivo-document"
              tituloRelatorio="Dashboard Executivo"
              nomeBaseArquivo="dashboard-executivo"
              desabilitado={loading || !dashboard.temDados}
            />
          </>
        )}
      </div>
    </div>
  )
}
