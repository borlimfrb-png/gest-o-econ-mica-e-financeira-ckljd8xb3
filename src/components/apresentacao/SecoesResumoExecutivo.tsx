import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useFilter } from '@/contexts/FilterContext'
import { useResumosApresentacao } from '@/hooks/use-resumos-apresentacao'
import {
  compararCentroTipoConta,
  GRUPOS_DRE_ORDEM,
  SINAL_MULTIPLICADOR_GRUPO,
  TITULOS_GRUPOS_DRE,
} from '@/lib/dreGerencialTypes'

import { MESES_ROTULOS } from '@/lib/analiseFaturamentoCalculo'
import {
  calcularBalanco,
  calcularDre,
  calcularIndicadores,
  consolidarBalancoAnual,
  consolidarDreAnual,
  formatCurrency,
  formatNumber,
  formatPercent,
} from '@/lib/financeCalculations'
import type { BalancoRecord, DreRecord } from '@/types/finance'
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Percent,
  TrendingUp,
} from 'lucide-react'
import {
  BlocoDespesasFixas,
  BlocoDespesasVariaveis,
  BlocoFluxoCaixaDre,
  BlocoMargemContribuicao,
  ComparativoResumoProps,
} from './SecoesResumoOperacional'
import { BlocoPontoEquilibrio } from './BlocoPontoEquilibrio'
import { BlocoAnaliseInvestimentos } from './BlocoAnaliseInvestimentos'
import {
  BlocoComparativoResumo,
  COLUNAS_DRE,
  COLUNAS_FATURAMENTO,
  COLUNAS_RENTABILIDADE,
} from './BlocoComparativoResumo'
import { BarraComparativoAnosResumos } from './BarraComparativoAnosResumos'
import {
  GraficoDreMensal,
  GraficoMargemMensal,
  useDadosGraficoDreMensal,
  useDadosGraficoMargemMensal,
} from './GraficosResumoMensal'
import {
  calcularComparativoResumosAnos,
  extrairAnosDisponiveisResumos,
  type AnoResumoComparado,
} from '@/lib/comparativoResumosApresentacao'
import { MESES_DO_ANO_PTBR, rotuloDestaqueBloco } from './rotulosPeriodo'

interface SecoesResumoExecutivoProps {
  balancos: BalancoRecord[]
  dres: DreRecord[]
  empresaNome?: string
}

// ============================================================
// Faixas de Rentabilidade — cópia fiel de SecaoRentabilidadeHub
// (ROE ≥15/5 · ROA ≥8/3 · MB ≥40/20 · ML ≥10/5 · Giro ≥1,0/0,5 · EBITDA ≥10/0)
// ============================================================
type Faixa = 'verde' | 'ambar' | 'vermelho' | 'indefinido'

interface LimiarFaixa {
  verde: number
  ambar: number
}

const LIMIARES_RENTABILIDADE: Record<string, LimiarFaixa> = {
  roe: { verde: 15, ambar: 5 },
  roa: { verde: 8, ambar: 3 },
  'margem-bruta': { verde: 40, ambar: 20 },
  'margem-liquida': { verde: 10, ambar: 5 },
  'giro-ativo': { verde: 1.0, ambar: 0.5 },
  'margem-ebitda': { verde: 10, ambar: 0 },
}

function getStatus(val: number | null, lim: LimiarFaixa | undefined): Faixa {
  if (val === null || !Number.isFinite(val) || !lim) return 'indefinido'
  if (val >= lim.verde) return 'verde'
  if (val >= lim.ambar) return 'ambar'
  return 'vermelho'
}

const CORES_FAIXA: Record<Faixa, { strip: string; valor: string; badge: string }> = {
  verde: {
    strip: 'bg-emerald-500',
    valor: 'text-emerald-700 dark:text-emerald-400',
    badge:
      'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  ambar: {
    strip: 'bg-amber-500',
    valor: 'text-amber-700 dark:text-amber-400',
    badge:
      'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  vermelho: {
    strip: 'bg-red-500',
    valor: 'text-red-600 dark:text-red-400',
    badge:
      'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-800',
  },
  indefinido: {
    strip: 'bg-slate-300 dark:bg-slate-700',
    valor: 'text-slate-400 dark:text-slate-500',
    badge:
      'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700',
  },
}

const ROTULO_SEM_DADOS = 'Sem dados'

function CabecalhoSecao({
  ordem,
  titulo,
  icone: Icone,
  destaque,
}: {
  ordem: string
  titulo: string
  icone: React.ElementType
  destaque: string
}) {
  return (
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-foreground">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Icone className="h-4 w-4" />
          </span>
          {ordem} — {titulo}
        </CardTitle>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 transition-colors group-hover:text-emerald-800 dark:text-emerald-300 dark:group-hover:text-emerald-200">
            Ver detalhes
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
          <Badge variant="outline" className="bg-muted/40 text-[10px] font-semibold">
            {destaque}
          </Badge>
        </div>
      </div>
    </CardHeader>
  )
}

// Envolve o card do resumo num link real (acessível por teclado) para a tela completa.
// A empresa/ano vêm do filtro global (FilterContext), padrão das navegações do app.
function CardClicavel({
  to,
  rotulo,
  habilitado = true,
  children,
}: {
  to: string
  rotulo: string
  habilitado?: boolean
  children: React.ReactNode
}) {
  if (!habilitado) return <>{children}</>
  return (
    <Link
      to={to}
      aria-label={rotulo}
      className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
    >
      {children}
    </Link>
  )
}

// Drill-down de um elemento do resumo (linha/gráfico): navega para a tela
// completa com o parâmetro do elemento clicado, sem disparar o clique do
// card (Link pai). Empresa/ano vêm do filtro global (FilterContext).
type EventoDrillDown = { stopPropagation?: () => void; preventDefault?: () => void }

function useDrillDown() {
  const navigate = useNavigate()
  return (to: string, evento?: EventoDrillDown) => {
    evento?.stopPropagation?.()
    evento?.preventDefault?.()
    navigate(to)
  }
}

function AvisoSemDados({ mensagem }: { mensagem: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <span>{mensagem}</span>
    </div>
  )
}

// ============================================================
// 1º BLOCO: DRE GERENCIAL (resumo)
// ============================================================
function BlocoDreGerencial({
  dre,
  temDados,
  carregando,
  comparativo,
  ano,
  empresaSelecionada,
  mesFiltro,
  lancamentos,
  contas,
  planoContas,
}: {
  dre: import('@/lib/dreGerencialTypes').DreMatrizResultado | null
  temDados: boolean
  carregando: boolean
  comparativo?: ComparativoResumoProps['comparativo']
  mesFiltro?: number | null
  ano: number
  empresaSelecionada: boolean
  lancamentos: import('@/types/finance').LancamentoRecord[]
  contas: import('@/types/finance').ContaRecord[]
  planoContas: import('@/types/finance').PlanoContaRecord[]
}) {
  const drillDown = useDrillDown()
  const dadosGraficoDre = useDadosGraficoDreMensal(dre, ano)

  // Abertura das Despesas Variáveis direto no resumo do DRE: mostra cada centro
  // de custo com o seu % sobre a receita do período (mesma base e mesmo motor
  // da tela /gerencial/despesas-variaveis — matriz oficial da DRE).
  const [despesasVariaveisAbertas, setDespesasVariaveisAbertas] = useState(true)

  // Desmembramento por centro de custo: agrupa as contas do grupo 'Despesa
  // Variável' da MESMA matriz da DRE (sem cálculo novo) e ordena pela regra
  // oficial de centro da DRE (sequência → código → nome).
  const centrosVariaveis = useMemo(() => {
    const grupo = dre?.grupos.find((g) => g.classificacao === 'Despesa Variável')
    if (!grupo) return []
    const porCentro = new Map<
      string,
      {
        id: string
        nome: string
        codigo: string
        sequencia: number | null
        valor: number
      }
    >()
    for (const c of grupo.contas) {
      const chaveCentro = c.centroId || 'sem-centro'
      const existente = porCentro.get(chaveCentro)
      const totalPeriodo = Number(c.totalPeriodo) || 0
      if (existente) {
        existente.valor += Math.abs(totalPeriodo)
      } else {
        porCentro.set(chaveCentro, {
          id: chaveCentro,
          nome: (c.centroNome || '').trim() || 'Sem centro de custo',
          codigo: (c.centroCodigo || '').trim(),
          sequencia:
            c.centroSequencia != null && !isNaN(Number(c.centroSequencia))
              ? Number(c.centroSequencia)
              : null,
          valor: Math.abs(totalPeriodo),
        })
      }
    }
    return Array.from(porCentro.values()).sort((a, b) =>
      compararCentroTipoConta(
        { centroCodigo: a.codigo, centroNome: a.nome, centroSequencia: a.sequencia, nome: '' },
        { centroCodigo: b.codigo, centroNome: b.nome, centroSequencia: b.sequencia, nome: '' },
      ),
    )
  }, [dre])

  const linhas = useMemo(() => {
    if (!dre) return []
    return GRUPOS_DRE_ORDEM.map((classificacao) => {
      const grupo = dre.grupos.find((g) => g.classificacao === classificacao)
      return {
        classificacao,
        titulo: TITULOS_GRUPOS_DRE[classificacao],
        valor: (grupo?.totalPeriodo ?? 0) * SINAL_MULTIPLICADOR_GRUPO[classificacao],
      }
    })
  }, [dre])

  return (
    <CardClicavel
      to="/gerencial/dre"
      rotulo="Ver detalhes da DRE Gerencial"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="1º"
          titulo="DRE Gerencial"
          icone={BarChart3}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !dre || !temDados ? (
            <AvisoSemDados mensagem="Sem lançamentos apurados para a empresa e exercício selecionados no filtro global. Registre lançamentos na DRE Gerencial para exibir este resumo." />
          ) : (
            <>
              <div className="divide-y rounded-lg border">
                {linhas.map((l) => {
                  const drillAtivo = empresaSelecionada && l.valor !== 0
                  const ehDespesaVariavel = l.classificacao === 'Despesa Variável'
                  // Contas de despesa variável com movimento: abre a lista de contas
                  // com o % sobre o faturamento, sem sair da apresentação.
                  const podeAbrirContas =
                    ehDespesaVariavel && drillAtivo && (dre?.grupos.length ?? 0) > 0
                  // Percentual da linha sobre a receita do período (mesma base do
                  // resumo de Despesas Variáveis). Exibido na coluna da direita.
                  const percentualLinha =
                    (dre?.totalReceitasPeriodo ?? 0) > 0
                      ? (Math.abs(l.valor) / (dre!.totalReceitasPeriodo || 1)) * 100
                      : null

                  return (
                    <div key={l.titulo}>
                      <div
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${
                          drillAtivo ? 'hover:bg-muted/60' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            if (podeAbrirContas) {
                              setDespesasVariaveisAbertas((v) => !v)
                              return
                            }
                            if (drillAtivo) {
                              drillDown(
                                `/gerencial/dre?grupo=${encodeURIComponent(l.classificacao)}`,
                                e,
                              )
                            }
                          }}
                          disabled={!drillAtivo}
                          aria-expanded={ehDespesaVariavel ? despesasVariaveisAbertas : undefined}
                          aria-label={
                            podeAbrirContas
                              ? `${despesasVariaveisAbertas ? 'Recolher' : 'Abrir'} os centros de custo de ${l.titulo}`
                              : drillAtivo
                                ? `Abrir ${l.titulo} na DRE Gerencial`
                                : `${l.titulo}: sem movimento no período`
                          }
                          title={
                            podeAbrirContas
                              ? 'Ver os centros de custo e o % sobre o faturamento'
                              : drillAtivo
                                ? 'Abrir na DRE Gerencial'
                                : undefined
                          }
                          className={`flex flex-1 items-center gap-1.5 text-left ${
                            drillAtivo
                              ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded'
                              : 'cursor-default'
                          }`}
                        >
                          {podeAbrirContas &&
                            (despesasVariaveisAbertas ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ))}
                          <span className="text-muted-foreground">{l.titulo}</span>
                        </button>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(l.valor)}
                        </span>
                        <span
                          className={`w-16 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground ${
                            l.valor < 0 ? '-ml-2' : ''
                          }`}
                        >
                          {percentualLinha === null ? '—' : formatPercent(percentualLinha, 1)}
                        </span>
                      </div>

                      {ehDespesaVariavel && despesasVariaveisAbertas && (
                        <div className="border-t bg-muted/30 px-3 py-2">
                          {centrosVariaveis.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              Nenhum centro de custo com despesa variável neste período.
                            </p>
                          ) : (
                            <>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                                    <th className="py-1 pr-2 font-medium">Centro de Custo</th>
                                    <th className="py-1 pr-2 text-right font-medium">Valor</th>
                                    <th className="py-1 text-right font-medium">% da receita</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y">
                                  {centrosVariaveis.map((c) => (
                                    <tr key={c.id}>
                                      <td
                                        className="py-1 pr-2 text-muted-foreground"
                                        title={c.nome}
                                      >
                                        {c.codigo ? (
                                          <span className="font-mono text-[10px] text-muted-foreground/80 mr-1">
                                            {c.codigo}
                                          </span>
                                        ) : null}
                                        {c.nome}
                                      </td>
                                      <td className="py-1 pr-2 text-right tabular-nums font-medium">
                                        {formatCurrency(c.valor)}
                                      </td>
                                      <td className="py-1 text-right tabular-nums">
                                        {(dre?.totalReceitasPeriodo ?? 0) > 0
                                          ? formatPercent(
                                              (c.valor / (dre!.totalReceitasPeriodo || 1)) * 100,
                                              1,
                                            )
                                          : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr className="border-t font-semibold">
                                    <td className="pt-1 pr-2">Total variável</td>
                                    <td className="pt-1 pr-2 text-right tabular-nums">
                                      {formatCurrency(
                                        centrosVariaveis.reduce((s, c) => s + c.valor, 0),
                                      )}
                                    </td>
                                    <td className="pt-1 text-right tabular-nums">
                                      {(dre?.totalReceitasPeriodo ?? 0) > 0
                                        ? formatPercent(
                                            (centrosVariaveis.reduce((s, c) => s + c.valor, 0) /
                                              (dre!.totalReceitasPeriodo || 1)) *
                                              100,
                                            1,
                                          )
                                        : '—'}
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                              <Link
                                to="/gerencial/despesas-variaveis"
                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                Abrir Análise de Despesas Variáveis
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                <div className="flex items-center justify-between px-3 py-2 text-sm font-bold">
                  <span>= Lucro / Prejuízo do Exercício</span>
                  <span
                    className={`tabular-nums ${
                      dre.lucroPrejuizo.totalPeriodo >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatCurrency(dre.lucroPrejuizo.totalPeriodo)}
                  </span>
                  <span
                    className={`w-16 shrink-0 text-right text-[11px] tabular-nums ${
                      (dre.totalReceitasPeriodo ?? 0) > 0
                        ? dre.lucroPrejuizo.totalPeriodo >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {(dre.totalReceitasPeriodo ?? 0) > 0
                      ? formatPercent(
                          (dre.lucroPrejuizo.totalPeriodo / (dre.totalReceitasPeriodo || 1)) * 100,
                          1,
                        )
                      : '—'}
                  </span>
                </div>
              </div>
              <GraficoDreMensal dados={dadosGraficoDre} titulo={`DRE Gerencial mensal ${ano}`} />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge
                  variant="outline"
                  className={
                    (dre.margemLiquidaTotal ?? 0) >= 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800'
                  }
                >
                  Margem Líquida: {formatPercent(dre.margemLiquidaTotal, 2)}
                </Badge>
                <span>Receitas do período: {formatCurrency(dre.totalReceitasPeriodo)}</span>
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_DRE}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// 2º BLOCO: ANÁLISE DE FATURAMENTO (resumo)
// ============================================================
function BlocoFaturamento({
  faturamento,
  temDados,
  carregando,
  ano,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: {
  faturamento: import('@/lib/analiseFaturamentoCalculo').AnaliseFaturamentoResultado | null
  temDados: boolean
  carregando: boolean
  ano: number
  empresaSelecionada: boolean
  mesFiltro?: number | null
  comparativo?: ComparativoResumoProps['comparativo']
}) {
  const drillDown = useDrillDown()

  const linhaAno = useMemo(
    () => faturamento?.linhasPorAno.find((l) => l.ano === ano) ?? null,
    [faturamento, ano],
  )

  // Mini-gráfico segue o recorte: com mês ativo, mostra só aquele mês.
  const dadosGrafico = useMemo(() => {
    if (!linhaAno) return []
    return MESES_ROTULOS.filter((m) => !mesFiltro || m.mes === mesFiltro).map((m) => ({
      mes: m.sigla,
      mesNumero: m.mes,
      valor: linhaAno.valoresPorMes[m.mes] || 0,
    }))
  }, [linhaAno, mesFiltro])

  const abreMes = (mesNumero: number) =>
    `/gerencial/analise-faturamento?mes=${encodeURIComponent(String(mesNumero))}`

  return (
    <CardClicavel
      to="/gerencial/analise-faturamento"
      rotulo="Ver detalhes da Análise de Faturamento"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="2º"
          titulo="Análise de Faturamento"
          icone={TrendingUp}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : !faturamento || !temDados || !linhaAno ? (
            <AvisoSemDados mensagem="Sem receitas lançadas para a empresa e exercício selecionados no filtro global. Registre lançamentos de receita para exibir este resumo." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {mesFiltro
                      ? `Faturamento ${MESES_DO_ANO_PTBR[mesFiltro - 1]}/${ano}`
                      : `Faturamento ${ano}`}
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(
                      mesFiltro ? linhaAno.valoresPorMes[mesFiltro] || 0 : linhaAno.totalAno,
                    )}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Variação YoY
                  </div>
                  <div
                    className={`mt-1 text-lg font-bold tabular-nums ${
                      (linhaAno.variacaoYoY ?? 0) >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {linhaAno.variacaoYoY === null
                      ? '—'
                      : `${linhaAno.variacaoYoY > 0 ? '+' : ''}${formatNumber(linhaAno.variacaoYoY, 2)}%`}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Acumulado (todos os anos)
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(faturamento.totalGeralTodosAnos)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Melhor ano
                  </div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {faturamento.melhorAno
                      ? `${faturamento.melhorAno.ano} · ${formatCurrency(faturamento.melhorAno.valor)}`
                      : '—'}
                  </div>
                </div>
              </div>
              {comparativo && (
                <BlocoComparativoResumo
                  dadosPorAno={comparativo.dadosPorAno}
                  anoBase={comparativo.anoBase}
                  colunas={COLUNAS_FATURAMENTO}
                />
              )}
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Faturamento mensal {ano}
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
                        className="cursor-pointer focus-visible:outline-none"
                        onMouseDown={(_dados: unknown, _indice: number, evento: React.MouseEvent) =>
                          evento.stopPropagation()
                        }
                        onClick={(dados: unknown, _indice: number, evento: React.MouseEvent) => {
                          // Drill-down: o clique na barra leva ao mês na tela completa;
                          // stopPropagation no evento real impede que ele bolhe para o
                          // Link do card (sem duplo direcionamento).
                          evento.stopPropagation()
                          evento.preventDefault()
                          if (!empresaSelecionada) return
                          const payload =
                            dados && typeof dados === 'object' && 'payload' in dados
                              ? (dados as { payload?: { mesNumero?: number } }).payload
                              : undefined
                          const mesNumero = payload?.mesNumero
                          if (typeof mesNumero === 'number' && mesNumero >= 1 && mesNumero <= 12) {
                            drillDown(abreMes(mesNumero))
                          }
                        }}
                      >
                        {dadosGrafico.map((entrada) => (
                          <Cell
                            key={entrada.mes}
                            fill={entrada.valor > 0 ? '#10b981' : '#cbd5e1'}
                            aria-label={`Abrir mês ${entrada.mes} na Análise de Faturamento`}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// 3º BLOCO: ANÁLISE DE RENTABILIDADE (resumo)
// ============================================================
function BlocoRentabilidade({
  balancos,
  dres,
  dre,
  rentabilidade,
  temMovimento,
  carregando,
  ano,
  empresaId,
  empresaSelecionada,
  comparativo,
  mesFiltro,
}: {
  balancos: import('@/types/finance').BalancoRecord[]
  dres: DreRecord[]
  dre: import('@/lib/dreGerencialTypes').DreMatrizResultado | null
  rentabilidade: import('@/lib/analiseRentabilidadeCalculo').AnaliseRentabilidadeResultado | null
  temMovimento: boolean
  carregando: boolean
  mesFiltro?: number | null
  ano: number
  empresaId: string | null
  empresaSelecionada: boolean
  comparativo?: ComparativoResumoProps['comparativo']
}) {
  // Série mensal da margem líquida: derivada dos lançamentos já carregados
  // (calcularDreGerencialMatriz, mesmo motor do bloco DRE) — sem nova consulta.
  const dadosGraficoMargem = useDadosGraficoMargemMensal(dre, ano)

  const cards = useMemo(() => {
    const bAtivo = consolidarBalancoAnual(balancos, ano)
    // Mesmo fallback do HUB: DRE registrada; sem dados, sintética por lançamentos
    let dreAno = consolidarDreAnual(dres, ano)
    const dreSemDados =
      !dreAno ||
      (!dreAno.receita_bruta &&
        !dreAno.despesas_operacionais &&
        !dreAno.custo_mercadorias &&
        !dreAno.despesas_financeiras)

    if (dreSemDados && temMovimento && rentabilidade) {
      const sintetico: DreRecord = {
        id: `sintetico-apresentacao-${ano}-${empresaId || 'empresa'}`,
        collectionId: 'dres',
        collectionName: 'dres',
        created: new Date().toISOString(),
        updated: new Date().toISOString(),
        empresa: empresaId || 'empresa',
        ano,
        mes: 12,
        receita_bruta: rentabilidade.faturamentoTotal,
        deducoes_receita: 0,
        custo_mercadorias: rentabilidade.despesasVariaveisTotal,
        despesas_operacionais: rentabilidade.despesasFixasTotal,
        despesas_financeiras: rentabilidade.despesasFinanceirasTotal,
        outras_receitas_despesas: rentabilidade.receitasFinanceirasTotal,
        imposto_renda: 0,
      }
      dreAno = sintetico
    }

    const temDre = !!dreAno
    const ind = calcularIndicadores(bAtivo, dreAno)
    const calcD = calcularDre(dreAno)
    const calcB = calcularBalanco(bAtivo)

    const giro =
      temDre && calcB.ativoTotal > 0 && calcD.receitaLiquida !== 0
        ? calcD.receitaLiquida / calcB.ativoTotal
        : null
    const margemEbitda =
      temDre && calcD.receitaLiquida !== 0 ? (calcD.ebitda / calcD.receitaLiquida) * 100 : null

    return [
      {
        id: 'roe',
        nome: 'Rentabilidade do PL',
        sigla: 'ROE',
        formula: 'LL / PL × 100',
        valor: temDre ? ind.roe : null,
        sufixo: '%',
      },
      {
        id: 'roa',
        nome: 'Retorno sobre Ativos',
        sigla: 'ROA',
        formula: 'LL / AT × 100',
        valor: temDre ? ind.roa : null,
        sufixo: '%',
      },
      {
        id: 'margem-bruta',
        nome: 'Margem Bruta',
        sigla: 'MB',
        formula: 'LB / RL × 100',
        valor: temDre ? ind.margemBruta : null,
        sufixo: '%',
      },
      {
        id: 'margem-liquida',
        nome: 'Margem Líquida',
        sigla: 'ML',
        formula: 'LL / RL × 100',
        valor: temDre ? ind.margemLiquida : null,
        sufixo: '%',
      },
      {
        id: 'giro-ativo',
        nome: 'Giro do Ativo',
        sigla: 'GA',
        formula: 'RL / AT',
        valor: giro,
        sufixo: 'x',
      },
      {
        id: 'margem-ebitda',
        nome: 'Margem EBITDA',
        sigla: 'ME',
        formula: 'EBITDA / RL × 100',
        valor: margemEbitda,
        sufixo: '%',
      },
    ]
  }, [balancos, dres, ano, empresaId, rentabilidade, temMovimento])

  return (
    <CardClicavel
      to="/gerencial/rentabilidade"
      rotulo="Ver detalhes da Análise de Rentabilidade"
      habilitado={empresaSelecionada}
    >
      <Card className="cursor-pointer transition-shadow hover:shadow-md motion-reduce:transition-none">
        <CabecalhoSecao
          ordem="5º"
          titulo="Análise de Rentabilidade"
          icone={Percent}
          destaque={rotuloDestaqueBloco(mesFiltro ? 'mes' : 'ano', ano, mesFiltro ?? 1)}
        />
        <CardContent className="space-y-3">
          {carregando ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              {cards.map((card) => {
                const faixa = getStatus(card.valor, LIMIARES_RENTABILIDADE[card.id])
                const cores = CORES_FAIXA[faixa]
                return (
                  <div
                    key={card.id}
                    className="relative overflow-hidden rounded-xl border bg-white p-3 shadow-sm dark:bg-slate-900"
                  >
                    <div
                      className={`absolute top-0 left-0 right-0 h-1 ${cores.strip} opacity-80`}
                    />
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {card.nome} ({card.sigla})
                    </div>
                    <div
                      className={`mt-1 text-xl font-black tabular-nums tracking-tight ${cores.valor}`}
                    >
                      {card.valor === null ? '—' : `${formatNumber(card.valor, 2)}${card.sufixo}`}
                    </div>
                    <div className="mt-1 pt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <Badge
                        variant="outline"
                        className={`${cores.badge} text-[9px] font-semibold whitespace-nowrap`}
                      >
                        {faixa === 'indefinido' ? ROTULO_SEM_DADOS : `Faixa ${faixa}`}
                      </Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {!carregando && temMovimento && (
            <GraficoMargemMensal
              dados={dadosGraficoMargem}
              titulo={`Margem líquida mensal ${ano}`}
            />
          )}
          {comparativo && (
            <BlocoComparativoResumo
              dadosPorAno={comparativo.dadosPorAno}
              anoBase={comparativo.anoBase}
              colunas={COLUNAS_RENTABILIDADE}
            />
          )}
          {!carregando && !temMovimento && (
            <AvisoSemDados mensagem="Sem DRE registrada e sem lançamentos suficientes para apurar a rentabilidade do exercício selecionado. Os indicadores ficam como '—' até que haja apuração." />
          )}
        </CardContent>
      </Card>
    </CardClicavel>
  )
}

// ============================================================
// SEÇÃO COMPLETA: os três resumos, na ordem pedida
// ============================================================
export function SecoesResumoExecutivo({ balancos, dres, empresaNome }: SecoesResumoExecutivoProps) {
  const { selectedEmpresaId, selectedAno } = useFilter()
  // Recorte do período: null = ano inteiro (comportamento original);
  // 1–12 = apenas aquele mês do exercício (o hook repassa aos motores oficiais).
  const [mesFiltro, setMesFiltro] = useState<number | null>(null)
  const resumos = useResumosApresentacao(selectedEmpresaId, selectedAno, mesFiltro)
  // Comparativo entre anos (switch + chips na barra do cabeçalho)
  const [comparativoAtivo, setComparativoAtivo] = useState(false)
  const [anosSelecionados, setAnosSelecionados] = useState<number[]>([])

  const comparativo = useMemo<{ dadosPorAno: AnoResumoComparado[]; anoBase: number } | null>(() => {
    if (!comparativoAtivo || !resumos.temEmpresa || resumos.carregando) return null
    const anosComparados = Array.from(new Set(anosSelecionados.filter((a) => a !== selectedAno)))
    if (anosComparados.length === 0) return null
    const dadosPorAno = calcularComparativoResumosAnos({
      anoBase: selectedAno,
      anosComparados,
      lancamentos: resumos.lancamentos,
      contas: resumos.contas,
      planoContas: resumos.planoContas,
      mesFiltro,
      balancos,
      dres,
    })
    return { dadosPorAno, anoBase: selectedAno }
  }, [
    comparativoAtivo,
    mesFiltro,
    resumos.temEmpresa,
    resumos.carregando,
    resumos.lancamentos,
    resumos.contas,
    resumos.planoContas,
    anosSelecionados,
    selectedAno,
    balancos,
    dres,
  ])

  return (
    <section aria-label="Resumo Executivo" className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
        <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
          Resumo Executivo
        </h2>
        <span className="text-xs text-muted-foreground">
          {empresaNome ? `${empresaNome} · ${selectedAno}` : `Exercício ${selectedAno}`}
        </span>
        <Select
          value={mesFiltro ? String(mesFiltro) : 'ano'}
          onValueChange={(v) => setMesFiltro(v === 'ano' ? null : Number(v))}
        >
          <SelectTrigger
            className="ml-auto h-8 w-[180px] text-xs"
            aria-label="Recorte do período do resumo executivo"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ano">Ano inteiro</SelectItem>
            {MESES_DO_ANO_PTBR.map((nome, i) => (
              <SelectItem key={nome} value={String(i + 1)}>
                {nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <BarraComparativoAnosResumos
        ativo={comparativoAtivo}
        onAtivoChange={setComparativoAtivo}
        anosDisponiveis={extrairAnosDisponiveisResumos(resumos.lancamentos, selectedAno)}
        anosSelecionados={anosSelecionados}
        onAnosSelecionadosChange={setAnosSelecionados}
        anoBase={selectedAno}
        dadosPorAno={comparativo?.dadosPorAno}
        disabled={!resumos.temEmpresa}
      />

      {!resumos.temEmpresa ? (
        <AvisoSemDados mensagem="Selecione uma empresa no filtro global para exibir os resumos executivos." />
      ) : (
        <div className="space-y-4">
          <BlocoDreGerencial
            dre={resumos.dre}
            temDados={resumos.dreTemDados}
            carregando={resumos.carregando}
            comparativo={comparativo}
            ano={resumos.ano}
            empresaSelecionada={!!selectedEmpresaId}
            mesFiltro={mesFiltro}
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
          />
          <BlocoFaturamento
            faturamento={resumos.faturamento}
            temDados={resumos.faturamentoTemDados}
            carregando={resumos.carregando}
            comparativo={comparativo}
            ano={resumos.ano}
            empresaSelecionada={!!selectedEmpresaId}
            mesFiltro={mesFiltro}
          />
          <BlocoPontoEquilibrio
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            mesFiltro={mesFiltro}
          />
          <BlocoAnaliseInvestimentos
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            mesFiltro={mesFiltro}
          />
          <BlocoRentabilidade
            balancos={balancos}
            dres={dres}
            dre={resumos.dre}
            rentabilidade={resumos.rentabilidade}
            temMovimento={resumos.rentabilidadeTemDados}
            carregando={resumos.carregando}
            comparativo={comparativo}
            ano={resumos.ano}
            empresaId={selectedEmpresaId}
            empresaSelecionada={!!selectedEmpresaId}
            mesFiltro={mesFiltro}
          />
          <BlocoDespesasFixas
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            meses={resumos.meses}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            comparativo={comparativo}
          />
          <BlocoDespesasVariaveis
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            meses={resumos.meses}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            comparativo={comparativo}
          />
          <BlocoMargemContribuicao
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            comparativo={comparativo}
            mesFiltro={mesFiltro}
          />
          <BlocoFluxoCaixaDre
            lancamentos={resumos.lancamentos}
            contas={resumos.contas}
            planoContas={resumos.planoContas}
            meses={resumos.meses}
            ano={resumos.ano}
            carregando={resumos.carregando}
            empresaSelecionada={!!selectedEmpresaId}
            comparativo={comparativo}
          />
        </div>
      )}
    </section>
  )
}
