/**
 * Motor do comparativo multi-ano da Análise dos Investimentos
 * (/gerencial/analise-investimentos) — mesmo padrão do comparativo das telas
 * de Rentabilidade (calcularComparativoRentabilidadeAnos) e Análise Geral:
 * recalcula cada ano pelos motores oficiais (DRE Gerencial +
 * somarComprasCentroCusto) e produz Δ% com favorabilidade
 * (investimento que sobe = ruim; % sobre faturamento que sobe = ruim).
 *
 * Convenção de Δ% do app (calcularVariacaoPercentual/calcularComparativoDre):
 * v1 = ano anterior (mais antigo), v2 = ano base (mais recente).
 *
 * Tudo frontend; formatação pt-BR fica por conta das telas.
 */
import { somarComprasCentroCusto } from '@/lib/simuladorRegimesCalculo'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { calcularPercentualFaturamento } from '@/lib/despesasFixasCalculo'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import type { CentroRecord, ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Limite de exercícios no comparativo (padrão das telas irmãs). */
export const MAX_ANOS_INVESTIMENTOS = 6

/** Centros de custo analisados nesta tela. */
export const CENTROS_INVESTIMENTO = ['CC-127', 'CC-128'] as const

/** Métrica de um ano: null = sem dados (a tela mostra "—", nunca zero enganoso). */
export interface ValorAno {
  valor: number | null
}

/** Δ% de uma métrica entre um ano anterior e o ano base (mais recente). */
export interface MetricaComparada extends ValorAno {
  /** Δ% do ano base versus este ano; null quando não há base finita. */
  deltaPercentual: number | null
  /** true = variação boa (verde); false = ruim (vermelho); null = sem seta. */
  favoravel: boolean | null
}

export interface ResultadoAnoInvestimento {
  ano: number
  /** true quando o ano tem lançamentos (investimento ou faturamento). */
  temDados: boolean
  /** Investido em cada centro de custo (chave = código); null = sem lançamentos no centro. */
  centros: Record<string, { total: number | null; quantidade: number }>
  /** Investimento total do ano nos centros analisados; null = sem lançamentos. */
  investimentoTotal: number | null
  /** % do investimento sobre o faturamento (DRE Gerencial, grupo Receita). */
  percentualFaturamento: number | null
  /** Faturamento do ano (DRE Gerencial, grupo Receita); null = DRE sem receita. */
  faturamento: number | null
  /** Resultado da DRE com e sem investimentos (fluxo de caixa). */
  fluxoComInvestimentos: number | null
  fluxoSemInvestimentos: number | null
  impactoFluxo: number | null
}

/** Comparação de um ano anterior contra o ano base (mais recente). */
export interface ComparacaoEntreAnos {
  investimento: MetricaComparada
  percentualFaturamento: MetricaComparada
  fluxoComInvestimentos: MetricaComparada
  /** Δ% de cada centro de custo analisado (chave = código). */
  centros: Record<string, MetricaComparada>
}

export interface ComparacaoAnoInvestimento extends ResultadoAnoInvestimento {
  /** Comparação deste ano contra o ano-base; undefined no ano-base. */
  comparacao?: ComparacaoEntreAnos
}

interface OpcoesComparativo {
  anoBase: number
  anosComparados: number[]
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  centros: CentroRecord[]
  centrosAnalisados?: readonly string[]
}

function arred(v: number): number {
  return Number(v.toFixed(2))
}

/**
 * Resultado do exercício para os centros analisados: investimento por centro,
 * faturamento da DRE Gerencial (grupo Receita) e impacto no fluxo
 * (resultado Lucro/Prejuízo com e sem os investimentos deduzidos).
 */
function calcularResultadoAno(
  ano: number,
  opcoes: Pick<
    OpcoesComparativo,
    'lancamentos' | 'contas' | 'planoContas' | 'centros' | 'centrosAnalisados'
  >,
): ResultadoAnoInvestimento {
  const meses = gerarListaMeses(ano, 1, 12)
  const chaves = new Set(meses.map((m) => m.chave))
  const lancamentosAno = opcoes.lancamentos.filter(
    (l) => !l.estornado && l.data && chaves.has(l.data.slice(0, 7)),
  )

  const matriz = calcularDreGerencialMatriz(
    lancamentosAno,
    opcoes.contas,
    meses,
    opcoes.planoContas,
    { tipoRelatorio: 'dre' },
  )
  const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
  const faturamentoBruto = arred(grupoReceita?.totalPeriodo || 0)

  const centrosAnalisados = opcoes.centrosAnalisados || CENTROS_INVESTIMENTO
  const centros: Record<string, { total: number | null; quantidade: number }> = {}
  let investimentoTotal = 0
  let quantidadeTotal = 0
  for (const codigo of centrosAnalisados) {
    const soma = somarComprasCentroCusto({
      ano,
      lancamentos: opcoes.lancamentos,
      contas: opcoes.contas,
      planoContas: opcoes.planoContas,
      centros: opcoes.centros,
      codigoCentro: codigo,
    })
    // Sem lançamentos no centro: "—" na tela, nunca zero enganoso.
    centros[codigo] = {
      total: soma.quantidade > 0 ? arred(soma.total) : null,
      quantidade: soma.quantidade,
    }
    investimentoTotal += soma.total
    quantidadeTotal += soma.quantidade
  }
  investimentoTotal = arred(investimentoTotal)

  const temInvestimento = quantidadeTotal > 0
  const temDados = temInvestimento || faturamentoBruto > 0

  const lucroPorMes = matriz.lucroPrejuizo?.valoresPorMes || {}
  let fluxoCom = 0
  for (const chave of chaves) {
    fluxoCom += Number(lucroPorMes[chave]) || 0
  }
  fluxoCom = arred(fluxoCom)

  return {
    ano,
    temDados,
    centros,
    investimentoTotal: temInvestimento ? investimentoTotal : null,
    percentualFaturamento: temInvestimento
      ? calcularPercentualFaturamento(investimentoTotal, faturamentoBruto)
      : null,
    faturamento: faturamentoBruto > 0 ? faturamentoBruto : null,
    fluxoComInvestimentos: temDados ? fluxoCom : null,
    fluxoSemInvestimentos: temDados ? arred(fluxoCom + investimentoTotal) : null,
    impactoFluxo: temDados ? arred(-investimentoTotal) : null,
  }
}

/**
 * Δ% entre o ano anterior (v1) e o ano base (v2), convenção do app.
 * Favorabilidade: investimento/% que SOBE é ruim (vermelho ▲);
 * fluxo que SOBE é bom (verde ▲). Sem base finita → null ("—" na tela).
 */
function compararMetrica(
  valorAnterior: number | null,
  valorBase: number | null,
  menorMelhor: boolean,
): MetricaComparada {
  const base: MetricaComparada = {
    valor: valorAnterior,
    deltaPercentual: null,
    favoravel: null,
  }
  if (valorAnterior === null || valorBase === null) return base
  if (valorAnterior === 0) return base // sem base finita para o Δ%
  const delta = ((valorBase - valorAnterior) / Math.abs(valorAnterior)) * 100
  const subiu = valorBase > valorAnterior
  return {
    ...base,
    deltaPercentual: Number(delta.toFixed(2)),
    favoravel: menorMelhor ? !subiu : subiu,
  }
}

/**
 * Comparativo multi-ano: ano-base (mais recente) + anos anteriores.
 * Saída em ordem cronológica (mais antigo → mais recente), como nas telas irmãs;
 * cada ano anterior carrega a comparação contra o ano-base.
 */
export function calcularComparativoInvestimentosAnos(
  opcoes: OpcoesComparativo,
): ComparacaoAnoInvestimento[] {
  const anosValidos = Array.from(
    new Set([opcoes.anoBase, ...opcoes.anosComparados.filter((a) => a && Number.isFinite(a))]),
  ).sort((a, b) => a - b)

  const resultados = new Map<number, ResultadoAnoInvestimento>()
  for (const ano of anosValidos) {
    resultados.set(ano, calcularResultadoAno(ano, opcoes))
  }

  const anoBase = anosValidos[anosValidos.length - 1]
  const base = resultados.get(anoBase)!

  return anosValidos.map((ano) => {
    const resultado = resultados.get(ano)!
    if (ano === anoBase) return { ...resultado }
    // Sem dados em um dos lados: sem comparação (tudo "—" na tela).
    const centrosAnalisados = opcoes.centrosAnalisados || CENTROS_INVESTIMENTO
    const comparacao = base.temDados
      ? {
          investimento: compararMetrica(resultado.investimentoTotal, base.investimentoTotal, false),
          percentualFaturamento: compararMetrica(
            resultado.percentualFaturamento,
            base.percentualFaturamento,
            true,
          ),
          fluxoComInvestimentos: compararMetrica(
            resultado.fluxoComInvestimentos,
            base.fluxoComInvestimentos,
            false,
          ),
          centros: Object.fromEntries(
            centrosAnalisados.map((codigo) => [
              codigo,
              compararMetrica(
                resultado.centros[codigo]?.total ?? null,
                base.centros[codigo]?.total ?? null,
                true,
              ),
            ]),
          ),
        }
      : undefined
    return { ...resultado, comparacao }
  })
}

/**
 * Seta ▲/▼, cor (vermelho = ruim, verde = bom) e texto do Δ% — convenção
 * visual das telas irmãs. Sem Δ% finito devolve "—".
 */
export function variacaoSetaETexto(metrica: MetricaComparada | undefined): {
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
