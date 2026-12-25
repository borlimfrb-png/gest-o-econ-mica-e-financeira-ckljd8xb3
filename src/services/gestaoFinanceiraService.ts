/**
 * Serviço do menu Gestão Financeira (Pedidos de Compras, Estoque e Fiscal).
 *
 * Padrões do projeto:
 * - empresa resolvida pelo FilterContext (selectedEmpresaId /
 *   empresasIdsAtivas) — nunca useParams().id
 * - leitura sempre paginada por fetchAllRecords (evita o corte de 30)
 * - estoque vem dos movimentos (soma), não de um campo denormalizado
 * - a integração com o Contas a Pagar usa titulos_pagar (migração 0126),
 *   reaproveitando o plano de contas que já existe na empresa
 */
import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import type {
  EstoqueMovimentoRecord,
  EstoqueProdutoRecord,
  FiscalAjusteRecord,
  FornecedorRecord,
  ItemPedidoDraft,
  NotaFiscalEntradaItemRecord,
  NotaFiscalEntradaRecord,
  PedidoCompraItemRecord,
  PedidoCompraRecord,
  StatusPedidoCompra,
} from '@/types/gestaoFinanceira'

function filtroEmpresas(idsEmpresas: string[]): string {
  return `(${idsEmpresas.map((id) => `empresa='${id}'`).join(' || ')})`
}

export interface DadosEmpresa {
  empresaId: string
  userId: string
}

// --------------------------------------------------------------- Fornecedores
export const fornecedoresService = {
  async listar(empresasIds: string[]): Promise<FornecedorRecord[]> {
    if (!empresasIds.length) return []
    const lista = await fetchAllRecords<FornecedorRecord>('fornecedores', {
      filter: filtroEmpresas(empresasIds),
      sort: 'razao_social',
    })
    return lista
  },

  async criar(dados: Partial<FornecedorRecord> & DadosEmpresa): Promise<FornecedorRecord> {
    return pb.collection('fornecedores').create({
      ...dados,
      empresa: dados.empresaId,
      user: dados.userId,
    })
  },

  async atualizar(id: string, dados: Partial<FornecedorRecord>): Promise<FornecedorRecord> {
    return pb.collection('fornecedores').update(id, dados)
  },

  async excluir(id: string): Promise<void> {
    await pb.collection('fornecedores').delete(id)
  },
}

// -------------------------------------------------------------------- Pedidos
export const pedidosCompraService = {
  async listar(empresasIds: string[]): Promise<PedidoCompraRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<PedidoCompraRecord>('pedidos_compra', {
      filter: filtroEmpresas(empresasIds),
      sort: '-data_pedido',
      expand: 'fornecedor',
    })
  },

  async listarItens(empresasIds: string[]): Promise<PedidoCompraItemRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<PedidoCompraItemRecord>('pedidos_compra_itens', {
      filter: filtroEmpresas(empresasIds),
      sort: 'created',
    })
  },

  /**
   * Cria ou atualiza o pedido e sincroniza os itens.
   * O valor_total é sempre recalculado dos itens (nunca digitado à mão).
   */
  async salvar(
    dados: Partial<PedidoCompraRecord> & DadosEmpresa & { id?: string },
    itens: ItemPedidoDraft[],
    itensAntigos: PedidoCompraItemRecord[],
  ): Promise<PedidoCompraRecord> {
    const total = itens.reduce(
      (s, i) => s + (Number(i.quantidade) || 0) * (Number(i.valor_unitario) || 0),
      0,
    )

    const corpo: Record<string, unknown> = {
      empresa: dados.empresaId,
      user: dados.userId,
      numero: dados.numero || undefined,
      fornecedor: dados.fornecedor || undefined,
      data_pedido: dados.data_pedido,
      previsao_entrega: dados.previsao_entrega || undefined,
      status: dados.status || 'rascunho',
      condicao_pagamento: dados.condicao_pagamento || undefined,
      valor_total: Number(total.toFixed(2)),
      solicitante: dados.solicitante || undefined,
      observacoes: dados.observacoes || undefined,
    }

    let pedido: PedidoCompraRecord
    if (dados.id) {
      pedido = await pb.collection('pedidos_compra').update(dados.id, corpo)
    } else {
      pedido = await pb.collection('pedidos_compra').create(corpo)
    }

    // Itens: remove os que saíram, atualiza os existentes e cria os novos.
    const idsMantidos = new Set(itens.map((i) => i.id).filter(Boolean) as string[])
    for (const antigo of itensAntigos) {
      if (antigo.pedido === pedido.id && !idsMantidos.has(antigo.id)) {
        await pb
          .collection('pedidos_compra_itens')
          .delete(antigo.id)
          .catch(() => {})
      }
    }

    for (const item of itens) {
      const corpoItem = {
        empresa: dados.empresaId,
        user: dados.userId,
        pedido: pedido.id,
        descricao: item.descricao,
        codigo: item.codigo || undefined,
        unidade: item.unidade || undefined,
        quantidade: Number(item.quantidade) || 0,
        valor_unitario: Number(item.valor_unitario) || 0,
        valor_total: Number(
          ((Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0)).toFixed(2),
        ),
      }
      if (item.id) {
        await pb.collection('pedidos_compra_itens').update(item.id, corpoItem)
      } else {
        await pb.collection('pedidos_compra_itens').create(corpoItem)
      }
    }

    return pedido
  },

  async excluir(id: string): Promise<void> {
    // Itens caem por cascadeDelete da relação pedido.
    await pb.collection('pedidos_compra').delete(id)
  },

  async mudarStatus(id: string, status: StatusPedidoCompra): Promise<void> {
    await pb.collection('pedidos_compra').update(id, { status })
  },
}

// -------------------------------------------------------------------- Estoque
export const estoqueService = {
  async listarProdutos(empresasIds: string[]): Promise<EstoqueProdutoRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<EstoqueProdutoRecord>('estoque_produtos', {
      filter: filtroEmpresas(empresasIds),
      sort: 'nome',
    })
  },

  async criarProduto(
    dados: Partial<EstoqueProdutoRecord> & DadosEmpresa,
  ): Promise<EstoqueProdutoRecord> {
    return pb.collection('estoque_produtos').create({
      ...dados,
      empresa: dados.empresaId,
      user: dados.userId,
    })
  },

  async atualizarProduto(
    id: string,
    dados: Partial<EstoqueProdutoRecord>,
  ): Promise<EstoqueProdutoRecord> {
    return pb.collection('estoque_produtos').update(id, dados)
  },

  async excluirProduto(id: string): Promise<void> {
    await pb.collection('estoque_produtos').delete(id)
  },

  async listarMovimentos(empresasIds: string[]): Promise<EstoqueMovimentoRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<EstoqueMovimentoRecord>('estoque_movimentos', {
      filter: filtroEmpresas(empresasIds),
      sort: '-data',
    })
  },

  async criarMovimento(
    dados: Partial<EstoqueMovimentoRecord> & DadosEmpresa,
  ): Promise<EstoqueMovimentoRecord> {
    return pb.collection('estoque_movimentos').create({
      ...dados,
      empresa: dados.empresaId,
      user: dados.userId,
    })
  },

  async excluirMovimento(id: string): Promise<void> {
    await pb.collection('estoque_movimentos').delete(id)
  },

  /**
   * Recebe um pedido de compra no estoque: cria/atualiza os produtos pelo
   * código (ou nome) e lança a entrada de cada item.
   * Reimportar o mesmo pedido não duplica: os movimentos com origem
   * 'pedido_compra' e o mesmo pedido são considerados já lançados.
   */
  async receberPedido(
    pedido: PedidoCompraRecord,
    itens: PedidoCompraItemRecord[],
    produtos: EstoqueProdutoRecord[],
    movimentos: EstoqueMovimentoRecord[],
    dados: DadosEmpresa,
  ): Promise<{ recebidos: number; jaRecebidos: number; produtosCriados: number }> {
    const doPedido = movimentos.filter((m) => m.pedido === pedido.id)
    const jaLancados = new Set(doPedido.map((m) => m.produto))

    let recebidos = 0
    let jaRecebidos = 0
    let produtosCriados = 0

    for (const item of itens.filter((i) => i.pedido === pedido.id)) {
      const codigo = (item.codigo || '').trim().toLowerCase()
      const nome = (item.descricao || '').trim().toLowerCase()

      let produto = produtos.find(
        (p) =>
          (codigo && (p.codigo || '').trim().toLowerCase() === codigo) ||
          (p.nome || '').trim().toLowerCase() === nome,
      )

      if (!produto) {
        produto = await pb.collection('estoque_produtos').create({
          empresa: dados.empresaId,
          user: dados.userId,
          codigo: item.codigo || undefined,
          nome: item.descricao,
          unidade: item.unidade || 'UN',
          preco_custo: item.valor_unitario,
          ativo: true,
        })
        produtosCriados++
      }

      if (jaLancados.has(produto.id)) {
        jaRecebidos++
        continue
      }

      await pb.collection('estoque_movimentos').create({
        empresa: dados.empresaId,
        user: dados.userId,
        produto: produto.id,
        tipo: 'entrada',
        origem: 'pedido_compra',
        pedido: pedido.id,
        data: new Date().toISOString(),
        quantidade: Number(item.quantidade) || 0,
        valor_unitario: Number(item.valor_unitario) || 0,
        documento: pedido.numero ? `Pedido ${pedido.numero}` : undefined,
      })
      recebidos++
    }

    if (pedido.status !== 'recebido') {
      await pb.collection('pedidos_compra').update(pedido.id, { status: 'recebido' })
    }

    return { recebidos, jaRecebidos, produtosCriados }
  },

  /** Saldo por produto a partir dos movimentos (data opcional de corte). */
  calcularSaldos(
    produtos: EstoqueProdutoRecord[],
    movimentos: EstoqueMovimentoRecord[],
    ateData?: string,
  ): Array<EstoqueProdutoRecord & { saldo: number; valorEstoque: number; abaixoMinimo: boolean }> {
    const corte = ateData ? ateData.slice(0, 10) : undefined

    return produtos.map((p) => {
      const doProduto = movimentos.filter((m) => {
        if (m.produto !== p.id) return false
        if (corte && m.data && m.data.slice(0, 10) > corte) return false
        return true
      })
      const saldo = doProduto.reduce((s, m) => {
        const q = Number(m.quantidade) || 0
        if (m.tipo === 'entrada') return s + q
        if (m.tipo === 'saida') return s - q
        return s + q // ajuste: quantidade positiva ou negativa
      }, 0)
      const custo = Number(p.preco_custo) || 0
      return {
        ...p,
        saldo,
        valorEstoque: Number((saldo * custo).toFixed(2)),
        abaixoMinimo: (p.estoque_minimo || 0) > 0 && saldo < (p.estoque_minimo || 0),
      }
    })
  },
}

// -------------------------------------------------------------- Notas entrada
export const notasEntradaService = {
  async listar(empresasIds: string[]): Promise<NotaFiscalEntradaRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<NotaFiscalEntradaRecord>('notas_fiscais_entrada', {
      filter: filtroEmpresas(empresasIds),
      sort: '-data_emissao',
      expand: 'fornecedor',
    })
  },

  async listarItens(empresasIds: string[]): Promise<NotaFiscalEntradaItemRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<NotaFiscalEntradaItemRecord>('notas_fiscais_entrada_itens', {
      filter: filtroEmpresas(empresasIds),
      sort: 'created',
    })
  },

  async excluir(id: string): Promise<void> {
    await pb.collection('notas_fiscais_entrada').delete(id)
  },

  async marcarStatus(id: string, status: NotaFiscalEntradaRecord['status']): Promise<void> {
    await pb.collection('notas_fiscais_entrada').update(id, { status })
  },
}

// --------------------------------------------------------------------- Fiscal
export const fiscalService = {
  async listarAjustes(empresasIds: string[]): Promise<FiscalAjusteRecord[]> {
    if (!empresasIds.length) return []
    return fetchAllRecords<FiscalAjusteRecord>('fiscal_ajustes_apuracao', {
      filter: filtroEmpresas(empresasIds),
      sort: '-ano,-mes',
    })
  },

  async criarAjuste(
    dados: Partial<FiscalAjusteRecord> & DadosEmpresa,
  ): Promise<FiscalAjusteRecord> {
    return pb.collection('fiscal_ajustes_apuracao').create({
      ...dados,
      empresa: dados.empresaId,
      user: dados.userId,
    })
  },

  async excluirAjuste(id: string): Promise<void> {
    await pb.collection('fiscal_ajustes_apuracao').delete(id)
  },

  /**
   * Gera títulos no Contas a Pagar para os tributos a recolher do período.
   * Regra de idempotência: um tributo com título já gerado no mesmo mês
   * (documento = 'APURACAO-AAAA-MM-TRIBUTO') não é duplicado.
   */
  async gerarContasAPagar(opcoes: {
    empresaId: string
    userId: string
    ano: number
    mes: number
    vencimento: string
    planoContaId: string
    tributos: Array<{ tributo: string; saldo: number }>
    documentoBase: string
  }): Promise<{ criados: number; ignorados: number }> {
    let criados = 0
    let ignorados = 0

    for (const t of opcoes.tributos) {
      const documento = `${opcoes.documentoBase}-${t.tributo.replace(/\s+/g, '').toUpperCase()}`

      const existente = await pb
        .collection('titulos_pagar')
        .getList(1, 1, {
          filter: `empresa='${opcoes.empresaId}' && documento='${documento}'`,
        })
        .catch(() => ({ items: [] as unknown[] }))

      if (existente.items.length > 0) {
        ignorados++
        continue
      }

      await pb.collection('titulos_pagar').create({
        empresa: opcoes.empresaId,
        user: opcoes.userId,
        parte: 'Receita Federal / Comitê Gestor do IBS',
        descricao: `${t.tributo} — apuração ${String(opcoes.mes).padStart(2, '0')}/${opcoes.ano}`,
        documento,
        valor: Number(t.saldo.toFixed(2)),
        data_emissao: `${opcoes.ano}-${String(opcoes.mes).padStart(2, '0')}-01`,
        vencimento: opcoes.vencimento,
        plano_conta: opcoes.planoContaId,
        observacoes: 'Gerado pelo módulo Fiscal (apuração da Reforma Tributária).',
      })
      criados++
    }

    return { criados, ignorados }
  },
}
