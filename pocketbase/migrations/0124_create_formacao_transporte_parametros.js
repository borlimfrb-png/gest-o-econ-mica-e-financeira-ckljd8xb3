/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0124 — Formação de Preço - Transportes: parâmetros e simulações.
// Idempotente (no-op se a coleção já existir).
migrate(
  (app) => {
    const criar = (nome) => {
      try {
        app.findCollectionByNameOrId(nome)
        return // já existe
      } catch (_) {
        // cria abaixo
      }
      const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
      const empresasCol = app.findCollectionByNameOrId('empresas')
      const regraLeitura =
        "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.auth.role = 'financeiro' || empresa = @request.auth.empresa)"
      const regraEscrita =
        "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || empresa = @request.auth.empresa)"
      const regraCriacao =
        "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.body.empresa = @request.auth.empresa)"

      const col = new Collection({
        name: nome,
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraCriacao,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: [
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
        ],
        indexes: [ + nome +  + nome + ],
      })
      app.save(col)
    }

    criar('formacao_transporte_parametros')
    criar('formacao_transporte_simulacoes')

    // Campos das duas coleções (iguais nos dois registros de 1-linha por empresa)
    const camposComuns = (col) => {
      const tem = (n) => col.fields && col.fields.some((f) => f.name === n)
      const addNum = (n) => {
        if (!tem(n)) col.fields.push({ name: n, type: 'number' })
      }
      addNum('percentual_margem')
      addNum('prazo_recebimento_dias')
      return col
    }

    try {
      const p = app.findCollectionByNameOrId('formacao_transporte_parametros')
      const tem = (n) => p.fields.some((f) => f.name === n)
      const addNum = (n) => {
        if (!tem(n)) p.fields.push({ name: n, type: 'number' })
      }
      camposComuns(p)
      addNum('taxa_juros_mensal')
      addNum('simples_aliquota_efetiva')
      addNum('icms_debito')
      addNum('icms_credito')
      addNum('pis_cofins_presumido')
      addNum('pis_cofins_real')
      addNum('irpj_csll')
      app.save(p)
    } catch (_) {
      // coleção não existe — nada a fazer
    }

    try {
      const s = app.findCollectionByNameOrId('formacao_transporte_simulacoes')
      if (!s.fields.some((f) => f.name === 'veiculo_selecionado')) {
        s.fields.push({ name: 'veiculo_selecionado', type: 'text' })
      }
      app.save(camposComuns(s))
    } catch (_) {
      // coleção não existe — nada a fazer
    }
  },
  (app) => {
    ;['formacao_transporte_parametros', 'formacao_transporte_simulacoes'].forEach((nome) => {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {
        // não existe — nada a fazer
      }
    })
  },
)
