/**
 * Cálculos de Formação de Preço - Transportes (preço do quilômetro por veículo).
 * Funções puras — sem dependência de PocketBase — usadas pela tela
 * /formacao-preco/transportes e pelos testes unitários.
 *
 * Modelagem:
 *   Custo base/km = (custos fixos mensais ÷ km mensal) + custos variáveis/km
 *   Preço do km   = (Custo base/km + Custo financeiro do prazo) ÷ (1 − margem − impostos líquidos)
 * com o custo financeiro do prazo embutido por desconto a valor presente
 * (taxa de juros mensal × prazo de recebimento em dias).
 */

export type RegimeApuracao = 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'mei'

export interface VeiculoTransporte {
  id?: string
  empresa?: string
  placa: string
  tipo?: string
  descricao?: string
  // Custos fixos mensais (R$)
  custo_depreciacao: number
  custo_seguro: number
  custo_licenciamento_ipva: number
  custo_salario_motorista: number
  custo_manutencao_fixa: number
  custo_rastreamento: number
  custo_outros_fixos: number
  // Custos variáveis
  consumo_km_l: number // km/L
  preco_combustivel: number // R$/L
  custo_pneus_km: number // R$/km
  custo_manutencao_km: number // R$/km
  // Operação
  km_mensal: number
  dias_operacionais: number
  observacoes?: string
  created?: string
  updated?: string
}

export interface ParametrosTributarios {
  /** Alíquota efetiva do Simples Nacional sobre a receita (%) */
  simples_aliquota_efetiva: number
  /** ICMS na venda (Lucro Presumido/Real) (%) */
  icms_debito: number
  /** Crédito de ICMS sobre combustível/manutenção (Lucro Presumido/Real) (%) */
  icms_credito: number
  /** PIS+COFINS no regime cumulativo (Lucro Presumido) (%) */
  pis_cofins_presumido: number
  /** PIS+COFINS no regime não-cumulativo (Lucro Real) (%) */
  pis_cofins_real: number
  /** IRPJ+CSLL (Lucro Presumido/Real) (%) */
  irpj_csll: number
  /** Taxa de juros mensal para o custo do prazo de recebimento (%) */
  taxa_juros_mensal: number
}

/**
 * Padrões do MEI: sem crédito de ICMS e sem PIS/COFINS/IRPJ/CSLL destacados
 * (valor fixo mensal do DAS não é proporcional ao km).
 */
const PARAMETROS_PADRAO_MEI: ParametrosTributarios = {
  simples_aliquota_efetiva: 0,
  icms_debito: 0,
  icms_credito: 0,
  pis_cofins_presumido: 0,
  pis_cofins_real: 0,
  irpj_csll: 0,
  taxa_juros_mensal: 2,
}

export const PARAMETROS_TRIBUTARIOS_PADRAO: Record<RegimeApuracao, ParametrosTributarios> = {
  mei: PARAMETROS_PADRAO_MEI,
  simples_nacional: {
    simples_aliquota_efetiva: 6,
    icms_debito: 0,
    icms_credito: 0,
    pis_cofins_presumido: 0,
    pis_cofins_real: 0,
    irpj_csll: 0,
    taxa_juros_mensal: 2,
  },
  lucro_presumido: {
    simples_aliquota_efetiva: 0,
    icms_debito: 18,
    icms_credito: 18,
    pis_cofins_presumido: 3.65,
    pis_cofins_real: 0,
    irpj_csll: 2.88,
    taxa_juros_mensal: 2,
  },
  lucro_real: {
    simples_aliquota_efetiva: 0,
    icms_debito: 18,
    icms_credito: 18,
    pis_cofins_presumido: 0,
    pis_cofins_real: 9.25,
    irpj_csll: 2.88,
    taxa_juros_mensal: 2,
  },
}

export const REGIMES_ROTULOS: Record<RegimeApuracao, string> = {
  mei: 'MEI (Microempreendedor Individual)',
  simples_nacional: 'Simples Nacional',
  lucro_presumido: 'Lucro Presumido',
  lucro_real: 'Lucro Real',
}

export const REGIMES_ORDEM: RegimeApuracao[] = [
  'mei',
  'simples_nacional',
  'lucro_presumido',
  'lucro_real',
]

/**
 * Mapeia a forma de tributação armazenada na empresa (campo `forma_tributacao`
 * da coleção `empresas`, valores literais "MEI (Microempreendedor Individual)",
 * "Simples Nacional", "Lucro Presumido", "Lucro Real") para o regime de
 * apuração usado no cálculo.
 */
export function mapearRegime(formaTributacao?: string | null): RegimeApuracao | null {
  const v = (formaTributacao || '').trim().toLowerCase()
  if (!v) return null
  if (v === 'mei' || v.startsWith('mei ') || v.includes('microempreendedor')) {
    return 'mei'
  }
  if (v === 'simples_nacional' || v === 'simples nacional' || v === 'simples') {
    return 'simples_nacional'
  }
  if (v === 'lucro_presumido' || v === 'lucro presumido' || v === 'presumido') {
    return 'lucro_presumido'
  }
  if (v === 'lucro_real' || v === 'lucro real' || v === 'real') {
    return 'lucro_real'
  }
  return null
}

export interface ParametrosTransporte {
  regime: RegimeApuracao | null
  parametros: ParametrosTributarios
  /** Percentual de margem de lucro alvo (%) */
  percentual_margem: number
  /** Prazo de recebimento do frete (dias) */
  prazo_recebimento_dias: number
}

export const PARAMETROS_PADRAO_TRANSPORTE: ParametrosTransporte = {
  regime: null,
  parametros: { ...PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido },
  percentual_margem: 15,
  prazo_recebimento_dias: 30,
}

export interface DecomposicaoPrecoKm {
  custoFixoKm: number
  custoVariavelKm: number
  custoBaseKm: number
  custoFinanceiroPrazoKm: number
  impostos: number
  margem: number
  precoKm: number
}

export interface TributosDetalhes {
  regime: RegimeApuracao | null
  debitos: number
  creditos: number
  liquido: number
  icmsDebito: number
  icmsCredito: number
  pisCofins: number
  irpjCsll: number
  simples: number
}

export interface ResultadoCalculoVeiculo {
  /** Veículo calculado */
  veiculo: VeiculoTransporte
  /** Custos fixos mensais somados (R$/mês) */
  custosFixosMensais: number
  /** Quilômetros operados no mês */
  kmMensal: number
  /** Dias operacionais no mês */
  diasOperacionais: number
  /** Km médio por dia operacional */
  kmPorDia: number
  /** R$/km de cada parcela de custo fixo */
  rateioFixos: {
    depreciacao: number
    seguro: number
    licenciamentoIpva: number
    salarioMotorista: number
    manutencaoFixa: number
    rastreamento: number
    outros: number
  }
  /** Consumo em km/L */
  consumoKmL: number
  /** Custo de combustível por km (R$/km) */
  custoCombustivelKm: number
  /** Custo de pneus + manutenção por km (R$/km) */
  custoPneusManutencaoKm: number
  /** Custo base do km antes de margem/impostos/prazo (R$/km) */
  custoBaseKm: number
  /** Fator de custo financeiro do prazo: taxa mensal × (prazo dias ÷ 30) */
  fatorPrazo: number
  /** Custo financeiro do prazo embutido no preço (R$/km) */
  custoFinanceiroPrazoKm: number
  /** Percentual de margem alvo (%) */
  margemPct: number
  /** Margem embutida no preço (R$/km) */
  margemValor: number
  /** Detalhamento dos tributos conforme o regime de apuração */
  tributos: TributosDetalhes
  /** Preço final do km (R$/km) */
  precoKm: number
  /** Preço do km sem o custo financeiro do prazo (R$/km) — p/ comparar */
  precoKmSemPrazo: number
  /** Preço do km sem impostos e sem prazo (R$/km) — p/ comparar */
  precoKmSemImpostos: number
  /** Decomposição para o gráfico de barras */
  decomposicao: DecomposicaoPrecoKm
}

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}
const pct = (v: unknown): number => num(v) / 100

/** Custo variável por km: combustível (preço ÷ consumo) + pneus + manutenção. */
export function calcularCustoVariavelKm(v: {
  consumo_km_l: number
  preco_combustivel: number
  custo_pneus_km: number
  custo_manutencao_km: number
}): { custoCombustivelKm: number; custoPneusManutencaoKm: number; custoVariavelKm: number } {
  const consumo = num(v.consumo_km_l)
  const combustivel = consumo > 0 ? num(v.preco_combustivel) / consumo : 0
  const pneusManutencao = num(v.custo_pneus_km) + num(v.custo_manutencao_km)
  return {
    custoCombustivelKm: combustivel,
    custoPneusManutencaoKm: pneusManutencao,
    custoVariavelKm: combustivel + pneusManutencao,
  }
}

/**
 * Decomposição dos impostos por regime de apuração sobre a base de receita (R$/km).
 * - Simples Nacional: alíquota efetiva única sobre a receita, SEM crédito de ICMS.
 * - Lucro Presumido/Real: ICMS debitado na venda com crédito sobre combustível e
 *   manutenção; PIS/COFINS (cumulativo 3,65% no Presumido, não-cumulativo 9,25% no
 *   Real) e IRPJ/CSLL. No Real o crédito de PIS/COFINS sobre insumos não é
 *   destacado separadamente — entra no líquido pela base reduzida.
 */
export function calcularTributosRegime(
  regime: RegimeApuracao | null,
  p: ParametrosTributarios,
  receitaBaseKm: number,
): TributosDetalhes {
  const base = Math.max(receitaBaseKm, 0)
  if (!regime) {
    return {
      regime: null,
      debitos: 0,
      creditos: 0,
      liquido: 0,
      icmsDebito: 0,
      icmsCredito: 0,
      pisCofins: 0,
      irpjCsll: 0,
      simples: 0,
    }
  }
  if (regime === 'simples_nacional') {
    const simples = base * pct(p.simples_aliquota_efetiva)
    return {
      regime,
      debitos: simples,
      creditos: 0,
      liquido: simples,
      icmsDebito: 0,
      icmsCredito: 0,
      pisCofins: 0,
      irpjCsll: 0,
      simples,
    }
  }
  const icmsDebito = base * pct(p.icms_debito)
  const icmsCredito = base * pct(p.icms_credito)
  const icmsLiquido = icmsDebito - icmsCredito
  const pisCofins = base * pct(regime === 'lucro_real' ? p.pis_cofins_real : p.pis_cofins_presumido)
  const irpjCsll = base * pct(p.irpj_csll)
  const debitos = icmsDebito + pisCofins + irpjCsll
  const creditos = icmsCredito
  return {
    regime,
    debitos,
    creditos,
    liquido: debitos - creditos,
    icmsDebito,
    icmsCredito,
    pisCofins,
    irpjCsll,
    simples: 0,
  }
}

/**
 * Calcula o preço do quilômetro de um veículo com a decomposição completa:
 * custo fixo/km + custo variável/km → custo base; custo financeiro do prazo
 * (desconto a valor presente pela taxa mensal × prazo/30); impostos por regime
 * de apuração (sobre a receita = preço do km); margem de lucro configurável.
 *
 * Preço = (Custo base + Custo financeiro do prazo) ÷ (1 − margem − impostos líq./100)
 */
export function calcularPrecoKm(
  veiculo: VeiculoTransporte,
  param: ParametrosTransporte,
): ResultadoCalculoVeiculo {
  const fixos = {
    depreciacao: num(veiculo.custo_depreciacao),
    seguro: num(veiculo.custo_seguro),
    licenciamentoIpva: num(veiculo.custo_licenciamento_ipva),
    salarioMotorista: num(veiculo.custo_salario_motorista),
    manutencaoFixa: num(veiculo.custo_manutencao_fixa),
    rastreamento: num(veiculo.custo_rastreamento),
    outros: num(veiculo.custo_outros_fixos),
  }
  const custosFixosMensais = Object.values(fixos).reduce((a, b) => a + b, 0)
  const kmMensal = num(veiculo.km_mensal)
  const diasOperacionais = num(veiculo.dias_operacionais)
  const kmPorDia = diasOperacionais > 0 ? kmMensal / diasOperacionais : 0

  const rateioFixos = {
    depreciacao: kmMensal > 0 ? fixos.depreciacao / kmMensal : 0,
    seguro: kmMensal > 0 ? fixos.seguro / kmMensal : 0,
    licenciamentoIpva: kmMensal > 0 ? fixos.licenciamentoIpva / kmMensal : 0,
    salarioMotorista: kmMensal > 0 ? fixos.salarioMotorista / kmMensal : 0,
    manutencaoFixa: kmMensal > 0 ? fixos.manutencaoFixa / kmMensal : 0,
    rastreamento: kmMensal > 0 ? fixos.rastreamento / kmMensal : 0,
    outros: kmMensal > 0 ? fixos.outros / kmMensal : 0,
  }
  const custoFixoKm = kmMensal > 0 ? custosFixosMensais / kmMensal : 0

  const { custoCombustivelKm, custoPneusManutencaoKm, custoVariavelKm } =
    calcularCustoVariavelKm(veiculo)

  const custoBaseKm = custoFixoKm + custoVariavelKm

  const margemPct = num(param.percentual_margem)
  const prazoDias = num(param.prazo_recebimento_dias)
  const taxaMensal = pct(param.parametros?.taxa_juros_mensal)
  const fatorPrazo = taxaMensal * (prazoDias / 30)
  // Custo financeiro do prazo: juros simples sobre o custo base pelo prazo médio
  const custoFinanceiroPrazoKm = custoBaseKm * fatorPrazo

  const baseComPrazo = custoBaseKm + custoFinanceiroPrazoKm

  // Impostos são calculados sobre a receita (preço do km). Como o próprio preço
  // depende dos impostos, resolve-se o mark-up divisor: preço = base ÷ (1 − m − t)
  // com t = impostos/preço do regime. Estimativa iterativa (converge rápido).
  const regime = param.regime
  const pTrib = param.parametros || PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido

  let precoKm = baseComPrazo
  let tributos = calcularTributosRegime(regime, pTrib, precoKm)
  for (let i = 0; i < 12; i++) {
    const aliquotaLiquida = precoKm > 0 ? tributos.liquido / precoKm : 0
    const divisor = 1 - pct(margemPct) - aliquotaLiquida
    if (divisor <= 0) break
    const novo = baseComPrazo / divisor
    if (Math.abs(novo - precoKm) < 0.000001) {
      precoKm = novo
      break
    }
    precoKm = novo
    tributos = calcularTributosRegime(regime, pTrib, precoKm)
  }
  tributos = calcularTributosRegime(regime, pTrib, precoKm)

  const aliquotaLiquidaFinal = precoKm > 0 ? tributos.liquido / precoKm : 0
  const margemValor = precoKm * pct(margemPct)
  const decomposicao: DecomposicaoPrecoKm = {
    custoFixoKm,
    custoVariavelKm,
    custoBaseKm,
    custoFinanceiroPrazoKm,
    impostos: tributos.liquido,
    margem: margemValor,
    precoKm,
  }

  const precoKmSemPrazo =
    regime !== null && aliquotaLiquidaFinal < 1 - pct(margemPct)
      ? custoBaseKm / (1 - pct(margemPct) - aliquotaLiquidaFinal)
      : 0
  const precoKmSemImpostos = baseComPrazo / (1 - pct(margemPct))

  return {
    veiculo,
    custosFixosMensais,
    kmMensal,
    diasOperacionais,
    kmPorDia,
    rateioFixos,
    consumoKmL: num(veiculo.consumo_km_l),
    custoCombustivelKm,
    custoPneusManutencaoKm,
    custoBaseKm,
    fatorPrazo,
    custoFinanceiroPrazoKm,
    margemPct,
    margemValor,
    tributos,
    precoKm,
    precoKmSemPrazo,
    precoKmSemImpostos,
    decomposicao,
  }
}

/** Calcula o resultado para uma lista de veículos (tabela comparativa). */
export function calcularPrecoKmLista(
  veiculos: VeiculoTransporte[],
  param: ParametrosTransporte,
): ResultadoCalculoVeiculo[] {
  return veiculos.map((v) => calcularPrecoKm(v, param))
}

/** Comparativo de sensibilidade: preço do km para diferentes prazos de recebimento. */
export function calcularSensibilidadePrazo(
  veiculo: VeiculoTransporte,
  param: ParametrosTransporte,
  prazos: number[] = [0, 15, 30, 45, 60],
): { prazoDias: number; precoKm: number }[] {
  return prazos.map((prazo) => ({
    prazoDias: prazo,
    precoKm: calcularPrecoKm(veiculo, { ...param, prazo_recebimento_dias: prazo }).precoKm,
  }))
}
