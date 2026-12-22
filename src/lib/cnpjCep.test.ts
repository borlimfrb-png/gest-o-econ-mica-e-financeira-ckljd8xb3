import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  buscarCep,
  buscarCnpj,
  cnpjValido,
  mascararCnpj,
  mensagemCnpj,
  statusCnpj,
  tituloCase,
} from './cnpjCep'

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

describe('tituloCase', () => {
  it('deixa as preposições em minúscula e capitaliza as palavras', () => {
    expect(tituloCase('SAO SEBASTIAO DO CAI')).toBe('Sao Sebastiao do Cai')
    expect(tituloCase('RIO DE JANEIRO')).toBe('Rio de Janeiro')
    expect(tituloCase('')).toBe('')
  })
})

describe('buscarCnpj', () => {
  const original = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(() => {
    globalThis.fetch = original
  })

  it('não consulta quando o CNPJ é inválido', async () => {
    const spy = vi.fn()
    globalThis.fetch = spy as unknown as typeof fetch
    const r = await buscarCnpj('11.222.333/0001-80')
    expect(r).toEqual({ ok: false, motivo: 'invalido' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('mapeia os dados da BrasilAPI para o cadastro', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        razao_social: 'PETROLEO BRASILEIRO S A PETROBRAS',
        nome_fantasia: 'PETROBRAS - EDISE',
        cep: '20031170',
        logradouro: 'REPUBLICA DO CHILE',
        numero: '65',
        complemento: '',
        bairro: 'CENTRO',
        municipio: 'RIO DE JANEIRO',
        uf: 'RJ',
        ddd_telefone_1: '2121660000',
        email: null,
        data_inicio_atividade: '1966-09-28',
        descricao_situacao_cadastral: 'ATIVA',
        porte: 'DEMAIS',
        opcao_pelo_mei: false,
        opcao_pelo_simples: false,
      }),
    })) as unknown as typeof fetch

    const r = await buscarCnpj('33.000.167/0001-01')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.razaoSocial).toBe('PETROLEO BRASILEIRO S A PETROBRAS')
      expect(r.dados.cidade).toBe('Rio de Janeiro')
      expect(r.dados.estado).toBe('RJ')
      expect(r.dados.cep).toBe('20031170')
      expect(r.dados.telefone).toBe('2121660000')
      expect(r.dados.dataFundacao).toBe('1966-09-28')
      expect(r.dados.ehSimples).toBe(false)
    }
  })

  it('trata 400 (CNPJ não encontrado) como nao_encontrado', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ message: 'CNPJ inválido.' }),
    })) as unknown as typeof fetch
    const r = await buscarCnpj('11.222.333/0001-81')
    expect(r).toEqual({ ok: false, motivo: 'nao_encontrado' })
  })

  it('trata falha de rede sem lançar', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const r = await buscarCnpj('11.222.333/0001-81')
    expect(r).toEqual({ ok: false, motivo: 'falha' })
  })
})
