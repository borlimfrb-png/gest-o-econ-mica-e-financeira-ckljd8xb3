/**
 * Chave de acesso nacional da NFS-e — LEIAUTE 1.02 (NT SE/CGNFS-e 009 v1.02).
 *
 * ATUALIZADO EM 31/12/2026. O leiaute anterior (1.01) usava 9 posições
 * numéricas aleatórias nas posições 41–49. O release 3 da NT 009, em produção
 * desde 08/12/2026, trocou o conteúdo dessas posições:
 *
 *   [01..07] cMun      (7)  código IBGE do município emissor
 *   [08..08] tpAmb     (1)  1 = sistema próprio do município, 2 = Sefin Nacional
 *   [09..09] tpInsc    (1)  1 = CPF, 2 = CNPJ
 *   [10..23] inscrição (14) CNPJ, ou CPF com zeros à esquerda
 *   [24..36] nNFSe     (13) número da NFS-e (gerado pelo Sefin)
 *   [37..40] AAMM      (4)  ano e mês de emissão
 *   [41..45] série DPS (5)  série da DPS que originou a nota   ← NOVO
 *   [46..49] cNFSe     (4)  código aleatório ALFANUMÉRICO      ← NOVO
 *   [50..50] cDV       (1)  dígito verificador (módulo 11)
 *
 * Fonte: NT 009 v1.02, item 2.17; FAQ NFS-e item 18.4; Anexo I do leiaute.
 *
 * ATENÇÃO — o código anterior fazia `replace(/\D/g, '')` em vários pontos.
 * Isso está ERRADO a partir do leiaute 1.02: o código de 4 posições pode ter
 * letras (por isso o DV oficial soma `charCode - 48`, que cobre A–Z). Limpar a
 * chave "para só dígitos" transformaria uma chave legítima em inválida —
 * inclusive na tela de Validação, que contava caracteres.
 */

/** Alfabeto do código aleatório: dígitos e letras maiúsculas (A–Z). */
const ALFABETO_CODIGO = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * Remove apenas separadores de formatação, PRESERVANDO letras.
 * Nunca use só `\D` aqui: o leiaute 1.02 admite letras nas posições 46–49.
 */
export function normalizarChaveNfse(chave: string): string {
  return (chave || '')
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
}

/**
 * Calcula o Dígito Verificador (cDV) Módulo 11 das 49 primeiras posições.
 *
 * Regra oficial: percorre da direita para a esquerda com pesos cíclicos 2..9;
 * cada caractere vale `charCode - 48` (dígitos 0–9 e letras A–Z); resto 0 ou 1
 * resulta em DV 0, senão DV = 11 − resto.
 */
export function calcularDvChaveNfseNacional(chave49: string): string {
  if (!chave49 || chave49.length < 49) {
    throw new Error(
      `A chave base deve ter 49 caracteres para cálculo do DV (recebido: ${chave49?.length || 0}).`,
    )
  }

  const base49 = chave49.slice(0, 49)
  let soma = 0
  let peso = 2

  for (let i = 48; i >= 0; i--) {
    const valor = base49.charCodeAt(i) - 48
    soma += valor * peso
    peso = peso === 9 ? 2 : peso + 1
  }

  const resto = soma % 11
  return String(resto === 0 || resto === 1 ? 0 : 11 - resto)
}

export interface GerarChaveNfseNacionalParams {
  /** Código IBGE do município emissor, 7 dígitos. */
  codigoMunicipio?: string
  /** 1 = sistema próprio do município, 2 = Sefin Nacional (padrão). */
  tipoAmbiente?: string | number
  /** 1 = CPF, 2 = CNPJ. Calculado pelo tamanho quando omitido. */
  tipoInscricao?: '1' | '2'
  cpfCnpjPrestador: string
  /** Número da NFS-e (não da DPS) — 13 posições. */
  numeroNfse: number | string
  ano?: number | string
  mes?: number | string
  /** Série da DPS (até 5 dígitos). Entra nas posições 41–45. */
  serieDps?: string | number
  /** Código de 4 posições (alfanumérico). Gerado se omitido. */
  codigoAleatorio?: string
}

/** Gera 4 caracteres alfanuméricos aleatórios para as posições 46–49. */
export function gerarCodigoAleatorioNfse(): string {
  let out = ''
  for (let i = 0; i < 4; i++) {
    out += ALFABETO_CODIGO.charAt(Math.floor(Math.random() * ALFABETO_CODIGO.length))
  }
  return out
}

/**
 * Monta a chave de acesso nacional com EXATAMENTE 50 posições no leiaute 1.02.
 */
export function gerarChaveAcessoNfseNacional(params: GerarChaveNfseNacionalParams): string {
  const cMun = (params.codigoMunicipio || '3550308').replace(/\D/g, '').padStart(7, '0').slice(0, 7)

  const tpAmbStr = String(params.tipoAmbiente ?? '2').trim()
  const tpAmb = tpAmbStr.startsWith('1') && !tpAmbStr.startsWith('12') ? '1' : '2'

  const docLimpo = (params.cpfCnpjPrestador || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  const isCpf = docLimpo.length <= 11
  const tpInsc = params.tipoInscricao || (isCpf ? '1' : '2')
  const insc14 = docLimpo.padStart(14, '0').slice(-14)

  const numLimpo = String(params.numeroNfse ?? 1).replace(/\D/g, '') || '1'
  const nNfse13 = numLimpo.padStart(13, '0').slice(-13)

  const agora = new Date()
  let anoStr = params.ano !== undefined ? String(params.ano) : String(agora.getFullYear())
  if (anoStr.length === 4) anoStr = anoStr.slice(-2)
  const ano2 = anoStr.padStart(2, '0').slice(-2)

  const mesStr = params.mes !== undefined ? String(params.mes) : String(agora.getMonth() + 1)
  const mes2 = mesStr.padStart(2, '0').slice(-2)
  const aamm = `${ano2}${mes2}`

  // Série da DPS: 5 posições numéricas (posições 41–45 da chave).
  const serieNum = String(params.serieDps ?? '1').replace(/\D/g, '') || '1'
  const serie5 = serieNum.padStart(5, '0').slice(-5)

  // Código alfanumérico de 4 posições (posições 46–49 da chave).
  const codigo4 = params.codigoAleatorio
    ? normalizarChaveNfse(String(params.codigoAleatorio)).padStart(4, '0').slice(-4)
    : gerarCodigoAleatorioNfse()

  const chave49 = `${cMun}${tpAmb}${tpInsc}${insc14}${nNfse13}${aamm}${serie5}${codigo4}`
  if (chave49.length !== 49) {
    throw new Error(
      `Erro interno na montagem da chave: comprimento parcial ${chave49.length} diferente de 49.`,
    )
  }

  const cDV = calcularDvChaveNfseNacional(chave49)
  const chaveFinal = `${chave49}${cDV}`

  if (chaveFinal.length !== 50) {
    throw new Error(`Erro interno: chave gerada possui ${chaveFinal.length} posições, esperado 50.`)
  }

  return chaveFinal
}

export interface DetalhesChaveNfse {
  cMun: string
  tpAmb: string
  tpInsc: string
  insc: string
  nNFSe: string
  aamm: string
  /** Série da DPS (posições 41–45) — só no leiaute 1.02. */
  serieDps: string
  /** Código aleatório alfanumérico (posições 46–49) — só no leiaute 1.02. */
  cNFSe: string
  cDV: string
  dvCalculado: string
}

/**
 * Valida a chave de acesso nacional no leiaute 1.02 (50 posições,
 * alfanumérica nas posições 46–49).
 */
export function validarChaveAcessoNfseNacional(chave: string): {
  valida: boolean
  motivo?: string
  detalhes?: DetalhesChaveNfse
} {
  if (!chave || typeof chave !== 'string') {
    return { valida: false, motivo: 'Chave não informada ou vazia.' }
  }

  let limpa = normalizarChaveNfse(chave)
  if (limpa.startsWith('NFS')) limpa = limpa.slice(3)

  if (limpa.length !== 50) {
    return {
      valida: false,
      motivo: `A chave possui ${limpa.length} posições. O padrão nacional exige EXATAMENTE 50.`,
    }
  }

  const cMun = limpa.slice(0, 7)
  const tpAmb = limpa.slice(7, 8)
  const tpInsc = limpa.slice(8, 9)
  const insc = limpa.slice(9, 23)
  const nNFSe = limpa.slice(23, 36)
  const aamm = limpa.slice(36, 40)
  const serieDps = limpa.slice(40, 45)
  const cNFSe = limpa.slice(45, 49)
  const cDV = limpa.slice(49, 50)

  if (!/^\d{7}$/.test(cMun)) {
    return { valida: false, motivo: 'Código do município inválido nas 7 primeiras posições.' }
  }
  if (!/^[12]$/.test(tpAmb)) {
    return { valida: false, motivo: `Ambiente gerador inválido (${tpAmb}). Esperado 1 ou 2.` }
  }
  if (!/^[12]$/.test(tpInsc)) {
    return {
      valida: false,
      motivo: `Tipo de inscrição inválido (${tpInsc}). Esperado 1 (CPF) ou 2 (CNPJ).`,
    }
  }

  const chave49 = limpa.slice(0, 49)

  // O numero da NFS-e nao pode ser todo de zeros.
  if (!/[1-9]/.test(nNFSe)) {
    return { valida: false, motivo: 'Numero da NFS-e zerado (posicoes 24-36).' }
  }
  // O mes precisa estar entre 01 e 12.
  const mes = Number(aamm.slice(2, 4))
  if (!(mes >= 1 && mes <= 12)) {
    return {
      valida: false,
      motivo: `Mes de emissao invalido na chave (${aamm}). Esperado 01 a 12.`,
    }
  }

  const dvCalculado = calcularDvChaveNfseNacional(chave49)

  if (cDV !== dvCalculado) {
    return {
      valida: false,
      motivo: `Dígito verificador inválido: informado ${cDV}, esperado ${dvCalculado}.`,
      detalhes: { cMun, tpAmb, tpInsc, insc, nNFSe, aamm, serieDps, cNFSe, cDV, dvCalculado },
    }
  }

  return {
    valida: true,
    detalhes: { cMun, tpAmb, tpInsc, insc, nNFSe, aamm, serieDps, cNFSe, cDV, dvCalculado },
  }
}

/**
 * Identificador da DPS (atributo `Id` do XML), 45 posições:
 * "DPS" + cMun(7) + tpInsc(1) + inscrição(14) + série(5) + nDPS(15).
 *
 * REGRA OFICIAL do tipo de inscrição (Anexo I, campo `id`):
 *   1 = CPF  ·  2 = CNPJ
 * O código anterior invertia isso (dava 2 para CPF e 1 para CNPJ) e toda DPS
 * saía com identificador errado.
 */
export function gerarIdDpsNacional(
  codMunicipio: string,
  cpfCnpjEmitente: string,
  serie: string | number,
  numeroDps: number | string,
): string {
  const mun = (codMunicipio || '3550308').replace(/\D/g, '').padStart(7, '0').slice(0, 7)

  const doc = (cpfCnpjEmitente || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  // 1 = CPF (até 11 posições), 2 = CNPJ (14). CPF vai com zeros à esquerda.
  const tpInsc = doc.length <= 11 ? '1' : '2'
  const doc14 = doc.padStart(14, '0').slice(-14)

  const serie5 = (String(serie ?? '1').replace(/\D/g, '') || '1').padStart(5, '0').slice(-5)
  const num15 = (String(numeroDps ?? 1).replace(/\D/g, '') || '1').padStart(15, '0').slice(-15)

  const id = `DPS${mun}${tpInsc}${doc14}${serie5}${num15}`
  if (id.length !== 45) {
    throw new Error(`Id da DPS com ${id.length} posições (esperado 45).`)
  }
  return id
}
