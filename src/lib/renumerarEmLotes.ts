/**
 * Renumera os codigos CO- das contas de uma empresa em lotes, com pausa entre
 * eles, para nao estourar o limite de requisicoes do PocketBase.
 *
 * Contexto (30/12/2026): a primeira versao disparava 214 updates em sequencia
 * e o servidor respondeu 429 (Too Many Requests) depois do centesimo — 114
 * contas ficaram sem renumerar. Aqui cada conta e um update, mas a cada lote
 * de LOTE contas o processo espera PAUSA_MS, e um 429 nao aborta: a conta e
 * registrada como pendente e o processo continua. O resultado diz exatamente
 * quantas ficaram, para rodar de novo se precisar (a funcao e idempotente:
 * conta que ja esta com o codigo certo e pulada).
 */
import pb from '@/lib/pocketbase/client'

const LOTE = 40
const PAUSA_MS = 1500
const TENTATIVAS = 3

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ehRateLimit(e: any): boolean {
  return e?.status === 429 || e?.response?.status === 429 || e?.code === 429
}

export interface ResultadoLote {
  total: number
  renumerados: number
  jaCorretos: number
  pendentes: number
  erros: string[]
  amostra: Array<{ nome: string; de: string; para: string }>
}

/** Renumera em lotes com pausa; contas ja corretas sao puladas (idempotente). */
export async function renumerarEmLotes(
  empresaId: string,
  opcoes: { onProgresso?: (msg: string) => void } = {},
): Promise<ResultadoLote> {
  const { onProgresso } = opcoes
  if (!empresaId) throw new Error('Empresa obrigatória.')

  const todas = await pb.collection('contas').getFullList<Record<string, any>>({
    filter: `empresa = '${empresaId}'`,
    sort: 'created',
    fields: 'id,codigo,nome,sequencia',
  })

  const resultado: ResultadoLote = {
    total: todas.length,
    renumerados: 0,
    jaCorretos: 0,
    pendentes: 0,
    erros: [],
    amostra: [],
  }

  let processadosNoLote = 0

  for (let i = 0; i < todas.length; i++) {
    const conta = todas[i]
    const alvo = `CO-${String(i + 1).padStart(3, '0')}`
    const atual = String(conta.codigo || '')

    if (atual === alvo && Number(conta.sequencia) === i + 1) {
      resultado.jaCorretos++
      continue
    }

    if (resultado.amostra.length < 5) {
      resultado.amostra.push({ nome: String(conta.nome || ''), de: atual || '—', para: alvo })
    }

    let gravou = false
    for (let tentativa = 0; tentativa < TENTATIVAS && !gravou; tentativa++) {
      try {
        await pb.collection('contas').update(conta.id, { codigo: alvo, sequencia: i + 1 })
        gravou = true
      } catch (e: any) {
        if (ehRateLimit(e) && tentativa < TENTATIVAS - 1) {
          await esperar(1500 * (tentativa + 1))
          continue
        }
        resultado.erros.push(`${conta.nome || conta.id}: ${e?.message || 'falha'}`)
        break
      }
    }

    if (gravou) resultado.renumerados++
    else resultado.pendentes++

    processadosNoLote++
    if (processadosNoLote >= LOTE) {
      processadosNoLote = 0
      onProgresso?.(`${i + 1} de ${todas.length} contas…`)
      await esperar(PAUSA_MS)
    }
  }

  onProgresso?.('Concluído.')
  return resultado
}
