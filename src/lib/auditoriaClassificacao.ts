/**
 * Auditoria da classificação da DRE Gerencial.
 *
 * Por que existe (28/12/2026): a DRE Gerencial separa as contas em cinco grupos
 * — Receita, Despesa Variável, Despesa Fixa, Despesa Financeira e Receita
 * Financeira. Quem classifica erra por quatro motivos, e todos produzem números
 * errados em silêncio:
 *
 *  1. CUSTO NO LUGAR ERRADO — CMV, CPV, insumo, matéria-prima ou embalagem
 *     classificados como "Despesa Fixa". Efeito: a margem de contribuição vira a
 *     receita inteira, o ponto de equilíbrio sai igual ao custo fixo e a margem
 *     de segurança aparece sempre positiva.
 *
 *  2. DESPESA DE VENDA COMO CUSTO — comissão, frete e imposto sobre venda
 *     dentro do custo fixo. Efeito: o custo fixo fica maior e a margem menor do
 *     que deveria.
 *
 *  3. FINANCEIRA FORA DO GRUPO — juros, tarifa bancária e IOF classificados como
 *     Fixa ou Variável. Efeito: o EBIT sai errado (o juro deveria estar abaixo
 *     dele) e a cobertura de juros perde a base.
 *
 *  4. RECEITA FINANCEIRA FORA DO GRUPO — rendimento e juros ativos misturados
 *     com a receita operacional.
 *
 * A auditoria não altera nada: aponta a conta, o valor lançado no período, o
 * grupo atual e o sugerido, com o motivo escrito em linguagem de negócio. A
 * correção é feita em Plano de Contas, com o usuário vendo o que muda.
 */
import type { ContaRecord, ClassificacaoDre } from '@/types/finance'
import { normalizarNome, TERMOS_CUSTO, TERMOS_DESPESA_VARIAVEL } from './custosGerenciais'

/** Termos de despesa financeira (deveriam estar no grupo Despesa Financeira). */
const TERMOS_FINANCEIRA = [
  'juros',
  'tarifa bancaria',
  'tarifas bancarias',
  'taxa bancaria',
  'taxas bancarias',
  'despesa bancaria',
  'despesas bancarias',
  'iof',
  'emprestimo',
  'financiamento',
  'encargo',
  'encargos',
  'mora',
  'multa bancaria',
  'variacao cambial passiva',
]

/** Termos de receita financeira (deveriam estar no grupo Receita Financeira). */
const TERMOS_RECEITA_FINANCEIRA = [
  'rendimento',
  'aplicacao financeira',
  'aplicacoes financeiras',
  'juros ativos',
  'juros recebidos',
  'desconto obtido',
  'descontos obtidos',
  'variacao cambial ativa',
  'receita financeira',
  'receitas financeiras',
]

export type TipoProblema =
  | 'custo_como_fixa'
  | 'despesa_venda_como_custo'
  | 'financeira_fora_do_grupo'
  | 'receita_financeira_fora_do_grupo'
  | 'receita_em_grupo_de_despesa'

export interface AchadoClassificacao {
  contaId: string
  nome: string
  codigo?: string
  classificacaoAtual: ClassificacaoDre | null
  classificacaoSugerida: ClassificacaoDre
  tipo: TipoProblema
  /** Por que isso importa, em linguagem de negócio. */
  motivo: string
  /** Valor absoluto lançado no período auditado (0 quando não há lançamento). */
  valorNoPeriodo: number
  /** Telas cujo número muda ao corrigir. */
  telasAfetadas: string[]
}

export interface ResultadoAuditoria {
  achados: AchadoClassificacao[]
  /** Soma do valor absoluto dos problemas (para dimensionar o tamanho do erro). */
  valorTotalAfetado: number
  /** Contas examinadas. */
  contasExaminadas: number
  temProblema: boolean
}

function ehCusto(nome: string): boolean {
  const texto = normalizarNome(nome)
  return TERMOS_CUSTO.some((t) => texto.includes(t))
}

function ehDespesaVenda(nome: string): boolean {
  const texto = normalizarNome(nome)
  return TERMOS_DESPESA_VARIAVEL.some((t) => texto.includes(t))
}

function ehFinanceira(nome: string): boolean {
  const texto = normalizarNome(nome)
  return TERMOS_FINANCEIRA.some((t) => texto.includes(t))
}

function ehReceitaFinanceira(nome: string): boolean {
  const texto = normalizarNome(nome)
  return TERMOS_RECEITA_FINANCEIRA.some((t) => texto.includes(t))
}

/** Classifica o que a conta deveria ser, só pelo nome. Null = nada a apontar. */
export function sugestaoPeloNome(nome: string): ClassificacaoDre | null {
  if (ehReceitaFinanceira(nome)) return 'Receita Financeira'
  if (ehFinanceira(nome)) return 'Despesa Financeira'
  if (ehCusto(nome) || ehDespesaVenda(nome)) return 'Despesa Variável'
  return null
}

/**
 * Audita a classificação das contas.
 *
 * `valoresPorConta` é o valor absoluto lançado no período, por id de conta, para
 * dimensionar o impacto. Pode vir vazio: a auditoria continua útil, apontando o
 * que está classificado errado mesmo sem lançamento no período.
 */
export function auditarClassificacaoDre(
  contas: ContaRecord[],
  valoresPorConta?: Record<string, number>,
): ResultadoAuditoria {
  const achados: AchadoClassificacao[] = []
  const valor = (id: string) => Math.abs(Number(valoresPorConta?.[id]) || 0)

  for (const conta of contas) {
    const nome = conta.nome || ''
    const atual = conta.classificacao_dre || null

    // Só contas de resultado entram na DRE.
    const tipo = (conta.tipo || '').trim()
    if (tipo && tipo !== 'Receita' && tipo !== 'Despesa') continue

    // Não mexe no que o usuário escondeu dos relatórios de propósito.
    if (conta.nao_exibir_em_nada) continue

    const base = {
      contaId: conta.id,
      nome,
      codigo: conta.codigo,
      classificacaoAtual: atual,
      valorNoPeriodo: valor(conta.id),
    }

    // 1. Custo classificado como Fixa (ou sem classificação, que cai na Fixa).
    if (ehCusto(nome) && !ehDespesaVenda(nome) && (atual === 'Despesa Fixa' || atual === null)) {
      achados.push({
        ...base,
        classificacaoSugerida: 'Despesa Variável',
        tipo: 'custo_como_fixa',
        motivo:
          'É custo do produto (CMV/insumo) e está como despesa fixa: infla a margem de contribuição e faz o ponto de equilíbrio perder o sentido.',
        telasAfetadas: ['Ponto de Equilíbrio', 'Margem de Contribuição', 'Despesas Variáveis'],
      })
      continue
    }

    // 2. Despesa de venda classificada como Fixa.
    if (ehDespesaVenda(nome) && atual === 'Despesa Fixa') {
      achados.push({
        ...base,
        classificacaoSugerida: 'Despesa Variável',
        tipo: 'despesa_venda_como_custo',
        motivo:
          'É despesa que varia com a venda (comissão, frete, tributo) e está como fixa: o custo fixo fica maior e a margem de contribuição menor do que deveria.',
        telasAfetadas: ['Ponto de Equilíbrio', 'Margem de Contribuição', 'Despesas Variáveis'],
      })
      continue
    }

    // 3. Receita financeira fora do grupo dela — checada ANTES da despesa
    // financeira de propósito: "Juros sobre Aplicação Financeira" e "Juros
    // Recebidos" contêm o termo "juros" (despesa) mas são RECEITA. Sem esta
    // ordem o auditor mandava trocar receita por despesa, invertendo o sinal
    // do resultado financeiro. (Corrigido em 28/12/2026.)
    if (ehReceitaFinanceira(nome) && atual !== null && atual !== 'Receita Financeira') {
      achados.push({
        ...base,
        classificacaoSugerida: 'Receita Financeira',
        tipo: 'receita_financeira_fora_do_grupo',
        motivo:
          'É rendimento/receita financeira e está em outro grupo: o resultado financeiro fica misturado com a operação.',
        telasAfetadas: ['DRE Gerencial', 'Indicadores Econômicos'],
      })
      continue
    }

    // 4. Despesa financeira fora do grupo dela. Só aponta se NÃO for receita
    // financeira — a checagem acima já tratou esse caso.
    if (
      ehFinanceira(nome) &&
      !ehReceitaFinanceira(nome) &&
      atual !== null &&
      atual !== 'Despesa Financeira'
    ) {
      achados.push({
        ...base,
        classificacaoSugerida: 'Despesa Financeira',
        tipo: 'financeira_fora_do_grupo',
        motivo:
          'É despesa financeira (juro, tarifa, IOF) e está em outro grupo: o EBIT sai errado e a cobertura de juros perde a base.',
        telasAfetadas: ['Cobertura de Juros (EVA)', 'DRE Gerencial', 'Indicadores Econômicos'],
      })
      continue
    }

    // 5. Conta de receita somando em grupo de despesa.
    if (
      tipo === 'Receita' &&
      atual !== null &&
      atual !== 'Receita' &&
      atual !== 'Receita Financeira'
    ) {
      achados.push({
        ...base,
        classificacaoSugerida: ehReceitaFinanceira(nome) ? 'Receita Financeira' : 'Receita',
        tipo: 'receita_em_grupo_de_despesa',
        motivo: 'A conta é de receita mas está somando em grupo de despesa: reduz o resultado.',
        telasAfetadas: ['DRE Gerencial', 'Margem de Contribuição'],
      })
    }
  }

  // Maior impacto primeiro: é a ordem em que vale corrigir.
  achados.sort((a, b) => b.valorNoPeriodo - a.valorNoPeriodo)

  return {
    achados,
    valorTotalAfetado: achados.reduce((s, a) => s + a.valorNoPeriodo, 0),
    contasExaminadas: contas.length,
    temProblema: achados.length > 0,
  }
}

/** Rótulo curto do tipo de problema, para badge na tela. */
export const ROTULO_PROBLEMA: Record<TipoProblema, string> = {
  custo_como_fixa: 'Custo como despesa fixa',
  despesa_venda_como_custo: 'Despesa de venda como fixa',
  financeira_fora_do_grupo: 'Financeira fora do grupo',
  receita_financeira_fora_do_grupo: 'Receita financeira fora do grupo',
  receita_em_grupo_de_despesa: 'Receita em grupo de despesa',
}
