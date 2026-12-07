import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCurrency, formatPercent } from '@/lib/financeCalculations'
import { MESES_ROTULOS } from '@/lib/analiseFaturamentoCalculo'
import type { DreMatrizResultado } from '@/lib/dreGerencialTypes'
import type { MargemContribuicaoResultado } from '@/lib/margemContribuicaoCalculo'
import type { FluxoCaixaDreResultado } from '@/lib/fluxoCaixaDreCalculo'

/**
 * Mini-gráficos mensais compactos dos resumos executivos da Tela Apresentação.
 * Mesmo padrão visual do mini-gráfico do bloco de Faturamento (altura h-28,
 * grid pontilhado, tooltip pt-BR, eixo Y oculto). Nenhum deles é clicável —
 * o drill-down segue ativo apenas nos blocos DRE (linhas de grupo) e
 * Faturamento (barras de mês).
 */

const CINZA_SEM_DADOS = '#cbd5e1'
const VERDE = '#10b981'
const AZUL = '#3b82f6'
const VERMELHO = '#ef4444'
const AMBAR = '#f59e0b'
const ROXO = '#8b5cf6'

const EIXO_MES_TAMANHO = 10
const ALTURA_GRAFICO = 'h-28'

function EixoMeses({ dados }: { dados: { mes: string }[] }) {
  return (
    <XAxis
      dataKey="mes"
      tick={{ fontSize: EIXO_MES_TAMANHO }}
      interval={0}
      tickLine={false}
      axisLine={false}
    />
  )
}

const tooltipProps = {
  formatter: (v: number | string) => formatCurrency(Number(v)),
  labelFormatter: (l: unknown) => `Mês: ${String(l)}`,
} as const

// ============================================================
// DRE Gerencial: Receita vs Despesas vs Lucro/Prejuízo por mês
// Receita = grupo 'Receita' (+ Receita Financeira, mesmo sinal);
// Despesas = Variável + Fixa + Financeira; Lucro = resultado do mês.
// ============================================================
export function useDadosGraficoDreMensal(dre: DreMatrizResultado | null, ano: number) {
  return useMemo(() => {
    if (!dre) return []
    return dre.meses.map((m) => {
      const valorGrupo = (classificacao: string) =>
        dre.grupos
          .filter((g) => g.classificacao === classificacao)
          .reduce((soma, g) => soma + (g.valoresPorMes[m.chave] || 0), 0)
      const receita = valorGrupo('Receita') + valorGrupo('Receita Financeira')
      const despesas =
        valorGrupo('Despesa Variável') +
        valorGrupo('Despesa Fixa') +
        valorGrupo('Despesa Financeira')
      return {
        mes: MESES_ROTULOS[m.mes - 1]?.sigla ?? String(m.mes),
        mesNumero: m.mes,
        receita,
        despesas,
        lucro: dre.lucroPrejuizo.valoresPorMes[m.chave] || 0,
        temMovimento: receita !== 0 || despesas !== 0,
        ano,
        chaveMes: m.chave,
      }
    })
  }, [dre, ano])
}

export type PontoDreMensal = ReturnType<typeof useDadosGraficoDreMensal>[number]

export function GraficoDreMensal({ dados, titulo }: { dados: PontoDreMensal[]; titulo: string }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {titulo}
      </div>
      <div className={`w-full ${ALTURA_GRAFICO}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <EixoMeses dados={dados} />
            <YAxis hide />
            <Tooltip {...tooltipProps} />
            <Bar dataKey="receita" name="Receitas" fill={VERDE} radius={[3, 3, 0, 0]} />
            <Bar dataKey="despesas" name="Despesas" fill={AZUL} radius={[3, 3, 0, 0]} />
            <Bar dataKey="lucro" name="Lucro/Prejuízo" radius={[3, 3, 0, 0]}>
              {dados.map((ponto) => (
                <Cell
                  key={ponto.chaveMes}
                  fill={
                    ponto.temMovimento ? (ponto.lucro >= 0 ? VERDE : VERMELHO) : CINZA_SEM_DADOS
                  }
                  fillOpacity={0.75}
                />
              ))}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ============================================================
// Rentabilidade: linha da margem líquida mensal (%) — vem de
// dre.margemLiquidaPorMes (mesma entrada dos indicadores do bloco).
// ============================================================
export function useDadosGraficoMargemMensal(dre: DreMatrizResultado | null, ano: number) {
  return useMemo(() => {
    if (!dre) return []
    return dre.meses.map((m) => ({
      mes: MESES_ROTULOS[m.mes - 1]?.sigla ?? String(m.mes),
      mesNumero: m.mes,
      margem: dre.margemLiquidaPorMes[m.chave] ?? null,
      ano,
      chaveMes: m.chave,
    }))
  }, [dre, ano])
}

export type PontoMargemMensal = ReturnType<typeof useDadosGraficoMargemMensal>[number]

export function GraficoMargemMensal({
  dados,
  titulo,
}: {
  dados: PontoMargemMensal[]
  titulo: string
}) {
  const temAlgumPonto = dados.some((p) => p.margem !== null)
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {titulo}
      </div>
      {temAlgumPonto ? (
        <div className={`w-full ${ALTURA_GRAFICO}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <EixoMeses dados={dados} />
              <YAxis hide />
              <Tooltip
                formatter={(v: number | string) => formatPercent(Number(v), 2)}
                labelFormatter={(l: unknown) => `Mês: ${String(l)}`}
              />
              {/* 0% visível para separar margem positiva de negativa */}
              <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
              <Line
                type="monotone"
                dataKey="margem"
                name="Margem líquida"
                stroke={ROXO}
                strokeWidth={2}
                dot={{ r: 2 }}
                // Meses sem receita ficam sem ponto (nunca zero enganoso)
                connectNulls={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-28 items-center justify-center text-xs text-muted-foreground">
          Margem líquida mensal indisponível — sem receita nos meses do exercício.
        </div>
      )}
    </div>
  )
}

// ============================================================
// Margem de Contribuição: barras mensais da MC (receita − variáveis).
// ============================================================
export interface PontoMargemContribuicaoMensal {
  mes: string
  mesNumero: number
  valor: number
  temMovimento: boolean
  chaveMes: string
}

export function GraficoMargemContribuicaoMensal({
  dados,
  titulo,
}: {
  dados: PontoMargemContribuicaoMensal[]
  titulo: string
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {titulo}
      </div>
      <div className={`w-full ${ALTURA_GRAFICO}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <EixoMeses dados={dados} />
            <YAxis hide />
            <Tooltip {...tooltipProps} />
            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
            <Bar dataKey="valor" name="Margem de contribuição" radius={[3, 3, 0, 0]}>
              {dados.map((ponto) => (
                <Cell
                  key={ponto.chaveMes}
                  fill={
                    ponto.temMovimento ? (ponto.valor >= 0 ? VERDE : VERMELHO) : CINZA_SEM_DADOS
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ============================================================
// Margem de Contribuição: série mensal pronta do motor oficial
// (receita − despesas variáveis, do anoAtivo) — sem nova consulta.
// ============================================================
export function useDadosGraficoMargemContribuicao(
  mc: MargemContribuicaoResultado['anoAtivo'],
  ano: number,
) {
  return useMemo(() => {
    if (!mc) return []
    return mc.meses.map((m) => ({
      mes: MESES_ROTULOS[m.mes - 1]?.sigla ?? String(m.mes),
      mesNumero: m.mes,
      valor: m.margemValor,
      temMovimento: m.temMovimento,
      chaveMes: m.chave,
    }))
  }, [mc, ano])
}

// ============================================================
// Fluxo de Caixa DRE: entradas vs saídas (barras) + saldo
// acumulado (linha).
// ============================================================
export interface PontoFluxoMensal {
  mes: string
  mesNumero: number
  entradas: number
  saidas: number
  saldoAcumulado: number
  temMovimento: boolean
  chaveMes: string
}

export function useDadosGraficoFluxoMensal(fluxo: FluxoCaixaDreResultado | null, ano: number) {
  return useMemo(() => {
    if (!fluxo) return []
    return fluxo.meses.map((m) => {
      const entradas =
        (fluxo.entradasOperacionais.valoresPorMes[m.chave] || 0) +
        (fluxo.entradasFinanceiras.valoresPorMes[m.chave] || 0)
      const saidas =
        Math.abs(fluxo.saidasOperacionais.valoresPorMes[m.chave] || 0) +
        Math.abs(fluxo.saidasFinanceiras.valoresPorMes[m.chave] || 0)
      return {
        mes: MESES_ROTULOS[m.mes - 1]?.sigla ?? String(m.mes),
        mesNumero: m.mes,
        entradas,
        saidas,
        saldoAcumulado: fluxo.saldoAcumulado.valoresPorMes[m.chave] || 0,
        temMovimento: entradas !== 0 || saidas !== 0,
        chaveMes: m.chave,
        ano,
      }
    })
  }, [fluxo, ano])
}

export function GraficoFluxoCaixaMensal({
  dados,
  titulo,
}: {
  dados: PontoFluxoMensal[]
  titulo: string
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {titulo}
      </div>
      <div className={`w-full ${ALTURA_GRAFICO}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <EixoMeses dados={dados} />
            <YAxis hide />
            <Tooltip {...tooltipProps} />
            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
            <Bar dataKey="entradas" name="Entradas" fill={VERDE} radius={[3, 3, 0, 0]} />
            <Bar dataKey="saidas" name="Saídas" fill={AMBAR} radius={[3, 3, 0, 0]} />
            <Line
              type="monotone"
              dataKey="saldoAcumulado"
              name="Saldo acumulado"
              stroke={AZUL}
              strokeWidth={2}
              dot={{ r: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
