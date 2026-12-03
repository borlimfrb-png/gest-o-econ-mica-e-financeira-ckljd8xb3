/**
 * Seção do comparativo entre anos da Análise dos Investimentos: gráfico de
 * barras agrupadas (um grupo por ano, uma barra por centro + total) e tabela
 * comparativa com Δ% (seta ▲/▼, verde melhora / vermelho piora), "—" sem dados.
 * Mesmo padrão das seções comparativas das telas de Rentabilidade e Análise Geral.
 */
import { useMemo } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  CENTROS_INVESTIMENTO,
  variacaoSetaETexto,
  type ComparacaoAnoInvestimento,
} from '@/lib/comparativoInvestimentosAnos'

interface SecaoComparativoAnosInvestimentosProps {
  anoBase: number
  /** Ordem cronológica (mais antigo → mais recente). */
  dados: ComparacaoAnoInvestimento[]
  /** Rótulo "CC-127 — Nome da Conta" por código de centro. */
  rotulosCentros: Record<string, string>
  formatBrl: (v: number) => string
  formatPct: (v: number | null) => string
}

interface CelulaDeltaProps {
  metrica?: { deltaPercentual: number | null; favoravel: boolean | null }
  textoValor: string
}

/** Célula da tabela: valor do ano + Δ% vs ano-base com seta e cor. */
function CelulaDelta({ metrica, textoValor }: CelulaDeltaProps) {
  const { seta, classeCor, texto } = variacaoSetaETexto(metrica)
  return (
    <div className="flex flex-col items-end gap-0.5">
      <div className="flex items-center gap-1">
        {seta && (
          <span aria-hidden="true" className={cn('text-xs font-bold', classeCor)}>
            {seta}
          </span>
        )}
        <span className="font-semibold tabular-nums">{textoValor}</span>
      </div>
      {metrica && (
        <span aria-hidden="true" className={cn('text-xs tabular-nums', classeCor)}>
          {texto}
        </span>
      )}
    </div>
  )
}

const CORES_BARRAS: Record<string, string> = {
  'CC-127': '#144272',
  'CC-128': '#F59E0B',
}

const CORES_TOTAIS: Record<string, string> = {
  'CC-127': '#3b6ea5',
  'CC-128': '#fbbf24',
}

export function SecaoComparativoAnosInvestimentos({
  anoBase,
  dados,
  rotulosCentros,
  formatBrl,
  formatPct,
}: SecaoComparativoAnosInvestimentosProps) {
  // Ordem cronológica (mais antigo → mais recente), como nas telas irmãs.
  const ordenados = useMemo(() => [...dados].sort((a, b) => a.ano - b.ano), [dados])

  /** Dados do gráfico: um "grupo" por ano (barras lado a lado por centro). */
  const dadosGrafico = useMemo(
    () =>
      ordenados.map((r) => ({
        ano: String(r.ano),
        ...(Object.fromEntries(
          CENTROS_INVESTIMENTO.map((codigo) => [codigo, r.centros[codigo]?.total ?? 0]),
        ) as Record<string, number>),
      })),
    [ordenados],
  )

  const menorAno = ordenados[0]?.ano
  const maiorAno = ordenados[ordenados.length - 1]?.ano

  if (ordenados.length === 0) return null

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Comparativo entre Anos</CardTitle>
        <CardDescription>
          Investimento nos centros CC-127 e CC-128 por exercício · Δ% de cada ano versus {maiorAno}{' '}
          (mais recente) · ▲ piora · ▼ melhora · “—” sem dados no ano
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Gráfico de barras agrupadas por ano */}
        <div
          className="h-72 w-full"
          role="img"
          aria-label="Gráfico de barras do investimento por ano"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dadosGrafico} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="ano" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} />
              <RechartsTooltip
                formatter={(value: number | string, name: string) => [
                  formatBrl(Number(value)),
                  rotulosCentros[name] || name,
                ]}
                contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
              />
              <Legend
                formatter={(value: string) => (
                  <span style={{ color: 'inherit' }}>{rotulosCentros[value] || value}</span>
                )}
                wrapperStyle={{ fontSize: 12 }}
              />
              {CENTROS_INVESTIMENTO.map((codigo) => (
                <Bar
                  key={codigo}
                  dataKey={codigo}
                  name={codigo}
                  fill={CORES_BARRAS[codigo] || '#144272'}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={48}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Tabela comparativa: uma linha de métrica, uma coluna por ano */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">
              Comparativo do investimento entre anos selecionados
            </caption>
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Métrica
                </th>
                {ordenados.map((r) => (
                  <th
                    key={r.ano}
                    scope="col"
                    className={cn(
                      'px-3 py-2 text-right font-semibold',
                      r.ano === anoBase && 'text-foreground',
                    )}
                  >
                    {r.ano}
                    {r.ano === anoBase && (
                      <Badge variant="outline" className="ml-1.5 align-middle text-[10px]">
                        Ano-base
                      </Badge>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Investimento por centro de custo */}
              {CENTROS_INVESTIMENTO.map((codigo) => (
                <tr key={`centro-${codigo}`} className="border-b">
                  <td className="py-2.5 pr-4">
                    <p className="font-medium">{rotulosCentros[codigo] || codigo}</p>
                    <p className="text-xs text-muted-foreground">Investido no centro de custo</p>
                  </td>
                  {ordenados.map((r) => (
                    <td
                      key={r.ano}
                      className={cn(
                        'px-3 py-2.5 text-right align-top tabular-nums',
                        r.ano === anoBase && 'bg-muted/40',
                      )}
                    >
                      <CelulaDelta
                        metrica={r.comparacao?.centros?.[codigo]}
                        textoValor={
                          r.centros[codigo]?.total !== null &&
                          r.centros[codigo]?.total !== undefined
                            ? formatBrl(r.centros[codigo]!.total!)
                            : '—'
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}

              {/* Investimento total */}
              <tr className="border-b">
                <td className="py-2.5 pr-4">
                  <p className="font-medium">Investimento total</p>
                  <p className="text-xs text-muted-foreground">CC-127 + CC-128</p>
                </td>
                {ordenados.map((r) => (
                  <td
                    key={r.ano}
                    className={cn(
                      'px-3 py-2.5 text-right align-top tabular-nums',
                      r.ano === anoBase && 'bg-muted/40',
                    )}
                  >
                    <CelulaDelta
                      metrica={r.comparacao?.investimento}
                      textoValor={
                        r.investimentoTotal !== null ? formatBrl(r.investimentoTotal) : '—'
                      }
                    />
                  </td>
                ))}
              </tr>

              {/* % sobre o faturamento */}
              <tr className="border-b">
                <td className="py-2.5 pr-4">
                  <p className="font-medium">% sobre o faturamento</p>
                  <p className="text-xs text-muted-foreground">DRE Gerencial (grupo Receita)</p>
                </td>
                {ordenados.map((r) => (
                  <td
                    key={r.ano}
                    className={cn(
                      'px-3 py-2.5 text-right align-top tabular-nums',
                      r.ano === anoBase && 'bg-muted/40',
                    )}
                  >
                    <CelulaDelta
                      metrica={r.comparacao?.percentualFaturamento}
                      textoValor={formatPct(r.percentualFaturamento)}
                    />
                  </td>
                ))}
              </tr>

              {/* Impacto no fluxo de caixa */}
              <tr className="border-b last:border-b-0">
                <td className="py-2.5 pr-4">
                  <p className="font-medium">Impacto no fluxo de caixa</p>
                  <p className="text-xs text-muted-foreground">Resultado com investimentos (DRE)</p>
                </td>
                {ordenados.map((r) => (
                  <td
                    key={r.ano}
                    className={cn(
                      'px-3 py-2.5 text-right align-top tabular-nums',
                      r.ano === anoBase && 'bg-muted/40',
                    )}
                  >
                    <CelulaDelta
                      metrica={r.comparacao?.fluxoComInvestimentos}
                      textoValor={
                        r.fluxoComInvestimentos !== null ? formatBrl(r.fluxoComInvestimentos) : '—'
                      }
                    />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}

export default SecaoComparativoAnosInvestimentos
