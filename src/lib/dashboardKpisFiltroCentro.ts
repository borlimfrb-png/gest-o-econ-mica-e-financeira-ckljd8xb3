/**
 * Filtro por Centro de Custo do Dashboard de KPIs Projetados.
 *
 * Deriva da MESMA projeção conta a conta (DetalheContasResultado → DRE
 * projetada → Fluxo de Caixa) usada pela tela inteira: dado o nome do centro
 * (a MESMA chave do drill-down — dashboardKpisDrillDown), devolve a projeção,
 * o histórico real do ano-base e o realizado do ano da projeção refiltrados —
 * e os calculadores OFICIAIS (calcularDreProjecao /
 * calcularFluxoCaixaProjecao / calcularKpisProjetados) rodam em cima deles, sem
 * tocar no motor e SEM nova consulta ao banco.
 *
 * Regra de natureza idêntica ao drill-down (dashboardKpisDrillDown):
 *  - Receita / Receita Financeira → receitas do centro (+);
 *  - Despesa Variável / Fixa / Financeira → despesas do centro (–);
 *  - Não classificadas → fora do resultado (igual à DRE projetada).
 * Investimentos não têm conta, logo não pertencem a centro: ficam 0 no
 * resultado filtrado (com 'todos' a tela segue usando a projeção original,
 * comportamento atual preservado).
 *
 * Formatação fica no render (Intl pt-BR) — a lib devolve números puros.
 */

import type { DetalheContasResultado, BlocoContaProjetada } from './planejamentoFinanceiroDetalhe'
import {
  GRUPOS_DRE_ORDEM,
  TITULOS_GRUPOS_DRE,
  SINAL_MULTIPLICADOR_GRUPO,
  type ClassificacaoDre,
} from './dreGerencialTypes'
import type { HistoricoAno, PlanejamentoFinanceiroResultado } from './planejamentoFinanceiroCalculo'
import type { LancamentoRecord, ContaRecord, PlanoContaRecord } from '@/types/finance'

const ZEROS12 = Array.from({ length: 12 }, () => 0)

function ehReceita(classificacao: ClassificacaoDre | 'NaoClassificado'): boolean {
  return classificacao === 'Receita' || classificacao === 'Receita Financeira'
}

function ehDespesa(classificacao: ClassificacaoDre | 'NaoClassificado'): boolean {
  return (
    classificacao === 'Despesa Variável' ||
    classificacao === 'Despesa Fixa' ||
    classificacao === 'Despesa Financeira'
  )
}

/** Bloco vazio (12 zeros) com o título/sinal oficiais do grupo DRE. */
function blocoVazio(clf: ClassificacaoDre | 'NaoClassificado'): BlocoContaProjetada {
  return {
    classificacao: clf,
    titulo:
      clf === 'NaoClassificado'
        ? 'Não Classificados (requer classificação no plano de contas)'
        : TITULOS_GRUPOS_DRE[clf as ClassificacaoDre],
    sinal: clf === 'NaoClassificado' ? -1 : SINAL_MULTIPLICADOR_GRUPO[clf as ClassificacaoDre],
    contas: [],
    valoresPorMes: [...ZEROS12],
    total: 0,
    historicoPorMes: [...ZEROS12],
    historicoTotal: 0,
  } as BlocoContaProjetada
}

/**
 * Refiltra o detalhe conta a conta para UM centro (string vazia = todos).
 * Títulos e sinal dos blocos vêm das constantes oficiais da DRE, para que a
 * DRE projetada renderize idêntica à visão completa.
 */
export function filtrarDetalhePorCentro(
  detalhe: DetalheContasResultado,
  centroNome: string,
): DetalheContasResultado {
  const alvo = centroNome.trim()
  if (!alvo) return detalhe

  const blocos: BlocoContaProjetada[] = []
  for (const clf of [...GRUPOS_DRE_ORDEM, 'NaoClassificado' as const]) {
    const origem = detalhe.blocos.find((b) => b.classificacao === clf)
    const contas = (origem?.contas ?? []).filter(
      (c) => (c.centroNome?.trim() || 'Sem Centro') === alvo,
    )
    if (contas.length === 0) continue
    const valoresPorMes = Array.from({ length: 12 }, (_, i) =>
      contas.reduce((s, l) => s + l.valoresPorMes[i], 0),
    )
    const historicoPorMes = Array.from({ length: 12 }, (_, i) =>
      contas.reduce((s, l) => s + l.historicoPorMes[i], 0),
    )
    blocos.push({
      classificacao: clf,
      titulo: origem?.titulo ?? blocoVazio(clf).titulo,
      sinal: clf === 'NaoClassificado' ? -1 : SINAL_MULTIPLICADOR_GRUPO[clf as ClassificacaoDre],
      contas,
      valoresPorMes,
      total: valoresPorMes.reduce((s, v) => s + v, 0),
      historicoPorMes,
      historicoTotal: historicoPorMes.reduce((s, v) => s + v, 0),
    })
  }

  const conferenciaPorMes = Array.from({ length: 12 }, (_, i) =>
    blocos.reduce((s, b) => s + b.valoresPorMes[i], 0),
  )

  return {
    anoBase: detalhe.anoBase,
    anoProjecao: detalhe.anoProjecao,
    blocos,
    conferenciaPorMes,
  }
}

/**
 * Histórico real do ano-base refiltrado: mesmas chaves do motor, só contas do
 * centro. O centro de cada lançamento vem do plano de contas (mesma regra do
 * drill-down: plano_contas.centro → expand.centro.nome; sem centro = fora).
 */
export function filtrarHistoricoPorCentro(
  historico: HistoricoAno,
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[],
  centroNome: string,
): HistoricoAno {
  const alvo = centroNome.trim()
  if (!alvo) return historico

  const detalhe = calcularDetalheAnoBase(lancamentos, contas, planoContas, historico.ano)
  return calcularHistoricoDoDetalhe(detalhe, alvo, historico.ano)
}

/**
 * Realizado do ano da PROJEÇÃO refiltrado (alimentado ao comparativo P×R):
 * mesma cadeia, meses do ano seguinte ao ano-base.
 */
export function filtrarRealizadoProximoPorCentro(
  lancamentosRealizado: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[],
  anoRealizado: number,
  centroNome: string,
): HistoricoAno {
  const alvo = centroNome.trim()
  const detalhe = calcularDetalheAnoBase(lancamentosRealizado, contas, planoContas, anoRealizado)
  return calcularHistoricoDoDetalhe(detalhe, alvo, anoRealizado)
}

/**
 * Histórico do ano informado a partir dos lançamentos, com a MESMA matriz
 * oficial da DRE (calcularDreGerencialMatriz) que o motor usa — regras de
 * estorno, exclusões e plano de contas idênticas, sem recalcular divergente.
 */
function calcularDetalheAnoBase(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[],
  ano: number,
): DetalheContasResultado {
  const detalheAno = calcularDetalhePorContaDeHistorico(lancamentos, contas, planoContas, ano)
  return detalheAno
}

/**
 * Refiltra a projeção do cenário ativo para UM centro (string vazia = todos):
 * devolve o PlanejamentoFinanceiroResultado com apenas as contas daquele
 * centro — KPIs, DRE projetada e Fluxo de Caixa oficiais rodam em cima dele.
 * O caixa acumulado do centro começa do saldo inicial de caixa da premissa (o
 * caixa é único da empresa; o filtro mostra a contribuição do centro para ele).
 */
export function refiltrarPorCentro(
  detalhe: DetalheContasResultado,
  projecao: PlanejamentoFinanceiroResultado,
  premissas: { saldoInicialCaixa: number },
  centroNome: string,
): PlanejamentoFinanceiroResultado {
  const alvo = centroNome.trim()
  if (!alvo) return projecao

  const det = filtrarDetalhePorCentro(detalhe, alvo)
  const bloco = (clf: ClassificacaoDre) =>
    det.blocos.find((b) => b.classificacao === clf) ?? blocoVazio(clf)

  const recProj = bloco('Receita').valoresPorMes
  const recFinProj = bloco('Receita Financeira').valoresPorMes
  const varProj = bloco('Despesa Variável').valoresPorMes
  const fixaProj = bloco('Despesa Fixa').valoresPorMes
  const finProj = bloco('Despesa Financeira').valoresPorMes

  const meses = projecao.meses.map((m, i) => {
    const receita = recProj[i] + recFinProj[i]
    const despesasFixas = fixaProj[i] + finProj[i]
    const despesasVariaveis = varProj[i]
    const investimentos = 0
    const resultado = receita - despesasFixas - despesasVariaveis - investimentos
    return {
      ...m,
      receitaCalculada: receita,
      receita,
      despesasFixasCalculada: despesasFixas,
      despesasFixas,
      despesasVariaveis,
      investimentos,
      resultado,
      margemPct: receita > 0 ? (resultado / receita) * 100 : null,
      caixaAcumulado: premissas.saldoInicialCaixa + resultado, // base do caixa do centro
      pontoEquilibrio: null, // recalculado abaixo pela MC% do centro
    }
  })

  // Ponto de equilíbrio do centro: deriva da MC% média do centro (mesma regra
  // contábil: Fixas ÷ MC%), aplicada mês a mês; sem MC% positiva, null.
  const receitaTotal = meses.reduce((s, m) => s + m.receita, 0)
  const despesasFixasTotal = meses.reduce((s, m) => s + m.despesasFixas, 0)
  const despesasVariaveisTotal = meses.reduce((s, m) => s + m.despesasVariaveis, 0)
  const investimentosTotal = 0
  const despesasTotais = despesasFixasTotal + despesasVariaveisTotal + investimentosTotal

  const mcMediaPct =
    receitaTotal > 0 ? ((receitaTotal - despesasVariaveisTotal) / receitaTotal) * 100 : null
  const peMensal =
    mcMediaPct !== null && mcMediaPct > 0 && despesasFixasTotal > 0
      ? despesasFixasTotal / 12 / (mcMediaPct / 100)
      : null
  for (const m of meses) m.pontoEquilibrio = peMensal

  return {
    anoProjecao: projecao.anoProjecao,
    meses,
    receitaTotal,
    despesasFixasTotal,
    despesasVariaveisTotal,
    investimentosTotal,
    despesasTotais,
    resultadoTotal: receitaTotal - despesasTotais,
    margemMediaPct:
      receitaTotal > 0 ? ((receitaTotal - despesasTotais) / receitaTotal) * 100 : null,
    pontoEquilibrioMedio: peMensal,
    caixaFinal: premissas.saldoInicialCaixa + (receitaTotal - despesasTotais),
  }
}
