import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  buscarCep,
  cnpjValido,
  mapearCnpjSerpro,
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

describe('mapearCnpjSerpro', () => {
  it('mapeia a resposta oficial da Consulta CNPJ v2 (Serpro)', () => {
    const dados = mapearCnpjSerpro({
      ni: '33000167000101',
      nomeEmpresarial: 'PETROLEO BRASILEIRO S A PETROBRAS',
      nomeFantasia: 'PETROBRAS - EDISE',
      situacaoCadastral: { codigo: '2', data: '2005-11-03', motivo: '' },
      dataAbertura: '1966-09-28',
      endereco: {
        tipoLogradouro: 'AVENIDA',
        logradouro: 'REPUBLICA DO CHILE',
        numero: '65',
        complemento: '',
        cep: '20031170',
        bairro: 'CENTRO',
        municipio: { codigo: '6001', descricao: 'RIO DE JANEIRO' },
        uf: 'RJ',
      },
      telefones: [{ ddd: '21', numero: '21660000' }],
      correioEletronico: '',
      porte: '05',
    })
    expect(dados).not.toBeNull()
    expect(dados?.razaoSocial).toBe('PETROLEO BRASILEIRO S A PETROBRAS')
    expect(dados?.nomeFantasia).toBe('PETROBRAS - EDISE')
    expect(dados?.logradouro).toBe('Avenida Republica do Chile')
    expect(dados?.numero).toBe('65')
    expect(dados?.cidade).toBe('Rio de Janeiro')
    expect(dados?.estado).toBe('RJ')
    expect(dados?.cep).toBe('20031170')
    expect(dados?.telefone).toBe('2121660000')
    expect(dados?.dataFundacao).toBe('1966-09-28')
    expect(dados?.situacao).toBe('Ativa')
    expect(dados?.porte).toBe('')
  })

  it('traduz o código de porte oficial', () => {
    const base = { nomeEmpresarial: 'X LTDA', endereco: {} }
    expect(mapearCnpjSerpro({ ...base, porte: '01' })?.porte).toBe('Microempresa')
    expect(mapearCnpjSerpro({ ...base, porte: '03' })?.porte).toBe('Pequena')
    expect(mapearCnpjSerpro({ ...base, porte: '05' })?.porte).toBe('')
  })

  it('traduz situação cadastral e aceita código com ou sem zero à esquerda', () => {
    const base = { nomeEmpresarial: 'X LTDA', endereco: {} }
    expect(mapearCnpjSerpro({ ...base, situacaoCadastral: { codigo: '02' } })?.situacao).toBe(
      'Ativa',
    )
    expect(mapearCnpjSerpro({ ...base, situacaoCadastral: { codigo: '08' } })?.situacao).toBe(
      'Baixada',
    )
    expect(mapearCnpjSerpro({ ...base, situacaoCadastral: { codigo: '3' } })?.situacao).toBe(
      'Suspensa',
    )
  })

  it('devolve null quando a resposta não traz o nome empresarial', () => {
    expect(mapearCnpjSerpro({})).toBeNull()
    expect(mapearCnpjSerpro(null)).toBeNull()
  })
})
