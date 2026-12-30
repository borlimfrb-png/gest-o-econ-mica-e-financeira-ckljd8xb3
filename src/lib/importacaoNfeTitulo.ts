/**
 * Regras da importação de XML da NF-e para o Contas a Pagar.
 *
 * Módulo puro (sem PocketBase, sem DOM): transforma a nota lida pelo
 * `nfeXmlParser` no que a tela precisa — fornecedor identificado, dados do
 * título e as parcelas de vencimento. Assim a regra é testável e a tela só
 * desenha.
 *
 * Regras de negócio:
 * - O título nasce do VALOR TOTAL da nota (vNF), não da soma dos itens: é o
 *   total que se paga ao fornecedor, com frete e impostos embutidos.
 * - Um título por PARCELA de cobrança (duplicata). Nota sem duplicata gera um
 *   título único.
 * - O fornecedor é casado pelo CNPJ do emitente (14 dígitos), que é o único
 *   identificador confiável. O nome só desempata quando o CNPJ não veio.
 * - A competência é o mês de emissão da nota: é o que amarra o título ao
 *   exercício certo na DRE.
 */
import type { NotaXmlNfe } from './nfeXmlParser'
import { somenteDigitos } from './cnpjCep'

export interface ParcelaNfe {
  numero: string
  vencimento: string
  valor: number
}

/** Cobrança (duplicatas) do XML, quando a nota traz o grupo `cobr`. */
export interface CobrancaNfe {
  numero_fatura?: string
  valor_liquido?: number
  parcelas: ParcelaNfe[]
}

export interface FornecedorIdentificado {
  /** CNPJ ou CPF do emitente, só dígitos. */
  documento: string
  /** Chave de casamento: o CNPJ quando existe, senão o nome normalizado. */
  chave: string
  nome: string
  nomeFantasia?: string
  uf?: string
  cidade?: string
  tipoPessoa: 'PJ' | 'PF'
}

export interface TituloDaNota {
  /** Descrição do título: identifica a nota sem repetir o nome do fornecedor. */
  descricao: string
  /** Número do documento para busca e conciliação (nº/série da nota). */
  documento: string
  valor: number
  dataEmissao?: string
  vencimento: string
  /** Número da parcela (1 de 3, p.ex.) — vazio quando o título é único. */
  parcela?: string
  /** Chave de acesso da nota, para não importar a mesma nota duas vezes. */
  chaveAcesso?: string
  /** Competência AAAA-MM (mês de emissão) para o exercício. */
  competencia?: string
}

/** Normaliza nome para comparação: maiúsculas, sem acento, espaço único. */
export function normalizarNome(nome: string): string {
  return (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Identifica o fornecedor (emitente) da nota e a chave de casamento. */
export function identificarFornecedor(nota: NotaXmlNfe): FornecedorIdentificado | null {
  const nome = (nota.emitente_nome || '').trim()
  const documento = somenteDigitos(nota.emitente_cnpj || '')
  if (!nome && !documento) return null

  const ehCnpj = documento.length === 14
  const ehCpf = documento.length === 11
  const chave = ehCnpj || ehCpf ? documento : normalizarNome(nome)

  return {
    documento,
    chave,
    nome: nome || documento,
    nomeFantasia: (nota.emitente_fantasia || '').trim() || undefined,
    uf: nota.emitente_uf || undefined,
    cidade: nota.emitente_cidade || undefined,
    tipoPessoa: ehCpf ? 'PF' : 'PJ',
  }
}

/**
 * Deduz o vencimento quando a nota não traz o grupo de cobrança.
 * Usa o 1º do mês seguinte ao de emissão: é a prática mais comum sem prazo
 * declarado na nota. Nunca devolve data no passado da emissão.
 */
export function vencimentoPadraoPorEmissao(dataEmissaoIso?: string): string {
  const base = (dataEmissaoIso || new Date().toISOString()).slice(0, 10)
  const [ano, mes] = base.split('-').map(Number)
  if (!ano || !mes) return new Date().toISOString().slice(0, 10)
  const proximoMes = mes === 12 ? 1 : mes + 1
  const anoFinal = mes === 12 ? ano + 1 : ano
  return `${anoFinal}-${String(proximoMes).padStart(2, '0')}-01`
}

/** Competência AAAA-MM a partir da emissão. */
export function competenciaDaNota(dataEmissaoIso?: string): string | undefined {
  if (!dataEmissaoIso) return undefined
  return dataEmissaoIso.slice(0, 7)
}

/**
 * Monta os títulos da nota: um por parcela de cobrança, ou um único quando a
 * nota não traz duplicatas.
 *
 * A diferença de centavos entre a soma das parcelas e o total da nota fica na
 * ÚLTIMA parcela — assim a soma dos títulos é sempre igual ao total da nota e
 * o relatório fecha.
 */
export function montarTitulosDaNota(
  nota: NotaXmlNfe,
  cobranca: CobrancaNfe | null,
  opcoes?: { vencimentoManual?: string },
): TituloDaNota[] {
  const total = Number(nota.valor_total) || 0
  const emissao = (nota.data_emissao || '').slice(0, 10) || undefined
  const numeroNota = (nota.numero || '').trim()
  const serie = (nota.serie || '').trim()
  const identificacao = numeroNota
    ? `NF-e ${numeroNota}${serie ? `/${serie}` : ''}`
    : 'NF-e importada por XML'

  const descricaoBase = [identificacao, nota.emitente_nome].filter(Boolean).join(' — ')
  const documento =
    [numeroNota, serie].filter(Boolean).join('/') || (nota.chave_acesso || '').slice(-12)

  const parcelas = (cobranca?.parcelas || []).filter(
    (p) => p && p.vencimento && Number(p.valor) > 0,
  )

  // Sem duplicata no XML: um título único, com o vencimento informado na tela
  // ou o padrão (1º do mês seguinte à emissão).
  if (parcelas.length === 0) {
    const vencimento = opcoes?.vencimentoManual || vencimentoPadraoPorEmissao(emissao)
    if (total <= 0) return []
    return [
      {
        descricao: descricaoBase,
        documento,
        valor: Number(total.toFixed(2)),
        dataEmissao: emissao,
        vencimento,
        chaveAcesso: nota.chave_acesso,
        competencia: competenciaDaNota(emissao),
      },
    ]
  }

  const somaParcelas = parcelas.reduce((s, p) => s + (Number(p.valor) || 0), 0)
  // Total da nota manda: quando a soma das duplicatas não bate (frete, juros,
  // desconto), a diferença vai para a última parcela em vez de sumir.
  const ajuste = Number((total - somaParcelas).toFixed(2))

  return parcelas.map((p, indice) => {
    const ultima = indice === parcelas.length - 1
    const valor = Number(((Number(p.valor) || 0) + (ultima ? ajuste : 0)).toFixed(2))
    return {
      descricao:
        parcelas.length > 1
          ? `${descricaoBase} — parcela ${p.numero || indice + 1}/${parcelas.length}`
          : descricaoBase,
      documento,
      valor: valor < 0 ? 0 : valor,
      dataEmissao: emissao,
      vencimento: p.vencimento,
      parcela: p.numero || String(indice + 1),
      chaveAcesso: nota.chave_acesso,
      competencia: competenciaDaNota(emissao),
    }
  })
}

export interface FornecedorExistente {
  id: string
  cnpj_cpf?: string
  razao_social: string
}

export type ResultadoCasamentoFornecedor =
  | { situacao: 'encontrado'; fornecedor: FornecedorExistente }
  | { situacao: 'novo'; motivo: 'sem-cadastro' }
  /** Documento igual ao de outro fornecedor, mas nome diferente: pede decisão. */
  | { situacao: 'divergente'; fornecedor: FornecedorExistente }

/**
 * Compara o emitente da nota com os fornecedores já cadastrados.
 *
 * Casamento em duas passadas, nesta ordem:
 * 1. CNPJ/CPF (documento normalizado) — é o identificador forte;
 * 2. nome normalizado — só quando a nota não trouxe documento.
 *
 * Documento igual com nome diferente NÃO é tratado como o mesmo fornecedor
 * silenciosamente: volta como "divergente" para a tela mostrar os dois e o
 * usuário decidir (razão social corrigida, filial, erro de digitação).
 */
export function casarFornecedor(
  emitente: FornecedorIdentificado,
  cadastrados: FornecedorExistente[],
): ResultadoCasamentoFornecedor {
  const documento = somenteDigitos(emitente.documento || '')

  if (documento) {
    const porDocumento = cadastrados.find((f) => somenteDigitos(f.cnpj_cpf || '') === documento)
    if (porDocumento) {
      const nomeNota = normalizarNome(emitente.nome)
      const nomeCadastro = normalizarNome(porDocumento.razao_social)
      // Nome diferente no mesmo CNPJ: exige confirmação (pode ser filial ou
      // razão social atualizada, mas também cadastro errado).
      if (nomeNota && nomeCadastro && nomeNota !== nomeCadastro) {
        return { situacao: 'divergente', fornecedor: porDocumento }
      }
      return { situacao: 'encontrado', fornecedor: porDocumento }
    }
    return { situacao: 'novo', motivo: 'sem-cadastro' }
  }

  const porNome = cadastrados.find(
    (f) => normalizarNome(f.razao_social) === normalizarNome(emitente.nome),
  )
  if (porNome) return { situacao: 'encontrado', fornecedor: porNome }
  return { situacao: 'novo', motivo: 'sem-cadastro' }
}

/**
 * Lê a cobrança (duplicatas) do XML da NF-e.
 *
 * O `nfeXmlParser` foca em itens e totais; a cobrança fica no grupo `cobr/dup`,
 * que este módulo lê à parte para não engordar o parser existente.
 * Aceita também `nfeProc` (XML completo com protocolo).
 */
export function lerCobrancaNfe(xml: string): CobrancaNfe | null {
  if (typeof DOMParser === 'undefined' || !xml) return null
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(xml, 'text/xml')
  } catch {
    return null
  }
  if (doc.getElementsByTagName('parsererror').length > 0) return null

  const cobr = doc.getElementsByTagName('cobr')
  if (cobr.length === 0) return null
  const grupo = cobr[0]

  function textoDoPai(pai: Element, tag: string): string | undefined {
    const lista = pai.getElementsByTagName(tag)
    const v = lista.length > 0 ? lista[0]?.textContent?.trim() : ''
    return v || undefined
  }

  const fat = grupo.getElementsByTagName('fat')
  const numeroFatura = fat.length > 0 ? textoDoPai(fat[0] as Element, 'nFat') : undefined
  const valorLiquidoBruto = fat.length > 0 ? textoDoPai(fat[0] as Element, 'vLiq') : undefined

  const duplicatas = grupo.getElementsByTagName('dup')
  const parcelas: ParcelaNfe[] = []
  for (let i = 0; i < duplicatas.length; i++) {
    const dup = duplicatas[i] as Element
    const venc = textoDoPai(dup, 'dVenc')
    const valor = Number(textoDoPai(dup, 'vDup') || 0)
    if (!venc) continue
    // dVenc vem como AAAA-MM-DD no XML da NF-e.
    parcelas.push({
      numero: textoDoPai(dup, 'nDup') || String(i + 1),
      vencimento: venc.slice(0, 10),
      valor: Number.isFinite(valor) ? valor : 0,
    })
  }

  if (parcelas.length === 0) return null

  const valorLiquido = Number(valorLiquidoBruto || 0)
  return {
    numero_fatura: numeroFatura,
    valor_liquido: Number.isFinite(valorLiquido) && valorLiquido > 0 ? valorLiquido : undefined,
    parcelas,
  }
}

/**
 * O que ainda falta para o título poder ser gravado.
 *
 * Serve de checklist na tela: em vez de um toast que passa batido, a lista
 * fica visível e o botão de salvar explica o que está faltando.
 */
export function pendenciasDoTitulo(valores: {
  parte?: string
  descricao?: string
  valor?: number
  vencimento?: string
  plano_conta?: string
}): string[] {
  const faltando: string[] = []
  if (!(valores.parte || '').trim()) faltando.push('Fornecedor / credor')
  if (!(valores.descricao || '').trim()) faltando.push('Descrição')
  if (!valores.valor || valores.valor <= 0) faltando.push('Valor')
  if (!valores.vencimento) faltando.push('Vencimento')
  if (!valores.plano_conta) faltando.push('Conta do Plano de Contas')
  return faltando
}
