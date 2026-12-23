/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0127 — Módulo E-Commerce (conciliação financeira de marketplaces).
//
// Coleções:
// - ecom_canais: marketplaces/canais de venda da empresa (Mercado Livre,
//   Shopee, Amazon, Magalu, TikTok Shop, Shein, Outro) e parâmetros padrão.
// - ecom_pedidos: pedidos vendidos nos canais, com o que a empresa espera
//   receber (produto, frete, desconto) e as taxas cobradas pelo canal.
// - ecom_repasses: lançamentos do extrato de repasse de cada canal (venda,
//   comissão, frete, taxa, estorno, promoção, antecipação, ajuste). São a
//   fonte do que EFETIVAMENTE entrou — a conciliação compara os dois.
//
// Regras no padrão do projeto (0126): admin vê tudo; empresa/financeiro só
// nas empresas vinculadas; cliente e comercial sem acesso.
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && @request.auth.role != 'comercial' && (@request.auth.role = 'admin' || (@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && @request.auth.role != 'comercial' && ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (@request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each) || @request.auth.role = 'admin')"

    function criarColecao(nome, campos, indexes) {
      try {
        return app.findCollectionByNameOrId(nome) // já existe: devolve (idempotente)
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
      return col
    }

    const autodates = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    const camposComuns = [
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
        required: false,
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      },
    ]

    // ---- ecom_canais --------------------------------------------------------
    // Criada primeiro: pedidos e repasses referenciam o canal.
    const canaisCol = criarColecao(
      'ecom_canais',
      [
        ...camposComuns,
        { name: 'nome', type: 'text', required: true, max: 120 },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['Mercado Livre', 'Shopee', 'Amazon', 'Magalu', 'TikTok Shop', 'Shein', 'Outro'],
        },
        // Comissão padrão do canal em % (usada como sugestão ao lançar pedidos)
        { name: 'comissao_percentual', type: 'number', required: false, min: 0, max: 100 },
        { name: 'ativo', type: 'bool', required: false },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_ecom_canais_empresa ON ecom_canais (empresa)',
        'CREATE INDEX idx_ecom_canais_empresa_ativo ON ecom_canais (empresa, ativo)',
      ],
    )

    // ---- ecom_pedidos -------------------------------------------------------
    // Valores em reais. `valor_total` é o que o comprador pagou (produto +
    // frete - desconto). As taxas são o que o canal reteve. O que a empresa
    // ESPERA receber = valor_total - comissao - taxa_frete - outras_taxas -
    // imposto. O que ela REALMENTE recebeu vem de ecom_repasses.
    criarColecao(
      'ecom_pedidos',
      [
        ...camposComuns,
        {
          name: 'canal',
          type: 'relation',
          required: false,
          collectionId: canaisCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'numero_pedido', type: 'text', required: true, max: 60 },
        { name: 'data_pedido', type: 'date', required: true },
        { name: 'valor_produto', type: 'number', required: false, min: 0 },
        { name: 'valor_frete', type: 'number', required: false, min: 0 },
        { name: 'valor_desconto', type: 'number', required: false, min: 0 },
        { name: 'valor_total', type: 'number', required: false, min: 0 },
        { name: 'comissao', type: 'number', required: false, min: 0 },
        { name: 'taxa_frete', type: 'number', required: false, min: 0 },
        { name: 'outras_taxas', type: 'number', required: false, min: 0 },
        { name: 'imposto', type: 'number', required: false, min: 0 },
        {
          name: 'status',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['pendente', 'repassado', 'cancelado', 'devolvido'],
        },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_ecom_pedidos_empresa ON ecom_pedidos (empresa)',
        'CREATE INDEX idx_ecom_pedidos_data ON ecom_pedidos (data_pedido)',
        'CREATE INDEX idx_ecom_pedidos_canal ON ecom_pedidos (canal)',
        'CREATE INDEX idx_ecom_pedidos_numero ON ecom_pedidos (numero_pedido)',
      ],
    )

    // ---- ecom_repasses ------------------------------------------------------
    // Lançamentos do extrato de repasse. `valor` é com sinal: positivo entra
    // (venda), negativo sai (comissão, frete, taxa, estorno...). O
    // `numero_pedido` amarra o lançamento ao pedido na conciliação.
    criarColecao(
      'ecom_repasses',
      [
        ...camposComuns,
        {
          name: 'canal',
          type: 'relation',
          required: false,
          collectionId: canaisCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'venda',
            'comissao',
            'frete',
            'taxa',
            'estorno',
            'promocao',
            'antecipacao',
            'ajuste',
          ],
        },
        { name: 'numero_pedido', type: 'text', required: false, max: 60 },
        { name: 'descricao', type: 'text', required: false, max: 300 },
        { name: 'valor', type: 'number', required: false },
        { name: 'lote', type: 'text', required: false, max: 60 },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_ecom_repasses_empresa ON ecom_repasses (empresa)',
        'CREATE INDEX idx_ecom_repasses_data ON ecom_repasses (data)',
        'CREATE INDEX idx_ecom_repasses_canal ON ecom_repasses (canal)',
        'CREATE INDEX idx_ecom_repasses_numero ON ecom_repasses (numero_pedido)',
      ],
    )
  },
  (app) => {
    const nomes = ['ecom_repasses', 'ecom_pedidos', 'ecom_canais']
    for (const nome of nomes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {}
    }
  },
)
