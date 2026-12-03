import { useMemo } from 'react'
import {
  Bar,
  ComposedChart,
  CartesianGrid,
  Line,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { cn } from '@/lib/utils'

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

export interface SerieMesInvestimento {
  mes: string
  investido: number
  faturamento: number
  percentual: number | null
}

export interface DadoImpactoFluxoMes {
  mes: string
  /** Resultado do mês (Lucro/Prejuízo) conforme a DRE Gerencial — fluxo real. */
  comInvestimentos: number
  /** Resultado do mês somando de volta o gasto dos centros (fluxo sem investir). */
  semInvestimentos: number
  /** Gasto dos centros de custo no mês. */
  investido: number
  /** Impacto no fluxo (negativo quando investe). */
  impacto: number
}

const CORES = {
  investido: '#144272',
  faturamento: '#10B981',
  comInvestimentos: '#144272',
  semInvestimentos: '#F59E0B',
}

interface PropsSerie {
  ano: number
  serie: SerieMesInvestimento[]
}

/** Visão mês a mês: investido nos centros versus faturamento do mês. */
export function SecaoInvestimentoMesAMes({ ano, serie }: PropsSerie) {
  const temDados = serie.some((s) => s.investido > 0 || s.faturamento > 0)
  const totais = useMemo(
    () =>
      serie.reduce(
        (acc, s) => ({
          investido: acc.investido + s.investido,
          faturamento: acc.faturamento + s.faturamento,
        }),
        { investido: 0, faturamento: 0 },
      ),
    [serie],
  )
  const percentualAno =
    totais.faturamento > 0 ? (totais.investido / totais.faturamento) * 100 : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Investimento mês a mês × Faturamento</CardTitle>
        <CardDescription>
          Valor investido nos centros de custo comparado ao faturamento de cada mês de {ano}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!temDados ? (
          <p className="text-sm text-muted-foreground">—</p>
        ) : (
          <>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={serie} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
                    }
                  />
                  <RechartsTooltip
                    formatter={(value: number | string, name: string) => [
                      formatBrl(Number(value)),
                      name === 'investido'
                        ? 'Investido no mês'
                        : name === 'faturamento'
                          ? 'Faturamento do mês'
                          : name,
                    ]}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="investido"
                    name="Investido no mês"
                    fill={CORES.investido}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  />
                  <Line
                    type="monotone"
                    dataKey="faturamento"
                    name="Faturamento do mês"
                    stroke={CORES.faturamento}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mês</TableHead>
                    <TableHead className="text-right">Investido</TableHead>
                    <TableHead className="text-right">Faturamento</TableHead>
                    <TableHead className="text-right">% investido/faturamento</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {serie.map((s) => (
                    <TableRow key={s.mes}>
                      <TableCell className="font-medium">{s.mes}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.investido > 0 ? formatBrl(s.investido) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.faturamento > 0 ? formatBrl(s.faturamento) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPct(s.percentual)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50 font-semibold">
                    <TableCell>Total {ano}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBrl(totais.investido)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBrl(totais.faturamento)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPct(percentualAno)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

interface PropsImpacto {
  ano: number
  meses: DadoImpactoFluxoMes[]
}

/** Impacto dos investimentos no Fluxo de Caixa (DRE Gerencial). */
export function SecaoImpactoFluxoCaixa({ ano, meses }: PropsImpacto) {
  const temDados = meses.some((m) => m.investido > 0)
  const graficoData = useMemo(
    () =>
      meses.map((m) => ({
        mes: m.mes,
        comInvestimentos: m.comInvestimentos,
        semInvestimentos: m.semInvestimentos,
        impacto: m.impacto,
      })),
    [meses],
  )
  const totais = useMemo(
    () =>
      meses.reduce(
        (acc, m) => ({
          com: acc.com + m.comInvestimentos,
          sem: acc.sem + m.semInvestimentos,
          investido: acc.investido + m.investido,
        }),
        { com: 0, sem: 0, investido: 0 },
      ),
    [meses],
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Impacto no Fluxo de Caixa (DRE Gerencial)</CardTitle>
        <CardDescription>
          Resultado do mês (Lucro/Prejuízo) com e sem os investimentos deduzidos — a diferença é o
          efeito dos centros de custo sobre o caixa em {ano}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!temDados ? (
          <p className="text-sm text-muted-foreground">—</p>
        ) : (
          <>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={graficoData}
                  margin={{ top: 8, right: 16, bottom: 0, left: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
                    }
                  />
                  <RechartsTooltip
                    formatter={(value: number | string, name: string) => [
                      formatBrl(Number(value)),
                      name === 'comInvestimentos'
                        ? 'Fluxo com investimentos'
                        : name === 'semInvestimentos'
                          ? 'Fluxo sem investimentos'
                          : 'Impacto',
                    ]}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="comInvestimentos"
                    name="Fluxo com investimentos"
                    fill={CORES.comInvestimentos}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  />
                  <Line
                    type="monotone"
                    dataKey="semInvestimentos"
                    name="Fluxo sem investimentos"
                    stroke={CORES.semInvestimentos}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mês</TableHead>
                    <TableHead className="text-right">Investido</TableHead>
                    <TableHead className="text-right">Fluxo com investimentos</TableHead>
                    <TableHead className="text-right">Fluxo sem investimentos</TableHead>
                    <TableHead className="text-right">Impacto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {meses.map((m) => (
                    <TableRow key={m.mes}>
                      <TableCell className="font-medium">{m.mes}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {m.investido > 0 ? formatBrl(m.investido) : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatBrl(m.comInvestimentos)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatBrl(m.semInvestimentos)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'text-right tabular-nums',
                          m.impacto < 0
                            ? 'text-red-600 dark:text-red-400'
                            : m.impacto > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-muted-foreground',
                        )}
                      >
                        <span className="inline-flex items-center gap-1">
                          {m.impacto < 0 ? (
                            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : m.impacto > 0 ? (
                            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : null}
                          {m.impacto !== 0 ? formatBrl(m.impacto) : '—'}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50 font-semibold">
                    <TableCell>Total {ano}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBrl(totais.investido)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBrl(totais.com)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatBrl(totais.sem)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right tabular-nums',
                        totais.com - totais.sem < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400',
                      )}
                    >
                      {formatBrl(totais.com - totais.sem)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              O fluxo "sem investimentos" soma de volta o gasto dos centros de custo ao resultado do
              mês — mostra como o caixa ficaria sem esses investimentos.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
