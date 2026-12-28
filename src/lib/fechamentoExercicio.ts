/**
 * Fechamento do exercício por duas fontes.
 *
 * Problema que este módulo resolve (28/12/2026): a tela de Indicadores
 * Econômicos Avançados só exibia números quando existia um registro manual em
 * `balancos` e em `dre` para o ano escolhido. Quem trabalha com a DRE Gerencial
 * (que é montada dos lançamentos) e com o Financeiro (títulos e baixas) via o
 * ano em curso vazio: nada de balanço cadastrado, nada de DRE cadastrada.
 *
 * Aqui o exercício é fechado a partir das fontes que o sistema já alimenta:
 *
 *   DRE      <- lançamentos (mesma regra da DRE Gerencial: classificação da
 *               conta, heurística quando o campo está vazio, estorno ignorado
 *               e contas marcadas para não aparecer).
 *   BALANÇO  <- lançamentos por conta + títulos em aberto (a pagar/receber) +
 *               saldo de estoque + base de caixa, com PL derivado.
 *
 * O registro manual em `balancos`/`dre` continua tendo prioridade: é o dado
 * fechado e revisado. O derivado é o plano B, e a tela sempre diz de onde veio
 * cada número.
 *
 * Sem campos novos no banco. Usa apenas o que já existe.
 */
import type {
  BalancoRecord,
  ContaRecord,
  DreRecord,
  LancamentoRecord,
  PlanoContaRecord,
} from '@/types/finance'
import type { DreMatrizResultado } from './dreGerencialTypes'
import { gerarListaMeses } from './dreGerencialTypes'
import { calcularDreGerencialMatriz } from './dreGerencialCalculo'

/** Origem de um valor: registro manual fechado ou derivado das fontes operacionais. */
export type OrigemDemonstrativo = 'manual' | 'derivado'

export interface DreDerivada {
  dre: Partial<DreRecord>
  /** Contas que entraram em "Não Classificados" — sinal de plano de contas a ajustar. */
  naoClassificados: number
  /** Quantidade de lançamentos usados no período. */
  lancamentos: number
}

export interface BalancoDerivado {
  balanco: Partial<BalancoRecord>
  /** De onde veio cada bloco, para a tela poder explicar. */
  fontes: {
    contas: boolean
    estoque: boolean
    titulos: boolean
    caixa: number
    plDerivado: boolean
  }
}

/** Título em aberto usado no balanço derivado. */
export interface TituloAberto {
  valor: number
  vencimento?: string
  data_emissao?: string
  /** Total já baixado, quando disponível. */
  baixado?: number
}

export interface EntradaDerivacaoBalanco {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  ano: number
  /** Data de corte (ISO). Padrão: 31/12 do ano. */
  ateData?: string
  /** Títulos a receber em aberto (saldo devedor de cliente). */
  titulosReceber?: TituloAberto[]
  /** Títulos a pagar em aberto (saldo credor de fornecedor). */
  titulosPagar?: TituloAberto[]
  /** Valor do estoque final (quantidade × custo). */
  valorEstoqueFinal?: number | null
  /** Base de caixa quando não há conta de caixa com saldo: saldo inicial do ano. */
  caixaBase?: number
}

export interface EntradaDerivacaoDre {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  ano: number
}

const fimDoAno = (ano: number) => `${ano}-12-31`

/**
 * Classifica as contas em grupos do balanço a partir do campo `grupo` e, na
 * falta dele, do código hierárquico (1 = ativo, 2 = passivo, 3 = PL).
 * Devolve null para contas de resultado (receita/despesa), que não vão ao
 * balanço.
 */
export function grupoBalancoDaConta(
  conta: ContaRecord,
):
  | 'ativo_circulante'
  | 'ativo_nao_circulante'
  | 'passivo_circulante'
  | 'passivo_nao_circulante'
  | 'pl'
  | null {
  const tipo = (conta.tipo || '').trim()
  if (tipo === 'Receita' || tipo === 'Despesa') return null

  const texto = `${conta.grupo || ''} ${conta.nome || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const codigo = (conta.codigo || '').trim()
  const raiz = codigo ? codigo.split(/[.\-/]/)[0] : ''

  const ehPl = tipo === 'Patrimônio Líquido' || tipo === 'Patrimonio Liquido' || raiz === '3'
  if (ehPl) return 'pl'

  const ehPassivo = tipo === 'Passivo' || raiz === '2'

  // Circulante x não circulante: pelo segundo segmento do código ou pelo texto.
  const naoCirculante =
    /nao circulante|realizavel a longo|exigivel a longo|longo prazo/.test(texto) ||
    /^[12]\.2/.test(codigo)

  if (ehPassivo) return naoCirculante ? 'passivo_nao_circulante' : 'passivo_circulante'
  if (tipo === 'Ativo' || raiz === '1') {
    return naoCirculante ? 'ativo_nao_circulante' : 'ativo_circulante'
  }
  return null
}

/**
 * Saldo de uma conta a partir dos lançamentos, com a natureza da conta:
 * ativo é devedor (soma positiva), passivo e PL são credores (soma negativa,
 * saldo é o módulo).
 */
export function saldoContaContabil(
  lancamentos: LancamentoRecord[],
  conta: ContaRecord | null,
): number {
  let soma = 0
  for (const l of lancamentos) {
    if (l.estornado) continue
    soma += Number(l.valor) || 0
  }
  const tipo = (conta?.tipo || '').trim()
  const credora =
    tipo === 'Passivo' || tipo === 'Patrimônio Líquido' || tipo === 'Patrimonio Liquido'
  return credora ? Math.abs(soma) : soma
}

/** Índice rápido de conta por id. */
function indexarContas(contas: ContaRecord[]): Map<string, ContaRecord> {
  const m = new Map<string, ContaRecord>()
  for (const c of contas) m.set(c.id, c)
  return m
}

/**
 * Resolve a conta contábil de um lançamento seguindo a mesma ordem da DRE
 * Gerencial (expand, plano de contas, campos legados).
 */
export function contaDoLancamento(
  l: LancamentoRecord,
  planoMap: Map<string, PlanoContaRecord>,
  contaMap: Map<string, ContaRecord>,
): ContaRecord | null {
  const exp = l.expand?.plano_conta
  if (exp?.expand?.conta?.id) return exp.expand.conta as ContaRecord
  const plano = l.plano_conta ? planoMap.get(l.plano_conta) : undefined
  if (plano?.expand?.conta?.id) return plano.expand.conta as ContaRecord
  if (plano?.conta && contaMap.has(plano.conta)) return contaMap.get(plano.conta) || null
  if (exp?.conta && contaMap.has(exp.conta)) return contaMap.get(exp.conta) || null
  return null
}

// --------------------------------------------------------------------- DRE
/**
 * Monta um DRE no formato do registro `dre` a partir dos lançamentos do ano.
 * Usa exatamente a regra da DRE Gerencial para classificar cada conta, de modo
 * que a DRE derivada e a tela gerencial nunca discordem.
 */
export function derivarDreDoAno(input: EntradaDerivacaoDre): DreDerivada {
  const { lancamentos, contas, planoContas, ano } = input
  const meses = gerarListaMeses(ano, 1, 12)
  const matriz: DreMatrizResultado = calcularDreGerencialMatriz(
    lancamentos,
    contas,
    meses,
    planoContas,
  )

  const total = (clf: string) =>
    matriz.grupos.find((g) => g.classificacao === clf)?.totalPeriodo || 0

  // A matriz guarda o valor lançado em cada grupo; o resultado é
  // Receitas - Variáveis - Fixas - Financeiras + Receitas Financeiras,
  // a mesma conta que a DRE Gerencial exibe.
  const receita = Math.abs(total('Receita'))
  const despesaVariavel = Math.abs(total('Despesa Variável'))
  const despesaFixa = Math.abs(total('Despesa Fixa'))
  const despesaFinanceira = Math.abs(total('Despesa Financeira'))
  const receitaFinanceira = Math.abs(total('Receita Financeira'))

  const dre: Partial<DreRecord> = {
    ano,
    mes: 12,
    // O lançamento não separa dedução: a receita lançada é a líquida para
    // efeito de gestão. receita_bruta = receita e deduções = 0.
    receita_bruta: receita,
    deducoes_receita: 0,
    custo_mercadorias: despesaVariavel,
    despesas_operacionais: despesaFixa,
    despesas_financeiras: despesaFinanceira,
    outras_receitas_despesas: receitaFinanceira,
    imposto_renda: 0,
  }

  const lancamentosValidos = lancamentos.filter((l) => !l.estornado && l.data).length

  return {
    dre,
    naoClassificados: Math.abs(matriz.naoClassificados.totalPeriodo),
    lancamentos: lancamentosValidos,
  }
}

// ----------------------------------------------------------------- BALANÇO
/**
 * Monta os blocos de balanço do fim do exercício.
 *
 * - Contas patrimoniais (ativo/passivo/PL) vêm do saldo dos lançamentos.
 * - Contas a receber e a pagar em aberto entram somadas quando existirem, porque
 *   o Financeiro (títulos) é a fonte do valor a receber/pagar do período.
 * - Estoques entram pelo saldo físico × custo, que é o valor que existe quando
 *   não há balanço fechado.
 * - O caixa nunca fica negativo: sem conta de caixa com saldo, usa a base
 *   informada (saldo inicial do ano).
 */
export function derivarBalancoDoAno(input: EntradaDerivacaoBalanco): BalancoDerivado {
  const { lancamentos, contas, planoContas, ano } = input
  const ate = input.ateData || fimDoAno(ano)
  const contaMap = indexarContas(contas)
  const planoMap = new Map<string, PlanoContaRecord>()
  for (const p of planoContas || []) planoMap.set(p.id, p)

  // Filtra o período (inclusive) e ignora estornos.
  const doPeriodo = lancamentos.filter((l) => {
    if (l.estornado || !l.data) return false
    return l.data.slice(0, 10) <= ate
  })

  const porConta = new Map<string, LancamentoRecord[]>()
  for (const l of doPeriodo) {
    const conta = contaDoLancamento(l, planoMap, contaMap)
    if (!conta) continue
    const lista = porConta.get(conta.id) || []
    lista.push(l)
    porConta.set(conta.id, lista)
  }

  const zerado: Partial<BalancoRecord> = {
    ano,
    mes: 12,
    caixa_equivalentes: 0,
    aplicacoes_financeiras: 0,
    contas_receber: 0,
    estoques: 0,
    impostos_recuperar: 0,
    outros_ativo_circulante: 0,
    realizavel_longo_prazo: 0,
    investimentos: 0,
    imobilizado: 0,
    intangivel: 0,
    fornecedores: 0,
    emprestimos_curto_prazo: 0,
    obrigacoes_trabalhistas: 0,
    obrigacoes_tributarias: 0,
    outros_passivo_circulante: 0,
    emprestimos_longo_prazo: 0,
    outras_obrigacoes_longo_prazo: 0,
    capital_social: 0,
    reservas_lucros: 0,
    lucros_acumulados: 0,
  }

  let usouContas = false
  for (const [contaId, lista] of porConta.entries()) {
    const conta = contaMap.get(contaId)
    if (!conta) continue
    const grupo = grupoBalancoDaConta(conta)
    if (!grupo) continue
    const saldo = saldoContaContabil(lista, conta)
    if (!Number.isFinite(saldo) || saldo === 0) continue
    usouContas = true

    const nome = (conta.nome || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    if (grupo === 'ativo_circulante') {
      if (/caixa|banco|disponib/.test(nome)) zerado.caixa_equivalentes! += saldo
      else if (/aplicac/.test(nome)) zerado.aplicacoes_financeiras! += saldo
      else if (/receber|clientes|duplicat/.test(nome)) zerado.contas_receber! += saldo
      else if (/estoqu/.test(nome)) zerado.estoques! += saldo
      else if (/tribut|imposto|icms|pis|cofins|irpj|csll/.test(nome))
        zerado.impostos_recuperar! += saldo
      else zerado.outros_ativo_circulante! += saldo
    } else if (grupo === 'ativo_nao_circulante') {
      if (/realizavel|longo prazo/.test(nome)) zerado.realizavel_longo_prazo! += saldo
      else if (/investiment|participac/.test(nome)) zerado.investimentos! += saldo
      else if (/imobiliz|maquina|veiculo|imovel|terreno|moveis|equipament/.test(nome))
        zerado.imobilizado! += saldo
      else if (/intang|software|marca|patente/.test(nome)) zerado.intangivel! += saldo
      else zerado.outros_ativo_circulante! += saldo
    } else if (grupo === 'passivo_circulante') {
      if (/fornecedor/.test(nome)) zerado.fornecedores! += saldo
      else if (/emprestimo|financiament|banco/.test(nome)) zerado.emprestimos_curto_prazo! += saldo
      else if (/salario|folha|trabalh|inss|fgts/.test(nome))
        zerado.obrigacoes_trabalhistas! += saldo
      else if (/tribut|imposto|icms|pis|cofins|irpj|csll/.test(nome))
        zerado.obrigacoes_tributarias! += saldo
      else zerado.outros_passivo_circulante! += saldo
    } else if (grupo === 'passivo_nao_circulante') {
      if (/emprestimo|financiament/.test(nome)) zerado.emprestimos_longo_prazo! += saldo
      else zerado.outras_obrigacoes_longo_prazo! += saldo
    } else {
      // PL
      if (/capital/.test(nome)) zerado.capital_social! += saldo
      else if (/reserva/.test(nome)) zerado.reservas_lucros! += saldo
      else zerado.lucros_acumulados! += saldo
    }
  }

  // Títulos em aberto: somam quando existirem, porque o Financeiro é fonte
  // independente do razão contábil.
  const somaAberto = (lista?: TituloAberto[]) =>
    (lista || []).reduce(
      (s, t) => s + Math.max(0, (Number(t.valor) || 0) - (Number(t.baixado) || 0)),
      0,
    )

  const receberAberto = somaAberto(input.titulosReceber)
  const pagarAberto = somaAberto(input.titulosPagar)
  const usouTitulos = receberAberto > 0 || pagarAberto > 0
  if (receberAberto > 0) zerado.contas_receber! += receberAberto
  if (pagarAberto > 0) zerado.fornecedores! += pagarAberto

  // Estoque pelo saldo físico × custo, quando o razão não trouxe estoque.
  const estoque = Number(input.valorEstoqueFinal) || 0
  const usouEstoque = estoque > 0 && (zerado.estoques || 0) <= 0
  if (usouEstoque) zerado.estoques = estoque

  // Caixa: nunca negativo e nunca zero quando há base informada.
  const caixaBase = Math.max(0, Number(input.caixaBase) || 0)
  if ((zerado.caixa_equivalentes || 0) <= 0 && caixaBase > 0) {
    zerado.caixa_equivalentes = caixaBase
  }

  // PL derivado quando as contas de PL não têm saldo: PL = Ativo - Passivo.
  const ativo =
    (zerado.caixa_equivalentes || 0) +
    (zerado.aplicacoes_financeiras || 0) +
    (zerado.contas_receber || 0) +
    (zerado.estoques || 0) +
    (zerado.impostos_recuperar || 0) +
    (zerado.outros_ativo_circulante || 0) +
    (zerado.realizavel_longo_prazo || 0) +
    (zerado.investimentos || 0) +
    (zerado.imobilizado || 0) +
    (zerado.intangivel || 0)
  const passivo =
    (zerado.fornecedores || 0) +
    (zerado.emprestimos_curto_prazo || 0) +
    (zerado.obrigacoes_trabalhistas || 0) +
    (zerado.obrigacoes_tributarias || 0) +
    (zerado.outros_passivo_circulante || 0) +
    (zerado.emprestimos_longo_prazo || 0) +
    (zerado.outras_obrigacoes_longo_prazo || 0)
  const plContas =
    (zerado.capital_social || 0) + (zerado.reservas_lucros || 0) + (zerado.lucros_acumulados || 0)
  const plDerivado = plContas <= 0 && ativo - passivo !== 0
  if (plDerivado) {
    zerado.lucros_acumulados = ativo - passivo
  }

  return {
    balanco: zerado,
    fontes: {
      contas: usouContas,
      estoque: usouEstoque,
      titulos: usouTitulos,
      caixa: caixaBase,
      plDerivado,
    },
  }
}

/**
 * Escolhe o melhor fechamento do ano: registro manual (preferido) ou derivado.
 * Devolve sempre o registro escolhido e a origem, para a tela declarar.
 */
export function escolherDemonstrativo<T>(
  manual: T | null | undefined,
  derivado: T | null | undefined,
): { valor: T | null; origem: OrigemDemonstrativo | null } {
  if (manual) return { valor: manual, origem: 'manual' }
  if (derivado) return { valor: derivado, origem: 'derivado' }
  return { valor: null, origem: null }
}
