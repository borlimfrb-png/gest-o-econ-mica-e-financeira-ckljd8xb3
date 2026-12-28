/**
 * Indicadores Econômicos Avançados — EVA, DuPont, Ciclo de Conversão de Caixa e Cobertura de Juros.
 * Reutiliza os motores oficiais de Balanço e DRE (financeCalculations), a regra única de
 * prazos médios (prazosMedios) e a paridade EBIT/EBITDA do sistema.
 */

import type { BalancoRecord, DreRecord } from '@/types/finance'
import { calcularBalanco, calcularDre } from './financeCalculations'
import { calcularPrazosMedios } from './prazosMedios'

export interface EvaResultado {
  temDados: boolean
  nopat: number
  custoCapital: number
  capitalInvestido: number
  eva: number
  margemEva: number | null // EVA / Receita Líquida * 100
}

export interface DuPontResultado {
  temDados: boolean
  margemLiquida: number | null // %
  giroAtivo: number | null // x
  alavancagemFinanceira: number | null // x (Ativo/PL)
  roe: number | null // %
  roa: number | null // %
}

export interface CicloCaixaResultado {
  temDados: boolean
  pme: number | null // Prazo Médio de Estocagem (dias)
  pmr: number | null // Prazo Médio de Recebimento (dias)
  pmp: number | null // Prazo Médio de Pagamento (dias)
  cicloOperacional: number | null
  cicloConversaoCaixa: number | null
  /** true quando as compras do PMP foram aproximadas pelo CMV (sem estoque do ano anterior). */
  pmpAproximado: boolean
  /** Compras usadas no denominador do PMP, para rastreabilidade na tela. */
  comprasBase: number
  /** De onde saiu o denominador do PMP. */
  origemCompras: 'notas_entrada' | 'variacao_estoques' | 'cmv'
  /** Motivos de indicador nulo ou de aproximação, para a tela explicar o número. */
  avisos: string[]
}

export interface CoberturaJurosResultado {
  temDados: boolean
  ebit: number
  despesasFinanceiras: number
  cobertura: number | null // x
  classificacao: 'confortavel' | 'adequada' | 'apertada' | 'critica' | 'sem_dados'
}

export interface IndicadoresAvancadosResumo {
  temDados: boolean
  ativoTotal: number
  passivoTotal: number
  patrimonioLiquido: number
  receitaLiquida: number
  lucroLiquido: number
  ebit: number
  ebitda: number
  /** false quando não havia depreciação/amortização lançada: EBITDA == EBIT. */
  ebitdaCompleto: boolean
}

export interface IndicadoresAvancadosResultado {
  eva: EvaResultado
  dupont: DuPontResultado
  ciclo: CicloCaixaResultado
  cobertura: CoberturaJurosResultado
  resumo: IndicadoresAvancadosResumo
}

export const ROTULO_CLASSIFICACAO_COBERTURA: Record<
  CoberturaJurosResultado['classificacao'],
  string
> = {
  confortavel: 'Confortável',
  adequada: 'Adequada',
  apertada: 'Apertada',
  critica: 'Crítica',
  sem_dados: 'Sem dados',
}

export const DESCRICAO_CLASSIFICACAO_COBERTURA: Record<
  CoberturaJurosResultado['classificacao'],
  string
> = {
  confortavel: 'Excelente capacidade de honrar os compromissos financeiros (EBIT > 5x juros).',
  adequada: 'Situação financeira saudável e dentro de margem segura (EBIT entre 3x e 5x juros).',
  apertada:
    'Margem reduzida de segurança; requer atenção ao endividamento (EBIT entre 1,5x e 3x juros).',
  critica:
    'Risco de insolvência ou incapacidade de arcar com o serviço da dívida (EBIT < 1,5x juros).',
  sem_dados: 'Sem despesas financeiras registradas ou dados insuficientes para apuração.',
}

export function classificarCobertura(c: number | null): CoberturaJurosResultado['classificacao'] {
  if (c === null) return 'sem_dados'
  if (c >= 5) return 'confortavel'
  if (c >= 3) return 'adequada'
  if (c >= 1.5) return 'apertada'
  return 'critica'
}

/**
 * Alíquota efetiva de IRPJ + CSLL sobre o lucro, por regime tributário.
 * Aplicada ao NOPAT do EVA. O Lucro Real é a regra geral (25% + 9% = 34%);
 * o Presumido também sofre 34% sobre o lucro apurado; Simples Nacional e MEI
 * já recolhem tudo dentro da alíquota única do regime, então o NOPAT não
 * recebe uma segunda camada de 34%.
 */
export function aliquotaEfetivaLucro(formaTributacao?: string | null): number {
  const regime = (formaTributacao || '').toLowerCase()
  if (regime.includes('simples')) return 0
  if (regime.includes('mei')) return 0
  if (regime.includes('presumido')) return 0.34
  if (regime.includes('real')) return 0.34
  // Sem regime informado: mantém a premissa conservadora de Lucro Real.
  return 0.34
}

export function calcularIndicadoresAvancados(
  balanco: Partial<BalancoRecord> | null,
  dre: Partial<DreRecord> | null,
  custoCapitalPct: number, // custo de capital (WACC/KE) em % ao ano
  opcoes?: {
    /** Regime tributário da empresa (empresas.forma_tributacao), usado no NOPAT do EVA. */
    formaTributacao?: string | null
    /** Estoques do exercício anterior, para derivar as compras do PMP. */
    estoquesAnterior?: number | null
    /** Compras reais do período (notas fiscais de entrada / pedidos recebidos). */
    comprasPeriodo?: number | null
  },
): IndicadoresAvancadosResultado {
  const calcB = calcularBalanco(balanco)
  const calcD = calcularDre(dre)

  const ativoTotal = calcB.ativoTotal
  const patrimonioLiquido = calcB.patrimonioLiquido
  const passivoTotal = calcB.passivoTotal
  const receitaLiquida = calcD.receitaLiquida
  const lucroLiquido = calcD.lucroLiquido
  // EBIT: resultado antes de juros e tributos sobre o lucro (LAJIR).
  const ebit = calcD.ebit
  const ebitda = calcD.ebitda
  const despesasFinanceiras = dre?.despesas_financeiras || 0

  const seguro = (num: number, den: number): number | null => (den > 0 ? num / den : null)

  // ===================== EVA =====================
  // NOPAT = EBIT × (1 − alíquota efetiva do regime da empresa).
  // Antes a alíquota era 34% fixa para todos, o que penalizava Simples/MEI.
  const aliquota = aliquotaEfetivaLucro(opcoes?.formaTributacao)
  const nopat = ebit * (1 - aliquota)
  // Capital investido = patrimônio líquido + dívida onerosa TOTAL
  // (curto e longo prazo). Considerar só o longo prazo subestimava o capital
  // de empresas que se financiam com capital de giro.
  const dividaOnerosa =
    (balanco?.emprestimos_curto_prazo || 0) + (balanco?.emprestimos_longo_prazo || 0)
  const capitalInvestido = patrimonioLiquido + dividaOnerosa
  const custoCapital = capitalInvestido * (custoCapitalPct / 100)
  const eva = nopat - custoCapital
  const evaResultado: EvaResultado = {
    temDados: ativoTotal > 0 || receitaLiquida > 0,
    nopat,
    custoCapital,
    capitalInvestido,
    eva,
    margemEva: receitaLiquida > 0 ? (eva / receitaLiquida) * 100 : null,
  }

  // ===================== DuPont =====================
  const margemLiquida = seguro(lucroLiquido, receitaLiquida)
  const giroAtivo = seguro(receitaLiquida, ativoTotal)
  const alavancagemFinanceira = seguro(ativoTotal, patrimonioLiquido)
  const roe = seguro(lucroLiquido, patrimonioLiquido)
  const roa = seguro(lucroLiquido, ativoTotal)

  const dupont: DuPontResultado = {
    temDados: ativoTotal > 0 && receitaLiquida > 0,
    margemLiquida: margemLiquida !== null ? margemLiquida * 100 : null,
    giroAtivo,
    alavancagemFinanceira,
    roe: roe !== null ? roe * 100 : null,
    roa: roa !== null ? roa * 100 : null,
  }

  // ===================== Ciclo de Conversão de Caixa =====================
  // Regra única (src/lib/prazosMedios.ts): PMP usa COMPRAS como denominador,
  // nunca CMV solto nem despesas operacionais.
  const prazos = calcularPrazosMedios({
    contasReceber: balanco?.contas_receber || 0,
    fornecedores: balanco?.fornecedores || 0,
    estoques: balanco?.estoques || 0,
    receitaBruta: dre?.receita_bruta || 0,
    cmv: dre?.custo_mercadorias || 0,
    estoquesAnterior: opcoes?.estoquesAnterior ?? null,
    comprasPeriodo: opcoes?.comprasPeriodo ?? null,
    dias: 360,
  })

  const ciclo: CicloCaixaResultado = {
    temDados:
      (balanco?.contas_receber || 0) > 0 ||
      (balanco?.estoques || 0) > 0 ||
      (balanco?.fornecedores || 0) > 0,
    pme: prazos.pme,
    pmr: prazos.pmr,
    pmp: prazos.pmp,
    cicloOperacional: prazos.cicloOperacional,
    cicloConversaoCaixa: prazos.cicloFinanceiro,
    pmpAproximado: prazos.pmpAproximado,
    comprasBase: prazos.compras,
    origemCompras: prazos.origemCompras,
    avisos: prazos.avisos,
  }

  // ===================== Cobertura de Juros =====================
  // Cobertura de juros é, por definição, EBIT ÷ juros — não EBITDA ÷ juros.
  const cobertura = despesasFinanceiras > 0 ? ebit / despesasFinanceiras : null

  const coberturaResultado: CoberturaJurosResultado = {
    temDados: ebit !== 0 || despesasFinanceiras > 0,
    ebit,
    despesasFinanceiras,
    cobertura,
    classificacao: classificarCobertura(cobertura),
  }

  return {
    eva: evaResultado,
    dupont,
    ciclo,
    cobertura: coberturaResultado,
    resumo: {
      temDados: ativoTotal > 0 || receitaLiquida > 0,
      ativoTotal,
      passivoTotal,
      patrimonioLiquido,
      receitaLiquida,
      lucroLiquido,
      ebit,
      ebitda,
      ebitdaCompleto: calcD.ebitdaCompleto,
    },
  }
}
