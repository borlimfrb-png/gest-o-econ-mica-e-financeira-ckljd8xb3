import pb from '@/lib/pocketbase/client'
import type { CenarioPlanejamentoRecord } from '@/types/finance'

/**
 * Serviço dos CENÁRIOS ALTERNATIVOS do Planejamento Financeiro 12 Meses.
 *
 * Coleção `cenarios_planejamento` (regras RLS: apenas o dono lê/escreve).
 * Cenários são POR DONO + empresa/Grupo + ANO-BASE — o "Base" não é salvo
 * (sempre existe em memória, derivado do histórico). Import de pb como
 * DEFAULT (import nomeado quebra o build com MISSING_EXPORT).
 */

/** Payload salvo no campo JSON `premissas` — mesma forma da lib de cálculo. */
export interface CenarioPremissasPayload {
  premissas: unknown
  overrides: unknown
}

export interface SalvarCenarioInput {
  /** Id do registro quando é uma EDIÇÃO de cenário existente. */
  id?: string
  empresa?: string
  grupo?: string
  anoBase: number
  nome: string
  cor: string
  premissas: CenarioPremissasPayload
}

function currentUserId(): string {
  return pb.authStore.record?.id || ''
}

export const cenariosPlanejamentoService = {
  /** Cenários do dono, escopados à empresa/grupo + ano-base da tela. */
  async getAll(options: {
    empresaId?: string
    grupoId?: string
    anoBase: number
  }): Promise<CenarioPlanejamentoRecord[]> {
    const filtros: string[] = [`ano_base = ${Math.trunc(options.anoBase)}`]
    // Grupo e empresa são mutuamente exclusivos: com grupo ativo os cenários
    // são do grupo (e a empresa fica vazia no registro), e vice-versa.
    if (options.grupoId) filtros.push(`grupo = '${options.grupoId}'`)
    else if (options.empresaId) filtros.push(`empresa = '${options.empresaId}' && grupo = ''`)
    return await pb.collection('cenarios_planejamento').getFullList<CenarioPlanejamentoRecord>({
      filter: filtros.join(' && '),
      sort: '-updated',
    })
  },

  async criar(input: Omit<SalvarCenarioInput, 'id'>): Promise<CenarioPlanejamentoRecord> {
    return await pb.collection('cenarios_planejamento').create<CenarioPlanejamentoRecord>({
      user: currentUserId(),
      empresa: input.empresa || '',
      grupo: input.grupo || '',
      ano_base: Math.trunc(input.anoBase),
      nome: input.nome.trim(),
      cor: input.cor,
      premissas: input.premissas,
    })
  },

  /** Edita nome/cor (e, opcionalmente, o conjunto de premissas salvo). */
  async atualizar(
    id: string,
    dados: Partial<Pick<SalvarCenarioInput, 'nome' | 'cor' | 'premissas'>>,
  ): Promise<CenarioPlanejamentoRecord> {
    return await pb.collection('cenarios_planejamento').update<CenarioPlanejamentoRecord>(id, {
      ...(dados.nome !== undefined ? { nome: dados.nome.trim() } : {}),
      ...(dados.cor !== undefined ? { cor: dados.cor } : {}),
      ...(dados.premissas !== undefined ? { premissas: dados.premissas } : {}),
    })
  },

  async excluir(id: string): Promise<void> {
    await pb.collection('cenarios_planejamento').delete(id)
  },
}
