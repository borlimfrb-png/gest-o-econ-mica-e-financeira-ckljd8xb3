import { describe, it, expect } from 'vitest'
import {
  calcularComparativoKpisAnoAnterior,
  variacaoSetaETextoKpi,
} from './comparativoIndicadoresCliente'
import type { ItemIndicadorFinanceiro } from './indicadoresFinanceirosCalculo'

function ind(id: string, valor: number | null): ItemIndicadorFinanceiro {
  // Unidade irrelevante para a comparação — o cálculo só usa o valor.
  return {
    id,
    nome: id,
    sigla: id.toUpperCase(),
    categoria: 'Liquidez',
    formula: '',
    explicacao: '',
    valor,
    unidade: 'multiplo',
    status: 'Indefinido',
    badgeVariant: 'slate',
    temDadosBalanco: true,
    detalhesCalculo: {
      numerador: { label: 'n', valor: 0 },
      denominador: { label: 'd', valor: 0 },
    },
  } as ItemIndicadorFinanceiro
}

describe('Comparativo YoY dos KPIs (Indicadores-Chave & Vendas)', () => {
  it('calcula Δ% e favorabilidade de margem (sobe = verde)', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('margem_liquida', 14)] },
      { indicadores: [ind('margem_liquida', 10)] },
    )
    const comp = mapa.get('margem_liquida')
    expect(comp?.valorAnoAnterior).toBe(10)
    expect(comp?.deltaPercentual).toBeCloseTo(40)
    expect(comp?.favoravel).toBe(true)
    const seta = variacaoSetaETextoKpi(comp)
    expect(seta?.seta).toBe('▲')
    expect(seta?.classeCor).toContain('emerald')
    expect(seta?.texto).toBe('+40,0%')
  })

  it('inverte a favorabilidade para endividamento (sobe = vermelho)', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('endividamento_geral', 55)] },
      { indicadores: [ind('endividamento_geral', 40)] },
    )
    const seta = variacaoSetaETextoKpi(mapa.get('endividamento_geral'))
    expect(seta?.seta).toBe('▲')
    expect(seta?.classeCor).toContain('red')
  })

  it('PMR menor que o ano anterior é verde (favorável quando menor)', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('pmr', 30)] },
      { indicadores: [ind('pmr', 45)] },
    )
    const seta = variacaoSetaETextoKpi(mapa.get('pmr'))
    expect(seta?.seta).toBe('▼')
    expect(seta?.classeCor).toContain('emerald')
    expect(seta?.texto).toBe('-33,3%')
  })

  it('ano anterior sem dados → valor null e SEM Δ% (nunca zero)', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('liquidez_corrente', 1.5)] },
      { indicadores: [ind('liquidez_corrente', null)] },
    )
    const comp = mapa.get('liquidez_corrente')
    expect(comp?.valorAnoAnterior).toBeNull()
    expect(comp?.deltaPercentual).toBeNull()
    expect(comp?.favoravel).toBeNull()
    expect(variacaoSetaETextoKpi(comp)).toBeNull()
  })

  it('ano anterior zerado → sem Δ% (base infinita não é comparação)', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('margem_bruta', 60)] },
      { indicadores: [ind('margem_bruta', 0)] },
    )
    const comp = mapa.get('margem_bruta')
    expect(comp?.valorAnoAnterior).toBe(0)
    expect(comp?.deltaPercentual).toBeNull()
  })

  it('painel do ano anterior vazio (ano < 1990) → todos os KPIs sem comparação', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('roe', 12), ind('liquidez_corrente', 2)] },
      { indicadores: [] },
    )
    expect(mapa.get('roe')?.valorAnoAnterior).toBeNull()
    expect(mapa.get('roe')?.deltaPercentual).toBeNull()
    expect(mapa.get('liquidez_corrente')?.valorAnoAnterior).toBeNull()
  })

  it('indicador atual sem valor, mas com valor no ano anterior → mostra o valor, sem Δ%', () => {
    const mapa = calcularComparativoKpisAnoAnterior(
      { indicadores: [ind('liquidez_seca', null)] },
      { indicadores: [ind('liquidez_seca', 1.2)] },
    )
    const comp = mapa.get('liquidez_seca')
    expect(comp?.valorAnoAnterior).toBe(1.2)
    expect(comp?.deltaPercentual).toBeNull()
    expect(variacaoSetaETextoKpi(comp)).toBeNull()
  })
})
