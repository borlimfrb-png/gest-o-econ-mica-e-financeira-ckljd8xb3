/**
 * Interpretador de boleto bancário brasileiro (padrão FEBRABAN / Cobrança).
 *
 * Aceita as duas formas que o usuário encontra no boleto impresso:
 * - LINHA DIGITÁVEL (47 dígitos): a numeração com pontos e espaços
 *   ("03399.12345 12345.123456 12345.678901 4 56780000123456")
 * - CÓDIGO DE BARRAS (44 dígitos): o ITF impresso no rodapé (lido pela câmera)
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

const BANCOS: Record<string, string> = {
  '001': 'Banco do Brasil',
  '004': 'Banco Nordeste',
  '021': 'Banco BANESTES',
  '033': 'Santander',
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
