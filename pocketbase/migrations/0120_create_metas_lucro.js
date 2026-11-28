/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0120 — cria a coleção `metas_lucro`: meta de lucro (resultado
// líquido) da Análise Geral, um registro por empresa + ano (valor em R$).
// Espelha o padrão da migração 0117 (metas_despesa_mensal): mesmas regras de
// acesso, autodates corretas e índice único por empresa + ano.
//
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('metas_lucro')
      return // já existe: no-op
    } catch (_) {}

    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const empresasCol = app.findCollectionByNameOrId('empresas')

    // Mesmas expressões da migração 0117: admin = tudo; empresa/financeiro =
    // apenas a empresa principal do usuário OU uma das empresas extras do
    // campo `empresas`; cliente sem acesso.
    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || (@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && @request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || @request.auth.role = 'admin')"

    const col = new Collection({
      name: 'metas_lucro',
      type: 'base',
      listRule: regraLeitura,
      viewRule: regraLeitura,
      createRule: regraEscrita,
      updateRule: regraEscrita,
      deleteRule: regraEscrita,
      fields: [
        {
          name: 'empresa',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'ano', type: 'number', required: true, onlyInt: true },
        { name: 'valor', type: 'number', required: false },
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_meta_lucro_emp_ano ON metas_lucro (empresa, ano)',
        'CREATE INDEX idx_meta_lucro_empresa ON metas_lucro (empresa)',
        'CREATE INDEX idx_meta_lucro_ano ON metas_lucro (ano)',
      ],
    })

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('metas_lucro')
      app.delete(col)
    } catch (_) {}
  },
)
