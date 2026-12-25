/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0129 — menu Gestão Financeira
//
// Submenus:
// - Pedidos de Compras  -> fornecedores, pedidos_compra, pedidos_compra_itens
// - Estoque de Produtos -> estoque_produtos, notas_fiscais_entrada,
//                          notas_fiscais_entrada_itens, estoque_movimentos
// - Fiscal              -> fiscal_ajustes_apuracao
//
// Regras no padrão do projeto (0126). O saldo de estoque NÃO é denormalizado:
// é a soma dos movimentos (mesmo padrão dos títulos/baixas do Financeiro).
//
// As coleções são declaradas em ordem e cada relação usa o id da coleção
// criada acima (nunca findCollectionByNameOrId para coleção desta migração).
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each)))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (@request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each)))"

    const autodates = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    function camposComuns() {
      return [
        {
          name: 'empresa',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
      ]
    }

    // ------------------------------------------------------------ fornecedores
    let fornecedoresCol = null
    try {
      fornecedoresCol = app.findCollectionByNameOrId('fornecedores')
    } catch (_) {
      fornecedoresCol = new Collection({
        name: 'fornecedores',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            { name: 'tipo_pessoa', type: 'select', maxSelect: 1, values: ['PJ', 'PF'] },
            { name: 'cnpj_cpf', type: 'text', max: 20 },
            { name: 'razao_social', type: 'text', required: true, max: 200 },
            { name: 'nome_fantasia', type: 'text', max: 200 },
            { name: 'inscricao_estadual', type: 'text', max: 40 },
            { name: 'email', type: 'text', max: 200 },
            { name: 'telefone', type: 'text', max: 40 },
            { name: 'cep', type: 'text', max: 10 },
            { name: 'logradouro', type: 'text', max: 200 },
            { name: 'numero', type: 'text', max: 20 },
            { name: 'complemento', type: 'text', max: 100 },
            { name: 'bairro', type: 'text', max: 100 },
            { name: 'cidade', type: 'text', max: 100 },
            { name: 'estado', type: 'text', max: 2 },
            { name: 'prazo_entrega_dias', type: 'number', onlyInt: true, min: 0 },
            { name: 'ativo', type: 'bool' },
            { name: 'observacoes', type: 'text', max: 1000 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_fornecedores_empresa ON fornecedores (empresa)',
          'CREATE INDEX idx_fornecedores_cnpj ON fornecedores (empresa, cnpj_cpf)',
          'CREATE INDEX idx_fornecedores_razao ON fornecedores (razao_social)',
        ],
      })
      app.save(fornecedoresCol)
    }

    // ---------------------------------------------------------- pedidos_compra
    let pedidosCol = null
    try {
      pedidosCol = app.findCollectionByNameOrId('pedidos_compra')
    } catch (_) {
      pedidosCol = new Collection({
        name: 'pedidos_compra',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            { name: 'numero', type: 'text', max: 30 },
            {
              name: 'fornecedor',
              type: 'relation',
              collectionId: fornecedoresCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            { name: 'data_pedido', type: 'date', required: true },
            { name: 'previsao_entrega', type: 'date' },
            {
              name: 'status',
              type: 'select',
              required: true,
              maxSelect: 1,
              values: ['rascunho', 'enviado', 'aprovado', 'recebido', 'cancelado'],
            },
            { name: 'condicao_pagamento', type: 'text', max: 100 },
            { name: 'valor_total', type: 'number', min: 0 },
            { name: 'solicitante', type: 'text', max: 120 },
            { name: 'observacoes', type: 'text', max: 1000 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_pedidos_compra_empresa ON pedidos_compra (empresa)',
          'CREATE INDEX idx_pedidos_compra_fornecedor ON pedidos_compra (fornecedor)',
          'CREATE INDEX idx_pedidos_compra_status ON pedidos_compra (status)',
          'CREATE INDEX idx_pedidos_compra_data ON pedidos_compra (data_pedido)',
        ],
      })
      app.save(pedidosCol)
    }

    // ----------------------------------------------------- pedidos_compra_itens
    try {
      app.findCollectionByNameOrId('pedidos_compra_itens')
    } catch (_) {
      const col = new Collection({
        name: 'pedidos_compra_itens',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            {
              name: 'pedido',
              type: 'relation',
              required: true,
              collectionId: pedidosCol.id,
              cascadeDelete: true,
              maxSelect: 1,
            },
            { name: 'descricao', type: 'text', required: true, max: 300 },
            { name: 'codigo', type: 'text', max: 60 },
            { name: 'unidade', type: 'text', max: 10 },
            { name: 'quantidade', type: 'number', required: true, min: 0 },
            { name: 'valor_unitario', type: 'number', required: true, min: 0 },
            { name: 'valor_total', type: 'number', min: 0 },
            { name: 'observacoes', type: 'text', max: 500 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_pedidos_itens_pedido ON pedidos_compra_itens (pedido)',
          'CREATE INDEX idx_pedidos_itens_empresa ON pedidos_compra_itens (empresa)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------------ estoque_produtos
    let produtosCol = null
    try {
      produtosCol = app.findCollectionByNameOrId('estoque_produtos')
    } catch (_) {
      produtosCol = new Collection({
        name: 'estoque_produtos',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            { name: 'codigo', type: 'text', max: 60 },
            { name: 'nome', type: 'text', required: true, max: 200 },
            { name: 'unidade', type: 'text', max: 10 },
            { name: 'categoria', type: 'text', max: 100 },
            { name: 'ncm', type: 'text', max: 10 },
            { name: 'cest', type: 'text', max: 10 },
            { name: 'cfop_padrao', type: 'text', max: 6 },
            { name: 'preco_custo', type: 'number', min: 0 },
            { name: 'preco_venda', type: 'number', min: 0 },
            { name: 'estoque_minimo', type: 'number', min: 0 },
            { name: 'localizacao', type: 'text', max: 120 },
            { name: 'ativo', type: 'bool' },
            { name: 'observacoes', type: 'text', max: 1000 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_estoque_produtos_empresa ON estoque_produtos (empresa)',
          'CREATE INDEX idx_estoque_produtos_codigo ON estoque_produtos (empresa, codigo)',
          'CREATE INDEX idx_estoque_produtos_nome ON estoque_produtos (nome)',
          'CREATE INDEX idx_estoque_produtos_ncm ON estoque_produtos (ncm)',
        ],
      })
      app.save(produtosCol)
    }

    // -------------------------------------------------- notas_fiscais_entrada
    let notasCol = null
    try {
      notasCol = app.findCollectionByNameOrId('notas_fiscais_entrada')
    } catch (_) {
      notasCol = new Collection({
        name: 'notas_fiscais_entrada',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            {
              name: 'fornecedor',
              type: 'relation',
              collectionId: fornecedoresCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            {
              name: 'pedido',
              type: 'relation',
              collectionId: pedidosCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            { name: 'chave_acesso', type: 'text', max: 60 },
            { name: 'numero', type: 'text', max: 20 },
            { name: 'serie', type: 'text', max: 10 },
            { name: 'modelo', type: 'text', max: 5 },
            { name: 'emitente_nome', type: 'text', max: 200 },
            { name: 'emitente_cnpj', type: 'text', max: 20 },
            { name: 'data_emissao', type: 'date' },
            { name: 'data_entrada', type: 'date' },
            { name: 'valor_produtos', type: 'number', min: 0 },
            { name: 'valor_frete', type: 'number', min: 0 },
            { name: 'valor_seguro', type: 'number', min: 0 },
            { name: 'valor_desconto', type: 'number', min: 0 },
            { name: 'valor_outras', type: 'number', min: 0 },
            { name: 'valor_ipi', type: 'number', min: 0 },
            { name: 'valor_icms', type: 'number', min: 0 },
            { name: 'valor_icms_st', type: 'number', min: 0 },
            { name: 'valor_pis', type: 'number', min: 0 },
            { name: 'valor_cofins', type: 'number', min: 0 },
            { name: 'valor_iss', type: 'number', min: 0 },
            { name: 'valor_cbs', type: 'number', min: 0 },
            { name: 'valor_ibs_estadual', type: 'number', min: 0 },
            { name: 'valor_ibs_municipal', type: 'number', min: 0 },
            { name: 'valor_imposto_seletivo', type: 'number', min: 0 },
            { name: 'valor_total', type: 'number', min: 0 },
            {
              name: 'status',
              type: 'select',
              required: true,
              maxSelect: 1,
              values: ['importada', 'conferida', 'contabilizada'],
            },
            { name: 'xml_original', type: 'text' },
            { name: 'titulo_gerado', type: 'text', max: 40 },
            { name: 'observacoes', type: 'text', max: 1000 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_nfe_entrada_empresa ON notas_fiscais_entrada (empresa)',
          'CREATE INDEX idx_nfe_entrada_chave ON notas_fiscais_entrada (empresa, chave_acesso)',
          'CREATE INDEX idx_nfe_entrada_emissao ON notas_fiscais_entrada (data_emissao)',
          'CREATE INDEX idx_nfe_entrada_fornecedor ON notas_fiscais_entrada (fornecedor)',
        ],
      })
      app.save(notasCol)
    }

    // --------------------------------------------- notas_fiscais_entrada_itens
    try {
      app.findCollectionByNameOrId('notas_fiscais_entrada_itens')
    } catch (_) {
      const col = new Collection({
        name: 'notas_fiscais_entrada_itens',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            {
              name: 'nota',
              type: 'relation',
              required: true,
              collectionId: notasCol.id,
              cascadeDelete: true,
              maxSelect: 1,
            },
            {
              name: 'produto',
              type: 'relation',
              collectionId: produtosCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            { name: 'codigo_produto', type: 'text', max: 60 },
            { name: 'descricao', type: 'text', required: true, max: 300 },
            { name: 'ncm', type: 'text', max: 10 },
            { name: 'cfop', type: 'text', max: 6 },
            { name: 'cst', type: 'text', max: 10 },
            { name: 'unidade', type: 'text', max: 10 },
            { name: 'quantidade', type: 'number', min: 0 },
            { name: 'valor_unitario', type: 'number', min: 0 },
            { name: 'valor_total', type: 'number', min: 0 },
            { name: 'valor_desconto', type: 'number', min: 0 },
            { name: 'aliquota_icms', type: 'number', min: 0 },
            { name: 'valor_icms', type: 'number', min: 0 },
            { name: 'aliquota_ipi', type: 'number', min: 0 },
            { name: 'valor_ipi', type: 'number', min: 0 },
            { name: 'aliquota_pis', type: 'number', min: 0 },
            { name: 'valor_pis', type: 'number', min: 0 },
            { name: 'aliquota_cofins', type: 'number', min: 0 },
            { name: 'valor_cofins', type: 'number', min: 0 },
            { name: 'aliquota_cbs', type: 'number', min: 0 },
            { name: 'valor_cbs', type: 'number', min: 0 },
            { name: 'aliquota_ibs', type: 'number', min: 0 },
            { name: 'valor_ibs', type: 'number', min: 0 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_nfe_itens_nota ON notas_fiscais_entrada_itens (nota)',
          'CREATE INDEX idx_nfe_itens_empresa ON notas_fiscais_entrada_itens (empresa)',
        ],
      })
      app.save(col)
    }

    // ----------------------------------------------------- estoque_movimentos
    try {
      app.findCollectionByNameOrId('estoque_movimentos')
    } catch (_) {
      const col = new Collection({
        name: 'estoque_movimentos',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            {
              name: 'produto',
              type: 'relation',
              required: true,
              collectionId: produtosCol.id,
              cascadeDelete: true,
              maxSelect: 1,
            },
            {
              name: 'tipo',
              type: 'select',
              required: true,
              maxSelect: 1,
              values: ['entrada', 'saida', 'ajuste'],
            },
            {
              name: 'origem',
              type: 'select',
              maxSelect: 1,
              values: ['pedido_compra', 'nota_fiscal', 'ajuste_manual', 'venda'],
            },
            {
              name: 'pedido',
              type: 'relation',
              collectionId: pedidosCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            {
              name: 'nota',
              type: 'relation',
              collectionId: notasCol.id,
              cascadeDelete: false,
              maxSelect: 1,
            },
            { name: 'data', type: 'date', required: true },
            { name: 'quantidade', type: 'number', required: true },
            { name: 'valor_unitario', type: 'number', min: 0 },
            { name: 'documento', type: 'text', max: 100 },
            { name: 'observacoes', type: 'text', max: 500 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_estoque_mov_empresa ON estoque_movimentos (empresa)',
          'CREATE INDEX idx_estoque_mov_produto ON estoque_movimentos (produto)',
          'CREATE INDEX idx_estoque_mov_data ON estoque_movimentos (data)',
          'CREATE INDEX idx_estoque_mov_nota ON estoque_movimentos (nota)',
          'CREATE INDEX idx_estoque_mov_pedido ON estoque_movimentos (pedido)',
        ],
      })
      app.save(col)
    }

    // ------------------------------------------------ fiscal_ajustes_apuracao
    try {
      app.findCollectionByNameOrId('fiscal_ajustes_apuracao')
    } catch (_) {
      const col = new Collection({
        name: 'fiscal_ajustes_apuracao',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: camposComuns()
          .concat([
            { name: 'ano', type: 'number', required: true, onlyInt: true },
            { name: 'mes', type: 'number', required: true, onlyInt: true, min: 1, max: 12 },
            {
              name: 'tributo',
              type: 'select',
              required: true,
              maxSelect: 1,
              values: ['cbs', 'ibs', 'is'],
            },
            {
              name: 'tipo',
              type: 'select',
              required: true,
              maxSelect: 1,
              values: ['debito', 'credito'],
            },
            { name: 'valor', type: 'number', required: true },
            { name: 'justificativa', type: 'text', max: 500 },
            { name: 'documento', type: 'text', max: 100 },
          ])
          .concat(autodates),
        indexes: [
          'CREATE INDEX idx_fiscal_ajustes_emp ON fiscal_ajustes_apuracao (empresa, ano, mes)',
          'CREATE INDEX idx_fiscal_ajustes_trib ON fiscal_ajustes_apuracao (tributo)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    const nomes = [
      'fiscal_ajustes_apuracao',
      'estoque_movimentos',
      'notas_fiscais_entrada_itens',
      'notas_fiscais_entrada',
      'estoque_produtos',
      'pedidos_compra_itens',
      'pedidos_compra',
      'fornecedores',
    ]
    for (const nome of nomes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {}
    }
  },
)
