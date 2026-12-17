import { useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import type {
  CentroLucratividadeItem,
  LucratividadeCentroResultado,
} from '@/lib/lucratividadeCentroCalculo'
import { GraficoEvolucaoCentroDetalhe } from './GraficosLucratividadeCentro'

function formatBrl(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—'
  return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/**
 * Bloco de drill-down do centro de custo escolhido. Este componente é sempre
 * montado (o pai decide se renderiza), e todos os hooks ficam no topo — a
 * regra de hooks de drill-down do app não permite hooks condicionais.
 */
export function DetalheCentroLucratividade({
  centro,
  resultado,
  anos,
}: {
  centro: CentroLucratividadeItem
  resultado: LucratividadeCentroResultado
  anos: number[]
}) {
  const rotulos = useMemo(() => {
    const mapa: Record<string, string> = {}
    for (const m of resultado.meses) mapa[m.chave] = m.rotulo
    return mapa
  }, [resultado.meses])

  const mesesComMovimento = resultado.meses.filter(
    (m) =>
      (centro.receitaPorMes[m.chave] || 0) !== 0 || (centro.despesasPorMes[m.chave] || 0) !== 0,
  )

  const margemPorMes = useMemo(() => {
    const mapa: Record<string, number | null> = {}
    for (const m of resultado.meses) {
      const r = centro.receitaPorMes[m.chave] || 0
      const d = centro.despesasPorMes[m.chave] || 0
      mapa[m.chave] = r > 0 ? ((r - d) / r) * 100 : null
    }
    return mapa
  }, [centro, resultado.meses])

  return (
    <Card className="border border-sky-200 shadow-sm rounded-xl" id="lucratividade-centro-detalhe">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-sm font-bold text-[#0B1F3A]">
            Detalhe do Centro: {centro.codigo ? `${centro.codigo} — ` : ''}
            {centro.nome}
          </CardTitle>
          <Badge
            variant="outline"
            className={
              centro.resultado >= 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]'
                : 'bg-red-50 text-red-700 border-red-200 text-[11px]'
            }
          >
            {centro.resultado >= 0 ? 'Lucro no período' : 'Prejuízo no período'}
          </Badge>
        </div>
        <CardDescription className="text-xs">
          Evolução mensal de receita, despesas e resultado deste centro no exercício{' '}
          {anos.length > 0 ? anos[0] : ''}. Feche para voltar à visão geral.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <GraficoEvolucaoCentroDetalhe
          meses={resultado.meses}
          receitaPorMes={centro.receitaPorMes}
          despesasPorMes={centro.despesasPorMes}
          rotulos={rotulos}
        />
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
                  Resultado
                </th>
                <th
                  scope="col"
                  className="px-2.5 py-2 font-semibold text-slate-700 border-b border-slate-200 text-right"
                >
                  Margem
                </th>
              </tr>
            </thead>
            <tbody>
              {mesesComMovimento.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2.5 py-4 text-center text-slate-500">
                    Este centro não teve movimento nos meses do exercício.
                  </td>
                </tr>
              ) : (
                mesesComMovimento.map((m) => {
                  const r = centro.receitaPorMes[m.chave] || 0
                  const d = centro.despesasPorMes[m.chave] || 0
                  const res = r - d
                  const margem = margemPorMes[m.chave]
                  return (
                    <tr key={m.chave} className="border-b border-slate-100">
                      <td className="px-2.5 py-1.5 font-medium text-slate-700">{m.rotulo}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">{formatBrl(r)}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">{formatBrl(d)}</td>
                      <td
                        className={`px-2.5 py-1.5 text-right tabular-nums font-medium ${res < 0 ? 'text-red-600' : res > 0 ? 'text-emerald-700' : ''}`}
                      >
                        {formatBrl(res)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        {margem !== null
                          ? `${margem.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
                          : '—'}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
