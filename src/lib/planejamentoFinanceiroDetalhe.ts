/**
 * Camada de detalhamento do Planejamento Financeiro 12 Meses:
 * CONTA A CONTA, DRE e FLUXO DE CAIXA — camada NOVA por cima do motor
 * existente (planejamentoFinanceiroCalculo), sem alterar qualquer valor
 * da projeção agregada.
 *
 * Regra central: a projeção agregada do cenário ativo (receita, fixas,
 * variáveis por mês) é distribuída ENTRE AS CONTAS na proporção do
 * histórico real de cada conta (matriz oficial da DRE Gerencial,
 * calcularDreGerencialMatriz — mesma classificação de receita/fixas/
 * variáveis do histórico). A conta sem histórico de seu grupo fica
 * fora do rateio (proporção zero); se o grupo inteiro não tem
 * histórico, o grupo inteiro fica sem detalhe por conta.
 *
 * DRE projetada: mesma estrutura de grupos da DRE Gerencial
 * (GRUPOS_DRE_ORDEM), com contas não classificadas em bloco próprio.
 * Fluxo de caixa: entradas = receitas projetadas (grupos com sinal +1),
 * saídas = despesas e investimentos (sinal −1 + investimentos da
 * premissa), saldo do mês = entradas − saídas, acumulado inicia no
 * saldo inicial de caixa (mesma base da projeção).
 */

import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import {
  GRUPOS_DRE_ORDEM,
  TITULOS_GRUPOS_DRE,
  SINAL_MULTIPLICADOR_GRUPO,
  compararContasDre,
  type ClassificacaoDre,
} from './dreGerencialTypes'
import {
  labelMes,
  type HistoricoAno,
  type PlanejamentoFinanceiroResultado,
} from './planejamentoFinanceiroCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Linha de uma conta projetada: 12 meses + total do ano. */
export interface LinhaContaProjetada {
  contaId: string
  nome: string
  codigo?: string
  classificacao: ClassificacaoDre | 'NaoClassificado'
  centroNome?: string
  ordem?: number | null // ordem manual do DnD de /contas
  valoresPorMes: number[] // índice 0..11 do ano da projeção
  total: number
}

export interface BlocoContaProjetada {
  classificacao: ClassificacaoDre | 'NaoClassificado'
  titulo: string
  /** +1 entrada / −1 saída (para a DRE exibir sinal e o fluxo separar). */
  sinal: number
  contas: LinhaContaProjetada[]
  valoresPorMes: number[] // total do bloco por mês
  total: number
}

export interface DetalheContasResultado {
  anoProjecao: number
  blocos: BlocoContaProjetada[]
  /** Conferência: soma de todas as contas por mês (= projeção agregada). */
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

/**
 * Deriva, do histórico real (matriz DRE), o peso de cada conta dentro do
 * seu grupo DRE: mapa classificação → (contaId → {peso, meta}).
 */
function pesosPorGrupo(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
  anoBase: number,
): Map<
  string,
  Map<string, { peso: number; meta: Omit<LinhaContaProjetada, 'valoresPorMes' | 'total'> }>
> {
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

  const mapa = new Map<
    string,
    Map<string, { peso: number; meta: Omit<LinhaContaProjetada, 'valoresPorMes' | 'total'> }>
  >()
  const registrar = (
    bloco: string,
    contaId: string,
    nome: string,
    codigo: string | undefined,
    classificacao: ClassificacaoDre | 'NaoClassificado',
    centroNome: string | undefined,
    ordem: number | null | undefined,
    total: number,
  ) => {
    let porConta = mapa.get(bloco)
    if (!porConta) {
      porConta = new Map()
      mapa.set(bloco, porConta)
    }
    const atual = porConta.get(contaId)
    porConta.set(contaId, {
      peso: (atual?.peso ?? 0) + total,
      meta: atual?.meta ?? {
        contaId,
        nome,
        codigo,
        classificacao,
        centroNome,
        ordem: ordem ?? null,
      },
    })
  }

  for (const grupo of matriz.grupos) {
    for (const c of grupo.contas) {
      registrar(
        grupo.classificacao,
        c.id,
        c.nome,
        c.codigo,
        grupo.classificacao,
        c.centroNome,
        c.ordem,
        Math.abs(c.totalPeriodo),
      )
    }
  }
  for (const c of matriz.naoClassificados.contas) {
    registrar(
      'NaoClassificado',
      c.id,
      c.nome,
      c.codigo,
      'NaoClassificado',
      c.centroNome,
      c.ordem,
      Math.abs(c.totalPeriodo),
    )
  }

  // Converte total absoluto em peso relativo dentro do bloco.
  for (const [bloco, porConta] of mapa) {
    const soma = Array.from(porConta.values()).reduce((s, v) => s + v.peso, 0)
    if (soma <= 0) {
      mapa.delete(bloco)
      continue
    }
    for (const [id, v] of porConta) {
      porConta.set(id, { ...v, peso: v.peso / soma })
    }
  }
  return mapa
}

/**
 * Detalha a projeção ativa CONTA A CONTA: cada grupo agregado do cenário
 * (receita, fixas, variáveis) é rateado entre as contas do grupo na
 * proporção do histórico real. Investimentos não têm conta no plano de
 * contas: ficam fora do detalhe por conta e aparecem apenas na DRE e no
 * Fluxo de Caixa.
 */
export function calcularDetalhePorConta(
  historico: HistoricoAno,
  projecao: PlanejamentoFinanceiroResultado,
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
): DetalheContasResultado {
  const pesos = pesosPorGrupo(lancamentos, contas, planoContas, historico.ano)

  const linhas = new Map<string, LinhaContaProjetada>()
  for (const porConta of pesos.values()) {
    for (const [contaId, { meta }] of porConta) {
      if (!linhas.has(contaId)) {
        linhas.set(contaId, {
          ...meta,
          valoresPorMes: Array.from({ length: 12 }, () => 0),
          total: 0,
        })
      }
    }
  }

  // Agregados projetados por mês do cenário ativo.
  const agregados: Record<string, number[]> = {
    Receita: projecao.meses.map((m) => m.receita),
    'Despesa Variável': projecao.meses.map((m) => m.despesasVariaveis),
    'Despesa Fixa': projecao.meses.map((m) => m.despesasFixas),
    'Despesa Financeira': Array.from({ length: 12 }, () => 0),
    'Receita Financeira': Array.from({ length: 12 }, () => 0),
    NaoClassificado: Array.from({ length: 12 }, () => 0),
  }

  for (const [bloco, porConta] of pesos) {
    const agregado = agregados[bloco]
    if (!agregado) continue
    for (const [contaId, { peso }] of porConta) {
      if (peso <= 0) continue
      const linha = linhas.get(contaId)
      if (!linha) continue
      for (let i = 0; i < 12; i += 1) {
        const parcela = agregado[i] * peso
        linha.valoresPorMes[i] += parcela
        linha.total += parcela
      }
    }
  }

  // Blocos na ordem oficial da DRE (mesma da tela irmã), com o título oficial.
  const blocos: BlocoContaProjetada[] = []
  const conferenciaPorMes = Array.from({ length: 12 }, () => 0)
  for (const clf of [...GRUPOS_DRE_ORDEM, 'NaoClassificado' as const]) {
    const contasDoBloco = Array.from(linhas.values())
      .filter((l) => l.classificacao === clf)
      .sort((a, b) => compararContasDre(a, b))
    if (contasDoBloco.length === 0) continue
    const valoresPorMes = Array.from({ length: 12 }, (_, i) =>
      contasDoBloco.reduce((s, l) => s + l.valoresPorMes[i], 0),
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
    })
  }

  return {
    anoProjecao: projecao.anoProjecao,
    blocos,
    conferenciaPorMes,
  }
}

/**
 * DRE projetada: mesmas linhas/grupos da DRE Gerencial, com os valores do
 * cenário ativo. Resultado = receitas − despesas − investimentos (o
 * investimento não tem conta no plano de contas, mas é despesa do
 * planejamento e entra no resultado, igual à projeção agregada).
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
