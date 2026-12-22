/**
 * Drill-down por Centro de Custo do Dashboard de KPIs Projetados.
 *
 * Deriva da MESMA projeção conta a conta do Planejamento Financeiro
 * (DetalheContasResultado → DRE projetada → Fluxo): cada conta projetada já
 * traz o centro de custo (via plano de contas, mesma matriz oficial da DRE
 * Gerencial) e a classificação de natureza. Agregação por natureza no padrão
 * do Relatório de Lucratividade por Centro de Custo:
 *  - Receita / Receita Financeira  → receitas do centro (+);
 *  - Despesa Variável / Fixa / Financeira → despesas do centro (–);
 *  - Não classificadas → fora do resultado (igual à DRE projetada),
 *    exibidas à parte como aviso.
 * Resultado do centro = receitas − despesas. A soma dos centros repõe, por
 * construção, os totais da DRE projetada do dashboard.
 */

import type { DetalheContasResultado } from './planejamentoFinanceiroDetalhe'
import type { ClassificacaoDre } from './dreGerencialTypes'

export const ROTULO_SEM_CENTRO = 'Sem Centro'

export interface CentroDrillItem {
  centroNome: string
  receitas: number
  /** Projeção 12 meses (índice 0..11), mesma ordem dos meses da projeção. */
  receitasPorMes: number[]
  despesas: number
  despesasPorMes: number[]
  /** receitas − despesas (mesma conta do resultado da DRE projetada). */
  resultado: number
  resultadoPorMes: number[]
  /** Contas sem classificação DRE: fora do resultado, mostradas à parte. */
  naoClassificado: number
}

export interface DrillDownCentros {
  /** Centros ordenados por resultado (desc), depois receita (desc), nome. */
  itens: CentroDrillItem[]
  totais: {
    receitas: number
    despesas: number
    resultado: number
    naoClassificado: number
  }
}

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

export function calcularDrillDownCentros(detalhe: DetalheContasResultado): DrillDownCentros {
  const mapa = new Map<string, CentroDrillItem>()

  const obter = (nome: string): CentroDrillItem => {
    let item = mapa.get(nome)
    if (!item) {
      item = {
        centroNome: nome,
        receitas: 0,
        receitasPorMes: Array.from({ length: 12 }, () => 0),
        despesas: 0,
        despesasPorMes: Array.from({ length: 12 }, () => 0),
        resultado: 0,
        resultadoPorMes: Array.from({ length: 12 }, () => 0),
        naoClassificado: 0,
      }
      mapa.set(nome, item)
    }
    return item
  }

  for (const bloco of detalhe.blocos) {
    const isReceita = ehReceita(bloco.classificacao)
    const isDespesa = ehDespesa(bloco.classificacao)
    for (const linha of bloco.contas) {
      const item = obter(linha.centroNome?.trim() || ROTULO_SEM_CENTRO)
      if (isReceita) {
        item.receitas += linha.total
        for (let i = 0; i < 12; i += 1) item.receitasPorMes[i] += linha.valoresPorMes[i] || 0
      } else if (isDespesa) {
        item.despesas += linha.total
        for (let i = 0; i < 12; i += 1) item.despesasPorMes[i] += linha.valoresPorMes[i] || 0
      } else {
        item.naoClassificado += linha.total
      }
    }
  }

  const itens = Array.from(mapa.values()).map((item) => {
    const resultadoPorMes = Array.from(
      { length: 12 },
      (_, i) => item.receitasPorMes[i] - item.despesasPorMes[i],
    )
    return {
      ...item,
      resultado: item.receitas - item.despesas,
      resultadoPorMes,
    }
  })

  itens.sort(
    (a, b) =>
      b.resultado - a.resultado ||
      b.receitas - a.receitas ||
      a.centroNome.localeCompare(b.centroNome, 'pt-BR'),
  )

  const totais = itens.reduce(
    (acc, i) => ({
      receitas: acc.receitas + i.receitas,
      despesas: acc.despesas + i.despesas,
      resultado: acc.resultado + i.resultado,
      naoClassificado: acc.naoClassificado + i.naoClassificado,
    }),
    { receitas: 0, despesas: 0, resultado: 0, naoClassificado: 0 },
  )

  return { itens, totais }
}
