import { describe, it, expect } from 'vitest'
import {
  calcularAging,
  calcularCaixaProjetado,
  calcularDiasAtraso,
  classificarRiscoCaixa,
  faixaDoAtraso,
  gerarMesesProjecao,
  diasDesdeEpoca,
} from './caixaProjetadoCalculo'
import { calcularComprasPeriodo, calcularPrazosMedios, rotuloOrigemCompras } from './prazosMedios'
import { calcularDre, calcularIndicadores } from './financeCalculations'

describe('caixaProjetado — datas', () => {
  it('conta dias corridos sem depender de fuso', () => {
    expect(diasDesdeEpoca('1970-01-01')).toBe(0)
    expect(diasDesdeEpoca('1970-01-11')).toBe(10)
    expect(calcularDiasAtraso('2026-01-01', '2026-01-31')).toBe(30)
    expect(calcularDiasAtraso('2026-01-31', '2026-01-01')).toBe(-30)
    expect(calcularDiasAtraso('2026-01-31', '2026-01-31')).toBe(0)
  })

  it('devolve 0 com data inválida em vez de NaN', () => {
    expect(diasDesdeEpoca('')).toBe(null)
    expect(calcularDiasAtraso('', '2026-01-01')).toBe(0)
  })
})

describe('caixaProjetado — faixas de aging', () => {
  it('classifica os limites', () => {
    expect(faixaDoAtraso(0).faixa).toBe('Vencido 1 a 30 dias')
    expect(faixaDoAtraso(30).faixa).toBe('Vencido 1 a 30 dias')
    expect(faixaDoAtraso(31).faixa).toBe('Vencido 31 a 60 dias')
    expect(faixaDoAtraso(90).faixa).toBe('Vencido 61 a 90 dias')
    expect(faixaDoAtraso(91).faixa).toBe('Vencido acima de 90 dias')
    expect(faixaDoAtraso(-1).faixa).toBe('A vencer')
  })
})

describe('caixaProjetado — aging', () => {
  const dataBase = '2026-03-31'

  it('separa a vencer de vencido e ignora saldo zerado', () => {
    const r = calcularAging(
      [
        { id: 't1', vencimento: '2026-04-15', saldo: 1000 },
        { id: 't2', vencimento: '2026-03-20', saldo: 2000 },
        { id: 't3', vencimento: '2026-02-01', saldo: 3000 },
        { id: 't4', vencimento: '2025-11-01', saldo: 4000 },
        { id: 't5', vencimento: '2026-03-01', saldo: 0 },
      ],
      dataBase,
    )
    expect(r.total).toBe(10000)
    expect(r.itens).toHaveLength(4)
    expect(r.faixas.find((f) => f.faixa === 'A vencer')?.valor).toBe(1000)
    expect(r.faixas.find((f) => f.faixa === 'Vencido acima de 90 dias')?.valor).toBe(4000)
  })

  it('aplica PDD por faixa e mantém 0% no que vai vencer', () => {
    const r = calcularAging(
      [
        { id: 't1', vencimento: '2026-04-15', saldo: 1000 },
        { id: 't2', vencimento: '2026-03-20', saldo: 1000 },
        { id: 't3', vencimento: '2026-02-01', saldo: 1000 },
        { id: 't4', vencimento: '2026-01-10', saldo: 1000 },
        { id: 't5', vencimento: '2025-11-01', saldo: 1000 },
      ],
      dataBase,
    )
    expect(r.pdd).toBeCloseTo(620, 6)
  })

  it('não quebra com lista vazia', () => {
    const r = calcularAging([], dataBase)
    expect(r.total).toBe(0)
    expect(r.faixas).toHaveLength(5)
  })
})

describe('caixaProjetado — meses', () => {
  it('atravessa a virada do ano', () => {
    const m = gerarMesesProjecao('2026-11-15', 4)
    expect(m.map((x) => x.mesChave)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(m[0].rotulo).toBe('Nov/26')
  })

  it('limita entre 1 e 24 meses', () => {
    expect(gerarMesesProjecao('2026-01-01', 0)).toHaveLength(1)
    expect(gerarMesesProjecao('2026-01-01', 99)).toHaveLength(24)
  })
})

describe('caixaProjetado — projeção', () => {
  const base = {
    dataBase: '2026-03-31',
    saldoInicial: 50000,
    entradasRealizadas: 20000,
    saidasRealizadas: 15000,
    mesesProjecao: 3,
  }

  it('saldo atual = inicial + realizados − saídas', () => {
    const r = calcularCaixaProjetado({ ...base, recebiveis: [], pagaveis: [] })
    expect(r.saldoAtual).toBe(55000)
    expect(r.projecao.map((p) => p.saldoAcumulado)).toEqual([55000, 55000, 55000])
  })

  it('aloca vencidos no 1º mês e a vencer no mês do vencimento', () => {
    const r = calcularCaixaProjetado({
      ...base,
      saldoInicial: 0,
      entradasRealizadas: 0,
      saidasRealizadas: 0,
      recebiveis: [
        { id: 'r1', vencimento: '2026-02-10', saldo: 1000 },
        { id: 'r2', vencimento: '2026-04-10', saldo: 2000 },
        { id: 'r3', vencimento: '2026-05-10', saldo: 3000 },
        { id: 'r4', vencimento: '2026-09-10', saldo: 9000 },
      ],
      pagaveis: [{ id: 'p1', vencimento: '2026-04-20', saldo: 500 }],
    })
    expect(r.projecao.map((p) => p.mesChave)).toEqual(['2026-03', '2026-04', '2026-05'])
    expect(r.totalAReceber).toBe(15000)
    expect(r.projecao[0].entradas).toBe(1000)
    expect(r.projecao[1].entradas).toBe(2000)
    expect(r.projecao[1].saidas).toBe(500)
    expect(r.projecao[2].entradas).toBe(3000)
    // título de setembro fica fora da projeção, mas segue no em aberto
    expect(r.projecao.reduce((s, p) => s + p.entradas, 0)).toBe(6000)
  })

  it('aponta primeiro mês negativo e meses até lá', () => {
    const r = calcularCaixaProjetado({
      ...base,
      saldoInicial: 1000,
      entradasRealizadas: 0,
      saidasRealizadas: 0,
      recebiveis: [],
      pagaveis: [
        { id: 'p1', vencimento: '2026-04-10', saldo: 500 },
        { id: 'p2', vencimento: '2026-05-10', saldo: 900 },
      ],
    })
    expect(r.projecao[2].saldoAcumulado).toBe(-400)
    expect(r.primeiroMesNegativo).toBe('2026-05')
    expect(r.mesesAteCaixaNegativo).toBe(3)
    expect(r.menorSaldo?.valor).toBe(-400)
  })

  it('expõe recebíveis líquidos de PDD e posição líquida', () => {
    const r = calcularCaixaProjetado({
      ...base,
      recebiveis: [
        { id: 'r1', vencimento: '2026-04-10', saldo: 1000 },
        { id: 'r2', vencimento: '2025-10-10', saldo: 1000 },
      ],
      pagaveis: [{ id: 'p1', vencimento: '2026-04-20', saldo: 1500 }],
    })
    expect(r.pddSugerido).toBeCloseTo(400, 6)
    expect(r.recebiveisLiquidos).toBeCloseTo(1600, 6)
    expect(r.posicaoLiquida).toBe(500)
  })
})

describe('caixaProjetado — risco', () => {
  const params = {
    dataBase: '2026-03-31',
    saldoInicial: 1000,
    entradasRealizadas: 0,
    saidasRealizadas: 0,
    mesesProjecao: 3,
    recebiveis: [] as Array<{ id: string; vencimento: string; saldo: number }>,
  }

  it('crítico quando já está negativo', () => {
    const r = calcularCaixaProjetado({ ...params, saldoInicial: -5000, pagaveis: [] })
    expect(r.mesesAteCaixaNegativo).toBe(0)
    expect(classificarRiscoCaixa(r)).toBe('critico')
  })

  it('crítico quando vira negativo no mês da data-base', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-03-20', saldo: 5000 }],
    })
    expect(classificarRiscoCaixa(r)).toBe('critico')
  })

  it('atenção quando fica negativo adiante', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-05-01', saldo: 5000 }],
    })
    expect(classificarRiscoCaixa(r)).toBe('atencao')
  })

  it('confortável quando o vencimento está fora do horizonte', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-09-01', saldo: 5000 }],
    })
    expect(classificarRiscoCaixa(r)).toBe('confortavel')
  })
})

describe('prazosMedios — compras', () => {
  it('deriva compras pela variação de estoques', () => {
    const r = calcularComprasPeriodo(1000, 150, 100)
    expect(r.compras).toBe(1050)
    expect(r.aproximado).toBe(false)
  })

  it('estoque caiu: compras abaixo do CMV', () => {
    const r = calcularComprasPeriodo(1000, 150, 200)
    expect(r.compras).toBe(950)
  })

  it('sem estoque anterior, aproxima pelo CMV e sinaliza', () => {
    const r = calcularComprasPeriodo(1000, 150, null)
    expect(r.compras).toBe(1000)
    expect(r.aproximado).toBe(true)
  })

  it('nunca devolve compras negativas', () => {
    expect(calcularComprasPeriodo(100, 0, 500).compras).toBe(0)
  })
})

describe('prazosMedios — regra única', () => {
  const base = {
    contasReceber: 300000,
    fornecedores: 150000,
    estoques: 200000,
    receitaBruta: 1200000,
    cmv: 600000,
    estoquesAnterior: 100000,
  }

  it('calcula PMR, PMP e PME em 360 dias', () => {
    const r = calcularPrazosMedios(base)
    expect(r.pmr).toBeCloseTo(90, 6)
    expect(r.bases.compras).toBe(700000)
    expect(r.pmp).toBeCloseTo((150000 / 700000) * 360, 6)
    expect(r.pme).toBeCloseTo(120, 6)
  })

  it('NÃO usa despesas operacionais no denominador do PMP', () => {
    const r = calcularPrazosMedios(base)
    // com despesas operacionais de 900.000 o PMP seria 60 dias — o valor errado antigo
    expect(r.pmp).not.toBeCloseTo(60, 1)
    expect(r.pmp).toBeCloseTo(77.142857, 3)
  })

  it('ciclo operacional e financeiro', () => {
    const r = calcularPrazosMedios(base)
    expect(r.cicloOperacional).toBeCloseTo(r.pme! + r.pmr!, 6)
    expect(r.cicloFinanceiro).toBeCloseTo(r.cicloOperacional! - r.pmp!, 6)
  })

  it('marca aproximação sem estoque anterior', () => {
    const r = calcularPrazosMedios({ ...base, estoquesAnterior: null })
    expect(r.pmpAproximado).toBe(true)
    expect(r.bases.compras).toBe(600000)
  })

  it('devolve null sem base de cálculo', () => {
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
  })

  it('descreve a origem do denominador', () => {
    expect(rotuloOrigemCompras(true)).toContain('aproximadas')
    expect(rotuloOrigemCompras(false)).toContain('variação')
  })
})

describe('financeCalculations — EBIT separado de EBITDA', () => {
  const dreBase = {
    receita_bruta: 1000000,
    deducoes_receita: 0,
    custo_mercadorias: 400000,
    despesas_operacionais: 300000,
    despesas_financeiras: 50000,
    outras_receitas_despesas: 0,
    imposto_renda: 50000,
  } as any

  it('EBIT = lucro líquido + IR + despesas financeiras', () => {
    const d = calcularDre(dreBase)
    // LL = 1000000 - 400000 - 300000 - 50000 - 50000 = 200000
    expect(d.lucroLiquido).toBe(200000)
    expect(d.ebit).toBe(300000) // 200k + 50k IR + 50k DF
  })

  it('sem D&A lançada, EBITDA = EBIT e a flag indica incompleto', () => {
    const d = calcularDre(dreBase)
    expect(d.ebitda).toBe(d.ebit)
    expect(d.ebitdaCompleto).toBe(false)
    expect(d.depreciacaoAmortizacao).toBe(0)
  })

  it('com D&A, EBITDA = EBIT + D&A e a flag fica completa', () => {
    const d = calcularDre({ ...dreBase, depreciacao_amortizacao: 80000 })
    expect(d.ebit).toBe(300000)
    expect(d.ebitda).toBe(380000)
    expect(d.ebitdaCompleto).toBe(true)
    expect(d.depreciacaoAmortizacao).toBe(80000)
  })

  it('cobertura de juros usa EBIT, não EBITDA', () => {
    const balanco = {
      caixa_equivalentes: 100000,
      contas_receber: 200000,
      estoques: 100000,
      fornecedores: 150000,
      emprestimos_curto_prazo: 50000,
      capital_social: 400000,
      lucros_acumulados: 100000,
    } as any
    const ind = calcularIndicadores(balanco, { ...dreBase, depreciacao_amortizacao: 80000 })
    // EBIT 300.000 / DF 50.000 = 6x (com EBITDA seria 7,6x — valor errado)
    expect(ind.coberturaJuros).toBeCloseTo(6, 6)
  })
})
