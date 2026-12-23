/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0128 — Integrações de E-Commerce com as APIs dos marketplaces.
//
// Coleções:
// - ecom_conexoes: a conta de vendedor de cada marketplace conectada por
//   empresa (OAuth). Guarda os tokens CRIPTOGRAFADOS ($security.encrypt com a
//   chave do segredo ECOM_TOKEN_KEY). Regras fechadas: só superuser lê/escreve
//   — o frontend consulta pela rota /backend/v1/ecommerce/conexoes, que devolve
//   só o resumo (sem token).
// - ecom_sync_logs: histórico das sincronizações (pedidos e taxas).
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const regraLeituraEmpresa =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && @request.auth.role != 'comercial' && (@request.auth.role = 'admin' || (@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each))"

    const autodates = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    function criarColecao(nome, campos, indexes) {
      try {
        return app.findCollectionByNameOrId(nome)
      } catch (_) {}

      const col = new Collection({
        name: nome,
        type: 'base',
        fields: campos,
        indexes: indexes,
      })
      app.save(col)
      return col
    }

    // ---- ecom_conexoes ------------------------------------------------------
    criarColecao(
      'ecom_conexoes',
      [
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
        {
          name: 'marketplace',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu'],
        },
        { name: 'conta_externa', type: 'text', required: false, max: 120 },
        { name: 'nome_conta', type: 'text', required: false, max: 200 },
        {
          name: 'status',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['conectado', 'expirado', 'erro'],
        },
        // Tokens criptografados (AES-256-GCM via $security.encrypt)
        { name: 'access_token', type: 'text', required: false, max: 4000 },
        { name: 'refresh_token', type: 'text', required: false, max: 4000 },
        { name: 'expira_em', type: 'date', required: false },
        { name: 'scopes', type: 'text', required: false, max: 1000 },
        // JSON com dados especificos do marketplace (ex.: shop_cipher do TikTok,
        // seller id do Mercado Livre, id do canal ecom_canais ligado)
        { name: 'extra', type: 'text', required: false, max: 4000 },
        { name: 'ultima_sync', type: 'date', required: false },
        { name: 'ultima_sync_status', type: 'text', required: false, max: 40 },
        { name: 'ultima_sync_msg', type: 'text', required: false, max: 1000 },
        { name: 'erro_msg', type: 'text', required: false, max: 1000 },
        { name: 'ativo', type: 'bool', required: false },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_ecom_conexoes_empresa ON ecom_conexoes (empresa)',
        'CREATE INDEX idx_ecom_conexoes_marketplace ON ecom_conexoes (marketplace)',
      ],
    )

    // Fecha a coleção: só superuser (hooks) lê e escreve.
    try {
      const cx = app.findCollectionByNameOrId('ecom_conexoes')
      cx.listRule = null
      cx.viewRule = null
      cx.createRule = null
      cx.updateRule = null
      cx.deleteRule = null
      app.save(cx)
    } catch (_) {}

    // ---- ecom_sync_logs -----------------------------------------------------
    criarColecao(
      'ecom_sync_logs',
      [
        {
          name: 'empresa',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'conexao',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('ecom_conexoes').id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'marketplace',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu'],
        },
        {
          name: 'status',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['ok', 'parcial', 'erro'],
        },
        { name: 'pedidos_novos', type: 'number', required: false },
        { name: 'pedidos_atualizados', type: 'number', required: false },
        { name: 'repasses_novos', type: 'number', required: false },
        { name: 'mensagem', type: 'text', required: false, max: 1000 },
        { name: 'detalhe', type: 'text', required: false, max: 5000 },
        { name: 'iniciado_em', type: 'date', required: false },
        { name: 'finalizado_em', type: 'date', required: false },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_ecom_sync_logs_empresa ON ecom_sync_logs (empresa)',
        'CREATE INDEX idx_ecom_sync_logs_conexao ON ecom_sync_logs (conexao)',
      ],
    )

    try {
      const lg = app.findCollectionByNameOrId('ecom_sync_logs')
      lg.listRule = regraLeituraEmpresa
      lg.viewRule = regraLeituraEmpresa
      lg.createRule = null
      lg.updateRule = null
      lg.deleteRule = null
      app.save(lg)
    } catch (_) {}
  },
  (app) => {
    const nomes = ['ecom_sync_logs', 'ecom_conexoes']
    for (const nome of nomes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {}
    }
  },
)
