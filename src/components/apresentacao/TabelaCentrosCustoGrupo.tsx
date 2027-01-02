import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { compararCentroTipoConta } from '@/lib/dreGerencialTypes'
import { formatCurrency, formatPercent } from '@/lib/financeCalculations'
import type { DreMatrizResultado } from '@/lib/dreGerencialTypes'

export interface CentroCustoGrupo {
  id: string
  nome: string
  codigo: string
  sequencia: number | null
  valor: number
}

// Desmembramento por centro de custo: agrupa as contas de UM grupo da MESMA
// matriz da DRE (sem cálculo novo) e ordena pela regra oficial de centro da DRE
// (sequência → código → nome). Compartilhado por Despesas Variáveis e Fixas.
export function agruparCentrosPorClassificacao(
  dre: DreMatrizResultado | null,
  classificacao: string,
): CentroCustoGrupo[] {
  const grupo = dre?.grupos.find((g) => g.classificacao === classificacao)
  if (!grupo) return []
  const porCentro = new Map<string, CentroCustoGrupo>()
  for (const c of grupo.contas) {
    const chaveCentro = c.centroId || 'sem-centro'
    const existente = porCentro.get(chaveCentro)
    const totalPeriodo = Number(c.totalPeriodo) || 0
    if (existente) {
      existente.valor += Math.abs(totalPeriodo)
    } else {
      porCentro.set(chaveCentro, {
        id: chaveCentro,
        nome: (c.centroNome || '').trim() || 'Sem centro de custo',
        codigo: (c.centroCodigo || '').trim(),
        sequencia:
          c.centroSequencia != null && !isNaN(Number(c.centroSequencia))
            ? Number(c.centroSequencia)
            : null,
        valor: Math.abs(totalPeriodo),
      })
    }
  }
  return Array.from(porCentro.values()).sort((a, b) =>
    compararCentroTipoConta(
      { centroCodigo: a.codigo, centroNome: a.nome, centroSequencia: a.sequencia, nome: '' },
      { centroCodigo: b.codigo, centroNome: b.nome, centroSequencia: b.sequencia, nome: '' },
    ),
  )
}

// Tabela de centros de custo de um grupo (aberta pelo chevron na linha do
// grupo): uma linha por centro (código, nome, valor, % da receita), linha de
// total do grupo no rodapé e links de drill-down (análise específica + DRE).
export function TabelaCentrosCustoGrupo({
  dre,
  classificacao,
  rotuloTotal,
  rotaAnalise,
  rotuloAnalise,
}: {
  dre: DreMatrizResultado
  classificacao: string
  rotuloTotal: string
  rotaAnalise: string
  rotuloAnalise: string
}) {
  const centros = useMemo(
    () => agruparCentrosPorClassificacao(dre, classificacao),
    [dre, classificacao],
  )

  if (centros.length === 0) {
    return (
      <div className="border-t bg-muted/30 px-3 py-2">
        <p className="text-xs text-muted-foreground">
          Nenhum centro de custo com {rotuloTotal.replace(/^Total /, '').toLowerCase()} neste
          período.
        </p>
      </div>
    )
  }

  const totalCentros = centros.reduce((s, c) => s + c.valor, 0)
  const receita = dre.totalReceitasPeriodo

  return (
    <div className="border-t bg-muted/30 px-3 py-2">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="py-1 pr-2 font-medium">Centro de Custo</th>
            <th className="py-1 pr-2 text-right font-medium">Valor</th>
            <th className="py-1 text-right font-medium">% da receita</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {centros.map((c) => (
            <tr key={c.id}>
              <td className="py-1 pr-2 text-muted-foreground" title={c.nome}>
                {c.codigo ? (
                  <span className="font-mono text-[10px] text-muted-foreground/80 mr-1">
                    {c.codigo}
                  </span>
                ) : null}
                {c.nome}
              </td>
              <td className="py-1 pr-2 text-right tabular-nums font-medium">
                {formatCurrency(c.valor)}
              </td>
              <td className="py-1 text-right tabular-nums">
                {receita > 0 ? formatPercent((c.valor / (receita || 1)) * 100, 1) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-semibold">
            <td className="pt-1 pr-2">{rotuloTotal}</td>
            <td className="pt-1 pr-2 text-right tabular-nums">{formatCurrency(totalCentros)}</td>
            <td className="pt-1 text-right tabular-nums">
              {receita > 0 ? formatPercent((totalCentros / (receita || 1)) * 100, 1) : '—'}
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3">
        <Link
          to={rotaAnalise}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
        >
          {rotuloAnalise}
          <ArrowRight className="h-3 w-3" />
        </Link>
        <Link
          to={`/gerencial/dre?grupo=${encodeURIComponent(classificacao)}`}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
        >
          Abrir na DRE Gerencial
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  )
}
