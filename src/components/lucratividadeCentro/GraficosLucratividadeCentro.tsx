import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
  PieChart,
  Pie,
  Legend,
} from 'recharts'
import type { CentroLucratividadeItem, MesLucratividade } from '@/lib/lucratividadeCentroCalculo'

function formatarCurto(v: number): string {
  const abs = Math.abs(v)
  const sinal = v < 0 ? '-' : ''
  if (abs >= 1_000_000)
    return `${sinal}${(abs / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`
  if (abs >= 1_000)
    return `${sinal}${(abs / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k`
  return `${sinal}${abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
}

function rotuloCentro(c: { nome: string; codigo?: string }): string {
  return c.codigo ? `${c.codigo} — ${c.nome}` : c.nome
}

export function GraficoRankingResultado({ centros }: { centros: CentroLucratividadeItem[] }) {
  const dados = [...centros]
    .sort((a, b) => b.resultado - a.resultado)
    .slice(0, 10)
    .map((c) => ({
      nome: rotuloCentro(c),
      resultado: Number(c.resultado.toFixed(2)),
    }))

  if (dados.length === 0) {
    return (
      <p className="text-xs text-slate-500 py-6 text-center">
        Sem resultados por centro no período.
      </p>
    )
  }

  return (
    <div
      className="h-[340px] w-full"
      role="img"
      aria-label="Ranking de resultado por centro de custo"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
          <XAxis
            type="number"
            tickFormatter={formatarCurto}
            tick={{ fontSize: 11 }}
            stroke="#94a3b8"
          />
          <YAxis
            type="category"
            dataKey="nome"
            width={170}
            tick={{ fontSize: 11 }}
            stroke="#94a3b8"
          />
          <Tooltip
            formatter={(value) => [
              Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
              'Resultado',
            ]}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          <Bar dataKey="resultado" radius={[0, 4, 4, 0]} isAnimationActive={false}>
            {dados.map((d, i) => (
              <Cell key={i} fill={d.resultado >= 0 ? '#10b981' : '#ef4444'} />
            ))}
            <LabelList
              dataKey="resultado"
              position="right"
              formatter={(v: number) => formatarCurto(v)}
              style={{ fontSize: 10, fill: '#334155' }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function GraficoComposicaoCentros({
  centros,
  tipo,
}: {
  centros: CentroLucratividadeItem[]
  tipo: 'receita' | 'despesas'
}) {
  const cores = [
    '#0ea5e9',
    '#10b981',
    '#f59e0b',
    '#8b5cf6',
    '#ef4444',
    '#14b8a6',
    '#f97316',
    '#6366f1',
    '#84cc16',
    '#ec4899',
  ]
  const dados = centros
    .filter((c) => (tipo === 'receita' ? c.receita : c.despesas) > 0)
    .sort((a, b) => (tipo === 'receita' ? b.receita - a.receita : b.despesas - a.despesas))
    .map((c, i) => ({
      nome: rotuloCentro(c),
      valor: Number((tipo === 'receita' ? c.receita : c.despesas).toFixed(2)),
      cor: cores[i % cores.length],
    }))

  if (dados.length === 0) {
    return (
      <p className="text-xs text-slate-500 py-6 text-center">
        Sem {tipo === 'receita' ? 'receitas' : 'despesas'} vinculadas a centros no período.
      </p>
    )
  }

  return (
    <div
      className="h-[340px] w-full"
      role="img"
      aria-label={`Composição de ${tipo} por centro de custo`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={dados}
            dataKey="valor"
            nameKey="nome"
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={1}
            isAnimationActive={false}
          >
            {dados.map((d, i) => (
              <Cell key={i} fill={d.cor} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value, name) => [
              Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
              name,
            ]}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          <Legend
            layout="vertical"
            align="right"
            verticalAlign="middle"
            wrapperStyle={{ fontSize: 11, maxWidth: 200 }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

export function GraficoEvolucaoCentroDetalhe({
  meses,
  receitaPorMes,
  despesasPorMes,
  rotulos,
}: {
  meses: MesLucratividade[]
  receitaPorMes: Record<string, number>
  despesasPorMes: Record<string, number>
  rotulos: Record<string, string>
}) {
  const dados = meses.map((m) => {
    const r = receitaPorMes[m.chave] || 0
    const d = despesasPorMes[m.chave] || 0
    return {
      mes: rotulos[m.chave] || m.rotulo,
      receita: r,
      despesas: d,
      resultado: Number((r - d).toFixed(2)),
    }
  })

  return (
    <div
      className="h-[300px] w-full"
      role="img"
      aria-label="Evolução mensal do resultado do centro"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 4, right: 8, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="mes" tick={{ fontSize: 11 }} stroke="#94a3b8" />
          <YAxis
            tickFormatter={formatarCurto}
            tick={{ fontSize: 11 }}
            stroke="#94a3b8"
            width={56}
          />
          <Tooltip
            formatter={(value, name) => [
              Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
              name,
            ]}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar
            dataKey="receita"
            name="Receita"
            fill="#10b981"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="despesas"
            name="Despesas"
            fill="#f59e0b"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="resultado"
            name="Resultado"
            fill="#0ea5e9"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
