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
import { Target } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { formatCurrency, formatNumber, formatPercent } from '@/lib/financeCalculations'
import { calcularPontoEquilibrio, classificarMargemSeguranca } from '@/lib/pontoEquilibrioCalculo'
import { AvisoSemDados, CabecalhoSecao, CardClicavel } from './resumoBase'
import { MESES_DO_ANO_PTBR, rotuloDestaqueBloco } from './rotulosPeriodo'

/**
 * Bloco "Ponto de Equilíbrio" da Apresentação (imediatamente após o bloco de
 * Faturamento). Usa o MESMO motor da tela gerencial /gerencial/ponto-equilibrio
 * (calcularPontoEquilibrio → matriz oficial da DRE Gerencial), a partir dos
 * lançamentos/contas/plano já carregados pelo hook useResumosApresentacao —
 * nenhuma consulta nova e nenhuma regra de cálculo duplicada.
 *
 * Recorte do seletor de mês da Apresentação: com mês ativo, exibe a linha do
 * mês da matriz oficial (mesma fonte dos totais anuais); "Ano inteiro" mostra
 * os totais consolidados do exercício.
 */

const CINZA_BARRA = '#cbd5e1'

const COR_STATUS = {
  verde: 'text-emerald-700 dark:text-emerald-400',
  ambar: 'text-amber-700 dark:text-amber-400',
  vermelho: 'text-red-600 dark:text-red-400',
  neutro: '',
} as const

function cabecalhoKpi(label: string, valor: string, corValor = '') {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className={`mt-1 text-lg font-bold tabular-nums ${corValor}`}>{valor}</div>
    </div>
  )
}

export function BlocoPontoEquilibrio({
  lancamentos,
  contas,
  planoContas,
  ano,
  carregando,
  empresaSelecionada,
  mesFiltro,
}: {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  ano: number
  carregando: boolean
  empresaSelecionada: boolean
  mesFiltro?: number | null
}) {
  const resultado = useMemo(
    () => calcularPontoEquilibrio({ lancamentos, contas, planoContas, anoAtual: ano }),
    [lancamentos, contas, planoContas, ano],
  )

  const anoAtivo = resultado?.anoAtivo ?? null
  // Linha do mês ativo na mesma matriz usada pelos totais do ano (motores oficiais).
  const mesAtivo = useMemo(
    () => (mesFiltro ? (anoAtivo?.meses.find((m) => m.mes === mesFiltro) ?? null) : null),
    [anoAtivo, mesFiltro],
  )

  const resumo = mesAtivo ?? anoAtivo
  const temDados = mesFiltro ? !!mesAtivo?.temMovimento : !!anoAtivo?.temDados

  const pontoEquilibrio = mesAtivo
    ? mesAtivo.pontoEquilibrio
    : (anoAtivo?.pontoEquilibrioAnual ?? null)
  const margemValor = mesAtivo ? mesAtivo.margemValor : (anoAtivo?.margemTotal ?? 0)
  const margemPercentual = mesAtivo
    ? mesAtivo.margemPercentual
    : (anoAtivo?.margemAnualPercentual ?? null)
  const margemSeguranca = mesAtivo
    ? mesAtivo.margemSegurancaPercentual
    : (anoAtivo?.margemSegurancaAnualPercentual ?? null)
  const gao = mesAtivo
    ? mesAtivo.grauAlavancagemOperacional
    : (anoAtivo?.grauAlavancagemAnual ?? null)
  const receita = mesAtivo ? mesAtivo.receita : (anoAtivo?.totalReceita ?? 0)

  const rotuloPeriodo = mesFiltro ? `${MESES_DO_ANO_PTBR[mesFiltro - 1]}/${ano}` : `Ano ${ano}`

  // Mini-gráfico compacto: resultado mensal (receita − fixas − variáveis),
  // na cor conforme lucro/prejuízo; com mês ativo, mostra só aquele mês.
  const dadosGrafico = useMemo(() => {
    if (!anoAtivo) return []
    return anoAtivo.meses
      .filter((m) => !mesFiltro || m.mes === mesFiltro)
      .map((m) => ({
        mes: m.chave.slice(5),
        mesNumero: m.mes,
        valor: m.resultado,
      }))
  }, [anoAtivo, mesFiltro])

  return (
    <CardClicavel
      to="/gerencial/ponto-equilibrio"
      rotulo="Ver detalhes do Ponto de Equilíbrio"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="3º"
          titulo="Ponto de Equilíbrio"
          icone={Target}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !resumo || !temDados ? (
            <AvisoSemDados
              mensagem={
                mesFiltro
                  ? `Sem movimento no Ponto de Equilíbrio em ${rotuloPeriodo} para a empresa e exercício selecionados no filtro global. Registre lançamentos de receita ou de despesa para exibir este resumo.`
                  : 'Sem lançamentos apurados para a empresa e exercício selecionados no filtro global. Registre lançamentos de receita ou de despesa para exibir este resumo.'
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                {cabecalhoKpi(
                  `Ponto de Equilíbrio (${rotuloPeriodo})`,
                  pontoEquilibrio === null ? '—' : formatCurrency(pontoEquilibrio),
                )}
                {cabecalhoKpi(
                  `Margem de Contribuição (${rotuloPeriodo})`,
                  formatCurrency(margemValor),
                )}
                {cabecalhoKpi(
                  'Margem de Contribuição (%)',
                  margemPercentual === null ? '—' : formatPercent(margemPercentual, 2),
                )}
                {cabecalhoKpi(
                  `Margem de Segurança (${rotuloPeriodo})`,
                  margemSeguranca === null ? '—' : `${formatNumber(margemSeguranca, 2)}%`,
                  margemSeguranca === null
                    ? ''
                    : COR_STATUS[classificarMargemSeguranca(margemSeguranca)],
                )}
                {cabecalhoKpi('Receita do período', formatCurrency(receita))}
              </div>
              {pontoEquilibrio === null && (
                <AvisoSemDados
                  mensagem={
                    mesFiltro
                      ? `O Ponto de Equilíbrio em ${rotuloPeriodo} fica indefinido: a margem de contribuição do período não é positiva (ou não há despesas fixas). A tela completa detalha o cálculo mês a mês.`
                      : 'O Ponto de Equilíbrio do exercício fica indefinido: a margem de contribuição anual não é positiva (ou não há despesas fixas). A tela completa detalha o cálculo mês a mês.'
                  }
                />
              )}
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Resultado mensal (receita − fixas − variáveis) {ano}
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
                        fill="#10b981"
                        radius={[3, 3, 0, 0]}
                        aria-label={`Resultado mensal ${ano}`}
                      >
                        {dadosGrafico.map((entrada) => (
                          <Cell
                            key={entrada.mes}
                            fill={entrada.valor >= 0 ? '#10b981' : '#ef4444'}
                            fillOpacity={entrada.valor !== 0 ? 1 : 0.5}
                            aria-label={`Resultado de ${entrada.mes}`}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              {gao !== null && (
                <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                  GAO (grau de alavancagem operacional) do período:{' '}
                  <span className="font-semibold tabular-nums">{formatNumber(gao, 2)}x</span> —
                  margem de contribuição dividida pelo resultado. A tela completa mostra a matriz
                  mês a mês, a margem de segurança e o comparativo entre anos.
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}
