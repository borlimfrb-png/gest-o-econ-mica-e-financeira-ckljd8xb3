import { describe, it, expect } from 'vitest'
import {
  conciliar,
  valorEsperadoPedido,
  normalizarNumeroPedido,
  rotuloStatus,
  percentualDivergencia,
  arredondar,
  type PedidoConciliavel,
  type RepasseConciliavel,
} from './ecommerceConciliacao'

function pedido(parcial: Partial<PedidoConciliavel> = {}): PedidoConciliavel {
  return {
    id: 'p1',
    numero_pedido: 'ML-100',
    canal: 'c1',
    data_pedido: '2026-01-10',
    valor_total: 100,
    comissao: 10,
    taxa_frete: 5,
    outras_taxas: 0,
    imposto: 0,
    status: 'pendente',
    ...parcial,
  }
}

function repasse(parcial: Partial<RepasseConciliavel> = {}): RepasseConciliavel {
  return {
    id: 'r1',
    numero_pedido: 'ML-100',
    canal: 'c1',
    data: '2026-01-20',
    tipo: 'venda',
    valor: 85,
    ...parcial,
  }
}

describe('valorEsperadoPedido', () => {
  it('desconta comissão, frete, outras taxas e imposto do total', () => {
    expect(valorEsperadoPedido(pedido())).toBe(85)
    expect(
      valorEsperadoPedido(pedido({ comissao: 12, taxa_frete: 7, outras_taxas: 3, imposto: 8 })),
    ).toBe(70)
  })

  it('trata campos ausentes como zero', () => {
    expect(
      valorEsperadoPedido({
        id: 'x',
        numero_pedido: '1',
        data_pedido: '2026-01-01',
        valor_total: 50,
      }),
    ).toBe(50)
  })
})

describe('normalizarNumeroPedido', () => {
  it('remove espaços e coloca em maiúsculas', () => {
    expect(normalizarNumeroPedido('  ml-100 ')).toBe('ML-100')
    expect(normalizarNumeroPedido(undefined)).toBe('')
  })
})

describe('conciliar', () => {
  it('marca conciliado quando o recebido bate com o esperado', () => {
    const { linhas, resumo } = conciliar([pedido()], [repasse()])
    expect(linhas[0].status).toBe('conciliado')
    expect(linhas[0].diferenca).toBe(0)
    expect(resumo.conciliados).toBe(1)
    expect(resumo.totalEsperado).toBe(85)
    expect(resumo.totalRecebido).toBe(85)
  })

  it('marca divergente e mostra a diferença quando o recebido é menor', () => {
    const { linhas, resumo } = conciliar([pedido()], [repasse({ valor: 70 })])
    expect(linhas[0].status).toBe('divergente')
    expect(linhas[0].diferenca).toBe(-15)
    expect(resumo.divergentes).toBe(1)
    expect(resumo.totalDiferenca).toBe(-15)
  })

  it('soma vários lançamentos do mesmo pedido (venda + comissão + frete)', () => {
    const repasses: RepasseConciliavel[] = [
      repasse({ id: 'r1', tipo: 'venda', valor: 100 }),
      repasse({ id: 'r2', tipo: 'comissao', valor: -10 }),
      repasse({ id: 'r3', tipo: 'frete', valor: -5 }),
    ]
    const { linhas, resumo } = conciliar([pedido()], repasses)
    expect(linhas[0].recebido).toBe(85)
    expect(linhas[0].qtdRepasses).toBe(3)
    expect(linhas[0].status).toBe('conciliado')
    expect(resumo.repassesOrfaos).toHaveLength(0)
  })

  it('marca sem_repasse quando o pedido não tem lançamento', () => {
    const { linhas, resumo } = conciliar([pedido()], [])
    expect(linhas[0].status).toBe('sem_repasse')
    expect(linhas[0].recebido).toBe(0)
    expect(resumo.semRepasse).toBe(1)
  })

  it('marca cancelado/devolvido sem exigir repasse', () => {
    const { linhas, resumo } = conciliar([pedido({ status: 'cancelado' })], [])
    expect(linhas[0].status).toBe('cancelado')
    expect(resumo.cancelados).toBe(1)
  })

  it('separa lançamentos órfãos (sem pedido correspondente)', () => {
    const { resumo } = conciliar(
      [pedido()],
      [repasse(), repasse({ id: 'rx', numero_pedido: 'ML-999', valor: 40 })],
    )
    expect(resumo.repassesOrfaos).toHaveLength(1)
    expect(resumo.repassesOrfaos[0].numero_pedido).toBe('ML-999')
    expect(resumo.totalOrfaos).toBe(40)
  })

  it('não casa lançamento de outro canal', () => {
    const { linhas, resumo } = conciliar([pedido({ canal: 'c1' })], [repasse({ canal: 'c2' })])
    expect(linhas[0].status).toBe('sem_repasse')
    expect(resumo.repassesOrfaos).toHaveLength(1)
  })

  it('ignora a caixa e os espaços na hora de casar o número', () => {
    const { linhas } = conciliar(
      [pedido({ numero_pedido: ' ml-100' })],
      [repasse({ numero_pedido: 'ML-100 ' })],
    )
    expect(linhas[0].status).toBe('conciliado')
  })
})

describe('rótulos e percentual', () => {
  it('devolve rótulo legível para cada status', () => {
    expect(rotuloStatus('conciliado')).toBe('Conciliado')
    expect(rotuloStatus('divergente')).toBe('Divergente')
    expect(rotuloStatus('sem_repasse')).toBe('Sem repasse')
    expect(rotuloStatus('cancelado')).toBe('Cancelado / devolvido')
  })

  it('calcula o percentual de divergência sobre o esperado', () => {
    const r = conciliar([pedido()], [repasse({ valor: 68 })]).resumo
    expect(percentualDivergencia(r)).toBe(-20)
    expect(percentualDivergencia({ ...r, totalEsperado: 0 })).toBe(0)
  })

  it('arredonda para 2 casas', () => {
    expect(arredondar(10.005)).toBe(10.01)
    expect(arredondar(0.1 + 0.2)).toBe(0.3)
  })
})
