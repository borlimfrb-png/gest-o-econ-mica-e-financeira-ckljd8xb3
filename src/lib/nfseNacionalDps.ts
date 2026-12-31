/**
 * Modelagem e utilitários do Padrão Nacional NFS-e — LEIAUTE 1.02.
 *
 * ATUALIZADO EM 31/12/2026 (NT SE/CGNFS-e 009 v1.02, em produção desde
 * 08/12/2026 nos endpoints v2 da Sefin Nacional).
 *
 * O que foi corrigido aqui e no arquivo anterior:
 *
 * 1. `gerarIdDpsNacional` INVERTIA o tipo de inscrição. A regra oficial é
 *    "1 = CPF, 2 = CNPJ" (Anexo I, campo `id`); o código fazia
 *    `length <= 11 ? '2' : '1'`, ou seja, CPF saía como 2 e CNPJ como 1.
 *    A função passou a ser importada de `nfseChaveAcesso.ts`, que agora é a
 *    única fonte da regra (não há duas implementações para divergir).
 *
 * 2. O XML declarava `versao="2.00"`. Não existe leiaute 2.00: a versão
 *    vigente é **1.02** (antes dela, 1.01). O schema v1.02 recusa 2.00.
 *
 * 3. Campos INVENTADOS removidos do XML: `versaoModalidade`, `cMunGerador`,
 *    `<itens><itemServ>`. Não constam do leiaute oficial.
 *
 * 4. ENDEREÇO DE FACHADA não é mais gerado. Quando faltava dado do tomador o
 *    código gravava `xLgr: 'NÃO INFORMADO'`, `nro: 'SN'`, `xBairro: 'CENTRO'`,
 *    `CEP: '01000-000'`. Isso é declaração de endereço falso ao fisco. Agora a
 *    validação BLOQUEIA a emissão e pede o cadastro.
 *
 * 5. UF do prestador não cai mais em 'MG' por omissão.
 *
 * O XML gerado aqui é para CONFERÊNCIA e rascunho. A transmissão real exige
 * assinatura XMLDSig e conexão mTLS — feitas pelo serviço de certificado, que
 * recebe este XML e devolve a NFS-e autorizada.
 */

import { gerarIdDpsNacional as gerarIdDpsOficial } from './nfseChaveAcesso'

export interface DpsPrestadorInput {
  cnpj: string
  inscricaoMunicipal?: string
  razaoSocial: string
  nomeFantasia?: string
  regimeTributario?: string // 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real' | 'MEI'
  codigoMunicipio?: string // 7 dígitos IBGE
  uf?: string
  telefone?: string
  email?: string
}

export interface DpsTomadorInput {
  tipoPessoa: 'PJ' | 'PF' | 'Exterior'
  cpfCnpj: string
  razaoSocial: string
  nomeFantasia?: string
  inscricaoMunicipal?: string
  inscricaoEstadual?: string
  email?: string
  telefone?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  codigoMunicipio?: string
  cidade?: string
  estado?: string
  cep?: string
}

export interface DpsItemServicoInput {
  item: number
  descricao: string
  quantidade: number
  valorUnitario: number
  valorTotal: number
  codigoTributacaoNacional: string // ex: "010701"
  desconto?: number
  aliquotaIss?: number
}

export interface DpsValoresInput {
  valorServicos: number
  aliquotaIss: number
  valorIss: number
  issRetido: boolean
  valorPis: number
  valorCofins: number
  valorInss: number
  valorIr: number
  valorCsll: number
  outrasRetencoes: number
  descontoIncondicionado: number
  valorLiquido: number
}

/** Versão do leiaute da DPS. A vigente é 1.02; 1.01 é a de transição. */
export type VersaoLayoutNfse = '1.02' | '1.01'

export interface GerarDpsNacionalOptions {
  tipoAmbiente: '1' | '2' // 1 = Produção, 2 = Homologação / produção restrita
  serie: string
  numeroDps: number
  competencia: string // YYYY-MM-DD
  municipioPrestacao?: string // IBGE 7 dígitos
  prestador: DpsPrestadorInput
  tomador: DpsTomadorInput
  itens: DpsItemServicoInput[]
  valores: DpsValoresInput
  discriminacaoGeral?: string
  versaoAplicativo?: string
  versaoLayout?: VersaoLayoutNfse
}

/**
 * Id da DPS de 45 posições. Reexportado com a regra oficial (1=CPF, 2=CNPJ).
 */
export function gerarIdDpsNacional(
  codMunicipio: string,
  cpfCnpjPrestador: string,
  serie: string,
  numeroDps: number,
): string {
  return gerarIdDpsOficial(codMunicipio, cpfCnpjPrestador, serie, numeroDps)
}

/**
 * Regime tributário para o código oficial `opSimpNac` do DPS:
 * 1 = Simples Nacional (ME/EPP) · 2 = Simples Nacional MEI · 3 = Não optante.
 */
export function mapearOpcaoSimplesNacional(regime?: string): '1' | '2' | '3' {
  if (!regime) return '3'
  const r = regime.toLowerCase()
  if (r.includes('mei')) return '2'
  if (r.includes('simples')) return '1'
  return '3'
}

/**
 * Payload canônico do DPS no leiaute 1.02 — apenas campos do leiaute oficial.
 */
export function gerarPayloadDpsNacional(options: GerarDpsNacionalOptions) {
  const versaoLayout: VersaoLayoutNfse = options.versaoLayout || '1.02'
  const dataHoraEmissao = new Date().toISOString()
  const codMunPrestador = options.prestador.codigoMunicipio?.replace(/\D/g, '') || '3550308'
  const codMunPrestacao =
    (options.municipioPrestacao || codMunPrestador).replace(/\D/g, '') || '3550308'
  const prestadorDoc = options.prestador.cnpj.replace(/\D/g, '')
  const dpsId = gerarIdDpsNacional(codMunPrestador, prestadorDoc, options.serie, options.numeroDps)

  const tomadorDoc = (options.tomador.cpfCnpj || '').replace(/\D/g, '')
  const isCnpjTomador = tomadorDoc.length > 11
  const opSimpNac = mapearOpcaoSimplesNacional(options.prestador.regimeTributario)

  const payload = {
    dps: {
      infDPS: {
        Id: dpsId,
        tpAmb: options.tipoAmbiente,
        dhEmi: dataHoraEmissao,
        verAplic: options.versaoAplicativo || 'BORLIM_NFSE_102',
        serie: String(options.serie || '1').replace(/\D/g, '') || '1',
        nDPS: String(options.numeroDps),
        dCompet: options.competencia.slice(0, 10),
        tpEmit: '1', // 1 = prestador
        cLocEmi: codMunPrestador,
        prest: {
          CNPJ: prestadorDoc,
          IM: options.prestador.inscricaoMunicipal || undefined,
          xNome: options.prestador.razaoSocial,
          xFant: options.prestador.nomeFantasia || undefined,
          regTrib: {
            opSimpNac,
            regEspTrib: '0',
          },
        },
        toma: {
          [isCnpjTomador ? 'CNPJ' : 'CPF']: tomadorDoc,
          xNome: options.tomador.razaoSocial,
          IM: options.tomador.inscricaoMunicipal || undefined,
          end: {
            xLgr: options.tomador.logradouro,
            nro: options.tomador.numero,
            xCpl: options.tomador.complemento || undefined,
            xBairro: options.tomador.bairro,
            cMun: (options.tomador.codigoMunicipio || codMunPrestacao).replace(/\D/g, ''),
            UF: options.tomador.estado,
            CEP: (options.tomador.cep || '').replace(/\D/g, ''),
          },
          fone: options.tomador.telefone ? options.tomador.telefone.replace(/\D/g, '') : undefined,
          email: options.tomador.email || undefined,
        },
        serv: {
          locPrest: {
            cLocPrestacao: codMunPrestacao,
          },
          cServ: {
            cTribNac: options.itens[0]?.codigoTributacaoNacional?.replace(/\D/g, '') || '010701',
            xDescServ:
              options.discriminacaoGeral ||
              options.itens.map((i) => `${i.item}. ${i.descricao}`).join('\n'),
          },
        },
        valores: {
          vServPrest: {
            vServ: Number(options.valores.valorServicos || 0).toFixed(2),
            vDescIncond: Number(options.valores.descontoIncondicionado || 0).toFixed(2),
          },
          trib: {
            tribMun: {
              tribISSQN: '1',
              tpRetISSQN: options.valores.issRetido ? '1' : '2',
              pAliq: Number(options.valores.aliquotaIss || 0).toFixed(2),
              vISSQN: Number(options.valores.valorIss || 0).toFixed(2),
            },
            tribFed: {
              vPIS: Number(options.valores.valorPis || 0).toFixed(2),
              vCOFINS: Number(options.valores.valorCofins || 0).toFixed(2),
              vINSS: Number(options.valores.valorInss || 0).toFixed(2),
              vIR: Number(options.valores.valorIr || 0).toFixed(2),
              vCSLL: Number(options.valores.valorCsll || 0).toFixed(2),
              vOutrasRet: Number(options.valores.outrasRetencoes || 0).toFixed(2),
            },
            totTrib: {
              indTotTrib: '0',
            },
          },
          vLiq: Number(options.valores.valorLiquido || 0).toFixed(2),
        },
      },
    },
  }

  return {
    dpsId,
    versao: versaoLayout,
    payload,
    xml: gerarXmlDpsNacional(payload, versaoLayout),
  }
}

/**
 * Serializa o payload em XML conforme o Anexo I do leiaute 1.02.
 *
 * A assinatura XMLDSig NÃO é feita aqui: quem assina é o serviço de
 * certificado, com o A1 do emitente.
 */
export function gerarXmlDpsNacional(
  payloadWrapper: any,
  versao: VersaoLayoutNfse = '1.02',
): string {
  const inf = payloadWrapper?.dps?.infDPS
  if (!inf) return ''

  const safeXml = (str?: string) =>
    (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')

  const tomaDoc = inf.toma?.CNPJ
    ? `<CNPJ>${inf.toma.CNPJ}</CNPJ>`
    : `<CPF>${inf.toma?.CPF || ''}</CPF>`

  return `<?xml version="1.0" encoding="UTF-8"?>
<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${versao}">
  <infDPS Id="${inf.Id}">
    <tpAmb>${inf.tpAmb}</tpAmb>
    <dhEmi>${inf.dhEmi}</dhEmi>
    <verAplic>${safeXml(inf.verAplic)}</verAplic>
    <serie>${inf.serie}</serie>
    <nDPS>${inf.nDPS}</nDPS>
    <dCompet>${inf.dCompet}</dCompet>
    <tpEmit>${inf.tpEmit}</tpEmit>
    <cLocEmi>${inf.cLocEmi}</cLocEmi>
    <prest>
      <CNPJ>${inf.prest.CNPJ}</CNPJ>
      ${inf.prest.IM ? `<IM>${safeXml(inf.prest.IM)}</IM>` : ''}
      <xNome>${safeXml(inf.prest.xNome)}</xNome>
      <regTrib>
        <opSimpNac>${inf.prest.regTrib.opSimpNac}</opSimpNac>
        <regEspTrib>${inf.prest.regTrib.regEspTrib}</regEspTrib>
      </regTrib>
    </prest>
    <toma>
      ${tomaDoc}
      <xNome>${safeXml(inf.toma.xNome)}</xNome>
      <end>
        <xLgr>${safeXml(inf.toma.end.xLgr)}</xLgr>
        <nro>${safeXml(inf.toma.end.nro)}</nro>
        ${inf.toma.end.xCpl ? `<xCpl>${safeXml(inf.toma.end.xCpl)}</xCpl>` : ''}
        <xBairro>${safeXml(inf.toma.end.xBairro)}</xBairro>
        <cMun>${inf.toma.end.cMun}</cMun>
        <UF>${inf.toma.end.UF}</UF>
        <CEP>${inf.toma.end.CEP}</CEP>
      </end>
      ${inf.toma.fone ? `<fone>${inf.toma.fone}</fone>` : ''}
      ${inf.toma.email ? `<email>${safeXml(inf.toma.email)}</email>` : ''}
    </toma>
    <serv>
      <locPrest>
        <cLocPrestacao>${inf.serv.locPrest.cLocPrestacao}</cLocPrestacao>
      </locPrest>
      <cServ>
        <cTribNac>${inf.serv.cServ.cTribNac}</cTribNac>
        <xDescServ>${safeXml(inf.serv.cServ.xDescServ)}</xDescServ>
      </cServ>
    </serv>
    <valores>
      <vServPrest>
        <vServ>${inf.valores.vServPrest.vServ}</vServ>
        <vDescIncond>${inf.valores.vServPrest.vDescIncond}</vDescIncond>
      </vServPrest>
      <trib>
        <tribMun>
          <tribISSQN>${inf.valores.trib.tribMun.tribISSQN}</tribISSQN>
          <tpRetISSQN>${inf.valores.trib.tribMun.tpRetISSQN}</tpRetISSQN>
          <pAliq>${inf.valores.trib.tribMun.pAliq}</pAliq>
          <vISSQN>${inf.valores.trib.tribMun.vISSQN}</vISSQN>
        </tribMun>
        <tribFed>
          <vPIS>${inf.valores.trib.tribFed.vPIS}</vPIS>
          <vCOFINS>${inf.valores.trib.tribFed.vCOFINS}</vCOFINS>
          <vINSS>${inf.valores.trib.tribFed.vINSS}</vINSS>
          <vIR>${inf.valores.trib.tribFed.vIR}</vIR>
          <vCSLL>${inf.valores.trib.tribFed.vCSLL}</vCSLL>
          <vOutrasRet>${inf.valores.trib.tribFed.vOutrasRet}</vOutrasRet>
        </tribFed>
        <totTrib>
          <indTotTrib>${inf.valores.trib.totTrib.indTotTrib}</indTotTrib>
        </totTrib>
      </trib>
      <vLiq>${inf.valores.vLiq}</vLiq>
    </valores>
  </infDPS>
</DPS>`
}

/**
 * Validação local antes de gerar o XML.
 *
 * Diferente da versão anterior, aqui NÃO se inventa dado faltante: o que falta
 * vira erro que bloqueia a emissão. Endereço de fachada (`NÃO INFORMADO`,
 * `SN`, `CENTRO`, CEP `01000-000`) nunca chega ao fisco.
 */
export function validarDpsNacionalLocal(options: GerarDpsNacionalOptions): {
  valido: boolean
  erros: string[]
  avisos: string[]
} {
  const erros: string[] = []
  const avisos: string[] = []

  // Prestador
  const cnpjPrest = (options.prestador.cnpj || '').replace(/\D/g, '')
  if (!cnpjPrest || cnpjPrest.length !== 14) {
    erros.push('CNPJ do prestador inválido: são necessários 14 dígitos.')
  }
  if (!options.prestador.razaoSocial?.trim()) {
    erros.push('Razão social do prestador é obrigatória.')
  }
  const munPrest = (options.prestador.codigoMunicipio || '').replace(/\D/g, '')
  if (munPrest.length !== 7) {
    erros.push('Código IBGE do município do prestador deve ter 7 dígitos (Minha Empresa).')
  }
  if (!options.prestador.uf?.trim()) {
    erros.push('UF do prestador é obrigatória.')
  }
  if (!options.prestador.inscricaoMunicipal?.trim()) {
    avisos.push('Inscrição Municipal do prestador não informada — pode ser exigida pelo município.')
  }

  // Tomador — endereço completo é exigência do leiaute, não preenchimento automático
  const docToma = (options.tomador.cpfCnpj || '').replace(/\D/g, '')
  if (docToma.length !== 11 && docToma.length !== 14) {
    erros.push('CPF/CNPJ do tomador deve ter 11 (PF) ou 14 (PJ) dígitos.')
  }
  if (!options.tomador.razaoSocial?.trim()) {
    erros.push('Razão social do tomador é obrigatória.')
  }
  if (!options.tomador.logradouro?.trim()) {
    erros.push('Logradouro do tomador é obrigatório — complete o cadastro da empresa.')
  }
  if (!options.tomador.numero?.trim()) {
    erros.push('Número do endereço do tomador é obrigatório.')
  }
  if (!options.tomador.bairro?.trim()) {
    erros.push('Bairro do tomador é obrigatório.')
  }
  if (!options.tomador.estado?.trim()) {
    erros.push('UF do tomador é obrigatória.')
  }
  const cepToma = (options.tomador.cep || '').replace(/\D/g, '')
  if (cepToma.length !== 8) {
    erros.push('CEP do tomador deve ter 8 dígitos.')
  }
  const munToma = (options.tomador.codigoMunicipio || '').replace(/\D/g, '')
  if (munToma.length !== 7) {
    erros.push('Código IBGE do município do tomador deve ter 7 dígitos.')
  }

  // Itens
  if (!options.itens || options.itens.length === 0) {
    erros.push('A NFS-e precisa de pelo menos um item de serviço.')
  } else {
    options.itens.forEach((it, idx) => {
      if (!it.descricao?.trim()) erros.push(`Item ${idx + 1}: descrição é obrigatória.`)
      if (!it.valorUnitario || it.valorUnitario <= 0) {
        erros.push(`Item ${idx + 1}: valor unitário deve ser maior que zero.`)
      }
      const cTrib = (it.codigoTributacaoNacional || '').replace(/\D/g, '')
      if (!cTrib) erros.push(`Item ${idx + 1}: código de tributação nacional é obrigatório.`)
    })
  }

  // Valores
  if (!options.valores.valorServicos || options.valores.valorServicos <= 0) {
    erros.push('O valor dos serviços deve ser maior que zero.')
  }
  if (options.valores.aliquotaIss < 0 || options.valores.aliquotaIss > 100) {
    erros.push('A alíquota de ISS deve estar entre 0% e 100%.')
  }

  // Série do aplicativo próprio
  const serieNum = Number(String(options.serie || '').replace(/\D/g, '') || '0')
  if (serieNum > 49999) {
    avisos.push(
      'Série acima de 49999: a faixa de aplicativo próprio vai de 0 a 49999 (acima disso é emissor web/móvel).',
    )
  }

  if (!options.tomador.email) {
    avisos.push('E-mail do tomador não informado — o cliente não recebe a nota automaticamente.')
  }

  return { valido: erros.length === 0, erros, avisos }
}
