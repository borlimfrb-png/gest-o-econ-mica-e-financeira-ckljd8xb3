/**
 * Camada de comparativo Planejado × Realizado do Planejamento Financeiro
 * 12 Meses — camada NOVA por cima do motor existente
 * (planejamentoFinanceiroCalculo), sem alterar qualquer valor da projeção.
 *
 * O "realizado" de cada mês do ano da projeção vem da MESMA matriz oficial
 * da DRE Gerencial (calcularDreGerencialMatriz) usada pelo histórico: a tela
 * carrega os lançamentos até 31/12 do ano seguinte ao ano-base, e a camada
 * lê a coluna daquele mês. Mês sem lançamento → null (futuro/sem movimento),
 * nunca zero.
 *
 * Semáforo fixo: |desvio| ≤ 5% verde, ≤ 15% âmbar, > 15% vermelho.
 */

import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import { gerarListaMeses, type MesItem } from './dreGerencialTypes'
import { labelMes } from './planejamentoFinanceiroCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/** Faixas do semáforo de desvio (informação fixa, não configurável). */
export const TOLERANCIA_VERDE = 5
export const TOLERANCIA_AMBAR = 15

export type NivelDesvio = 'verde' | 'ambar' | 'vermelho'

export type ValorOuNulo = number | null

export interface LinhasComparativo {
  receita: ValorOuNulo
  despesasFixas: ValorOuNulo
  despesasVariaveis: ValorOuNulo
  resultado: ValorOuNulo
  caixaAcumulado: ValorOuNulo
}

export interface MesComparativo {
  indice: number // 0..11
  anoMes: string // 'YYYY-MM'
  label: string // 'jan'…'dez'
  /** true quando o mês é posterior ao mês atual (futuro, sem realizado esperado). */
  futuro: boolean
  planejado: {
    receita: number
    despesasFixas: number
    despesasVariaveis: number
    resultado: number
    caixaAcumulado: number
  }
  realizado: LinhasComparativo
  /** Diferença absoluta (realizado − planejado); null sem realizado. */
  diferenca: LinhasComparativo
  /** % de desvio (diferença ÷ planejado, quando |planejado| > 0). */
  desvioPct: LinhasComparativo
  /** Pior nível de desvio do mês (sobre as linhas com % válida). */
  nivel: NivelDesvio
}

export interface TotaisComparativo {
  planejado: {
    receita: number
    despesasFixas: number
    despesasVariaveis: number
    resultado: number
  }
  realizado: LinhasComparativo
  diferenca: LinhasComparativo
  desvioPct: LinhasComparativo
}

export interface ComparativoResultado {
  anoProjecao: number
  meses: MesComparativo[]
  /** Quantidade de meses com movimento realizado (algum valor ≠ null). */
  mesesComRealizado: number
  temRealizado: boolean
  totais: TotaisComparativo
}

export interface MesProjetadoSimples {
  label: string
  receita: number
  despesasFixas: number
  despesasVariaveis: number
  resultado: number
  caixaAcumulado: number
}

const LINHAS: Array<keyof LinhasComparativo> = [
  'receita',
  'despesasFixas',
  'despesasVariaveis',
  'resultado',
  'caixaAcumulado',
]

function nivelDeDesvio(pior: number): NivelDesvio {
  const abs = Math.abs(pior)
  if (abs <= TOLERANCIA_VERDE) return 'verde'
  if (abs <= TOLERANCIA_AMBAR) return 'ambar'
  return 'vermelho'
}

/**
 * Lê o realizado de cada mês do ano da projeção a partir da matriz oficial
 * da DRE (mesma classificação receita/fixas/variáveis do histórico). Só
 * entram no mapa os meses COM movimento (pelo menos um valor ≠ 0).
 */
export function calcularRealizadoAno(
  lancamentos: LancamentoRecord[],
  contas: ContaRecord[],
  planoContas: PlanoContaRecord[] | undefined,
  anoProjecao: number,
): Map<string, { receita: number; despesasFixas: number; despesasVariaveis: number }> {
  const mesesAno: MesItem[] = gerarListaMeses(anoProjecao, 1, 12)
  const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
    tipoRelatorio: 'dre',
  })

  const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
  const grupoVariavel = matriz.grupos.find((g) => g.classificacao === 'Despesa Variável')
  const grupoFixa = matriz.grupos.find((g) => g.classificacao === 'Despesa Fixa')

  const porMes = new Map<
    string,
    { receita: number; despesasFixas: number; despesasVariaveis: number }
  >()
  for (const m of mesesAno) {
    const receita = grupoReceita?.valoresPorMes[m.chave] || 0
    const fixas = grupoFixa?.valoresPorMes[m.chave] || 0
    const variaveis = grupoVariavel?.valoresPorMes[m.chave] || 0
    if (receita !== 0 || fixas !== 0 || variaveis !== 0) {
      porMes.set(m.chave, { receita, despesasFixas: fixas, despesasVariaveis: variaveis })
    }
  }
  return porMes
}

/**
 * Monta o comparativo por mês: planejado (projeção com premissas/overrides
 * atuais) × realizado (matriz DRE do ano da projeção). Diferença = realizado
 * − planejado; desvio % = diferença ÷ planejado (só com |planejado| > 0).
 * Mês sem movimento realizado → null em realizado/diferença/desvio (a tabela
 * mostra "—"); caixa acumulado realizado acumula apenas meses com movimento.
 */
export function calcularComparativo(
  anoProjecao: number,
  mesesPlanejados: MesProjetadoSimples[],
  realizadoPorMes: Map<
    string,
    { receita: number; despesasFixas: number; despesasVariaveis: number }
  >,
  saldoInicialCaixa: number,
  hojeData?: Date,
): ComparativoResultado {
  const hoje = hojeData ?? new Date()
  const anoAtual = hoje.getFullYear()
  const mesAtual = hoje.getMonth() // 0..11

  const meses: MesComparativo[] = []
  let caixaRealAcum: number | null = saldoInicialCaixa
  let mesesComRealizado = 0

  for (let i = 0; i < 12; i += 1) {
    const p = mesesPlanejados[i]
    const anoMes = `${anoProjecao}-${String(i + 1).padStart(2, '0')}`
    const futuro = anoProjecao > anoAtual || (anoProjecao === anoAtual && i > mesAtual)
    const r = realizadoPorMes.get(anoMes)
    const temRealizadoMes = Boolean(r)

    const realizado: LinhasComparativo = {
      receita: null,
      despesasFixas: null,
      despesasVariaveis: null,
      resultado: null,
      caixaAcumulado: null,
    }
    const diferenca: LinhasComparativo = { ...realizado }
    const desvioPct: LinhasComparativo = { ...realizado }

    let nivelMes: NivelDesvio = 'verde'
    let piorAbs = -1

    if (temRealizadoMes && r) {
      mesesComRealizado += 1
      const resultadoReal = r.receita - r.despesasFixas - r.despesasVariaveis
      caixaRealAcum = (caixaRealAcum ?? 0) + resultadoReal

      const valoresReal: Record<string, number> = {
        receita: r.receita,
        despesasFixas: r.despesasFixas,
        despesasVariaveis: r.despesasVariaveis,
        resultado: resultadoReal,
        caixaAcumulado: caixaRealAcum,
      }
      const valoresPlan: Record<string, number> = {
        receita: p.receita,
        despesasFixas: p.despesasFixas,
        despesasVariaveis: p.despesasVariaveis,
        resultado: p.resultado,
        caixaAcumulado: p.caixaAcumulado,
      }

      for (const linha of LINHAS) {
        const real = valoresReal[linha]
        const plan = valoresPlan[linha]
        realizado[linha] = real
        diferenca[linha] = real - plan
        if (Math.abs(plan) > 0.004) {
          const pct = ((real - plan) / Math.abs(plan)) * 100
          desvioPct[linha] = pct
          const absPct = Math.abs(pct)
          if (absPct > piorAbs) {
            piorAbs = absPct
            nivelMes = nivelDeDesvio(pct)
          }
        }
      }
    }

    meses.push({
      indice: i,
      anoMes,
      label: p.label || labelMes(i),
      futuro,
      planejado: {
        receita: p.receita,
        despesasFixas: p.despesasFixas,
        despesasVariaveis: p.despesasVariaveis,
        resultado: p.resultado,
        caixaAcumulado: p.caixaAcumulado,
      },
      realizado,
      diferenca,
      desvioPct,
      nivel: nivelMes,
    })
  }

  const somaPlan = (f: (m: MesProjetadoSimples) => number) =>
    mesesPlanejados.reduce((s, m) => s + f(m), 0)
  const totaisPlanejado = {
    receita: somaPlan((m) => m.receita),
    despesasFixas: somaPlan((m) => m.despesasFixas),
    despesasVariaveis: somaPlan((m) => m.despesasVariaveis),
    resultado: somaPlan((m) => m.resultado),
  }

  const totaisRealizado: LinhasComparativo = {
    receita: null,
    despesasFixas: null,
    despesasVariaveis: null,
    resultado: null,
    caixaAcumulado: null,
  }
  const totaisDiferenca: LinhasComparativo = { ...totaisRealizado }
  const totaisDesvioPct: LinhasComparativo = { ...totaisRealizado }

  for (const linha of LINHAS) {
    if (linha === 'caixaAcumulado') {
      const ultimo = [...meses].reverse().find((m) => m.realizado.caixaAcumulado !== null)
      if (ultimo) {
        totaisRealizado.caixaAcumulado = ultimo.realizado.caixaAcumulado
        totaisDiferenca.caixaAcumulado =
          ultimo.realizado.caixaAcumulado - ultimo.planejado.caixaAcumulado
        const planUlt = ultimo.planejado.caixaAcumulado
        if (Math.abs(planUlt) > 0.004) {
          totaisDesvioPct.caixaAcumulado =
            (totaisDiferenca.caixaAcumulado / Math.abs(planUlt)) * 100
        }
      }
      continue
    }
    const mesesLinha = meses.filter((m) => m.realizado[linha] !== null)
    if (mesesLinha.length === 0) continue
    const somaReal = mesesLinha.reduce((s, m) => s + (m.realizado[linha] as number), 0)
    const somaPlan2 = mesesLinha.reduce((s, m) => s + m.planejado[linha], 0)
    totaisRealizado[linha] = somaReal
    totaisDiferenca[linha] = somaReal - somaPlan2
    if (Math.abs(somaPlan2) > 0.004) {
      totaisDesvioPct[linha] = ((somaReal - somaPlan2) / Math.abs(somaPlan2)) * 100
    }
  }

  return {
    anoProjecao,
    meses,
    mesesComRealizado,
    temRealizado: mesesComRealizado > 0,
    totais: {
      planejado: totaisPlanejado,
      realizado: totaisRealizado,
      diferenca: totaisDiferenca,
      desvioPct: totaisDesvioPct,
    },
  }
}
