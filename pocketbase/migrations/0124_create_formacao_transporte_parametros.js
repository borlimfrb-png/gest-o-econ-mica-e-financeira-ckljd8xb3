/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0124 — Formação de Preço - Transportes.
// Cria `formacao_transporte_parametros` (parâmetros tributários/financeiros, 1
// registro por empresa) e `formacao_transporte_simulacoes` (estado do
// simulador, 1 registro por empresa). Idempotente — cada coleção é criada só
// se ainda não existir. Regras idênticas às da 0123.
migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const empresasCol = app.findCollectionByNameOrId('empresas')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.auth.role = 'financeiro' || empresa = @request.auth.empresa)"
    const regraEscritaRegistro =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || empresa = @request.auth.empresa)"
    const regraCriacao =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.body.empresa = @request.auth.empresa)"

    const camposComuns = [
      {
        name: 'usuario',
        type: 'relation',
        required: false,
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      },
      {
        name: 'empresa',
        type: 'relation',
        required: true,
        collectionId: empresasCol.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
    ]

    // ---------------- Parâmetros (1 registro por empresa) ----------------
    let parametrosExiste = true
    try {
      app.findCollectionByNameOrId('formacao_transporte_parametros')
    } catch (_) {
      parametrosExiste = false
    }
    if (!parametrosExiste) {
      const parametros = new Collection({
        name: 'formacao_transporte_parametros',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraCriacao,
        updateRule: regraEscritaRegistro,
        deleteRule: regraEscritaRegistro,
        fields: [
          ...camposComuns,
          { name: 'percentual_margem', type: 'number' },
          { name: 'prazo_recebimento_dias', type: 'number', onlyInt: true },
          { name: 'taxa_juros_mensal', type: 'number' },
          { name: 'simples_aliquota_efetiva', type: 'number' },
          { name: 'icms_debito', type: 'number' },
          { name: 'icms_credito', type: 'number' },
          { name: 'pis_cofins_presumido', type: 'number' },
          { name: 'pis_cofins_real', type: 'number' },
          { name: 'irpj_csll', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [],
      })
      app.save(parametros)
    }

    // ---------------- Simulação persistida (1 registro por empresa) ----------------
    let simulacoesExiste = true
    try {
      app.findCollectionByNameOrId('formacao_transporte_simulacoes')
    } catch (_) {
      simulacoesExiste = false
    }
    if (!simulacoesExiste) {
      const simulacoes = new Collection({
        name: 'formacao_transporte_simulacoes',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraCriacao,
        updateRule: regraEscritaRegistro,
        deleteRule: regraEscritaRegistro,
        fields: [
          ...camposComuns,
          { name: 'veiculo_selecionado', type: 'text' },
          { name: 'percentual_margem', type: 'number' },
          { name: 'prazo_recebimento_dias', type: 'number', onlyInt: true },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [],
      })
      app.save(simulacoes)
    }
  },
  (app) => {
    // Revert: remove as coleções criadas por esta migração
    try {
      const sim = app.findCollectionByNameOrId('formacao_transporte_simulacoes')
      app.delete(sim)
    } catch (_) {
      // não existe — nada a fazer
    }
    try {
      const par = app.findCollectionByNameOrId('formacao_transporte_parametros')
      app.delete(par)
    } catch (_) {
      // não existe — nada a fazer
    }
  },
)
