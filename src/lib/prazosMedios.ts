/**
 * Regra ÚNICA dos Prazos Médios (PMR, PMP, PME) e do Ciclo de Conversão de Caixa.
 *
 * Antes deste módulo o sistema tinha três definições concorrentes do mesmo
 * indicador, e a mesma empresa no mesmo exercício aparecia com PMP diferente
 * em telas diferentes:
 *
 *  - indicadoresFinanceirosCalculo.ts  → PMP = Fornecedores ÷ (Desp. Variáveis + Desp. Fixas)
 *  - indicadoresAvancadosCalculo.ts    → PMP = Fornecedores ÷ CMV
 *  - financeCalculations.ts (capital de giro) → PMP = Fornecedores ÷ CMV
 *
 * Regra adotada (a contabilmente correta para gestão):
 *
 *  - PMR = (Contas a Receber ÷ Receita Bruta) × 360   — 1 ano comercial.
 *  - PMP = (Fornecedores ÷ Compras) × 360
 *  - PME = (Estoques ÷ CMV) × 360
 *
 * O denominador do PMP são as COMPRAS, porque é o prazo de pagamento das
 * compras, não das despesas inteiras. Como o sistema não guarda a compra bruta
 * do período, a compra é derivada da identidade contábil:
 *
 *     CMV = Estoque Inicial + Compras − Estoque Final
 *     ⇒ Compras = CMV + (Estoque Final − Estoque Inicial)
 *
 * Sem dois anos de balanço, usa-se CMV como aproximação e o resultado é
 * marcado com `pmpAproximado: true` — quem exibe pode avisar o usuário em vez
 * de entregar um número silenciosamente torto. Usar "despesas operacionais"
 * como denominador (comportamento antigo) inflava o denominador e fazia o prazo
 * de pagamento parecer menor do que realmente é.
 *
 * Sem campos novos no banco: usa apenas `balancos` (estoques dos dois anos) e
 * `dre` (CMV, receita bruta) que já existem.
 */

export interface EntradaPrazosMedios {
  /** Contas a Receber do fim do exercício. */
  contasReceber: number
  /** Fornecedores do fim do exercício. */
  fornecedores: number
  /** Estoques do fim do exercício (estoque final). */
  estoques: number
  /** Receita Bruta da DRE do exercício. */
  receitaBruta: number
  /** CMV (Custo das Mercadorias Vendidas) da DRE do exercício. */
  cmv: number
  /** Estoques do fim do exercício ANTERIOR. Ausente = compras aproximadas pelo CMV. */
  estoquesAnterior?: number | null
  /** Compras reais do período (notas de entrada). Informada, sobrepõe a derivação pelo CMV. */
  comprasPeriodo?: number | null
  /** Número de dias do período (padrão 360, o ano comercial usado no sistema). */
  dias?: number
}

export interface PrazosMediosCalculado {
  /** Prazo Médio de Recebimento, em dias. null quando não há base de cálculo. */
  pmr: number | null
  /** Prazo Médio de Pagamento, em dias. null quando não há base de cálculo. */
  pmp: number | null
  /** Prazo Médio de Estocagem, em dias. null quando não há base de cálculo. */
  pme: number | null
  /** Compras usadas no denominador do PMP (derivadas ou aproximadas pelo CMV). */
  compras: number
  /** true quando não havia estoque inicial e as compras foram aproximadas pelo CMV. */
  pmpAproximado: boolean
  /** PME + PMR. */
  cicloOperacional: number | null
  /** PME + PMR − PMP (Ciclo de Conversão de Caixa). */
  cicloFinanceiro: number | null
  /** Denominador/base usada em cada indicador, para rastreabilidade na tela. */
  bases: {
    receitaBruta: number
    compras: number
    cmv: number
    estoquesAnterior: number | null
  }
  /** De onde saiu o denominador do PMP: notas de entrada, variação de estoques ou CMV puro. */
  origemCompras: 'notas_entrada' | 'variacao_estoques' | 'cmv'
  /** Motivos de indicador nulo ou de aproximação, para a tela explicar o número. */
  avisos: string[]
}

/**
 * Deriva as compras do período a partir do CMV e da variação de estoques.
 * Sem estoque anterior conhecido, assume compras = CMV e sinaliza a aproximação.
 */
export function calcularComprasPeriodo(
  cmv: number,
  estoquesFinal: number,
  estoquesAnterior?: number | null,
): { compras: number; aproximado: boolean } {
  const cmvSeguro = Number(cmv) || 0
  const finalSeguro = Number(estoquesFinal) || 0
  const anteriorValido =
    estoquesAnterior === null || estoquesAnterior === undefined ? null : Number(estoquesAnterior)

  if (anteriorValido === null || !Number.isFinite(anteriorValido)) {
    return { compras: cmvSeguro, aproximado: true }
  }

  // Compras = CMV + (Estoque Final − Estoque Inicial)
  const compras = cmvSeguro + (finalSeguro - anteriorValido)
  // Compras negativas são impossíveis: devolve 0 em vez de um prazo negativo absurdo.
  return { compras: Math.max(0, compras), aproximado: false }
}

/** Calcula os três prazos médios e os dois ciclos com uma regra única. */
export function calcularPrazosMedios(entrada: EntradaPrazosMedios): PrazosMediosCalculado {
  const dias = Number(entrada.dias) > 0 ? Number(entrada.dias) : 360

  const contasReceber = Number(entrada.contasReceber) || 0
  const fornecedores = Number(entrada.fornecedores) || 0
  const estoques = Number(entrada.estoques) || 0
  const receitaBruta = Number(entrada.receitaBruta) || 0
  const cmv = Number(entrada.cmv) || 0

  // Compras reais informadas (notas de entrada) têm prioridade sobre a derivação
  // contábil pelo CMV — são o denominador mais fiel do PMP.
  const comprasInformadas =
    entrada.comprasPeriodo === null || entrada.comprasPeriodo === undefined
      ? null
      : Number(entrada.comprasPeriodo)
  const comprasValidas =
    comprasInformadas !== null && Number.isFinite(comprasInformadas) && comprasInformadas > 0

  const derivadas = calcularComprasPeriodo(cmv, estoques, entrada.estoquesAnterior)
  const compras = comprasValidas ? (comprasInformadas as number) : derivadas.compras
  const aproximado = comprasValidas ? false : derivadas.aproximado
  const origemCompras: PrazosMediosCalculado['origemCompras'] = comprasValidas
    ? 'notas_entrada'
    : derivadas.aproximado
      ? 'cmv'
      : 'variacao_estoques'

  const avisos: string[] = []
  if (fornecedores <= 0) {
    avisos.push('Sem fornecedores no balanço: PMP não calculável.')
  }
  if (aproximado && !comprasValidas) {
    avisos.push('Sem estoque do exercício anterior: compras aproximadas pelo CMV.')
  }

  const pmr = receitaBruta > 0 ? (contasReceber / receitaBruta) * dias : null
  const pmp = compras > 0 ? (fornecedores / compras) * dias : null
  const pme = cmv > 0 ? (estoques / cmv) * dias : null

  const cicloOperacional = pme !== null && pmr !== null ? pme + pmr : null
  const cicloFinanceiro = cicloOperacional !== null && pmp !== null ? cicloOperacional - pmp : null

  return {
    pmr,
    pmp,
    pme,
    compras,
    pmpAproximado: aproximado,
    cicloOperacional,
    cicloFinanceiro,
    bases: {
      receitaBruta,
      compras,
      cmv,
      estoquesAnterior:
        entrada.estoquesAnterior === null || entrada.estoquesAnterior === undefined
          ? null
          : Number(entrada.estoquesAnterior),
    },
    origemCompras,
    avisos,
  }
}

/** Rótulo curto da origem do denominador do PMP, para exibir junto do número. */
export function rotuloOrigemCompras(pmpAproximado: boolean): string {
  return pmpAproximado
    ? 'Compras aproximadas pelo CMV (sem estoque do exercício anterior)'
    : 'Compras derivadas da variação de estoques'
}
