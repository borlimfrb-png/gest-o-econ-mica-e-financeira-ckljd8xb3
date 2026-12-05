/**
 * Barra do comparativo entre anos dos resumos executivos da Apresentação —
 * mesma interação da Análise dos Investimentos (BarraComparativoInvestimentos):
 * switch "Comparar com anos anteriores" + chips de ano (até 6), e uma barra
 * de resumo Δ% (Receita · Faturamento · Lucro) na convenção de cores do app.
 */
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { AnoResumoComparado } from '@/lib/comparativoResumosApresentacao'
import { variacaoSetaETextoResumo } from '@/lib/comparativoResumosApresentacao'

interface BarraComparativoAnosResumosProps {
  ativo: boolean
  onAtivoChange: (ativo: boolean) => void
  anosDisponiveis: number[]
  anosSelecionados: number[]
  onAnosSelecionadosChange: (anos: number[]) => void
  anoBase: number
  dadosPorAno?: AnoResumoComparado[]
  disabled?: boolean
}

export function BarraComparativoAnosResumos({
  ativo,
  onAtivoChange,
  anosDisponiveis,
  anosSelecionados,
  onAnosSelecionadosChange,
  anoBase,
  dadosPorAno,
  disabled,
}: BarraComparativoAnosResumosProps) {
  const anosComparados = dadosPorAno?.filter((a) => a.ano !== anoBase) ?? []
  const receita = anosComparados[0]?.comparacao?.dreReceita
  const fat = anosComparados[0]?.comparacao?.fatTotal
  const lucro = anosComparados[0]?.comparacao?.dreLucroPrejuizo

  return (
    <div
      className={cn(
        'rounded-xl border bg-muted/20 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3',
        disabled && 'opacity-60',
      )}
    >
      <div className="flex items-center gap-2">
        <Switch
          checked={ativo}
          onCheckedChange={onAtivoChange}
          disabled={disabled}
          aria-label="Comparar resumos com anos anteriores"
        />
        <span className="text-sm font-medium text-foreground/90">Comparar com anos anteriores</span>
      </div>

      {ativo && !disabled && (
        <>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Anos comparados"
          >
            {anosDisponiveis.map((ano) => {
              const isSelected = anosSelecionados.includes(ano)
              return (
                <button
                  key={ano}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (isSelected) {
                      onAnosSelecionadosChange(anosSelecionados.filter((a) => a !== ano))
                    } else {
                      onAnosSelecionadosChange([...anosSelecionados, ano])
                    }
                  }}
                  className={cn(
                    'h-7 px-3 rounded-full text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground border-border hover:bg-muted',
                  )}
                >
                  {ano}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {receita && (
              <Badge variant="outline" className="gap-1 text-[11px]">
                Receita{' '}
                <span className={variacaoSetaETextoResumo(receita).classeCor}>
                  {variacaoSetaETextoResumo(receita).seta} {variacaoSetaETextoResumo(receita).texto}
                </span>
              </Badge>
            )}
            {fat && (
              <Badge variant="outline" className="gap-1 text-[11px]">
                Faturamento{' '}
                <span className={variacaoSetaETextoResumo(fat).classeCor}>
                  {variacaoSetaETextoResumo(fat).seta} {variacaoSetaETextoResumo(fat).texto}
                </span>
              </Badge>
            )}
            {lucro && (
              <Badge variant="outline" className="gap-1 text-[11px]">
                Lucro{' '}
                <span className={variacaoSetaETextoResumo(lucro).classeCor}>
                  {variacaoSetaETextoResumo(lucro).seta} {variacaoSetaETextoResumo(lucro).texto}
                </span>
              </Badge>
            )}
          </div>
        </>
      )}
    </div>
  )
}
