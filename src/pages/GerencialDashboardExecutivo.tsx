import React, { useState, useEffect, useMemo } from 'react'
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
import { GraficosDashboardExecutivo } from '@/components/dashboardExecutivo/GraficosDashboardExecutivo'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { LayoutDashboard, Printer, RefreshCw } from 'lucide-react'

function formatBrl(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return 'R$ 0,00'
  return val.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatPercentual(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—'
  return `${val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
}

function formatMultiplo(val: number | undefined | null): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—'
  return `${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`
}

const COR_FAVORABILIDADE: Record<string, string> = {
  bom: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  medio: 'bg-amber-100 text-amber-800 border-amber-200',
  ruim: 'bg-red-100 text-red-800 border-red-200',
}

const ROTULO_FAVORABILIDADE: Record<string, string> = {
  bom: 'Favorável',
  medio: 'Atenção',
  ruim: 'Crítico',
}

function valorKpi(kpi: DashboardExecutivoResultado['kpis'][number]): string {
  if (kpi.valor === null || kpi.valor === undefined || !Number.isFinite(kpi.valor)) return '—'
  if (kpi.formato === 'moeda') return formatBrl(kpi.valor)
  if (kpi.formato === 'percentual') return formatPercentual(kpi.valor)
  return formatMultiplo(kpi.valor)
}

export default function GerencialDashboardExecutivo() {
  const { toast } = useToast()
  const {
    selectedEmpresaId,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
    empresasIdsAtivas,
  } = useFilter()

  const [loading, setLoading] = useState(true)
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])

  // Carregar dados respeitando empresa ativa OU grupo de empresas (soma das empresas ativas)
  const carregarDados = async () => {
    try {
      setLoading(true)

      let lancsPromise: Promise<LancamentoRecord[]>
      let contasPromise: Promise<ContaRecord[]>
      let planosPromise: Promise<PlanoContaRecord[]>

      if (isGrupoAtivo && empresasIdsAtivas.length > 0) {
        // Grupo: soma as empresas ativas via filtro no servidor (nunca 'grupo-XXX' em lancamentos)
        lancsPromise = lancamentosService.getAll({
          empresasIds: empresasIdsAtivas,
          expandRelations: true,
        })
        contasPromise = contasService.getAll({ empresasIds: empresasIdsAtivas })
        planosPromise = planoContasService.getAll({ empresasIds: empresasIdsAtivas })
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

      // Balanços/DRE formal: getByEmpresa consolida 'grupo-XXX' nativamente
      const chaveConsolidacao =
        isGrupoAtivo && grupoAtivo
          ? selectedEmpresaId
          : selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
            ? selectedEmpresaId
            : null
      const balancosPromise: Promise<BalancoRecord[]> = chaveConsolidacao
        ? balancosService.getByEmpresa(chaveConsolidacao)
        : Promise.resolve([])
      const dresPromise: Promise<DreRecord[]> = chaveConsolidacao
        ? dreService.getByEmpresa(chaveConsolidacao)
        : Promise.resolve([])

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
        description: 'Não foi possível carregar os lançamentos para o dashboard.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEmpresaId, isGrupoAtivo, grupoAtivo, empresasIdsAtivas])

  // Realtime
  useRealtime<LancamentoRecord>('lancamentos', () => carregarDados())
  useRealtime<ContaRecord>('contas', () => carregarDados())
  useRealtime<PlanoContaRecord>('plano_contas', () => carregarDados())

  useEffect(() => {
    const handleRecarregar = () => carregarDados()
    window.addEventListener('dre-contas-atualizado', handleRecarregar)
    window.addEventListener('dre-contas-atualizadas', handleRecarregar)
    return () => {
      window.removeEventListener('dre-contas-atualizado', handleRecarregar)
      window.removeEventListener('dre-contas-atualizadas', handleRecarregar)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const resultado = useMemo(
    () =>
      calcularDashboardExecutivo({
        lancamentos,
        contas,
        planoContas,
        balancos,
        dres,
        ano: selectedAno,
      }),
    [lancamentos, contas, planoContas, balancos, dres, selectedAno],
  )

  const nomeContexto =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa
        ? selectedEmpresa.nome
        : 'Todas as empresas (Consolidado)'

  const handleImprimir = () => {
    window.print()
  }

  const totalsLinha = {
    receita: resultado.totalReceita,
    despesas: resultado.totalDespesas,
    lucro: resultado.totalLucro,
  }

  return (
    <div className="space-y-4 animate-fadeIn pb-8 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />
      <div id="dashboard-executivo-document" className="impressao-pagina-shell space-y-4">
        {/* Cabeçalho */}
        <div className="rounded-xl bg-linear-to-r from-[#0B1F3A] to-[#12355F] text-white px-4 sm:px-6 py-4 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold leading-tight">Dashboard Executivo</h1>
                <p className="text-xs text-blue-100/80 mt-0.5">
                  {nomeContexto} · Exercício {selectedAno} · KPIs, evolução mensal e ponto de
                  equilíbrio
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleImprimir}
                className="h-8 px-2.5 text-xs bg-white/10 hover:bg-white/20 text-white border-white/30 gap-1.5"
                title="Imprimir ou salvar em PDF"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Imprimir / Salvar PDF</span>
                <span className="lg:hidden" aria-hidden="true">
                  PDF
                </span>
              </Button>
              <ControleOrientacaoImpressao />
              <BotaoExportarExcel
                documentId="dashboard-executivo-document"
                tituloRelatorio="Dashboard Executivo"
                nomeBaseArquivo="dashboard-executivo"
                desabilitado={loading || !resultado.temDados}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => carregarDados()}
                disabled={loading}
                className="h-8 px-2.5 text-xs bg-white/10 hover:bg-white/20 text-white border-white/30 gap-1.5"
                title="Recarregar dados"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="sr-only">Recarregar dados</span>
              </Button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16" role="status">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="sr-only">Carregando dados do dashboard…</span>
          </div>
        ) : !resultado.temDados ? (
          <EstadoVazioClienteCard empresaNome={nomeContexto} ano={selectedAno} />
        ) : (
          <>
            {/* KPIs */}
            <section aria-label="Indicadores-chave do exercício">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {resultado.kpis.map((kpi) => (
                  <Card key={kpi.id} className="border-slate-200 shadow-xs">
                    <CardContent className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {kpi.rotulo}
                        </p>
                        {kpi.favorabilidade && (
                          <Badge
                            className={`text-[10px] px-1.5 py-0 border ${COR_FAVORABILIDADE[kpi.favorabilidade]}`}
                          >
                            {ROTULO_FAVORABILIDADE[kpi.favorabilidade]}
                          </Badge>
                        )}
                      </div>
                      <p
                        className="text-lg font-bold text-[#0B1F3A] tabular-nums truncate"
                        title={valorKpi(kpi)}
                      >
                        {valorKpi(kpi)}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug">{kpi.descricao}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>

            {/* Gráficos */}
            <GraficosDashboardExecutivo resultado={resultado} ano={selectedAno} />

            {/* Tabela-resumo mensal */}
            <section aria-label="Resumo Mensal" className="space-y-2">
              <h2 className="text-sm font-bold text-[#0B1F3A]">Resumo Mensal do Exercício</h2>
              <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600">
                      <th scope="col" className="px-3 py-2 text-left font-semibold">
                        Mês
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Receita
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Despesas
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Lucro / Prejuízo
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Ponto de Equilíbrio
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Margem
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.serieMensal.map((m) => (
                      <tr
                        key={m.mes}
                        className={`border-t border-slate-100 ${m.temMovimento ? '' : 'text-slate-400'}`}
                      >
                        <td className="px-3 py-1.5 font-medium">{m.rotulo}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {formatBrl(m.receita)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {formatBrl(m.despesas)}
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right tabular-nums font-medium ${m.lucro < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                        >
                          {formatBrl(m.lucro)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {m.pontoEquilibrio === null ? '—' : formatBrl(m.pontoEquilibrio)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {m.receita !== 0
                            ? formatPercentual((m.lucro / Math.abs(m.receita)) * 100)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold text-[#0B1F3A]">
                      <td className="px-3 py-2">Total do Exercício</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatBrl(totalsLinha.receita)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatBrl(totalsLinha.despesas)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right tabular-nums ${totalsLinha.lucro < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                      >
                        {formatBrl(totalsLinha.lucro)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {resultado.kpis.find((k) => k.id === 'ponto-equilibrio')?.valor != null
                          ? formatBrl(
                              resultado.kpis.find((k) => k.id === 'ponto-equilibrio')!
                                .valor as number,
                            )
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatPercentual(resultado.margemLiquidaAno)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* Comparativo entre anos (tabela) */}
            <section aria-label="Comparativo entre Anos" className="space-y-2">
              <h2 className="text-sm font-bold text-[#0B1F3A]">Comparativo entre Anos</h2>
              <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600">
                      <th scope="col" className="px-3 py-2 text-left font-semibold">
                        Ano
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Receita
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Lucro / Prejuízo
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Ativo Total
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Patrimônio Líquido
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Margem
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.comparativoAnos.map((c) => (
                      <tr key={c.ano} className="border-t border-slate-100">
                        <td className="px-3 py-1.5 font-medium">{c.ano}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {formatBrl(c.receita)}
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right tabular-nums ${c.lucro < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                        >
                          {formatBrl(c.lucro)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {c.ativoTotal === null ? '—' : formatBrl(c.ativoTotal)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {c.patrimonioLiquido === null ? '—' : formatBrl(c.patrimonioLiquido)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {c.receita !== 0
                            ? formatPercentual((c.lucro / Math.abs(c.receita)) * 100)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <DocumentPrintFooter />
          </>
        )}
      </div>
    </div>
  )
}
