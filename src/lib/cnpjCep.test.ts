import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { buscarCep, cnpjValido, mascararCnpj, mensagemCnpj, statusCnpj } from './cnpjCep'

describe('cnpjValido', () => {
  it('aceita CNPJ válido com e sem máscara', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11222333000181')).toBe(true)
  })

  it('recusa dígito verificador errado', () => {
    expect(cnpjValido('11.222.333/0001-80')).toBe(false)
    expect(cnpjValido('12.345.678/0001-96')).toBe(false)
  })

  it('recusa sequência repetida e tamanho errado', () => {
    expect(cnpjValido('00.000.000/0000-00')).toBe(false)
    expect(cnpjValido('11.222.333/0001')).toBe(false)
    expect(cnpjValido('')).toBe(false)
  })
})

describe('statusCnpj e mensagemCnpj', () => {
  it('classifica vazio, incompleto, inválido e válido', () => {
    expect(statusCnpj('')).toBe('vazio')
    expect(statusCnpj('11.222')).toBe('incompleto')
    expect(statusCnpj('11.222.333/0001-80')).toBe('invalido')
    expect(statusCnpj('11.222.333/0001-81')).toBe('valido')
  })

  it('não devolve mensagem enquanto o campo está vazio', () => {
    expect(mensagemCnpj('')).toBeNull()
    expect(mensagemCnpj('11.222.333/0001-81')?.tipo).toBe('valido')
    expect(mensagemCnpj('11.222.333/0001-80')?.tipo).toBe('invalido')
  })
})

describe('mascararCnpj', () => {
  it('aplica a máscara parcialmente conforme digita', () => {
    expect(mascararCnpj('11')).toBe('11')
    expect(mascararCnpj('11222')).toBe('11.222')
    expect(mascararCnpj('11222333000181')).toBe('11.222.333/0001-81')
  })

  it('descarta o excedente e caracteres não numéricos', () => {
    expect(mascararCnpj('11.222.333/0001-81999')).toBe('11.222.333/0001-81')
    expect(mascararCnpj('abc')).toBe('')
  })
})

describe('buscarCep', () => {
  const original = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(() => {
    globalThis.fetch = original
  })

  it('não consulta com CEP incompleto', async () => {
    const spy = vi.fn()
    globalThis.fetch = spy as unknown as typeof fetch
    const r = await buscarCep('01001')
    expect(r).toEqual({ ok: false, motivo: 'incompleto' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('devolve o endereço quando o ViaCEP responde', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        logradouro: 'Praça da Sé',
        bairro: 'Sé',
        localidade: 'São Paulo',
        uf: 'SP',
        complemento: 'lado ímpar',
        ibge: '3550308',
      }),
    })) as unknown as typeof fetch

    const r = await buscarCep('01001-000')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.endereco.cidade).toBe('São Paulo')
      expect(r.endereco.estado).toBe('SP')
      expect(r.endereco.logradouro).toBe('Praça da Sé')
    }
  })

  it('trata CEP inexistente (erro: true) como nao_encontrado', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ erro: 'true' }),
    })) as unknown as typeof fetch
    const r = await buscarCep('99999-999')
    expect(r).toEqual({ ok: false, motivo: 'nao_encontrado' })
  })

  it('trata falha de rede sem lançar', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const r = await buscarCep('01001000')
    expect(r).toEqual({ ok: false, motivo: 'falha' })
  })
})
