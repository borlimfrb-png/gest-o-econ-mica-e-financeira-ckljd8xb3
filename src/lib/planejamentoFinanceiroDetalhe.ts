/**
 * Camada de detalhamento do Planejamento Financeiro 12 Meses:
 * CONTA A CONTA, DRE e FLUXO DE CAIXA.
 *
 * Regra central — projeção CONTA POR CONTA: cada conta COM lançamentos no
 * histórico do ano-base (mesma matriz oficial da DRE Gerencial,
 * calcularDreGerencialMatriz — mesmas regras de estorno, exclusões e plano
 * de contas) é projetada pela MÉDIA MENSAL DELA PRÓPRIA (meses com movimento;
 * mês vazio não puxa a média), aplicando as premissas do cenário ativo
 * conforme a natureza da conta:
 *  - Receita / Receita Financeira: média própria × fator de receita do mês
 *    (crescimento composto do cenário, incluindo overrides manuais);
 *  - Despesa Variável: média própria × fator de receita (no motor agregado as
 *    variáveis acompanham a receita projetada);
 *  - Despesa Fixa / Despesa Financeira: média própria × fator de despesa fixa
 *    do mês (reajuste composto do cenário, incluindo overrides);
 *  - Não classificadas: média própria mantida (sem natureza para aplicar
 *    premissa), em bloco próprio com aviso.
 *
 * Contas SEM lançamento no histórico não aparecem (a matriz oficial ignora
 * contas sem movimento no período). A soma das contas projetadas alimenta a
 * DRE projetada e o Fluxo de Caixa — fonte única: calcularDreProjecao e
 * calcularFluxoCaixaProjecao derivam SEMPRE do detalhe por conta.
 */

import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import {
  GRUPOS_DRE_ORDEM,
  TITULOS_GRUPOS_DRE,
  SINAL_MULTIPLICADOR_GRUPO,
  type ClassificacaoDre,
} from './dreGerencialTypes'
import {
  labelMes,
  type HistoricoAno,
  type PlanejamentoFinanceiroResultado,
} from './planejamentoFinanceiroCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Linha de uma conta projetada: histórico real + projeção 12 meses + total. */
export interface LinhaContaProjetada {
  contaId: string
  nome: string
  codigo?: string
  classificacao: ClassificacaoDre | 'NaoClassificado'
  centroNome?: string
  ordem?: number | null // ordem manual do DnD de /contas
  /** Valores REAIS por mês do ano-base (mesma classificação da DRE). */
  historicoPorMes: number[]
  historicoTotal: number
  valoresPorMes: number[] // projeção, índice 0..11 do ano da projeção
  total: number
}

export interface BlocoContaProjetada {
  classificacao: ClassificacaoDre | 'NaoClassificado'
  titulo: string
  /** +1 entrada / −1 saída (para a DRE exibir sinal e o fluxo separar). */
  sinal: number
  contas: LinhaContaProjetada[]
  valoresPorMes: number[] // total do bloco por mês (projeção)
  total: number
  historicoPorMes: number[] // total do bloco por mês (real do ano-base)
  historicoTotal: number
}

export interface DetalheContasResultado {
  anoBase: number
  anoProjecao: number
  blocos: BlocoContaProjetada[]
  /** Conferência: soma de todas as contas projetadas por mês. */
  conferenciaPorMes: number[]
}

/** Linha da DRE projetada (grupo ou linha de resultado). */
export interface LinhaDreProjecao {
  titulo: string
  sinal: number
  valoresPorMes: number[]
  total: number
  destaque: boolean
}

export interface DreProjecaoResultado {
  anoProjecao: number
  linhas: LinhaDreProjecao[] // grupos na ordem oficial
  resultado: LinhaDreProjecao // "= Resultado do mês"
  margemPctPorMes: Array<number | null>
  margemMediaPct: number | null
}

export interface FluxoCaixaMes {
  indice: number
  label: string
  entradas: number
  saidas: number
  /** entradas − saídas do mês. */
  saldoMes: number
  /** saldoMes acumulado a partir do saldo inicial de caixa. */
  saldoAcumulado: number
}

export interface FluxoCaixaProjecaoResultado {
  anoProjecao: number
  meses: FluxoCaixaMes[]
  entradasTotal: number
  saidasTotal: number
  saldoInicial: number
  saldoFinal: number
}

type MetaConta = Omit<
  LinhaContaProjetada,
  'historicoPorMes' | 'historicoTotal' | 'valoresPorMes' | 'total'
>

/**
 * Histórico REAL de cada conta com movimento no ano-base, na ordem oficial
 * (blocos da DRE → centro de custo → tipo de despesa → conta, ordem já
 * aplicada pela matriz). Mapa contaId → { meta, valores por mês (assinados) }.
 */
function coletarHistoricoContas(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
  anoBase: number,
): Map<string, { meta: MetaConta; porMes: number[] }> {
  const mesesAnoBase = Array.from({ length: 12 }, (_, i) => ({
    ano: anoBase,
    mes: i + 1,
    chave: `${anoBase}-${String(i + 1).padStart(2, '0')}`,
    rotuloCurto: labelMes(i),
    rotuloCompleto: '',
  }))
  const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAnoBase, planoContas, {
    tipoRelatorio: 'dre',
  })

  const mapa = new Map<string, { meta: MetaConta; porMes: number[] }>()
  const registrar = (
    classificacao: ClassificacaoDre | 'NaoClassificado',
    c: {
      id: string
      nome: string
      codigo?: string
      centroNome?: string
      ordem?: number | null
      valoresPorMes: Record<string, number>
    },
  ) => {
    let entry = mapa.get(c.id)
    if (!entry) {
      entry = {
        meta: {
          contaId: c.id,
          nome: c.nome,
          codigo: c.codigo,
          classificacao,
          centroNome: c.centroNome,
          ordem: c.ordem ?? null,
        },
        porMes: Array.from({ length: 12 }, () => 0),
      }
      mapa.set(c.id, entry)
    }
    for (let i = 0; i < 12; i += 1) {
      const chave = `${anoBase}-${String(i + 1).padStart(2, '0')}`
      entry.porMes[i] += c.valoresPorMes[chave] || 0
    }
  }

  for (const grupo of matriz.grupos) {
    for (const c of grupo.contas) registrar(grupo.classificacao, c)
  }
  for (const c of matriz.naoClassificados.contas) registrar('NaoClassificado', c)

  return mapa
}

/** Fator mensal do cenário ativo conforme a natureza do bloco. */
function fatorDoBloco(
  classificacao: ClassificacaoDre | 'NaoClassificado',
  i: number,
  fatorReceita: number[],
  fatorFixas: number[],
): number {
  if (classificacao === 'Despesa Fixa' || classificacao === 'Despesa Financeira') {
    return fatorFixas[i]
  }
  if (classificacao === 'NaoClassificado') return 1 // média mantida, sem premissa
  return fatorReceita[i] // Receita, Receita Financeira e Despesa Variável
}

/**
 * Detalha a projeção ativa CONTA A CONTA: cada conta com movimento no
 * histórico é projetada pela média mensal DELA PRÓPRIA com as premissas do
 * cenário ativo (fatores mensais derivados da projeção agregada — crescimento
 * de receita, reajuste de fixas e overrides manuais). Investimentos não têm
 * conta no plano de contas: ficam fora do detalhe por conta e aparecem apenas
 * na DRE e no Fluxo de Caixa.
 */
export function calcularDetalhePorConta(
  historico: HistoricoAno,
  projecao: PlanejamentoFinanceiroResultado,
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
): DetalheContasResultado {
  const historicoContas = coletarHistoricoContas(lancamentos, contas, planoContas, historico.ano)

  // Fatores mensais do cenário ativo (mesma base do motor agregado):
  // receita — média dos meses COM receita; fixas — média simples do ano.
  const mesesComReceita = historico.meses.filter((m) => m.receita > 0)
  const receitaBase =
    mesesComReceita.length > 0
      ? mesesComReceita.reduce((s, m) => s + m.receita, 0) / mesesComReceita.length
      : 0
  const fixasBase = historico.despesasFixasTotal / 12
  const fatorReceita = projecao.meses.map((m) => (receitaBase > 0 ? m.receita / receitaBase : 0))
  const fatorFixas = projecao.meses.map((m) => (fixasBase > 0 ? m.despesasFixas / fixasBase : 0))

  const linhas: LinhaContaProjetada[] = []
  for (const { meta, porMes } of historicoContas.values()) {
    // Média mensal da PRÓPRIA conta: meses com movimento (|valor| > 0);
    // mês sem lançamento não puxa a média. Base em valor absoluto (estornos
    // de um mês não anulam a base da projeção).
    const comMovimento = porMes.filter((v) => v !== 0)
    const base =
      comMovimento.length > 0
        ? comMovimento.reduce((s, v) => s + Math.abs(v), 0) / comMovimento.length
        : 0
    const valoresPorMes = Array.from({ length: 12 }, (_, i) => {
      const fator = fatorDoBloco(meta.classificacao, i, fatorReceita, fatorFixas)
      return base * fator
    })
    linhas.push({
      ...meta,
      historicoPorMes: [...porMes],
      historicoTotal: porMes.reduce((s, v) => s + v, 0),
      valoresPorMes,
      total: valoresPorMes.reduce((s, v) => s + v, 0),
    })
  }

  // Blocos na ordem oficial da DRE (mesma da tela irmã), com o título oficial.
  const blocos: BlocoContaProjetada[] = []
  const conferenciaPorMes = Array.from({ length: 12 }, () => 0)
  for (const clf of [...GRUPOS_DRE_ORDEM, 'NaoClassificado' as const]) {
    const contasDoBloco = linhas.filter((l) => l.classificacao === clf)
    if (contasDoBloco.length === 0) continue
    const valoresPorMes = Array.from({ length: 12 }, (_, i) =>
      contasDoBloco.reduce((s, l) => s + l.valoresPorMes[i], 0),
    )
    const historicoPorMes = Array.from({ length: 12 }, (_, i) =>
      contasDoBloco.reduce((s, l) => s + l.historicoPorMes[i], 0),
    )
    for (let i = 0; i < 12; i += 1) conferenciaPorMes[i] += valoresPorMes[i]
    blocos.push({
      classificacao: clf,
      titulo:
        clf === 'NaoClassificado'
          ? 'Não Classificados (requer classificação no plano de contas)'
          : TITULOS_GRUPOS_DRE[clf],
      sinal: clf === 'NaoClassificado' ? -1 : SINAL_MULTIPLICADOR_GRUPO[clf],
      contas: contasDoBloco,
      valoresPorMes,
      total: valoresPorMes.reduce((s, v) => s + v, 0),
      historicoPorMes,
      historicoTotal: historicoPorMes.reduce((s, v) => s + v, 0),
    })
  }

  return {
    anoBase: historico.ano,
    anoProjecao: projecao.anoProjecao,
    blocos,
    conferenciaPorMes,
  }
}

/**
 * DRE projetada: mesmas linhas/grupos da DRE Gerencial, com os valores da
 * SOMA das contas projetadas (fonte única). Resultado = receitas − despesas
 * − investimentos (o investimento não tem conta no plano de contas, mas é
 * despesa do planejamento e entra no resultado, igual à projeção agregada).
 */
export function calcularDreProjecao(
  detalhe: DetalheContasResultado,
  projecao: PlanejamentoFinanceiroResultado,
): DreProjecaoResultado {
  const linhas: LinhaDreProjecao[] = detalhe.blocos
    .filter((b) => b.classificacao !== 'NaoClassificado' && b.total !== 0)
    .map((b) => ({
      titulo: b.titulo,
      sinal: b.sinal,
      valoresPorMes: b.valoresPorMes,
      total: b.total,
      destaque: false,
    }))

  const resultadoPorMes = Array.from({ length: 12 }, (_, i) => {
    let soma = 0
    for (const l of linhas) soma += l.valoresPorMes[i] * l.sinal
    return soma - projecao.meses[i].investimentos
  })
  const resultado: LinhaDreProjecao = {
    titulo: '= Resultado projetado',
    sinal: 1,
    valoresPorMes: resultadoPorMes,
    total: resultadoPorMes.reduce((s, v) => s + v, 0),
    destaque: true,
  }

  const receitaPorMes =
    detalhe.blocos.find((b) => b.classificacao === 'Receita')?.valoresPorMes ??
    Array.from({ length: 12 }, () => 0)
  const margemPctPorMes = receitaPorMes.map((r, i) =>
    r > 0 ? (resultadoPorMes[i] / r) * 100 : null,
  )
  const receitaTotalAno = receitaPorMes.reduce((s, v) => s + v, 0)
  const margemMediaPct = receitaTotalAno > 0 ? (resultado.total / receitaTotalAno) * 100 : null

  return { anoProjecao: projecao.anoProjecao, linhas, resultado, margemPctPorMes, margemMediaPct }
}

/**
 * Fluxo de caixa projetado: entradas = grupos com sinal +1 (receitas),
 * saídas = grupos com sinal −1 (despesas) + investimentos da premissa.
 * Saldo acumulado começa no saldo inicial de caixa da projeção (o caixa
 * acumulado da visão Resumo = saldoInicial + resultado, mesma conta).
 */
export function calcularFluxoCaixaProjecao(
  detalhe: DetalheContasResultado,
  projecao: PlanejamentoFinanceiroResultado,
  saldoInicialCaixa: number,
): FluxoCaixaProjecaoResultado {
  const meses: FluxoCaixaMes[] = projecao.meses.map((m, i) => {
    let entradas = 0
    let saidas = 0
    for (const b of detalhe.blocos) {
      if (b.sinal > 0) entradas += b.valoresPorMes[i]
      else saidas += b.valoresPorMes[i]
    }
    saidas += m.investimentos
    const saldoMes = entradas - saidas
    return {
      indice: i,
      label: m.label,
      entradas,
      saidas,
      saldoMes,
      saldoAcumulado: 0,
    }
  })

  let acumulado = saldoInicialCaixa
  for (const m of meses) {
    acumulado += m.saldoMes
    m.saldoAcumulado = acumulado
  }

  return {
    anoProjecao: projecao.anoProjecao,
    meses,
    entradasTotal: meses.reduce((s, m) => s + m.entradas, 0),
    saidasTotal: meses.reduce((s, m) => s + m.saidas, 0),
    saldoInicial: saldoInicialCaixa,
    saldoFinal: acumulado,
  }
}
