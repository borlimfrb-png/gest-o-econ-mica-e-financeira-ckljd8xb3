/**
 * Tabela comparativa entre anos de um resumo executivo da Tela Apresentação —
 * mesmo padrão visual da tabela comparativa da Análise dos Investimentos:
 * coluna por ano + Δ% (seta ▲/▼ verde/vermelho com favorabilidade).
 */
import { AlertTriangle } from 'lucide-react'
import {
  type AnoResumoComparado,
  type MetricaComparadaResumo,
  variacaoSetaETextoResumo,
} from '@/lib/comparativoResumosApresentacao'

export interface ColunaMetricaResumo {
  /** Chave da métrica em ResultadoAnoResumo / ComparacaoResumoAno. */
  chave: keyof Omit<AnoResumoComparado, 'ano' | 'comparacao' | 'temDados' | 'fatVariacaoYoY'>
  rotulo: string
  /** Formata o valor do ano (pt-BR fica por conta da tela). */
  formatar: (valor: number | null) => string
}

function ValorDelta({ metrica }: { metrica: MetricaComparadaResumo | undefined }) {
  const { seta, classeCor, texto } = variacaoSetaETextoResumo(metrica)
  if (!seta) return <span className="text-muted-foreground">—</span>
  return (
    <span className={`font-medium ${classeCor}`} aria-label={`Variação de ${texto} vs. ano-base`}>
      {seta} {texto}
    </span>
  )
}

/**
 * Anos em ordem cronológica; o último é o ano-base (coluna "Ano-base").
 * Ano sem dados mostra '—' com aviso, nunca zero.
 */
export function TabelaComparativoResumo({
  dadosPorAno,
  anoBase,
  colunas,
}: {
  dadosPorAno: AnoResumoComparado[]
  anoBase: number
  colunas: ColunaMetricaResumo[]
}) {
  if (!dadosPorAno.length) return null
  const baseTemDados = dadosPorAno[dadosPorAno.length - 1]?.temDados ?? false

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Comparativo entre anos selecionados; Δ% do ano comparado contra o ano-base {anoBase}
          </caption>
          <thead>
            <tr className="border-b bg-muted/40 text-left">
              <th
                scope="col"
                className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Exercício
              </th>
              {colunas.map((c) => (
                <th
                  key={c.chave}
                  scope="col"
                  className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {c.rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {dadosPorAno.map((linha, i) => {
              const isBase = i === dadosPorAno.length - 1
              return (
                <tr key={linha.ano} className={isBase ? 'bg-muted/30 font-semibold' : ''}>
                  <th scope="row" className="whitespace-nowrap px-3 py-2 text-left">
                    {linha.ano}
                    {isBase && (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        Ano-base
                      </span>
                    )}
                    {!linha.temDados && (
                      <span className="ml-2 text-[10px] text-muted-foreground">sem dados</span>
                    )}
                  </th>
                  {colunas.map((c) => {
                    const valor = linha[c.chave]
                    const comp = linha.comparacao?.[c.chave]
                    return (
                      <td key={c.chave} className="px-3 py-2 text-right">
                        <div className="tabular-nums">{c.formatar(valor)}</div>
                        {!isBase && (
                          <div className="text-xs">
                            <ValorDelta metrica={comp} />
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!baseTemDados && (
        <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>
            O ano-base {anoBase} está sem dados: as variações Δ% ficam como "—" até que haja
            apuração nele.
          </span>
        </div>
      )}
      {baseTemDados && dadosPorAno.some((l) => l.ano !== anoBase && !l.temDados) && (
        <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>
            Anos marcados como "sem dados" não têm lançamentos apurados: os valores ficam como "—"
            (nunca zero) e a variação Δ% não é calculada.
          </span>
        </div>
      )}
    </div>
  )
}
