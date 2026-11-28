import pb from '@/lib/pocketbase/client'
import type { MetaLucroRecord } from '@/types/finance'

/**
 * Serviço das METAS DE LUCRO da Análise Geral (/planejamento/analise-geral).
 *
 * Um registro por empresa + ano (índice único no banco), o valor é a meta de
 * lucro (resultado líquido) daquele exercício, em R$.
 * Coleção `metas_lucro` (migração 0120) — admin e perfil empresa/financeiro
 * com vínculo; cliente sem acesso (regras RLS da coleção).
 */

export interface SalvarMetaLucroInput {
  empresa: string
  ano: number
  /** Meta em R$; 0 ou indefinido remove a meta do ano. */
  valor: number
}

function currentUserId(): string {
  return pb.authStore.record?.id || ''
}

export const metasLucroService = {
  /** Metas de lucro da empresa (opcionalmente filtradas por ano). */
  async getAll(options?: { empresaId?: string; ano?: number }): Promise<MetaLucroRecord[]> {
    const filters: string[] = []
    if (options?.empresaId) filters.push(`empresa = '${options.empresaId}'`)
    if (options?.ano !== undefined) filters.push(`ano = ${options.ano}`)
    return await pb.collection('metas_lucro').getFullList<MetaLucroRecord>({
      filter: filters.length ? filters.join(' && ') : undefined,
      sort: 'ano',
    })
  },

  /** Meta de lucro de um ano, ou null quando não há meta definida. */
  async getByEmpresaEAno(empresaId: string, ano: number): Promise<MetaLucroRecord | null> {
    return await pb
      .collection('metas_lucro')
      .getFirstListItem<MetaLucroRecord>(`empresa = '${empresaId}' && ano = ${Number(ano)}`)
      .catch(() => null)
  },

  /** Cria ou atualiza a meta do ano (upsert pela chave empresa/ano). */
  async salvar(input: SalvarMetaLucroInput): Promise<MetaLucroRecord | null> {
    const valor = Number(input.valor) || 0
    const existente = await pb
      .collection('metas_lucro')
      .getFirstListItem<MetaLucroRecord>(
        `empresa = '${input.empresa}' && ano = ${Number(input.ano)}`,
      )
      .catch(() => null)

    if (!existente) {
      if (valor <= 0) return null // nada a criar: sem meta
      return await pb.collection('metas_lucro').create<MetaLucroRecord>({
        empresa: input.empresa,
        ano: Math.trunc(input.ano),
        valor,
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
