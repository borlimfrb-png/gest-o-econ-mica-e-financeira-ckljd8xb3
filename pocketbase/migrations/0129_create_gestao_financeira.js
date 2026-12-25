/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0129 — menu Gestão Financeira
//
// Submenus:
// - Pedidos de Compras  -> fornecedores, pedidos_compra, pedidos_compra_itens
// - Estoque de Produtos -> estoque_produtos, notas_fiscais_entrada,
//                          notas_fiscais_entrada_itens, estoque_movimentos
// - Fiscal              -> fiscal_ajustes_apuracao (ajustes manuais da apuração)
//
// Regras no padrão do projeto (0126): @request.auth checado, admin vê tudo,
// empresa/financeiro só nas empresas vinculadas, cliente sem acesso.
// O saldo de estoque NÃO é denormalizado: é a soma dos movimentos (mesmo
// padrão dos títulos/baixas do módulo Financeiro).
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const planoCol = app.findCollectionByNameOrId('plano_contas')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each)))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (@request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each)))"

    function criarColecao(nome, campos, indexes) {
      try {
        app.findCollectionByNameOrId(nome)
        return // já existe: no-op (idempotente)
      } catch (_) {}

      const col = new Collection({
        name: nome,
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: campos,
        indexes: indexes,
      })
      app.save(col)
    }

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

    // ---------------------------------------------------------------- Pedidos
    criarColecao(
      'fornecedores',
      [
        ...camposComuns(),
        {
          name: 'tipo_pessoa',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['PJ', 'PF'],
        },
        { name: 'cnpj_cpf', type: 'text', required: false, max: 20 },
        { name: 'razao_social', type: 'text', required: true, max: 200 },
        { name: 'nome_fantasia', type: 'text', required: false, max: 200 },
        { name: 'inscricao_estadual', type: 'text', required: false, max: 40 },
        { name: 'email', type: 'text', required: false, max: 200 },
        { name: 'telefone', type: 'text', required: false, max: 40 },
        { name: 'cep', type: 'text', required: false, max: 10 },
        { name: 'logradouro', type: 'text', required: false, max: 200 },
        { name: 'numero', type: 'text', required: false, max: 20 },
        { name: 'complemento', type: 'text', required: false, max: 100 },
        { name: 'bairro', type: 'text', required: false, max: 100 },
        { name: 'cidade', type: 'text', required: false, max: 100 },
        { name: 'estado', type: 'text', required: false, max: 2 },
        { name: 'prazo_entrega_dias', type: 'number', required: false, onlyInt: true, min: 0 },
        { name: 'ativo', type: 'bool', required: false },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_fornecedores_empresa ON fornecedores (empresa)',
        'CREATE INDEX idx_fornecedores_cnpj ON fornecedores (empresa, cnpj_cpf)',
        'CREATE INDEX idx_fornecedores_razao ON fornecedores (razao_social)',
      ],
    )

    criarColecao(
      'pedidos_compra',
      [
        ...camposComuns(),
        { name: 'numero', type: 'text', required: false, max: 30 },
        {
          name: 'fornecedor',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('fornecedores').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data_pedido', type: 'date', required: true },
        { name: 'previsao_entrega', type: 'date', required: false },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['rascunho', 'enviado', 'aprovado', 'recebido', 'cancelado'],
        },
        { name: 'condicao_pagamento', type: 'text', required: false, max: 100 },
        { name: 'valor_total', type: 'number', required: false, min: 0 },
        { name: 'solicitante', type: 'text', required: false, max: 120 },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_pedidos_compra_empresa ON pedidos_compra (empresa)',
        'CREATE INDEX idx_pedidos_compra_fornecedor ON pedidos_compra (fornecedor)',
        'CREATE INDEX idx_pedidos_compra_status ON pedidos_compra (status)',
        'CREATE INDEX idx_pedidos_compra_data ON pedidos_compra (data_pedido)',
      ],
    )

    criarColecao(
      'pedidos_compra_itens',
      [
        ...camposComuns(),
        {
          name: 'pedido',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('pedidos_compra').id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'descricao', type: 'text', required: true, max: 300 },
        { name: 'codigo', type: 'text', required: false, max: 60 },
        { name: 'unidade', type: 'text', required: false, max: 10 },
        { name: 'quantidade', type: 'number', required: true, min: 0 },
        { name: 'valor_unitario', type: 'number', required: true, min: 0 },
        { name: 'valor_total', type: 'number', required: false, min: 0 },
        { name: 'observacoes', type: 'text', required: false, max: 500 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_pedidos_itens_pedido ON pedidos_compra_itens (pedido)',
        'CREATE INDEX idx_pedidos_itens_empresa ON pedidos_compra_itens (empresa)',
      ],
    )

    // ---------------------------------------------------------------- Estoque
    criarColecao(
      'estoque_produtos',
      [
        ...camposComuns(),
        { name: 'codigo', type: 'text', required: false, max: 60 },
        { name: 'nome', type: 'text', required: true, max: 200 },
        { name: 'unidade', type: 'text', required: false, max: 10 },
        { name: 'categoria', type: 'text', required: false, max: 100 },
        { name: 'ncm', type: 'text', required: false, max: 10 },
        { name: 'cest', type: 'text', required: false, max: 10 },
        { name: 'cfop_padrao', type: 'text', required: false, max: 6 },
        { name: 'preco_custo', type: 'number', required: false, min: 0 },
        { name: 'preco_venda', type: 'number', required: false, min: 0 },
        { name: 'estoque_minimo', type: 'number', required: false, min: 0 },
        { name: 'localizacao', type: 'text', required: false, max: 120 },
        { name: 'ativo', type: 'bool', required: false },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_estoque_produtos_empresa ON estoque_produtos (empresa)',
        'CREATE INDEX idx_estoque_produtos_codigo ON estoque_produtos (empresa, codigo)',
        'CREATE INDEX idx_estoque_produtos_nome ON estoque_produtos (nome)',
        'CREATE INDEX idx_estoque_produtos_ncm ON estoque_produtos (ncm)',
      ],
    )

    criarColecao(
      'notas_fiscais_entrada',
      [
        ...camposComuns(),
        {
          name: 'fornecedor',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('fornecedores').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'pedido',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('pedidos_compra').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'chave_acesso', type: 'text', required: false, max: 60 },
        { name: 'numero', type: 'text', required: false, max: 20 },
        { name: 'serie', type: 'text', required: false, max: 10 },
        { name: 'modelo', type: 'text', required: false, max: 5 },
        { name: 'emitente_nome', type: 'text', required: false, max: 200 },
        { name: 'emitente_cnpj', type: 'text', required: false, max: 20 },
        { name: 'data_emissao', type: 'date', required: false },
        { name: 'data_entrada', type: 'date', required: false },
        { name: 'valor_produtos', type: 'number', required: false, min: 0 },
        { name: 'valor_frete', type: 'number', required: false, min: 0 },
        { name: 'valor_seguro', type: 'number', required: false, min: 0 },
        { name: 'valor_desconto', type: 'number', required: false, min: 0 },
        { name: 'valor_outras', type: 'number', required: false, min: 0 },
        { name: 'valor_ipi', type: 'number', required: false, min: 0 },
        { name: 'valor_icms', type: 'number', required: false, min: 0 },
        { name: 'valor_icms_st', type: 'number', required: false, min: 0 },
        { name: 'valor_pis', type: 'number', required: false, min: 0 },
        { name: 'valor_cofins', type: 'number', required: false, min: 0 },
        { name: 'valor_iss', type: 'number', required: false, min: 0 },
        { name: 'valor_cbs', type: 'number', required: false, min: 0 },
        { name: 'valor_ibs_estadual', type: 'number', required: false, min: 0 },
        { name: 'valor_ibs_municipal', type: 'number', required: false, min: 0 },
        { name: 'valor_imposto_seletivo', type: 'number', required: false, min: 0 },
        { name: 'valor_total', type: 'number', required: false, min: 0 },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['importada', 'conferida', 'contabilizada'],
        },
        { name: 'xml_original', type: 'text', required: false, max: 0 },
        { name: 'titulo_gerado', type: 'text', required: false, max: 40 },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_nfe_entrada_empresa ON notas_fiscais_entrada (empresa)',
        'CREATE INDEX idx_nfe_entrada_chave ON notas_fiscais_entrada (empresa, chave_acesso)',
        'CREATE INDEX idx_nfe_entrada_emissao ON notas_fiscais_entrada (data_emissao)',
        'CREATE INDEX idx_nfe_entrada_fornecedor ON notas_fiscais_entrada (fornecedor)',
      ],
    )

    criarColecao(
      'notas_fiscais_entrada_itens',
      [
        ...camposComuns(),
        {
          name: 'nota',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('notas_fiscais_entrada').id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'produto',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('estoque_produtos').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'codigo_produto', type: 'text', required: false, max: 60 },
        { name: 'descricao', type: 'text', required: true, max: 300 },
        { name: 'ncm', type: 'text', required: false, max: 10 },
        { name: 'cfop', type: 'text', required: false, max: 6 },
        { name: 'cst', type: 'text', required: false, max: 10 },
        { name: 'unidade', type: 'text', required: false, max: 10 },
        { name: 'quantidade', type: 'number', required: false, min: 0 },
        { name: 'valor_unitario', type: 'number', required: false, min: 0 },
        { name: 'valor_total', type: 'number', required: false, min: 0 },
        { name: 'valor_desconto', type: 'number', required: false, min: 0 },
        { name: 'aliquota_icms', type: 'number', required: false, min: 0 },
        { name: 'valor_icms', type: 'number', required: false, min: 0 },
        { name: 'aliquota_ipi', type: 'number', required: false, min: 0 },
        { name: 'valor_ipi', type: 'number', required: false, min: 0 },
        { name: 'aliquota_pis', type: 'number', required: false, min: 0 },
        { name: 'valor_pis', type: 'number', required: false, min: 0 },
        { name: 'aliquota_cofins', type: 'number', required: false, min: 0 },
        { name: 'valor_cofins', type: 'number', required: false, min: 0 },
        { name: 'aliquota_cbs', type: 'number', required: false, min: 0 },
        { name: 'valor_cbs', type: 'number', required: false, min: 0 },
        { name: 'aliquota_ibs', type: 'number', required: false, min: 0 },
        { name: 'valor_ibs', type: 'number', required: false, min: 0 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_nfe_itens_nota ON notas_fiscais_entrada_itens (nota)',
        'CREATE INDEX idx_nfe_itens_empresa ON notas_fiscais_entrada_itens (empresa)',
      ],
    )

    criarColecao(
      'estoque_movimentos',
      [
        ...camposComuns(),
        {
          name: 'produto',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('estoque_produtos').id,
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
          required: false,
          maxSelect: 1,
          values: ['pedido_compra', 'nota_fiscal', 'ajuste_manual', 'venda'],
        },
        {
          name: 'pedido',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('pedidos_compra').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'nota',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('notas_fiscais_entrada').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'quantidade', type: 'number', required: true },
        { name: 'valor_unitario', type: 'number', required: false, min: 0 },
        { name: 'documento', type: 'text', required: false, max: 100 },
        { name: 'observacoes', type: 'text', required: false, max: 500 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_estoque_mov_empresa ON estoque_movimentos (empresa)',
        'CREATE INDEX idx_estoque_mov_produto ON estoque_movimentos (produto)',
        'CREATE INDEX idx_estoque_mov_data ON estoque_movimentos (data)',
        'CREATE INDEX idx_estoque_mov_nota ON estoque_movimentos (nota)',
        'CREATE INDEX idx_estoque_mov_pedido ON estoque_movimentos (pedido)',
      ],
    )

    // ---------------------------------------------------------------- Fiscal
    // Ajustes manuais da apuração (débitos/créditos que não vêm de documento
    // fiscal): a apuração em si é calculada em tela a partir das notas de
    // entrada (créditos) e da receita do período (débitos) + estes ajustes.
    criarColecao(
      'fiscal_ajustes_apuracao',
      [
        ...camposComuns(),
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
        { name: 'justificativa', type: 'text', required: false, max: 500 },
        { name: 'documento', type: 'text', required: false, max: 100 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_fiscal_ajustes_emp ON fiscal_ajustes_apuracao (empresa, ano, mes)',
        'CREATE INDEX idx_fiscal_ajustes_trib ON fiscal_ajustes_apuracao (tributo)',
      ],
    )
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
