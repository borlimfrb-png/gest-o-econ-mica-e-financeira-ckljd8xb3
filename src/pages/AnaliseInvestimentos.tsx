import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, Gauge, RefreshCw } from 'lucide-react'
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts'
import { HodometroGauge, type ZonaHodometro } from '@/components/HodometroGauge'
import { somarComprasCentroCusto } from '@/lib/simuladorRegimesCalculo'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import { calcularPercentualFaturamento } from '@/lib/despesasFixasCalculo'
import { calcularRegressaoLinear } from '@/lib/regressaoLinearTendencia'
import { contasService, lancamentosService, planoContasService } from '@/services/financeService'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Centros de custo analisados nesta tela. */
const CENTROS_ANALISE = ['CC-127', 'CC-128'] as const

/** Zonas do hidrômetro de percentual sobre o faturamento (mesmo semáforo das telas de despesa). */
const ZONAS_PERCENTUAL: ZonaHodometro[] = [
  { de: 0, ate: 25, cor: '#10B981', rotulo: 'Baixo' },
  { de: 25, ate: 40, cor: '#F59E0B', rotulo: 'Médio' },
  { de: 40, ate: 100, cor: '#EF4444', rotulo: 'Alto' },
]

const MESES_CURTOS = [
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

function formatBrl(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatPct(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  return `${valor.toFixed(2).replace('.', ',')}%`
}

/** Semáforo oficial das telas de despesa (<25% baixo, 25-40% médio, >40% alto). */
function statusDoPercentual(p: number | null): {
  texto: string
  tipo: 'positivo' | 'alerta' | 'critico' | 'neutro'
} {
  if (p === null || !Number.isFinite(p)) return { texto: 'Sem dados', tipo: 'neutro' }
  if (p < 25) return { texto: 'Baixo', tipo: 'positivo' }
  if (p <= 40) return { texto: 'Médio', tipo: 'alerta' }
  return { texto: 'Alto', tipo: 'critico' }
}

interface ResultadoCentro {
  codigo: string
  total: number
  quantidade: number
  serie: Array<{ mes: string; valor: number; tendencia: number }>
}

export default function AnaliseInvestimentos() {
  const { selectedEmpresaId, selectedAno } = useFilter()
  const anoAtual = new Date().getFullYear()
  const anos = [0, 1, 2, 3, 4].map((i) => anoAtual - i)

  const [ano, setAno] = useState<number>(selectedAno || anoAtual)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(false)
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planos, setPlanos] = useState<PlanoContaRecord[]>([])

  useEffect(() => {
    if (selectedAno) setAno(selectedAno)
  }, [selectedAno])

  /** Análise por empresa: grupo empresarial não é suportado nesta tela. */
  const ehGrupo = !selectedEmpresaId || selectedEmpresaId.startsWith('grupo-')

  const carregarDados = useCallback(async () => {
    if (ehGrupo) {
      setLoading(false)
      return
    }
    setLoading(true)
    setErro(false)
    try {
      const empresaFiltro = selectedEmpresaId
      const [lancs, cts, pls] = await Promise.all([
        lancamentosService.getAll({ empresaId: empresaFiltro, expandRelations: true }),
        contasService.getAll({ empresaId: empresaFiltro }),
        planoContasService.getAll({ empresaId: empresaFiltro }),
      ])
      setLancamentos(lancs)
      setContas(cts)
      setPlanos(pls)
    } catch (err) {
      console.error('Erro ao carregar dados da análise de investimentos:', err)
      setErro(true)
    } finally {
      setLoading(false)
    }
  }, [selectedEmpresaId, ehGrupo])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  // Atualização em tempo real (mesmo padrão das telas de despesas), com debounce
  useRealtimeDebounced(['lancamentos', 'contas', 'plano_contas'], () => carregarDados(), !ehGrupo)

  /**
   * Faturamento do exercício: MESMA fonte da DRE Gerencial — matriz
   * calcularDreGerencialMatriz, grupo "Receita" (como nas telas de Despesas
   * Fixas/Variáveis), jan–dez do ano selecionado.
   */
  const faturamentoAno = useMemo(() => {
    if (loading || erro || !lancamentos.length) return 0
    const meses = gerarListaMeses(ano, 1, 12)
    const matriz = calcularDreGerencialMatriz(lancamentos, contas, meses, planos, {
      tipoRelatorio: 'dre',
    })
    const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
    return grupoReceita?.totalPeriodo || 0
  }, [ano, lancamentos, contas, planos, loading, erro])

  const percentualDoFaturamento = (total: number): number | null =>
    calcularPercentualFaturamento(total, faturamentoAno)

  const resultados = useMemo<ResultadoCentro[]>(() => {
    if (loading || erro) return []
    return CENTROS_ANALISE.map((codigo) => {
      const soma = somarComprasCentroCusto({
        ano,
        lancamentos,
        contas,
        planoContas: planos,
        centros: [],
        codigoCentro: codigo,
      })
      const valoresMes = Array.from({ length: 12 }, (_, i) => {
        const chave = `${ano}-${String(i + 1).padStart(2, '0')}`
        const doMes = lancamentos.filter((l) => l.data?.slice(0, 7) === chave)
        const r = somarComprasCentroCusto({
          ano,
          lancamentos: doMes,
          contas,
          planoContas: planos,
          centros: [],
          codigoCentro: codigo,
        })
        return r.total
      })
      // Tendência: regressão linear reaproveitada (mesma de SecaoAnaliseAnual, v0.0.448)
      const regressao = calcularRegressaoLinear(valoresMes.map((valor, i) => ({ ano: i, valor })))
      return {
        codigo,
        total: soma.total,
        quantidade: soma.quantidade,
        serie: valoresMes.map((valor, i) => ({
          mes: MESES_CURTOS[i],
          valor,
          tendencia: regressao.pontosRegressao[i]?.valorAjustado ?? valor,
        })),
      }
    })
  }, [ano, lancamentos, contas, planos, loading, erro])

  const semLancamentos = !loading && !erro && resultados.every((r) => r.quantidade === 0)

  return (
    <div className="space-y-6 p-4 md:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Análise dos Investimentos</h1>
        <p className="text-sm text-muted-foreground">
          Valores gastos nos centros de custo CC-127 e CC-128 no período selecionado, com percentual
          sobre o faturamento.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1">
          <Label htmlFor="ano-investimentos">Ano</Label>
          <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
            <SelectTrigger id="ano-investimentos" className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {anos.map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {ehGrupo && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Selecione uma empresa no filtro do topo para ver a análise dos investimentos.
        </div>
      )}

      {erro && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4"
        >
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
            Não foi possível carregar os dados. Tente novamente.
          </div>
          <Button variant="outline" size="sm" onClick={() => carregarDados()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
        </div>
      )}

      {!loading && !erro && faturamentoAno <= 0 && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Faturamento de {ano} não encontrado na DRE. Os percentuais aparecem como —.
        </div>
      )}

      {semLancamentos && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          Sem lançamentos nos centros CC-127 e CC-128 em {ano}. Os valores aparecem como —.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {CENTROS_ANALISE.map((codigo) => {
          const r = resultados.find((x) => x.codigo === codigo)
          const temDados = Boolean(r && r.quantidade > 0)
          const percentual = r && temDados ? percentualDoFaturamento(r.total) : null
          return (
            <Card key={codigo}>
              <CardHeader>
                <CardTitle className="text-base">Centro de custo {codigo}</CardTitle>
                <CardDescription>Valor gasto em {ano}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-2xl font-semibold tabular-nums">
                  {loading ? '…' : temDados && r ? formatBrl(r.total) : '—'}
                </p>
                <p className="text-sm text-muted-foreground">
                  Percentual sobre o faturamento: {loading ? '…' : formatPct(percentual)}
                </p>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {CENTROS_ANALISE.map((codigo) => {
          const r = resultados.find((x) => x.codigo === codigo)
          const temDados = Boolean(r && r.quantidade > 0)
          const percentual = r && temDados ? percentualDoFaturamento(r.total) : null
          return (
            <Card key={`hidrometro-${codigo}`}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Gauge className="h-4 w-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                  Hidrômetro — {codigo}
                </CardTitle>
                <CardDescription>
                  Percentual do faturamento de {ano} gasto no centro
                </CardDescription>
              </CardHeader>
              <CardContent>
                <HodometroGauge
                  valor={percentual}
                  min={0}
                  max={100}
                  titulo={codigo}
                  subtitulo={`Sobre o faturamento de ${ano}`}
                  unidade="%"
                  formatarValor={(v) => formatPct(v)}
                  zonas={ZONAS_PERCENTUAL}
                  statusTexto={statusDoPercentual(percentual).texto}
                  statusTipo={statusDoPercentual(percentual).tipo}
                  metaTexto="Semáforo: <25% baixo · 25-40% médio · >40% alto"
                />
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {CENTROS_ANALISE.map((codigo) => {
          const r = resultados.find((x) => x.codigo === codigo)
          const temDados = Boolean(r && r.quantidade > 0)
          return (
            <Card key={`grafico-${codigo}`}>
              <CardHeader>
                <CardTitle className="text-base">Evolução mensal — {codigo}</CardTitle>
                <CardDescription>
                  Barras por mês com linha de tendência (regressão linear)
                </CardDescription>
              </CardHeader>
              <CardContent>
                {temDados && r ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={r.serie}
                        margin={{ top: 8, right: 16, bottom: 0, left: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="mes"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          tickLine={false}
                        />
                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                        <RechartsTooltip
                          formatter={(value: number | string, name: string) => [
                            formatBrl(Number(value)),
                            name === 'tendencia' ? 'Tendência' : name,
                          ]}
                          contentStyle={{
                            borderRadius: 12,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="valor"
                          name="Gasto do Mês"
                          fill="#144272"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={48}
                        />
                        <Line
                          type="linear"
                          dataKey="tendencia"
                          name="Tendência"
                          stroke="#F59E0B"
                          strokeWidth={2.5}
                          strokeDasharray="6 3"
                          dot={false}
                          activeDot={{ r: 4 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
