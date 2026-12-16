import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts'
import type {
  DashboardExecutivoResultado,
  MesSerieDashboard,
  ComposicaoDespesaItem,
  ComparativoAnoItem,
} from '@/lib/dashboardExecutivoCalculo'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'

/**
 * Gráficos Recharts do Dashboard Executivo — puro visual: recebe as séries
 * prontas da lib dashboardExecutivoCalculo e não recalcula nada.
 */

const PALETA = [
  '#2563EB',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#F97316',
  '#64748B',
]

function formatBrlCompacto(val: number): string {
  const abs = Math.abs(val)
  if (abs >= 1_000_000) return `R$ ${(val / 1_000_000).toFixed(1).replace('.', ',')}M`
  if (abs >= 1_000) return `R$ ${(val / 1_000).toFixed(0)}k`
  return `R$ ${val.toFixed(0)}`
}

const tooltipStyle = {
  contentStyle: {
    borderRadius: 8,
    border: '1px solid #e2e8f0',
    fontSize: 12,
    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
  },
  formatter: (v: number | string) => formatBrlCompacto(Number(v)),
} as const

export function GraficoEvolucaoMensal({ serie }: { serie: MesSerieDashboard[] }) {
  const comMovimento = serie.filter((m) => m.temMovimento)
  if (comMovimento.length === 0) {
    return (
      <p className="text-sm text-slate-500 text-center py-10" role="status">
        Sem lançamentos no exercício selecionado.
      </p>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={comMovimento} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatBrlCompacto} width={64} />
        <RechartsTooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="receita" name="Receita" fill="#2563EB" radius={[3, 3, 0, 0]} />
        <Bar dataKey="despesas" name="Despesas" fill="#F97316" radius={[3, 3, 0, 0]} />
        <Line
          type="monotone"
          dataKey="lucro"
          name="Lucro"
          stroke="#10B981"
          strokeWidth={2}
          dot={{ r: 2 }}
        />
        <Line
          type="monotone"
          dataKey="pontoEquilibrio"
          name="Ponto de Equilíbrio"
          stroke="#8B5CF6"
          strokeDasharray="6 4"
          strokeWidth={2}
          dot={false}
          connectNulls
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function GraficoComposicaoDespesas({ itens }: { itens: ComposicaoDespesaItem[] }) {
  const total = itens.reduce((s, i) => s + i.valor, 0)
  if (total <= 0) {
    return (
      <p className="text-sm text-slate-500 text-center py-10" role="status">
        Sem despesas no exercício selecionado.
      </p>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={300}>
      <PieChart>
        <Pie
          data={itens}
          dataKey="valor"
          nameKey="nome"
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          aria-label="Composição das despesas do exercício"
        >
          {itens.map((item, i) => (
            <Cell key={item.nome} fill={PALETA[i % PALETA.length]} />
          ))}
        </Pie>
        <RechartsTooltip
          contentStyle={tooltipStyle.contentStyle}
          formatter={(v: number | string, n: string) => [
            `${formatBrlCompacto(Number(v))} (${total > 0 ? ((Number(v) / total) * 100).toFixed(1).replace('.', ',') : '0'}%)`,
            n,
          ]}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function GraficoComparativoAnos({ itens }: { itens: ComparativoAnoItem[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={itens} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="ano" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatBrlCompacto} width={64} />
        <RechartsTooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="receita" name="Receita" fill="#2563EB" radius={[3, 3, 0, 0]} />
        <Bar dataKey="lucro" name="Lucro" fill="#10B981" radius={[3, 3, 0, 0]} />
        <Line
          type="monotone"
          dataKey="ativoTotal"
          name="Ativo Total"
          stroke="#F59E0B"
          strokeWidth={2}
          dot={{ r: 2 }}
          connectNulls
        />
        <Line
          type="monotone"
          dataKey="patrimonioLiquido"
          name="Patrimônio Líquido"
          stroke="#8B5CF6"
          strokeWidth={2}
          dot={{ r: 2 }}
          connectNulls
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function GraficoAtivoPL({ itens }: { itens: ComparativoAnoItem[] }) {
  const comBalanço = itens.filter((i) => i.ativoTotal !== null || i.patrimonioLiquido !== null)
  if (comBalanço.length === 0) {
    return (
      <p className="text-sm text-slate-500 text-center py-10" role="status">
        Sem balanços patrimoniais registrados nos anos disponíveis.
      </p>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={comBalanço} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="ano" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatBrlCompacto} width={64} />
        <RechartsTooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area
          type="monotone"
          dataKey="ativoTotal"
          name="Ativo Total"
          stroke="#2563EB"
          fill="#2563EB"
          fillOpacity={0.15}
          strokeWidth={2}
          connectNulls
        />
        <Area
          type="monotone"
          dataKey="patrimonioLiquido"
          name="Patrimônio Líquido"
          stroke="#10B981"
          fill="#10B981"
          fillOpacity={0.15}
          strokeWidth={2}
          connectNulls
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function GraficoPontoEquilibrio({ serie }: { serie: MesSerieDashboard[] }) {
  const comPe = serie.filter((m) => m.pontoEquilibrio !== null)
  if (comPe.length === 0) {
    return (
      <p className="text-sm text-slate-500 text-center py-10" role="status">
        Ponto de equilíbrio indisponível para o exercício.
      </p>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={comPe} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatBrlCompacto} width={64} />
        <RechartsTooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="receita" name="Receita" fill="#2563EB" radius={[3, 3, 0, 0]} />
        <Bar
          dataKey="pontoEquilibrio"
          name="Ponto de Equilíbrio"
          fill="#8B5CF6"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}

function BlocoGrafico({
  titulo,
  descricao,
  children,
}: {
  titulo: string
  descricao: string
  children: React.ReactNode
}) {
  return (
    <Card className="border-slate-200 shadow-xs">
      <CardHeader className="py-3 px-4 border-b border-slate-100 bg-slate-50/50">
        <CardTitle className="text-sm font-bold text-[#0B1F3A]">{titulo}</CardTitle>
        <CardDescription className="text-xs">{descricao}</CardDescription>
      </CardHeader>
      <CardContent className="pt-4 px-4 pb-3">{children}</CardContent>
    </Card>
  )
}

/** Grid de gráficos do dashboard — consome o resultado pronto da lib de cálculo. */
export function GraficosDashboardExecutivo({
  resultado,
  ano,
}: {
  resultado: DashboardExecutivoResultado
  ano: number
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <BlocoGrafico
        titulo={`Evolução Mensal ${ano}`}
        descricao="Receita, despesas, lucro/prejuízo e ponto de equilíbrio por mês"
      >
        <GraficoEvolucaoMensal serie={resultado.serieMensal} />
      </BlocoGrafico>

      <BlocoGrafico
        titulo={`Composição das Despesas ${ano}`}
        descricao="Principais contas de despesa do exercício (top 6 + outras)"
      >
        <GraficoComposicaoDespesas itens={resultado.composicaoDespesas} />
      </BlocoGrafico>

      <BlocoGrafico
        titulo="Comparativo entre Anos"
        descricao="Receita e lucro por exercício, com Ativo Total e Patrimônio Líquido"
      >
        <GraficoComparativoAnos itens={resultado.comparativoAnos} />
      </BlocoGrafico>

      <BlocoGrafico
        titulo="Ativo x Patrimônio Líquido"
        descricao="Evolução patrimonial nos anos com balanço registrado"
      >
        <GraficoAtivoPL itens={resultado.comparativoAnos} />
      </BlocoGrafico>

      <BlocoGrafico
        titulo={`Ponto de Equilíbrio ${ano}`}
        descricao="Receita mensal frente ao ponto de equilíbrio calculado"
      >
        <GraficoPontoEquilibrio serie={resultado.serieMensal} />
      </BlocoGrafico>
    </div>
  )
}
