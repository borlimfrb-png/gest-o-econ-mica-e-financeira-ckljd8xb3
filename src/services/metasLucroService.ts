import pb from '@/lib/pocketbase/client'
import type { MetaLucroRecord, TipoMetaGeral } from '@/types/finance'

/**
 * Serviço das METAS da Análise Geral (/planejamento/analise-geral):
 * Lucro, Faturamento e Fluxo de Caixa — coleção única `metas_lucro`
 * (migração 0120, campo `tipo` da 0121; registros anteriores à 0121 são
 * sempre tipo 'lucro').
 *
 * Um registro por empresa + ano + tipo (índice único no banco), o valor é a
 * meta daquele exercício, em R$. Admin e perfil empresa/financeiro com
 * vínculo têm acesso; cliente sem acesso (regras RLS da coleção).
 */

export interface SalvarMetaLucroInput {
  empresa: string
  ano: number
  /** Meta em R$; 0 ou indefinido remove a meta do ano. */
  valor: number
  /** Tipo da meta; omitido = 'lucro' (compatibilidade com a chamada existente). */
  tipo?: TipoMetaGeral
}

function currentUserId(): string {
  return pb.authStore.record?.id || ''
}

function filtroBase(tipo: TipoMetaGeral, empresaId?: string, ano?: number): string {
  const filters: string[] = [`tipo = '${tipo}'`]
  if (empresaId) filters.push(`empresa = '${empresaId}'`)
  if (ano !== undefined) filters.push(`ano = ${Number(ano)}`)
  return filters.join(' && ')
}

export const metasLucroService = {
  /**
   * Metas da empresa (opcionalmente filtradas por ano). Sem `tipo`, devolve
   * TODOS os tipos (a tela usa um único fetch e separa por tipo).
   */
  async getAll(options?: {
    empresaId?: string
    ano?: number
    tipo?: TipoMetaGeral
  }): Promise<MetaLucroRecord[]> {
    const filters: string[] = []
    if (options?.empresaId) filters.push(`empresa = '${options.empresaId}'`)
    if (options?.ano !== undefined) filters.push(`ano = ${Number(options.ano)}`)
    if (options?.tipo) filters.push(`tipo = '${options.tipo}'`)
    return await pb.collection('metas_lucro').getFullList<MetaLucroRecord>({
      filter: filters.length ? filters.join(' && ') : undefined,
      sort: 'ano',
    })
  },

  /** Meta de um tipo específico do ano, ou null quando não há meta definida. */
  async getByEmpresaEAno(
    empresaId: string,
    ano: number,
    tipo: TipoMetaGeral = 'lucro',
  ): Promise<MetaLucroRecord | null> {
    return await pb
      .collection('metas_lucro')
      .getFirstListItem<MetaLucroRecord>(filtroBase(tipo, empresaId, ano))
      .catch(() => null)
  },

  /** Cria ou atualiza a meta do ano/tipo (upsert pela chave empresa/ano/tipo). */
  async salvar(input: SalvarMetaLucroInput): Promise<MetaLucroRecord | null> {
    const valor = Number(input.valor) || 0
    const tipo: TipoMetaGeral = input.tipo ?? 'lucro'
    const existente = await pb
      .collection('metas_lucro')
      .getFirstListItem<MetaLucroRecord>(filtroBase(tipo, input.empresa, input.ano))
      .catch(() => null)

    if (!existente) {
      if (valor <= 0) return null // nada a criar: sem meta
      return await pb.collection('metas_lucro').create<MetaLucroRecord>({
        empresa: input.empresa,
        ano: Math.trunc(input.ano),
        valor,
        tipo,
        user: currentUserId(),
      })
    }

    if (valor <= 0) {
      // Meta zerada/limpa: remove o registro.
      await pb.collection('metas_lucro').delete(existente.id)
      return null
    }
    return await pb.collection('metas_lucro').update<MetaLucroRecord>(existente.id, { valor })
  },
}
