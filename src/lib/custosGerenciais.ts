/**
 * Separação entre CUSTO (aquilo que o produto/serviço consome) e DESPESA
 * VARIÁVEL DE VENDA (comissão, frete de entrega, imposto sobre a venda).
 *
 * Por que isso existe (28/12/2026): no DRE Gerencial os dois caem no mesmo
 * grupo — "Despesa Variável" — porque a visão gerencial só precisa separar o
 * que varia do que é fixo. O Ponto de Equilíbrio, porém, precisa do custo
 * separado: quando o custo do produto é classificado como "Despesa Fixa" (o que
 * é comum em plano de contas importado), a margem de contribuição vira a
 * receita inteira e o ponto de equilíbrio perde o sentido.
 *
 * Aqui a separação é feita pelo NOME da conta — a mesma fonte que a heurística
 * de classificação já usa —, aplicada sobre o resultado da matriz oficial da
 * DRE Gerencial. Nada é recalculado: os valores vêm dos grupos que a tela já
 * mostra.
 */

/** Termos que identificam custo do produto/serviço (não despesa de venda). */
export const TERMOS_CUSTO = [
  'cmv',
  'cpv',
  'csv',
  'custo mercadoria',
  'custo das mercadorias',
  'custo do produto',
  'custo dos produtos',
  'custo do servico',
  'custo dos servicos',
  'custo de material',
  'materia prima',
  'materia-prima',
  'materias primas',
  'insumo',
  'embalag',
  'mercadoria vendida',
  'mercadorias vendidas',
  'custo variavel',
  'custos variaveis',
  'custo direto',
  'custos diretos',
]

/** Termos que identificam despesa variável de venda (não custo do produto). */
export const TERMOS_DESPESA_VARIAVEL = [
  'comiss',
  'frete',
  'imposto sobre venda',
  'impostos sobre vendas',
  'icms',
  'iss',
  'pis',
  'cofins',
  'simples nacional',
  'taxa cartao',
  'taxa de cartao',
  'taxa de maquina',
  'tributo sobre venda',
  'devolucao',
  'despesa variavel',
  'despesas variaveis',
]

/** Normaliza o nome da conta (sem acento, minúsculo) para casar com os termos. */
export function normalizarNome(texto: string): string {
  return (texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Classifica uma conta pelo nome: custo do produto ou despesa variável de venda. */
export function tipoDeCustoPeloNome(nome: string): 'custo' | 'despesa_variavel' | 'indefinido' {
  const texto = normalizarNome(nome)
  if (TERMOS_CUSTO.some((t) => texto.includes(t))) return 'custo'
  if (TERMOS_DESPESA_VARIAVEL.some((t) => texto.includes(t))) return 'despesa_variavel'
  return 'indefinido'
}

/**
 * Uma conta classificada como "Despesa Fixa" cujo nome é de custo (CMV, CPV,
 * insumo, matéria-prima, embalagem) é custo fora de lugar — o ponto de
 * equilíbrio a trata como custo variável.
 */
export function contaEhCustoForaDeLugar(nome: string): boolean {
  const texto = normalizarNome(nome)
  const ehCusto = TERMOS_CUSTO.some((t) => texto.includes(t))
  const ehDespesaVariavel = TERMOS_DESPESA_VARIAVEL.some((t) => texto.includes(t))
  return ehCusto && !ehDespesaVariavel
}
