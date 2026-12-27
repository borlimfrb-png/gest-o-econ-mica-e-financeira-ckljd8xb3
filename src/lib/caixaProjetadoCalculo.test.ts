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

describe('diasDesdeEpoca / calcularDiasAtraso', () => {
  it('conta dias corridos entre datas ISO sem depender de fuso', () => {
    expect(diasDesdeEpoca('1970-01-01')).toBe(0)
    expect(diasDesdeEpoca('1970-01-11')).toBe(10)
    expect(calcularDiasAtraso('2026-01-01', '2026-01-31')).toBe(30)
    expect(calcularDiasAtraso('2026-01-31', '2026-01-01')).toBe(-30)
    expect(calcularDiasAtraso('2026-01-31', '2026-01-31')).toBe(0)
  })

  it('devolve 0 quando a data é inválida em vez de NaN', () => {
    expect(diasDesdeEpoca('')).toBe(null)
    expect(calcularDiasAtraso('', '2026-01-01')).toBe(0)
    expect(calcularDiasAtraso('2026-01-01', '')).toBe(0)
  })
})

describe('faixaDoAtraso', () => {
  it('classifica os limites de cada faixa', () => {
    expect(faixaDoAtraso(0).faixa).toBe('Vencido 1 a 30 dias')
    expect(faixaDoAtraso(30).faixa).toBe('Vencido 1 a 30 dias')
    expect(faixaDoAtraso(31).faixa).toBe('Vencido 31 a 60 dias')
    expect(faixaDoAtraso(90).faixa).toBe('Vencido 61 a 90 dias')
    expect(faixaDoAtraso(91).faixa).toBe('Vencido acima de 90 dias')
    expect(faixaDoAtraso(999).faixa).toBe('Vencido acima de 90 dias')
    expect(faixaDoAtraso(-1).faixa).toBe('A vencer')
    expect(faixaDoAtraso(-365).faixa).toBe('A vencer')
  })
})

describe('calcularAging', () => {
  const dataBase = '2026-03-31'

  it('separa a vencer de vencido pelo vencimento e ignora saldo zerado', () => {
    const r = calcularAging(
      [
        { id: 't1', vencimento: '2026-04-15', saldo: 1000 }, // a vencer
        { id: 't2', vencimento: '2026-03-20', saldo: 2000 }, // 11 dias
        { id: 't3', vencimento: '2026-02-01', saldo: 3000 }, // 58 dias
        { id: 't4', vencimento: '2025-11-01', saldo: 4000 }, // 150 dias
        { id: 't5', vencimento: '2026-03-01', saldo: 0 }, // pago: fora
      ],
      dataBase,
    )

    expect(r.total).toBe(10000)
    expect(r.itens).toHaveLength(4)
    expect(r.faixas.find((f) => f.faixa === 'A vencer')?.valor).toBe(1000)
    expect(r.faixas.find((f) => f.faixa === 'Vencido 1 a 30 dias')?.valor).toBe(2000)
    expect(r.faixas.find((f) => f.faixa === 'Vencido 31 a 60 dias')?.valor).toBe(3000)
    expect(r.faixas.find((f) => f.faixa === 'Vencido acima de 90 dias')?.valor).toBe(4000)
    // Faixa intermediária sem título fica zerada, nunca ausente
    const faixaVazia = r.faixas.find((f) => f.faixa === 'Vencido 61 a 90 dias')
    expect(faixaVazia?.valor).toBe(0)
    expect(faixaVazia?.quantidade).toBe(0)
  })

  it('calcula percentual por faixa sobre o total em aberto', () => {
    const r = calcularAging(
      [
        { id: 't1', vencimento: '2026-04-15', saldo: 1000 },
        { id: 't2', vencimento: '2026-03-20', saldo: 3000 },
      ],
      dataBase,
    )
    expect(r.faixas.find((f) => f.faixa === 'A vencer')?.percentual).toBeCloseTo(25, 6)
    expect(r.faixas.find((f) => f.faixa === 'Vencido 1 a 30 dias')?.percentual).toBeCloseTo(75, 6)
  })

  it('aplica PDD por faixa e mantém 0% para o que ainda vai vencer', () => {
    const r = calcularAging(
      [
        { id: 't1', vencimento: '2026-04-15', saldo: 1000 }, // 0%
        { id: 't2', vencimento: '2026-03-20', saldo: 1000 }, // 2% = 20
        { id: 't3', vencimento: '2026-02-01', saldo: 1000 }, // 5% = 50
        { id: 't4', vencimento: '2026-01-10', saldo: 1000 }, // 15% = 150
        { id: 't5', vencimento: '2025-11-01', saldo: 1000 }, // 40% = 400
      ],
      dataBase,
    )
    expect(r.pdd).toBeCloseTo(620, 6)
  })

  it('não quebra com lista vazia', () => {
    const r = calcularAging([], dataBase)
    expect(r.total).toBe(0)
    expect(r.pdd).toBe(0)
    expect(r.faixas).toHaveLength(5)
    expect(r.faixas.every((f) => f.valor === 0 && f.percentual === 0)).toBe(true)
  })
})

describe('gerarMesesProjecao', () => {
  it('atravessa a virada do ano e usa rótulo curto', () => {
    const meses = gerarMesesProjecao('2026-11-15', 4)
    expect(meses.map((m) => m.mesChave)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(meses[0].rotulo).toBe('Nov/26')
    expect(meses[2].rotulo).toBe('Jan/27')
  })

  it('respeita o limite de 1 a 24 meses', () => {
    expect(gerarMesesProjecao('2026-01-01', 0)).toHaveLength(1)
    expect(gerarMesesProjecao('2026-01-01', 99)).toHaveLength(24)
  })
})

describe('calcularCaixaProjetado', () => {
  const base = {
    dataBase: '2026-03-31',
    saldoInicial: 50000,
    entradasRealizadas: 20000,
    saidasRealizadas: 15000,
    mesesProjecao: 3,
  }

  it('saldo atual = inicial + realizados − saídas realizadas', () => {
    const r = calcularCaixaProjetado({
      ...base,
      recebiveis: [],
      pagaveis: [],
    })
    expect(r.saldoAtual).toBe(55000)
    expect(r.projecao.map((p) => p.saldoAcumulado)).toEqual([55000, 55000, 55000])
  })

  it('aloca no mês do vencimento e o vencido no primeiro mês da projeção', () => {
    const r = calcularCaixaProjetado({
      ...base,
      saldoInicial: 0,
      entradasRealizadas: 0,
      saidasRealizadas: 0,
      recebiveis: [
        { id: 'r1', vencimento: '2026-02-10', saldo: 1000 }, // vencido -> 1º mês
        { id: 'r2', vencimento: '2026-04-10', saldo: 2000 }, // Abr
        { id: 'r3', vencimento: '2026-05-10', saldo: 3000 }, // Mai
        { id: 'r4', vencimento: '2026-09-10', saldo: 9000 }, // fora do horizonte
      ],
      pagaveis: [{ id: 'p1', vencimento: '2026-04-20', saldo: 500 }],
    })

    // A projeção começa no mês da data-base (Mar/26).
    expect(r.projecao.map((p) => p.mesChave)).toEqual(['2026-03', '2026-04', '2026-05'])
    expect(r.totalAReceber).toBe(15000)
    expect(r.totalAPagar).toBe(500)
    expect(r.projecao[0].entradas).toBe(1000)
    expect(r.projecao[0].saidas).toBe(0)
    expect(r.projecao[0].saldoAcumulado).toBe(1000)
    expect(r.projecao[1].entradas).toBe(2000)
    expect(r.projecao[1].saidas).toBe(500)
    expect(r.projecao[1].saldoAcumulado).toBe(2500)
    expect(r.projecao[2].entradas).toBe(3000)
    expect(r.projecao[2].saldoAcumulado).toBe(5500)
    // O título de setembro não entra na projeção, mas continua no em aberto
    expect(r.projecao.reduce((s, p) => s + p.entradas, 0)).toBe(6000)
  })

  it('aponta o primeiro mês negativo e quantos meses faltam', () => {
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
    expect(r.projecao[0].saldoAcumulado).toBe(1000)
    expect(r.projecao[1].saldoAcumulado).toBe(500)
    expect(r.projecao[2].saldoAcumulado).toBe(-400)
    expect(r.primeiroMesNegativo).toBe('2026-05')
    expect(r.mesesAteCaixaNegativo).toBe(3)
    expect(r.menorSaldo?.valor).toBe(-400)
  })

  it('marca 0 meses até o negativo quando o caixa já está negativo', () => {
    const r = calcularCaixaProjetado({
      ...base,
      saldoInicial: -5000,
      entradasRealizadas: 0,
      saidasRealizadas: 0,
      recebiveis: [],
      pagaveis: [],
    })
    expect(r.mesesAteCaixaNegativo).toBe(0)
    expect(classificarRiscoCaixa(r)).toBe('critico')
  })

  it('expõe recebíveis líquidos de PDD e posição líquida de carteira', () => {
    const r = calcularCaixaProjetado({
      ...base,
      recebiveis: [
        { id: 'r1', vencimento: '2026-04-10', saldo: 1000 }, // 0%
        { id: 'r2', vencimento: '2025-10-10', saldo: 1000 }, // 40%
      ],
      pagaveis: [{ id: 'p1', vencimento: '2026-04-20', saldo: 1500 }],
    })
    expect(r.pddSugerido).toBeCloseTo(400, 6)
    expect(r.recebiveisLiquidos).toBeCloseTo(1600, 6)
    expect(r.posicaoLiquida).toBe(500) // 2000 receber − 1500 pagar
  })

  it('sem títulos em aberto, projeta caixa constante com o saldo atual', () => {
    const r = calcularCaixaProjetado({ ...base, recebiveis: [], pagaveis: [] })
    expect(r.primeiroMesNegativo).toBe(null)
    expect(r.mesesAteCaixaNegativo).toBe(null)
    expect(classificarRiscoCaixa(r)).toBe('confortavel')
  })
})

describe('classificarRiscoCaixa', () => {
  const params = {
    dataBase: '2026-03-31',
    saldoInicial: 1000,
    entradasRealizadas: 0,
    saidasRealizadas: 0,
    mesesProjecao: 3,
    recebiveis: [] as Array<{ id: string; vencimento: string; saldo: number }>,
  }

  it('é crítico quando o caixa vira negativo no próprio mês da data-base', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-03-20', saldo: 5000 }],
    })
    expect(r.primeiroMesNegativo).toBe('2026-03')
    expect(classificarRiscoCaixa(r)).toBe('critico')
  })

  it('é atenção quando fica negativo adiante no horizonte', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-05-01', saldo: 5000 }],
    })
    expect(r.primeiroMesNegativo).toBe('2026-05')
    expect(classificarRiscoCaixa(r)).toBe('atencao')
  })

  it('é confortável quando o vencimento fica fora do horizonte', () => {
    const r = calcularCaixaProjetado({
      ...params,
      pagaveis: [{ id: 'p', vencimento: '2026-09-01', saldo: 5000 }],
    })
    expect(r.primeiroMesNegativo).toBe(null)
    expect(classificarRiscoCaixa(r)).toBe('confortavel')
  })
})
