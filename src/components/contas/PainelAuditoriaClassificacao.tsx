import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Lightbulb, Loader2, Wand2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import { contasService } from '@/services/financeService'
import type { ClassificacaoDre, ContaRecord, LancamentoRecord } from '@/types/finance'
import {
  auditarClassificacaoDre,
  ROTULO_PROBLEMA,
  type AchadoClassificacao,
} from '@/lib/auditoriaClassificacao'

/**
 * Painel de auditoria da classificação da DRE Gerencial.
 *
 * Mostra as contas que estão no grupo errado — custo como despesa fixa é o caso
 * mais grave, porque infla a margem de contribuição e faz o ponto de equilíbrio
 * perder o sentido — e permite corrigir em lote, com o usuário vendo exatamente
 * o que muda antes de confirmar.
 *
 * A correção é uma alteração de cadastro (campo `classificacao_dre` da conta),
 * feita uma conta por vez pelo serviço. Nada de lançamento é tocado.
 */
export function PainelAuditoriaClassificacao({
  contas,
  lancamentos,
  onCorrigido,
}: {
  contas: ContaRecord[]
  lancamentos?: LancamentoRecord[]
  onCorrigido?: () => void
}) {
  const { toast } = useToast()
  const [selecionados, setSelecionados] = useState<Record<string, boolean>>({})
  const [salvando, setSalvando] = useState(false)

  // Valor lançado por conta, para ordenar pelo impacto real.
  const valoresPorConta = useMemo(() => {
    const mapa: Record<string, number> = {}
    for (const l of lancamentos || []) {
      if (l.estornado) continue
      const plano = l.expand?.plano_conta
      const contaId = plano?.expand?.conta?.id || plano?.conta || ''
      if (!contaId) continue
      mapa[contaId] = (mapa[contaId] || 0) + Math.abs(Number(l.valor) || 0)
    }
    return mapa
  }, [lancamentos])

  const auditoria = useMemo(
    () => auditarClassificacaoDre(contas, valoresPorConta),
    [contas, valoresPorConta],
  )

  const marcados = auditoria.achados.filter((a) => selecionados[a.contaId])
  const totalMarcado = marcados.reduce((s, a) => s + a.valorNoPeriodo, 0)

  const formatar = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  const alternar = (id: string) => setSelecionados((s) => ({ ...s, [id]: !s[id] }))

  const alternarTodos = () => {
    const todosMarcados = auditoria.achados.every((a) => selecionados[a.contaId])
    const novo: Record<string, boolean> = {}
    if (!todosMarcados) for (const a of auditoria.achados) novo[a.contaId] = true
    setSelecionados(novo)
  }

  const aplicarCorrecoes = async () => {
    if (marcados.length === 0) return
    setSalvando(true)
    let ok = 0
    const falhas: string[] = []
    try {
      for (const achado of marcados) {
        try {
          await contasService.update(achado.contaId, {
            classificacao_dre: achado.classificacaoSugerida as ClassificacaoDre,
          })
          ok++
        } catch (err) {
          falhas.push(achado.nome)
          console.error('Falha ao reclassificar conta', achado.nome, err)
        }
      }
      if (ok > 0) {
        toast({
          title: `${ok} conta(s) reclassificada(s)`,
          description: falhas.length
            ? `Falhou em: ${falhas.join(', ')}.`
            : 'As telas de DRE, ponto de equilíbrio e margem de contribuição já refletem a mudança.',
        })
        setSelecionados({})
        onCorrigido?.()
      } else {
        toast({
          variant: 'destructive',
          title: 'Nenhuma conta foi alterada',
          description: falhas.length ? `Falhou em: ${falhas.join(', ')}.` : 'Tente novamente.',
        })
      }
    } finally {
      setSalvando(false)
    }
  }

  if (!auditoria.temProblema) {
    return (
      <Card className="border-emerald-200 bg-emerald-50/50">
        <CardContent className="p-4 flex items-start gap-2 text-xs text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>Classificação em ordem.</strong> As {auditoria.contasExaminadas} contas de
            resultado estão no grupo certo da DRE Gerencial — nenhum custo apareceu como despesa
            fixa e nenhuma despesa financeira fora do grupo.
          </span>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-amber-200">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Classificação da DRE com problema ({auditoria.achados.length})
            </CardTitle>
            <CardDescription className="text-[11.5px] text-slate-600 mt-1">
              Contas no grupo errado mudam o resultado das telas em silêncio. Impacto no período:{' '}
              <strong className="font-mono">{formatar(auditoria.valorTotalAfetado)}</strong>. A
              correção altera apenas a classificação da conta — nenhum lançamento é tocado.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={alternarTodos} className="h-8 text-xs">
              {auditoria.achados.every((a) => selecionados[a.contaId])
                ? 'Desmarcar'
                : 'Marcar todas'}
            </Button>
            <Button
              size="sm"
              onClick={aplicarCorrecoes}
              disabled={marcados.length === 0 || salvando}
              className="h-8 text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
            >
              {salvando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              Corrigir {marcados.length > 0 ? `(${marcados.length})` : ''}
            </Button>
          </div>
        </div>
        {marcados.length > 0 && (
          <p className="text-[11px] text-amber-800 mt-2">
            Marcadas: {marcados.length} conta(s) somando{' '}
            <strong className="font-mono">{formatar(totalMarcado)}</strong>. Ao corrigir, o ponto de
            equilíbrio, a margem de contribuição e a DRE passam a usar o grupo certo.
          </p>
        )}
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-[11.5px]">
          <thead>
            <tr className="bg-slate-50 border-y border-slate-200">
              <th className="p-2 w-8"></th>
              <th className="p-2 text-left font-semibold text-slate-600">Conta</th>
              <th className="p-2 text-left font-semibold text-slate-600 whitespace-nowrap">Hoje</th>
              <th className="p-2 text-left font-semibold text-slate-600 whitespace-nowrap">
                Deveria ser
              </th>
              <th className="p-2 text-right font-semibold text-slate-600 whitespace-nowrap">
                Lançado
              </th>
              <th className="p-2 text-left font-semibold text-slate-600">Por quê</th>
            </tr>
          </thead>
          <tbody>
            {auditoria.achados.map((a: AchadoClassificacao) => (
              <tr key={a.contaId} className="border-b border-slate-100 last:border-0 align-top">
                <td className="p-2">
                  <input
                    type="checkbox"
                    checked={Boolean(selecionados[a.contaId])}
                    onChange={() => alternar(a.contaId)}
                    className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-amber-600"
                    aria-label={`Selecionar ${a.nome}`}
                  />
                </td>
                <td className="p-2">
                  <div className="font-semibold text-slate-800">{a.nome}</div>
                  <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                    {a.codigo && <span className="font-mono">{a.codigo}</span>}
                    <Badge variant="outline" className="text-[9.5px] px-1 py-0">
                      {ROTULO_PROBLEMA[a.tipo]}
                    </Badge>
                  </div>
                </td>
                <td className="p-2 whitespace-nowrap">
                  <span className="text-rose-700">
                    {a.classificacaoAtual || 'Automática (fixa)'}
                  </span>
                </td>
                <td className="p-2 whitespace-nowrap">
                  <span className="text-emerald-700 font-semibold">{a.classificacaoSugerida}</span>
                </td>
                <td className="p-2 text-right font-mono whitespace-nowrap">
                  {a.valorNoPeriodo > 0 ? formatar(a.valorNoPeriodo) : '—'}
                </td>
                <td className="p-2 text-slate-600 max-w-[380px]">
                  <p>{a.motivo}</p>
                  <p className="text-[10.5px] text-slate-400 mt-0.5">
                    Muda em: {a.telasAfetadas.join(' · ')}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
      <CardContent className="pt-0">
        <div className="rounded-lg bg-slate-50 border p-2.5 text-[11px] text-slate-600 flex items-start gap-2">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          <span>
            A sugestão vem do nome da conta. Se alguma estiver apontada errado, ajuste só ela em
            Plano de Contas: a auditoria respeita o que você decidir.
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
