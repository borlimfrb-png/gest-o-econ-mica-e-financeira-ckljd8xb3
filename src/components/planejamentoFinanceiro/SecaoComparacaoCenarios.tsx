/**
 * Seção "Comparação de cenários" do Planejamento Financeiro 12 Meses —
 * tabela compacta lado a lado (Base + cenários salvos), resumo calculado
 * pela MESMA lib (projetar) com as premissas de cada cenário.
 *
 * Padrão da tela: <section> folha com tabela → vira a aba "Cenários" no
 * Excel do documento (exportadorExcel) e imprime como parte do documento
 * (id terminando em "-document"). Cores dos cenários aplicadas no header
 * das colunas (dot + nome).
 */

import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { ComparacaoCenarios } from '@/lib/planejamentoFinanceiroCenarios'

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const LINHAS: Array<{ campo: keyof ComparacaoCenarios['colunas'][number]; nome: string }> = [
  { campo: 'receitaTotal', nome: 'Receita total 12m' },
  { campo: 'despesasFixasTotal', nome: 'Despesas fixas' },
  { campo: 'despesasVariaveisTotal', nome: 'Despesas variáveis' },
  { campo: 'resultadoTotal', nome: 'Resultado' },
  { campo: 'caixaFinal', nome: 'Caixa acumulado final' },
]

export function SecaoComparacaoCenarios({
  comparacao,
  idCenarioAtivo,
}: {
  comparacao: ComparacaoCenarios
  /** Cenário selecionado no seletor (coluna destacada). */
  idCenarioAtivo: string
}) {
  if (comparacao.colunas.length === 0) return null

  return (
    <section aria-label="Cenários" className="mt-6">
      <Card>
        <CardContent className="pt-4">
          <h3 className="text-sm font-semibold">Comparação de cenários</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Resumo dos 12 meses projetados com as premissas de cada cenário salvo (mesma lib de
            cálculo da projeção ativa).
          </p>

          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="sticky left-0 bg-muted/40 text-xs">Indicador</TableHead>
                  {comparacao.colunas.map((c) => (
                    <TableHead
                      key={c.id}
                      className={cn(
                        'text-right text-xs',
                        c.id === idCenarioAtivo && 'bg-accent/40',
                      )}
                    >
                      <span className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: c.cor }}
                          aria-hidden="true"
                        />
                        {c.nome}
                        {c.base ? ' (Base)' : ''}
                      </span>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {LINHAS.map(({ campo, nome }) => (
                  <TableRow key={String(campo)}>
                    <TableCell className="sticky left-0 bg-background text-xs font-medium">
                      {nome}
                    </TableCell>
                    {comparacao.colunas.map((c) => (
                      <TableCell
                        key={c.id}
                        className={cn(
                          'text-right text-xs tabular-nums',
                          campo === 'resultadoTotal' || campo === 'caixaFinal'
                            ? (c[campo] as number) >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                            : '',
                          c.id === idCenarioAtivo && 'bg-accent/40 font-semibold',
                        )}
                      >
                        {fmtMoeda(c[campo] as number)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
