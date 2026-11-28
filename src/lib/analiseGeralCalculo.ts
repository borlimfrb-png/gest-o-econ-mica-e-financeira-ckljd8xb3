/**
 * Motor determinístico (sem IA) da tela "Análise Geral" (/planejamento/analise-geral).
 *
 * REUSA os motores oficiais (nenhuma fórmula duplicada):
 * - catalogoApresentacaoIndicadores.ts — catálogo com os 29 indicadores e as
 *   extratoras oficiais (via calcularIndicadoresDoAno do agregador Planejamento).
 * - dreGerencialCalculo.ts — matriz DRE Gerencial (mesma fonte da DRE Gerencial).
 * - fluxoCaixaDreCalculo.ts — Fluxo de Caixa DRE (entradas/saídas/saldo).
 * - comparativoIndicadoresAnuais.ts — seleção do melhor balanço do exercício.
 *
 * Anos/contas sem dados rendem null — nunca zero enganoso.
 */
import type {
  BalancoRecord,
  BscKpiRecord,
  ContaRecord,
  DreRecord,
  LancamentoRecord,
  PlanoContaRecord,
} from '@/types/finance'
import { gerarListaMeses, type DreMatrizResultado } from './dreGerencialTypes'
// Re-export exigido por outros módulos (o QA 0.0.450 quebrava sem ele)
export type { DreMatrizResultado } from './dreGerencialTypes'
import { calcularDreGerencialMatriz } from './dreGerencialCalculo'
import { calcularFluxoCaixaDre } from './fluxoCaixaDreCalculo'
import { calcularIndicadoresDoAno, type IndicadorAnoPlanejamento } from './indicadoresPlanejamento'
import { selecionarMelhorBalancoDoAno } from './comparativoIndicadoresAnuais'
import { CATALOGO_INDICADORES } from './catalogoApresentacaoIndicadores'
import type { ReferenciaMercado } from '@/components/indicadores/benchmarkHub'

export type StatusGeral = 'bom' | 'atencao' | 'ruim' | 'sem_dados'
export type ImpactoPlano = 'Alto' | 'Médio' | 'Baixo'

export interface ItemDiagnostico {
  indicadorId: string
  nome: string
  sigla: string
  valorTexto: string
  status: StatusGeral
  /** Motivo em pt-BR com o limiar estourado (ex.: "0,72 — abaixo do mínimo 1,00"). */
  motivo: string
}

export interface AcaoPlano {
  titulo: string
  texto: string
  impacto: ImpactoPlano
  origem: string
}

export interface ResumoFluxoGeral {
  entradasOperacionais: number
  saidasOperacionais: number
  geracaoOperacional: number
  entradasFinanceiras: number
  saidasFinanceiras: number
  geracaoFinanceira: number
  totalPeriodo: number
  saldoFinal: number
}

export interface AnaliseGeralResultado {
  ano: number
  temDados: boolean
  temDre: boolean
  temBalanco: boolean
  faturamento: number | null
  lucro: number | null
  margemLucroPct: number | null
  fluxo: ResumoFluxoGeral | null
  /** Total do período do Fluxo de Caixa DRE (realizado da Meta de Fluxo). */
  fluxoTotal: number | null
  indicadores: IndicadorAnoPlanejamento[]
  bons: ItemDiagnostico[]
  atencao: ItemDiagnostico[]
  ruins: ItemDiagnostico[]
  plano: AcaoPlano[]
}

// ---------- Formatação ----------
export const formatBrl = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const formatPct = (v: number | null | undefined, dec = 1): string =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}%`

function statusDe(statusCatalogo: string): StatusGeral {
  if (statusCatalogo === 'verde') return 'bom'
  if (statusCatalogo === 'ambar') return 'atencao'
  if (statusCatalogo === 'vermelho') return 'ruim'
  return 'sem_dados'
}

/** Frase curta do limiar da faixa (ex.: "< 1,00 (Vermelho: ...)"). */
function limiarFaixa(indicadorId: string, statusCat: string): string {
  const item = CATALOGO_INDICADORES.find((i) => i.id === indicadorId)
  if (!item) return ''
  const bruto =
    statusCat === 'vermelho'
      ? item.faixas.critico
      : statusCat === 'ambar'
        ? item.faixas.atencao
        : item.faixas.ideal
  // Corta no parêntese explicativo para ficar curto: ">= 1,20"
  const corte = bruto.indexOf('(')
  return (corte > 0 ? bruto.slice(0, corte) : bruto).trim()
}

// ---------- DRE do exercício (mesma regra do Painel de Indicadores) ----------
function converterMatrizParaDre(
  matriz: DreMatrizResultado,
  ano: number,
  empresa: string,
): DreRecord {
  let receita = 0
  let despVar = 0
  let despFix = 0
  let despFin = 0
  let recFin = 0
  for (const g of matriz.grupos) {
    if (g.classificacao === 'Receita') receita = g.totalPeriodo
    else if (g.classificacao === 'Despesa Variável') despVar = g.totalPeriodo
    else if (g.classificacao === 'Despesa Fixa') despFix = g.totalPeriodo
    else if (g.classificacao === 'Despesa Financeira') despFin = g.totalPeriodo
    else if (g.classificacao === 'Receita Financeira') recFin = g.totalPeriodo
  }
  const naoClassificados = matriz.naoClassificados?.totalPeriodo || 0
  return {
    id: `dre-analise-geral-${empresa}-${ano}`,
    collectionId: 'dre',
    collectionName: 'dre',
    created: '',
    updated: '',
    empresa,
    ano,
    mes: 12,
    receita_bruta: receita,
    deducoes_receita: 0,
    custo_mercadorias: despVar,
    despesas_operacionais: despFix + naoClassificados,
    despesas_financeiras: despFin,
    outras_receitas_despesas: recFin,
    imposto_renda: 0,
  }
}

export function calcularLucroDre(d: DreRecord): number {
  return (
    (d.receita_bruta || 0) -
    (d.deducoes_receita || 0) -
    (d.custo_mercadorias || 0) -
    (d.despesas_operacionais || 0) -
    (d.despesas_financeiras || 0) +
    (d.outras_receitas_despesas || 0) -
    (d.imposto_renda || 0)
  )
}

// ---------- Plano de ação por regras ----------
function acoesParaIndicador(
  ind: IndicadorAnoPlanejamento,
  ctx: { faturamento: number | null; lucro: number | null; fluxo: ResumoFluxoGeral | null },
): AcaoPlano[] {
  const nomeL = ind.nome.toLowerCase()
  const vermelho = ind.status === 'vermelho'
  const ambar = ind.status === 'ambar'
  if (!vermelho && !ambar) return []
  const impacto: ImpactoPlano = vermelho ? 'Alto' : 'Médio'
  const valor = ind.texto_exibicao
  const limite = limiarFaixa(ind.id, ind.status)
  const base = `${ind.nome} (${ind.sigla}) está em ${valor}, fora da faixa saudável${limite ? ` (${limite})` : ''}.`

  if (/liquidez/.test(nomeL)) {
    return [
      {
        titulo: vermelho ? `Renegociar passivo de curto prazo` : `Ajustar folga de liquidez`,
        texto: `${base} Negocie prazos maiores com fornecedores, transforme dívidas de curto em longo prazo e acelere o recebimento de duplicatas para recompor a folga de caixa.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/endividamento/.test(nomeL)) {
    const despFin = ctx.fluxo?.saidasFinanceiras ?? null
    return [
      {
        titulo: 'Reduzir endividamento e custo financeiro',
        texto: `${base} Renegocie dívidas mais caras, priorize amortização das de curto prazo${despFin && despFin > 0 ? ` (as despesas financeiras consumiram ${formatBrl(despFin)} no período)` : ''} e evite novas captações para despesas operacionais.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/cobertura/.test(nomeL)) {
    return [
      {
        titulo: 'Reestruturar dívidas para caber no resultado',
        texto: `${base} Substitua parcelas que comprometem o caixa por prazos compatíveis com o resultado operacional e revise contratos de crédito com juros elevados.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/margem/.test(nomeL)) {
    return [
      {
        titulo: vermelho ? `Recuperar margem com preço e custo` : `Melhorar margem`,
        texto: `${base}${ctx.faturamento && ctx.faturamento > 0 ? ` Com faturamento de ${formatBrl(ctx.faturamento)} no período,` : ''} revise o preço de venda e o markup dos produtos de menor margem, renegocie o custo das matérias-primas e elimine desperdícios na produção.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/recebimento|pmr/.test(nomeL)) {
    return [
      {
        titulo: 'Acelerar o recebimento de vendas',
        texto: `${base} Reduza o prazo médio concedido aos clientes, ofereça desconto para pagamento à vista e coloque uma rotina de cobrança ativa das duplicatas vencidas.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/pagamento|pmp/.test(nomeL)) {
    return [
      {
        titulo: 'Negociar prazos com fornecedores',
        texto: `${base} Alongue o prazo médio de pagamento junto aos fornecedores para o caixa da operação trabalhar um ciclo mais curto.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/estocagem|estoque|pme/.test(nomeL)) {
    return [
      {
        titulo: 'Reduzir capital parado em estoques',
        texto: `${base} Faça promoções/liquidação de itens de baixo giro, reduza lotes de compra e alinhe as compras ao ritmo real de vendas para liberar caixa.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/ciclo/.test(nomeL)) {
    return [
      {
        titulo: 'Encurtar o ciclo de conversão de caixa',
        texto: `${base} Trabalhe simultaneamente recebimento mais rápido, pagamento mais longo e estoque enxuto — cada dia a menos libera caixa no período.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/ponto de equil/.test(nomeL)) {
    return [
      {
        titulo: 'Reduzir o ponto de equilíbrio',
        texto: `${base} Corte despesas fixas que não geram receita e melhore a margem de contribuição para a empresa precisar vender menos para empatar.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  if (/giro/.test(nomeL)) {
    return [
      {
        titulo: 'Aumentar o giro dos ativos',
        texto: `${base} Avalie venda de ativos ociosos e o melhor aproveitamento da estrutura atual antes de novos investimentos.`,
        impacto,
        origem: ind.sigla,
      },
    ]
  }
  // Demais indicadores (rentabilidade genérica, valuation, BSC, solvência)
  return [
    {
      titulo: vermelho ? `Plano de correção: ${ind.nome}` : `Monitorar: ${ind.nome}`,
      texto: `${base} Acompanhe este indicador mensalmente e ataque as causas apontadas nas ações de margem, liquidez e caixa deste plano.`,
      impacto,
      origem: ind.sigla,
    },
  ]
}

function montarPlano(
  indicadores: IndicadorAnoPlanejamento[],
  ctx: {
    faturamento: number | null
    lucro: number | null
    margemLucroPct: number | null
    fluxo: ResumoFluxoGeral | null
    metaLucro?: number | null
    metaFaturamento?: number | null
    metaFluxo?: number | null
  },
): AcaoPlano[] {
  const acoes: AcaoPlano[] = []

  // Regras de caixa (Fluxo de Caixa DRE)
  if (ctx.fluxo) {
    if (ctx.fluxo.totalPeriodo < 0) {
      acoes.push({
        titulo: 'Estancar a saída líquida de caixa',
        texto: `O Fluxo de Caixa do período fechou em ${formatBrl(ctx.fluxo.totalPeriodo)} (saldo final acumulado de ${formatBrl(ctx.fluxo.saldoFinal)}). Priorize o recebimento das duplicatas, renegocie vencimentos das obrigações e adie investimentos não essenciais até o saldo voltar a ficar positivo.`,
        impacto: 'Alto',
        origem: 'Fluxo de Caixa',
      })
    }
    if (ctx.fluxo.geracaoOperacional < 0) {
      acoes.push({
        titulo: 'Fazer a operação gerar caixa',
        texto: `A geração operacional de caixa foi de ${formatBrl(ctx.fluxo.geracaoOperacional)}: as saídas operacionais (${formatBrl(ctx.fluxo.saidasOperacionais)}) superam as entradas (${formatBrl(ctx.fluxo.entradasOperacionais)}). Revise a margem de contribuição dos produtos e corte despesas variáveis e fixas pelo Estudo por Grupo de Despesas.`,
        impacto: 'Alto',
        origem: 'Fluxo de Caixa',
      })
    }
    if (
      ctx.faturamento &&
      ctx.faturamento > 0 &&
      ctx.fluxo.saidasOperacionais / ctx.faturamento > 0.8 &&
      ctx.fluxo.geracaoOperacional >= 0
    ) {
      acoes.push({
        titulo: 'Reduzir o peso das despesas sobre o faturamento',
        texto: `As saídas operacionais (${formatBrl(ctx.fluxo.saidasOperacionais)}) consomem ${formatPct((ctx.fluxo.saidasOperacionais / ctx.faturamento) * 100)} do faturamento (${formatBrl(ctx.faturamento)}). Mapeie as 5 maiores contas por grupo de despesa e estabeleça meta de corte para as próximas 2 rodadas.`,
        impacto: 'Médio',
        origem: 'Fluxo de Caixa',
      })
    }
  }

  // Lucro negativo
  if (ctx.lucro !== null && ctx.lucro < 0) {
    acoes.push({
      titulo: 'Reverter o prejuízo do exercício',
      texto: `O Lucro do período está em ${formatBrl(ctx.lucro)}${ctx.margemLucroPct !== null ? ` (margem líquida de ${formatPct(ctx.margemLucroPct)})` : ''}. Monte um plano de recuperação em duas frentes: recomposição de preço/mix e bloqueio de novas despesas fixas até o resultado voltar ao positivo.`,
      impacto: 'Alto',
      origem: 'DRE',
    })
  }

  // Lacunas das metas (coleção metas_lucro, campo tipo): menciona a diferença
  // quando o realizado ainda não alcançou a meta do ano.
  const lacunaMeta = (
    titulo: string,
    textoContexto: string,
    realizado: number,
    meta: number,
    origem: string,
  ): AcaoPlano => {
    const lacuna = meta - realizado
    const atingimento = (realizado / meta) * 100
    return {
      titulo,
      texto: `${textoContexto} está ${formatBrl(lacuna)} abaixo da meta do ano (${formatBrl(meta)}) — ${formatPct(atingimento)} da meta atingida.`,
      impacto: lacuna / meta > 0.25 ? 'Alto' : 'Médio',
      origem,
    }
  }
  if (ctx.metaLucro && ctx.metaLucro > 0 && ctx.lucro !== null && ctx.lucro < ctx.metaLucro) {
    const acao = lacunaMeta(
      'Fechar a lacuna até a Meta de Lucro',
      `O Lucro realizado (${formatBrl(ctx.lucro)})`,
      ctx.lucro,
      ctx.metaLucro,
      'Meta de Lucro',
    )
    acoes.push({
      ...acao,
      texto: `${acao.texto} Revise preço/mix e as despesas dos grupos de maior peso para recompor o resultado.`,
    })
  }
  if (
    ctx.metaFaturamento &&
    ctx.metaFaturamento > 0 &&
    ctx.faturamento !== null &&
    ctx.faturamento < ctx.metaFaturamento
  ) {
    const acao = lacunaMeta(
      'Fechar a lacuna até a Meta de Faturamento',
      `O Faturamento realizado (${formatBrl(ctx.faturamento)})`,
      ctx.faturamento,
      ctx.metaFaturamento,
      'Meta de Faturamento',
    )
    acoes.push({
      ...acao,
      texto: `${acao.texto} Revise o pipeline comercial, o preço médio de venda e o mix de produtos para ampliar a receita bruta.`,
    })
  }
  if (ctx.metaFluxo && ctx.metaFluxo > 0 && ctx.fluxo && ctx.fluxo.totalPeriodo < ctx.metaFluxo) {
    const acao = lacunaMeta(
      'Fechar a lacuna até a Meta de Fluxo de Caixa',
      `O Fluxo de Caixa realizado (${formatBrl(ctx.fluxo.totalPeriodo)})`,
      ctx.fluxo.totalPeriodo,
      ctx.metaFluxo,
      'Meta de Fluxo de Caixa',
    )
    acoes.push({
      ...acao,
      texto: `${acao.texto} Acelere o recebimento de duplicatas, renegocie prazos com fornecedores e adie saídas não essenciais para recompor o caixa.`,
    })
  }

  // Regras por indicador (prioriza vermelhos)
  for (const ind of indicadores) {
    acoes.push(...acoesParaIndicador(ind, ctx))
  }

  const ordem: Record<ImpactoPlano, number> = { Alto: 0, Médio: 1, Baixo: 2 }
  return acoes
    .sort(
      (a, b) => ordem[a.impacto] - ordem[b.impacto] || a.origem.localeCompare(b.origem, 'pt-BR'),
    )
    .slice(0, 9)
}

// ---------- Função principal ----------
export function calcularAnaliseGeral(params: {
  empresaId: string
  ano: number
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas: PlanoContaRecord[]
  dres: DreRecord[]
  balancos: BalancoRecord[]
  bscKpis?: BscKpiRecord[]
  /** Metas do ano (coleção metas_lucro, campo tipo), quando definidas. */
  metaLucro?: number | null
  metaFaturamento?: number | null
  metaFluxo?: number | null
}): AnaliseGeralResultado {
  const {
    empresaId,
    ano,
    lancamentos,
    contas,
    planoContas,
    dres,
    balancos,
    bscKpis,
    metaLucro,
    metaFaturamento,
    metaFluxo,
  } = params

  const lancsDoAno = lancamentos.filter((l) => {
    if (!l.data) return false
    return Number(String(l.data).slice(0, 4)) === Number(ano)
  })

  // DRE do exercício: motor DRE Gerencial via lançamentos, com fallback para a coleção dre
  let dreRecord: DreRecord | null = null
  if (lancsDoAno.length > 0) {
    const matriz = calcularDreGerencialMatriz(
      lancsDoAno,
      contas,
      gerarListaMeses(Number(ano), 1, 12),
      planoContas,
    )
    dreRecord = converterMatrizParaDre(matriz, Number(ano), empresaId)
  } else {
    dreRecord = dres.find((d) => Number(d.ano) === Number(ano)) || null
  }

  // Fluxo de Caixa DRE resumido — só com lançamentos reais (nunca inventado)
  let fluxo: ResumoFluxoGeral | null = null
  if (lancsDoAno.length > 0) {
    const fc = calcularFluxoCaixaDre(
      lancsDoAno,
      contas,
      gerarListaMeses(Number(ano), 1, 12),
      planoContas,
    )
    fluxo = {
      entradasOperacionais: fc.entradasOperacionais.totalPeriodo,
      saidasOperacionais: fc.saidasOperacionais.totalPeriodo,
      geracaoOperacional: fc.geracaoOperacional.totalPeriodo,
      entradasFinanceiras: fc.entradasFinanceiras.totalPeriodo,
      saidasFinanceiras: fc.saidasFinanceiras.totalPeriodo,
      geracaoFinanceira: fc.geracaoFinanceira.totalPeriodo,
      totalPeriodo: fc.fluxoCaixaTotal.totalPeriodo,
      saldoFinal: fc.saldoAcumulado.saldoFinal,
    }
  }

  const faturamento = dreRecord ? dreRecord.receita_bruta || null : null
  const lucro = dreRecord ? calcularLucroDre(dreRecord) : null
  const margemLucroPct =
    faturamento && faturamento !== 0 && lucro !== null ? (lucro / faturamento) * 100 : null

  // 29 indicadores pelo agregador oficial do Planejamento Econômico
  const { temDre, temBalanco, indicadores } = calcularIndicadoresDoAno({
    dres,
    balancos,
    ano: Number(ano),
    anoAnterior: Number(ano) - 1,
    bscKpis,
  })

  // Diagnóstico com motivo
  const bons: ItemDiagnostico[] = []
  const atencao: ItemDiagnostico[] = []
  const ruins: ItemDiagnostico[] = []
  for (const ind of indicadores) {
    const st = statusDe(ind.status)
    if (st === 'sem_dados') continue
    const limite = limiarFaixa(ind.id, ind.status)
    const motivo = `${ind.texto_exibicao}${limite ? ` — referência saudável ${limite}` : ''}`
    const item: ItemDiagnostico = {
      indicadorId: ind.id,
      nome: ind.nome,
      sigla: ind.sigla,
      valorTexto: ind.texto_exibicao,
      status: st,
      motivo,
    }
    if (st === 'bom') bons.push(item)
    else if (st === 'atencao') atencao.push(item)
    else ruins.push(item)
  }

  const temDados = Boolean(dreRecord) || temBalanco || lancsDoAno.length > 0

  return {
    ano: Number(ano),
    temDados,
    temDre,
    temBalanco,
    faturamento,
    lucro,
    margemLucroPct,
    fluxo,
    fluxoTotal: fluxo ? fluxo.totalPeriodo : null,
    indicadores,
    bons,
    atencao,
    ruins,
    plano: temDados
      ? montarPlano(indicadores, {
          faturamento,
          lucro,
          margemLucroPct,
          fluxo,
          metaLucro: metaLucro ?? null,
          metaFaturamento: metaFaturamento ?? null,
          metaFluxo: metaFluxo ?? null,
        })
      : [],
  }
}

// ---------- Comparativo entre anos ----------
export interface AnoResumoGeral {
  ano: number
  faturamento: number | null
  lucro: number | null
  fluxoTotal: number | null
}

/**
 * Resumo de um exercício para o comparativo entre anos da Análise Geral:
 * Faturamento, Lucro e Fluxo de Caixa (total do período) — null quando o ano
 * não tem dados (nunca zero enganoso). Reusa exatamente os cálculos da análise
 * do ano ativo (mesma DRE via lançamentos + fluxoCaixaDreCalculo).
 */
export function calcularResumoAno(params: {
  empresaId: string
  ano: number
  lancamentos: LancamentoRecord[]
  contas?: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  dres?: DreRecord[]
  balancos?: BalancoRecord[]
}): AnoResumoGeral {
  const { empresaId, ano, lancamentos } = params
  const contas = params.contas ?? []
  const planoContas = params.planoContas ?? []
  const dres = params.dres ?? []
  const lancsDoAno = lancamentos.filter((l) => {
    if (!l.data) return false
    return Number(String(l.data).slice(0, 4)) === Number(ano)
  })

  let dreRecord: DreRecord | null = null
  let fluxoTotal: number | null = null
  if (lancsDoAno.length > 0) {
    const matriz = calcularDreGerencialMatriz(
      lancsDoAno,
      contas,
      gerarListaMeses(ano, 1, 12),
      planoContas,
    )
    dreRecord = converterMatrizParaDre(matriz, ano, empresaId)
    fluxoTotal = calcularFluxoCaixaDre(lancsDoAno, contas, gerarListaMeses(ano, 1, 12), planoContas)
      .fluxoCaixaTotal.totalPeriodo
  } else {
    dreRecord = dres.find((d) => Number(d.ano) === Number(ano)) || null
  }

  const faturamento = dreRecord ? dreRecord.receita_bruta || null : null
  const lucro = dreRecord ? calcularLucroDre(dreRecord) : null
  return { ano, faturamento, lucro, fluxoTotal }
}

/** Variação % ano vs ano anterior da lista ((atual − anterior) / |anterior| × 100); null sem base. */
export function variacaoPercentual(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null || !Number.isFinite(atual) || !Number.isFinite(anterior))
    return null
  if (anterior === 0) return null
  return ((atual - anterior) / Math.abs(anterior)) * 100
}

// ---------- Benchmark vs indicador (resolverReferenciaMercado) ----------
type TipoFormatoBench = 'pct' | 'mult' | 'dias'
const MAPA_BENCH: { teste: RegExp; campo: keyof ReferenciaMercado; tipo: TipoFormatoBench }[] = [
  { teste: /liquidez corrente/i, campo: 'liquidezCorrente', tipo: 'mult' },
  { teste: /liquidez seca/i, campo: 'liquidezSeca', tipo: 'mult' },
  { teste: /liquidez imediata/i, campo: 'liquidezImediata', tipo: 'mult' },
  { teste: /liquidez geral/i, campo: 'liquidezGeral', tipo: 'mult' },
  { teste: /margem bruta/i, campo: 'margemBruta', tipo: 'pct' },
  { teste: /margem operacional/i, campo: 'margemOperacional', tipo: 'pct' },
  { teste: /margem líquida|margem liquida/i, campo: 'margemLiquida', tipo: 'pct' },
  { teste: /ebitda/i, campo: 'margemEbitda', tipo: 'pct' },
  { teste: /roe/i, campo: 'roe', tipo: 'pct' },
  { teste: /\broa\b/i, campo: 'roa', tipo: 'pct' },
  { teste: /endividamento/i, campo: 'endividamentoGeral', tipo: 'pct' },
  { teste: /cobertura/i, campo: 'coberturaJuros', tipo: 'mult' },
  { teste: /recebimento|pmr/i, campo: 'pmr', tipo: 'dias' },
  { teste: /pagamento|pmp/i, campo: 'pmp', tipo: 'dias' },
  { teste: /estocagem|pme/i, campo: 'pme', tipo: 'dias' },
  { teste: /ciclo financeiro|ccc/i, campo: 'cicloFinanceiro', tipo: 'dias' },
  { teste: /giro/i, campo: 'giroAtivo', tipo: 'mult' },
  { teste: /wacc/i, campo: 'wacc', tipo: 'pct' },
]

/** Benchmark de mercado para o indicador, ou null quando não há referência compatível. */
export function referenciaParaIndicador(
  ind: IndicadorAnoPlanejamento,
  ref: ReferenciaMercado | null,
): string | null {
  if (!ref) return null
  const nomeL = ind.nome.toLowerCase()
  const regra = MAPA_BENCH.find((m) => m.teste.test(nomeL))
  if (!regra) return null
  const bruto = ref[regra.campo]
  if (bruto === undefined || bruto === null || !Number.isFinite(Number(bruto))) return null
  const v = Number(bruto)
  if (regra.tipo === 'pct') return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
  if (regra.tipo === 'dias')
    return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} dias`
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`
}
