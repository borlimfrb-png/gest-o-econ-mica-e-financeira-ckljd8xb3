import { describe, it, expect } from 'vitest'
import { calcularComprasPeriodo, calcularPrazosMedios, rotuloOrigemCompras } from './prazosMedios'

describe('calcularComprasPeriodo', () => {
  it('deriva compras pela variação de estoques (CMV + EF − EI)', () => {
    // Estoque subiu de 100 para 150 com CMV de 1000 → comprou 1050
    const r = calcularComprasPeriodo(1000, 150, 100)
    expect(r.compras).toBe(1050)
    expect(r.aproximado).toBe(false)
  })

  it('estoque caiu: compras menores que o CMV', () => {
    // Estoque caiu de 200 para 150 com CMV 1000 → comprou 950
    const r = calcularComprasPeriodo(1000, 150, 200)
    expect(r.compras).toBe(950)
    expect(r.aproximado).toBe(false)
  })

  it('sem estoque anterior, aproxima pelo CMV e sinaliza', () => {
    const r = calcularComprasPeriodo(1000, 150, null)
    expect(r.compras).toBe(1000)
    expect(r.aproximado).toBe(true)
  })

  it('nunca devolve compras negativas', () => {
    // Estoque caiu 500 com CMV 100 → compras = -400, impossível
    const r = calcularComprasPeriodo(100, 0, 500)
    expect(r.compras).toBe(0)
    expect(r.aproximado).toBe(false)
  })

  it('trata valores ausentes como zero', () => {
    const r = calcularComprasPeriodo(0, 0, 0)
    expect(r.compras).toBe(0)
    expect(r.aproximado).toBe(false)
  })
})

describe('calcularPrazosMedios', () => {
  const base = {
    contasReceber: 300000,
    fornecedores: 150000,
    estoques: 200000,
    receitaBruta: 1200000,
    cmv: 600000,
    estoquesAnterior: 100000,
  }

  it('calcula PMR, PMP e PME com a mesma base de 360 dias', () => {
    const r = calcularPrazosMedios(base)

    // PMR = 300.000 / 1.200.000 × 360 = 90 dias
    expect(r.pmr).toBeCloseTo(90, 6)
    // Compras = 600.000 + (200.000 − 100.000) = 700.000
    expect(r.bases.compras).toBe(700000)
    // PMP = 150.000 / 700.000 × 360 ≈ 77,14 dias
    expect(r.pmp).toBeCloseTo((150000 / 700000) * 360, 6)
    // PME = 200.000 / 600.000 × 360 = 120 dias
    expect(r.pme).toBeCloseTo(120, 6)
    expect(r.pmpAproximado).toBe(false)
  })

  it('ciclo operacional = PME + PMR e ciclo financeiro = CO − PMP', () => {
    const r = calcularPrazosMedios(base)
    expect(r.cicloOperacional).toBeCloseTo(r.pme! + r.pmr!, 6)
    expect(r.cicloFinanceiro).toBeCloseTo(r.cicloOperacional! - r.pmp!, 6)
  })

  it('NÃO usa despesas operacionais como denominador do PMP', () => {
    const r = calcularPrazosMedios(base)
    // Se usasse (despVar + despFix) arbitrário de 900.000, o PMP seria 60 dias.
    const pmpComDespesas = (150000 / 900000) * 360
    expect(r.pmp).not.toBeCloseTo(pmpComDespesas, 2)
    expect(r.pmp).toBeCloseTo(77.142857, 3)
  })

  it('marca aproximação quando não há estoque do exercício anterior', () => {
    const r = calcularPrazosMedios({ ...base, estoquesAnterior: null })
    expect(r.pmpAproximado).toBe(true)
    // Compras = CMV puro
    expect(r.bases.compras).toBe(600000)
    expect(r.pmp).toBeCloseTo((150000 / 600000) * 360, 6)
  })

  it('devolve null (não zero) quando não há base de cálculo', () => {
    const r = calcularPrazosMedios({
      contasReceber: 1000,
      fornecedores: 1000,
      estoques: 0,
      receitaBruta: 0,
      cmv: 0,
      estoquesAnterior: 0,
    })
    expect(r.pmr).toBe(null)
    expect(r.pmp).toBe(null)
    expect(r.pme).toBe(null)
    expect(r.cicloOperacional).toBe(null)
    expect(r.cicloFinanceiro).toBe(null)
  })

  it('respeita o número de dias informado', () => {
    const r = calcularPrazosMedios({ ...base, dias: 365 })
    expect(r.pmr).toBeCloseTo((300000 / 1200000) * 365, 6)
  })

  it('ciclo financeiro fica null quando falta uma das pontas', () => {
    const r = calcularPrazosMedios({
      ...base,
      cmv: 0,
      estoques: 0,
      estoquesAnterior: 0,
    })
    expect(r.pme).toBe(null)
    expect(r.cicloOperacional).toBe(null)
    expect(r.cicloFinanceiro).toBe(null)
  })
})

describe('rotuloOrigemCompras', () => {
  it('explica a origem do denominador', () => {
    expect(rotuloOrigemCompras(true)).toContain('aproximadas')
    expect(rotuloOrigemCompras(false)).toContain('variação de estoques')
  })
})
