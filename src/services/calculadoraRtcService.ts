/**
 * Acesso ao motor oficial de cálculo da Reforma Tributária do Consumo
 * (CBS / IBS / Imposto Seletivo) da Receita Federal.
 *
 * FONTE: projeto aberto oficial da Receita
 * (github.com/ReceitaFederal/calculadora-rtc-regime-regular), instância de
 * produção restrita em consumo.tributos.gov.br. O cálculo é feito NA RECEITA:
 * este sistema não recalcula nada por conta própria, apenas envia a operação e
 * apresenta o resultado, a memória de cálculo e os erros por item.
 *
 * As funções falam com o próprio backend (/backend/v1/calculadora-rtc/*), e não
 * direto com a Receita, porque a API oficial não envia cabeçalho CORS — o
 * navegador bloquearia a chamada. Ver pocketbase/hooks/calculadora_rtc_*.js.
 *
 * CONTRATO (conferido no código-fonte oficial do motor):
 * - OperacaoInput: { id, versao, dhFatoGerador, municipio, uf?, tpDoc?, itens }
 *   `municipio` é obrigatório; `uf` é opcional (2 caracteres).
 * - ItemOperacaoInput: { numero, ncm?, nbs?, cst (3), cClassTrib (6),
 *   baseCalculo?, quantidade?, unidade?, impostoSeletivo?, aliquotasNominais? }
 *   NBS tem 9 dígitos e NCM 8.
 * - aliquotasNominais: proibidas antes de 01/01/2027 (REG-036) e obrigatórias
 *   a partir dela (REG-037). A do Imposto Seletivo usa { adValorem, adRem }.
 * - impostoSeletivo: { cst, cClassTrib, baseCalculo, quantidade?, unidade?,
 *   impostoInformado? } — obrigatório quando o NCM é sujeito ao IS (REG-013).
 */
import pb from '@/lib/pocketbase/client'

/* ============================== TIPOS ============================== */

export interface ImpostoSeletivoItem {
  cst: string
  cClassTrib: string
  baseCalculo: number
  quantidade?: number
  unidade?: string
  impostoInformado?: number
}

export interface ItemRtc {
  numero: number
  ncm?: string
  nbs?: string
  cst: string
  cClassTrib: string
  baseCalculo?: number
  quantidade?: number
  unidade?: string
  impostoSeletivo?: ImpostoSeletivoItem
  aliquotasNominais?: {
    cbs: number
    ibsEstadual: number
    ibsMunicipal: number
    impostoSeletivo?: { adValorem?: number; adRem?: number }
  }
}

export interface OperacaoRtc {
  id: string
  versao: string
  dhFatoGerador: string
  municipio: number
  uf?: string
  tpDoc?: number
  itens: ItemRtc[]
}

export interface GrupoValor {
  pIBSUF?: string
  pIBSMun?: string
  pCBS?: string
  gRed?: { pRedAliq?: string; pAliqEfet?: string }
  vIBSUF?: string
  vIBSMun?: string
  vCBS?: string
}

export interface GrupoIbscbs {
  vBC?: string
  gIBSUF?: GrupoValor
  gIBSMun?: GrupoValor
  gCBS?: GrupoValor
  vIBS?: string
}

export interface ResultadoIbscbsItem {
  CST?: string
  cClassTrib?: string
  gIBSCBS?: GrupoIbscbs
  memoriaCalculo?: Record<string, string>
}

/** Grupo do Imposto Seletivo devolvido pelo motor. */
export interface ResultadoImpostoSeletivo {
  CSTIS?: string
  cClassTribIS?: string
  vBCIS?: string
  pIS?: string
  vIS?: string
  pISAdRem?: string
  memoriaCalculo?: string
}

export interface ErroItemRtc {
  code?: string
  title?: string
  pointer?: string
  detail?: string
}

export interface ObjetoResultadoRtc {
  nObj?: number
  estadoItem?: string
  tribCalc?: { IBSCBS?: ResultadoIbscbsItem; IS?: ResultadoImpostoSeletivo }
  erros?: ErroItemRtc[]
}

export interface TotalIbscbs {
  vBCIBSCBS?: string
  gIBS?: {
    gIBSUF?: { vIBSUF?: string }
    gIBSMun?: { vIBSMun?: string }
    vIBS?: string
  }
  gCBS?: { vCBS?: string }
}

export interface ResultadoCalculoRtc {
  objetos?: ObjetoResultadoRtc[]
  total?: {
    tribCalc?: {
      IBSCBSTot?: TotalIbscbs
      ISTot?: { vIS?: string }
    }
  }
}

export interface RespostaCalculoRtc {
  modo?: string
  status?: number
  resultado?: ResultadoCalculoRtc | { detail?: string; title?: string } | null
}

export interface ClassificacaoTributaria {
  codigo: string
  descricao: string
  descricaoTratamentoTributario?: string
  nomenclatura?: string
  possuiPercentualReducao?: boolean
  tiposDfeClassificacao?: { tipo?: number; sigla?: string; descricao?: string }[]
}

export interface CstGrupo {
  codigo: string
  descricao: string
  id?: number
  classificacoesTributarias?: { codigo: string; descricao: string }[]
}

export interface UfRtc {
  codigo: number
  sigla: string
  nome: string
}

export interface MunicipioRtc {
  codigo: number
  nome: string
}

export interface VersaoMotorRtc {
  ambiente?: string
  versaoApp?: string
  versaoDb?: string
  dataVersaoDb?: string
}

export interface TipoDfeRtc {
  codigo: string
  modelo: string
  titulo: string
  suportado?: boolean
  permiteNcmZero?: boolean
}

/* ============================ CHAMADAS ============================ */

/** Envia a operação ao motor oficial da Receita. */
export async function calcularNoMotorOficial(
  operacao: OperacaoRtc,
  modo: 'observabilidade' | 'regime-geral' = 'observabilidade',
): Promise<RespostaCalculoRtc> {
  return pb.send<RespostaCalculoRtc>('/backend/v1/calculadora-rtc/calcular', {
    method: 'POST',
    body: { operacao, modo },
  })
}

async function consultarDados<T>(
  recurso: string,
  params: Record<string, string> = {},
): Promise<{ status: number; dados: T | null }> {
  const busca = new URLSearchParams({ recurso, ...params })
  try {
    const r = await pb.send<{ status: number; dados: T | null }>(
      `/backend/v1/calculadora-rtc/dados?${busca.toString()}`,
      { method: 'GET' },
    )
    return { status: r?.status ?? 0, dados: (r?.dados ?? null) as T | null }
  } catch (erro) {
    const status = (erro as { status?: number })?.status ?? 0
    const resposta = (erro as { response?: { dados?: T } })?.response
    return { status, dados: (resposta?.dados ?? null) as T | null }
  }
}

export const getVersaoMotor = () => consultarDados<VersaoMotorRtc>('versao')
export const getUfs = () => consultarDados<UfRtc[]>('ufs')
export const getMunicipios = (siglaUf: string) =>
  consultarDados<MunicipioRtc[]>('municipios', { siglaUf })
export const getCstCbsIbs = (data: string) => consultarDados<CstGrupo[]>('cst-cbs-ibs', { data })
export const getCstImpostoSeletivo = (data: string) =>
  consultarDados<CstGrupo[]>('cst-is', { data })
export const getClassificacoes = (data: string) =>
  consultarDados<ClassificacaoTributaria[]>('classificacoes', { data })
export const getTiposDocumento = () => consultarDados<TipoDfeRtc[][]>('tipos-documento')

/** Alíquota de referência. Vazia (404) = ainda não publicada para a data — é o caso de 2027 hoje. */
async function aliquotaDeReferencia(
  recurso: string,
  params: Record<string, string>,
): Promise<number | null> {
  const r = await consultarDados<{ aliquotaReferencia?: number }>(recurso, params)
  if (r.status !== 200 || !r.dados) return null
  const v = r.dados.aliquotaReferencia
  return typeof v === 'number' ? v : null
}

export const getAliquotaUniao = (data: string) => aliquotaDeReferencia('aliquota-uniao', { data })
export const getAliquotaUf = (codigoUf: string, data: string) =>
  aliquotaDeReferencia('aliquota-uf', { codigoUf, data })
export const getAliquotaMunicipio = (codigoMunicipio: string, data: string) =>
  aliquotaDeReferencia('aliquota-municipio', { codigoMunicipio, data })

/* ============================ AUXILIARES ============================ */

/** "1200.00" (string da API) -> 1200 */
export function numeroApi(valor: unknown): number {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0
  if (typeof valor === 'string') {
    const n = Number(valor.replace(',', '.'))
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

export function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatarPercentual(valor: number): string {
  return `${valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`
}

/** Alíquotas nominais só podem ser informadas a partir de 01/01/2027 (REG-036 / REG-037). */
export function exigeAliquotasNominais(dataIso: string): boolean {
  return dataIso >= '2027-01-01'
}

/** Converte texto pt-BR ("1.234,56") em número. */
export function parseValor(texto: string): number {
  if (!texto) return 0
  let limpo = String(texto).replace(/[^\d.,-]/g, '')
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.')
  }
  const n = Number(limpo)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/** Tamanho do código por nomenclatura: NCM tem 8 dígitos, NBS tem 9. */
export const DIGITOS_CODIGO = { ncm: 8, nbs: 9 } as const

/** Documentos fiscais aceitos pelo motor (dados-abertos/dfe/grupos). tpDoc é opcional. */
export const TIPOS_DOCUMENTO = [
  { valor: 55, rotulo: 'NF-e (55) — mercadorias' },
  { valor: 65, rotulo: 'NFC-e (65) — consumidor' },
  { valor: 91, rotulo: 'NFS-e (91) — serviços' },
] as const

/** Sigla da UF a partir do código IBGE do município (2 primeiros dígitos). */
export function ufDoCodigoIbge(codigoIbge: string): string | null {
  const mapa: Record<string, string> = {
    '11': 'RO',
    '12': 'AC',
    '13': 'AM',
    '14': 'RR',
    '15': 'PA',
    '16': 'AP',
    '17': 'TO',
    '21': 'MA',
    '22': 'PI',
    '23': 'CE',
    '24': 'RN',
    '25': 'PB',
    '26': 'PE',
    '27': 'AL',
    '28': 'SE',
    '29': 'BA',
    '31': 'MG',
    '32': 'ES',
    '33': 'RJ',
    '35': 'SP',
    '41': 'PR',
    '42': 'SC',
    '43': 'RS',
    '50': 'MS',
    '51': 'MT',
    '52': 'GO',
    '53': 'DF',
  }
  const prefixo = String(codigoIbge || '').slice(0, 2)
  return mapa[prefixo] ?? null
}

/** Total de CBS + IBS + IS de um resultado (para os cartões de resumo). */
export function totaisDoResultado(total: unknown): {
  base: number
  cbs: number
  ibsUf: number
  ibsMun: number
  ibs: number
  is: number
  tributos: number
} {
  const t = (total ?? {}) as {
    IBSCBSTot?: TotalIbscbs
    ISTot?: { vIS?: string }
  }
  const ibs = t.IBSCBSTot
  const cbs = numeroApi(ibs?.gCBS?.vCBS)
  const ibsUf = numeroApi(ibs?.gIBS?.gIBSUF?.vIBSUF)
  const ibsMun = numeroApi(ibs?.gIBS?.gIBSMun?.vIBSMun)
  const ibsTotal = numeroApi(ibs?.gIBS?.vIBS)
  const is = numeroApi(t.ISTot?.vIS)
  return {
    base: numeroApi(ibs?.vBCIBSCBS),
    cbs,
    ibsUf,
    ibsMun,
    ibs: ibsTotal,
    is,
    tributos: cbs + ibsTotal + is,
  }
}
