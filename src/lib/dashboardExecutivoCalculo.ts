import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import { extrairAnosDosLancamentos } from '@/lib/analiseAnual360'
import { calcularPontoEquilibrio } from '@/lib/pontoEquilibrioCalculo'
import { calcularBalanco, calcularDre, calcularIndicadores } from '@/lib/financeCalculations'
import type { BalancoRecord, DreRecord } from '@/types/finance'

/**
 * Agregação do Dashboard Executivo: reutiliza os MESMOS motores das telas
 * gerenciais (calcularDreGerencialMatriz, calcularPontoEquilibrio,
 * calcularBalanco/calcularDre/calcularIndicadores) — nenhuma regra paralela.
 */

const DESPESAS: Array<'Despesa Variável' | 'Despesa Fixa' | 'Despesa Financeira'> = [
  'Despesa Variável',
  'Despesa Fixa',
  'Despesa Financeira',
]

export interface KpiDashboard {
  id: string
  rotulo: string
  valor: number | null
  formato: 'moeda' | 'percentual' | 'multiplo'
  /** null = neutro (sem dados) */
  favorabilidade: 'bom' | 'medio' | 'ruim' | null
  descricao: string
}

export interface MesSerieDashboard {
  rotulo: string
  mes: number
  receita: number
  despesas: number
  lucro: number
  pontoEquilibrio: number | null
  temMovimento: boolean
}

export interface ComposicaoDespesaItem {
  nome: string
  valor: number
}

export interface ComparativoAnoItem {
  ano: number
  receita: number
  lucro: number
  ativoTotal: number | null
  patrimonioLiquido: number | null
}

export interface DashboardExecutivoResultado {
  kpis: KpiDashboard[]
  serieMensal: MesSerieDashboard[]
  composicaoDespesas: ComposicaoDespesaItem[]
  comparativoAnos: ComparativoAnoItem[]
  totalReceita: number
  totalDespesas: number
  totalLucro: number
  margemLiquidaAno: number | null
  temDados: boolean
}

/** Balanço mais recente (maior mês) dentro do ano. */
export function balancoDoAno(balancos: BalancoRecord[], ano: number): BalancoRecord | null {
  const doAno = (balancos || []).filter((b) => Number(b?.ano) === ano)
  if (doAno.length === 0) return null
  return doAno.reduce((melhor, atual) =>
    Number(atual?.mes ?? 0) > Number(melhor?.mes ?? 0) ? atual : melhor,
  )
}

/** DRE formal mais recente (maior mês) dentro do ano. */
export function dreFormalDoAno(dres: DreRecord[], ano: number): DreRecord | null {
  const doAno = (dres || []).filter((d) => Number(d?.ano) === ano)
  if (doAno.length === 0) return null
  return doAno.reduce((melhor, atual) =>
    Number(atual?.mes ?? 0) > Number(melhor?.mes ?? 0) ? atual : melhor,
  )
}

function classificarMargem(p: number | null): 'bom' | 'medio' | 'ruim' | null {
  if (p === null || !Number.isFinite(p)) return null
  if (p > 0) return 'bom'
  if (p > -5) return 'medio'
  return 'ruim'
}

function classificarLiquidez(v: number | null): 'bom' | 'medio' | 'ruim' | null {
  if (v === null || !Number.isFinite(v)) return null
  if (v >= 1.5) return 'bom'
  if (v >= 1) return 'medio'
  return 'ruim'
}

function classificarEndividamento(p: number | null): 'bom' | 'medio' | 'ruim' | null {
  if (p === null || !Number.isFinite(p)) return null
  if (p <= 50) return 'bom'
  if (p <= 80) return 'medio'
  return 'ruim'
}

function classificarMargemSeguranca(p: number | null): 'bom' | 'medio' | 'ruim' | null {
  if (p === null || !Number.isFinite(p)) return null
  if (p >= 25) return 'bom'
  if (p >= 10) return 'medio'
  return 'ruim'
}

export function calcularDashboardExecutivo(params: {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  balancos: BalancoRecord[]
  dres: DreRecord[]
  ano: number
}): DashboardExecutivoResultado {
  const { lancamentos, contas, planoContas, balancos, dres, ano } = params

  const mesesAno = gerarListaMeses(ano, 1, 12)
  const matriz = calcularDreGerencialMatriz(lancamentos, contas, mesesAno, planoContas, {
    tipoRelatorio: 'dre',
  })

  const grupoReceita = matriz?.grupos?.find((g) => g.classificacao === 'Receita')
  const gruposDespesa = DESPESAS.map((c) => matriz?.grupos?.find((g) => g.classificacao === c))
  const despesasPorMes = new Map<string, number>()
  for (const m of mesesAno) {
    despesasPorMes.set(
      m.chave,
      gruposDespesa.reduce((s, g) => s + Math.abs(g?.valoresPorMes?.[m.chave] || 0), 0),
    )
  }

  const totalReceita = grupoReceita?.totalPeriodo || 0
  const totalDespesas = gruposDespesa.reduce((s, g) => s + Math.abs(g?.totalPeriodo || 0), 0)
  const totalLucro = matriz?.lucroPrejuizo?.totalPeriodo || 0
  const margemLiquidaAno =
    totalReceita !== 0
      ? (totalLucro / Math.abs(totalReceita)) * 100
      : (matriz?.margemLiquidaTotal ?? null)

  // ---------- Ponto de Equilíbrio (motor oficial) ----------
  const pe = calcularPontoEquilibrio({ lancamentos, contas, planoContas, anoAtual: ano })
  const peAno = pe?.anoAtivo || null
  const pePorMes = new Map<string, number | null>(
    (peAno?.meses || []).map((m) => [m.chave, m.pontoEquilibrio]),
  )
  const peAnual = peAno?.pontoEquilibrioAnual ?? null
  const margemSegurancaAnual = peAno?.margemSegurancaAnualPercentual ?? null

  // ---------- Balanço / indicadores (motores oficiais) ----------
  const balancoAno = balancoDoAno(balancos, ano)
  const dreAno = dreFormalDoAno(dres, ano)
  const calculoBalanco = calcularBalanco(balancoAno)
  const calculoDreFormal = calcularDre(dreAno)
  const indicadores = calcularIndicadores(balancoAno, dreAno)

  // Margem bruta: da DRE formal quando existir; caso contrário, margem de
  // contribuição (Receita − Variáveis) da matriz oficial, rotulada como tal.
  const margemBrutaFormal = indicadores?.margemBruta ?? null
  const receitaParaMargem = calculoDreFormal.receitaLiquida || totalReceita
  const margemContribuicao =
    receitaParaMargem !== 0
      ? ((receitaParaMargem - Math.abs(gruposDespesa[0]?.totalPeriodo || 0)) /
          Math.abs(receitaParaMargem)) *
        100
      : null

  // ---------- KPIs ----------
  const kpis: KpiDashboard[] = [
    {
      id: 'receita',
      rotulo: 'Receita do Exercício',
      valor: totalReceita || null,
      formato: 'moeda',
      favorabilidade: totalReceita > 0 ? 'bom' : totalReceita < 0 ? 'ruim' : null,
      descricao: 'Receita apurada na DRE Gerencial do ano',
    },
    {
      id: 'lucro',
      rotulo: 'Lucro / Prejuízo',
      valor: totalLucro || null,
      formato: 'moeda',
      favorabilidade: classificarMargem(totalLucro),
      descricao: 'Resultado líquido do exercício',
    },
    {
      id: 'margem-liquida',
      rotulo: 'Margem Líquida',
      valor: margemLiquidaAno,
      formato: 'percentual',
      favorabilidade: classificarMargem(margemLiquidaAno),
      descricao: 'Lucro ÷ Receita do exercício',
    },
    {
      id: 'margem-bruta',
      rotulo: dreAno ? 'Margem Bruta' : 'Margem de Contribuição',
      valor: dreAno ? margemBrutaFormal : margemContribuicao,
      formato: 'percentual',
      favorabilidade: null,
      descricao: dreAno
        ? 'Da DRE formal do ano (lucro bruto ÷ receita líquida)'
        : 'Receita − despesas variáveis, ÷ receita (sem DRE formal)',
    },
    {
      id: 'liquidez-corrente',
      rotulo: 'Liquidez Corrente',
      valor: indicadores?.liquidezCorrente ?? null,
      formato: 'multiplo',
      favorabilidade: classificarLiquidez(indicadores?.liquidezCorrente ?? null),
      descricao: balancoAno
        ? `Balanço de ${String(balancoAno.mes).padStart(2, '0')}/${ano}`
        : 'Sem balanço no exercício',
    },
    {
      id: 'endividamento',
      rotulo: 'Endividamento',
      valor: indicadores?.endividamentoGeral ?? null,
      formato: 'percentual',
      favorabilidade: classificarEndividamento(indicadores?.endividamentoGeral ?? null),
      descricao: balancoAno ? 'Passivo total ÷ Ativo total' : 'Sem balanço no exercício',
    },
    {
      id: 'ponto-equilibrio',
      rotulo: 'Ponto de Equilíbrio (ano)',
      valor: peAnual,
      formato: 'moeda',
      favorabilidade: null,
      descricao: 'Despesas fixas anuais ÷ margem de contribuição %',
    },
    {
      id: 'margem-seguranca',
      rotulo: 'Margem de Segurança',
      valor: margemSegurancaAnual,
      formato: 'percentual',
      favorabilidade: classificarMargemSeguranca(margemSegurancaAnual),
      descricao: 'Folga da receita anual sobre o ponto de equilíbrio',
    },
  ]

  // ---------- Série mensal ----------
  const serieMensal: MesSerieDashboard[] = mesesAno.map((m) => {
    const receita = grupoReceita?.valoresPorMes?.[m.chave] || 0
    const despesas = despesasPorMes.get(m.chave) || 0
    const lucro = matriz?.lucroPrejuizo?.valoresPorMes?.[m.chave] || 0
    return {
      rotulo: m.rotuloCurto,
      mes: m.mes,
      receita,
      despesas,
      lucro,
      pontoEquilibrio: pePorMes.get(m.chave) ?? null,
      temMovimento: receita !== 0 || despesas !== 0 || lucro !== 0,
    }
  })

  // ---------- Composição das despesas (grupos + maiores contas) ----------
  const composicao: ComposicaoDespesaItem[] = []
  for (const g of gruposDespesa) {
    if (g && Math.abs(g.totalPeriodo) > 0) {
      composicao.push({
        nome: g.titulo.replace(/^\(–\)\s*|\(-\)\s*/g, ''),
        valor: Math.abs(g.totalPeriodo),
      })
    }
  }
  const contasDespesa: ComposicaoDespesaItem[] = []
  for (const g of gruposDespesa) {
    for (const c of g?.contas || []) {
      const v = Math.abs(c.totalPeriodo || 0)
      if (v > 0) contasDespesa.push({ nome: c.nome || 'Sem nome', valor: v })
    }
  }
  contasDespesa.sort((a, b) => b.valor - a.valor)
  const topContas = contasDespesa.slice(0, 6)
  const outras =
    contasDespesa.slice(6).reduce((s, c) => s + c.valor, 0) -
    composicao.reduce((s, c) => s + c.valor, 0)
  const composicaoDespesas = [...topContas]
  if (outras > 0.005) composicaoDespesas.push({ nome: 'Outras despesas', valor: outras })

  // ---------- Comparativo entre anos ----------
  const anosSet = new Set<number>(extrairAnosDosLancamentos(lancamentos))
  if (balancos.length > 0 || dres.length > 0) {
    for (const b of balancos) if (b?.ano) anosSet.add(Number(b.ano))
    for (const d of dres) if (d?.ano) anosSet.add(Number(d.ano))
  }
  anosSet.add(ano)
  const anosLista = Array.from(anosSet)
    .filter((a) => Number.isFinite(a))
    .sort((a, b) => a - b)
    .slice(-6)

  const comparativoAnos: ComparativoAnoItem[] = anosLista.map((a) => {
    let receitaAno = 0
    let lucroAno = 0
    if (a === ano) {
      receitaAno = totalReceita
      lucroAno = totalLucro
    } else {
      const m = calcularDreGerencialMatriz(
        lancamentos,
        contas,
        gerarListaMeses(a, 1, 12),
        planoContas,
        { tipoRelatorio: 'dre' },
      )
      receitaAno = m?.grupos?.find((g) => g.classificacao === 'Receita')?.totalPeriodo || 0
      lucroAno = m?.lucroPrejuizo?.totalPeriodo || 0
    }
    const b = balancoDoAno(balancos, a)
    const calcB = b ? calcularBalanco(b) : null
    return {
      ano: a,
      receita: receitaAno,
      lucro: lucroAno,
      ativoTotal: calcB ? calcB.ativoTotal : null,
      patrimonioLiquido: calcB ? calcB.patrimonioLiquido : null,
    }
  })

  const temDados =
    totalReceita !== 0 ||
    totalDespesas !== 0 ||
    totalLucro !== 0 ||
    balancos.length > 0 ||
    comparativoAnos.some((c) => c.receita !== 0 || c.lucro !== 0)

  return {
    kpis,
    serieMensal,
    composicaoDespesas,
    comparativoAnos,
    totalReceita,
    totalDespesas,
    totalLucro,
    margemLiquidaAno,
    temDados,
  }
}
