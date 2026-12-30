/**
 * Serviço do módulo Financeiro: Contas a Pagar / Contas a Receber,
 * baixas (pagamentos/recebimentos), lançamentos manuais de caixa e
 * saldo inicial.
 *
 * Padrões do projeto:
 * - empresa resolvida pelo FilterContext (selectedEmpresaId ou
 *   empresasIdsAtivas quando grupo ativo) — nunca useParams().id
 * - grupo: usa exatamente o id escolhido ('grupo-XXX'); a consolidação
 *   nativa do PocketBase (empresa = 'grupo-XXX') é o padrão das coleções
 *   equivalentes do app (balancos/dres)
 * - expand de plano_conta e centro (e conta_bancaria) para exibir código + nome
 *
 * conta_bancaria (relation contas_bancarias, migração 1733000007) é OPCIONAL:
 * vem pré-preenchida pelo leitor de boletos com a conta do banco emissor e é
 * herdada pela baixa — alimenta a conciliação do Controle Bancário.
 */
import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'

export type TipoTitulo = 'pagar' | 'receber'
export type StatusTitulo = 'aberto' | 'pago_parcial' | 'pago' | 'atrasado'

export interface TituloRecord {
  id: string
  empresa: string
  user: string
  parte: string
  descricao: string
  documento?: string
  valor: number
  data_emissao?: string
  vencimento: string
  plano_conta: string
  centro?: string
  forma_pagamento?: string
  observacoes?: string
  /** Relation opcional → contas_bancarias (migração 1733000007). */
  conta_bancaria?: string
  /** Relation opcional → fornecedores (migração 0136), preenchida ao escolher
   * ou cadastrar o credor no título e ao importar o XML da NF-e. */
  fornecedor?: string

  created: string
  updated: string
  expand?: {
    plano_conta?: { id: string; codigo?: string; descricao?: string }
    centro?: { id: string; nome?: string; codigo?: string }
    conta_bancaria?: {
      id: string
      nome?: string
      banco?: string
      agencia?: string
      numero_conta?: string
    }
  }
}

export interface BaixaRecord {
  id: string
  empresa: string
  user: string
  titulo_id: string
  tipo: TipoTitulo
  valor_pago: number
  data_pagamento: string
  forma?: string
  observacao?: string
  /** Relation opcional → contas_bancarias, herdada do título na baixa. */
  conta_bancaria?: string
  created: string
  updated: string
}

export interface LancamentoCaixaRecord {
  id: string
  empresa: string
  user: string
  tipo: 'entrada' | 'saida'
  data: string
  valor: number
  descricao: string
  categoria?: string
  centro?: string
  created: string
  updated: string
  expand?: { centro?: { id: string; nome?: string; codigo?: string } }
}

export interface ConfigSaldoInicialRecord {
  id: string
  empresa: string
  ano: number
  saldo_inicial: number
}

export interface TituloComBaixas {
  titulo: TituloRecord
  totalBaixado: number
  saldo: number
  status: StatusTitulo
}

const EXPAND = 'plano_conta,centro,conta_bancaria'

const hojeISO = () => new Date().toISOString().slice(0, 10)

/** Calcula status/saldo a partir das baixas (regra central reutilizada em todas as telas). */
export function calcularStatusTitulo(titulo: TituloRecord, baixas: BaixaRecord[]): TituloComBaixas {
  const doTitulo = baixas.filter((b) => b.titulo_id === titulo.id)
  const totalBaixado = doTitulo.reduce((s, b) => s + (Number(b.valor_pago) || 0), 0)
  const saldo = Math.max(0, (Number(titulo.valor) || 0) - totalBaixado)
  const vencido = titulo.vencimento ? titulo.vencimento.slice(0, 10) < hojeISO() : false

  let status: StatusTitulo
  if (saldo <= 0.004) status = 'pago'
  else if (totalBaixado > 0) status = 'pago_parcial'
  else if (vencido) status = 'atrasado'
  else status = 'aberto'

  return { titulo, totalBaixado, saldo, status }
}

/** Soma das baixas por título ({[tituloId]: total}). */
export function totaisPorTitulo(baixas: BaixaRecord[]): Record<string, number> {
  const mapa: Record<string, number> = {}
  for (const b of baixas) {
    mapa[b.titulo_id] = (mapa[b.titulo_id] || 0) + (Number(b.valor_pago) || 0)
  }
  return mapa
}

function filtroEmpresas(idsEmpresas: string[]): string {
  return `(${idsEmpresas.map((id) => `empresa='${id}'`).join(' || ')})`
}

export interface FiltrosTitulo {
  empresasIds: string[]
  status?: StatusTitulo | 'todos'
  parte?: string
  centroId?: string
  planoContaId?: string
  vencimentoDe?: string
  vencimentoAte?: string
}

export interface FiltroConsultaTitulo extends FiltrosTitulo {
  page: number
  perPage: number
}

function montarFiltro(f: FiltrosTitulo): string {
  const partes: string[] = [filtroEmpresas(f.empresasIds)]
  if (f.parte) partes.push(`parte~"${f.parte.replace(/"/g, '')}"`)
  if (f.centroId && f.centroId !== 'todos') partes.push(`centro='${f.centroId}'`)
  if (f.planoContaId && f.planoContaId !== 'todos') partes.push(`plano_conta='${f.planoContaId}'`)
  if (f.vencimentoDe) partes.push(`vencimento>='${f.vencimentoDe}'`)
  if (f.vencimentoAte) partes.push(`vencimento<='${f.vencimentoAte}'`)
  return partes.join(' && ')
}

/**
 * A listagem por status é feita no cliente: 'atrasado' depende do saldo
 * (baixas acumuladas) e 'pago_parcial' também. Buscamos a página do backend
 * pelos filtros estruturais e calculamos o status de cada linha com as baixas.
 */
export const titulosService = {
  async listarComBaixas(
    tipo: TipoTitulo,
    f: FiltroConsultaTitulo,
  ): Promise<{ itens: TituloComBaixas[]; total: number; totalPages: number }> {
    const col = tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber'
    const filtro = montarFiltro(f)

    const [pagina, baixas] = await Promise.all([
      pb
        .collection(col)
        .getList(f.page, f.perPage, {
          filter: filtro,
          sort: 'vencimento,-created',
          expand: EXPAND,
        })
        .catch(() => ({ items: [] as TituloRecord[], totalItems: 0, totalPages: 0 })),
      pb
        .collection('baixas_titulos')
        .getFullList<BaixaRecord>({ filter: `${filtroEmpresas(f.empresasIds)} && tipo='${tipo}'` })
        .catch(() => [] as BaixaRecord[]),
    ])

    const baixasDoTipo = baixas as unknown as BaixaRecord[]
    const itens = (pagina.items as TituloRecord[]).map((t) => calcularStatusTitulo(t, baixasDoTipo))
    return { itens, total: pagina.totalItems, totalPages: pagina.totalPages }
  },

  /** Todos os títulos (sem paginação) das empresas, para o Fluxo de Caixa / baixar títulos. */
  async listarTodos(tipo: TipoTitulo, empresasIds: string[]): Promise<TituloRecord[]> {
    const col = tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber'
    return fetchAllRecords<TituloRecord>(col, {
      filter: filtroEmpresas(empresasIds),
      sort: 'vencimento',
      expand: EXPAND,
    })
  },

  /** Baixas do tipo informado (todas as empresas ativas). */
  async listarBaixas(tipo: TipoTitulo, empresasIds: string[]): Promise<BaixaRecord[]> {
    return fetchAllRecords<BaixaRecord>('baixas_titulos', {
      filter: `${filtroEmpresas(empresasIds)} && tipo='${tipo}'`,
      sort: '-data_pagamento',
    })
  },

  async criar(tipo: TipoTitulo, dados: Record<string, unknown>): Promise<TituloRecord> {
    const col = tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber'
    return pb.collection(col).create(dados)
  },

  async atualizar(
    tipo: TipoTitulo,
    id: string,
    dados: Record<string, unknown>,
  ): Promise<TituloRecord> {
    const col = tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber'
    return pb.collection(col).update(id, dados)
  },

  async excluir(tipo: TipoTitulo, id: string): Promise<void> {
    const col = tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber'
    await pb.collection(col).delete(id)
  },

  /** Exclui também as baixas do título (estorno total ao excluir). */
  async excluirComBaixas(tipo: TipoTitulo, id: string): Promise<void> {
    const baixas = await pb
      .collection('baixas_titulos')
      .getFullList({ filter: `titulo_id='${id}'` })
      .catch(() => [] as BaixaRecord[])
    for (const b of baixas) {
      await pb
        .collection('baixas_titulos')
        .delete(b.id)
        .catch(() => {})
    }
    await pb.collection(tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber').delete(id)
  },

  async criarBaixa(dados: {
    empresa: string
    user: string
    tipo: TipoTitulo
    titulo_id: string
    valor_pago: number
    data_pagamento: string
    forma?: string
    observacao?: string
    /** Relation → contas_bancarias: destino do movimento bancário da baixa. */
    conta_bancaria?: string
  }): Promise<BaixaRecord> {
    return pb.collection('baixas_titulos').create(dados)
  },

  async excluirBaixa(id: string): Promise<void> {
    await pb.collection('baixas_titulos').delete(id)
  },
}

export const caixaService = {
  async listarLancamentos(empresasIds: string[]): Promise<LancamentoCaixaRecord[]> {
    return fetchAllRecords<LancamentoCaixaRecord>('lancamentos_caixa', {
      filter: filtroEmpresas(empresasIds),
      sort: 'data',
      expand: 'centro',
    })
  },

  async criarLancamento(dados: Record<string, unknown>): Promise<LancamentoCaixaRecord> {
    return pb.collection('lancamentos_caixa').create(dados)
  },

  async editarLancamento(
    id: string,
    dados: Record<string, unknown>,
  ): Promise<LancamentoCaixaRecord> {
    return pb.collection('lancamentos_caixa').update(id, dados)
  },

  async excluirLancamento(id: string): Promise<void> {
    await pb.collection('lancamentos_caixa').delete(id)
  },

  async obterSaldoInicial(
    empresaId: string,
    ano: number,
  ): Promise<ConfigSaldoInicialRecord | null> {
    const lista = await pb
      .collection('config_saldo_inicial')
      .getList(1, 1, { filter: `empresa='${empresaId}' && ano=${ano}` })
      .catch(() => ({ items: [] as ConfigSaldoInicialRecord[] }))
    return (lista.items[0] as ConfigSaldoInicialRecord) || null
  },

  async salvarSaldoInicial(
    empresaId: string,
    ano: number,
    saldo: number,
    userId: string,
  ): Promise<void> {
    const existente = await caixaService.obterSaldoInicial(empresaId, ano)
    if (existente) {
      await pb.collection('config_saldo_inicial').update(existente.id, { saldo_inicial: saldo })
    } else {
      await pb
        .collection('config_saldo_inicial')
        .create({ empresa: empresaId, ano, saldo_inicial: saldo, user: userId })
    }
  },
}
