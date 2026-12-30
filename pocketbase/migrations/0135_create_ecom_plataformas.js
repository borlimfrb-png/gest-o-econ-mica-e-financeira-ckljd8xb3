/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0135 — Marketplace: cadastro das plataformas de venda.
//
// Uma linha por plataforma (mercadolivre, shopee, tiktok, amazon, magalu) com as
// CREDENCIAIS DO APP que a Borlim criou em cada portal. É daqui que as rotas de
// OAuth (ecom_oauth_start / ecom_oauth_callback) e a sincronização passam a ler
// as chaves — antes vinham só de secrets de ambiente, o que exigia o
// administrador do banco para cada ajuste.
//
// SEGURANÇA: os campos de segredo ficam CRIPTOGRAFADOS (AES-256-GCM com
// $security.encrypt e a chave ECOM_TOKEN_KEY) e a coleção tem regras fechadas
// (listRule/viewRule/createRule/updateRule/deleteRule = null). O navegador NUNCA
// lê nem escreve direto nesta coleção: só o backend, por rotas dedicadas, que
// devolvem o resumo (com os segredos mascarados).
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('ecom_plataformas')
      return
    } catch (_) {}

    const col = new Collection({
      name: 'ecom_plataformas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'marketplace',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu'],
        },
        { name: 'nome_exibicao', type: 'text', required: false, max: 120 },
        { name: 'ativo', type: 'bool', required: false },
        // Credenciais do app (criptografadas)
        { name: 'client_id', type: 'text', required: false, max: 2000 },
        { name: 'client_secret', type: 'text', required: false, max: 2000 },
        // Campos específicos de alguns portais
        { name: 'app_id', type: 'text', required: false, max: 2000 },
        { name: 'partner_id', type: 'text', required: false, max: 2000 },
        { name: 'partner_key', type: 'text', required: false, max: 2000 },
        { name: 'service_id', type: 'text', required: false, max: 2000 },
        { name: 'app_key', type: 'text', required: false, max: 2000 },
        { name: 'app_secret', type: 'text', required: false, max: 2000 },
        { name: 'scopes', type: 'text', required: false, max: 1000 },
        // URL de retorno cadastrada no portal (informativo/cópia)
        { name: 'redirect_uri', type: 'text', required: false, max: 500 },
        { name: 'observacoes', type: 'text', required: false, max: 2000 },
        {
          name: 'ambiente',
          type: 'select',
          required: false,
          maxSelect: 1,
          values: ['producao', 'teste'],
        },
        { name: 'ultimo_teste', type: 'date', required: false },
        { name: 'ultimo_teste_status', type: 'text', required: false, max: 40 },
        { name: 'ultimo_teste_msg', type: 'text', required: false, max: 1000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_ecom_plataformas_marketplace ON ecom_plataformas (marketplace)',
      ],
    })
    app.save(col)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('ecom_plataformas'))
    } catch (_) {}
  },
)
