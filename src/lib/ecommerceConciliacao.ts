/**
 * Conciliação financeira de e-commerce (marketplaces).
 *
 * A ideia é a mesma de uma conciliação de repasses: para cada PEDIDO a empresa
 * sabe quanto deveria receber (valor pago pelo comprador menos o que o canal
 * reteve); para cada pedido existe um ou mais LANÇAMENTOS no extrato de
 * repasse, que é o que o canal efetivamente pagou. A conciliação compara os
 * dois e aponta a diferença.
 *
 * Funções puras — sem rede e sem banco — para poderem ser testadas.
 */

export interface PedidoConciliavel {
  id: string
  numero_pedido: string
  canal?: string
  data_pedido: string
  valor_total?: number
  comissao?: number
  taxa_frete?: number
  outras_taxas?: number
  imposto?: number
  status?: string
}

export interface RepasseConciliavel {
  id: string
  numero_pedido?: string
  canal?: string
  data: string
  tipo: string
  valor?: number
}

/** Quanto o pedido deveria render líquido para a empresa. */
export function valorEsperadoPedido(p: PedidoConciliavel): number {
  const total = Number(p.valor_total) || 0
  const descontos =
    (Number(p.comissao) || 0) +
    (Number(p.taxa_frete) || 0) +
    (Number(p.outras_taxas) || 0) +
    (Number(p.imposto) || 0)
  return arredondar(total - descontos)
}

export type StatusConciliacao = 'conciliado' | 'divergente' | 'sem_repasse' | 'cancelado'

export interface LinhaConciliacao {
  pedido: PedidoConciliavel
  esperado: number
  recebido: number
  diferenca: number
  status: StatusConciliacao
  qtdRepasses: number
}

export interface ResumoConciliacao {
  totalPedidos: number
  totalEsperado: number
  totalRecebido: number
  totalDiferenca: number
  conciliados: number
  divergentes: number
  semRepasse: number
  cancelados: number
  repassesOrfaos: RepasseConciliavel[]
  totalOrfaos: number
}

/** Tolerância em reais para considerar um pedido conciliado. */
export const TOLERANCIA_CONCILIACAO = 0.01

export function arredondar(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

/** Normaliza o número do pedido (remove espaços e caixa). */
export function normalizarNumeroPedido(numero: string | undefined): string {
  return String(numero || '')
    .trim()
    .toUpperCase()
}

/**
 * Concilia pedidos x lançamentos de repasse.
 * Um lançamento casa com o pedido pelo número (e pelo canal, quando ambos
 * informam o canal). Lançamentos sem pedido correspondente voltam como órfãos.
 */
export function conciliar(
  pedidos: PedidoConciliavel[],
  repasses: RepasseConciliavel[],
): { linhas: LinhaConciliacao[]; resumo: ResumoConciliacao } {
  // Agrupa repasses por número do pedido
  const porNumero = new Map<string, RepasseConciliavel[]>()
  for (const r of repasses) {
    const chave = normalizarNumeroPedido(r.numero_pedido)
    if (!chave) continue
    const lista = porNumero.get(chave) || []
    lista.push(r)
    porNumero.set(chave, lista)
  }

  const usados = new Set<string>()
  const linhas: LinhaConciliacao[] = []

  for (const p of pedidos) {
    const chave = normalizarNumeroPedido(p.numero_pedido)
    const doPedido = (porNumero.get(chave) || []).filter(
      (r) => !p.canal || !r.canal || r.canal === p.canal,
    )
    doPedido.forEach((r) => usados.add(r.id))

    const recebido = arredondar(doPedido.reduce((s, r) => s + (Number(r.valor) || 0), 0))
    const esperado = valorEsperadoPedido(p)
    const diferenca = arredondar(recebido - esperado)
    const cancelado = p.status === 'cancelado' || p.status === 'devolvido'

    let status: StatusConciliacao
    if (cancelado) status = 'cancelado'
    else if (doPedido.length === 0) status = 'sem_repasse'
    else if (Math.abs(diferenca) <= TOLERANCIA_CONCILIACAO) status = 'conciliado'
    else status = 'divergente'

    linhas.push({
      pedido: p,
      esperado,
      recebido,
      diferenca,
      status,
      qtdRepasses: doPedido.length,
    })
  }

  const repassesOrfaos = repasses.filter((r) => !usados.has(r.id))

  const resumo: ResumoConciliacao = {
    totalPedidos: linhas.length,
    totalEsperado: arredondar(linhas.reduce((s, l) => s + l.esperado, 0)),
    totalRecebido: arredondar(linhas.reduce((s, l) => s + l.recebido, 0)),
    totalDiferenca: arredondar(linhas.reduce((s, l) => s + l.diferenca, 0)),
    conciliados: linhas.filter((l) => l.status === 'conciliado').length,
    divergentes: linhas.filter((l) => l.status === 'divergente').length,
    semRepasse: linhas.filter((l) => l.status === 'sem_repasse').length,
    cancelados: linhas.filter((l) => l.status === 'cancelado').length,
    repassesOrfaos,
    totalOrfaos: arredondar(repassesOrfaos.reduce((s, r) => s + (Number(r.valor) || 0), 0)),
  }

  return { linhas, resumo }
}

/** Rótulo legível do status da conciliação. */
export function rotuloStatus(status: StatusConciliacao): string {
  switch (status) {
    case 'conciliado':
      return 'Conciliado'
    case 'divergente':
      return 'Divergente'
    case 'sem_repasse':
      return 'Sem repasse'
    case 'cancelado':
      return 'Cancelado / devolvido'
  }
}

/** Percentual de divergência sobre o esperado (0 quando não há base). */
export function percentualDivergencia(resumo: ResumoConciliacao): number {
  if (!resumo.totalEsperado) return 0
  return arredondar((resumo.totalDiferenca / resumo.totalEsperado) * 100)
}
