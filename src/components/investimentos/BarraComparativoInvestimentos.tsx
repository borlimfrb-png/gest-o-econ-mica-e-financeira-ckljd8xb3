/**
 * Barra com chip de anos do comparativo entre anos da Análise dos
 * Investimentos — mesmo padrão visual/comportamental das telas de
 * Rentabilidade e Análise Geral (chips até 6 anos, toggle com limite).
 */
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { BarChart3 } from 'lucide-react'
import { MAX_ANOS_INVESTIMENTOS } from '@/lib/comparativoInvestimentosAnos'

interface BarraComparativoInvestimentosProps {
  modoComparativo: boolean
  onToggleModo: (ativo: boolean) => void
  anoBase: number
  /** Anos oferecidos como chips (todos os que têm dados nos lançamentos). */
  anosDisponiveis: number[]
  anosComparados: number[]
  onToggleAno: (ano: number) => void
}

export function BarraComparativoInvestimentos({
  modoComparativo,
  onToggleModo,
  anoBase,
  anosDisponiveis,
  anosComparados,
  onToggleAno,
}: BarraComparativoInvestimentosProps) {
  const opcoesAnos = anosDisponiveis.filter((a) => a !== anoBase)
  const listaFinal =
    opcoesAnos.length > 0 ? opcoesAnos : [anoBase - 1, anoBase - 2].filter((a) => a > 2000)

  return (
    <div className="space-y-2 rounded-md border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <Switch
            id="comparativo-investimentos"
            checked={modoComparativo}
            onCheckedChange={onToggleModo}
          />
          <label
            htmlFor="comparativo-investimentos"
            className="flex cursor-pointer items-center gap-1.5 text-sm font-medium"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            Comparar investimento com anos anteriores
          </label>
        </div>
      </div>

      {modoComparativo && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Incluir anos anteriores:
          </span>
          {listaFinal.map((ano) => {
            const ativo = anosComparados.includes(ano)
            const bloq = !ativo && anosComparados.length >= MAX_ANOS_INVESTIMENTOS
            return (
              <Button
                key={ano}
                type="button"
                size="sm"
                variant={ativo ? 'default' : 'outline'}
                disabled={bloq}
                title={bloq ? `Limite de ${MAX_ANOS_INVESTIMENTOS} anos no comparativo` : undefined}
                onClick={() => onToggleAno(ano)}
                className={`h-7 cursor-pointer px-2.5 text-xs font-semibold ${
                  ativo
                    ? 'bg-sky-700 text-white hover:bg-sky-800'
                    : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
                aria-pressed={ativo}
              >
                {ano}
              </Button>
            )
          })}
          {anosComparados.length === 0 && (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
              Selecione ao menos um ano para comparar
            </span>
          )}
          {anosComparados.length >= MAX_ANOS_INVESTIMENTOS && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Limite de {MAX_ANOS_INVESTIMENTOS} anos atingido
            </span>
          )}
        </div>
      )}
    </div>
  )
}
