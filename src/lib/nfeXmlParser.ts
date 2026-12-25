/**
 * Leitor de XML de NF-e (modelo 55) e de nota de serviço com CBS/IBS.
 *
 * Lê o arquivo sem biblioteca externa (DOMParser do navegador) e devolve os
 * campos que o módulo Estoque/Fiscal usa: identificação, emitente, totais,
 * itens (com a tributação item a item, inclusive o grupo IBSCBS da reforma).
 *
 * Aceita tanto o XML completo do `nfeProc` (com protocolo) quanto o `NFe` puro
 * e o `enviNFe`. Valores monetários vêm como string com ponto decimal
 * (padrão XML) e são convertidos para número.
 */

export interface ItemXmlNfe {
  numero_item: number
  codigo_produto?: string
  descricao: string
  ncm?: string
  cest?: string
  cfop?: string
  cst?: string
  unidade?: string
  quantidade: number
  valor_unitario: number
  valor_total: number
  valor_desconto: number
  valor_frete: number
  valor_outras: number
  aliquota_icms: number
  valor_icms: number
  aliquota_ipi: number
  valor_ipi: number
  aliquota_pis: number
  valor_pis: number
  aliquota_cofins: number
  valor_cofins: number
  aliquota_ibs: number
  valor_ibs: number
  aliquota_cbs: number
  valor_cbs: number
  cst_ibs_cbs?: string
  class_trib?: string
}

export interface NotaXmlNfe {
  chave_acesso?: string
  numero?: string
  serie?: string
  modelo?: string
  natureza_operacao?: string
  data_emissao?: string
  data_entrada?: string
  tipo_operacao?: string
  emitente_nome?: string
  emitente_fantasia?: string
  emitente_cnpj?: string
  emitente_ie?: string
  emitente_uf?: string
  emitente_cidade?: string
  destinatario_nome?: string
  destinatario_cnpj?: string
  valor_produtos: number
  valor_frete: number
  valor_seguro: number
  valor_desconto: number
  valor_outras: number
  valor_ipi: number
  valor_icms: number
  valor_icms_st: number
  valor_pis: number
  valor_cofins: number
  valor_iss: number
  valor_cbs: number
  valor_ibs_estadual: number
  valor_ibs_municipal: number
  valor_ibs_total: number
  valor_imposto_seletivo: number
  valor_total: number
  itens: ItemXmlNfe[]
  /** Mensagens de aviso (grupo ausente, formato inesperado etc.). */
  avisos: string[]
}

function filho(el: Element | null | undefined, nome: string): Element | null {
  if (!el) return null
  for (let i = 0; i < el.children.length; i++) {
    const c = el.children[i]
    if (c.tagName === nome || c.localName === nome) return c
  }
  return null
}

function texto(el: Element | null | undefined, nome: string): string | undefined {
  const f = filho(el, nome)
  const v = f?.textContent?.trim()
  return v ? v : undefined
}

function num(valor: string | undefined | null): number {
  if (valor === undefined || valor === null || valor === '') return 0
  const n = Number(String(valor).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Procura o primeiro elemento com o nome em qualquer profundidade. */
function buscar(el: Element | null | undefined, nome: string): Element | null {
  if (!el) return null
  const lista = el.getElementsByTagName(nome)
  return lista.length > 0 ? (lista[0] as Element) : null
}

function lerItem(det: Element): ItemXmlNfe {
  const prod = filho(det, 'prod')
  const imposto = filho(det, 'imposto')

  const icmsGrupo = filho(imposto, 'ICMS')
  const icms =
    icmsGrupo && icmsGrupo.children.length > 0 ? (icmsGrupo.children[0] as Element) : null

  const ipiGrupo = filho(imposto, 'IPI')
  const ipiTrib = ipiGrupo ? filho(ipiGrupo, 'IPITrib') : null
  const ipi = ipiTrib || (ipiGrupo && ipiGrupo.children.length > 0 ? ipiGrupo.children[0] : null)

  const pisGrupo = filho(imposto, 'PIS')
  const pis = pisGrupo && pisGrupo.children.length > 0 ? (pisGrupo.children[0] as Element) : null

  const cofinsGrupo = filho(imposto, 'COFINS')
  const cofins =
    cofinsGrupo && cofinsGrupo.children.length > 0 ? (cofinsGrupo.children[0] as Element) : null

  // Grupo da Reforma Tributária do Consumo (NT 2025.002): IBSCBS
  const ibscbsGrupo = filho(imposto, 'IBSCBS')
  const gIbsCbs = ibscbsGrupo ? filho(ibscbsGrupo, 'gIBSCBS') : null
  const gIbsUF = gIbsCbs ? filho(gIbsCbs, 'gIBSUF') : null
  const gIbsMun = gIbsCbs ? filho(gIbsCbs, 'gIBSMun') : null
  const gCbs = gIbsCbs ? filho(gIbsCbs, 'gCBS') : null

  const isGrupo = filho(imposto, 'IS')

  const vIbsUf = num(texto(gIbsUF, 'vIBSUF'))
  const vIbsMun = num(texto(gIbsMun, 'vIBSMun'))
  const vIbs = num(texto(gIbsCbs, 'vIBS'))

  return {
    numero_item: num(det.getAttribute('nItem') || undefined),
    codigo_produto: texto(prod, 'cProd'),
    descricao: texto(prod, 'xProd') || 'Item sem descrição',
    ncm: texto(prod, 'NCM'),
    cest: texto(prod, 'CEST'),
    cfop: texto(prod, 'CFOP'),
    cst: texto(icms, 'CST') || texto(icms, 'CSOSN'),
    unidade: texto(prod, 'uCom') || texto(prod, 'uTrib'),
    quantidade: num(texto(prod, 'qCom')) || num(texto(prod, 'qTrib')),
    valor_unitario: num(texto(prod, 'vUnCom')) || num(texto(prod, 'vUnTrib')),
    valor_total: num(texto(prod, 'vProd')),
    valor_desconto: num(texto(prod, 'vDesc')),
    valor_frete: num(texto(prod, 'vFrete')),
    valor_outras: num(texto(prod, 'vOutro')),
    aliquota_icms: num(texto(icms, 'pICMS')),
    valor_icms: num(texto(icms, 'vICMS')),
    aliquota_ipi: num(texto(ipi, 'pIPI')),
    valor_ipi: num(texto(ipi, 'vIPI')),
    aliquota_pis: num(texto(pis, 'pPIS')),
    valor_pis: num(texto(pis, 'vPIS')),
    aliquota_cofins: num(texto(cofins, 'pCOFINS')),
    valor_cofins: num(texto(cofins, 'vCOFINS')),
    aliquota_ibs:
      num(texto(gIbsCbs, 'pIBS')) || num(texto(gIbsUF, 'pIBSUF')) + num(texto(gIbsMun, 'pIBSMun')),
    valor_ibs: vIbs || vIbsUf + vIbsMun,
    aliquota_cbs: num(texto(gCbs, 'pCBS')),
    valor_cbs: num(texto(gCbs, 'vCBS')),
    cst_ibs_cbs: texto(ibscbsGrupo, 'CST') || texto(isGrupo, 'CST'),
    class_trib: texto(ibscbsGrupo, 'cClassTrib') || texto(isGrupo, 'cClassTrib'),
  }
}

/**
 * Converte o texto do XML em uma nota estruturada.
 * Lança Error com mensagem legível quando o arquivo não é uma NF-e.
 */
export function parseNfeXml(xml: string): NotaXmlNfe {
  const avisos: string[] = []

  const parser = new DOMParser()
  const doc = parser.parseFromString(xml, 'text/xml')

  const erroParse = doc.getElementsByTagName('parsererror')
  if (erroParse.length > 0) {
    throw new Error('O arquivo não é um XML válido.')
  }

  const infNFe = buscar(doc.documentElement, 'infNFe')
  if (!infNFe) {
    throw new Error(
      'XML sem o bloco infNFe: envie o arquivo da NF-e (modelo 55), não o recibo ou o protocolo isolado.',
    )
  }

  const ide = filho(infNFe, 'ide')
  const emit = filho(infNFe, 'emit')
  const enderEmit = filho(emit, 'enderEmit')
  const dest = filho(infNFe, 'dest')
  const total = filho(infNFe, 'total')
  const icmsTot = filho(total, 'ICMSTot')
  const ibscbsTot = filho(total, 'IBSCBSTot')
  const gIbsTot = filho(ibscbsTot, 'gIBS')
  const gCbsTot = filho(ibscbsTot, 'gCBS')
  const isTot = filho(total, 'ISTot')

  const idAttr = infNFe.getAttribute('Id') || ''
  const chave = idAttr.replace(/^NFe/i, '').trim()

  const itens: ItemXmlNfe[] = []
  for (let i = 0; i < infNFe.children.length; i++) {
    const c = infNFe.children[i]
    if (c.tagName === 'det' || c.localName === 'det') {
      itens.push(lerItem(c))
    }
  }

  if (itens.length === 0) {
    avisos.push('Nenhum item (det) encontrado na nota.')
  }

  const valorIbsUfTotal = num(texto(gIbsTot, 'vIBSUF'))
  const valorIbsMunTotal = num(texto(gIbsTot, 'vIBSMun'))
  const valorIbsTotal = num(texto(gIbsTot, 'vIBS'))
  const valorCbsTotal = num(texto(gCbsTot, 'vCBS'))

  if (valorCbsTotal === 0 && valorIbsTotal === 0) {
    avisos.push(
      'Esta nota não traz os grupos de CBS/IBS (IBSCBSTot). É o esperado para notas emitidas antes do cronograma da reforma; a apuração usará as alíquotas configuradas.',
    )
  }

  const emitenteCnpj = texto(emit, 'CNPJ') || texto(emit, 'CPF')

  return {
    chave_acesso: chave || undefined,
    numero: texto(ide, 'nNF'),
    serie: texto(ide, 'serie'),
    modelo: texto(ide, 'mod'),
    natureza_operacao: texto(ide, 'natOp'),
    data_emissao: texto(ide, 'dhEmi') || texto(ide, 'dEmi'),
    data_entrada: texto(ide, 'dhSaiEnt') || texto(ide, 'dSaiEnt'),
    tipo_operacao: texto(ide, 'tpNF'),
    emitente_nome: texto(emit, 'xNome'),
    emitente_fantasia: texto(emit, 'xFant'),
    emitente_cnpj: emitenteCnpj,
    emitente_ie: texto(emit, 'IE'),
    emitente_uf: texto(enderEmit, 'UF'),
    emitente_cidade: texto(enderEmit, 'xMun'),
    destinatario_nome: texto(dest, 'xNome'),
    destinatario_cnpj: texto(dest, 'CNPJ') || texto(dest, 'CPF'),
    valor_produtos: num(texto(icmsTot, 'vProd')),
    valor_frete: num(texto(icmsTot, 'vFrete')),
    valor_seguro: num(texto(icmsTot, 'vSeg')),
    valor_desconto: num(texto(icmsTot, 'vDesc')),
    valor_outras: num(texto(icmsTot, 'vOutro')),
    valor_ipi: num(texto(icmsTot, 'vIPI')),
    valor_icms: num(texto(icmsTot, 'vICMS')),
    valor_icms_st: num(texto(icmsTot, 'vST')),
    valor_pis: num(texto(icmsTot, 'vPIS')),
    valor_cofins: num(texto(icmsTot, 'vCOFINS')),
    valor_iss: num(texto(icmsTot, 'vISS')),
    valor_cbs: valorCbsTotal || itens.reduce((s, i) => s + i.valor_cbs, 0),
    valor_ibs_estadual: valorIbsUfTotal,
    valor_ibs_municipal: valorIbsMunTotal,
    valor_ibs_total: valorIbsTotal || itens.reduce((s, i) => s + i.valor_ibs, 0),
    valor_imposto_seletivo: num(texto(isTot, 'vIS')),
    valor_total: num(texto(icmsTot, 'vNF')),
    itens,
    avisos,
  }
}

/** Data ISO (YYYY-MM-DD) a partir de uma data do XML (ISO completo ou dd/mm/aaaa). */
export function dataXmlParaIso(valor?: string): string | undefined {
  if (!valor) return undefined
  const v = valor.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10)
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  return undefined
}
