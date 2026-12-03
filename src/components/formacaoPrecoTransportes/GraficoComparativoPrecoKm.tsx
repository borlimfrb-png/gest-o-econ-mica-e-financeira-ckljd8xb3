import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ResultadoCalculoVeiculo } from '@/lib/formacaoPrecoTransportesCalculo'
import { Badge } from '@/components/ui/badge'

const fmtBrl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtBrlKm = (v: number) => fmtBrl(v) + '/km'

interface Props {
  resultados: ResultadoCalculoVeiculo[]
}

const COR_BARATO = '#16a34a'
const COR_CARO = '#dc2626'
const COR_NEUTRO = '#2563eb'

/**
 * Gráfico de barras comparando o preço final do km de todos os veículos
 * cadastrados da empresa ativa, destacando o mais barato (verde) e o mais
 * caro (vermelho). Sem dados = estado honesto, nunca zero.
 */
export default function GraficoComparativoPrecoKm({ resultados }: Props) {
  const { dados, idBarato, idCaro } = useMemo(() => {
    const validos = resultados.filter((r) => r.veiculo.id)
    let barato: string | null = null
    let caro: string | null = null
    let min = Infinity
    let max = -Infinity
    for (const r of validos) {
      if (r.precoKm < min) {
        min = r.precoKm
        barato = r.veiculo.id!
      }
      if (r.precoKm > max) {
        max = r.precoKm
        caro = r.veiculo.id!
      }
    }
    const ordenados = [...validos].sort((a, b) => a.precoKm - b.precoKm)
    return {
      dados: ordenados.map((r) => ({
        id: r.veiculo.id!,
        veiculo: r.veiculo.placa,
        precoKm: r.precoKm,
      })),
      idBarato: barato,
      idCaro: caro,
    }
  }, [resultados])

  if (dados.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        Sem dados — cadastre veículos para comparar o preço do quilômetro.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {idBarato && (
          <Badge className="bg-emerald-100 text-emerald-800">
            Mais barato: {dados.find((d) => d.id === idBarato)?.veiculo} (
            {fmtBrlKm(dados.find((d) => d.id === idBarato)?.precoKm ?? 0)})
          </Badge>
        )}
        {idCaro && idCaro !== idBarato && (
          <Badge className="bg-red-100 text-red-800">
            Mais caro: {dados.find((d) => d.id === idCaro)?.veiculo} (
            {fmtBrlKm(dados.find((d) => d.id === idCaro)?.precoKm ?? 0)})
          </Badge>
        )}
        {dados.length === 1 && (
          <span className="text-xs text-muted-foreground">
            Apenas um veículo cadastrado — cadastre mais veículos para comparar.
          </span>
        )}
      </div>
      <div
        className="h-80 w-full"
        role="img"
        aria-label="Gráfico de barras do preço do quilômetro por veículo, do mais barato ao mais caro"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={dados}
            layout="vertical"
            margin={{ top: 8, right: 96, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis
              type="number"
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => fmtBrl(Number(v))}
            />
            <YAxis
              type="category"
              dataKey="veiculo"
              fontSize={12}
              tickLine={false}
              axisLine={false}
              width={110}
            />
            <Tooltip formatter={(v) => fmtBrlKm(Number(v))} />
            <Bar dataKey="precoKm" name="Preço do km" radius={[0, 4, 4, 0]} barSize={28}>
              {dados.map((d) => (
                <Cell
                  key={d.id}
                  fill={d.id === idBarato ? COR_BARATO : d.id === idCaro ? COR_CARO : COR_NEUTRO}
                />
              ))}
              <LabelList
                dataKey="precoKm"
                position="right"
                fontSize={11}
                formatter={(v: number) => fmtBrl(v)}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {dados.length > 1 && idBarato && idCaro && (
        <p className="text-xs text-muted-foreground">
          Diferença entre o mais caro e o mais barato:{' '}
          <span className="font-medium text-foreground">
            {fmtBrlKm(
              (dados.find((d) => d.id === idCaro)?.precoKm ?? 0) -
                (dados.find((d) => d.id === idBarato)?.precoKm ?? 0),
            )}
          </span>{' '}
          por quilômetro.
        </p>
      )}
    </div>
  )
}
