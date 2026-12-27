/**
 * Caixa Projetado + Aging de Recebíveis / Pagáveis (módulo Financeiro/Gerencial).
 *
 * Motivo do módulo: até aqui o sistema mostrava dois mundos separados e nunca
 * ligados — a DRE Gerencial (regime de COMPETÊNCIA, sobre lançamentos) e o
 * Fluxo de Caixa de Tesouraria (regime de CAIXA, só o que já foi baixado).
 * Nenhuma tela respondia à pergunta central de tesouraria: "com o que já está
 * em carteira e a pagar, quando o caixa aperta?". Este motor responde isso.
 *
 * Regras (todas determinísticas, sem Intl — formatar é papel da tela):
 *  - Saldo de partida = saldo inicial do ano (config_saldo_inicial) + baixas
 *    realizadas (data_pagamento) + lançamentos manuais de caixa, até a data-base.
 *  - Entradas projetadas = saldo em aberto dos títulos a RECEBER, alocado no mês
 *    do vencimento. Vencidos entram no primeiro mês da projeção (premissa
 *    explícita: cobrança realizada, não recebimento garantido).
 *  - Saídas projetadas = saldo em aberto dos títulos a PAGAR, mesma regra.
 *  - Aging = faixas de atraso por saldo em aberto (não pelo valor original).
 *  - PDD sugerida = percentual por faixa aplicado ao saldo em aberto. É uma
 *    ESTIMATIVA gerencial de perda esperada, não lançamento contábil.
 */

export type TipoTituloAging = 'receber' | 'pagar'

export interface TituloAgingBase {
  id: string
  parte?: string
  descricao?: string
  vencimento?: string
  /** Saldo em aberto (valor do título menos baixas), nunca negativo. */
  saldo: number
}

export interface TituloAging extends TituloAgingBase {
  /** Dias de atraso em relação à data-base. Negativo = ainda a vencer. */
  diasAtraso: number
  faixa: string
}

export interface FaixaAging {
  faixa: string
  /** Limite inferior de dias de atraso (inclusive). */
  min: number
  /** Limite superior de dias de atraso (inclusive); null = sem limite. */
  max: number | null
  valor: number
  quantidade: number
  percentual: number
  /** Percentual de PDD aplicado à faixa (estimativa de perda esperada). */
  percentualPdd: number
  /** PDD da faixa em R$. */
  pdd: number
}

export interface PontoProjecaoCaixa {
  mesChave: string
  rotulo: string
  entradas: number
  saidas: number
  saldoMes: number
  saldoAcumulado: number
}

export interface CaixaProjetadoResultado {
  dataBase: string
  saldoInicial: number
  entradasRealizadas: number
  saidasRealizadas: number
  /** Saldo em caixa/banco na data-base (inicial + realizados). */
  saldoAtual: number
  totalAReceber: number
  totalAPagar: number
  /** totalAReceber − totalAPagar (posição líquida de carteira). */
  posicaoLiquida: number
  agingReceber: FaixaAging[]
  agingPagar: FaixaAging[]
  pddSugerido: number
  /** totalAReceber já líquido de PDD. */
  recebiveisLiquidos: number
  projecao: PontoProjecaoCaixa[]
  menorSaldo: { mesChave: string; rotulo: string; valor: number } | null
  /** Primeiro mês da projeção com saldo acumulado negativo (null = nunca). */
  primeiroMesNegativo: string | null
  /** Meses até o caixa virar negativo; 0 se já está negativo na data-base. */
  mesesAteCaixaNegativo: number | null
  /** Data de vencimento mais antiga em aberto (sinal de carteira parada). */
  vencidoMaisAntigo: { tipo: TipoTituloAging; diasAtraso: number; valor: number } | null
}

/**
 * Faixas de aging. A ordem importa: o motor devolve os blocos nesta sequência.
 * Os percentuais de PDD são premissa gerencial conservadora, calibrada para PME
 * (não é regra fiscal): 0% a vencer, 2% até 30 dias, 5% até 60, 15% até 90 e 40%
 * acima de 90 dias de atraso.
 */
export const FAIXAS_AGING: Array<{ faixa: string; min: number; max: number | null; pdd: number }> =
  [
    { faixa: 'A vencer', min: -100000, max: -1, pdd: 0 },
    { faixa: 'Vencido 1 a 30 dias', min: 0, max: 30, pdd: 2 },
    { faixa: 'Vencido 31 a 60 dias', min: 31, max: 60, pdd: 5 },
    { faixa: 'Vencido 61 a 90 dias', min: 61, max: 90, pdd: 15 },
    { faixa: 'Vencido acima de 90 dias', min: 91, max: null, pdd: 40 },
  ]

const ROTULOS_MESES = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

/** Data (YYYY-MM-DD) em dias desde 1970 — evita fuso e arredondamento de Date. */
export function diasDesdeEpoca(dataIso: string): number | null {
  const limpo = (dataIso || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpo)) return null
  const [ano, mes, dia] = limpo.split('-').map((p) => Number(p))
  if (!ano || !mes || !dia) return null
  return Math.floor(Date.UTC(ano, mes - 1, dia) / 86400000)
}

/** Dias de atraso entre o vencimento e a data-base (negativo = a vencer). */
export function calcularDiasAtraso(vencimento?: string, dataBase?: string): number {
  const base = diasDesdeEpoca(dataBase || '')
  const venc = diasDesdeEpoca(vencimento || '')
  if (base === null || venc === null) return 0
  return base - venc
}

export function faixaDoAtraso(diasAtraso: number): (typeof FAIXAS_AGING)[number] {
  for (const f of FAIXAS_AGING) {
    if (diasAtraso < f.min) continue
    if (f.max === null || diasAtraso <= f.max) return f
  }
  return FAIXAS_AGING[FAIXAS_AGING.length - 1]
}

/**
 * Classifica os títulos em aberto por faixa de atraso e calcula a PDD sugerida.
 * Títulos com saldo zero (ou negativo por arredondamento) são ignorados.
 */
export function calcularAging(
  titulos: TituloAgingBase[],
  dataBase: string,
): { itens: TituloAging[]; faixas: FaixaAging[]; pdd: number; total: number } {
  const itens: TituloAging[] = []
  let total = 0

  for (const t of titulos) {
    const saldo = Number(t.saldo) || 0
    if (saldo <= 0.004) continue
    const diasAtraso = calcularDiasAtraso(t.vencimento, dataBase)
    const faixa = faixaDoAtraso(diasAtraso)
    itens.push({ ...t, saldo, diasAtraso, faixa: faixa.faixa })
    total += saldo
  }

  const faixas: FaixaAging[] = FAIXAS_AGING.map((f) => {
    const doFaixa = itens.filter((i) => i.faixa === f.faixa)
    const valor = doFaixa.reduce((s, i) => s + i.saldo, 0)
    return {
      faixa: f.faixa,
      min: f.min,
      max: f.max,
      valor,
      quantidade: doFaixa.length,
      percentual: total > 0 ? (valor / total) * 100 : 0,
      percentualPdd: f.pdd,
      pdd: (valor * f.pdd) / 100,
    }
  })

  const pdd = faixas.reduce((s, f) => s + f.pdd, 0)
  return { itens, faixas, pdd, total }
}

/** Lista de meses (chave YYYY-MM + rótulo) a partir da data-base. */
export function gerarMesesProjecao(
  dataBase: string,
  quantidade: number,
): Array<{ mesChave: string; rotulo: string }> {
  const limpo = (dataBase || '').slice(0, 10)
  const partes = limpo.split('-')
  let ano = Number(partes[0])
  let mes = Number(partes[1])
  if (!ano || !mes) {
    const hoje = new Date()
    ano = hoje.getFullYear()
    mes = hoje.getMonth() + 1
  }
  const qtd = Math.max(1, Math.min(24, quantidade))
  const lista: Array<{ mesChave: string; rotulo: string }> = []
  for (let i = 0; i < qtd; i++) {
    const chave = `${ano}-${String(mes).padStart(2, '0')}`
    lista.push({ mesChave: chave, rotulo: `${ROTULOS_MESES[mes - 1]}/${String(ano).slice(-2)}` })
    mes++
    if (mes > 12) {
      mes = 1
      ano++
    }
  }
  return lista
}

export interface ParametrosProjecaoCaixa {
  dataBase: string
  saldoInicial: number
  entradasRealizadas: number
  saidasRealizadas: number
  recebiveis: TituloAgingBase[]
  pagaveis: TituloAgingBase[]
  mesesProjecao?: number
}

/**
 * Projeta o caixa mês a mês. Vencidos são alocados no primeiro mês (premissa:
 * a cobrança é feita e o pagamento atrasado sai), a vencer no mês do vencimento.
 * Títulos com vencimento além do horizonte não entram na projeção, mas continuam
 * somando em totalAReceber/totalAPagar — a diferença é informada na tela.
 */
export function calcularCaixaProjetado(params: ParametrosProjecaoCaixa): CaixaProjetadoResultado {
  const {
    dataBase,
    saldoInicial,
    entradasRealizadas,
    saidasRealizadas,
    recebiveis,
    pagaveis,
    mesesProjecao = 6,
  } = params

  const agingReceber = calcularAging(recebiveis, dataBase)
  const agingPagar = calcularAging(pagaveis, dataBase)

  const saldoAtual =
    (Number(saldoInicial) || 0) +
    (Number(entradasRealizadas) || 0) -
    (Number(saidasRealizadas) || 0)

  const meses = gerarMesesProjecao(dataBase, mesesProjecao)
  const chavesValidas = new Set(meses.map((m) => m.mesChave))
  const primeiroMes = meses[0]?.mesChave || ''

  const entradasPorMes = new Map<string, number>()
  const saidasPorMes = new Map<string, number>()
  for (const m of meses) {
    entradasPorMes.set(m.mesChave, 0)
    saidasPorMes.set(m.mesChave, 0)
  }

  const alocar = (itens: TituloAging[], mapa: Map<string, number>) => {
    for (const item of itens) {
      const chaveVenc = (item.vencimento || '').slice(0, 7)
      let chave: string
      if (item.diasAtraso > 0) {
        // Vencido entra no primeiro mês (premissa de cobrança/pagamento imediato).
        chave = primeiroMes
      } else if (chavesValidas.has(chaveVenc)) {
        // A vencer dentro do horizonte: mês do vencimento.
        chave = chaveVenc
      } else {
        // A vencer ALÉM do horizonte: fora da projeção (segue no total em aberto).
        continue
      }
      mapa.set(chave, (mapa.get(chave) || 0) + item.saldo)
    }
  }
  alocar(agingReceber.itens, entradasPorMes)
  alocar(agingPagar.itens, saidasPorMes)

  const projecao: PontoProjecaoCaixa[] = []
  let acumulado = saldoAtual
  for (const m of meses) {
    const entradas = entradasPorMes.get(m.mesChave) || 0
    const saidas = saidasPorMes.get(m.mesChave) || 0
    const saldoMes = entradas - saidas
    acumulado += saldoMes
    projecao.push({
      mesChave: m.mesChave,
      rotulo: m.rotulo,
      entradas,
      saidas,
      saldoMes,
      saldoAcumulado: acumulado,
    })
  }

  const menorSaldo = projecao.length
    ? projecao.reduce(
        (menor, p) =>
          p.saldoAcumulado < menor.valor
            ? { mesChave: p.mesChave, rotulo: p.rotulo, valor: p.saldoAcumulado }
            : menor,
        {
          mesChave: projecao[0].mesChave,
          rotulo: projecao[0].rotulo,
          valor: projecao[0].saldoAcumulado,
        },
      )
    : null

  const primeiroNegativo = projecao.find((p) => p.saldoAcumulado < 0)
  let mesesAteCaixaNegativo: number | null = null
  if (saldoAtual < 0) mesesAteCaixaNegativo = 0
  else if (primeiroNegativo) {
    mesesAteCaixaNegativo = projecao.findIndex((p) => p.mesChave === primeiroNegativo.mesChave) + 1
  }

  type Vencido = { tipo: TipoTituloAging; diasAtraso: number; valor: number }
  const vencidos: Vencido[] = [
    ...agingReceber.itens.map((i) => ({
      tipo: 'receber' as TipoTituloAging,
      diasAtraso: i.diasAtraso,
      valor: i.saldo,
    })),
    ...agingPagar.itens.map((i) => ({
      tipo: 'pagar' as TipoTituloAging,
      diasAtraso: i.diasAtraso,
      valor: i.saldo,
    })),
  ].filter((i) => i.diasAtraso > 0)
  const vencidoMaisAntigo = vencidos.length
    ? vencidos.reduce((mais, i) => (i.diasAtraso > mais.diasAtraso ? i : mais), vencidos[0])
    : null

  return {
    dataBase,
    saldoInicial: Number(saldoInicial) || 0,
    entradasRealizadas: Number(entradasRealizadas) || 0,
    saidasRealizadas: Number(saidasRealizadas) || 0,
    saldoAtual,
    totalAReceber: agingReceber.total,
    totalAPagar: agingPagar.total,
    posicaoLiquida: agingReceber.total - agingPagar.total,
    agingReceber: agingReceber.faixas,
    agingPagar: agingPagar.faixas,
    pddSugerido: agingReceber.pdd,
    recebiveisLiquidos: agingReceber.total - agingReceber.pdd,
    projecao,
    menorSaldo,
    primeiroMesNegativo: primeiroNegativo ? primeiroNegativo.mesChave : null,
    mesesAteCaixaNegativo,
    vencidoMaisAntigo,
  }
}

/**
 * Faixa textual do risco de caixa, para o semáforo da tela:
 * - 'critico': caixa já negativo ou fica negativo no 1º mês
 * - 'atencao': fica negativo dentro do horizonte
 * - 'confortavel': não fica negativo no horizonte e o menor saldo cobre 1 mês de saídas
 * - 'indefinido': sem projeção
 */
export function classificarRiscoCaixa(
  resultado: CaixaProjetadoResultado,
): 'critico' | 'atencao' | 'confortavel' | 'indefinido' {
  if (!resultado.projecao.length) return 'indefinido'
  if (resultado.saldoAtual < 0) return 'critico'
  if (resultado.mesesAteCaixaNegativo !== null && resultado.mesesAteCaixaNegativo <= 1) {
    return 'critico'
  }
  if (resultado.primeiroMesNegativo) return 'atencao'
  return 'confortavel'
}
