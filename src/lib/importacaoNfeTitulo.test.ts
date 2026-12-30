import { describe, it, expect } from 'vitest'
import type { NotaXmlNfe } from './nfeXmlParser'
import {
  casarFornecedor,
  competenciaDaNota,
  identificarFornecedor,
  lerCobrancaNfe,
  montarTitulosDaNota,
  normalizarNome,
  pendenciasDoTitulo,
  vencimentoPadraoPorEmissao,
  type CobrancaNfe,
} from './importacaoNfeTitulo'

function notaBase(extra?: Partial<NotaXmlNfe>): NotaXmlNfe {
  return {
    numero: '1234',
    serie: '1',
    emitente_nome: 'Fornecedor ABC Ltda',
    emitente_cnpj: '11222333000181',
    emitente_uf: 'SP',
    emitente_cidade: 'São Paulo',
    data_emissao: '2026-11-15T10:00:00-03:00',
    valor_produtos: 1000,
    valor_frete: 0,
    valor_seguro: 0,
    valor_desconto: 0,
    valor_outras: 0,
    valor_ipi: 0,
    valor_icms: 180,
    valor_icms_st: 0,
    valor_pis: 0,
    valor_cofins: 0,
    valor_iss: 0,
    valor_cbs: 0,
    valor_ibs_estadual: 0,
    valor_ibs_municipal: 0,
    valor_ibs_total: 0,
    valor_imposto_seletivo: 0,
    valor_total: 1000,
    itens: [],
    avisos: [],
    ...extra,
  }
}

describe('normalizarNome', () => {
  it('ignora acento, caixa e pontuação', () => {
    expect(normalizarNome('Fornecedor ABC Ltda.')).toBe('FORNECEDOR ABC LTDA')
    expect(normalizarNome('INDÚSTRIA SÃO JOÃO')).toBe('INDUSTRIA SAO JOAO')
  })
})

describe('identificarFornecedor', () => {
  it('usa o CNPJ como chave quando o emitente é PJ', () => {
    const f = identificarFornecedor(notaBase())!
    expect(f.documento).toBe('11222333000181')
    expect(f.chave).toBe('11222333000181')
    expect(f.tipoPessoa).toBe('PJ')
    expect(f.nome).toBe('Fornecedor ABC Ltda')
  })

  it('cai para o nome normalizado quando a nota não traz CNPJ', () => {
    const f = identificarFornecedor(notaBase({ emitente_cnpj: undefined }))!
    expect(f.documento).toBe('')
    expect(f.chave).toBe('FORNECEDOR ABC LTDA')
  })

  it('marca CPF de 11 dígitos como pessoa física', () => {
    const f = identificarFornecedor(notaBase({ emitente_cnpj: '12345678901' }))!
    expect(f.tipoPessoa).toBe('PF')
  })

  it('devolve null sem nome e sem documento', () => {
    expect(identificarFornecedor(notaBase({ emitente_nome: undefined }))).toBeNull()
  })
})

describe('casarFornecedor', () => {
  const cadastrados = [
    { id: 'f1', cnpj_cpf: '11.222.333/0001-81', razao_social: 'FORNECEDOR ABC LTDA' },
    { id: 'f2', cnpj_cpf: '99888777000166', razao_social: 'Outro Fornecedor ME' },
  ]

  it('acha o fornecedor pelo CNPJ, ignorando a máscara', () => {
    const r = casarFornecedor(identificarFornecedor(notaBase())!, cadastrados)
    expect(r.situacao).toBe('encontrado')
    if (r.situacao === 'encontrado') expect(r.fornecedor.id).toBe('f1')
  })

  it('não confunde com outro CNPJ: cadastro novo', () => {
    const nota = notaBase({ emitente_nome: 'Novo Fornecedor', emitente_cnpj: '44555666000199' })
    const r = casarFornecedor(identificarFornecedor(nota)!, cadastrados)
    expect(r.situacao).toBe('novo')
  })

  it('mesmo CNPJ com razão social diferente pede confirmação', () => {
    const nota = notaBase({ emitente_nome: 'ABC COMERCIO DE PECAS' })
    const r = casarFornecedor(identificarFornecedor(nota)!, cadastrados)
    expect(r.situacao).toBe('divergente')
    if (r.situacao === 'divergente') expect(r.fornecedor.id).toBe('f1')
  })

  it('sem CNPJ na nota, casa pelo nome', () => {
    const nota = notaBase({ emitente_cnpj: undefined, emitente_nome: 'outro fornecedor me' })
    const r = casarFornecedor(identificarFornecedor(nota)!, cadastrados)
    expect(r.situacao).toBe('encontrado')
    if (r.situacao === 'encontrado') expect(r.fornecedor.id).toBe('f2')
  })
})

describe('vencimento e competência', () => {
  it('sem cobrança, vence no 1º do mês seguinte à emissão', () => {
    expect(vencimentoPadraoPorEmissao('2026-11-15')).toBe('2026-12-01')
  })

  it('vira o ano quando a emissão é em dezembro', () => {
    expect(vencimentoPadraoPorEmissao('2026-12-20')).toBe('2027-01-01')
  })

  it('competência é o mês de emissão', () => {
    expect(competenciaDaNota('2026-11-15')).toBe('2026-11')
    expect(competenciaDaNota(undefined)).toBeUndefined()
  })
})

describe('montarTitulosDaNota', () => {
  it('nota sem duplicata gera um título com o total e o vencimento informado', () => {
    const titulos = montarTitulosDaNota(notaBase(), null, { vencimentoManual: '2026-12-10' })
    expect(titulos).toHaveLength(1)
    expect(titulos[0].valor).toBe(1000)
    expect(titulos[0].vencimento).toBe('2026-12-10')
    expect(titulos[0].descricao).toBe('NF-e 1234/1 — Fornecedor ABC Ltda')
    expect(titulos[0].documento).toBe('1234/1')
    expect(titulos[0].competencia).toBe('2026-11')
  })

  it('usa o total da nota, não a soma dos itens', () => {
    const nota = notaBase({ valor_produtos: 900, valor_frete: 100, valor_total: 1000 })
    const titulos = montarTitulosDaNota(nota, null)
    expect(titulos[0].valor).toBe(1000)
  })

  it('uma duplicata por parcela, com o número na descrição', () => {
    const cobranca: CobrancaNfe = {
      parcelas: [
        { numero: '001', vencimento: '2026-12-15', valor: 400 },
        { numero: '002', vencimento: '2027-01-15', valor: 600 },
      ],
    }
    const titulos = montarTitulosDaNota(notaBase(), cobranca)
    expect(titulos).toHaveLength(2)
    expect(titulos[0].vencimento).toBe('2026-12-15')
    expect(titulos[1].vencimento).toBe('2027-01-15')
    expect(titulos.map((t) => t.valor)).toEqual([400, 600])
    expect(titulos[0].descricao).toContain('parcela 001/2')
    expect(titulos[1].parcela).toBe('002')
  })

  it('diferença de centavos entre parcelas e total vai para a última parcela', () => {
    const nota = notaBase({ valor_total: 1000 })
    const cobranca: CobrancaNfe = {
      parcelas: [
        { numero: '1', vencimento: '2026-12-15', valor: 333.33 },
        { numero: '2', vencimento: '2027-01-15', valor: 333.33 },
        { numero: '3', vencimento: '2027-02-15', valor: 333.33 },
      ],
    }
    const titulos = montarTitulosDaNota(nota, cobranca)
    const soma = titulos.reduce((s, t) => s + t.valor, 0)
    expect(Number(soma.toFixed(2))).toBe(1000)
    expect(titulos[2].valor).toBe(333.34)
  })

  it('nota com total zero não gera título', () => {
    expect(montarTitulosDaNota(notaBase({ valor_total: 0 }), null)).toHaveLength(0)
  })

  it('leva a chave de acesso para não importar a mesma nota duas vezes', () => {
    const nota = notaBase({ chave_acesso: '35261111222333000181550010000123451234567890' })
    const titulos = montarTitulosDaNota(nota, null)
    expect(titulos[0].chaveAcesso).toBe('35261111222333000181550010000123451234567890')
  })
})

describe('lerCobrancaNfe', () => {
  const xmlComCobranca = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe><infNFe Id="NFe35261111222333000181550010000123451234567890" versao="4.00">
    <ide><nNF>1234</nNF><serie>1</serie></ide>
    <cobr>
      <fat><nFat>1234</nFat><vLiq>1000.00</vLiq></fat>
      <dup><nDup>001</nDup><dVenc>2026-12-15</dVenc><vDup>400.00</vDup></dup>
      <dup><nDup>002</nDup><dVenc>2027-01-15</dVenc><vDup>600.00</vDup></dup>
    </cobr>
  </infNFe></NFe>
</nfeProc>`

  it('lê as duplicatas do grupo cobr', () => {
    const c = lerCobrancaNfe(xmlComCobranca)!
    expect(c).not.toBeNull()
    expect(c.parcelas).toHaveLength(2)
    expect(c.parcelas[0]).toEqual({ numero: '001', vencimento: '2026-12-15', valor: 400 })
    expect(c.numero_fatura).toBe('1234')
    expect(c.valor_liquido).toBe(1000)
  })

  it('devolve null quando a nota não tem cobrança', () => {
    const semCobr = `<?xml version="1.0"?><nfeProc><NFe><infNFe><ide><nNF>1</nNF></ide></infNFe></NFe></nfeProc>`
    expect(lerCobrancaNfe(semCobr)).toBeNull()
  })

  it('devolve null em XML inválido, sem lançar', () => {
    expect(lerCobrancaNfe('isto não é xml')).toBeNull()
    expect(lerCobrancaNfe('')).toBeNull()
  })
})

describe('pendenciasDoTitulo', () => {
  it('lista o que falta, em ordem de leitura do formulário', () => {
    expect(pendenciasDoTitulo({ valor: 100, vencimento: '2026-12-01' })).toEqual([
      'Fornecedor / credor',
      'Descrição',
      'Conta do Plano de Contas',
    ])
  })

  it('não lista nada quando o título está completo', () => {
    expect(
      pendenciasDoTitulo({
        parte: 'Fornecedor',
        descricao: 'Compra',
        valor: 100,
        vencimento: '2026-12-01',
        plano_conta: 'pc1',
      }),
    ).toEqual([])
  })

  it('valor zero conta como falta', () => {
    expect(
      pendenciasDoTitulo({
        parte: 'F',
        descricao: 'D',
        valor: 0,
        vencimento: '2026-12-01',
        plano_conta: 'x',
      }),
    ).toEqual(['Valor'])
  })
})
