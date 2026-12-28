import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import { gerarListaMeses, type MesItem } from './dreGerencialTypes'
import { extrairAnosDosLancamentos } from './analiseAnual360'
import { contaEhCustoForaDeLugar, tipoDeCustoPeloNome } from './custosGerenciais'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/**
 * Margem de Contribuição (Gerencial):
 *   MC = Receita − Custos Variáveis (custo do produto + despesas de venda)
 *   MC % = MC / Receita (null quando não há receita no mês — exibido como "—")
 *
 * Reutiliza a matriz oficial da DRE Gerencial (mesma agregação por mês usada
 * pelo Estudo por Grupo de Despesas), calculando a série mês a mês para o
 * exercício ativo e para os anos anteriores presentes na base (janela de até
 * MAX_ANOS_COMPARADOS anos, padrão da análise anual 360).
 *
 * CORREÇÃO (28/12/2026): quando o plano de contas classifica o custo do produto
 * como "Despesa Fixa", a margem de contribuição saía igual à receita inteira
 * (MC% = 100%), porque o grupo Variável estava vazio. Agora o custo reconhecido
 * pelo nome da conta é trazido do grupo Fixa para o variável, do mesmo jeito que
 * o Ponto de Equilíbrio faz — as duas telas passam a dar o mesmo número.
 */

const MAX_ANOS_COMPARADOS = 6

export interface MargemMesCalculado {
  chave: string // '2025-01'
  rotuloCurto: string // 'Jan/25'
  mes: number
  receita: number
  despesasVariaveis: number
  /** Custo do produto/serviço (CMV/CPV/insumo), venha do grupo Variável ou Fixa. */
  custosProduto: number
  /** Despesas variáveis de venda (comissão, frete, tributo sobre a venda). */
  despesasVariaveisVenda: number
  margemValor: number
  /** null = sem receita no mês (não divide por zero nem exibe zero enganoso) */
  margemPercentual: number | null
  temMovimento: boolean
}

export interface ComparativoAnoItem {
  ano: number
  meses: MargemMesCalculado[]
  totalReceita: number
  totalDespesasVariaveis: number
  totalCustosProduto: number
  totalDespesasVariaveisVenda: number
  margemTotal: number
  /** null = sem receita no ano */
  margemAnualPercentual: number | null
  /** Diferença em pontos percentuais vs ano anterior da janela (null = sem base) */
  variacaoPpAnoAnterior: number | null
  temDados: boolean
}

export interface MargemContribuicaoResultado {
  anoAtual: number
  /** Anos da janela, do mais recente ao mais antigo (anoAtual incluído) */
  anos: ComparativoAnoItem[]
  /** Entrada do exercício ativo (atalho para a tabela matricial) */
  anoAtivo: ComparativoAnoItem | null
  /** Cabeçalho da matriz: jan–dez do exercício ativo */
  mesesAnoAtivo: MesItem[]
  temDados: boolean
  /** Contas de custo que estavam classificadas como Despesa Fixa (avisado na tela). */
  custosRealocados: string[]
}

/**
 * Calcula a margem de contribuição por ano (até 6 anos, mais recente primeiro).
 * Tudo no frontend, a partir dos lançamentos/contas/plano já carregados pelas
 * telas irmãs — nenhuma consulta nova e nenhum hook de backend.
 */
export function calcularMargemContribuicao(params: {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  anoAtual: number
  /** Recorte mensal opcional (1–12): com valor, cada ano da janela fica restrito ao mês. */
  mesFiltro?: number
}): MargemContribuicaoResultado {
  const { lancamentos, contas, planoContas, anoAtual, mesFiltro } = params

  const anosJanela = new Set<number>(extrairAnosDosLancamentos(lancamentos))
  anosJanela.add(anoAtual)
  const anosLista = Array.from(anosJanela)
    .sort((a, b) => b - a)
    .slice(0, MAX_ANOS_COMPARADOS)

  const custosRealocados = new Set<string>()

  const anos: ComparativoAnoItem[] = anosLista.map((ano) => {
    const mesesAno = mesFiltro ? gerarListaMeses(ano, mesFiltro, 1) : gerarListaMeses(ano, 1, 12)
    const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
      tipoRelatorio: 'dre',
    })
    const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
    const grupoVariavel = matriz.grupos.find((g) => g.classificacao === 'Despesa Variável')
    const grupoFixa = matriz.grupos.find((g) => g.classificacao === 'Despesa Fixa')

    // Composição por mês e por conta: custo do produto x despesa de venda.
    const custoPorMes = new Map<string, number>()
    const despesaVendaPorMes = new Map<string, number>()
    for (const m of mesesAno) {
      custoPorMes.set(m.chave, 0)
      despesaVendaPorMes.set(m.chave, 0)
    }

    for (const conta of grupoVariavel?.contas || []) {
      const tipo = tipoDeCustoPeloNome(conta.nome || '')
      for (const m of mesesAno) {
        const v = Math.abs(Number(conta.valoresPorMes[m.chave]) || 0)
        if (v === 0) continue
        if (tipo === 'despesa_variavel') {
          despesaVendaPorMes.set(m.chave, (despesaVendaPorMes.get(m.chave) || 0) + v)
        } else {
          custoPorMes.set(m.chave, (custoPorMes.get(m.chave) || 0) + v)
        }
      }
    }

    // Custo que ficou no grupo Fixa entra como custo variável.
    for (const conta of grupoFixa?.contas || []) {
      if (!contaEhCustoForaDeLugar(conta.nome || '')) continue
      custosRealocados.add(conta.nome)
      for (const m of mesesAno) {
        const v = Math.abs(Number(conta.valoresPorMes[m.chave]) || 0)
        if (v === 0) continue
        custoPorMes.set(m.chave, (custoPorMes.get(m.chave) || 0) + v)
      }
    }

    const meses: MargemMesCalculado[] = mesesAno.map((m) => {
      const receita = grupoReceita?.valoresPorMes[m.chave] || 0
      const custosProduto = custoPorMes.get(m.chave) || 0
      const despesasVariaveisVenda = despesaVendaPorMes.get(m.chave) || 0
      const despesasVariaveis = custosProduto + despesasVariaveisVenda
      const margemValor = receita - despesasVariaveis
      return {
        chave: m.chave,
        rotuloCurto: m.rotuloCurto,
        mes: m.mes,
        receita,
        despesasVariaveis,
        custosProduto,
        despesasVariaveisVenda,
        margemValor,
        margemPercentual: receita > 0 ? (margemValor / receita) * 100 : null,
        temMovimento: receita !== 0 || despesasVariaveis !== 0,
      }
    })

    const totalReceita = meses.reduce((s, m) => s + m.receita, 0)
    const totalCustosProduto = meses.reduce((s, m) => s + m.custosProduto, 0)
    const totalDespesasVariaveisVenda = meses.reduce((s, m) => s + m.despesasVariaveisVenda, 0)
    const totalDespesasVariaveis = totalCustosProduto + totalDespesasVariaveisVenda
    const margemTotal = totalReceita - totalDespesasVariaveis

    return {
      ano,
      meses,
      totalReceita,
      totalDespesasVariaveis,
      totalCustosProduto,
      totalDespesasVariaveisVenda,
      margemTotal,
      margemAnualPercentual: totalReceita > 0 ? (margemTotal / totalReceita) * 100 : null,
      variacaoPpAnoAnterior: null,
      temDados: totalReceita !== 0 || totalDespesasVariaveis !== 0,
    }
  })

  // A lista está em ordem desc; o "ano anterior" na tela é o ano-1 do calendário.
  const mapaPorAno = new Map(anos.map((a) => [a.ano, a]))
  for (const item of anos) {
    const anterior = mapaPorAno.get(item.ano - 1)
    if (
      anterior &&
      anterior.margemAnualPercentual !== null &&
      item.margemAnualPercentual !== null
    ) {
      item.variacaoPpAnoAnterior = item.margemAnualPercentual - anterior.margemAnualPercentual
    }
  }

  return {
    anoAtual,
    anos,
    anoAtivo: mapaPorAno.get(anoAtual) || null,
    mesesAnoAtivo: mesFiltro
      ? gerarListaMeses(anoAtual, mesFiltro, 1)
      : gerarListaMeses(anoAtual, 1, 12),
    temDados: anos.some((a) => a.temDados),
    custosRealocados: Array.from(custosRealocados),
  }
}

/** Classe de cor da variação entre anos: verde melhora, vermelho piora. */
export function classificarVariacaoMargem(
  deltaPp: number | null | undefined,
): 'melhora' | 'piora' | 'neutro' {
  if (deltaPp === null || deltaPp === undefined || !Number.isFinite(deltaPp)) return 'neutro'
  if (deltaPp > 0.05) return 'melhora'
  if (deltaPp < -0.05) return 'piora'
  return 'neutro'
}
