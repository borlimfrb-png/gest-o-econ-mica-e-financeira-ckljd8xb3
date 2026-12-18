/// <reference path="../pb_data/types.d.ts" />
//
// Migração — cria a coleção `cenarios_planejamento`: cenário alternativo do
// Planejamento Financeiro 12 Meses. Um registro = um cenário salvo (nome +
// cor) com o conjunto de premissas (JSON, mesma forma da lib de cálculo) e
// overrides inline, sempre do DONO, escopado a empresa OU grupo + ano-base.
// Idempotente: se já existir, no-op.
//
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('cenarios_planejamento')
      return // já existe: no-op
    } catch (_) {}

    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const gruposCol = app.findCollectionByNameOrId('grupos_empresariais')

    // Regras: APENAS o dono lista/vê/cria/edita/exclui. `user` é obrigatório
    // e nunca pode ser reescrito para outro dono (update exige o próprio id
    // quando o campo vem no corpo — `:changed` não é aceito pelo validador).
    const regraDono =
      "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)"

    const col = new Collection({
      name: 'cenarios_planejamento',
      type: 'base',
      listRule: regraDono,
      viewRule: "@request.auth.id != '' && user = @request.auth.id",
      createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
      updateRule: regraDono,
      deleteRule: "@request.auth.id != '' && user = @request.auth.id",
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        // Empresa ativa (quando o filtro global está em uma empresa) —
        // opcional: com grupo ativo o cenário é do grupo.
        {
          name: 'empresa',
          type: 'relation',
          required: false,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        // Grupo ativo (quando o filtro global está em um grupo) — opcional.
        {
          name: 'grupo',
          type: 'relation',
          required: false,
          collectionId: gruposCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'ano_base', type: 'number', required: true, onlyInt: true },
        { name: 'nome', type: 'text', required: true, min: 1, max: 60 },
        { name: 'cor', type: 'text', required: true, min: 7, max: 7 },
        // Premissas + overrides, MESMA forma usada pela lib de cálculo:
        // { premissas: Premissas, overrides: Overrides }
        { name: 'premissas', type: 'json', required: true, maxSize: 200000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_cenarios_planejamento_user ON cenarios_planejamento (user)',
        'CREATE INDEX idx_cenarios_planejamento_empresa ON cenarios_planejamento (empresa, ano_base)',
        'CREATE INDEX idx_cenarios_planejamento_grupo ON cenarios_planejamento (grupo, ano_base)',
      ],
    })

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('cenarios_planejamento')
      app.delete(col)
    } catch (_) {}
  },
)
