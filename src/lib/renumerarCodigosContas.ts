/**
 * Renumera os codigos CO- das contas de UMA empresa, uma unica vez.
 *
 * Contexto (30/12/2026): um defeito no hook on_conta_create_codigo gravou
 * CO-1000 em todas as 214 contas da A C SEMENTE. O hook foi corrigido, mas os
 * registros existentes continuam com o codigo repetido — e o codigo e a chave
 * que a tela e os relatorios usam para identificar a conta.
 *
 * Regra de renumeracao: preserva a ordem em que as contas foram criadas
 * (created asc), que e a ordem em que o plano foi importado, e reatribui
 * CO-001, CO-002, ... CO-214. Grava tambem `sequencia`, que o hook novo usa
 * como piso do proximo numero.
 *
 * NAO e idempotente por natureza (renumera): rode uma vez. Para conferir sem
 * gravar, use dryRun = true.
 */
import pb from '@/lib/pocketbase/client'

export interface ResultadoRenumeracao {
  empresaId: string
  total: number
  renumerados: number
  jaCorretos: number
  erros: string[]
  amostra: Array<{ nome: string; de: string; para: string }>
}

export async function renumerarCodigosContas(
  empresaId: string,
  opcoes: { dryRun?: boolean; prefixo?: string } = {},
): Promise<ResultadoRenumeracao> {
  const { dryRun = false, prefixo = 'CO-' } = opcoes
  if (!empresaId) throw new Error('Empresa obrigatória para renumerar as contas.')

  const resultado: ResultadoRenumeracao = {
    empresaId,
    total: 0,
    renumerados: 0,
    jaCorretos: 0,
    erros: [],
    amostra: [],
  }

  // Todas as contas da empresa, na ordem de criação (ordem do plano importado).
  const todas = await pb.collection('contas').getFullList<Record<string, any>>({
    filter: `empresa = '${empresaId}'`,
    sort: 'created',
    fields: 'id,codigo,nome,created,sequencia',
  })

  resultado.total = todas.length

  let n = 0
  for (const conta of todas) {
    n += 1
    const novo = `${prefixo}${String(n).padStart(3, '0')}`
    const atual = String(conta.codigo || '')

    if (atual === novo && Number(conta.sequencia) === n) {
      resultado.jaCorretos++
      continue
    }

    if (resultado.amostra.length < 5) {
      resultado.amostra.push({ nome: String(conta.nome || ''), de: atual || '—', para: novo })
    }

    if (dryRun) {
      resultado.renumerados++
      continue
    }

    try {
      await pb.collection('contas').update(conta.id, { codigo: novo, sequencia: n })
      resultado.renumerados++
    } catch (e: any) {
      resultado.erros.push(`${conta.nome || conta.id}: ${e?.message || 'falha ao gravar'}`)
    }
  }

  return resultado
}
