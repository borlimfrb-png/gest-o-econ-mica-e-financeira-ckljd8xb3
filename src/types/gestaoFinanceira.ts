/**
 * Tipos do menu Gestão Financeira:
 * - Pedidos de Compra (fornecedores, pedidos, itens)
 * - Estoque de Produtos (produtos, movimentos, notas de entrada)
 * - Fiscal (ajustes da apuração)
 *
 * Todos os registros carregam empresa + user (padrão das coleções do app).
 */

export interface FornecedorRecord {
  id: string
  empresa: string
  user: string
  tipo_pessoa?: 'PJ' | 'PF'
  cnpj_cpf?: string
  razao_social: string
  nome_fantasia?: string
  inscricao_estadual?: string
  email?: string
  telefone?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  estado?: string
  prazo_entrega_dias?: number
  ativo?: boolean
  observacoes?: string
  created: string
  updated: string
}

export type StatusPedidoCompra = 'rascunho' | 'enviado' | 'aprovado' | 'recebido' | 'cancelado'

export interface PedidoCompraRecord {
  id: string
  empresa: string
  user: string
  numero?: string
  fornecedor?: string
  data_pedido: string
  previsao_entrega?: string
  status: StatusPedidoCompra
  condicao_pagamento?: string
  valor_total?: number
  solicitante?: string
  observacoes?: string
  created: string
  updated: string
  expand?: { fornecedor?: FornecedorRecord }
}

export interface PedidoCompraItemRecord {
  id: string
  empresa: string
  user: string
  pedido: string
  descricao: string
  /** Relation opcional para o produto do catálogo da Formação de Preço (migração 0130). */
  produto?: string
  codigo?: string
  unidade?: string
  quantidade: number
  valor_unitario: number
  valor_total?: number
  observacoes?: string
  created: string
  updated: string
}

/**
 * produto_preco liga este item ao cadastro de Produtos da Formação de Preço
 * (relação opcional; os dois cadastros continuam independentes).
 */
export interface EstoqueProdutoRecord {
  id: string
  empresa: string
  user: string
  codigo?: string
  nome: string
  unidade?: string
  categoria?: string
  ncm?: string
  cest?: string
  cfop_padrao?: string
  preco_custo?: number
  preco_venda?: number
  estoque_minimo?: number
  localizacao?: string
  ativo?: boolean
  observacoes?: string
  produto_preco?: string
  created: string
  updated: string
}

export type TipoMovimentoEstoque = 'entrada' | 'saida' | 'ajuste'
export type OrigemMovimentoEstoque = 'pedido_compra' | 'nota_fiscal' | 'ajuste_manual' | 'venda'

export interface EstoqueMovimentoRecord {
  id: string
  empresa: string
  user: string
  produto: string
  tipo: TipoMovimentoEstoque
  origem?: OrigemMovimentoEstoque
  pedido?: string
  nota?: string
  data: string
  quantidade: number
  valor_unitario?: number
  documento?: string
  observacoes?: string
  created: string
  updated: string
  expand?: { produto?: EstoqueProdutoRecord }
}

export interface NotaFiscalEntradaRecord {
  id: string
  empresa: string
  user: string
  fornecedor?: string
  pedido?: string
  chave_acesso?: string
  numero?: string
  serie?: string
  modelo?: string
  emitente_nome?: string
  emitente_cnpj?: string
  data_emissao?: string
  data_entrada?: string
  valor_produtos?: number
  valor_frete?: number
  valor_seguro?: number
  valor_desconto?: number
  valor_outras?: number
  valor_ipi?: number
  valor_icms?: number
  valor_icms_st?: number
  valor_pis?: number
  valor_cofins?: number
  valor_iss?: number
  valor_cbs?: number
  valor_ibs_estadual?: number
  valor_ibs_municipal?: number
  valor_imposto_seletivo?: number
  valor_total?: number
  status: 'importada' | 'conferida' | 'contabilizada'
  xml_original?: string
  titulo_gerado?: string
  observacoes?: string
  created: string
  updated: string
  expand?: { fornecedor?: FornecedorRecord }
}

export interface NotaFiscalEntradaItemRecord {
  id: string
  empresa: string
  user: string
  nota: string
  produto?: string
  codigo_produto?: string
  descricao: string
  ncm?: string
  cfop?: string
  cst?: string
  unidade?: string
  quantidade?: number
  valor_unitario?: number
  valor_total?: number
  valor_desconto?: number
  aliquota_icms?: number
  valor_icms?: number
  aliquota_ipi?: number
  valor_ipi?: number
  aliquota_pis?: number
  valor_pis?: number
  aliquota_cofins?: number
  valor_cofins?: number
  aliquota_cbs?: number
  valor_cbs?: number
  aliquota_ibs?: number
  valor_ibs?: number
  created: string
  updated: string
}

export type TributoAjuste = 'cbs' | 'ibs' | 'is'

export interface FiscalAjusteRecord {
  id: string
  empresa: string
  user: string
  ano: number
  mes: number
  tributo: TributoAjuste
  tipo: 'debito' | 'credito'
  valor: number
  justificativa?: string
  documento?: string
  created: string
  updated: string
}

/** Item de pedido ainda não persistido (formulário). */
export interface ItemPedidoDraft {
  /** id do pedido_compra_itens quando já existe */
  id?: string
  descricao: string
  codigo?: string
  unidade?: string
  quantidade: number
  valor_unitario: number
  /** Produto de estoque escolhido no catálogo */
  produto?: string
}

/** Produto do cadastro da Formação de Preço (coleção produtos). */
export interface ProdutoPrecoResumo {
  id: string
  nome: string
  codigo?: string
  unidade?: string
  categoria?: string
  custo?: number
  preco_venda?: number
  empresa?: string
}
