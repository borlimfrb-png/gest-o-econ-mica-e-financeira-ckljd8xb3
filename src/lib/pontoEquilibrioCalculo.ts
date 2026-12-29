import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses, type MesItem } from '@/lib/dreGerencialTypes'
import { extrairAnosDosLancamentos } from './analiseAnual360'
import type { MargemMesCalculado } from './margemContribuicaoCalculo'
import { contaEhCustoForaDeLugar, tipoDeCustoPeloNome } from './custosGerenciais'

/**
 * Ponto de Equilíbrio (Gerencial):
 *   Margem de Contribuição (MC) = Receita − Custos Variáveis (custo do produto + despesas de venda)
 *   MC %                        = MC / Receita (null quando não há receita)
 *   Despesas Fixas              = grupo 'Despesa Fixa' da matriz oficial da DRE, SEM o custo que
 *                                 tiver sido classificado ali por engano
 *   Ponto de Equilíbrio (PE)    = Despesas Fixas / MC %   (null quando MC % <= 0 — nunca divide por zero)
 *   Resultado                   = Receita − Fixas − Variáveis
 *   Margem de Segurança (%)     = (Receita − PE) / Receita  (null quando sem receita ou PE indefinido)
 *   GAO                         = MC / Resultado (null quando resultado <= 0)
 *
 * ÚNICA FONTE DE DADOS: a mesma matriz oficial da DRE Gerencial usada pelas telas
 * irmãs (Margem de Contribuição, Despesas Fixas, Estudo por Grupo de Despesas).
 *
 * CORREÇÃO (28/12/2026) — o cálculo saía errado quando o custo do produto não
 * estava no grupo "Despesa Variável":
 *
 * 1. Custo classificado como "Despesa Fixa" (caso comum de plano de contas
 *    importado, em que o CMV entra em custo fixo) fazia a margem de
 *    contribuição virar a receita inteira: MC = Receita − 0. O PE então saía
 *    igual às despesas fixas (MC% = 100%) e a margem de segurança virava
 *    sempre positiva. Agora o custo reconhecido pelo nome da conta é retirado
 *    do grupo Fixa e trazido para o custo variável.
 *
 * 2. Dentro do grupo "Despesa Variável" nem tudo é custo: comissão, frete de
 *    venda e tributo sobre a venda são despesa variável, não custo do produto.
 *    A separação agora fica explícita nos campos `custosProduto` e
 *    `despesasVariaveisVenda`, sem mudar o total usado no PE.
 */

const MAX_ANOS_COMPARADOS = 6

export interface PontoEquilibrioMes {
  chave: string // '2025-01'
  rotuloCurto: string // 'Jan/25'
  mes: number
  receita: number
  /** Total variável = custo do produto + despesas variáveis de venda. */
  despesasVariaveis: number
  /** Custo do produto/serviço (CMV/CPV/insumo), venha do grupo Variável ou do Fixa. */
  custosProduto: number
  /** Despesas variáveis de venda (comissão, frete, tributo sobre a venda). */
  despesasVariaveisVenda: number
  despesasFixas: number
  margemValor: number
  /** null = sem receita no mês (exibe "—") */
  margemPercentual: number | null
  /** null = sem receita ou margem % <= 0 (exibe "—" com aviso, nunca PE zero) */
  pontoEquilibrio: number | null
  /** Resultado do mês: receita − fixas − variáveis */
  resultado: number
  /** null = sem receita, sem PE ou PE <= 0 (exibe "—") */
  margemSegurancaPercentual: number | null
  /** null = sem receita (exibe "—") */
  grauAlavancagemOperacional: number | null
  /** Posição do mês em relação ao PE: acima (lucro) / abaixo (prejuízo) */
  posicao: 'acima' | 'abaixo' | 'no-ponto' | 'sem-pe' | 'sem-movimento'
  temMovimento: boolean
}

export interface PontoEquilibrioAno {
  ano: number
  meses: PontoEquilibrioMes[]
  totalReceita: number
  totalDespesasVariaveis: number
  totalCustosProduto: number
  totalDespesasVariaveisVenda: number
  totalDespesasFixas: number
  margemTotal: number
  margemAnualPercentual: number | null
  /** PE consolidado do ano: fixas anuais ÷ margem % anual (null quando indefinido) */
  pontoEquilibrioAnual: number | null
  /** Receita − fixas − variáveis do ano */
  resultadoAnual: number
  /** null quando sem receita, PE indefinido ou PE <= 0 */
  margemSegurancaAnualPercentual: number | null
  /** GAO consolidado: MC anual ÷ resultado anual (null quando resultado <= 0) */
  grauAlavancagemAnual: number | null
  temDados: boolean
  temDespesasFixas: boolean
}

export interface PontoEquilibrioResultado {
  anoAtual: number
  anos: PontoEquilibrioAno[]
  /** Entrada do exercício ativo (atalho para a matriz da tela) */
  anoAtivo: PontoEquilibrioAno | null
  /** Cabeçalho da matriz: jan–dez do exercício ativo */
  mesesAnoAtivo: MesItem[]
  temDados: boolean
  temDespesasFixas: boolean
  /** Contas de custo que estavam classificadas como Despesa Fixa (avisado na tela). */
  custosRealocados: string[]
}

interface ComposicaoMes {
  receita: number
  custosProduto: number
  despesasVariaveisVenda: number
  despesasFixas: number
}

/** Linha da matriz (mês) convertida a partir da composição de custos do mês. */
function montarMes(m: MargemMesCalculado, composicao: ComposicaoMes): PontoEquilibrioMes {
  const receita = composicao.receita
  const despesasFixas = composicao.despesasFixas
  const despesasVariaveis = composicao.custosProduto + composicao.despesasVariaveisVenda
  const margemValor = receita - despesasVariaveis
  const margemPercentual = receita > 0 ? (margemValor / receita) * 100 : null
  const resultado = receita - despesasFixas - despesasVariaveis

  // PE = Despesas Fixas ÷ MC% — somente quando a margem % é positiva (contábil).
  const pontoEquilibrio =
    margemPercentual !== null && margemPercentual > 0 && despesasFixas > 0
      ? despesasFixas / (margemPercentual / 100)
      : null

  let margemSegurancaPercentual: number | null = null
  if (pontoEquilibrio !== null && receita > 0) {
    margemSegurancaPercentual = ((receita - pontoEquilibrio) / receita) * 100
  }

  // GAO = MC ÷ Resultado — só faz sentido quando há lucro (resultado > 0);
  // com prejuízo a alavancagem opera "ao contrário" e é exibida como "—".
  const grauAlavancagemOperacional =
    margemValor > 0 && resultado > 0 ? margemValor / resultado : null

  const temMovimento = m.temMovimento || despesasFixas !== 0

  let posicao: PontoEquilibrioMes['posicao'] = 'sem-movimento'
  if (temMovimento) {
    if (pontoEquilibrio === null) posicao = 'sem-pe'
    else if (receita > pontoEquilibrio) posicao = 'acima'
    else if (receita < pontoEquilibrio) posicao = 'abaixo'
    else posicao = 'no-ponto'
  }

  return {
    chave: m.chave,
    rotuloCurto: m.rotuloCurto,
    mes: m.mes,
    receita,
    despesasVariaveis,
    custosProduto: composicao.custosProduto,
    despesasVariaveisVenda: composicao.despesasVariaveisVenda,
    despesasFixas,
    margemValor,
    margemPercentual,
    pontoEquilibrio,
    resultado,
    margemSegurancaPercentual,
    grauAlavancagemOperacional,
    posicao,
    temMovimento,
  }
}

/**
 * Calcula o Ponto de Equilíbrio por ano (até 6 anos, mais recente primeiro).
 * Tudo no frontend, a partir dos lançamentos/contas/plano já carregados pelas
 * telas irmãs — nenhuma consulta nova e nenhum hook de backend.
 */
export function calcularPontoEquilibrio(params: {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  anoAtual: number
}): PontoEquilibrioResultado {
  const { lancamentos, contas, planoContas, anoAtual } = params

  const anosJanela = new Set<number>(extrairAnosDosLancamentos(lancamentos))
  anosJanela.add(anoAtual)
  const anosLista = Array.from(anosJanela)
    .sort((a, b) => b - a)
    .slice(0, MAX_ANOS_COMPARADOS)

  const custosRealocados = new Set<string>()

  const anos: PontoEquilibrioAno[] = anosLista.map((ano) => {
    const mesesAno = gerarListaMeses(ano, 1, 12)
    // Única matriz da DRE — alimenta receita, variáveis e fixas do ano inteiro.
    const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
      tipoRelatorio: 'dre',
    })
    const grupoReceita = matriz.grupos.find((g) => g.classificacao === 'Receita')
    const grupoVariavel = matriz.grupos.find((g) => g.classificacao === 'Despesa Variável')
    const grupoFixa = matriz.grupos.find((g) => g.classificacao === 'Despesa Fixa')

    // Composição por mês, conta a conta: custo do produto x despesa variável de
    // venda. Feita a partir do valoresPorMes de cada conta, então o mês fecha
    // exatamente com o que a DRE Gerencial mostra naquele mês.
    const composicaoPorMes = new Map<string, ComposicaoMes>()
    for (const m of mesesAno) {
      composicaoPorMes.set(m.chave, {
        receita: grupoReceita?.valoresPorMes[m.chave] || 0,
        custosProduto: 0,
        despesasVariaveisVenda: 0,
        despesasFixas: 0,
      })
    }

    for (const conta of grupoVariavel?.contas || []) {
      const tipo = tipoDeCustoPeloNome(conta.nome || '')
      for (const m of mesesAno) {
        const valor = Math.abs(Number(conta.valoresPorMes[m.chave]) || 0)
        if (valor === 0) continue
        const comp = composicaoPorMes.get(m.chave)!
        if (tipo === 'despesa_variavel') comp.despesasVariaveisVenda += valor
        else comp.custosProduto += valor
      }
    }

    // Despesa fixa do mês, trazendo para o custo o que estava classificado ali.
    for (const conta of grupoFixa?.contas || []) {
      const ehCusto = contaEhCustoForaDeLugar(conta.nome || '')
      if (ehCusto) custosRealocados.add(conta.nome)
      for (const m of mesesAno) {
        const valor = Math.abs(Number(conta.valoresPorMes[m.chave]) || 0)
        if (valor === 0) continue
        const comp = composicaoPorMes.get(m.chave)!
        if (ehCusto) comp.custosProduto += valor
        else comp.despesasFixas += valor
      }
    }

    const meses = mesesAno.map((m) => {
      const comp = composicaoPorMes.get(m.chave)!
      const variavelDoMes = comp.custosProduto + comp.despesasVariaveisVenda
      const margemValor = comp.receita - variavelDoMes
      return montarMes(
        {
          chave: m.chave,
          rotuloCurto: m.rotuloCurto,
          mes: m.mes,
          receita: comp.receita,
          despesasVariaveis: variavelDoMes,
          custosProduto: comp.custosProduto,
          despesasVariaveisVenda: comp.despesasVariaveisVenda,
          margemValor,
          margemPercentual: comp.receita > 0 ? (margemValor / comp.receita) * 100 : null,
          temMovimento: comp.receita !== 0 || variavelDoMes !== 0 || comp.despesasFixas !== 0,
        },
        comp,
      )
    })

    const totalReceita = meses.reduce((s, m) => s + m.receita, 0)
    const totalCustosProduto = meses.reduce((s, m) => s + m.custosProduto, 0)
    const totalDespesasVariaveisVenda = meses.reduce((s, m) => s + m.despesasVariaveisVenda, 0)
    const totalDespesasVariaveis = totalCustosProduto + totalDespesasVariaveisVenda
    const totalDespesasFixas = meses.reduce((s, m) => s + m.despesasFixas, 0)
    const margemTotal = totalReceita - totalDespesasVariaveis
    const margemAnualPercentual = totalReceita > 0 ? (margemTotal / totalReceita) * 100 : null

    // PE consolidado do ano: fixas anuais ÷ margem % anual
    const pontoEquilibrioAnual =
      margemAnualPercentual !== null && margemAnualPercentual > 0 && totalDespesasFixas > 0
        ? totalDespesasFixas / (margemAnualPercentual / 100)
        : null

    const resultadoAnual = totalReceita - totalDespesasFixas - totalDespesasVariaveis

    const margemSegurancaAnualPercentual =
      pontoEquilibrioAnual !== null && totalReceita > 0
        ? ((totalReceita - pontoEquilibrioAnual) / totalReceita) * 100
        : null

    const grauAlavancagemAnual =
      margemTotal > 0 && resultadoAnual > 0 ? margemTotal / resultadoAnual : null

    const temDados = totalReceita !== 0 || totalDespesasVariaveis !== 0 || totalDespesasFixas !== 0

    return {
      ano,
      meses,
      totalReceita,
      totalDespesasVariaveis,
      totalCustosProduto,
      totalDespesasVariaveisVenda,
      totalDespesasFixas,
      margemTotal,
      margemAnualPercentual,
      pontoEquilibrioAnual,
      resultadoAnual,
      margemSegurancaAnualPercentual,
      grauAlavancagemAnual,
      temDados,
      temDespesasFixas: totalDespesasFixas !== 0,
    }
  })

  const mapaPorAno = new Map(anos.map((a) => [a.ano, a]))

  return {
    anoAtual,
    anos,
    anoAtivo: mapaPorAno.get(anoAtual) || null,
    mesesAnoAtivo: gerarListaMeses(anoAtual, 1, 12),
    temDados: anos.some((a) => a.temDados),
    temDespesasFixas: anos.some((a) => a.temDespesasFixas),
    custosRealocados: Array.from(custosRealocados),
  }
}

/**
 * Classifica a margem de segurança (%): verde quando a receita está folgada
 * acima do PE, âmbar na zona de atenção e vermelho quando a receita está
 * muito próxima ou abaixo do ponto de equilíbrio.
 */
export function classificarMargemSeguranca(
  percentual: number | null | undefined,
): 'verde' | 'ambar' | 'vermelho' | 'neutro' {
  if (percentual === null || percentual === undefined || !Number.isFinite(percentual)) {
    return 'neutro'
  }
  if (percentual < 10) return 'vermelho'
  if (percentual < 25) return 'ambar'
  return 'verde'
}

/** Classes CSS do badge da margem de segurança (padrão visual das telas irmãs). */
export function getClassesMargemSeguranca(percentual: number | null | undefined): {
  badge: string
  texto: string
} {
  const status = classificarMargemSeguranca(percentual)
  switch (status) {
    case 'verde':
      return {
        badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        texto: 'text-emerald-700',
      }
    case 'ambar':
      return {
        badge: 'bg-amber-50 text-amber-800 border-amber-200',
        texto: 'text-amber-700',
      }
    case 'vermelho':
      return { badge: 'bg-rose-50 text-rose-800 border-rose-200', texto: 'text-rose-700' }
    default:
      return { badge: 'bg-slate-50 text-slate-500 border-slate-200', texto: 'text-slate-400' }
  }
}
