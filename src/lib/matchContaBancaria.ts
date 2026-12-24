/**
 * Casamento entre o banco emissor do boleto e as contas bancárias cadastradas
 * (coleção contas_bancarias) — para pré-selecionar a conta do mesmo banco no
 * título financeiro ao aplicar o boleto lido no leitor.
 */
import { bancoDoBoleto } from './bancoBoleto'

/** Campos usados da conta bancária (registro PocketBase). */
export interface ContaBancariaLike {
  id: string
  apelido?: string
  banco?: string
  tipo?: string
  ativo?: boolean
  [k: string]: unknown
}

export interface MatchContaBancaria {
  /** Conta pré-selecionada (primeira do banco), ou null. */
  conta: ContaBancariaLike | null
  /** Código FEBRABAN lido do boleto (null em arrecadação). */
  bancoCodigo: string | null
  /** Nome do banco pela tabela FEBRABAN, se conhecido. */
  bancoNome: string | null
  /** true = boleto de arrecadação (concessionária) — não há banco emissor. */
  arrecadacao: boolean
}

/**
 * Normaliza o nome do banco da conta para comparação com o nome FEBRABAN:
 * minúsculas, sem acentos, sem "banco"/"bco." e pontuação.
 */
export function normalizarNomeBanco(nome: string): string {
  return (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(banco|bco|banc)\b\.?/g, '')
    .replace(/\b(s\.?a\.?|ltda\.?|de|do|da|dos|das|e)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Encontra a conta bancária do banco emissor do boleto.
 * Estratégia: código FEBRABAN → nome normalizado da tabela → iguala ao
 * `banco` da conta (texto, comparado por código ou nome normalizado).
 */
export function encontrarContaDoBanco(
  linhaOuBarcode: string,
  contas: ContaBancariaLike[],
): MatchContaBancaria {
  const vazio: MatchContaBancaria = {
    conta: null,
    bancoCodigo: null,
    bancoNome: null,
    arrecadacao: false,
  }
  const banco = bancoDoBoleto(linhaOuBarcode)
  if (!banco || banco.arrecadacao) {
    return { ...vazio, arrecadacao: !!banco?.arrecadacao }
  }

  const codigo = banco.codigo
  const nomeTabela = banco.nome
  const alvoNormalizado = nomeTabela ? normalizarNomeBanco(nomeTabela) : null

  const ativas = contas.filter((c) => c.ativo !== false)

  // 1) conta.banco contém o código de 3 dígitos do emissor
  let conta = ativas.find((c) => {
    const b = String(c.banco ?? '').trim()
    return !!b && b === codigo
  })
  if (conta) return { conta, bancoCodigo: codigo, bancoNome: nomeTabela, arrecadacao: false }

  // 2) conta.banco começa com o código (ex.: "237 - Bradesco")
  conta = ativas.find((c) => {
    const b = String(c.banco ?? '').trim()
    return !!b && b.replace(/[^0-9]/g, '').slice(0, 3) === codigo
  })
  if (conta) return { conta, bancoCodigo: codigo, bancoNome: nomeTabela, arrecadacao: false }

  // 3) nome do banco da conta igual ao nome FEBRABAN (normalizado)
  if (alvoNormalizado) {
    conta = ativas.find((c) => {
      const b = normalizarNomeBanco(String(c.banco ?? ''))
      return !!b && b === alvoNormalizado
    })
    if (conta) return { conta, bancoCodigo: codigo, bancoNome: nomeTabela, arrecadacao: false }

    // 4) nome do banco da conta contém o nome FEBRABAN (ou vice-versa)
    conta = ativas.find((c) => {
      const b = normalizarNomeBanco(String(c.banco ?? ''))
      if (!b) return false
      return b.includes(alvoNormalizado) || alvoNormalizado.includes(b)
    })
    if (conta) return { conta, bancoCodigo: codigo, bancoNome: nomeTabela, arrecadacao: false }
  }

  return { conta: null, bancoCodigo: codigo, bancoNome: nomeTabela, arrecadacao: false }
}
