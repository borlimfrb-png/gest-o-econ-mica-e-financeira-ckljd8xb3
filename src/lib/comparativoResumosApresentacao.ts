/**
 * Motor do comparativo entre anos dos resumos executivos da Tela Apresentação
 * (/indicadores/apresentacao) — mesmo padrão do comparativo das telas de
 * Rentabilidade e Análise dos Investimentos: cada ano é recalculado pelos
 * MESMOS motores usados pelos resumos (calcularDreGerencialMatriz,
 * calcularAnaliseFaturamento, calcularAnaliseRentabilidade,
 * calcularAnaliseDespesasFixas, calcularAnaliseDespesasVariaveis,
 * calcularMargemContribuicao, calcularFluxoCaixaDre), com as MESMAS entradas
 * do hook useResumosApresentacao (todos os lançamentos da empresa; cada motor
 * filtra o exercício internamente) — então o valor de um ano no comparativo é
 * idêntico ao que o resumo mostra quando o ano é selecionado sozinho.
 *
 * Convenção de Δ% do app: v1 = ano comparado (mais antigo), v2 = ano-base.
 * Favorabilidade (convenção do comparativo dos Investimentos):
 * receita/lucro/MC/entradas que sobem = verde; despesas/saídas que sobem =
 * vermelho; margens que sobem = verde. Sem base finita → null ("—").
 *
 * Tudo frontend; formatação pt-BR fica por conta das telas.
 */
import { gerarListaMeses, type MesItem } from '@/lib/dreGerencialTypes'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { calcularAnaliseFaturamento } from '@/lib/analiseFaturamentoCalculo'
import { calcularAnaliseRentabilidade, anoTemMovimento } from '@/lib/analiseRentabilidadeCalculo'
import { calcularAnaliseDespesasFixas } from '@/lib/despesasFixasCalculo'
import { calcularAnaliseDespesasVariaveis } from '@/lib/despesasVariaveisCalculo'
import { calcularMargemContribuicao } from '@/lib/margemContribuicaoCalculo'
import { calcularFluxoCaixaDre } from '@/lib/fluxoCaixaDreCalculo'
import {
  calcularIndicadores,
  consolidarBalancoAnual,
  consolidarDreAnual,
} from '@/lib/financeCalculations'
import type {
  BalancoRecord,
  ContaRecord,
  DreRecord,
  LancamentoRecord,
  PlanoContaRecord,
} from '@/types/finance'

/** Limite de exercícios no comparativo (padrão das telas irmãs). */
export const MAX_ANOS_RESUMOS = 6

/** Métrica de um ano: null = sem dados no ano (a tela mostra "—", nunca zero). */
export interface ValorAnoResumo {
  valor: number | null
}

/** Δ% de uma métrica de um ano comparado contra o ano-base. */
export interface MetricaComparadaResumo extends ValorAnoResumo {
  /** Δ% do ano-base versus este ano; null quando não há base finita. */
  deltaPercentual: number | null
  /** true = variação boa (verde); false = ruim (vermelho); null = sem seta. */
  favoravel: boolean | null
}

/** Métricas-chave de um resumo para um exercício (todas do motor oficial). */
export interface ResultadoAnoResumo {
  ano: number
  /** true quando o exercício apurou qualquer movimento nos lançamentos. */
  temDados: boolean
  // DRE Gerencial
  dreReceita: number | null
  dreDespesas: number | null
  dreLucroPrejuizo: number | null
  dreMargemLiquida: number | null
  // Faturamento
  fatTotal: number | null
  fatVariacaoYoY: number | null
  // Rentabilidade
  rentRoe: number | null
  rentRoa: number | null
  rentMargemLiquida: number | null
  // Despesas Fixas
  dfTotal: number | null
  dfPercentualFaturamento: number | null
  // Despesas Variáveis
  dvTotal: number | null
  dvPercentualFaturamento: number | null
  // Margem de Contribuição
  mcValor: number | null
  mcPercentual: number | null
  // Fluxo de Caixa DRE
  fcEntradas: number | null
  fcSaidas: number | null
  fcSaldoPeriodo: number | null
  fcSaldoAcumulado: number | null
}

/** Comparação de um ano comparado contra o ano-base, métrica a métrica. */
export interface ComparacaoResumoAno {
  dreReceita: MetricaComparadaResumo
  dreDespesas: MetricaComparadaResumo
  dreLucroPrejuizo: MetricaComparadaResumo
  dreMargemLiquida: MetricaComparadaResumo
  fatTotal: MetricaComparadaResumo
  rentRoe: MetricaComparadaResumo
  rentRoa: MetricaComparadaResumo
  rentMargemLiquida: MetricaComparadaResumo
  dfTotal: MetricaComparadaResumo
  dfPercentualFaturamento: MetricaComparadaResumo
  dvTotal: MetricaComparadaResumo
  dvPercentualFaturamento: MetricaComparadaResumo
  mcValor: MetricaComparadaResumo
  mcPercentual: MetricaComparadaResumo
  fcEntradas: MetricaComparadaResumo
  fcSaidas: MetricaComparadaResumo
  fcSaldoPeriodo: MetricaComparadaResumo
  fcSaldoAcumulado: MetricaComparadaResumo
}

export interface AnoResumoComparado extends ResultadoAnoResumo {
  /** Comparação deste ano contra o ano-base; undefined no ano-base. */
  comparacao?: ComparacaoResumoAno
}

interface OpcoesComparativoResumos {
  anoBase: number
  anosComparados: number[]
  /** Mês (1–12) do escopo "Mês": cada ano é apurado só naquele mês. null = ano completo. */
  mesFiltro?: number | null
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  balancos: BalancoRecord[]
  dres: DreRecord[]
}

function arred(v: number): number {
  return Number(v.toFixed(2))
}

/**
 * Δ% entre o ano comparado (v1) e o ano-base (v2), convenção do app
 * (calcularVariacaoPercentual / compararMetrica dos Investimentos).
 * favoravelQuandoMenor=true para despesas/saídas (sobe = vermelho).
 * Sem base finita (valor nulo ou comparado = 0) → null ("—" na tela).
 */
function compararMetricaResumo(
  valorAnterior: number | null,
  valorBase: number | null,
  favoravelQuandoMenor: boolean,
): MetricaComparadaResumo {
  const base: MetricaComparadaResumo = {
    valor: valorAnterior,
    deltaPercentual: null,
    favoravel: null,
  }
  if (valorAnterior === null || valorBase === null) return base
  if (valorAnterior === 0) return base
  const delta = ((valorBase - valorAnterior) / Math.abs(valorAnterior)) * 100
  const subiu = valorBase > valorAnterior
  return {
    ...base,
    deltaPercentual: Number(delta.toFixed(2)),
    favoravel: favoravelQuandoMenor ? !subiu : subiu,
  }
}

/** Seta ▲/▼, cor (verde = bom, vermelho = ruim) e texto do Δ% — convenção visual das telas irmãs. */
export function variacaoSetaETextoResumo(metrica: MetricaComparadaResumo | undefined): {
  seta: string
  classeCor: string
  texto: string
} {
  if (
    !metrica ||
    metrica.deltaPercentual === null ||
    !Number.isFinite(metrica.deltaPercentual) ||
    metrica.favoravel === null
  ) {
    return { seta: '', classeCor: 'text-muted-foreground', texto: '—' }
  }
  const seta = metrica.deltaPercentual >= 0 ? '▲' : '▼'
  const sinal = metrica.deltaPercentual >= 0 ? '+' : ''
  return {
    seta,
    classeCor: metrica.favoravel
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400',
    texto: `${sinal}${metrica.deltaPercentual.toFixed(1).replace('.', ',')}%`,
  }
}

/** Métrica composta: soma de duas linhas do motor (null quando ambas sem dados). */
function somarComposta(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null
  return arred((a ?? 0) + (b ?? 0))
}

/**
 * Resultado de um exercício: cada métrica vem do MESMO motor do resumo, com as
 * MESMAS entradas do useResumosApresentacao (todos os lançamentos da empresa;
 * o motor filtra o exercício pelos meses/chaves).
 */
function calcularResultadoAnoResumo(
  ano: number,
  opcoes: Pick<
    OpcoesComparativoResumos,
    'lancamentos' | 'contas' | 'planoContas' | 'balancos' | 'dres' | 'mesFiltro'
  >,
): ResultadoAnoResumo {
  const { lancamentos, contas, planoContas } = opcoes
  const mes = opcoes.mesFiltro ?? null
  // Recorte mensal: cada ano comparado é apurado no MESMO mês (ou no ano completo).
  const meses = gerarListaMeses(ano, mes ?? 1, mes ? 1 : 12)

  // --- DRE Gerencial (mesmo motor e entradas do resumo 1) ---
  const dre = calcularDreGerencialMatriz(lancamentos, contas, meses, planoContas, {
    tipoRelatorio: 'dre',
  })
  const grupo = (classificacao: string) => dre.grupos.find((g) => g.classificacao === classificacao)
  const dreReceita = arred(grupo('Receita')?.totalPeriodo || 0)
  const dreDespesas = arred(
    (grupo('Despesa Variável')?.totalPeriodo || 0) +
      (grupo('Despesa Fixa')?.totalPeriodo || 0) +
      (grupo('Despesa Financeira')?.totalPeriodo || 0),
  )
  const dreLucro = arred(dre.lucroPrejuizo.totalPeriodo)
  const dreTemDados =
    dre.grupos.some((g) => g.totalPeriodo !== 0) ||
    dre.lucroPrejuizo.totalPeriodo !== 0 ||
    dre.totalReceitasPeriodo !== 0

  // --- Faturamento (mesmo motor e entradas do resumo 2) ---
  const fat = calcularAnaliseFaturamento(lancamentos, contas, planoContas)
  const linhaFat = fat?.linhasPorAno.find((l) => l.ano === ano) ?? null
  const fatValorPeriodo =
    mes && linhaFat ? linhaFat.valoresPorMes[mes] || 0 : (linhaFat?.totalAno ?? null)
  const fatTemDados = mes
    ? !!linhaFat && (linhaFat.valoresPorMes[mes] || 0) !== 0
    : !!linhaFat && (linhaFat.totalAno !== 0 || Object.values(linhaFat.mesesComDados).some(Boolean))

  // --- Rentabilidade (mesmo motor e entradas do resumo 3) ---
  const rent = calcularAnaliseRentabilidade(lancamentos, contas, meses, planoContas)
  const rentTemDados = anoTemMovimento(rent ?? undefined)

  // ROE/ROA/Margem Líquida: mesma lógica do BlocoRentabilidade — DRE
  // registrada (consolidarDreAnual); sem registro, DRE sintética a partir dos
  // totais do motor da Rentabilidade (fallback idêntico ao do HUB).
  const bAtivo = consolidarBalancoAnual(opcoes.balancos, ano)
  let dreAno = consolidarDreAnual(opcoes.dres, ano)
  const dreSemDados =
    !dreAno ||
    (!dreAno.receita_bruta &&
      !dreAno.despesas_operacionais &&
      !dreAno.custo_mercadorias &&
      !dreAno.despesas_financeiras)
  if (dreSemDados && rentTemDados && rent) {
    dreAno = {
      id: `sintetico-comparativo-${ano}`,
      collectionId: 'dres',
      collectionName: 'dres',
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
      empresa: 'comparativo',
      ano,
      mes: 12,
      receita_bruta: rent.faturamentoTotal,
      deducoes_receita: 0,
      custo_mercadorias: rent.despesasVariaveisTotal,
      despesas_operacionais: rent.despesasFixasTotal,
      despesas_financeiras: rent.despesasFinanceirasTotal,
      outras_receitas_despesas: rent.receitasFinanceirasTotal,
      imposto_renda: 0,
    }
  }
  const temDre = !!dreAno
  const ind = calcularIndicadores(bAtivo, dreAno)

  // --- Despesas Fixas / Variáveis (mesmo motor e entradas dos resumos 4 e 5) ---
  const fixas = calcularAnaliseDespesasFixas(lancamentos, contas, meses, planoContas)
  const variaveis = calcularAnaliseDespesasVariaveis(lancamentos, contas, meses, planoContas)

  // --- Margem de Contribuição (mesmo motor e entradas do resumo 6) ---
  const mc = calcularMargemContribuicao({ lancamentos, contas, planoContas, anoAtual: ano })
  const mcAnoBruto = mc?.anos.find((a) => a.ano === ano) ?? null
  const mcMes = mes && mcAnoBruto ? (mcAnoBruto.meses.find((m) => m.mes === mes) ?? null) : null
  const mcValorPeriodo = mes
    ? mcMes?.temMovimento
      ? arred(mcMes.margemValor)
      : null
    : mcAnoBruto?.temDados
      ? arred(mcAnoBruto.margemTotal)
      : null
  const mcPercentualPeriodo = mes
    ? mcMes && mcMes.temMovimento
      ? mcMes.margemPercentual
      : null
    : mcAnoBruto?.temDados
      ? mcAnoBruto.margemAnualPercentual
      : null
  const mcAno = mcAnoBruto

  // --- Fluxo de Caixa DRE (mesmo motor e entradas do resumo 7) ---
  const fluxo = calcularFluxoCaixaDre(lancamentos, contas, meses, planoContas)
  const fcTemDados =
    !!fluxo &&
    (fluxo.fluxoCaixaTotal.totalPeriodo !== 0 ||
      fluxo.entradasOperacionais.totalPeriodo !== 0 ||
      fluxo.entradasFinanceiras.totalPeriodo !== 0)

  const temDados = dreTemDados || fatTemDados || rentTemDados || fcTemDados

  return {
    ano,
    temDados,
    dreReceita: dreReceita !== 0 ? dreReceita : null,
    dreDespesas: dreDespesas !== 0 ? dreDespesas : null,
    dreLucroPrejuizo: dreLucro !== 0 || dreTemDados ? dreLucro : null,
    dreMargemLiquida: dreTemDados ? dre.margemLiquidaTotal : null,
    fatTotal: fatTemDados && linhaFat ? arred(fatValorPeriodo ?? linhaFat.totalAno) : null,
    fatVariacaoYoY: fatTemDados && linhaFat ? linhaFat.variacaoYoY : null,
    rentRoe: temDre ? ind.roe : null,
    rentRoa: temDre ? ind.roa : null,
    rentMargemLiquida: temDre ? ind.margemLiquida : null,
    dfTotal: fixas?.temDespesasFixas ? arred(fixas.totalDespesasFixasPeriodo) : null,
    dfPercentualFaturamento: fixas?.temDespesasFixas ? fixas.percentualTotalPeriodo : null,
    dvTotal: variaveis?.temDespesasVariaveis
      ? arred(variaveis.totalDespesasVariaveisPeriodo)
      : null,
    dvPercentualFaturamento: variaveis?.temDespesasVariaveis
      ? variaveis.percentualTotalPeriodo
      : null,
    mcValor: mes ? mcValorPeriodo : mcAno?.temDados ? arred(mcAno.margemTotal) : null,
    mcPercentual: mes ? mcPercentualPeriodo : mcAno?.temDados ? mcAno.margemAnualPercentual : null,
    fcEntradas: fcTemDados
      ? somarComposta(
          fluxo ? arred(fluxo.entradasOperacionais.totalPeriodo) : null,
          fluxo ? arred(fluxo.entradasFinanceiras.totalPeriodo) : null,
        )
      : null,
    fcSaidas: fcTemDados
      ? somarComposta(
          fluxo ? arred(Math.abs(fluxo.saidasOperacionais.totalPeriodo)) : null,
          fluxo ? arred(Math.abs(fluxo.saidasFinanceiras.totalPeriodo)) : null,
        )
      : null,
    fcSaldoPeriodo: fcTemDados ? arred(fluxo!.fluxoCaixaTotal.totalPeriodo) : null,
    fcSaldoAcumulado: fcTemDados ? arred(fluxo!.saldoAcumulado.saldoFinal) : null,
  }
}

/**
 * Comparativo multi-ano dos resumos executivos: ano-base (o mais recente dos
 * selecionados) + anos comparados. Saída em ordem cronológica (mais antigo →
 * mais recente); cada ano comparado carrega Δ% vs. ano-base por métrica.
 */
export function calcularComparativoResumosAnos(
  opcoes: OpcoesComparativoResumos,
): AnoResumoComparado[] {
  const anosValidos = Array.from(
    new Set([opcoes.anoBase, ...opcoes.anosComparados.filter((a) => a && Number.isFinite(a))]),
  ).sort((a, b) => a - b)

  const resultados = new Map<number, ResultadoAnoResumo>()
  for (const ano of anosValidos) {
    resultados.set(ano, calcularResultadoAnoResumo(ano, opcoes))
  }

  const anoBase = anosValidos[anosValidos.length - 1]
  const base = resultados.get(anoBase)!

  return anosValidos.map((ano) => {
    const resultado = resultados.get(ano)!
    if (ano === anoBase) return { ...resultado }
    // Sem dados no ano-base: sem comparação (tudo "—" na tela).
    const comparacao: ComparacaoResumoAno | undefined = base.temDados
      ? {
          // Receita/lucro/MC/entradas: sobe = verde. Despesas/saídas: sobe = vermelho. Margens: sobe = verde.
          dreReceita: compararMetricaResumo(resultado.dreReceita, base.dreReceita, false),
          dreDespesas: compararMetricaResumo(resultado.dreDespesas, base.dreDespesas, true),
          dreLucroPrejuizo: compararMetricaResumo(
            resultado.dreLucroPrejuizo,
            base.dreLucroPrejuizo,
            false,
          ),
          dreMargemLiquida: compararMetricaResumo(
            resultado.dreMargemLiquida,
            base.dreMargemLiquida,
            false,
          ),
          fatTotal: compararMetricaResumo(resultado.fatTotal, base.fatTotal, false),
          rentRoe: compararMetricaResumo(resultado.rentRoe, base.rentRoe, false),
          rentRoa: compararMetricaResumo(resultado.rentRoa, base.rentRoa, false),
          rentMargemLiquida: compararMetricaResumo(
            resultado.rentMargemLiquida,
            base.rentMargemLiquida,
            false,
          ),
          dfTotal: compararMetricaResumo(resultado.dfTotal, base.dfTotal, true),
          dfPercentualFaturamento: compararMetricaResumo(
            resultado.dfPercentualFaturamento,
            base.dfPercentualFaturamento,
            true,
          ),
          dvTotal: compararMetricaResumo(resultado.dvTotal, base.dvTotal, true),
          dvPercentualFaturamento: compararMetricaResumo(
            resultado.dvPercentualFaturamento,
            base.dvPercentualFaturamento,
            true,
          ),
          mcValor: compararMetricaResumo(resultado.mcValor, base.mcValor, false),
          mcPercentual: compararMetricaResumo(resultado.mcPercentual, base.mcPercentual, false),
          fcEntradas: compararMetricaResumo(resultado.fcEntradas, base.fcEntradas, false),
          fcSaidas: compararMetricaResumo(resultado.fcSaidas, base.fcSaidas, true),
          fcSaldoPeriodo: compararMetricaResumo(
            resultado.fcSaldoPeriodo,
            base.fcSaldoPeriodo,
            false,
          ),
          fcSaldoAcumulado: compararMetricaResumo(
            resultado.fcSaldoAcumulado,
            base.fcSaldoAcumulado,
            false,
          ),
        }
      : undefined
    return { ...resultado, comparacao }
  })
}

/**
 * Anos oferecidos como chips: todos os que têm lançamentos, mais o ano-base
 * (padrão da Análise dos Investimentos). Ordem decrescente, até 6.
 */
export function extrairAnosDisponiveisResumos(
  lancamentos: LancamentoRecord[],
  anoBase: number,
): number[] {
  const s = new Set<number>()
  lancamentos.forEach((l) => {
    if (l.data) {
      const a = parseInt(l.data.slice(0, 4), 10)
      if (!isNaN(a) && a > 2000 && a < 2100) s.add(a)
    }
  })
  s.add(anoBase)
  return Array.from(s)
    .sort((a, b) => b - a)
    .slice(0, MAX_ANOS_RESUMOS)
}
