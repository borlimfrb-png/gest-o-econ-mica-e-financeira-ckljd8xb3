import { describe, it, expect } from 'vitest'
import { textoParaCelula, coletarBlocos, tabelaParaAoa } from './exportadorExcel'

function montarRaiz(html: string): HTMLElement {
  const div = document.createElement('div')
  div.innerHTML = html
  return div
}

describe('textoParaCelula', () => {
  it('converte moeda pt-BR em número', () => {
    expect(textoParaCelula('R$ 1.234,56')).toBe(1234.56)
    expect(textoParaCelula('1.234,56')).toBe(1234.56)
  })

  it('converte negativo entre parênteses em número negativo', () => {
    expect(textoParaCelula('(R$ 500,00)')).toBe(-500)
  })

  it('converte percentual em número com formato', () => {
    const cel = textoParaCelula('12,5%')
    expect(cel).toEqual({ n: 12.5, formato: '0.00"%"' })
  })

  it('converte data dd/mm/aaaa em Date', () => {
    const cel = textoParaCelula('05/03/2024')
    expect(cel).toBeInstanceOf(Date)
    expect((cel as Date).getFullYear()).toBe(2024)
    expect((cel as Date).getMonth()).toBe(2)
  })

  it('mantém texto quando não é número nem data', () => {
    expect(textoParaCelula('Liquidez Corrente')).toBe('Liquidez Corrente')
  })

  it('retorna null para vazio e travessões', () => {
    expect(textoParaCelula('')).toBeNull()
    expect(textoParaCelula('—')).toBeNull()
    expect(textoParaCelula('—')).toBeNull()
  })
})

describe('coletarBlocos', () => {
  it('agrupa tabelas por seção-folha e ignora seções aninhadas', () => {
    const raiz = montarRaiz(`
      <section aria-label="Liquidez"><table><tr><th>Índice</th></tr><tr><td>1,5</td></tr></table></section>
      <section><section aria-label="Aninhada"><table><tr><th>x</th></tr></table></section></section>
      <table><tr><th>Solta</th></tr></table>
    `)
    const blocos = coletarBlocos(raiz)
    // "Aninhada" é folha mas a externa contém a interna — externa descartada;
    // a interna é coletada como seção-folha; "Solta" vai para o bloco Tabelas.
    const titulos = blocos.map((b) => b.titulo)
    expect(titulos).toContain('Liquidez')
    expect(titulos).toContain('Tabelas')
  })

  it('não cria bloco para seção sem tabela', () => {
    const raiz = montarRaiz(`<section aria-label="Vazia"><p>sem tabela</p></section>`)
    expect(coletarBlocos(raiz)).toHaveLength(0)
  })
})

describe('tabelaParaAoa', () => {
  it('extrai cabeçalho e corpo com tipos corretos', () => {
    const raiz = montarRaiz(`
      <table>
        <thead><tr><th>Conta</th><th>Valor</th></tr></thead>
        <tbody>
          <tr><td>Caixa</td><td>R$ 1.000,00</td></tr>
          <tr><td>Margem</td><td>—</td></tr>
        </tbody>
      </table>
    `)
    const aoa = tabelaParaAoa(raiz.querySelector('table') as HTMLTableElement)
    expect(aoa).toHaveLength(3)
    expect(aoa[0]).toEqual(['Conta', 'Valor'])
    expect(aoa[1]).toEqual(['Caixa', 1000])
    expect(aoa[2]).toEqual(['Margem', null])
  })
})
