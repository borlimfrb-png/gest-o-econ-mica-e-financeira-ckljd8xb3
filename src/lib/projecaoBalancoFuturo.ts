import type { BalancoRecord, DreRecord, IndicadoresCalculados } from '@/types/finance'
import {
  consolidarBalancoAnual,
  consolidarDreAnual,
  calcularBalanco,
  calcularDre,
  calcularIndicadores,
} from './financeCalculations'

/**
 * Projeção de Balanço Futuro — motor plurianual (exercícios futuros).
 *
 * Princípios de honestidade de dados:
 * - A projeção parte EXCLUSIVAMENTE do histórico real de balanços/DRE
 *   cadastrados da empresa ativa (consolidação anual já usada na tela).
 * - Mínimo de 2 exercícios históricos com balanço com dados (soma
 *   patrimonial > 0). Com menos que isso, NÃO há projeção: a tela exibe
 *   aviso claro e nenhum número inventado. Nunca zero como projeção.
 * - Método: tendência média de crescimento — CAGR quando todos os saldos da
 *   linha são positivos; média aritmética das variações anuais quando há
 *   saldos zerados ou com sinal invertido. O método usado é exibido na tela.
 * - Patrimônio Líquido projeta a tendência da própria linha; o lucro líquido
 *   projetado (margem líquida histórica × receita projetada) é apresentado
 *   na tabela de indicadores (ROE/ROA/Margem).
 * - As contas de detalhe do balanço projetado são rateadas proporcionalmente
 *   ao último balanço real (preserva caixa/estoques/realizável), de modo que
 *   os 9 indicadores sejam recalculados pela MESMA função da tela
 *   (calcularIndicadores) — um único motor, sem fórmulas duplicadas.
 * - A projeção é calculada em memória na tela; nunca é persistida.
 */

export const MINIMO_ANOS_HISTORICO = 2
export const MAXIMO_PERIODOS_PROJECAO = 3

/** Componentes do balanço projetados pela seção. */
export type ChaveComponenteBalanço =
  | 'ativo_circulante'
  | 'ativo_nao_circulante'
  | 'passivo_circulante'
  | 'passivo_nao_circulante'
  | 'patrimonio_liquido'

export type MetodoTaxa = 'cagr' | 'media_simples' | 'manteve_ultimo'

export interface ComponenteProjetado {
  chave: ChaveComponenteBalanço
  rotulo: string
  /** taxa média de crescimento ao ano em % (positiva = crescimento) */
  taxaMediaAno: number | null
  /** método de taxa aplicado a esta linha */
  metodo: MetodoTaxa
  /** valores absolutos por período projetado (índice 0 = primeiro ano futuro) */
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

export interface ProjecaoBalancoFuturoResultado {
  /** false quando há menos de 2 anos de histórico com dados — sem projeção */
  podeProjetar: boolean
  /** motivo legível quando podeProjetar = false */
  motivoInsuficiencia: string | null
  anosHistorico: AnoHistorico[]
  anosProjetados: AnoProjetado[]
  componentes: ComponenteProjetado[]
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
    `calculada sobre ${anosHistorico.length} exercícios reais de balanço (${anosHistorico[0].ano}–${ultimoAnoHistorico}).`

  // ---- Componentes projetadas pela taxa histórica da própria linha ----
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

  // ---- Projeção período a período (indicadores pela função da tela) ----
  const anosProjetados: AnoProjetado[] = []
  for (let i = 1; i <= nPeriodos; i++) {
    const ano = ultimoAnoHistorico + i
    const comps = {} as Record<ChaveComponenteBalanço, number>
    for (const c of componentes) comps[c.chave] = c.valores[i - 1]

    let receitaProj = 0
    let lucroProj = 0
    if (temDre) {
      const anterior = i === 1 ? ultimaReceita : anosProjetados[i - 2].dre.receitaLiquida
      receitaProj = aplicarTaxa(anterior, taxaReceita ? taxaReceita.taxa : null, 1)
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

  return {
    podeProjetar: true,
    motivoInsuficiencia: null,
    anosHistorico,
    anosProjetados,
    componentes,
    metodo: metodoGeral,
    descricaoMetodo,
    ultimoAnoHistorico,
  }
}
