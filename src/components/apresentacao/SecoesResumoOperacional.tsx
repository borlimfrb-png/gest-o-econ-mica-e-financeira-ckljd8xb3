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
import { Droplets, LineChart as LineChartIcon, TrendingDown, Wallet } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  calcularAnaliseDespesasFixas,
  type DespesasFixasAnaliseResultado,
} from '@/lib/despesasFixasCalculo'
import {
  calcularAnaliseDespesasVariaveis,
  type DespesasVariaveisAnaliseResultado,
} from '@/lib/despesasVariaveisCalculo'
import { calcularFluxoCaixaDre, type FluxoCaixaDreResultado } from '@/lib/fluxoCaixaDreCalculo'
import {
  calcularMargemContribuicao,
  type MargemContribuicaoResultado,
} from '@/lib/margemContribuicaoCalculo'
import type { MesItem } from '@/lib/dreGerencialTypes'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { formatCurrency, formatPercent } from '@/lib/financeCalculations'
import { AvisoSemDados, CabecalhoSecao, CardClicavel } from './resumoBase'
import {
  BlocoComparativoResumo,
  COLUNAS_DESPESAS_FIXAS,
  COLUNAS_DESPESAS_VARIAVEIS,
  COLUNAS_FLUXO_CAIXA,
  COLUNAS_MARGEM_CONTRIBUICAO,
} from './BlocoComparativoResumo'
import type { AnoResumoComparado } from '@/lib/comparativoResumosApresentacao'
import { rotuloDestaqueBloco } from './rotulosPeriodo'
import {
  GraficoFluxoCaixaMensal,
  GraficoMargemContribuicaoMensal,
  useDadosGraficoFluxoMensal,
  useDadosGraficoMargemContribuicao,
} from './GraficosResumoMensal'

/** Dados do comparativo entre anos, calculados na seção (SecoesResumoExecutivo). */
export interface ComparativoResumoProps {
  comparativo?: { dadosPorAno: AnoResumoComparado[]; anoBase: number } | null
}

const VERDE_BARRA = '#10b981'
const VERDE_CLARO_BARRA = '#a7f3d0'
const AZUL_BARRA = '#3b82f6'
const CINZA_BARRA = '#cbd5e1'

interface PropsBlocoBase {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  meses: MesItem[]
  ano: number
  carregando: boolean
  empresaSelecionada: boolean
  comparativo?: ComparativoResumoProps['comparativo']
  /** Mês (1–12) do recorte mensal na Apresentação; null/undefined = ano inteiro. */
  mesFiltro?: number | null
}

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

function graficoMensalCompacto({
  dados,
  cor,
  ariaSerie,
}: {
  dados: { mes: string; mesNumero: number; valor: number }[]
  cor: string
  ariaSerie: string
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {ariaSerie}
      </div>
      <div className="h-28 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="mes" tick={{ fontSize: 10 }} interval={0} />
            <YAxis tick={{ fontSize: 10 }} width={62} hide />
            <Tooltip
              formatter={(v: number | string) => formatCurrency(Number(v))}
              labelFormatter={(l) => `Mês: ${String(l)}`}
            />
            <Bar dataKey="valor" fill={cor} radius={[3, 3, 0, 0]} aria-label={ariaSerie}>
              {dados.map((entrada) => (
                <Cell
                  key={entrada.mes}
                  fill={entrada.valor !== 0 ? cor : CINZA_BARRA}
                  aria-label={ariaSerie}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ============================================================
// 5º BLOCO: ANÁLISE DAS DESPESAS FIXAS (resumo)
// ============================================================
export function BlocoDespesasFixas({
  lancamentos,
  contas,
  planoContas,
  meses,
  ano,
  carregando,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: PropsBlocoBase) {
  const analise = useMemo<DespesasFixasAnaliseResultado | null>(
    () => calcularAnaliseDespesasFixas(lancamentos, contas, meses, planoContas),
    [lancamentos, contas, meses, planoContas],
  )

  const temDados = !!analise?.temDespesasFixas

  // Principal grupo/conta: a conta de maior total no período (mesma lista da tela oficial)
  const principalConta = useMemo(() => {
    if (!temDados || !analise) return null
    const ordenadas = [...analise.contas].sort((a, b) => b.totalPeriodo - a.totalPeriodo)
    return ordenadas[0] ?? null
  }, [analise, temDados])

  // Variação vs. período anterior: 12 meses imediatamente anteriores ao exercício
  const mesesAnteriores = useMemo(() => {
    const lista: MesItem[] = []
    for (let i = 1; i <= 12; i++) {
      let m = 1 - i
      let a = ano
      while (m < 1) {
        m += 12
        a -= 1
      }
      lista.push({
        ano: a,
        mes: m,
        chave: `${a}-${String(m).padStart(2, '0')}`,
        rotuloCurto: '',
        rotuloCompleto: '',
      })
    }
    return lista.reverse()
  }, [ano])

  const analiseAnterior = useMemo<DespesasFixasAnaliseResultado | null>(
    () => calcularAnaliseDespesasFixas(lancamentos, contas, mesesAnteriores, planoContas),
    [lancamentos, contas, mesesAnteriores, planoContas],
  )

  const variacao = useMemo(() => {
    const anterior = analiseAnterior?.totalDespesasFixasPeriodo ?? 0
    if (anterior <= 0) return null
    return (((analise?.totalDespesasFixasPeriodo ?? 0) - anterior) / anterior) * 100
  }, [analise, analiseAnterior])

  const dadosGrafico = useMemo(() => {
    if (!analise) return []
    return analise.meses.map((m) => ({
      mes: m.chave.slice(5),
      mesNumero: m.mes,
      valor: analise.totalDespesasFixasPorMes[m.chave] || 0,
    }))
  }, [analise])

  return (
    <CardClicavel
      to="/gerencial/despesas-fixas"
      rotulo="Ver detalhes da Análise das Despesas Fixas"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="5º"
          titulo="Análise das Despesas Fixas"
          icone={Wallet}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !temDados ? (
            <AvisoSemDados mensagem="Sem despesas fixas lançadas para a empresa e exercício selecionados no filtro global. Registre lançamentos com conta classificada como 'Despesa Fixa' para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {cabecalhoKpi(
                  'Total do período',
                  formatCurrency(analise!.totalDespesasFixasPeriodo),
                )}
                {cabecalhoKpi(
                  '% sobre o faturamento',
                  analise!.percentualTotalPeriodo === null
                    ? '—'
                    : formatPercent(analise!.percentualTotalPeriodo, 2),
                )}
                {cabecalhoKpi('Principal conta', principalConta ? principalConta.nome : '—')}
                {cabecalhoKpi(
                  'Variação vs. 12 meses anteriores',
                  variacao === null ? '—' : `${variacao > 0 ? '+' : ''}${variacao.toFixed(1)}%`,
                  variacao === null
                    ? ''
                    : variacao > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400',
                )}
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_DESPESAS_FIXAS}
                />
              )}
              {graficoMensalCompacto({
                dados: dadosGrafico,
                cor: VERDE_BARRA,
                ariaSerie: `Despesas fixas mensais ${ano}`,
              })}
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// 6º BLOCO: DESPESAS VARIÁVEIS (resumo)
// ============================================================
export function BlocoDespesasVariaveis({
  lancamentos,
  contas,
  planoContas,
  meses,
  ano,
  carregando,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: PropsBlocoBase) {
  const analise = useMemo<DespesasVariaveisAnaliseResultado | null>(
    () => calcularAnaliseDespesasVariaveis(lancamentos, contas, meses, planoContas),
    [lancamentos, contas, meses, planoContas],
  )

  const temDados = !!analise?.temDespesasVariaveis

  const dadosGrafico = useMemo(() => {
    if (!analise) return []
    return analise.meses.map((m) => ({
      mes: m.chave.slice(5),
      mesNumero: m.mes,
      valor: analise.totalDespesasVariaveisPorMes[m.chave] || 0,
    }))
  }, [analise])

  return (
    <CardClicavel
      to="/gerencial/despesas-variaveis"
      rotulo="Ver detalhes das Despesas Variáveis"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="6º"
          titulo="Despesas Variáveis"
          icone={TrendingDown}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !temDados ? (
            <AvisoSemDados mensagem="Sem despesas variáveis lançadas para a empresa e exercício selecionados no filtro global. Registre lançamentos com conta classificada como 'Despesa Variável' para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {cabecalhoKpi(
                  'Total do período',
                  formatCurrency(analise!.totalDespesasVariaveisPeriodo),
                )}
                {cabecalhoKpi(
                  '% sobre o faturamento',
                  analise!.percentualTotalPeriodo === null
                    ? '—'
                    : formatPercent(analise!.percentualTotalPeriodo, 2),
                )}
                {cabecalhoKpi(
                  'Faturamento do período',
                  formatCurrency(analise!.faturamentoTotalPeriodo),
                )}
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_DESPESAS_VARIAVEIS}
                />
              )}
              {graficoMensalCompacto({
                dados: dadosGrafico,
                cor: AZUL_BARRA,
                ariaSerie: `Despesas variáveis mensais ${ano}`,
              })}
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// 7º BLOCO: ANÁLISE DA MARGEM DE CONTRIBUIÇÃO (resumo)
// ============================================================
export function BlocoMargemContribuicao({
  lancamentos,
  contas,
  planoContas,
  ano,
  carregando,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: Omit<PropsBlocoBase, 'meses'>) {
  const resultado = useMemo<MargemContribuicaoResultado | null>(
    () =>
      calcularMargemContribuicao({
        lancamentos,
        contas,
        planoContas,
        anoAtual: ano,
        mesFiltro: mesFiltro ?? undefined,
      }),
    [lancamentos, contas, planoContas, ano, mesFiltro],
  )

  const anoAtivo = resultado?.anoAtivo ?? null
  const temDados = !!anoAtivo?.temDados

  // Série mensal da MC (receita − variáveis), derivada da matriz DRE
  // (lancamentos já carregados — sem nova consulta ao banco).
  const dadosGraficoMc = useDadosGraficoMargemContribuicao(anoAtivo, ano)

  return (
    <CardClicavel
      to="/gerencial/margem-contribuicao"
      rotulo="Ver detalhes da Análise da Margem de Contribuição"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="7º"
          titulo="Análise da Margem de Contribuição"
          icone={LineChartIcon}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !temDados || !anoAtivo ? (
            <AvisoSemDados mensagem="Sem receitas e despesas variáveis suficientes para apurar a margem de contribuição do exercício selecionado. Registre lançamentos de receita e de despesa variável para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {cabecalhoKpi('Margem de Contribuição (R$)', formatCurrency(anoAtivo.margemTotal))}
                {cabecalhoKpi(
                  'Margem de Contribuição (%)',
                  anoAtivo.margemAnualPercentual === null
                    ? '—'
                    : formatPercent(anoAtivo.margemAnualPercentual, 2),
                )}
                {cabecalhoKpi('Receita do período', formatCurrency(anoAtivo.totalReceita))}
                {cabecalhoKpi(
                  'Despesas Variáveis',
                  formatCurrency(anoAtivo.totalDespesasVariaveis),
                )}
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_MARGEM_CONTRIBUICAO}
                />
              )}
              <GraficoMargemContribuicaoMensal
                dados={dadosGraficoMc}
                titulo={`Margem de contribuição mensal ${ano}`}
              />
              <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                A margem de contribuição da tela oficial parte de: Receita − despesas variáveis,
                conta a conta do plano, igual ao cálculo matricial da DRE Gerencial. A tela completa
                mostra a evolução mensal, o comparativo entre anos e o ponto de equilíbrio por
                unidades/venda.
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// 8º BLOCO: FLUXO DE CAIXA DRE (resumo)
// ============================================================
export function BlocoFluxoCaixaDre({
  lancamentos,
  contas,
  planoContas,
  meses,
  ano,
  carregando,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: PropsBlocoBase) {
  const fluxo = useMemo<FluxoCaixaDreResultado | null>(
    () => calcularFluxoCaixaDre(lancamentos, contas, meses, planoContas),
    [lancamentos, contas, meses, planoContas],
  )

  const temDados = useMemo(() => {
    if (!fluxo) return false
    return (
      fluxo.fluxoCaixaTotal.totalPeriodo !== 0 ||
      fluxo.entradasOperacionais.totalPeriodo !== 0 ||
      fluxo.entradasFinanceiras.totalPeriodo !== 0
    )
  }, [fluxo])

  const dadosGrafico = useDadosGraficoFluxoMensal(fluxo, ano)

  return (
    <CardClicavel
      to="/gerencial/fluxo-caixa"
      rotulo="Ver detalhes do Fluxo de Caixa DRE"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="8º"
          titulo="Fluxo de Caixa DRE"
          icone={Droplets}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !fluxo || !temDados ? (
            <AvisoSemDados mensagem="Sem movimento apurado para a empresa e exercício selecionados no filtro global. Registre lançamentos (receitas, despesas ou movimentos financeiros) para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {cabecalhoKpi(
                  'Entradas do período',
                  formatCurrency(
                    fluxo.entradasOperacionais.totalPeriodo +
                      fluxo.entradasFinanceiras.totalPeriodo,
                  ),
                )}
                {cabecalhoKpi(
                  'Saídas do período',
                  formatCurrency(
                    Math.abs(
                      fluxo.saidasOperacionais.totalPeriodo + fluxo.saidasFinanceiras.totalPeriodo,
                    ),
                  ),
                )}
                {cabecalhoKpi(
                  'Saldo do período',
                  formatCurrency(fluxo.fluxoCaixaTotal.totalPeriodo),
                  fluxo.fluxoCaixaTotal.totalPeriodo >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400',
                )}
                {cabecalhoKpi(
                  'Saldo acumulado final',
                  formatCurrency(fluxo.saldoAcumulado.saldoFinal),
                )}
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_FLUXO_CAIXA}
                />
              )}
              <GraficoFluxoCaixaMensal
                dados={dadosGrafico}
                titulo={`Fluxo de caixa mensal ${ano}`}
              />
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}
