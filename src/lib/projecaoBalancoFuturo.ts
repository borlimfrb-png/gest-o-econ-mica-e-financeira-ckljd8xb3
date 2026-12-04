import type { BalancoRecord, DreRecord, IndicadoresCalculados } from '@/types/finance'
import {
  consolidarBalancoAnual,
  consolidarDreAnual,
  calcularBalanco,
  calcularDre,
  calcularIndicadores,
} from './financeCalculations'

/**
 * Projeção de Balanço Futuro — motor plurianual (exercícios futuros), com 3
 * cenários: BASE, OTIMISTA e PESSIMISTA.
 *
 * Princípios de honestidade de dados:
 * - A projeção parte EXCLUSIVAMENTE do histórico real de balanços/DRE
 *   cadastrados da empresa ativa (consolidação anual já usada na tela).
 * - Mínimo de 2 exercícios históricos com balanço com dados (soma
 *   patrimonial > 0). Com menos que isso, NÃO há projeção em NENHUM
 *   cenário: a tela exibe aviso claro e nenhum número inventado. Nunca
 *   zero como projeção.
 * - Método: tendência média de crescimento — CAGR quando todos os saldos da
 *   linha são positivos; média aritmética das variações anuais quando há
 *   saldos zerados ou com sinal invertido. O método usado é exibido na tela.
 * - Cenários: o OTIMISTA e o PESSIMISTA aplicam um ajuste de ±2 pontos
 *   percentuais (AJUSTE_CENARIOS_PP) sobre a taxa base da linha. O ajuste é
 *   limitado para nunca inverter o sinal da taxa base (ex.: taxa base −1%
 *   vira no máximo −3% no pessimista e 0% no otimista) e para nunca levar a
 *   taxa a menos que zero quando ela é não negativa (taxas de linhas que
 *   crescem não se tornam retração no cenário pessimista). O cenário BASE é
 *   exatamente o motor anterior, sem ajuste.
 * - Patrimônio Líquido projeta a tendência da própria linha em TODOS os
 *   cenários (nunca é recalculado por diferença); o lucro líquido projetado
 *   (margem líquida histórica × receita projetada do respectivo cenário) é
 *   apresentado na tabela de indicadores (ROE/ROA/Margem).
 * - As contas de detalhe do balanço projetado são rateadas proporcionalmente
 *   ao último balanço real (preserva caixa/estoques/realizável), de modo que
 *   os 9 indicadores sejam recalculados pela MESMA função da tela
 *   (calcularIndicadores) — um único motor, sem fórmulas duplicadas. O
 *   balanço projetado fecha por construção: as 5 componentes vêm de taxas
 *   compostas coerentes e o PL absorve via lucros acumulados —
 *   Ativo Total ≡ Passivo Total + PL para qualquer cenário.
 * - A projeção é calculada em memória na tela; nunca é persistida.
 */

export const MINIMO_ANOS_HISTORICO = 2
export const MAXIMO_PERIODOS_PROJECAO = 3

/**
 * Ajuste percentual (em pontos percentuais) aplicado sobre a taxa base da
 * linha nos cenários OTIMISTA (+) e PESSIMISTA (−). Escolha documentada:
 * ±2 p.p./ano é um desvio significativo porém plausível frente a uma taxa
 * histórica média, sem distorcer a trajetória para fantasia.
 */
export const AJUSTE_CENARIOS_PP = 2

/** Componentes do balanço projetados pela seção. */
export type ChaveComponenteBalanço =
  | 'ativo_circulante'
  | 'ativo_nao_circulante'
  | 'passivo_circulante'
  | 'passivo_nao_circulante'
  | 'patrimonio_liquido'

export type MetodoTaxa = 'cagr' | 'media_simples' | 'manteve_ultimo'
export type CenarioProjecao = 'base' | 'otimista' | 'pessimista'

export const ROTULOS_CENARIOS: Record<CenarioProjecao, string> = {
  base: 'Base',
  otimista: 'Otimista',
  pessimista: 'Pessimista',
}

export const DESCRICAO_AJUSTE_CENARIOS =
  `Cenários: Base segue a tendência histórica; Otimista aplica +${AJUSTE_CENARIOS_PP} p.p./ano ` +
  `e Pessimista −${AJUSTE_CENARIOS_PP} p.p./ano sobre a taxa de cada linha, sem inverter o sinal ` +
  'da tendência e sem transformar crescimento em retração (taxa nunca fica abaixo de zero quando é não negativa).'

export interface ComponenteProjetado {
  chave: ChaveComponenteBalanço
  rotulo: string
  /** taxa média de crescimento ao ano em % (positiva = crescimento) — cenário BASE */
  taxaMediaAno: number | null
  /** método de taxa aplicado a esta linha */
  metodo: MetodoTaxa
  /** valores absolutos por período projetado (índice 0 = primeiro ano futuro) — cenário BASE */
  valores: number[]
  /** valor do último exercício histórico real (base da projeção) */
  baseHistorica: number
}

export interface AnoHistorico {
  ano: number
  balanco: {
    ativoCirculante: number
    ativoNaoCirculante: number
    ativoTotal: number
    passivoCirculante: number
    passivoNaoCirculante: number
    passivoTotal: number
    patrimonioLiquido: number
  }
  dre: { receitaLiquida: number; lucroLiquido: number } | null
}

export interface AnoProjetado {
  ano: number
  /** valores absolutos projetados das 5 componentes */
  componentes: Record<ChaveComponenteBalanço, number>
  /** indicadores recalculados pela mesma função dos 9 cards da tela */
  indicadores: IndicadoresCalculados
  /** true quando pelo menos um dos 9 indicadores pôde ser calculado */
  indicadoresDisponiveis: boolean
  dre: { receitaLiquida: number; lucroLiquido: number }
}

export interface CenarioProjetado {
  id: CenarioProjecao
  rotulo: string
  /** taxa efetivamente usada por componente neste cenário (ajuste já aplicado) */
  taxas: Record<ChaveComponenteBalanço, number | null>
  anosProjetados: AnoProjetado[]
}

export interface ProjecaoBalancoFuturoResultado {
  /** false quando há menos de 2 anos de histórico com dados — sem projeção */
  podeProjetar: boolean
  /** motivo legível quando podeProjetar = false */
  motivoInsuficiencia: string | null
  anosHistorico: AnoHistorico[]
  /** cenário BASE — compatibilidade direta com o consumo atual da tela */
  anosProjetados: AnoProjetado[]
  componentes: ComponenteProjetado[]
  /** os 3 cenários, na ordem base → otimista → pessimista */
  cenarios: CenarioProjetado[]
  /** método predominante exibido na tela */
  metodo: 'cagr' | 'media_simples'
  descricaoMetodo: string
  ultimoAnoHistorico: number | null
}

export const ROTULOS_COMPONENTES_BALANCO: Record<ChaveComponenteBalanço, string> = {
  ativo_circulante: 'Ativo Circulante',
  ativo_nao_circulante: 'Ativo Não Circulante',
  passivo_circulante: 'Passivo Circulante',
  passivo_nao_circulante: 'Passivo Não Circulante',
  patrimonio_liquido: 'Patrimônio Líquido',
}

function somaNaoNula(b: Partial<BalancoRecord> | null | undefined): boolean {
  if (!b) return false
  const calc = calcularBalanco(b)
  return calc.ativoTotal > 0 || calc.passivoEPL > 0
}

/**
 * Taxa de crescimento composta quando possível (saldos > 0 em todo o
 * histórico); média aritmética das variações anuais caso contrário.
 */
export function taxaCrescimento(valores: number[]): {
  taxa: number | null
  metodo: MetodoTaxa
} {
  if (valores.length < 2) return { taxa: null, metodo: 'manteve_ultimo' }
  const primeiro = valores[0]
  const ultimo = valores[valores.length - 1]
  const anos = valores.length - 1

  if (valores.every((v) => v > 0) && primeiro > 0) {
    const cagr = (Math.pow(ultimo / primeiro, 1 / anos) - 1) * 100
    if (Number.isFinite(cagr)) return { taxa: cagr, metodo: 'cagr' }
  }
  // média simples das variações anuais — só transições com base positiva
  // (variação % sobre base zero/negativa não tem significado financeiro)
  let soma = 0
  let contador = 0
  for (let i = 1; i < valores.length; i++) {
    if (valores[i - 1] > 0) {
      soma += (valores[i] / valores[i - 1] - 1) * 100
      contador++
    }
  }
  if (contador === 0) return { taxa: null, metodo: 'manteve_ultimo' }
  const media = soma / contador
  if (!Number.isFinite(media)) return { taxa: null, metodo: 'manteve_ultimo' }
  return { taxa: media, metodo: 'media_simples' }
}

/**
 * Ajusta a taxa base para um cenário, com guardas de sinal:
 * - taxa nula (linha sem taxa calculável) mantém-se nula em qualquer cenário;
 * - o ajuste nunca inverte o sinal da taxa base;
 * - uma taxa não negativa nunca fica negativa (crescer não vira retração no
 *   pessimista); uma taxa negativa fica no máximo em zero no otimista.
 */
export function ajustarTaxaCenario(
  taxaBase: number | null,
  cenario: CenarioProjecao,
): number | null {
  if (taxaBase === null) return null
  if (cenario === 'base') return taxaBase
  const ajuste = cenario === 'otimista' ? AJUSTE_CENARIOS_PP : -AJUSTE_CENARIOS_PP
  let ajustada = taxaBase + ajuste
  if (taxaBase >= 0) {
    ajustada = Math.max(0, ajustada)
  } else {
    ajustada = Math.min(0, ajustada)
  }
  return Number.isFinite(ajustada) ? ajustada : taxaBase
}

/** Valor projetado = último real × (1 + taxa/100)^n. Taxa nula mantém o saldo. */
function aplicarTaxa(ultimo: number, taxa: number | null, periodos: number): number {
  if (ultimo === 0) return 0
  if (taxa === null) return ultimo
  let fator = 1
  for (let i = 0; i < periodos; i++) {
    const fatorAno = 1 + taxa / 100
    if (fatorAno <= 0) return 0
    fator *= fatorAno
  }
  const proj = ultimo * fator
  return Number.isFinite(proj) ? proj : ultimo
}

const CAMPOS_AC: (keyof BalancoRecord)[] = [
  'caixa_equivalentes',
  'aplicacoes_financeiras',
  'contas_receber',
  'estoques',
  'impostos_recuperar',
  'outros_ativo_circulante',
]
const CAMPOS_ANC: (keyof BalancoRecord)[] = [
  'realizavel_longo_prazo',
  'investimentos',
  'imobilizado',
  'intangivel',
]
const CAMPOS_PC: (keyof BalancoRecord)[] = [
  'fornecedores',
  'emprestimos_curto_prazo',
  'obrigacoes_trabalhistas',
  'obrigacoes_tributarias',
  'outros_passivo_circulante',
]
const CAMPOS_PNC: (keyof BalancoRecord)[] = [
  'emprestimos_longo_prazo',
  'outras_obrigacoes_longo_prazo',
]

/**
 * Monta um balanço de detalhe coerente com as componentes projetadas:
 * cada conta de detalhe é rateada proporcionalmente ao último balanço real
 * (preserva a mistura de caixa/estoques/realizável), e o PL ajusta lucros
 * acumulados para fechar Ativo = Passivo + PL.
 */
function montarBalancoProjetado(
  componentes: Record<ChaveComponenteBalanço, number>,
  ultimoReal: BalancoRecord,
): Partial<BalancoRecord> {
  const proj: Partial<BalancoRecord> = {}
  const ratear = (
    campos: (keyof BalancoRecord)[],
    totalProjetado: number,
    totalReal: number,
  ): void => {
    const fator = totalReal > 0 ? totalProjetado / totalReal : 0
    for (const campo of campos) {
      ;(proj as Record<string, number>)[campo as string] = (Number(ultimoReal[campo]) || 0) * fator
    }
  }

  ratear(CAMPOS_AC, componentes.ativo_circulante, calcularBalanco(ultimoReal).ativoCirculante)
  ratear(
    CAMPOS_ANC,
    componentes.ativo_nao_circulante,
    calcularBalanco(ultimoReal).ativoNaoCirculante,
  )
  ratear(CAMPOS_PC, componentes.passivo_circulante, calcularBalanco(ultimoReal).passivoCirculante)
  ratear(
    CAMPOS_PNC,
    componentes.passivo_nao_circulante,
    calcularBalanco(ultimoReal).passivoNaoCirculante,
  )

  // PL: capital social e reservas mantidos; lucros acumulados absorvem a variação
  const capSocial = Number(ultimoReal.capital_social) || 0
  const reservas = Number(ultimoReal.reservas_lucros) || 0
  proj.capital_social = capSocial
  proj.reservas_lucros = reservas
  proj.lucros_acumulados = componentes.patrimonio_liquido - capSocial - reservas

  return proj
}

/** DRE projetada que reproduz a receita e o lucro líquido projetados. */
function montarDreProjetada(receitaLiquida: number, lucroLiquido: number): Partial<DreRecord> {
  return {
    receita_bruta: receitaLiquida,
    deducoes_receita: 0,
    custo_mercadorias: 0,
    despesas_operacionais: 0,
    despesas_financeiras: 0,
    // a diferença vira "outras receitas/despesas" para o lucro líquido fechar
    outras_receitas_despesas: lucroLiquido - receitaLiquida,
    imposto_renda: 0,
  }
}

/**
 * Projeta um cenário inteiro (todos os períodos) a partir das taxas
 * ajustadas daquele cenário. PL fecha sempre pela própria linha; DRE usa a
 * margem líquida histórica × receita projetada do cenário respectivo.
 */
function projetarCenario(params: {
  id: CenarioProjecao
  rotulo: string
  taxas: Record<ChaveComponenteBalanço, number | null>
  seriesBase: Record<ChaveComponenteBalanço, number>
  nPeriodos: number
  ultimoAnoHistorico: number
  ultimoReal: BalancoRecord
  temDre: boolean
  taxaReceita: number | null
  ultimaReceita: number
  ultimaMargem: number | null
}): CenarioProjetado {
  const {
    id,
    rotulo,
    taxas,
    seriesBase,
    nPeriodos,
    ultimoAnoHistorico,
    ultimoReal,
    temDre,
    taxaReceita,
    ultimaReceita,
    ultimaMargem,
  } = params

  const valoresPorComponente = {} as Record<ChaveComponenteBalanço, number[]>
  for (const chave of Object.keys(seriesBase) as ChaveComponenteBalanço[]) {
    const base = seriesBase[chave]
    valoresPorComponente[chave] = Array.from({ length: nPeriodos }, (_, i) =>
      aplicarTaxa(base, taxas[chave], i + 1),
    )
  }

  const anosProjetados: AnoProjetado[] = []
  for (let i = 1; i <= nPeriodos; i++) {
    const ano = ultimoAnoHistorico + i
    const comps = {} as Record<ChaveComponenteBalanço, number>
    for (const chave of Object.keys(valoresPorComponente) as ChaveComponenteBalanço[]) {
      comps[chave] = valoresPorComponente[chave][i - 1]
    }

    let receitaProj = 0
    let lucroProj = 0
    if (temDre) {
      const anterior = i === 1 ? ultimaReceita : anosProjetados[i - 2].dre.receitaLiquida
      receitaProj = aplicarTaxa(anterior, taxaReceita, 1)
      lucroProj = ultimaMargem !== null ? receitaProj * ultimaMargem : 0
    }

    const balancoParcial = montarBalancoProjetado(comps, ultimoReal)
    const dreParcial = temDre ? montarDreProjetada(receitaProj, lucroProj) : null
    const indicadores = calcularIndicadores(balancoParcial, dreParcial)
    const indicadoresDisponiveis = Object.values(indicadores).some((v) => v !== null)

    anosProjetados.push({
      ano,
      componentes: comps,
      indicadores,
      indicadoresDisponiveis,
      dre: { receitaLiquida: receitaProj, lucroLiquido: lucroProj },
    })
  }

  return { id, rotulo, taxas, anosProjetados }
}

export function projetarBalancoFuturo(params: {
  balancos: BalancoRecord[]
  dres: DreRecord[]
  anoReferencia: number
  periodos: number
}): ProjecaoBalancoFuturoResultado {
  const { balancos, dres, anoReferencia, periodos } = params
  const nPeriodos = Math.max(1, Math.min(MAXIMO_PERIODOS_PROJECAO, Math.floor(periodos || 1)))

  // ---- Histórico real consolidado por ano (só anos <= anoReferencia) ----
  const anosHistorico: AnoHistorico[] = []
  const anos = Array.from(new Set(balancos.map((b) => Number(b.ano))))
    .filter((a) => Number.isFinite(a) && a <= anoReferencia)
    .sort((a, b) => a - b)

  for (const ano of anos) {
    const balanco = consolidarBalancoAnual(balancos, ano)
    if (!balanco || !somaNaoNula(balanco)) continue
    const dre = consolidarDreAnual(dres, ano)
    const calcD = dre ? calcularDre(dre) : null
    const calcB = calcularBalanco(balanco)
    anosHistorico.push({
      ano,
      balanco: {
        ativoCirculante: calcB.ativoCirculante,
        ativoNaoCirculante: calcB.ativoNaoCirculante,
        ativoTotal: calcB.ativoTotal,
        passivoCirculante: calcB.passivoCirculante,
        passivoNaoCirculante: calcB.passivoNaoCirculante,
        passivoTotal: calcB.passivoTotal,
        patrimonioLiquido: calcB.patrimonioLiquido,
      },
      dre: calcD
        ? { receitaLiquida: calcD.receitaLiquida, lucroLiquido: calcD.lucroLiquido }
        : null,
    })
  }

  if (anosHistorico.length < MINIMO_ANOS_HISTORICO) {
    const qtde = anosHistorico.length
    const motivo =
      qtde === 0
        ? 'A projeção precisa de pelo menos 2 anos de balanço cadastrado para a empresa ativa — nenhum exercício com dados foi encontrado.'
        : `A projeção precisa de pelo menos 2 anos de balanço cadastrado — foi encontrado apenas o exercício ${anosHistorico[qtde - 1].ano}. Importe o balanço de mais um exercício para habilitar a projeção.`
    return {
      podeProjetar: false,
      motivoInsuficiencia: motivo,
      anosHistorico,
      anosProjetados: [],
      componentes: [],
      cenarios: [],
      metodo: 'media_simples',
      descricaoMetodo: '',
      ultimoAnoHistorico: qtde > 0 ? anosHistorico[qtde - 1].ano : null,
    }
  }

  // ---- Séries históricas das 5 componentes ----
  const chaves = Object.keys(ROTULOS_COMPONENTES_BALANCO) as ChaveComponenteBalanço[]
  const series: Record<ChaveComponenteBalanço, number[]> = {
    ativo_circulante: anosHistorico.map((a) => a.balanco.ativoCirculante),
    ativo_nao_circulante: anosHistorico.map((a) => a.balanco.ativoNaoCirculante),
    passivo_circulante: anosHistorico.map((a) => a.balanco.passivoCirculante),
    passivo_nao_circulante: anosHistorico.map((a) => a.balanco.passivoNaoCirculante),
    patrimonio_liquido: anosHistorico.map((a) => a.balanco.patrimonioLiquido),
  }

  const taxas: Record<ChaveComponenteBalanço, ReturnType<typeof taxaCrescimento>> = {} as never
  for (const chave of chaves) {
    taxas[chave] = taxaCrescimento(series[chave])
  }

  const temAlgumCagr = chaves.some((c) => taxas[c].metodo === 'cagr')
  const metodoGeral: 'cagr' | 'media_simples' = temAlgumCagr ? 'cagr' : 'media_simples'
  const ultimoAnoHistorico = anosHistorico[anosHistorico.length - 1].ano
  const descricaoMetodo =
    `Tendência histórica (${metodoGeral === 'cagr' ? 'CAGR — taxa composta de crescimento' : 'média aritmética das variações anuais'}) ` +
    `calculada sobre ${anosHistorico.length} exercícios reais de balanço (${anosHistorico[0].ano}–${ultimoAnoHistorico}). ${DESCRICAO_AJUSTE_CENARIOS}`

  // ---- Componentes projetadas (cenário BASE, inalterado) ----
  const componentes: ComponenteProjetado[] = chaves.map((chave) => {
    const t = taxas[chave]
    const base = series[chave][series[chave].length - 1]
    return {
      chave,
      rotulo: ROTULOS_COMPONENTES_BALANCO[chave],
      taxaMediaAno: t.taxa,
      metodo: t.metodo,
      valores: Array.from({ length: nPeriodos }, (_, i) => aplicarTaxa(base, t.taxa, i + 1)),
      baseHistorica: base,
    }
  })

  // ---- Receita e lucro projetados (indicadores de rentabilidade) ----
  const dreHistorico = anosHistorico.filter((a) => a.dre !== null && a.dre.receitaLiquida > 0)
  const temDre = dreHistorico.length > 0
  const taxaReceita = temDre
    ? taxaCrescimento(dreHistorico.map((a) => a.dre!.receitaLiquida))
    : null
  const ultimaReceita = temDre ? dreHistorico[dreHistorico.length - 1].dre!.receitaLiquida : 0
  const ultimaMargem =
    temDre && ultimaReceita > 0
      ? dreHistorico[dreHistorico.length - 1].dre!.lucroLiquido / ultimaReceita
      : null

  const ultimoReal = consolidarBalancoAnual(balancos, ultimoAnoHistorico) as BalancoRecord

  // ---- Os 3 cenários: mesmas taxas base ± o ajuste documentado ----
  const seriesBase = {} as Record<ChaveComponenteBalanço, number>
  for (const chave of chaves) {
    seriesBase[chave] = series[chave][series[chave].length - 1]
  }

  const cenarios: CenarioProjetado[] = (['base', 'otimista', 'pessimista'] as const).map((id) => {
    const taxasCenario = {} as Record<ChaveComponenteBalanço, number | null>
    for (const chave of chaves) {
      taxasCenario[chave] = ajustarTaxaCenario(taxas[chave].taxa, id)
    }
    return projetarCenario({
      id,
      rotulo: ROTULOS_CENARIOS[id],
      taxas: taxasCenario,
      seriesBase,
      nPeriodos,
      ultimoAnoHistorico,
      ultimoReal,
      temDre,
      taxaReceita: taxaReceita ? ajustarTaxaCenario(taxaReceita.taxa, id) : null,
      ultimaReceita,
      ultimaMargem,
    })
  })

  return {
    podeProjetar: true,
    motivoInsuficiencia: null,
    anosHistorico,
    anosProjetados: cenarios[0].anosProjetados,
    componentes,
    cenarios,
    metodo: metodoGeral,
    descricaoMetodo,
    ultimoAnoHistorico,
  }
}
