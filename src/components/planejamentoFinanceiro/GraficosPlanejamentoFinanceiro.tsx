import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import type { MesProjetado } from '@/lib/planejamentoFinanceiroCalculo'
import type { ComparativoResultado } from '@/lib/planejamentoFinanceiroComparativo'

const fmtCompacto = (v: number) => {
  const abs = Math.abs(v)
  if (abs >= 1_000_000)
    return `${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`
  if (abs >= 1_000) return `${(v / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k`
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

function tooltipFormatter(valor: number | string): string {
  const n = typeof valor === 'number' ? valor : Number(valor)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

interface PropsGraficos {
  meses: MesProjetado[]
}

/** Receita vs Despesas vs Resultado + linha de caixa acumulado (12 meses). */
export function GraficoProjecaoMensal({ meses }: PropsGraficos) {
  const dados = meses.map((m) => ({
    mes: m.label,
    Receita: Number(m.receita.toFixed(2)),
    Despesas: Number((m.despesasFixas + m.despesasVariaveis + m.investimentos).toFixed(2)),
    Resultado: Number(m.resultado.toFixed(2)),
    'Caixa acumulado': Number(m.caixaAcumulado.toFixed(2)),
  }))

  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Gráfico de receita, despesas, resultado e caixa acumulado projetados por mês"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={fmtCompacto} tick={{ fontSize: 11 }} width={52} />
          <Tooltip formatter={(v) => tooltipFormatter(v as number)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            type="monotone"
            dataKey="Receita"
            fill="#93c5fd"
            stroke="#2563eb"
            fillOpacity={0.35}
          />
          <Bar dataKey="Despesas" fill="#fca5a5" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Resultado" fill="#6ee7b7" radius={[3, 3, 0, 0]} />
          <Line
            type="monotone"
            dataKey="Caixa acumulado"
            stroke="#7c3aed"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

const CORES_ROSCA = ['#2563eb', '#f59e0b', '#ef4444', '#7c3aed', '#10b981', '#64748b']

/** Rosca de composição das despesas projetadas (fixas, variáveis, investimentos). */
export function GraficoComposicaoDespesas({ meses }: PropsGraficos) {
  const fixas = meses.reduce((s, m) => s + m.despesasFixas, 0)
  const variaveis = meses.reduce((s, m) => s + m.despesasVariaveis, 0)
  const investimentos = meses.reduce((s, m) => s + m.investimentos, 0)

  const dados = [
    { nome: 'Despesas fixas', valor: fixas },
    { nome: 'Despesas variáveis', valor: variaveis },
    { nome: 'Investimentos', valor: investimentos },
  ].filter((d) => d.valor > 0)

  if (dados.length === 0) {
    return (
      <div className="h-72 w-full flex items-center justify-center text-sm text-slate-400">
        Sem despesas projetadas
      </div>
    )
  }

  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Gráfico de composição das despesas projetadas"
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={dados}
            dataKey="valor"
            nameKey="nome"
            innerRadius="55%"
            outerRadius="85%"
            paddingAngle={2}
          >
            {dados.map((_, i) => (
              <Cell key={i} fill={CORES_ROSCA[i % CORES_ROSCA.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v) => tooltipFormatter(v as number)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * Comparativo Planejado × Realizado: barras agrupadas por mês (receita e
 * resultado) no padrão visual dos gráficos da tela. Meses sem realizado
 * simplesmente não têm barra do lado "realizado".
 */
export function GraficoComparativoPlanejadoRealizado({
  comparativo,
}: {
  comparativo: ComparativoResultado
}) {
  const dados = comparativo.meses.map((m) => ({
    mes: m.label,
    'Receita planejada': Number(m.planejado.receita.toFixed(2)),
    'Receita realizada':
      m.realizado.receita === null ? undefined : Number(m.realizado.receita.toFixed(2)),
    'Resultado planejado': Number(m.planejado.resultado.toFixed(2)),
    'Resultado realizado':
      m.realizado.resultado === null ? undefined : Number(m.realizado.resultado.toFixed(2)),
  }))

  return (
    <div
      className="h-72 w-full"
      role="img"
      aria-label="Gráfico de barras comparando planejado e realizado por mês"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={fmtCompacto} tick={{ fontSize: 11 }} width={52} />
          <Tooltip formatter={(v) => tooltipFormatter(v as number)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            type="monotone"
            dataKey="Receita planejada"
            fill="#93c5fd"
            stroke="#2563eb"
            fillOpacity={0.2}
          />
          <Bar dataKey="Receita realizada" fill="#2563eb" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Resultado planejado" fill="#a7f3d0" radius={[3, 3, 0, 0]} />
          <Bar dataKey="Resultado realizado" fill="#059669" radius={[3, 3, 0, 0]} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
