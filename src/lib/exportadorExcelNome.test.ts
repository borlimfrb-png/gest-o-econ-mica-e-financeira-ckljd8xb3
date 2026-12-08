import { describe, it, expect } from 'vitest'
import { sanitizeNomeArquivo } from './exportacaoPlanoContas'

describe('nome de arquivo de exportação', () => {
  it('sanitiza nome de empresa com acentos e espaços', () => {
    expect(sanitizeNomeArquivo('Metalúrgica São José Ltda')).toBe('metalurgica-sao-jose-ltda')
  })

  it('monta o padrão relatorio-empresa-exercicio', () => {
    const base = sanitizeNomeArquivo('laudo-bsc')
    const entidade = sanitizeNomeArquivo('Molare Indústria')
    expect(`${base}-${entidade}-2026.xlsx`).toBe('laudo-bsc-molare-industria-2026.xlsx')
  })
})
