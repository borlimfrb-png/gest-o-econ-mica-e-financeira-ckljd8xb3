import { describe, expect, it } from 'vitest'
import { formatarDigitosComoMoeda, formatarMoedaBrl, parseNumeroBrl } from './inputValorBrl'

describe('parseNumeroBrl', () => {
  it('interpreta pt-BR com milhar e centavos', () => {
    expect(parseNumeroBrl('1.234,56')).toBe(1234.56)
  })

  it('interpreta valor com prefixo R$ e espaços', () => {
    expect(parseNumeroBrl('R$ 1.234,56')).toBe(1234.56)
  })

  it('interpreta ponto único de 3 dígitos como milhar (não decimal)', () => {
    expect(parseNumeroBrl('1.234')).toBe(1234)
  })

  it('interpreta ponto único de 2 dígitos como decimal (nunca multiplica por 100)', () => {
    expect(parseNumeroBrl('1234.56')).toBe(1234.56)
  })

  it('vírgula sozinha é decimal', () => {
    expect(parseNumeroBrl('1,5')).toBe(1.5)
  })

  it('texto vazio / inválido => undefined (nunca NaN gravado)', () => {
    expect(parseNumeroBrl('')).toBeUndefined()
    expect(parseNumeroBrl('abc')).toBeUndefined()
    expect(parseNumeroBrl('R$')).toBeUndefined()
  })

  it('aceita negativos', () => {
    expect(parseNumeroBrl('-R$ 10,00')).toBe(-10)
  })
})

describe('formatarDigitosComoMoeda', () => {
  it('cada dígito entra como centavo (padrão gateway)', () => {
    expect(formatarDigitosComoMoeda('1')).toBe('R$ 0,01')
    expect(formatarDigitosComoMoeda('12345')).toBe('R$ 123,45')
    expect(formatarDigitosComoMoeda('1234567')).toBe('R$ 12.345,67')
  })

  it('mantém o sinal negativo digitado', () => {
    expect(formatarDigitosComoMoeda('-12345')).toBe('-R$ 123,45')
  })

  it('ignora pontuação de colagem e usa só os dígitos', () => {
    expect(formatarDigitosComoMoeda('1.234,56')).toBe('R$ 1.234,56')
  })

  it('texto vazio => vazio', () => {
    expect(formatarDigitosComoMoeda('')).toBe('')
    expect(formatarDigitosComoMoeda('R$ ')).toBe('')
  })
})

describe('formatarMoedaBrl', () => {
  it('formata com prefixo R$, milhar com ponto e decimal com vírgula', () => {
    expect(formatarMoedaBrl(1234.56)).toBe('R$ 1.234,56')
    expect(formatarMoedaBrl(0)).toBe('R$ 0,00')
    expect(formatarMoedaBrl(-10)).toBe('-R$ 10,00')
    expect(formatarMoedaBrl(undefined)).toBe('')
  })
})
