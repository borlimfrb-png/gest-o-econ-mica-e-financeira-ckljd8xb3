import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import { buildEmpresasFilter, type QueryEmpresasOptions } from '@/services/financeService'

/**
 * Serviço do módulo E-Commerce (conciliação financeira de marketplaces).
 *
 * Coleções: `ecom_canais`, `ecom_pedidos`, `ecom_repasses` (migração 0127).
 * Todas seguem o padrão multiempresa do projeto: o filtro por empresa/grupo
 * vem de buildEmpresasFilter (mesma regra de centros/lançamentos).
 */

export type TipoCanalEcom =
  | 'Mercado Livre'
  | 'Shopee'
  | 'Amazon'
  | 'Magalu'
  | 'TikTok Shop'
  | 'Shein'
  | 'Outro'

export const TIPOS_CANAL: TipoCanalEcom[] = [
  'Mercado Livre',
  'Shopee',
  'Amazon',
  'Magalu',
  'TikTok Shop',
  'Shein',
  'Outro',
]

export type StatusPedidoEcom = 'pendente' | 'repassado' | 'cancelado' | 'devolvido'

export const STATUS_PEDIDO: { valor: StatusPedidoEcom; rotulo: string }[] = [
  { valor: 'pendente', rotulo: 'Pendente' },
  { valor: 'repassado', rotulo: 'Repassado' },
  { valor: 'cancelado', rotulo: 'Cancelado' },
  { valor: 'devolvido', rotulo: 'Devolvido' },
]

export type TipoRepasseEcom =
  | 'venda'
  | 'comissao'
  | 'frete'
  | 'taxa'
  | 'estorno'
  | 'promocao'
  | 'antecipacao'
  | 'ajuste'

export const TIPOS_REPASSE: { valor: TipoRepasseEcom; rotulo: string }[] = [
  { valor: 'venda', rotulo: 'Venda' },
  { valor: 'comissao', rotulo: 'Comissão' },
  { valor: 'frete', rotulo: 'Frete' },
  { valor: 'taxa', rotulo: 'Taxa' },
  { valor: 'estorno', rotulo: 'Estorno' },
  { valor: 'promocao', rotulo: 'Promoção' },
  { valor: 'antecipacao', rotulo: 'Antecipação' },
  { valor: 'ajuste', rotulo: 'Ajuste' },
]

export interface CanalEcomRecord {
  id: string
  empresa: string
  user?: string
  nome: string
  tipo: TipoCanalEcom
  comissao_percentual?: number
  ativo?: boolean
  observacoes?: string
  created?: string
  updated?: string
}

export interface PedidoEcomRecord {
  id: string
  empresa: string
  user?: string
  canal?: string
  numero_pedido: string
  data_pedido: string
  valor_produto?: number
  valor_frete?: number
  valor_desconto?: number
  valor_total?: number
  comissao?: number
  taxa_frete?: number
  outras_taxas?: number
  imposto?: number
  status?: StatusPedidoEcom
  observacoes?: string
  created?: string
  updated?: string
  expand?: { canal?: CanalEcomRecord }
}

export interface RepasseEcomRecord {
  id: string
  empresa: string
  user?: string
  canal?: string
  data: string
  tipo: TipoRepasseEcom
  numero_pedido?: string
  descricao?: string
  valor?: number
  lote?: string
  observacoes?: string
  created?: string
  updated?: string
  expand?: { canal?: CanalEcomRecord }
}

function currentUserId(): string {
  return pb.authStore.record?.id || ''
}

export const ecomCanaisService = {
  async getAll(options?: QueryEmpresasOptions): Promise<CanalEcomRecord[]> {
    const params: Record<string, unknown> = { sort: 'nome' }
    const filter = buildEmpresasFilter(options?.empresaId, options?.empresasIds)
    if (filter) params.filter = filter
    return await fetchAllRecords<CanalEcomRecord>('ecom_canais', params)
  },

  async create(data: {
    empresa: string
    nome: string
    tipo: TipoCanalEcom
    comissao_percentual?: number
    ativo?: boolean
    observacoes?: string
  }): Promise<CanalEcomRecord> {
    return await pb.collection('ecom_canais').create<CanalEcomRecord>({
      empresa: data.empresa,
      user: currentUserId() || undefined,
      nome: data.nome.trim(),
      tipo: data.tipo,
      comissao_percentual: Number(data.comissao_percentual) || 0,
      ativo: data.ativo !== undefined ? data.ativo : true,
      observacoes: data.observacoes?.trim() || '',
    } as never)
  },

  async update(
    id: string,
    data: Partial<Omit<CanalEcomRecord, 'id' | 'empresa' | 'user' | 'created' | 'updated'>>,
  ): Promise<CanalEcomRecord> {
    return await pb.collection('ecom_canais').update<CanalEcomRecord>(id, data as never)
  },

  async delete(id: string): Promise<void> {
    await pb.collection('ecom_canais').delete(id)
  },
}

export const ecomPedidosService = {
  async getAll(options?: QueryEmpresasOptions): Promise<PedidoEcomRecord[]> {
    const params: Record<string, unknown> = {
      sort: '-data_pedido',
      expand: 'canal',
    }
    const filter = buildEmpresasFilter(options?.empresaId, options?.empresasIds)
    if (filter) params.filter = filter
    return await fetchAllRecords<PedidoEcomRecord>('ecom_pedidos', params)
  },

  async create(data: {
    empresa: string
    canal?: string
    numero_pedido: string
    data_pedido: string
    valor_produto?: number
    valor_frete?: number
    valor_desconto?: number
    valor_total?: number
    comissao?: number
    taxa_frete?: number
    outras_taxas?: number
    imposto?: number
    status?: StatusPedidoEcom
    observacoes?: string
  }): Promise<PedidoEcomRecord> {
    return await pb.collection('ecom_pedidos').create<PedidoEcomRecord>({
      empresa: data.empresa,
      user: currentUserId() || undefined,
      canal: data.canal || undefined,
      numero_pedido: data.numero_pedido.trim(),
      data_pedido: data.data_pedido,
      valor_produto: Number(data.valor_produto) || 0,
      valor_frete: Number(data.valor_frete) || 0,
      valor_desconto: Number(data.valor_desconto) || 0,
      valor_total: Number(data.valor_total) || 0,
      comissao: Number(data.comissao) || 0,
      taxa_frete: Number(data.taxa_frete) || 0,
      outras_taxas: Number(data.outras_taxas) || 0,
      imposto: Number(data.imposto) || 0,
      status: data.status || 'pendente',
      observacoes: data.observacoes?.trim() || '',
    } as never)
  },

  async update(
    id: string,
    data: Partial<
      Omit<PedidoEcomRecord, 'id' | 'empresa' | 'user' | 'created' | 'updated' | 'expand'>
    >,
  ): Promise<PedidoEcomRecord> {
    return await pb.collection('ecom_pedidos').update<PedidoEcomRecord>(id, data as never)
  },

  async delete(id: string): Promise<void> {
    await pb.collection('ecom_pedidos').delete(id)
  },
}

export const ecomRepassesService = {
  async getAll(options?: QueryEmpresasOptions): Promise<RepasseEcomRecord[]> {
    const params: Record<string, unknown> = {
      sort: '-data',
      expand: 'canal',
    }
    const filter = buildEmpresasFilter(options?.empresaId, options?.empresasIds)
    if (filter) params.filter = filter
    return await fetchAllRecords<RepasseEcomRecord>('ecom_repasses', params)
  },

  async create(data: {
    empresa: string
    canal?: string
    data: string
    tipo: TipoRepasseEcom
    numero_pedido?: string
    descricao?: string
    valor?: number
    lote?: string
    observacoes?: string
  }): Promise<RepasseEcomRecord> {
    return await pb.collection('ecom_repasses').create<RepasseEcomRecord>({
      empresa: data.empresa,
      user: currentUserId() || undefined,
      canal: data.canal || undefined,
      data: data.data,
      tipo: data.tipo,
      numero_pedido: data.numero_pedido?.trim() || '',
      descricao: data.descricao?.trim() || '',
      valor: Number(data.valor) || 0,
      lote: data.lote?.trim() || '',
      observacoes: data.observacoes?.trim() || '',
    } as never)
  },

  /** Cria vários lançamentos de uma vez (importação de extrato). */
  async criarLote(
    empresa: string,
    linhas: Array<{
      canal?: string
      data: string
      tipo: TipoRepasseEcom
      numero_pedido?: string
      descricao?: string
      valor?: number
      lote?: string
    }>,
  ): Promise<number> {
    let total = 0
    for (const linha of linhas) {
      await this.create({ empresa, ...linha })
      total += 1
    }
    return total
  },

  async delete(id: string): Promise<void> {
    await pb.collection('ecom_repasses').delete(id)
  },
}
