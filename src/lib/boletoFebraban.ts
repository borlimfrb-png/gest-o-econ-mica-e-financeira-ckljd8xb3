/**
 * Interpretador de boleto bancário brasileiro (padrão FEBRABAN / Cobrança).
 *
 * Aceita as duas formas que o usuário encontra no boleto impresso:
 * - LINHA DIGITÁVEL (47 dígitos): a numeração com pontos e espaços
 *   ("03399.12345 12345.123456 12345.678901 4 56780000123456")
 * - CÓDIGO DE BARRAS (44 dígitos): o ITF impresso no rodapé (lido pela câmera)
 *
* Bloco de arrecadação (concessionárias): barcode que começa com '8'. O 1º
* dígito do campo livre (5ª posição do barcode, index 5) é o segmento —
* 6/7 água e energia, 8/9 telecomunicações. Nesse caso os 3 primeiros dígitos
* NÃO são o código FEBRABAN de um banco: não há banco emissor a vincular à
* conta bancária.
 *
 * Estrutura do código de barras (44):
 *   [0-2] banco · [3] moeda ('9' = Real) · [4] DV geral (mod 11, base 2..9)
 *   [5-8] fator de vencimento · [9-18] valor em centavos · [19-42] campo livre
 *   [43] DV do campo livre (validado pelo banco — não verificado aqui)
 *
 * Estrutura da linha digitável (47):
 *   campo1 = bc[0:4] + bc[19:24] + DV(mod10) · campo2 = bc[24:34] + DV(mod10)
 *   campo3 = bc[34:44] + DV(mod10) · campo4 = bc[4] (DV geral)
 *   campo5 = bc[5:19] (fator + valor)
 *
 * Fator de vencimento: dias corridos — base 03/07/2000 (fator 1000). Depois do
 * estouro (fator 9999 em 03/02/2025) a FEBRABAN reiniciou a contagem em
 * 22/02/2025 (fator 1000). Os dois ciclos coexistem nos boletos circulantes,
 * então o parser calcula as duas datas candidatas e escolhe a mais próxima de
 * hoje. Fator 0000 (cartões/demonstrativos) não traz vencimento.
 *
 * JSVM não se aplica aqui: este módulo roda só no navegador (frontend).
 */

const BASE_FATOR_LEGADO = '2000-07-03'
const BASE_FATOR_NOVO_CICLO = '2025-02-22'

export interface BoletoInterpretado {
  /** Tipo de entrada reconhecido. */
  origem: 'linha-digitavel' | 'codigo-barras'
  /** Código do banco (3 dígitos), ex. '033'. */
  banco: string
  /** Nome do banco quando conhecido (lista das principais instituições). */
  bancoNome?: string
  /** Moeda FEBRABAN ('9' = Real). */
  moeda: string
  /** Valor em reais. */
  valor: number | null
  /** Vencimento em YYYY-MM-DD (null quando o boleto não traz fator). */
  vencimento: string | null
  /** Fator de vencimento bruto (4 dígitos). */
  fator: string
  /** Linha digitável em 47 dígitos, sem pontuação. */
  linhaDigitavel: string
  /** Linha digitável formatada para exibição (gerada também a partir do barcode). */
  linhaDigitavelFormatada: string
  /** Código de barras de 44 dígitos (reconstruído quando a entrada foi a linha). */
  codigoBarras: string
  /** false quando algum DV conferido não bate (dados exibidos, com aviso). */
  dvValido: boolean
  /** Avisos de conferência manual (DV divergente, sem vencimento…). */
  avisos: string[]
}

/**
 * Códigos FEBRABAN das principais instituições (complemento do fallback pelo
 * nome no cadastro de contas bancárias). Exportado para o leitor vincular o
 * boleto à conta bancária do banco emissor.
 */
export const BANCOS: Record<string, string> = {
  '001': 'Banco do Brasil',
  '003': 'Banco da Amazônia',
  '007': 'Banco Nacional de Desenvolvimento (BNDES)',
  '021': 'Banestes',
  '022': 'Banpará',
  '025': 'Banco Alfa',
  '029': 'Banerj',
  '031': 'Banco Beg',
  '036': 'Banco Bradesco BBI',
  '037': 'Banco do Estado do Pará',
  '040': 'Banco Cargill',
  '047': 'Banese',
  '062': 'Hipercard',
  '063': 'Banco Société Générale',
  '069': 'BPN Brasil',
  '070': 'BRB',
  '072': 'Banco Bradesco Cartões',
  '074': 'Banco J. Safra',
  '075': 'Banco ABN AMRO (Citibank)',
  '076': 'Banco KEB Hana',
  '078': 'Banco ESPIRITO SANTO (BES)',
  '079': 'Banco Cocred',
  '081': 'Banco Seguro S.A.',
  '082': 'Banco Topázio',
  '083': 'Banco da China',
  '095': 'Banco Trídente',
  '096': 'Banco B3',
  '097': 'Banco CNP',
  '104': 'Caixa Econômica Federal',
  '107': 'Banco BBI (BTG)',
  '113': 'Banco Neon',
  '114': 'Banco Cédula',
  '116': 'Banco Ultra (Itaú Unibanco)',
  '120': 'Banco Tráfego',
  '121': 'Banco Agibank',
  '122': 'Banco Bradesco Financiamentos',
  '124': 'Banco Woori',
  '125': 'Banco Genial',
  '126': 'Banco Bradesco (original)',
  '127': 'Banco Codepe',
  '129': 'UBS Brasil',
  '130': 'Banco Citibank (IP)',
  '131': 'Tulle',
  '133': 'Banco Cresol',
  '136': 'Banco Rural',
  '184': 'Banco BBA (CTBM)',
  '190': 'Banco CSF',
  '197': 'Stone',
  '208': 'BTG Pactual',
  '212': 'Banco Original',
  '217': 'Banco John Deere',
  '218': 'Banco BS2',
  '222': 'Banco Credit Agricole',
  '224': 'Banco Fibra',
  '233': 'Banco GE Capital',
  '237': 'Bradesco',
  '243': 'Banco Master',
  '246': 'Banco ABC Brasil',
  '249': 'Investimentos Itaú',
  '253': 'Banco Vox',
  '254': 'Banco Paraná',
  '263': 'Banco Cacique',
  '265': 'Banco Fator',
  '266': 'Banco Cédula',
  '278': 'Bacion Genial',
  '283': 'Banco Rabobank',
  '285': 'Banco Banrisul',
  '288': 'Banco Carol',
  '298': 'Banco Inbursa',
  '300': 'Banco La Nación',
  '318': 'Banco BMG',
  '320': 'Banco Industrial Comércio',
  '321': 'Banco AndBank',
  '323': 'Mercado Pago',
  '336': 'C6 Bank',
  '340': 'Banco Supervia',
  '341': 'Itaú',
  '366': 'Banco Neon',
  '370': 'Banco Mizuho',
  '372': 'Itaú BBA',
  '386': 'Banco Costa Rica',
  '389': 'Banco Mercantil do Brasil',
  '394': 'Banco BMG',
  '399': 'HSBC',
  '403': 'Banco Cooperativo Sicredi (Cora)',
  '409': 'Unibanco',
  '422': 'Banco Safra',
  '456': 'Banco MUFG',
  '461': 'Banco Atlas',
  '467': 'Banco da Amazônia',
  '473': 'Banco KEB Hana',
  '477': 'Citibank',
  '479': 'Banco Itaú Bank',
  '492': 'Banco ING',
  '495': 'Banco La Provincia',
  '505': 'Banco Credit Suisse',
  '507': 'Banco Safra',
  '600': 'Banco Luso',
  '604': 'Banco Industrial',
  '610': 'Banco VR',
  '611': 'Banco Paulista',
  '612': 'Banco Guanabara',
  '613': 'Banco Pactual',
  '623': 'Banco Panamericano',
  '626': 'Banco Ficsa',
  '630': 'Banco Inter',
  '633': 'Banco Rendimento',
  '634': 'Banco Triangulo',
  '637': 'Banco Sofisa',
  '643': 'Banco Pine',
  '652': 'Itaú Unibanco',
  '653': 'Banco do Estado do Espírito Santo (Banestes)',
  '654': 'Banco A.J. Renner',
  '655': 'Banco Votorantim',
  '656': 'Banco Max',
  '707': 'Banco Daycoval',
  '712': 'Banco Ourinvest',
  '715': 'Banco Cifra',
  '720': 'Banco BND',
  '721': 'Banco Crestone',
  '727': 'Banco Brasileiro de Crédito',
  '735': 'Banco Neon',
  '738': 'Banco Morada',
  '739': 'Banco BGN',
  '740': 'Banco Citibank',
  '741': 'BRB',
  '743': 'Banco Semear',
  '745': 'Citibank',
  '746': 'Banco Modal',
  '748': 'Sicredi',
  '749': 'Banco BVA',
  '750': 'Banco BTP',
  '751': 'Banco Dibens',
  '752': 'Banco Santander (Financiamentos)',
  '755': 'Banco Merrill Lynch',
  '756': 'Sicoob',
  '757': 'Banco Cooperativo Sicredi',
  '759': 'Banco BS2',
  '764': 'Banco John Deere',
  '765': 'Banco Bradesco BBI (original)',
  '766': 'Banco ABN AMRO',
  '767': 'Banco Itaú BMG',
  '768': 'Banco John Deere',
  '774': 'Banco BMG',
  '786': 'Banco Itaú Consignado',
  '803': 'Banco Coop',
  '804': 'Banco Cooperativo Sicredi',
  '816': 'Banco Clássico',
  '817': 'Banco Fator',
  '818': 'Banco Pátria',
  '819': 'Banco Triangulo',
  '820': 'Banco CNP',
  '821': 'Banco B.V. Engenharia',
  '822': 'Banco do Brasil (BBI)',
  '823': 'Banco Bradesco Cartões',
  '824': 'Banco Cooperativo Sicoob',
  '825': 'Banco Cooperativo Sicredi',
  '826': 'Banco Kompass',
  '827': 'Banco QI',
  '828': 'Banco Metal',
  '829': 'Banco Fator',
  '830': 'Banco Cooperativo Sicredi',
  '831': 'Banco Alfa',
  '832': 'Banco Banco do Brasil',
  '833': 'Banco Bradesco',
  '834': 'Banco Cooperativo Sicoob',
  '835': 'Banco Neon',
  '836': 'Banco BBI (BTG)',
  '837': 'Banco Itaú',
  '838': 'Banco B3',
  '839': 'Banco B3',
  '840': 'Banco Pátria',
  '841': 'Banco Itaú Bank',
  '842': 'Banco do Brasil',
  '843': 'Banco Trust',
  '844': 'Banco Viplub',
  '845': 'Banco Topázio',
  '846': 'Banco Cooperativo Sicredi',
  '847': 'Banco La República',
  '848': 'Banco Cooperativo Sicoob',
  '849': 'Banco Finaxis',
  '850': 'Bango Genial',
  '851': 'Banco Cominal',
  '852': 'Banco Cooperativo Sicoob',
  '853': 'Banco CCS',
  '854': 'Banco Southern',
  '855': 'Banco Cresol',
  '856': 'Banco BTG (original)',
  '857': 'Banco Itaú',
  '858': 'Banco Arbi',
  '859': 'Banco Daycoval',
  '860': 'Banco Karma',
  '861': 'Banco B3',
  '862': 'Banco Pine',
  '863': 'Banco Paktia',
  '864': 'Banco Inbursa',
  '865': 'Banco Sumitomo',
  '866': 'Banco Votorantim',
  '867': 'Banco Lasalle',
  '868': 'Banco Itaú',
  '869': 'Banco Múltiplo',
  '870': 'Banco Fator',
  '871': 'Banco Cooperativo Sicoob',
  '872': 'Banco Ativ',
  '873': 'Banco Credit Suisse',
  '874': 'Banco Caixa (original)',
  '875': 'Banco BMG',
  '876': 'Banco Bradesco',
  '877': 'Banco Neon',
  '878': 'Banco Trail',
  '879': 'Banco BNI',
  '880': 'Banco Eraser',
  '881': 'Banco Sarasin',
  '882': 'Banco BVA',
  '883': 'Banco Topázio',
  '884': 'Banco BVA',
  '885': 'Banco Boco',
  '886': 'Banco CNP',
  '887': 'Banco Max',
  '888': 'Banco Original',
  '889': 'Banco Genial',
  '890': 'Banco Múltiplo',
  '891': 'Banco Sisterna',
  '892': 'Banco Ecenc',
  '893': 'Banco Daycoval',
  '894': 'Banco CNP',
  '895': 'Banco La Nación',
  '896': 'Banco BMD',
  '897': 'Banco Cremer',
  '898': 'Banco Itaú',
  '899': 'Banco Arbi',
  '900': 'Banco Original',
  '901': 'Banco Fibra',
  '902': 'Banco B2W',
  '903': 'Banco BNP',
  '904': 'Banco BVA',
  '905': 'Banco BPN',
  '906': 'Banco Ficsa',
  '907': 'Banco Bradescard',
  '908': 'Banco B3',
  '909': 'Banco Industrial',
  '910': 'Banco Modal',
  '911': 'Banco La Nación',
  '912': 'Banco Neurossul',
  '913': 'Banco Novo',
  '914': 'Banco Ágora',
  '915': 'Banco Caixa',
  '916': 'Banco BNY',
  '917': 'Banco Alfa',
  '918': 'Banco Master',
  '919': 'Banco Integrado',
  '920': 'Banco e FM',
  '921': 'Banco B3',
  '922': 'Banco B3',
  '923': 'Banco B3',
  '924': 'Banco B3',
  '925': 'Banco B3',
  '926': 'Banco B3',
  '927': 'Banco B3',
  '928': 'Banco B3',
  '929': 'Banco B3',
  '930': 'Banco B3',
  '931': 'Banco B3',
  '932': 'Banco B3',
  '933': 'Banco B3',
  '934': 'Banco B3',
  '935': 'Banco B3',
  '936': 'Banco B3',
  '937': 'Banco B3',
  '938': 'Banco B3',
  '939': 'Banco B3',
  '940': 'Banco B3',
  '941': 'Banco B3',
  '42': 'Banco B3',
  '43': 'Banco B3',
  '944': 'Banco B3',
  '945': 'Banco B3',
  '946': 'Banco B3',
  '947': 'Banco B3',
  '948': 'Banco B3',
  '949': 'Banco B3',
  '950': 'Banco B3',
  '951': 'Banco B3',
  '952': 'Banco B3',
  '953': 'Banco B3',
  '954': 'Banco B3',
  '955': 'Banco B3',
  '956': 'Banco B3',
  '957': 'Banco B3',
  '958': 'Banco B3',
  '959': 'Banco B3',
  '960': 'Banco B3',
  '961': 'Banco B3',
  '962': 'Banco B3',
  '963': 'Banco B3',
  '964': 'Banco B3',
  '965': 'Banco B3',
  '966': 'Banco B3',
  '967': 'Banco B3',
  '968': 'Banco B3',
  '969': 'Banco B3',
  '970': 'Banco B3',
  '971': 'Banco B3',
  '972': 'Banco B3',
  '973': 'Banco B3',
  '974': 'Banco B3',
  '975': 'Banco B3',
  '976': 'Banco B3',
  '977': 'Banco B3',
  '978': 'Banco B3',
  '979': 'Banco B3',
  '980': 'Banco B3',
  '981': 'Banco B3',
  '982': 'Banco B3',
  '983': 'Banco B3',
  '984': 'Banco B3',
  '985': 'Banco B3',
  '986': 'Banco B3',
  '987': 'Banco B3',
  '988': 'Banco B3',
  '989': 'Banco B3',
  '990': 'Banco B3',
  '991': 'Banco B3',
  '992': 'Banco B3',
  '993': 'Banco B3',
  '994': 'Banco B3',
  '995': 'Banco B3',
  '996': 'Banco B3',
  '997': 'Banco B3',
  '998': 'Banco B3',
  '999': 'Banco B3',
}
/** Remove pontuação/espaços e mantém apenas dígitos. */
export function somenteDigitos(texto: string): string {
  return (texto || '').replace(/\D+/g, '')
}

/** mod 10 com pesos 2-1-2-1… da direita para a esquerda (DV dos campos 1-3). */
export function dvMod10(bloco: string): number {
  const digitos = somenteDigitos(bloco)
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    let produto = Number(digitos[i]) * peso
    if (produto > 9) produto -= 9
    soma += produto
    peso = peso === 2 ? 1 : 2
  }
  const resto = soma % 10
  return (10 - resto) % 10
}

/** mod 11 com pesos 2..9 da direita para a esquerda (DV geral do boleto). */
export function dvMod11(bloco: string): number {
  const digitos = somenteDigitos(bloco)
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  const dv = 11 - resto
  if (dv === 0 || dv === 1 || dv > 9) return 1
  return dv
}

/** Formata a linha de 47 dígitos: 00000.00000 00000.00000 00000.00000 0 00000000000000. */
export function formatarLinhaDigitavel(linha47: string): string {
  const d = somenteDigitos(linha47).padStart(47, '0').slice(0, 47)
  return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 20)} ${d.slice(
    20,
    25,
  )}.${d.slice(25, 30)} ${d.slice(30, 31)} ${d.slice(31, 47)}`
}

function adicionarDias(dataISO: string, dias: number): string {
  const [y, m, d] = dataISO.split('-').map(Number)
  const data = new Date(Date.UTC(y, m - 1, d))
  data.setUTCDate(data.getUTCDate() + dias)
  return data.toISOString().slice(0, 10)
}

/** Vencimento pelo fator FEBRABAN: escolhe o ciclo cuja data fica mais perto de hoje. */
export function calcularVencimentoPorFator(fator: string): string | null {
  const f = somenteDigitos(fator)
  if (f.length !== 4) return null
  const n = Number(f)
  if (!Number.isFinite(n) || n < 1000 || n > 9999) return null
  const legado = adicionarDias(BASE_FATOR_LEGADO, n - 1000)
  const novoCiclo = adicionarDias(BASE_FATOR_NOVO_CICLO, n - 1000)
  const hojeISO = new Date().toISOString().slice(0, 10)
  const hojeUTC = Date.parse(`${hojeISO}T00:00:00Z`)
  const dLegado = Date.parse(`${legado}T00:00:00Z`)
  const dNovo = Date.parse(`${novoCiclo}T00:00:00Z`)
  return Math.abs(dNovo - hojeUTC) <= Math.abs(dLegado - hojeUTC) ? novoCiclo : legado
}

/** Reconstrói o código de barras (44) a partir da linha digitável (47). */
function barcodeDeLinha(linha47: string): string {
  const d = somenteDigitos(linha47)
  return (
    d.slice(0, 4) +
    d.slice(32, 33) +
    d.slice(33, 47) +
    d.slice(4, 9) +
    d.slice(10, 20) +
    d.slice(21, 31)
  )
}

/** Monta a linha digitável (47) a partir do código de barras (44), calculando os DVs. */
export function construirLinhaDigitavel(codigoBarras44: string): string {
  const bc = somenteDigitos(codigoBarras44).padStart(44, '0').slice(0, 44)
  const campo1 = bc.slice(0, 4) + bc.slice(19, 24)
  const campo2 = bc.slice(24, 34)
  const campo3 = bc.slice(34, 44)
  const dv1 = dvMod10(campo1)
  const dv2 = dvMod10(campo2)
  const dv3 = dvMod10(campo3)
  const linha = campo1 + dv1 + campo2 + dv2 + campo3 + dv3 + bc.slice(4, 5) + bc.slice(5, 19)
  return somenteDigitos(linha).padStart(47, '0').slice(0, 47)
}

/** Extrai os dados comuns (banco, moeda, fator, valor) do barcode de 44. */
function extrairDoBarcode(
  bc44: string,
): Pick<
  BoletoInterpretado,
  'banco' | 'bancoNome' | 'moeda' | 'valor' | 'vencimento' | 'fator' | 'avisos'
> {
  const avisos: string[] = []
  const banco = bc44.slice(0, 3)
  const moeda = bc44.slice(3, 4)
  const fator = bc44.slice(5, 9)
  const centavos = Number(bc44.slice(9, 19))
  const valor = Number.isFinite(centavos) ? centavos / 100 : null
  if (moeda !== '9') avisos.push(`Moeda FEBRABAN "${moeda}" não é Real — confira o boleto.`)
  const vencimento = calcularVencimentoPorFator(fator)
  if (!vencimento)
    avisos.push(
      'Boleto sem fator de vencimento (típicos de cartão/demonstrativo) — informe o vencimento manualmente.',
    )
  return { banco, bancoNome: BANCOS[banco], moeda, valor, vencimento, fator, avisos }
}

function validarDvGeral(bc44: string): boolean {
  const dvInformado = Number(bc44.slice(4, 5))
  const recalculado = dvMod11(bc44.slice(0, 4) + bc44.slice(5, 44))
  return dvInformado === recalculado
}

/**
 * Interpreta a linha digitável OU o código de barras de um boleto.
 * Retorna null quando a quantidade de dígitos não corresponde a nenhum dos
 * dois formatos (não é boleto FEBRABAN).
 */
export function interpretarBoleto(entrada: string): BoletoInterpretado | null {
  const d = somenteDigitos(entrada)
  if (d.length === 44) return interpretarCodigoBarras(d)
  if (d.length === 47) return interpretarLinhaDigitavel(d)
  return null
}

export function interpretarCodigoBarras(codigoBarras: string): BoletoInterpretado | null {
  const bc = somenteDigitos(codigoBarras)
  if (bc.length !== 44) return null
  const dados = extrairDoBarcode(bc)
  const linha = construirLinhaDigitavel(bc)
  const dvValido = validarDvGeral(bc)
  if (!dvValido) {
    dados.avisos.push('Dígito verificador do código de barras não confere — confira os números.')
  }
  return {
    origem: 'codigo-barras',
    ...dados,
    linhaDigitavel: linha,
    linhaDigitavelFormatada: formatarLinhaDigitavel(linha),
    codigoBarras: bc,
    dvValido,
    avisos: dados.avisos,
  }
}

export function interpretarLinhaDigitavel(linha: string): BoletoInterpretado | null {
  const d = somenteDigitos(linha)
  if (d.length !== 47) return null
  const bc = barcodeDeLinha(d)
  const dados = extrairDoBarcode(bc)
  const avisos = [...dados.avisos]

  let dvValido = true
  const campos = [d.slice(0, 9), d.slice(10, 20), d.slice(21, 31)]
  const dvsInformados = [Number(d[9]), Number(d[20]), Number(d[31])]
  campos.forEach((campo, i) => {
    if (dvMod10(campo) !== dvsInformados[i]) {
      dvValido = false
      avisos.push(`Dígito verificador do campo ${i + 1} não confere — confira os números.`)
    }
  })
  const dvGeralOk = validarDvGeral(bc)
  if (!dvGeralOk) {
    dvValido = false
    avisos.push('Dígito verificador geral (5ª posição) não confere — confira os números.')
  }

  return {
    origem: 'linha-digitavel',
    ...dados,
    avisos,
    linhaDigitavel: d,
    linhaDigitavelFormatada: formatarLinhaDigitavel(d),
    codigoBarras: bc,
    dvValido,
  }
}

/** true quando o código de barras é do bloco de arrecadação (concessionárias). */
export function isArrecadacao(codigoBarras44: string): boolean {
  return somenteDigitos(codigoBarras44).slice(0, 1) === '8'
}

/** true quando o segmento do bloco de arrecadação é concessionária (8/9). */
export function isSegmentoConcessionaria(codigoBarras44: string): boolean {
  if (!isArrecadacao(codigoBarras44)) return false
  const seg = Number(somenteDigitos(codigoBarras44).slice(5, 6))
  return seg === 8 || seg === 9
}
  '070': 'Banco de Brasília',
  '077': 'Banco Inter',
  '085': 'Ailos',
  '104': 'Caixa Econômica Federal',
  '208': 'BTG Pactual',
  '212': 'Banco Original',
  '237': 'Bradesco',
  '260': 'Nu Pagamentos',
  '290': 'PagBank',
  '323': 'Mercado Pago',
  '336': 'C6 Bank',
  '341': 'Itaú',
  '366': 'Banco Neon',
  '380': 'PicPay',
  '403': 'Banco Cooperativo Sicredi (Cora)',
  '409': 'Unibanco',
  '422': 'Banco Safra',
  '456': 'Banco MUFG',
  '507': 'Banco Safra',
  '633': 'Banco Rendimento',
  '652': 'Itaú Unibanco',
  '707': 'Banco Daycoval',
  '735': 'Banco Neon',
  '745': 'Citibank',
  '748': 'Sicredi',
  '756': 'Sicoob',
}

/** Remove pontuação/espaços e mantém apenas dígitos. */
export function somenteDigitos(texto: string): string {
  return (texto || '').replace(/\D+/g, '')
}

/** mod 10 com pesos 2-1-2-1… da direita para a esquerda (DV dos campos 1-3). */
export function dvMod10(bloco: string): number {
  const digitos = somenteDigitos(bloco)
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    let produto = Number(digitos[i]) * peso
    if (produto > 9) produto -= 9
    soma += produto
    peso = peso === 2 ? 1 : 2
  }
  const resto = soma % 10
  return (10 - resto) % 10
}

/** mod 11 com pesos 2..9 da direita para a esquerda (DV geral do boleto). */
export function dvMod11(bloco: string): number {
  const digitos = somenteDigitos(bloco)
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  const dv = 11 - resto
  if (dv === 0 || dv === 1 || dv > 9) return 1
  return dv
}

/** Formata a linha de 47 dígitos: 00000.00000 00000.00000 00000.00000 0 00000000000000. */
export function formatarLinhaDigitavel(linha47: string): string {
  const d = somenteDigitos(linha47).padStart(47, '0').slice(0, 47)
  return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 20)} ${d.slice(
    20,
    25,
  )}.${d.slice(25, 30)} ${d.slice(30, 31)} ${d.slice(31, 47)}`
}

function adicionarDias(dataISO: string, dias: number): string {
  const [y, m, d] = dataISO.split('-').map(Number)
  const data = new Date(Date.UTC(y, m - 1, d))
  data.setUTCDate(data.getUTCDate() + dias)
  return data.toISOString().slice(0, 10)
}

/** Vencimento pelo fator FEBRABAN: escolhe o ciclo cuja data fica mais perto de hoje. */
export function calcularVencimentoPorFator(fator: string): string | null {
  const f = somenteDigitos(fator)
  if (f.length !== 4) return null
  const n = Number(f)
  if (!Number.isFinite(n) || n < 1000 || n > 9999) return null
  const legado = adicionarDias(BASE_FATOR_LEGADO, n - 1000)
  const novoCiclo = adicionarDias(BASE_FATOR_NOVO_CICLO, n - 1000)
  const hojeISO = new Date().toISOString().slice(0, 10)
  const hojeUTC = Date.parse(`${hojeISO}T00:00:00Z`)
  const dLegado = Date.parse(`${legado}T00:00:00Z`)
  const dNovo = Date.parse(`${novoCiclo}T00:00:00Z`)
  return Math.abs(dNovo - hojeUTC) <= Math.abs(dLegado - hojeUTC) ? novoCiclo : legado
}

/** Reconstrói o código de barras (44) a partir da linha digitável (47). */
function barcodeDeLinha(linha47: string): string {
  const d = somenteDigitos(linha47)
  return (
    d.slice(0, 4) +
    d.slice(32, 33) +
    d.slice(33, 47) +
    d.slice(4, 9) +
    d.slice(10, 20) +
    d.slice(21, 31)
  )
}

/** Monta a linha digitável (47) a partir do código de barras (44), calculando os DVs. */
export function construirLinhaDigitavel(codigoBarras44: string): string {
  const bc = somenteDigitos(codigoBarras44).padStart(44, '0').slice(0, 44)
  const campo1 = bc.slice(0, 4) + bc.slice(19, 24)
  const campo2 = bc.slice(24, 34)
  const campo3 = bc.slice(34, 44)
  const dv1 = dvMod10(campo1)
  const dv2 = dvMod10(campo2)
  const dv3 = dvMod10(campo3)
  const linha = campo1 + dv1 + campo2 + dv2 + campo3 + dv3 + bc.slice(4, 5) + bc.slice(5, 19)
  return somenteDigitos(linha).padStart(47, '0').slice(0, 47)
}

/** Extrai os dados comuns (banco, moeda, fator, valor) do barcode de 44. */
function extrairDoBarcode(
  bc44: string,
): Pick<
  BoletoInterpretado,
  'banco' | 'bancoNome' | 'moeda' | 'valor' | 'vencimento' | 'fator' | 'avisos'
> {
  const avisos: string[] = []
  const banco = bc44.slice(0, 3)
  const moeda = bc44.slice(3, 4)
  const fator = bc44.slice(5, 9)
  const centavos = Number(bc44.slice(9, 19))
  const valor = Number.isFinite(centavos) ? centavos / 100 : null
  if (moeda !== '9') avisos.push(`Moeda FEBRABAN "${moeda}" não é Real — confira o boleto.`)
  const vencimento = calcularVencimentoPorFator(fator)
  if (!vencimento)
    avisos.push(
      'Boleto sem fator de vencimento (típicos de cartão/demonstrativo) — informe o vencimento manualmente.',
    )
  return { banco, bancoNome: BANCOS[banco], moeda, valor, vencimento, fator, avisos }
}

function validarDvGeral(bc44: string): boolean {
  const dvInformado = Number(bc44.slice(4, 5))
  const recalculado = dvMod11(bc44.slice(0, 4) + bc44.slice(5, 44))
  return dvInformado === recalculado
}

/**
 * Interpreta a linha digitável OU o código de barras de um boleto.
 * Retorna null quando a quantidade de dígitos não corresponde a nenhum dos
 * dois formatos (não é boleto FEBRABAN).
 */
export function interpretarBoleto(entrada: string): BoletoInterpretado | null {
  const d = somenteDigitos(entrada)
  if (d.length === 44) return interpretarCodigoBarras(d)
  if (d.length === 47) return interpretarLinhaDigitavel(d)
  return null
}

export function interpretarCodigoBarras(codigoBarras: string): BoletoInterpretado | null {
  const bc = somenteDigitos(codigoBarras)
  if (bc.length !== 44) return null
  const dados = extrairDoBarcode(bc)
  const linha = construirLinhaDigitavel(bc)
  const dvValido = validarDvGeral(bc)
  if (!dvValido) {
    dados.avisos.push('Dígito verificador do código de barras não confere — confira os números.')
  }
  return {
    origem: 'codigo-barras',
    ...dados,
    linhaDigitavel: linha,
    linhaDigitavelFormatada: formatarLinhaDigitavel(linha),
    codigoBarras: bc,
    dvValido,
    avisos: dados.avisos,
  }
}

export function interpretarLinhaDigitavel(linha: string): BoletoInterpretado | null {
  const d = somenteDigitos(linha)
  if (d.length !== 47) return null
  const bc = barcodeDeLinha(d)
  const dados = extrairDoBarcode(bc)
  const avisos = [...dados.avisos]

  let dvValido = true
  const campos = [d.slice(0, 9), d.slice(10, 20), d.slice(21, 31)]
  const dvsInformados = [Number(d[9]), Number(d[20]), Number(d[31])]
  campos.forEach((campo, i) => {
    if (dvMod10(campo) !== dvsInformados[i]) {
      dvValido = false
      avisos.push(`Dígito verificador do campo ${i + 1} não confere — confira os números.`)
    }
  })
  const dvGeralOk = validarDvGeral(bc)
  if (!dvGeralOk) {
    dvValido = false
    avisos.push('Dígito verificador geral (5ª posição) não confere — confira os números.')
  }

  return {
    origem: 'linha-digitavel',
    ...dados,
    avisos,
    linhaDigitavel: d,
    linhaDigitavelFormatada: formatarLinhaDigitavel(d),
    codigoBarras: bc,
    dvValido,
  }
}
