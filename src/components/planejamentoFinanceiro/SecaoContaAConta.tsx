import React from 'react'
import { ChevronDown, ChevronRight, CircleAlert, FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { labelMes } from '@/lib/planejamentoFinanceiroCalculo'
import type {
  DetalheContasResultado,
  LinhaContaProjetada,
} from '@/lib/planejamentoFinanceiroDetalhe'

interface SecaoContaAContaProps {
  detalhe: DetalheContasResultado
  /** Projeção agregada do cenário ativo, para conferência (soma ≈ agregado). */
  receitaAgregada: number
  despesasFixasAgregadas: number
  despesasVariaveisAgregadas: number
}

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

/**
 * Visão CONTA A CONTA da projeção 12 meses: cada conta do plano de contas
 * com o valor projetado em cada um dos 12 meses e o total do ano,
 * agrupada pelos blocos oficiais da DRE Gerencial.
 */
export function SecaoContaAConta({
  detalhe,
  receitaAgregada,
  despesasFixasAgregadas,
  despesasVariaveisAgregadas,
}: SecaoContaAContaProps) {
  const [abertos, setAbertos] = React.useState<Record<string, boolean>>({})

  const rotulos = Array.from({ length: 12 }, (_, i) => labelMes(i))
  const abreviacoes = rotulos.map((r) => r.slice(0, 3) + '/' + String(detalhe.anoProjecao).slice(2))

  const alternar = (clf: string) => setAbertos((prev) => ({ ...prev, [clf]: !prev[clf] }))

  const somaAgregada = receitaAgregada - despesasFixasAgregadas - despesasVariaveisAgregadas
  const somaContas = detalhe.blocos.reduce((s, b) => s + b.total * b.sinal, 0)
  const divergencia = Math.abs(somaAgregada - somaContas) > 1

  return (
    <section aria-label="Projeção conta a conta" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Cada conta COM lançamentos no histórico do ano-base é projetada individualmente pela própria
        história (média mensal da própria conta com as premissas do cenário ativo — fator de receita
        para receitas e variáveis, fator de reajuste para fixas e financeiras). Contas sem movimento
        no período ficam fora da tabela. Ano da projeção:{' '}
        <strong className="text-foreground">{detalhe.anoProjecao}</strong>.
      </p>

      {detalhe.blocos.some((b) => b.classificacao === 'NaoClassificado') && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Há lançamentos do histórico sem classificação DRE no plano de contas — eles aparecem no
            bloco “Não classificados” e NÃO entram na DRE projetada (defina a classificação em
            Contas).
          </span>
        </div>
      )}

      {divergencia && (
        <div className="flex items-start gap-2 rounded-md border border-muted bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Investimentos do cenário não têm conta no plano de contas e ficam fora do detalhe por
            conta, e o bloco de não classificados não entra no agregado — a soma das contas pode
            divergir levemente do agregado.
          </span>
        </div>
      )}

      <p className="hidden items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 print:flex">
        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Blocos recolhidos no PDF: as linhas de todas as contas aparecem completas na planilha Excel
        (aba “Projeção conta a conta”) e podem ser abertas aqui antes de imprimir.
      </p>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/50">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-muted/95 px-2 py-2 text-left font-medium min-w-[220px]"
              >
                Conta
              </th>
              {abreviacoes.map((ab, i) => (
                <th
                  scope="col"
                  key={i}
                  className="px-1.5 py-2 text-right font-medium whitespace-nowrap min-w-[86px]"
                >
                  {ab}
                </th>
              ))}
              <th scope="col" className="px-2 py-2 text-right font-medium min-w-[100px] border-l">
                Total ano
              </th>
            </tr>
          </thead>
          <tbody>
            {detalhe.blocos.length === 0 && (
              <tr>
                <td colSpan={14} className="px-3 py-8 text-center text-muted-foreground">
                  Sem contas com lançamentos no histórico do ano-base.
                </td>
              </tr>
            )}
            {detalhe.blocos.map((bloco) => (
              <React.Fragment key={bloco.classificacao}>
                <tr className="border-b bg-muted/30">
                  <td colSpan={14} className="px-2 py-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1.5 gap-1 font-semibold"
                      aria-expanded={abertos[bloco.classificacao] ?? false}
                      onClick={() => alternar(bloco.classificacao)}
                    >
                      {abertos[bloco.classificacao] ? (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {bloco.titulo}
                      <span className="ml-1 text-muted-foreground font-normal">
                        ({bloco.contas.length} conta{bloco.contas.length === 1 ? '' : 's'})
                      </span>
                    </Button>
                  </td>
                </tr>
                {bloco.contas.map((conta) => (
                  <LinhaConta
                    conta={conta}
                    key={conta.contaId}
                    rotulos={rotulos}
                    oculta={!abertos[bloco.classificacao]}
                  />
                ))}
                <tr className="border-b">
                  <td className="sticky left-0 z-10 bg-background px-2 py-1.5 pl-7 font-medium">
                    {abertos[bloco.classificacao] ? 'Total do bloco' : bloco.titulo}
                  </td>
                  {bloco.valoresPorMes.map((v, i) => (
                    <td key={i} className="px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                      {fmtMoeda(v)}
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-right tabular-nums font-semibold border-l whitespace-nowrap">
                    {fmtMoeda(bloco.total)}
                  </td>
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function LinhaConta({
  conta,
  rotulos,
  oculta,
}: {
  conta: LinhaContaProjetada
  rotulos: string[]
  /** Bloco colapsado: linha oculta na tela, mas presente na impressão/Excel. */
  oculta?: boolean
}) {
  return (
    <tr className={cn('border-b hover:bg-muted/20', oculta && 'hidden print:table-row')}>
      <td className="sticky left-0 z-10 bg-background px-2 py-1.5 pl-7 max-w-[260px]">
        <span
          className="block truncate"
          title={`${conta.codigo ? conta.codigo + ' · ' : ''}${conta.nome}`}
        >
          {conta.codigo ? `${conta.codigo} · ${conta.nome}` : conta.nome}
        </span>
        {conta.centroNome && (
          <span className="block text-[10px] text-muted-foreground">{conta.centroNome}</span>
        )}
      </td>
      {conta.valoresPorMes.map((v, i) => (
        <td
          key={`${rotulos[i]}-${i}`}
          className="px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap text-muted-foreground"
        >
          {fmtMoeda(v)}
        </td>
      ))}
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap border-l font-medium">
        {fmtMoeda(conta.total)}
      </td>
    </tr>
  )
}
