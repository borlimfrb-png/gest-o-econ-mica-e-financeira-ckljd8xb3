import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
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
import { AlertTriangle, RefreshCw } from 'lucide-react'
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts'
import { somarComprasCentroCusto } from '@/lib/simuladorRegimesCalculo'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Centros de custo analisados nesta tela. */
const CENTROS_ANALISE = ['CC-127', 'CC-128'] as const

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

/** Regressão linear simples (mínimos quadrados) sobre a série mensal. */
function linhaTendencia(valores: number[]): number[] {
  const n = valores.length
  if (n === 0) return []
  const mx = (n - 1) / 2
  const my = valores.reduce((acc, v) => acc + v, 0) / n
  let num = 0
  let den = 0
  valores.forEach((v, i) => {
    num += (i - mx) * (v - my)
    den += (i - mx) * (i - mx)
  })
  const b = den === 0 ? 0 : num / den
  const a = my - b * mx
  return valores.map((_, i) => Number((a + b * i).toFixed(2)))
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

  const carregarDados = useCallback(async () => {
    setLoading(true)
    setErro(false)
    try {
      const empresaFiltro =
        selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-') ? selectedEmpresaId : undefined
      const [lancs, cts, pls] = await Promise.all([
        lancamentosService.getAll(
          empresaFiltro
            ? { empresaId: empresaFiltro, expandRelations: true }
            : { expandRelations: true },
        ),
        contasService.getAll(empresaFiltro ? { empresaId: empresaFiltro } : undefined),
        planoContasService.getAll(empresaFiltro ? { empresaId: empresaFiltro } : undefined),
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
  }, [selectedEmpresaId])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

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
      const tend = linhaTendencia(valoresMes)
      return {
        codigo,
        total: soma.total,
        quantidade: soma.quantidade,
        serie: valoresMes.map((valor, i) => ({ mes: MESES_CURTOS[i], valor, tendencia: tend[i] })),
      }
    })
  }, [ano, lancamentos, contas, planos, loading, erro])

  const semLancamentos = !loading && !erro && resultados.every((r) => r.quantidade === 0)

  return (
    <div className="space-y-6 p-4 md:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Análise dos Investimentos</h1>
        <p className="text-sm text-muted-foreground">
          Valores gastos nos centros de custo CC-127 e CC-128 no período selecionado.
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

      {erro && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4"
        >
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
            Não foi possível carregar os lançamentos. Tente novamente.
          </div>
          <Button variant="outline" size="sm" onClick={() => carregarDados()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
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
                  Percentual sobre o faturamento: —
                  <span className="block text-xs">
                    O faturamento do período ainda não é lido nesta tela.
                  </span>
                </p>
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
                      <ComposedChart data={r.serie}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="mes" />
                        <YAxis />
                        <RechartsTooltip formatter={(value: number) => formatBrl(Number(value))} />
                        <Bar dataKey="valor" name="Gasto" fill="#2563eb" />
                        <Line
                          type="linear"
                          dataKey="tendencia"
                          name="Tendência"
                          stroke="#d97706"
                          dot={false}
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
