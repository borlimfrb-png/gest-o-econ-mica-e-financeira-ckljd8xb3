/**
 * Consulta cadastral de CNPJ — caminho OFICIAL, em duas camadas.
 *
 * 1. BASE LOCAL (preferida): /backend/v1/cnpj/local/consultar, que lê a base
 *    aberta da Receita Federal carregada no próprio sistema. Sem chave, sem
 *    contrato, sem terceiro no caminho. É a MESMA fonte que a Serpro revende.
 *
 * 2. SERPRO (reserva): /backend/v1/cnpj/consultar, usada quando o contrato
 *    estiver configurado. Só é tentada se a base local não tiver o CNPJ E a
 *    integração estiver ativa — assim o sistema não fica pior do que era.
 *
 * Se nenhuma das duas responder, devolve um motivo tipado e o formulário segue
 * validando o CNPJ e aceitando preenchimento manual.
 *
 * A base local é mensal (arquivos da Receita), então o dado pode ter até um mês
 * de defasagem — irrelevante para cadastro de fornecedor. A tela é avisada da
 * origem quando o dado vem de lá.
 */
import pb from '@/lib/pocketbase/client'
import {
  cnpjValido,
  mapearCnpjSerpro,
  somenteDigitos,
  tituloCase,
  type DadosCnpj,
  type ResultadoCnpj,
} from '@/lib/cnpjCep'

/** Origem do dado devolvido, para a tela informar de onde veio. */
export type OrigemCnpj = 'local' | 'serpro'

export interface ResultadoCnpjComOrigem {
  ok: boolean
  dados?: DadosCnpj
  origem?: OrigemCnpj
  /** true quando a base local só tinha a razão social (sem endereço). */
  parcial?: boolean
  motivo?: 'invalido' | 'nao_encontrado' | 'falha' | 'nao_configurado' | 'base_vazia'
}

type RespostaLocal = {
  sucesso?: boolean
  base?: string
  parcial?: boolean
  dados?: {
    cnpj?: string
    cnpj_basico?: string
    razao_social?: string
    nome_fantasia?: string
    situacao?: string
    cnae?: string
    uf?: string
    municipio?: string
    cep?: string
    logradouro?: string
    numero?: string
    bairro?: string
  }
  erro?: string
}

type RespostaSerpro = {
  configurado?: boolean
  dados?: unknown
  message?: string
}

/** Códigos de situação cadastral da Receita (arquivo ESTABELECIMENTOS). */
const SITUACAO_LOCAL: Record<string, string> = {
  '01': 'Nula',
  '1': 'Nula',
  '02': 'Ativa',
  '2': 'Ativa',
  '03': 'Suspensa',
  '3': 'Suspensa',
  '04': 'Inapta',
  '4': 'Inapta',
  '08': 'Baixada',
  '8': 'Baixada',
}

/** Converte o retorno da base local no DadosCnpj usado pelo formulário. */
function mapearLocal(d: RespostaLocal['dados']): DadosCnpj | null {
  if (!d || !d.razao_social) return null
  return {
    razaoSocial: d.razao_social.trim(),
    nomeFantasia: tituloCase((d.nome_fantasia || '').trim()),
    cep: somenteDigitos(d.cep || ''),
    logradouro: tituloCase((d.logradouro || '').trim()),
    numero: d.numero || '',
    complemento: '',
    bairro: tituloCase((d.bairro || '').trim()),
    cidade: tituloCase((d.municipio || '').trim()),
    estado: (d.uf || '').toUpperCase(),
    telefone: '',
    email: '',
    dataFundacao: '',
    situacao: SITUACAO_LOCAL[String(d.situacao || '')] || '',
    porte: '',
  }
}

/**
 * Busca os dados cadastrais do CNPJ: base local primeiro, Serpro como reserva.
 * Não lança: devolve sempre um resultado tipado, com a origem.
 */
export async function buscarCnpj(cnpj: string): Promise<ResultadoCnpjComOrigem> {
  const d = somenteDigitos(cnpj)
  if (d.length !== 14 || !cnpjValido(d)) return { ok: false, motivo: 'invalido' }

  // ---------- 1. Base local (dados abertos da Receita) ----------
  let baseVazia = false
  try {
    const r = await pb.send<RespostaLocal>(
      `/backend/v1/cnpj/local/consultar?cnpj=${encodeURIComponent(d)}`,
      { method: 'GET' },
    )
    const dados = mapearLocal(r?.dados)
    if (dados) {
      return { ok: true, dados, origem: 'local', parcial: !!r?.parcial }
    }
  } catch (erro) {
    const status = (erro as { status?: number })?.status ?? 0
    if (status === 503) baseVazia = true
  }

  // ---------- 2. Serpro (reserva, só se configurada) ----------
  try {
    const r = await pb.send<RespostaSerpro>(
      `/backend/v1/cnpj/consultar?cnpj=${encodeURIComponent(d)}`,
      { method: 'GET' },
    )
    const dados = mapearCnpjSerpro(r?.dados)
    if (dados) return { ok: true, dados, origem: 'serpro' }
  } catch (erro) {
    const status = (erro as { status?: number })?.status ?? 0
    if (status === 503) {
      return { ok: false, motivo: baseVazia ? 'base_vazia' : 'nao_configurado' }
    }
    if (status === 404) return { ok: false, motivo: 'nao_encontrado' }
  }

  return { ok: false, motivo: baseVazia ? 'base_vazia' : 'nao_encontrado' }
}
