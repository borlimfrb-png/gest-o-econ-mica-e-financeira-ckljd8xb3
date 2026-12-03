import { describe, expect, it } from 'vitest'
import {
  calcularCustoVariavelKm,
  calcularPrecoKm,
  calcularPrecoKmLista,
  calcularSensibilidadePrazo,
  calcularTributosRegime,
  mapearRegime,
  PARAMETROS_TRIBUTARIOS_PADRAO,
  type ParametrosTransporte,
  type VeiculoTransporte,
} from './formacaoPrecoTransportesCalculo'

const veiculoBase: VeiculoTransporte = {
  placa: 'ABC-1234',
  tipo: 'Caminhão',
  custo_depreciacao: 1200,
  custo_seguro: 400,
  custo_licenciamento_ipva: 200,
  custo_salario_motorista: 3000,
  custo_manutencao_fixa: 500,
  custo_rastreamento: 150,
  custo_outros_fixos: 50,
  consumo_km_l: 3,
  preco_combustivel: 6,
  custo_pneus_km: 0.1,
  custo_manutencao_km: 0.15,
  km_mensal: 10000,
  dias_operacionais: 22,
}

const paramPadrao: ParametrosTransporte = {
  regime: 'lucro_presumido',
  parametros: PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido,
  percentual_margem: 15,
  prazo_recebimento_dias: 30,
}

describe('mapearRegime', () => {
  it('mapeia formas de tributação armazenadas para regimes de apuração', () => {
    expect(mapearRegime('simples_nacional')).toBe('simples_nacional')
    expect(mapearRegime('Lucro Presumido')).toBe('lucro_presumido')
    expect(mapearRegime('lucro_real')).toBe('lucro_real')
    expect(mapearRegime('')).toBeNull()
    expect(mapearRegime('indefinido')).toBeNull()
  })
})

describe('calcularCustoVariavelKm', () => {
  it('calcula combustível dividindo preço pelo consumo', () => {
    const r = calcularCustoVariavelKm(veiculoBase)
    expect(r.custoCombustivelKm).toBeCloseTo(2, 6)
    expect(r.custoPneusManutencaoKm).toBeCloseTo(0.25, 6)
    expect(r.custoVariavelKm).toBeCloseTo(2.25, 6)
  })

  it('retorna zero quando consumo não informado (sem dividir por zero)', () => {
    const r = calcularCustoVariavelKm({ ...veiculoBase, consumo_km_l: 0 })
    expect(r.custoCombustivelKm).toBe(0)
    expect(r.custoVariavelKm).toBeCloseTo(0.25, 6)
  })
})

describe('calcularTributosRegime', () => {
  it('Simples Nacional: alíquota efetiva única, sem crédito de ICMS', () => {
    const t = calcularTributosRegime(
      'simples_nacional',
      PARAMETROS_TRIBUTARIOS_PADRAO.simples_nacional,
      100,
    )
    expect(t.simples).toBeCloseTo(6, 6)
    expect(t.creditos).toBe(0)
    expect(t.liquido).toBeCloseTo(6, 6)
  })

  it('Lucro Presumido: ICMS debitado, crédito de ICMS, PIS/COFINS 3,65% e IRPJ/CSLL', () => {
    const t = calcularTributosRegime(
      'lucro_presumido',
      PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido,
      100,
    )
    expect(t.icmsDebito).toBeCloseTo(18, 6)
    expect(t.icmsCredito).toBeCloseTo(18, 6)
    expect(t.pisCofins).toBeCloseTo(3.65, 6)
    expect(t.irpjCsll).toBeCloseTo(2.88, 6)
    expect(t.liquido).toBeCloseTo(6.53, 6)
  })

  it('Lucro Real: PIS/COFINS não-cumulativo 9,25%', () => {
    const t = calcularTributosRegime('lucro_real', PARAMETROS_TRIBUTARIOS_PADRAO.lucro_real, 100)
    expect(t.pisCofins).toBeCloseTo(9.25, 6)
    expect(t.liquido).toBeCloseTo(12.13, 6)
  })

  it('sem regime identificado: zero em tudo', () => {
    const t = calcularTributosRegime(null, PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido, 100)
    expect(t.liquido).toBe(0)
    expect(t.debitos).toBe(0)
  })
})

describe('calcularPrecoKm', () => {
  it('custo base/km = fixos/km + variáveis/km', () => {
    const r = calcularPrecoKm(veiculoBase, paramPadrao)
    // Fixos 5500 / 10000 km = 0,55
    expect(r.decomposicao.custoFixoKm).toBeCloseTo(0.55, 6)
    expect(r.decomposicao.custoVariavelKm).toBeCloseTo(2.25, 6)
    expect(r.decomposicao.custoBaseKm).toBeCloseTo(2.8, 6)
  })

  it('km por dia = km mensal ÷ dias operacionais', () => {
    const r = calcularPrecoKm(veiculoBase, paramPadrao)
    expect(r.kmPorDia).toBeCloseTo(10000 / 22, 6)
  })

  it('embutir prazo de recebimento aumenta o preço do km', () => {
    const semPrazo = calcularPrecoKm(veiculoBase, { ...paramPadrao, prazo_recebimento_dias: 0 })
    const comPrazo = calcularPrecoKm(veiculoBase, { ...paramPadrao, prazo_recebimento_dias: 30 })
    const prazo60 = calcularPrecoKm(veiculoBase, { ...paramPadrao, prazo_recebimento_dias: 60 })
    expect(semPrazo.custoFinanceiroPrazoKm).toBe(0)
    expect(comPrazo.custoFinanceiroPrazoKm).toBeGreaterThan(0)
    expect(comPrazo.precoKm).toBeGreaterThan(semPrazo.precoKm)
    expect(prazo60.precoKm).toBeGreaterThan(comPrazo.precoKm)
  })

  it('preço do km cobre custo base, prazo, impostos e margem', () => {
    const r = calcularPrecoKm(veiculoBase, paramPadrao)
    const soma =
      r.decomposicao.custoBaseKm +
      r.decomposicao.custoFinanceiroPrazoKm +
      r.decomposicao.impostos +
      r.decomposicao.margem
    expect(soma).toBeCloseTo(r.precoKm, 4)
    expect(r.margemValor).toBeCloseTo(r.precoKm * 0.15, 4)
  })

  it('margem maior → preço maior', () => {
    const m10 = calcularPrecoKm(veiculoBase, { ...paramPadrao, percentual_margem: 10 })
    const m30 = calcularPrecoKm(veiculoBase, { ...paramPadrao, percentual_margem: 30 })
    expect(m30.precoKm).toBeGreaterThan(m10.precoKm)
  })

  it('regimes de apuração diferentes mudam os impostos do preço', () => {
    const simples = calcularPrecoKm(veiculoBase, {
      ...paramPadrao,
      regime: 'simples_nacional',
      parametros: PARAMETROS_TRIBUTARIOS_PADRAO.simples_nacional,
    })
    const presumido = calcularPrecoKm(veiculoBase, paramPadrao)
    const real = calcularPrecoKm(veiculoBase, {
      ...paramPadrao,
      regime: 'lucro_real',
      parametros: PARAMETROS_TRIBUTARIOS_PADRAO.lucro_real,
    })
    // Simples 6% < Presumido 6,53% < Real 12,13% (líquido)
    expect(simples.decomposicao.impostos).toBeLessThan(presumido.decomposicao.impostos)
    expect(presumido.decomposicao.impostos).toBeLessThan(real.decomposicao.impostos)
    expect(simples.precoKm).toBeLessThan(real.precoKm)
    // Simples não tem crédito; Presumido/Real têm crédito de ICMS
    expect(simples.tributos.creditos).toBe(0)
    expect(presumido.tributos.creditos).toBeGreaterThan(0)
  })

  it('sem regime identificado: preço = base com prazo e margem, sem impostos', () => {
    const r = calcularPrecoKm(veiculoBase, { ...paramPadrao, regime: null })
    expect(r.decomposicao.impostos).toBe(0)
    expect(r.decomposicao.margem).toBeCloseTo(r.precoKm * 0.15, 4)
  })

  it('km mensal zero: sem rateio de fixos, sem divisão por zero', () => {
    const r = calcularPrecoKm({ ...veiculoBase, km_mensal: 0 }, paramPadrao)
    expect(r.decomposicao.custoFixoKm).toBe(0)
    expect(r.decomposicao.custoBaseKm).toBeCloseTo(r.decomposicao.custoVariavelKm, 6)
  })
})

describe('calcularPrecoKmLista', () => {
  it('calcula cada veículo da lista', () => {
    const outro: VeiculoTransporte = {
      ...veiculoBase,
      placa: 'XYZ-9999',
      km_mensal: 5000,
      custo_salario_motorista: 2500,
    }
    const lista = calcularPrecoKmLista([veiculoBase, outro], paramPadrao)
    expect(lista).toHaveLength(2)
    expect(lista[0].veiculo.placa).toBe('ABC-1234')
    expect(lista[1].kmMensal).toBe(5000)
    expect(lista[1].precoKm).toBeGreaterThan(0)
  })
})

describe('calcularSensibilidadePrazo', () => {
  it('preço cresce com o prazo', () => {
    const s = calcularSensibilidadePrazo(veiculoBase, paramPadrao, [0, 30, 60])
    expect(s[0].precoKm).toBeLessThan(s[1].precoKm)
    expect(s[1].precoKm).toBeLessThan(s[2].precoKm)
  })
})
