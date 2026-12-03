import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ResultadoCalculoVeiculo } from '@/lib/formacaoPrecoTransportesCalculo'

const fmtBrl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

interface Props {
  resultados: ResultadoCalculoVeiculo[]
}

export interface ParcelaGrafico {
  veiculo: string
  'Custo fixo/km': number
  'Custo variável/km': number
  'Custo financeiro do prazo': number
  Impostos: number
  Margem: number
}

const CORES = ['#2563eb', '#0891b2', '#f59e0b', '#dc2626', '#16a34a']

export function montarDadosGrafico(resultados: ResultadoCalculoVeiculo[]): ParcelaGrafico[] {
  return resultados.map((r) => ({
    veiculo: r.veiculo.placa,
    'Custo fixo/km': r.decomposicao.custoFixoKm,
    'Custo variável/km': r.decomposicao.custoVariavelKm,
    'Custo financeiro do prazo': r.decomposicao.custoFinanceiroPrazoKm,
    Impostos: r.decomposicao.impostos,
    Margem: r.decomposicao.margem,
  }))
}

export default function GraficoDecomposicaoPrecoKm({ resultados }: Props) {
  const dados = useMemo(() => montarDadosGrafico(resultados), [resultados])

  if (dados.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        Sem dados — cadastre veículos para visualizar a decomposição do preço do km.
      </div>
    )
  }

  return (
    <div
      className="h-80 w-full"
      role="img"
      aria-label="Gráfico de barras da decomposição do preço do quilômetro por veículo"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="veiculo" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis
            fontSize={12}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => fmtBrl(Number(v))}
            width={80}
          />
          <Tooltip formatter={(v) => fmtBrl(Number(v))} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Custo fixo/km" stackId="a" fill={CORES[0]} />
          <Bar dataKey="Custo variável/km" stackId="a" fill={CORES[1]} />
          <Bar dataKey="Custo financeiro do prazo" stackId="a" fill={CORES[2]} />
          <Bar dataKey="Impostos" stackId="a" fill={CORES[3]} />
          <Bar dataKey="Margem" stackId="a" fill={CORES[4]} radius={[4, 4, 0, 0]}>
            {dados.map((_, i) => (
              <Cell key={i} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
