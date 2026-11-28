import { useMemo } from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatBrl, variacaoPercentual } from '@/lib/analiseGeralCalculo'
import type { AnoResumoGeral } from '@/lib/analiseGeralCalculo'

/**
 * Comparativo entre anos da Análise Geral (/planejamento/analise-geral):
 * Faturamento, Lucro e Fluxo de Caixa (total do período) lado a lado, com
 * Δ% ano vs ano e seta ▲/▼ de melhora/piora. Ano sem dados exibe "—"
 * (nunca zero enganoso).
 */

interface SecaoComparativoAnosProps {
  anoAtivo: number
  anos: AnoResumoGeral[]
}

type ChaveMetrica = 'faturamento' | 'lucro' | 'fluxoTotal'

const METRICAS: Array<{
  chave: ChaveMetrica
  titulo: string
  descricao: string
  /** true = quanto maior melhor (▲ verde); false = quanto maior pior (▲ vermelho). */
  quantoMaiorMelhor: boolean
}> = [
  {
    chave: 'faturamento',
    titulo: 'Faturamento',
    descricao: 'Receita bruta (DRE)',
    quantoMaiorMelhor: true,
  },
  {
    chave: 'lucro',
    titulo: 'Lucro',
    descricao: 'Resultado líquido do exercício',
    quantoMaiorMelhor: true,
  },
  {
    chave: 'fluxoTotal',
    titulo: 'Fluxo de Caixa',
    descricao: 'Total do período (operacional + financeiro)',
    quantoMaiorMelhor: true,
  },
]

function SetaVariacao({ valor }: { valor: number | null }) {
  if (valor === null || Math.abs(valor) < 0.005) return null
  const positiva = valor > 0
  return (
    <span
      aria-hidden="true"
      className={cn('text-xs font-bold', positiva ? 'text-emerald-600' : 'text-red-600')}
    >
      {positiva ? '▲' : '▼'}
    </span>
  )
}

export function SecaoComparativoAnos({ anoAtivo, anos }: SecaoComparativoAnosProps) {
  // Sempre em ordem crescente — o Δ% de cada ano é vs o ano anterior da lista.
  const ordenados = useMemo(() => [...anos].sort((a, b) => a.ano - b.ano), [anos])

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Comparativo entre Anos</CardTitle>
        <p className="text-xs text-muted-foreground">
          Δ% de cada exercício versus o anterior · ▲ melhora · ▼ piora · "—" sem dados no ano
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {ordenados.length === 0 ? (
          <p className="text-sm text-muted-foreground">—</p>
        ) : (
          <table className="w-full min-w-[520px] text-sm">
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
                      r.ano === anoAtivo && 'text-foreground',
                    )}
                  >
                    {r.ano}
                    {r.ano === anoAtivo && (
                      <Badge variant="outline" className="ml-1.5 align-middle text-[10px]">
                        Ativo
                      </Badge>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICAS.map((m) => (
                <tr key={m.chave} className="border-b last:border-b-0">
                  <td className="py-2.5 pr-4">
                    <p className="font-medium">{m.titulo}</p>
                    <p className="text-xs text-muted-foreground">{m.descricao}</p>
                  </td>
                  {ordenados.map((r, idx) => {
                    const valor = r[m.chave]
                    const anterior = idx > 0 ? ordenados[idx - 1][m.chave] : null
                    const delta = variacaoPercentual(valor, anterior)
                    return (
                      <td
                        key={r.ano}
                        className={cn(
                          'px-3 py-2.5 text-right align-top tabular-nums',
                          r.ano === anoAtivo && 'bg-muted/40',
                        )}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <SetaVariacao
                            valor={m.quantoMaiorMelhor ? delta : delta === null ? null : -delta}
                          />
                          <span className="font-semibold">{formatBrl(valor)}</span>
                        </div>
                        <span
                          className={cn(
                            'text-xs',
                            delta === null
                              ? 'text-muted-foreground'
                              : delta >= 0
                                ? 'text-emerald-600'
                                : 'text-red-600',
                          )}
                        >
                          {delta === null
                            ? '—'
                            : `${delta > 0 ? '+' : ''}${delta.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  )
}

export default SecaoComparativoAnos
