import { describe, it, expect } from 'vitest'
// O módulo vive em src/services/ (não é uma lib de cálculo pura).
import {
  calcularDataEncerramento,
  separarParcelasRescisao,
} from '@/services/rescisaoContratoService'

/**
 * Rescisão contratual (28/12/2026): cláusula quinta dá a qualquer das partes o
 * direito de encerrar com aviso de 30 dias, sem multa e SEM cobrar as mensalidades
 * remanescentes. Estes testes protegem a regra que evita prejuízo dos dois lados:
 *  - cliente não recebe boleto depois do encerramento;
 *  - a Borlim não perde a parcela referente ao serviço já prestado;
 *  - nenhuma parcela paga é apagada do histórico.
 */

describe('cálculo da data de encerramento', () => {
  it('soma 30 dias ao aviso', () => {
    expect(calcularDataEncerramento('2026-12-28')).toBe('2027-01-27')
  })

  it('atravessa ano e mês sem erro de fuso', () => {
    expect(calcularDataEncerramento('2026-01-31')).toBe('2026-03-02')
    expect(calcularDataEncerramento('2026-03-01')).toBe('2026-03-31')
  })
})

describe('separação das parcelas na rescisão', () => {
  const parcelas = [
    { id: 'p1', vencimento: '2026-10-10', valor: 1000, status: 'Pago' },
    { id: 'p2', vencimento: '2026-11-10', valor: 1000, status: 'Pago' },
    { id: 'p3', vencimento: '2027-01-10', valor: 1000, status: 'Pendente' }, // antes do encerramento
    { id: 'p4', vencimento: '2027-02-10', valor: 1000, status: 'Pendente' }, // depois
    { id: 'p5', vencimento: '2027-03-10', valor: 1000, status: 'Pendente' }, // depois
  ]

  // Aviso em 2026-12-28 -> encerramento em 2027-01-27
  const encerramento = '2027-01-27'

  it('cancela só as pendentes que vencem depois do encerramento', () => {
    const r = separarParcelasRescisao(parcelas, encerramento)
    expect(r.cancelar.map((p) => p.id)).toEqual(['p4', 'p5'])
    expect(r.valorCancelado).toBe(2000)
  })

  it('mantém a parcela vencida dentro do aviso (serviço prestado)', () => {
    const r = separarParcelasRescisao(parcelas, encerramento)
    expect(r.manter.map((p) => p.id)).toContain('p3')
  })

  it('preserva as parcelas pagas, sem nunca apagá-las', () => {
    const r = separarParcelasRescisao(parcelas, encerramento)
    const idsPagos = r.pagasPreservadas.map((p) => p.id)
    expect(idsPagos).toEqual(['p1', 'p2'])
    // Paga nunca entra na lista de cancelamento, mesmo vencendo depois.
    expect(r.cancelar.map((p) => p.id)).not.toContain('p1')
  })

  it('contrato já quitado: nada a cancelar', () => {
    const soPagas = parcelas.map((p) => ({ ...p, status: 'Pago' }))
    const r = separarParcelasRescisao(soPagas, encerramento)
    expect(r.cancelar).toHaveLength(0)
    expect(r.valorCancelado).toBe(0)
    expect(r.manter).toHaveLength(5)
  })

  it('valor mantido é a soma do que continua cobrável', () => {
    const r = separarParcelasRescisao(parcelas, encerramento)
    expect(r.valorMantido).toBe(3000) // p1 + p2 + p3
  })
})
