import { describe, it, expect } from 'vitest'
import {
  calcularDvChaveNfseNacional,
  gerarChaveAcessoNfseNacional,
  validarChaveAcessoNfseNacional,
  gerarIdDpsNacional,
  normalizarChaveNfse,
} from './nfseChaveAcesso'

/**
 * Testes da chave de acesso nacional no LEIAUTE 1.02 (NT 009).
 * O que mudou em 08/12/2026: posições 41–49 passaram a ser
 * série da DPS (5) + código alfanumérico (4), no lugar de 9 dígitos.
 */
describe('nfseChaveAcesso — leiaute 1.02 (50 posições)', () => {
  it('normaliza preservando letras (o leiaute 1.02 admite alfanumérico)', () => {
    expect(normalizarChaveNfse('3550308 2 2 30915624000108')).toBe('35503082230915624000108')
    // Letras NÃO são descartadas.
    expect(normalizarChaveNfse('abc-123 xy')).toBe('ABC123XY')
  })

  it('gera chave com 50 posições e carrega a série da DPS nas posições 41–45', () => {
    const chave = gerarChaveAcessoNfseNacional({
      codigoMunicipio: '3524501',
      tipoAmbiente: '2',
      cpfCnpjPrestador: '30.915.624/0001-08',
      numeroNfse: 1,
      ano: 2027,
      mes: 1,
      serieDps: '7',
      codigoAleatorio: 'A1B2',
    })

    expect(chave).toHaveLength(50)
    expect(chave.startsWith('3524501')).toBe(true)

    const r = validarChaveAcessoNfseNacional(chave)
    expect(r.valida).toBe(true)
    // Série da DPS com 5 posições: '7' -> '00007'
    expect(r.detalhes?.serieDps).toBe('00007')
    expect(r.detalhes?.cNFSe).toBe('A1B2')
    expect(r.detalhes?.tpInsc).toBe('2')
    expect(r.detalhes?.nNFSe).toBe('0000000000001')
  })

  it('aceita código alfanumérico e sobrevive à validação com letras', () => {
    const chave = gerarChaveAcessoNfseNacional({
      codigoMunicipio: '3524501',
      cpfCnpjPrestador: '30915624000108',
      numeroNfse: 10,
      ano: 2027,
      mes: 2,
      serieDps: 1,
      codigoAleatorio: 'ZZ99',
    })

    expect(chave).toHaveLength(50)
    const r = validarChaveAcessoNfseNacional(chave)
    expect(r.valida).toBe(true)
    expect(r.detalhes?.cNFSe).toBe('ZZ99')
  })

  it('duas chaves do mesmo número com séries diferentes NÃO colidem', () => {
    const base = {
      codigoMunicipio: '3524501',
      cpfCnpjPrestador: '30915624000108',
      numeroNfse: 5,
      ano: 2027,
      mes: 1,
      codigoAleatorio: 'AAAA',
    }
    const a = gerarChaveAcessoNfseNacional({ ...base, serieDps: '1' })
    const b = gerarChaveAcessoNfseNacional({ ...base, serieDps: '2' })
    expect(a).not.toBe(b)
    expect(a.slice(40, 45)).toBe('00001')
    expect(b.slice(40, 45)).toBe('00002')
  })

  it('rejeita chave com menos de 50 posições', () => {
    const r = validarChaveAcessoNfseNacional('355030822309156240001080000000000001')
    expect(r.valida).toBe(false)
    expect(r.motivo).toContain('50')
  })

  it('rejeita chave com DV adulterado', () => {
    const chave = gerarChaveAcessoNfseNacional({
      codigoMunicipio: '3524501',
      cpfCnpjPrestador: '30915624000108',
      numeroNfse: 50,
      serieDps: '1',
      codigoAleatorio: 'AB12',
    })
    const dvOriginal = chave.slice(-1)
    const dvInvalido = dvOriginal === '9' ? '0' : String(Number(dvOriginal) + 1)
    const adulterada = `${chave.slice(0, 49)}${dvInvalido}`

    const r = validarChaveAcessoNfseNacional(adulterada)
    expect(r.valida).toBe(false)
    expect(r.motivo).toContain('Dígito verificador inválido')
  })

  it('rejeita tipo de inscrição fora de 1/2', () => {
    const chave = gerarChaveAcessoNfseNacional({
      codigoMunicipio: '3524501',
      cpfCnpjPrestador: '30915624000108',
      numeroNfse: 3,
      serieDps: '1',
      codigoAleatorio: 'CD34',
    })
    const adulterada = `${chave.slice(0, 8)}9${chave.slice(9)}`
    const r = validarChaveAcessoNfseNacional(adulterada)
    expect(r.valida).toBe(false)
    expect(r.motivo).toContain('Tipo de inscrição')
  })

  it('o DV é numérico e muda com o conteúdo', () => {
    const dv1 = calcularDvChaveNfseNacional(
      '352450122309156240001080000000000001' + '2701' + '00001' + 'AAAA',
    )
    expect(/^\d$/.test(dv1)).toBe(true)
    const dv2 = calcularDvChaveNfseNacional(
      '352450122309156240001080000000000001' + '2701' + '00001' + 'AAAB',
    )
    expect(dv1).not.toBe(dv2)
  })
})

describe('Id da DPS (45 posições) — regra oficial de tpInsc', () => {
  it('CNPJ recebe tipo de inscrição 2', () => {
    const id = gerarIdDpsNacional('3524501', '30.915.624/0001-08', '1', 1)
    expect(id).toHaveLength(45)
    expect(id.startsWith('DPS')).toBe(true)
    // "DPS" + 3524501 + "2" (CNPJ)
    expect(id.slice(3, 11)).toBe('35245012')
    expect(id.slice(11, 25)).toBe('30915624000108')
    expect(id.slice(25, 30)).toBe('00001')
    expect(id.slice(30, 45)).toBe('000000000000001')
  })

  it('CPF recebe tipo de inscrição 1, com zeros à esquerda', () => {
    const id = gerarIdDpsNacional('3524501', '12345678901', '1', 7)
    expect(id).toHaveLength(45)
    // "DPS" + 3524501 + "1" (CPF)
    expect(id.slice(3, 11)).toBe('35245011')
    expect(id.slice(11, 25)).toBe('00012345678901')
    expect(id.slice(30, 45)).toBe('000000000000007')
  })

  it('o código anterior invertia CPF e CNPJ — este teste trava a correção', () => {
    const cnpj = gerarIdDpsNacional('3524501', '30915624000108', '1', 1)
    const cpf = gerarIdDpsNacional('3524501', '12345678901', '1', 1)
    // CNPJ => 2, CPF => 1 (e não o contrário)
    expect(cnpj.charAt(10)).toBe('2')
    expect(cpf.charAt(10)).toBe('1')
  })

  it('normaliza série com 5 posições e número com 15', () => {
    const id = gerarIdDpsNacional('3524501', '30915624000108', '900', 123456)
    expect(id.slice(25, 30)).toBe('00900')
    expect(id.slice(30, 45)).toBe('000000000123456')
  })
})
