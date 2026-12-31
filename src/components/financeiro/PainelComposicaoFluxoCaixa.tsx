import { useRef, useState } from 'react'

/**
 * Painel de composição do Fluxo de Caixa (31/12/2026).
 *
 * Pedido do escritório: "o Fluxo de Caixa tem que receber os lançamentos do
 * Contas a Pagar e do Contas a Receber e mais o saldo dos bancos".
 *
 * Mostra, em duas colunas, de onde o saldo vem:
 *
 *   REALIZADO (dinheiro que já se moveu)
 *     • Saldo das contas bancárias — soma de saldo_inicial + movimentos do
 *       Controle Bancário; é o ponto de partida do acumulado quando existe
 *       conta cadastrada.
 *     • Entradas realizadas — baixas de títulos a receber + lançamentos de
 *       caixa + depósitos bancários.
 *     • Saídas realizadas — baixas de títulos a pagar + lançamentos de caixa +
 *       retiradas bancárias.
 *     ─────────────────────────────────────────────
 *     = Saldo realizado
 *
 *   PREVISÃO (dinheiro que ainda vai se mover)
 *     • A receber — saldo dos títulos a receber ainda em aberto.
 *     • A pagar — saldo dos títulos a pagar ainda em aberto.
 *     ─────────────────────────────────────────────
 *     = Saldo projetado (realizado + o que está em aberto)
 *
 * A separação é deliberada: previsão NUNCA entra no saldo realizado, porque o
 * dinheiro ainda não existe. Misturar os dois é o erro clássico de fluxo de
 * caixa e faz o dono achar que tem caixa que não tem.
 *
 * O detalhe por conta bancária abre em um popover (nenhum dado é escondido,
 * só não ocupa a tela o tempo todo).
 */
export interface SaldoContaDetalhe {
  id: string
  nome: string
  saldo: number
}

interface Props {
  saldoBancos: number
  contasSaldos: SaldoContaDetalhe[]
  entradasRealizadas: number
  saidasRealizadas: number
  saldoRealizado: number
  aReceber: number
  aPagar: number
  saldoProjetado: number
  /** Saldo inicial digitado à mão, exibido quando não há conta bancária. */
  saldoInicialManual: number
  formatar: (v: number) => string
}

export function PainelComposicaoFluxoCaixa({
  saldoBancos,
  contasSaldos,
  entradasRealizadas,
  saidasRealizadas,
  saldoRealizado,
  aReceber,
  aPagar,
  saldoProjetado,
  saldoInicialManual,
  formatar,
}: Props) {
  const [detalheAberto, setDetalheAberto] = useState(false)
  const temBanco = contasSaldos.length > 0
  const refDetalhe = useRef<HTMLDivElement | null>(null)

  const linha = 'flex items-baseline justify-between gap-3 py-1.5'
  const rotulo = 'text-xs text-slate-600'
  const valor = 'text-sm font-semibold tabular-nums text-slate-800'
  const total = 'flex items-baseline justify-between gap-3 border-t border-slate-300 py-2'
  const rotuloTotal = 'text-xs font-bold uppercase tracking-wide text-slate-700'
  const valorTotal = 'text-base font-bold tabular-nums'

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {/* REALIZADO */}
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Realizado — dinheiro que já se moveu
          </p>
          {temBanco && (
            <div className="relative" ref={refDetalhe}>
              <button
                type="button"
                onClick={() => setDetalheAberto((v) => !v)}
                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                aria-expanded={detalheAberto}
              >
                {contasSaldos.length} conta{contasSaldos.length > 1 ? 's' : ''}
              </button>
              {detalheAberto && (
                <div className="absolute right-0 z-20 mt-1 w-64 rounded-md border bg-white p-2 shadow-lg">
                  {contasSaldos.map((c) => (
                    <div key={c.id} className="flex justify-between gap-2 py-1 text-xs">
                      <span className="truncate text-slate-600">{c.nome}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatar(c.saldo)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={linha}>
          <span className={rotulo}>
            {temBanco ? 'Saldo das contas bancárias' : 'Saldo inicial informado'}
          </span>
          <span className={valor}>{formatar(temBanco ? saldoBancos : saldoInicialManual)}</span>
        </div>
        <div className={linha}>
          <span className={rotulo}>Entradas realizadas</span>
          <span className={`${valor} text-emerald-700`}>+ {formatar(entradasRealizadas)}</span>
        </div>
        <div className={linha}>
          <span className={rotulo}>Saídas realizadas</span>
          <span className={`${valor} text-red-700`}>− {formatar(saidasRealizadas)}</span>
        </div>
        <div className={total}>
          <span className={rotuloTotal}>Saldo realizado</span>
          <span
            className={`${valorTotal} ${saldoRealizado >= 0 ? 'text-slate-800' : 'text-red-600'}`}
          >
            {formatar(saldoRealizado)}
          </span>
        </div>
      </div>

      {/* PREVISÃO */}
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-3.5">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Previsão — títulos ainda em aberto
        </p>
        <div className={linha}>
          <span className={rotulo}>A receber (Contas a Receber)</span>
          <span className={`${valor} text-emerald-700`}>+ {formatar(aReceber)}</span>
        </div>
        <div className={linha}>
          <span className={rotulo}>A pagar (Contas a Pagar)</span>
          <span className={`${valor} text-red-700`}>− {formatar(aPagar)}</span>
        </div>
        <div className={total}>
          <span className={rotuloTotal}>Saldo projetado</span>
          <span
            className={`${valorTotal} ${saldoProjetado >= 0 ? 'text-slate-800' : 'text-red-600'}`}
          >
            {formatar(saldoProjetado)}
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          Realizado + o que está em aberto. A previsão não entra no saldo realizado: o dinheiro
          ainda não existe.
        </p>
      </div>
    </div>
  )
}

export default PainelComposicaoFluxoCaixa
