import { useState, useEffect } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { RotateCcw } from 'lucide-react'
import type { Premissas, HistoricoAno } from '@/lib/planejamentoFinanceiroCalculo'
import { parseNumeroBrl, formatarNumeroBrl } from '@/lib/inputValorBrl'

interface Props {
  premissas: Premissas
  historico: HistoricoAno | null
  onChange: (p: Premissas) => void
}

/** Campo numérico pt-BR com estado de digitação local (padrão inputValorBrl). */
function CampoNumero({
  id,
  label,
  valor,
  onCommit,
  sufixo,
  dica,
}: {
  id: string
  label: string
  valor: number
  onCommit: (v: number) => void
  sufixo?: string
  dica?: string
}) {
  const [texto, setTexto] = useState(() => formatarNumeroBrl(valor))

  useEffect(() => {
    const atual = parseNumeroBrl(texto)
    if (atual === undefined || Math.abs(atual - valor) > 0.004) {
      setTexto(formatarNumeroBrl(valor))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor])

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs font-medium text-slate-600">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          className="pr-8 text-sm"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            const n = parseNumeroBrl(e.target.value)
            if (n !== undefined) onCommit(n)
          }}
        />
        {sufixo && (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">
            {sufixo}
          </span>
        )}
      </div>
      {dica && <p className="text-[11px] text-slate-400">{dica}</p>}
    </div>
  )
}

/**
 * Painel de premissas ajustáveis: crescimento da receita, reajuste das fixas,
 * % de variáveis, saldo inicial e investimentos mensais. Toda alteração
 * reprojeta o planejamento na hora (recalculo em memória, sem persistência).
 */
export function PainelPremissas({ premissas, historico, onChange }: Props) {
  const set = (patch: Partial<Premissas>) => onChange({ ...premissas, ...patch })

  const sugerido = historico?.crescimentoReceitaSugerido ?? 0

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
      <CampoNumero
        id="premissa-crescimento-receita"
        label="Crescimento mensal da receita"
        valor={premissas.crescimentoReceitaPct}
        sufixo="%"
        dica={`Tendência do histórico: ${sugerido.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`}
        onCommit={(v) => set({ crescimentoReceitaPct: v })}
      />
      <CampoNumero
        id="premissa-reajuste-fixas"
        label="Reajuste mensal das despesas fixas"
        valor={premissas.reajusteFixasPct}
        sufixo="%"
        dica="Sugestão de inflação: 0,5%/mês"
        onCommit={(v) => set({ reajusteFixasPct: v })}
      />
      <CampoNumero
        id="premissa-perc-variaveis"
        label="Despesas variáveis (% da receita)"
        valor={premissas.percVariaveisPct}
        sufixo="%"
        dica={`Histórico real: ${(historico?.percVariaveisHistorico ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`}
        onCommit={(v) => set({ percVariaveisPct: v })}
      />
      <CampoNumero
        id="premissa-saldo-inicial"
        label="Saldo inicial de caixa"
        valor={premissas.saldoInicialCaixa}
        sufixo="R$"
        dica="Resultado acumulado do ano-base"
        onCommit={(v) => set({ saldoInicialCaixa: v })}
      />

      <div className="space-y-1 md:col-span-2 xl:col-span-1">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-medium text-slate-600">
            Investimentos planejados (mensais)
          </Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-[11px] text-slate-500"
            onClick={() => set({ investimentosMensais: Array.from({ length: 12 }, () => 0) })}
          >
            <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
            Zerar
          </Button>
        </div>
        <div className="grid grid-cols-6 gap-1">
          {premissas.investimentosMensais.map((v, i) => (
            <Input
              key={i}
              aria-label={`Investimento do mês ${i + 1}`}
              inputMode="decimal"
              className="h-8 px-1 text-[11px] text-center"
              placeholder={`${i + 1}`}
              value={v === 0 ? '' : formatarNumeroBrl(v)}
              onChange={(e) => {
                const n = parseNumeroBrl(e.target.value)
                const arr = [...premissas.investimentosMensais]
                arr[i] = n ?? 0
                set({ investimentosMensais: arr })
              }}
            />
          ))}
        </div>
        <p className="text-[11px] text-slate-400">M1 a M12 — opcional, descontado do resultado</p>
      </div>
    </div>
  )
}
