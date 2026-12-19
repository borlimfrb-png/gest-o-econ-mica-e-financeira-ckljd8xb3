import { TrendingDown, TrendingUp } from 'lucide-react'
import { labelMes } from '@/lib/planejamentoFinanceiroCalculo'
import type {
  DreProjecaoResultado,
  FluxoCaixaProjecaoResultado,
} from '@/lib/planejamentoFinanceiroDetalhe'

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

function CabecalhoMeses({ ano, extra }: { ano: number; extra?: string[] }) {
  return (
    <thead>
      <tr className="border-b bg-muted/50">
        <th
          scope="col"
          className="sticky left-0 z-10 bg-muted/95 px-2 py-2 text-left font-medium min-w-[180px]"
        >
          Linha
        </th>
        {Array.from({ length: 12 }, (_, i) => (
          <th
            scope="col"
            key={i}
            className="px-1.5 py-2 text-right font-medium whitespace-nowrap min-w-[86px]"
          >
            {labelMes(i).slice(0, 3)}/{String(ano).slice(2)}
          </th>
        ))}
        <th scope="col" className="px-2 py-2 text-right font-medium min-w-[100px] border-l">
          {extra?.[0] ?? 'Total ano'}
        </th>
      </tr>
    </thead>
  )
}

/**
 * DRE projetada: mesma estrutura de grupos da DRE Gerencial, valores do
 * cenário ativo. Resultado = receitas − despesas − investimentos.
 */
export function SecaoDreProjecao({ dre }: { dre: DreProjecaoResultado }) {
  return (
    <section aria-label="DRE projetada" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Demonstração de Resultado projetada a partir do cenário ativo — mesma estrutura de grupos da
        DRE Gerencial. Ano da projeção:{' '}
        <strong className="text-foreground">{dre.anoProjecao}</strong>.
      </p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <CabecalhoMeses ano={dre.anoProjecao} />
          <tbody>
            {dre.linhas.length === 0 && (
              <tr>
                <td colSpan={14} className="px-3 py-8 text-center text-muted-foreground">
                  Sem grupos classificados no histórico — verifique a classificação DRE das contas.
                </td>
              </tr>
            )}
            {dre.linhas.map((l) => (
              <tr key={l.titulo} className="border-b hover:bg-muted/20">
                <td className="sticky left-0 z-10 bg-background px-2 py-1.5 font-medium">
                  {l.sinal < 0 ? '(−) ' : ''}
                  {l.titulo}
                </td>
                {l.valoresPorMes.map((v, i) => (
                  <td key={i} className="px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                    {fmtMoeda(v)}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap border-l font-medium">
                  {fmtMoeda(l.total)}
                </td>
              </tr>
            ))}
            <tr className="border-t-2 bg-muted/40">
              <td className="sticky left-0 z-10 bg-muted/95 px-2 py-2 font-semibold">
                {dre.resultado.titulo}
              </td>
              {dre.resultado.valoresPorMes.map((v, i) => (
                <td
                  key={i}
                  className={`px-1.5 py-2 text-right tabular-nums whitespace-nowrap font-semibold ${
                    v < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {fmtMoeda(v)}
                </td>
              ))}
              <td
                className={`px-2 py-2 text-right tabular-nums whitespace-nowrap border-l font-bold ${
                  dre.resultado.total < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {fmtMoeda(dre.resultado.total)}
              </td>
            </tr>
            <tr>
              <td className="sticky left-0 z-10 bg-background px-2 py-1.5 text-muted-foreground">
                Margem líquida
              </td>
              {dre.margemPctPorMes.map((p, i) => (
                <td
                  key={i}
                  className="px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap text-muted-foreground"
                >
                  {p == null ? '—' : `${p.toFixed(1)}%`}
                </td>
              ))}
              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap border-l text-muted-foreground">
                {dre.margemMediaPct == null ? '—' : `${dre.margemMediaPct.toFixed(1)}%`}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {dre.linhas.some((l) => l.sinal < 0) && (
        <p className="text-xs text-muted-foreground">
          Linhas com (−) reduzem o resultado: valores exibidos em valor absoluto do grupo.
        </p>
      )}
    </section>
  )
}

/**
 * Fluxo de caixa projetado: entradas (receitas), saídas (despesas +
 * investimentos), saldo do mês e saldo acumulado a partir do saldo inicial
 * de caixa do cenário ativo.
 */
export function SecaoFluxoCaixaProjecao({ fluxo }: { fluxo: FluxoCaixaProjecaoResultado }) {
  const colunas = fluxo.meses.map((m) => ({
    label: labelMes(m.indice).slice(0, 3) + '/' + String(fluxo.anoProjecao).slice(2),
  }))

  return (
    <section aria-label="Fluxo de caixa projetado" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Regime de competência da projeção assumido como caixa (entradas no mês da receita, saídas no
        mês da despesa). Saldo inicial:{' '}
        <strong className="text-foreground">{fmtMoeda(fluxo.saldoInicial)}</strong>.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border bg-emerald-500/5 p-3">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> Entradas do ano
          </p>
          <p className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {fmtMoeda(fluxo.entradasTotal)}
          </p>
        </div>
        <div className="rounded-md border bg-red-500/5 p-3">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" /> Saídas do ano
          </p>
          <p className="text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">
            {fmtMoeda(fluxo.saidasTotal)}
          </p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">Saldo final de caixa</p>
          <p
            className={`text-lg font-semibold tabular-nums ${
              fluxo.saldoFinal < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {fmtMoeda(fluxo.saldoFinal)}
          </p>
        </div>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <CabecalhoMeses ano={fluxo.anoProjecao} />
          <tbody>
            {[
              {
                titulo: '(+) Entradas',
                valores: fluxo.meses.map((m) => m.entradas),
                classe: 'text-emerald-700 dark:text-emerald-400',
              },
              {
                titulo: '(−) Saídas',
                valores: fluxo.meses.map((m) => m.saidas),
                classe: 'text-red-600 dark:text-red-400',
              },
              {
                titulo: '= Saldo do mês',
                valores: fluxo.meses.map((m) => m.saldoMes),
                classe: '',
                destaque: true,
              },
              {
                titulo: 'Saldo acumulado',
                valores: fluxo.meses.map((m) => m.saldoAcumulado),
                classe: 'bg-muted/30',
              },
            ].map((linha) => (
              <tr
                key={linha.titulo}
                className={`border-b ${linha.destaque ? 'bg-muted/40 font-semibold' : ''}`}
              >
                <td className="sticky left-0 z-10 bg-background px-2 py-1.5 font-medium">
                  {linha.titulo}
                </td>
                {linha.valores.map((v, i) => (
                  <td
                    key={`${linha.titulo}-${colunas[i].label}`}
                    className={`px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap ${linha.classe} ${
                      linha.titulo === '= Saldo do mês' && v < 0
                        ? 'text-red-600 dark:text-red-400'
                        : ''
                    }`}
                  >
                    {fmtMoeda(v)}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap border-l font-medium">
                  {linha.titulo === 'Saldo acumulado'
                    ? fmtMoeda(fluxo.saldoFinal)
                    : linha.titulo === '(+) Entradas'
                      ? fmtMoeda(fluxo.entradasTotal)
                      : fmtMoeda(fluxo.saidasTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
