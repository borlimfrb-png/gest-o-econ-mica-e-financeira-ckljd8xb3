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
import { calcularHistoricoAno } from './planejamentoFinanceiroCalculo'
import { calcularDreGerencialMatriz } from './dreGerencialCalculo'

const ZEROS12 = Array.from({ length: 12 }, () => 0)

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
 * Histórico real refiltrado (ano informado) a partir dos lançamentos, com a
 * MESMA matriz oficial da DRE (calcularDreGerencialMatriz) que o motor usa —
 * regras de estorno, exclusões e plano de contas idênticas. O centro de cada
 * conta vem do plano de contas (plano_contas.centro → expand.centro.nome),
 * mesma regra do drill-down: sem centro = fora ('Sem Centro' nunca entra aqui).
 */
function calcularHistoricoDoDetalhe(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[],
  ano: number,
  centroNome: string,
): HistoricoAno {
  const historicoCompleto = calcularHistoricoAno(lancamentos, contas, planoContas, ano)

  const alvo = centroNome.trim()
  if (!alvo || alvo === 'Sem Centro') return historicoCompleto

  const mesesAno = Array.from({ length: 12 }, (_, i) => ({
    ano,
    mes: i + 1,
    chave: `${ano}-${String(i + 1).padStart(2, '0')}`,
    rotuloCurto: '',
    rotuloCompleto: '',
  }))
  const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
    tipoRelatorio: 'dre',
  })

  const soContasDoCentro = (contasGrupo: Array<{ centroNome?: string; totalPeriodo: number }>) =>
    contasGrupo.filter((c) => (c.centroNome?.trim() || 'Sem Centro') === alvo)

  const meses = historicoCompleto.meses.map((m, i) => {
    const chave = `${ano}-${String(i + 1).padStart(2, '0')}`
    const receita = soContasDoCentro(
      matriz.grupos.find((g) => g.classificacao === 'Receita')?.contas ?? [],
    ).reduce((s, c) => s + (c.valoresPorMes[chave] || 0), 0)
    const despesasVariaveis = soContasDoCentro(
      matriz.grupos.find((g) => g.classificacao === 'Despesa Variável')?.contas ?? [],
    ).reduce((s, c) => s + (c.valoresPorMes[chave] || 0), 0)
    const despesasFixas = soContasDoCentro(
      matriz.grupos
        .filter(
          (g) => g.classificacao === 'Despesa Fixa' || g.classificacao === 'Despesa Financeira',
        )
        .flatMap((g) => g.contas),
    ).reduce((s, c) => s + (c.valoresPorMes[chave] || 0), 0)
    const margemContribuicao = receita - despesasVariaveis
    const margemContribuicaoPct = receita > 0 ? (margemContribuicao / receita) * 100 : null
    // PE = Fixas ÷ MC% — somente com MC% positiva (regra contábil da tela irmã)
    const pontoEquilibrio =
      margemContribuicaoPct !== null && margemContribuicaoPct > 0 && despesasFixas > 0
        ? despesasFixas / (margemContribuicaoPct / 100)
        : null

    return {
      chave,
      label: m.label,
      receita,
      despesasFixas,
      despesasVariaveis,
      resultado: receita - despesasFixas - despesasVariaveis,
      margemContribuicao,
      margemContribuicaoPct,
      pontoEquilibrio,
    }
  })

  const receitaTotal = meses.reduce((s, m) => s + m.receita, 0)
  const despesasFixasTotal = meses.reduce((s, m) => s + m.despesasFixas, 0)
  const despesasVariaveisTotal = meses.reduce((s, m) => s + m.despesasVariaveis, 0)

  const mesesComReceita = meses.filter((m) => m.receita > 0)
  let crescimentoReceitaSugerido = 0
  if (mesesComReceita.length >= 2) {
    const ultimos = mesesComReceita.slice(-3)
    const anteriores = mesesComReceita.slice(-6, -3)
    if (anteriores.length > 0) {
      const mediaUlt = ultimos.reduce((s, m) => s + m.receita, 0) / ultimos.length
      const mediaAnt = anteriores.reduce((s, m) => s + m.receita, 0) / anteriores.length
      if (mediaAnt > 0) crescimentoReceitaSugerido = ((mediaUlt - mediaAnt) / mediaAnt) * 100
    }
  }

  const pesValidos = meses.map((m) => m.pontoEquilibrio).filter((v): v is number => v !== null)

  return {
    ano,
    meses,
    receitaTotal,
    despesasFixasTotal,
    despesasVariaveisTotal,
    resultadoTotal: receitaTotal - despesasFixasTotal - despesasVariaveisTotal,
    pontoEquilibrioMedio:
      pesValidos.length > 0 ? pesValidos.reduce((s, v) => s + v, 0) / pesValidos.length : null,
    margemContribuicaoMediaPct:
      receitaTotal > 0 ? ((receitaTotal - despesasVariaveisTotal) / receitaTotal) * 100 : null,
    crescimentoReceitaSugerido,
    percVariaveisHistorico: receitaTotal > 0 ? (despesasVariaveisTotal / receitaTotal) * 100 : 0,
    temDados: receitaTotal !== 0 || despesasFixasTotal !== 0 || despesasVariaveisTotal !== 0,
  }
}

/**
 * Histórico real do ano-base refiltrado: mesma matriz oficial da DRE, só
 * contas do centro selecionado.
 */
export function filtrarHistoricoPorCentro(
  _historico: HistoricoAno,
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[],
  centroNome: string,
): HistoricoAno {
  const alvo = centroNome.trim()
  if (!alvo) return _historico
  void _historico.ano
  return calcularHistoricoDoDetalhe(lancamentos, contas, planoContas, _historico.ano, centroNome)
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
  return calcularHistoricoDoDetalhe(
    lancamentosRealizado,
    contas,
    planoContas,
    anoRealizado,
    centroNome,
  )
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
