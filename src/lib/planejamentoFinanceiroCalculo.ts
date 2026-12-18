/**
 * Motor de cálculo do Planejamento Financeiro 12 Meses.
 *
 * Padrão dos motores gerenciais (dashboardExecutivoCalculo): recebe os dados
 * já carregados pela tela (lancamentos + contas + plano) e devolve estruturas
 * puras prontas para render — sem acesso a banco e sem formatação (o backend
 * nunca formata; o frontend usa Intl pt-BR).
 *
 * Classificação receita/fixas/variáveis: a MESMA matriz oficial da DRE
 * Gerencial (calcularDreGerencialMatriz) — mesmas regras de estorno,
 * exclusões e plano de contas. O histórico NÃO é recalculado de forma
 * divergente. Ponto de equilíbrio e margem de contribuição saem dela.
 */

import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import { gerarListaMeses, type MesItem } from './dreGerencialTypes'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

export interface MesHistorico {
  chave: string // '2025-01'
  label: string // 'jan'
  receita: number
  despesasFixas: number
  despesasVariaveis: number
  resultado: number
  margemContribuicao: number
  margemContribuicaoPct: number | null
  pontoEquilibrio: number | null
}

export interface HistoricoAno {
  ano: number
  meses: MesHistorico[]
  receitaTotal: number
  despesasFixasTotal: number
  despesasVariaveisTotal: number
  resultadoTotal: number
  pontoEquilibrioMedio: number | null
  margemContribuicaoMediaPct: number | null
  /** Tendência: variação % média-móvel (3m vs 3m anteriores), sugerida como premissa. */
  crescimentoReceitaSugerido: number
  /** Despesas variáveis como % da receita no histórico (premissa padrão). */
  percVariaveisHistorico: number
  temDados: boolean
}

export interface Premissas {
  /** Crescimento mensal composto da receita (%). */
  crescimentoReceitaPct: number
  /** Reajuste mensal das despesas fixas (%). Padrão sugerido: 0,5%/mês. */
  reajusteFixasPct: number
  /** Despesas variáveis como % da receita projetada. */
  percVariaveisPct: number
  /** Saldo de caixa inicial (resultado acumulado do ano-base, editável). */
  saldoInicialCaixa: number
  /** Investimentos planejados por mês (M1..M12), editáveis. */
  investimentosMensais: number[]
}

export interface MesProjetado {
  indice: number // 0..11
  anoMes: string // 'YYYY-MM' do mês projetado
  label: string // 'jan'…'dez'
  ano: number
  receitaCalculada: number
  receita: number // com override inline aplicado
  despesasFixasCalculada: number
  despesasFixas: number
  despesasVariaveis: number
  investimentos: number
  resultado: number
  margemPct: number | null
  caixaAcumulado: number
  pontoEquilibrio: number | null
}

export interface PlanejamentoFinanceiroResultado {
  anoProjecao: number
  meses: MesProjetado[]
  receitaTotal: number
  despesasFixasTotal: number
  despesasVariaveisTotal: number
  investimentosTotal: number
  despesasTotais: number
  resultadoTotal: number
  margemMediaPct: number | null
  pontoEquilibrioMedio: number | null
  caixaFinal: number
}

export type Overrides = Record<string, { receita?: number; despesasFixas?: number }>

const NOMES_MESES = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

export function labelMes(indice: number): string {
  return NOMES_MESES[indice] ?? `M${indice + 1}`
}

export function anoMesDoAnoBase(ano: number, indice: number): string {
  return `${ano}-${String(indice + 1).padStart(2, '0')}`
}

/**
 * Lê os 12 meses do ano-base a partir da matriz oficial da DRE Gerencial
 * (mesma classificação de receita/fixas/variáveis das telas irmãs) e devolve
 * o histórico com PE e MC por mês.
 */
export function calcularHistoricoAno(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
  anoBase: number,
): HistoricoAno {
  const mesesAno: MesItem[] = gerarListaMeses(anoBase, 1, 12)
  const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
    tipoRelatorio: 'dre',
  })

  const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
  const grupoVariavel = matriz.grupos.find((g) => g.classificacao === 'Despesa Variável')
  const grupoFixa = matriz.grupos.find((g) => g.classificacao === 'Despesa Fixa')

  const meses: MesHistorico[] = mesesAno.map((m) => {
    const receita = grupoReceita?.valoresPorMes[m.chave] || 0
    const despesasVariaveis = grupoVariavel?.valoresPorMes[m.chave] || 0
    const despesasFixas = grupoFixa?.valoresPorMes[m.chave] || 0
    const margemContribuicao = receita - despesasVariaveis
    const margemContribuicaoPct = receita > 0 ? (margemContribuicao / receita) * 100 : null
    // PE = Fixas ÷ MC% — somente com MC% positiva (regra contábil da tela irmã)
    const pontoEquilibrio =
      margemContribuicaoPct !== null && margemContribuicaoPct > 0 && despesasFixas > 0
        ? despesasFixas / (margemContribuicaoPct / 100)
        : null

    return {
      chave: m.chave,
      label: labelMes(m.mes - 1),
      receita,
      despesasFixas,
      despesasVariaveis,
      resultado: receita - despesasFixas - despesasVariaveis,
      margemContribuicao,
      margemContribuicaoPct,
      pontoEquilibrio,
    }
  })

  const receitaTotal = meses.reduce((s, m) => s + m.receita, 0)
  const despesasFixasTotal = meses.reduce((s, m) => s + m.despesasFixas, 0)
  const despesasVariaveisTotal = meses.reduce((s, m) => s + m.despesasVariaveis, 0)

  const mesesComReceita = meses.filter((m) => m.receita > 0)

  // Tendência: média dos 3 últimos meses com receita vs média dos 3 anteriores.
  let crescimentoReceitaSugerido = 0
  if (mesesComReceita.length >= 2) {
    const ultimos = mesesComReceita.slice(-3)
    const anteriores = mesesComReceita.slice(-6, -3)
    if (anteriores.length > 0) {
      const mediaUlt = ultimos.reduce((s, m) => s + m.receita, 0) / ultimos.length
      const mediaAnt = anteriores.reduce((s, m) => s + m.receita, 0) / anteriores.length
      if (mediaAnt > 0) crescimentoReceitaSugerido = ((mediaUlt - mediaAnt) / mediaAnt) * 100
    }
  }

  const pesValidos = meses.map((m) => m.pontoEquilibrio).filter((v): v is number => v !== null)

  return {
    ano: anoBase,
    meses,
    receitaTotal,
    despesasFixasTotal,
    despesasVariaveisTotal,
    resultadoTotal: receitaTotal - despesasFixasTotal - despesasVariaveisTotal,
    pontoEquilibrioMedio:
      pesValidos.length > 0 ? pesValidos.reduce((s, v) => s + v, 0) / pesValidos.length : null,
    margemContribuicaoMediaPct:
      receitaTotal > 0 ? ((receitaTotal - despesasVariaveisTotal) / receitaTotal) * 100 : null,
    crescimentoReceitaSugerido,
    percVariaveisHistorico: receitaTotal > 0 ? (despesasVariaveisTotal / receitaTotal) * 100 : 0,
    temDados: receitaTotal !== 0 || despesasFixasTotal !== 0 || despesasVariaveisTotal !== 0,
  }
}

/** Premissas padrão derivadas do histórico (recalculadas ao trocar a base). */
export function premissasPadrao(historico: HistoricoAno): Premissas {
  return {
    crescimentoReceitaPct: Number(historico.crescimentoReceitaSugerido.toFixed(2)),
    reajusteFixasPct: 0.5,
    percVariaveisPct: Number(historico.percVariaveisHistorico.toFixed(2)),
    saldoInicialCaixa: historico.resultadoTotal,
    investimentosMensais: Array.from({ length: 12 }, () => 0),
  }
}

/**
 * Projeta os 12 meses seguintes ao ano-base aplicando as premissas.
 * Base mensal: média dos meses COM receita (meses vazios não puxam a média);
 * fixas: média simples dos 12 meses. Crescimento/reajuste são compostos.
 * Overrides inline (receita/fixas por mês) sobrescrevem o cálculo.
 */
export function projetar(
  historico: HistoricoAno,
  premissas: Premissas,
  overrides: Overrides,
): PlanejamentoFinanceiroResultado {
  const mesesComReceita = historico.meses.filter((m) => m.receita > 0)
  const receitaBaseMensal =
    mesesComReceita.length > 0
      ? mesesComReceita.reduce((s, m) => s + m.receita, 0) / mesesComReceita.length
      : 0
  const fixasBaseMensal = historico.despesasFixasTotal / 12
  const peBaseMensal = historico.pontoEquilibrioMedio ?? 0

  const crescimento = 1 + premissas.crescimentoReceitaPct / 100
  const reajuste = 1 + premissas.reajusteFixasPct / 100
  const percVar = Math.max(0, premissas.percVariaveisPct) / 100

  const anoProjecao = historico.ano + 1
  const meses: MesProjetado[] = []
  let caixa = premissas.saldoInicialCaixa

  for (let i = 0; i < 12; i += 1) {
    const receitaCalc = receitaBaseMensal * Math.pow(crescimento, i + 1)
    const fixasCalc = fixasBaseMensal * Math.pow(reajuste, i + 1)
    const receita = overrides[String(i)]?.receita ?? receitaCalc
    const despesasFixas = overrides[String(i)]?.despesasFixas ?? fixasCalc
    const despesasVariaveis = receita * percVar
    const investimentos = premissas.investimentosMensais[i] ?? 0

    const resultado = receita - despesasFixas - despesasVariaveis - investimentos
    caixa += resultado

    meses.push({
      indice: i,
      anoMes: anoMesDoAnoBase(anoProjecao, i),
      label: labelMes(i),
      ano: anoProjecao,
      receitaCalculada: receitaCalc,
      receita,
      despesasFixasCalculada: fixasCalc,
      despesasFixas,
      despesasVariaveis,
      investimentos,
      resultado,
      margemPct: receita > 0 ? (resultado / receita) * 100 : null,
      caixaAcumulado: caixa,
      pontoEquilibrio: peBaseMensal > 0 ? peBaseMensal * Math.pow(reajuste, i + 1) : null,
    })
  }

  const receitaTotal = meses.reduce((s, m) => s + m.receita, 0)
  const despesasFixasTotal = meses.reduce((s, m) => s + m.despesasFixas, 0)
  const despesasVariaveisTotal = meses.reduce((s, m) => s + m.despesasVariaveis, 0)
  const investimentosTotal = meses.reduce((s, m) => s + m.investimentos, 0)
  const despesasTotais = despesasFixasTotal + despesasVariaveisTotal + investimentosTotal

  return {
    anoProjecao,
    meses,
    receitaTotal,
    despesasFixasTotal,
    despesasVariaveisTotal,
    investimentosTotal,
    despesasTotais,
    resultadoTotal: receitaTotal - despesasTotais,
    margemMediaPct:
      receitaTotal > 0 ? ((receitaTotal - despesasTotais) / receitaTotal) * 100 : null,
    pontoEquilibrioMedio: peBaseMensal > 0 ? peBaseMensal * Math.pow(reajuste, 6.5) : null,
    caixaFinal: caixa,
  }
}
