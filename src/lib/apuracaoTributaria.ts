/**
 * Motor de apuração do menu Fiscal (Reforma Tributária do Consumo).
 *
 * Referências legais e números usados aqui:
 * - LC 214/2025, art. 344: IBS de 0,05% estadual + 0,05% municipal em 2027 e 2028
 * - LC 214/2025, art. 347: CBS de 2027 = alíquota de referência − 0,1 p.p.
 * - Resolução do Senado Federal 61/2026: referência da CBS de 2027 em 10,5%
 *   → CBS 10,4% em 2027. Para 2028 em diante a alíquota é fixada a cada ano
 *   (por isso o campo é editável em tela e o valor padrão é uma estimativa).
 * - ADCT arts. 126 a 130: ICMS/ISS caem 1/10 por ano de 2029 a 2032
 *   (9/10 em 2029 … 6/10 em 2032, extintos em 2033)
 *
 * A apuração é NÃO-CUMULATIVA: débito sobre as saídas (receita do período),
 * crédito sobre as entradas (notas de entrada importadas) + ajustes manuais.
 */

export interface AliquotaAno {
  ano: number
  cbs: number
  ibsEstadual: number
  ibsMunicipal: number
  /** Fração da alíquota de ICMS/ISS ainda vigente no ano (1 = integral). */
  fatorIcmsIss: number
  pisCofinsVigentes: boolean
  observacao: string
}

/**
 * Tabela de transição usada como valor padrão em tela.
 * `editavel`: o usuário pode trocar as alíquotas do período na apuração.
 */
export const ALIQUOTAS_TRANSICAO: AliquotaAno[] = [
  {
    ano: 2026,
    cbs: 0.009,
    ibsEstadual: 0.001,
    ibsMunicipal: 0,
    fatorIcmsIss: 1,
    pisCofinsVigentes: true,
    observacao: 'Fase de teste: CBS 0,9% e IBS 0,1% destacados, sem cobrança efetiva.',
  },
  {
    ano: 2027,
    cbs: 0.104,
    ibsEstadual: 0.0005,
    ibsMunicipal: 0.0005,
    fatorIcmsIss: 1,
    pisCofinsVigentes: false,
    observacao:
      'CBS em vigor a 10,4% (referência de 10,5% da RSF 61/2026 menos 0,1 p.p.); IBS a 0,1%. PIS/Cofins e IPI extintos.',
  },
  {
    ano: 2028,
    cbs: 0.104,
    ibsEstadual: 0.0005,
    ibsMunicipal: 0.0005,
    fatorIcmsIss: 1,
    pisCofinsVigentes: false,
    observacao:
      'IBS mantido em 0,1% pela LC 214/2025. A CBS de 2028 será fixada pelo Senado em 2027 — ajuste a alíquota se necessário.',
  },
  {
    ano: 2029,
    cbs: 0.088,
    ibsEstadual: 0.00885,
    ibsMunicipal: 0.00885,
    fatorIcmsIss: 0.9,
    pisCofinsVigentes: false,
    observacao:
      'Início da transição: ICMS/ISS a 9/10 e IBS em 1/10 da alíquota de referência. CBS em estimativa (8,8%).',
  },
  {
    ano: 2030,
    cbs: 0.088,
    ibsEstadual: 0.0177,
    ibsMunicipal: 0.0177,
    fatorIcmsIss: 0.8,
    pisCofinsVigentes: false,
    observacao: 'ICMS/ISS a 8/10 e IBS em 2/10. CBS em estimativa.',
  },
  {
    ano: 2031,
    cbs: 0.088,
    ibsEstadual: 0.02655,
    ibsMunicipal: 0.02655,
    fatorIcmsIss: 0.7,
    pisCofinsVigentes: false,
    observacao: 'ICMS/ISS a 7/10 e IBS em 3/10. CBS em estimativa.',
  },
  {
    ano: 2032,
    cbs: 0.088,
    ibsEstadual: 0.0354,
    ibsMunicipal: 0.0354,
    fatorIcmsIss: 0.6,
    pisCofinsVigentes: false,
    observacao: 'ICMS/ISS a 6/10 e IBS em 4/10. CBS em estimativa.',
  },
  {
    ano: 2033,
    cbs: 0.088,
    ibsEstadual: 0.0885,
    ibsMunicipal: 0.0885,
    fatorIcmsIss: 0,
    pisCofinsVigentes: false,
    observacao: 'Regime pleno: ICMS e ISS extintos; IBS na alíquota cheia (estimativa).',
  },
]

/** Alíquota padrão do ano, com fallback para o último ano da tabela. */
export function aliquotaDoAno(ano: number): AliquotaAno {
  const achado = ALIQUOTAS_TRANSICAO.find((a) => a.ano === ano)
  if (achado) return achado
  if (ano < 2026) return ALIQUOTAS_TRANSICAO[0]
  const ultimo = ALIQUOTAS_TRANSICAO[ALIQUOTAS_TRANSICAO.length - 1]
  return { ...ultimo, ano }
}

export interface EntradaApuracao {
  ano: number
  /** Base de débito: receita/ saídas tributadas do período. */
  baseSaidas: number
  /** Base de crédito: entradas de nota fiscal no período. */
  baseEntradas: number
  /** Ajustes manuais somados por tributo/tipo. */
  ajustesDebito?: { cbs?: number; ibs?: number; is?: number }
  ajustesCredito?: { cbs?: number; ibs?: number; is?: number }
  cbs?: number
  ibsEstadual?: number
  ibsMunicipal?: number
  impostoSeletivo?: number
  /** Alíquota de ICMS efetiva para estimar o que ainda é cobrado no ano. */
  icmsEfetivo?: number
  /** Alíquota de ISS efetiva. */
  issEfetivo?: number
  /** Alíquotas de PIS/Cofins (só valem enquanto pisCofinsVigentes). */
  pis?: number
  cofins?: number
}

export interface TributoApurado {
  tributo:
    | 'CBS'
    | 'IBS Estadual'
    | 'IBS Municipal'
    | 'Imposto Seletivo'
    | 'ICMS'
    | 'ISS'
    | 'PIS'
    | 'COFINS'
  aliquota: number
  debito: number
  credito: number
  ajusteDebito: number
  ajusteCredito: number
  saldo: number
  situacao: 'a_recolher' | 'a_compensar' | 'sem_movimento'
}

export interface ResultadoApuracao {
  ano: number
  baseSaidas: number
  baseEntradas: number
  tributos: TributoApurado[]
  totalDebitos: number
  totalCreditos: number
  saldoTotal: number
  cargaEfetivaPercent: number
  /** O que ainda é cobrado do regime antigo naquele ano. */
  cargaRegimeAntigo: number
  /** Estimativa da carga total (novo regime + resíduo do antigo). */
  cargaTotalEstimada: number
  alertas: string[]
}

function arred(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2))
}

function tributo(
  nome: TributoApurado['tributo'],
  aliquota: number,
  baseSaidas: number,
  baseEntradas: number,
  ajusteDebito: number,
  ajusteCredito: number,
): TributoApurado {
  const debito = arred(baseSaidas * aliquota)
  const credito = arred(baseEntradas * aliquota)
  const saldo = arred(debito - credito + ajusteDebito - ajusteCredito)
  const semMovimento = debito === 0 && credito === 0 && ajusteDebito === 0 && ajusteCredito === 0
  return {
    tributo: nome,
    aliquota,
    debito,
    credito,
    ajusteDebito: arred(ajusteDebito),
    ajusteCredito: arred(ajusteCredito),
    saldo,
    situacao: semMovimento ? 'sem_movimento' : saldo >= 0 ? 'a_recolher' : 'a_compensar',
  }
}

/**
 * Apura CBS/IBS e o resíduo do regime antigo para um período anual.
 * Valores de alíquota em fração (0,104 = 10,4%).
 */
export function apurarPeriodo(entrada: EntradaApuracao): ResultadoApuracao {
  const ano = entrada.ano
  const padrao = aliquotaDoAno(ano)

  const cbs = entrada.cbs ?? padrao.cbs
  const ibsEst = entrada.ibsEstadual ?? padrao.ibsEstadual
  const ibsMun = entrada.ibsMunicipal ?? padrao.ibsMunicipal
  const isAliq = entrada.impostoSeletivo ?? 0

  const baseSaidas = Math.max(0, entrada.baseSaidas || 0)
  const baseEntradas = Math.max(0, entrada.baseEntradas || 0)

  const ajD = entrada.ajustesDebito || {}
  const ajC = entrada.ajustesCredito || {}

  const tributos: TributoApurado[] = [
    tributo('CBS', cbs, baseSaidas, baseEntradas, ajD.cbs || 0, ajC.cbs || 0),
    tributo('IBS Estadual', ibsEst, baseSaidas, baseEntradas, ajD.ibs || 0, ajC.ibs || 0),
    tributo('IBS Municipal', ibsMun, baseSaidas, baseEntradas, ajD.ibs || 0, ajC.ibs || 0),
  ]

  if (isAliq > 0) {
    tributos.push(
      tributo('Imposto Seletivo', isAliq, baseSaidas, baseEntradas, ajD.is || 0, ajC.is || 0),
    )
  }

  // Resíduo do regime antigo (não entra no saldo da reforma, é informativo)
  const icms = arred(baseSaidas * (entrada.icmsEfetivo || 0) * padrao.fatorIcmsIss)
  const iss = arred(baseSaidas * (entrada.issEfetivo || 0) * padrao.fatorIcmsIss)
  const pis = padrao.pisCofinsVigentes ? arred(baseSaidas * (entrada.pis || 0)) : 0
  const cofins = padrao.pisCofinsVigentes ? arred(baseSaidas * (entrada.cofins || 0)) : 0

  if (icms > 0) {
    tributos.push({
      tributo: 'ICMS',
      aliquota: (entrada.icmsEfetivo || 0) * padrao.fatorIcmsIss,
      debito: icms,
      credito: 0,
      ajusteDebito: 0,
      ajusteCredito: 0,
      saldo: icms,
      situacao: 'a_recolher',
    })
  }
  if (iss > 0) {
    tributos.push({
      tributo: 'ISS',
      aliquota: (entrada.issEfetivo || 0) * padrao.fatorIcmsIss,
      debito: iss,
      credito: 0,
      ajusteDebito: 0,
      ajusteCredito: 0,
      saldo: iss,
      situacao: 'a_recolher',
    })
  }
  if (pis > 0) {
    tributos.push({
      tributo: 'PIS',
      aliquota: entrada.pis || 0,
      debito: pis,
      credito: 0,
      ajusteDebito: 0,
      ajusteCredito: 0,
      saldo: pis,
      situacao: 'a_recolher',
    })
  }
  if (cofins > 0) {
    tributos.push({
      tributo: 'COFINS',
      aliquota: entrada.cofins || 0,
      debito: cofins,
      credito: 0,
      ajusteDebito: 0,
      ajusteCredito: 0,
      saldo: cofins,
      situacao: 'a_recolher',
    })
  }

  const reforma = tributos.filter((t) => !['ICMS', 'ISS', 'PIS', 'COFINS'].includes(t.tributo))

  const totalDebitos = arred(reforma.reduce((s, t) => s + t.debito + t.ajusteDebito, 0))
  const totalCreditos = arred(reforma.reduce((s, t) => s + t.credito + t.ajusteCredito, 0))
  const saldoTotal = arred(totalDebitos - totalCreditos)
  const cargaEfetivaPercent = baseSaidas > 0 ? arred((saldoTotal / baseSaidas) * 100) : 0
  const cargaRegimeAntigo = arred(icms + iss + pis + cofins)

  const alertas: string[] = []
  if (baseSaidas === 0) {
    alertas.push('Sem base de saídas no período: informe a receita ou importe as notas de saída.')
  }
  if (baseEntradas === 0) {
    alertas.push('Sem notas de entrada no período: não há crédito de CBS/IBS a apropriar.')
  }
  if (ano >= 2029 && entrada.icmsEfetivo === undefined && entrada.issEfetivo === undefined) {
    alertas.push(
      'A partir de 2029 o ICMS/ISS caem 1/10 por ano. Informe as alíquotas efetivas para estimar o resíduo do regime antigo.',
    )
  }
  alertas.push(padrao.observacao)

  return {
    ano,
    baseSaidas,
    baseEntradas,
    tributos,
    totalDebitos,
    totalCreditos,
    saldoTotal,
    cargaEfetivaPercent,
    cargaRegimeAntigo,
    cargaTotalEstimada: arred(saldoTotal + cargaRegimeAntigo),
    alertas,
  }
}

/**
 * Tributos do novo regime que geram título no Contas a Pagar.
 * ICMS/ISS/PIS/Cofins aparecem na apuração apenas como resíduo informativo do
 * regime antigo: não viram título aqui (seguem nos módulos próprios).
 */
export function tributosParaRecolhimento(r: ResultadoApuracao): TributoApurado[] {
  const doNovoRegime: TributoApurado['tributo'][] = [
    'CBS',
    'IBS Estadual',
    'IBS Municipal',
    'Imposto Seletivo',
  ]
  return r.tributos.filter((t) => doNovoRegime.includes(t.tributo) && t.saldo > 0.004)
}
