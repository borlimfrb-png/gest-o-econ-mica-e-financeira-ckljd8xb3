import { describe, it, expect } from 'vitest'
import type { BalancoRecord, DreRecord } from '@/types/finance'
import {
  projetarBalancoFuturo,
  taxaCrescimento,
  ajustarTaxaCenario,
  MINIMO_ANOS_HISTORICO,
  AJUSTE_CENARIOS_PP,
} from './projecaoBalancoFuturo'

function balanco(ano: number, over: Partial<BalancoRecord> = {}): BalancoRecord {
  return {
    id: `b-${ano}`,
    collectionId: 'c',
    collectionName: 'balancos',
    empresa: 'e1',
    ano,
    mes: 12,
    caixa_equivalentes: 100,
    aplicacoes_financeiras: 0,
    contas_receber: 200,
    estoques: 100,
    impostos_recuperar: 0,
    outros_ativo_circulante: 0,
    realizavel_longo_prazo: 0,
    investimentos: 0,
    imobilizado: 600,
    intangivel: 0,
    fornecedores: 150,
    emprestimos_curto_prazo: 50,
    obrigacoes_trabalhistas: 0,
    obrigacoes_tributarias: 0,
    outros_passivo_circulante: 0,
    emprestimos_longo_prazo: 300,
    outras_obrigacoes_longo_prazo: 0,
    capital_social: 400,
    reservas_lucros: 0,
    lucros_acumulados: 100,
    ...over,
  } as BalancoRecord
}

function dre(ano: number, over: Partial<DreRecord> = {}): DreRecord {
  return {
    id: `d-${ano}`,
    collectionId: 'c',
    collectionName: 'dre',
    empresa: 'e1',
    ano,
    mes: 12,
    receita_bruta: 1000,
    deducoes_receita: 0,
    custo_mercadorias: 400,
    despesas_operacionais: 300,
    despesas_financeiras: 50,
    outras_receitas_despesas: 0,
    imposto_renda: 50,
    ...over,
  } as DreRecord
}

describe('taxaCrescimento', () => {
  it('usa CAGR quando todos os saldos são positivos', () => {
    const r = taxaCrescimento([100, 121])
    expect(r.metodo).toBe('cagr')
    expect(r.taxa).toBeCloseTo(21, 5)
  })

  it('ignora transições com base não positiva (variação % sem sentido)', () => {
    const r = taxaCrescimento([-100, 100])
    // única transição tinha base negativa → descartada → mantém saldo
    expect(r.metodo).toBe('manteve_ultimo')
    expect(r.taxa).toBeNull()
  })

  it('retorna null com menos de 2 pontos', () => {
    expect(taxaCrescimento([50]).taxa).toBeNull()
    expect(taxaCrescimento([]).taxa).toBeNull()
  })
})

describe('ajustarTaxaCenario', () => {
  it('aplica o ajuste documentado nos dois sentidos', () => {
    expect(ajustarTaxaCenario(10, 'base')).toBeCloseTo(10, 10)
    expect(ajustarTaxaCenario(10, 'otimista')).toBeCloseTo(10 + AJUSTE_CENARIOS_PP, 10)
    expect(ajustarTaxaCenario(10, 'pessimista')).toBeCloseTo(10 - AJUSTE_CENARIOS_PP, 10)
  })

  it('nunca inverte o sinal da taxa base', () => {
    // taxa base 1% → otimista não pode ir a −1%
    expect(ajustarTaxaCenario(1, 'otimista')).toBeGreaterThanOrEqual(0)
    // taxa base −1% → pessimista não pode ir a +1%
    expect(ajustarTaxaCenario(-1, 'pessimista')).toBeLessThanOrEqual(0)
  })

  it('taxa não negativa nunca vira negativa; taxa negativa fica no máximo em zero', () => {
    expect(ajustarTaxaCenario(1.5, 'pessimista')).toBe(0)
    expect(ajustarTaxaCenario(-1.5, 'otimista')).toBe(0)
  })

  it('taxa nula permanece nula em qualquer cenário (linha sem taxa calculável)', () => {
    expect(ajustarTaxaCenario(null, 'otimista')).toBeNull()
    expect(ajustarTaxaCenario(null, 'pessimista')).toBeNull()
  })
})

describe('projetarBalancoFuturo', () => {
  it('não projeta com menos de 2 anos de histórico (honestidade de dados)', () => {
    const res = projetarBalancoFuturo({
      balancos: [balanco(2024)],
      dres: [dre(2024)],
      anoReferencia: 2024,
      periodos: 3,
    })
    expect(res.podeProjetar).toBe(false)
    expect(res.motivoInsuficiencia).toBeTruthy()
    expect(res.anosProjetados).toHaveLength(0)
    expect(res.componentes).toHaveLength(0)
    expect(res.cenarios).toHaveLength(0)
  })

  it('não projeta com nenhum histórico', () => {
    const res = projetarBalancoFuturo({
      balancos: [],
      dres: [],
      anoReferencia: 2024,
      periodos: 3,
    })
    expect(res.podeProjetar).toBe(false)
    expect(res.motivoInsuficiencia).toContain('2 anos')
  })

  it('projeta as 5 componentes a partir do histórico real (CAGR)', () => {
    const balancos = [
      balanco(2023, { caixa_equivalentes: 200, imobilizado: 1200 }),
      balanco(2024, { caixa_equivalentes: 100, imobilizado: 600 }),
    ]
    const dres = [dre(2023), dre(2024)]
    const res = projetarBalancoFuturo({
      balancos,
      dres,
      anoReferencia: 2024,
      periodos: 2,
    })
    expect(res.podeProjetar).toBe(true)
    expect(res.anosProjetados).toHaveLength(2)
    expect(res.anosProjetados[0].ano).toBe(2025)
    expect(res.anosProjetados[1].ano).toBe(2026)

    const ac = res.componentes.find((c) => c.chave === 'ativo_circulante')!
    // AC 2023 = 200+200+100 = 500; AC 2024 = 100+200+100 = 400 (base)
    // CAGR = (400/500)^(1/1) - 1 = -20%
    expect(ac.baseHistorica).toBeCloseTo(400, 5)
    expect(ac.taxaMediaAno).toBeCloseTo(-20, 5)
    expect(ac.valores[0]).toBeCloseTo(400 * 0.8, 5)
    expect(ac.valores[1]).toBeCloseTo(400 * 0.8 * 0.8, 5)
  })

  it('respeita o seletor de períodos (1 ano)', () => {
    const res = projetarBalancoFuturo({
      balancos: [balanco(2023), balanco(2024)],
      dres: [dre(2023), dre(2024)],
      anoReferencia: 2024,
      periodos: 1,
    })
    expect(res.anosProjetados).toHaveLength(1)
    expect(res.anosProjetados[0].ano).toBe(2025)
  })

  it('os indicadores projetados vêm da mesma função da tela (calcularIndicadores)', () => {
    const res = projetarBalancoFuturo({
      balancos: [balanco(2023), balanco(2024)],
      dres: [dre(2023), dre(2024)],
      anoReferencia: 2024,
      periodos: 1,
    })
    const p = res.anosProjetados[0]
    expect(p.indicadoresDisponiveis).toBe(true)
    // LC projetada: AC proj / PC proj — ambos crescem à mesma taxa se as
    // misturas forem idênticas entre os 2 anos reais → LC ≈ LC real
    const lcReal = 400 / 200 // base 2024: AC 400 / PC 200
    expect(p.indicadores.liquidezCorrente).toBeCloseTo(lcReal, 5)
  })

  it('projeção nunca persiste nem inventa: taxas nulas mantêm o saldo real', () => {
    // PL constante no histórico → taxa CAGR 0 → projeção igual à base
    const res = projetarBalancoFuturo({
      balancos: [balanco(2023), balanco(2024)],
      dres: [dre(2023), dre(2024)],
      anoReferencia: 2024,
      periodos: 2,
    })
    const pl = res.componentes.find((c) => c.chave === 'patrimonio_liquido')!
    expect(pl.taxaMediaAno).toBeCloseTo(0, 5)
    expect(pl.valores[0]).toBeCloseTo(pl.baseHistorica, 5)
    // nenhum valor projetado pode ser exatamente zero se a base não é zero
    for (const c of res.componentes) {
      for (const v of c.valores) {
        if (c.baseHistorica !== 0) expect(v).not.toBe(0)
      }
    }
  })

  it('ignora anos futuros ao anoReferencia e filtra anos sem dados', () => {
    const res = projetarBalancoFuturo({
      balancos: [
        balanco(2022, {
          caixa_equivalentes: 0,
          contas_receber: 0,
          estoques: 0,
          imobilizado: 0,
          capital_social: 0,
          lucros_acumulados: 0,
          fornecedores: 0,
          emprestimos_curto_prazo: 0,
          emprestimos_longo_prazo: 0,
        }),
        balanco(2023),
        balanco(2024),
        balanco(2030),
      ],
      dres: [],
      anoReferencia: 2024,
      periodos: 1,
    })
    // 2022 virou balanço zerado → descartado; 2030 > anoReferencia → fora
    expect(res.podeProjetar).toBe(true)
    expect(res.anosHistorico.map((a) => a.ano)).toEqual([2023, 2024])
  })
})

describe('cenários (base / otimista / pessimista)', () => {
  const cenarioParams = {
    balancos: [
      balanco(2023, { caixa_equivalentes: 200, imobilizado: 1200 }),
      balanco(2024, { caixa_equivalentes: 100, imobilizado: 600 }),
    ],
    dres: [dre(2023), dre(2024)],
    anoReferencia: 2024,
    periodos: 2,
  }

  it('sempre retorna os 3 cenários, na ordem base → otimista → pessimista', () => {
    const res = projetarBalancoFuturo(cenarioParams)
    expect(res.cenarios.map((c) => c.id)).toEqual(['base', 'otimista', 'pessimista'])
    for (const c of res.cenarios) {
      expect(c.anosProjetados).toHaveLength(2)
    }
  })

  it('cenário base é idêntico às componentes da tela (compatibilidade)', () => {
    const res = projetarBalancoFuturo(cenarioParams)
    const base = res.cenarios[0]
    expect(res.anosProjetados).toBe(base.anosProjetados)
    for (const c of res.componentes) {
      for (let i = 0; i < c.valores.length; i++) {
        expect(base.anosProjetados[i].componentes[c.chave]).toBeCloseTo(c.valores[i], 6)
      }
    }
  })

  it('otimista >= base >= pessimista para componente com taxa positiva', () => {
    // receita cresce 1000 → 1100 no histórico? não: receita igual nos 2 anos.
    // usa componente com taxa claramente positiva: PL constante aqui, então
    // monta AC crescente com histórico dedicado
    const res = projetarBalancoFuturo({
      balancos: [
        balanco(2022, { caixa_equivalentes: 200 }),
        balanco(2023, { caixa_equivalentes: 300 }),
        balanco(2024, { caixa_equivalentes: 400 }),
      ],
      dres: [],
      anoReferencia: 2024,
      periodos: 1,
    })
    // AC 2022 = 200+200+100+600 = 1100; 2023 = 1200; 2024 = 1300 → CAGR ≈ 8,6%
    const base = res.cenarios.find((c) => c.id === 'base')!
    const otimista = res.cenarios.find((c) => c.id === 'otimista')!
    const pessimista = res.cenarios.find((c) => c.id === 'pessimista')!
    const acB = base.anosProjetados[0].componentes.ativo_circulante
    const acO = otimista.anosProjetados[0].componentes.ativo_circulante
    const acP = pessimista.anosProjetados[0].componentes.ativo_circulante
    expect(acO).toBeGreaterThan(acB)
    expect(acP).toBeLessThan(acB)
  })

  it('taxas do cenário base são as históricas; as dos outros recebem o ajuste com guardas', () => {
    const res = projetarBalancoFuturo(cenarioParams)
    const base = res.cenarios.find((c) => c.id === 'base')!
    const otimista = res.cenarios.find((c) => c.id === 'otimista')!
    const pessimista = res.cenarios.find((c) => c.id === 'pessimista')!
    for (const chave of Object.keys(base.taxas) as (keyof typeof base.taxas)[]) {
      const taxaBase = base.taxas[chave]
      if (taxaBase === null) {
        expect(otimista.taxas[chave]).toBeNull()
        expect(pessimista.taxas[chave]).toBeNull()
        continue
      }
      if (taxaBase >= 0) {
        expect(otimista.taxas[chave]!).toBeGreaterThanOrEqual(0)
        expect(pessimista.taxas[chave]!).toBeGreaterThanOrEqual(0)
      } else {
        expect(pessimista.taxas[chave]!).toBeLessThanOrEqual(0)
        expect(otimista.taxas[chave]!).toBeLessThanOrEqual(0)
      }
      expect(otimista.taxas[chave]!).toBeGreaterThan(pessimista.taxas[chave]!)
    }
  })

  it('o balanço projetado fecha: Ativo Total = Passivo Total + PL em todos os cenários', () => {
    const res = projetarBalancoFuturo(cenarioParams)
    for (const c of res.cenarios) {
      for (const a of c.anosProjetados) {
        const ativo = a.componentes.ativo_circulante + a.componentes.ativo_nao_circulante
        const passivo = a.componentes.passivo_circulante + a.componentes.passivo_nao_circulante
        const pl = a.componentes.patrimonio_liquido
        expect(ativo).toBeCloseTo(passivo + pl, 4)
      }
    }
  })

  it('DRE projetada usa a margem líquida histórica × receita do cenário respectivo', () => {
    const res = projetarBalancoFuturo(cenarioParams)
    // margem histórica = 200/1000 = 20%
    for (const c of res.cenarios) {
      for (const a of c.anosProjetados) {
        expect(a.dre.lucroLiquido).toBeCloseTo(a.dre.receitaLiquida * 0.2, 4)
      }
    }
    // receita otimista > receita base > receita pessimista (taxa base = 0%)
    const base = res.cenarios.find((c) => c.id === 'base')!
    const otimista = res.cenarios.find((c) => c.id === 'otimista')!
    const pessimista = res.cenarios.find((c) => c.id === 'pessimista')!
    expect(otimista.anosProjetados[0].dre.receitaLiquida).toBeGreaterThan(
      base.anosProjetados[0].dre.receitaLiquida,
    )
    expect(pessimista.anosProjetados[0].dre.receitaLiquida).toBeLessThan(
      base.anosProjetados[0].dre.receitaLiquida,
    )
  })

  it('cenários respeitam o seletor de períodos (1 ano)', () => {
    const res = projetarBalancoFuturo({ ...cenarioParams, periodos: 1 })
    for (const c of res.cenarios) {
      expect(c.anosProjetados).toHaveLength(1)
      expect(c.anosProjetados[0].ano).toBe(2025)
    }
  })
})

describe('guarda de regressão', () => {
  it(`MINIMO_ANOS_HISTORICO permanece ${MINIMO_ANOS_HISTORICO}`, () => {
    expect(MINIMO_ANOS_HISTORICO).toBe(2)
  })
})
