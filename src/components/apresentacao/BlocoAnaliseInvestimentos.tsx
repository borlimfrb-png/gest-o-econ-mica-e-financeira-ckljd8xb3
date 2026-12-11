import { useMemo } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts'
import { Coins } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import { somarComprasCentroCusto } from '@/lib/simuladorRegimesCalculo'
import { calcularPercentualFaturamento } from '@/lib/despesasFixasCalculo'
import { formatCurrency, formatPercent } from '@/lib/financeCalculations'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { AvisoSemDados, CabecalhoSecao, CardClicavel } from './resumoBase'
import { MESES_DO_ANO_PTBR, rotuloDestaqueBloco } from './rotulosPeriodo'

/** Centros de investimento analisados — MESMOS da tela gerencial /gerencial/analise-investimentos. */
const CENTROS_INVESTIMENTO = ['CC-127', 'CC-128'] as const

const AZUL_BARRA = '#3b82f6'
const CINZA_BARRA = '#cbd5e1'

interface PropsBlocoInvestimentos {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  ano: number
  carregando: boolean
  empresaSelecionada: boolean
  /** Mês (1–12) do recorte mensal na Apresentação; null/undefined = ano inteiro. */
  mesFiltro?: number | null
}

/** Nome do centro a partir do expand do plano de contas (sem consulta nova). */
function nomeCentroPorCodigo(codigo: string, planoContas: PlanoContaRecord[]): string {
  for (const p of planoContas) {
    const centro = (p as unknown as { expand?: { centro?: { codigo?: string; nome?: string } } })
      .expand?.centro
    if (centro?.codigo && centro.codigo.toUpperCase().includes(codigo)) {
      return centro.nome?.trim() || codigo
    }
  }
  return codigo
}

// ============================================================
// 4º BLOCO: ANÁLISE DOS INVESTIMENTOS (resumo)
// Mesmo motor da tela gerencial Análise dos Investimentos:
// somarComprasCentroCusto (CC-127 e CC-128) + percentual sobre o
// faturamento da matriz oficial da DRE Gerencial. Os lançamentos,
// contas e plano de contas já vêm carregados do useResumosApresentacao
// (grupo ativo soma as empresas por empresasIdsAtivas) — nenhuma
// consulta nova ao banco.
// ============================================================
export function BlocoAnaliseInvestimentos({
  lancamentos,
  contas,
  planoContas,
  ano,
  carregando,
  empresaSelecionada,
  mesFiltro,
}: PropsBlocoInvestimentos) {
  // Faturamento por mês: MESMA fonte da tela gerencial — grupo "Receita"
  // da matriz da DRE Gerencial, jan–dez do exercício.
  const receitaPorMes = useMemo(() => {
    if (!lancamentos.length) return {} as Record<string, number>
    const matriz = calcularDreGerencialMatriz(
      lancamentos,
      contas,
      gerarListaMeses(ano, 1, 12),
      planoContas,
      { tipoRelatorio: 'dre' },
    )
    const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
    return grupoReceita?.valoresPorMes ?? {}
  }, [lancamentos, contas, planoContas, ano])

  // Investido por centro no ano inteiro (motor oficial da tela gerencial).
  const totaisPorCentro = useMemo(
    () =>
      CENTROS_INVESTIMENTO.map((codigo) => ({
        codigo,
        nome: nomeCentroPorCodigo(codigo, planoContas),
        resultado: somarComprasCentroCusto({
          ano,
          lancamentos,
          contas,
          planoContas,
          centros: [],
          codigoCentro: codigo,
        }),
      })),
    [ano, lancamentos, contas, planoContas],
  )

  // Investido mês a mês (soma dos dois centros), para o mini-gráfico.
  const investidoPorMes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const chave = `${ano}-${String(i + 1).padStart(2, '0')}`
        const doMes = lancamentos.filter((l) => l.data?.slice(0, 7) === chave)
        return Number(
          CENTROS_INVESTIMENTO.reduce(
            (acc, codigo) =>
              acc +
              somarComprasCentroCusto({
                ano,
                lancamentos: doMes,
                contas,
                planoContas,
                centros: [],
                codigoCentro: codigo,
              }).total,
            0,
          ),
        )
      }),
    [ano, lancamentos, contas, planoContas],
  )

  const totalAno = totaisPorCentro.reduce((acc, c) => acc + c.resultado.total, 0)
  const faturamentoAno = useMemo(
    () => gerarListaMeses(ano, 1, 12).reduce((acc, m) => acc + (receitaPorMes[m.chave] || 0), 0),
    [ano, receitaPorMes],
  )

  // Recorte ativo: mês do seletor ou ano inteiro (totais anuais).
  const totalPeriodo = mesFiltro ? investidoPorMes[mesFiltro - 1] || 0 : totalAno
  const faturamentoPeriodo = mesFiltro
    ? receitaPorMes[`${ano}-${String(mesFiltro).padStart(2, '0')}`] || 0
    : faturamentoAno
  const percentual = calcularPercentualFaturamento(totalPeriodo, faturamentoPeriodo)

  // Por centro no recorte ativo (memo evita recalcular dentro do render).
  const totaisPorCentroPeriodo = useMemo(
    () =>
      totaisPorCentro.map((c) => {
        if (!mesFiltro) return c.resultado.total
        const doMes = lancamentos.filter(
          (l) => l.data?.slice(0, 7) === `${ano}-${String(mesFiltro).padStart(2, '0')}`,
        )
        return somarComprasCentroCusto({
          ano,
          lancamentos: doMes,
          contas,
          planoContas,
          centros: [],
          codigoCentro: c.codigo,
        }).total
      }),
    [totaisPorCentro, mesFiltro, lancamentos, ano, contas, planoContas],
  )

  const dadosGrafico = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        mes: String(i + 1).padStart(2, '0'),
        mesNumero: i + 1,
        valor: investidoPorMes[i] || 0,
      })).filter((m) => !mesFiltro || m.mesNumero === mesFiltro),
    [investidoPorMes, mesFiltro],
  )

  return (
    <CardClicavel
      to="/gerencial/analise-investimentos"
      rotulo="Ver detalhes da Análise dos Investimentos"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="4º"
          titulo="Análise dos Investimentos"
          icone={Coins}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : totalPeriodo <= 0 ? (
            <AvisoSemDados mensagem="Sem lançamentos nos centros de investimento (CC-127 e CC-128) no período selecionado. Registre lançamentos nesses centros de custo na tela gerencial Análise dos Investimentos para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {mesFiltro
                      ? `Investido em ${MESES_DO_ANO_PTBR[mesFiltro - 1]}/${ano}`
                      : `Investido em ${ano}`}
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(totalPeriodo)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    % sobre o faturamento
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {percentual === null ? '—' : formatPercent(percentual, 2)}
                  </div>
                </div>
                {totaisPorCentro.map((c, indice) => {
                  const totalCentro = totaisPorCentroPeriodo[indice] ?? 0
                  return (
                    <div key={c.codigo} className="rounded-lg border p-3">
                      <div className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        {c.codigo} — {c.nome}
                      </div>
                      <div className="mt-1 text-lg font-bold tabular-nums">
                        {totalCentro > 0 ? formatCurrency(totalCentro) : '—'}
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Investimento mensal {ano}
                </div>
                <div className="h-28 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dadosGrafico} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="mes" tick={{ fontSize: 10 }} interval={0} />
                      <YAxis tick={{ fontSize: 10 }} width={62} hide />
                      <Tooltip
                        formatter={(v: number | string) => formatCurrency(Number(v))}
                        labelFormatter={(l) => `Mês: ${String(l)}`}
                      />
                      <Bar
                        dataKey="valor"
                        fill={AZUL_BARRA}
                        radius={[3, 3, 0, 0]}
                        aria-label={`Investimento mensal nos centros de custo ${ano}`}
                      >
                        {dadosGrafico.map((entrada) => (
                          <Cell
                            key={entrada.mes}
                            fill={entrada.valor !== 0 ? AZUL_BARRA : CINZA_BARRA}
                            aria-label={`Investimento em ${entrada.mes}/${ano}`}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                Mesma apuração da tela gerencial Análise dos Investimentos: gastos nos centros de
                custo CC-127 e CC-128, com percentual sobre o faturamento da DRE Gerencial. A tela
                completa mostra o hidrômetro por centro, a tendência mensal e o impacto no fluxo de
                caixa.
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}
