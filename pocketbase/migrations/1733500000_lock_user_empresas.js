/// <reference path="../pb_data/types.d.ts" />

// Correção de autorização:
// 1) O dono do cadastro não pode mais alterar empresas/grupos_empresariais via API.
// 2) grupos_empresariais passa a ser acessível apenas pelo admin ou pelo dono do registro.
migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('users')
    usersCol.updateRule =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || (id = @request.auth.id && @request.body.role:isset = false && @request.body.empresa:isset = false && @request.body.ativo:isset = false && @request.body.empresas:isset = false && @request.body.grupos_empresariais:isset = false))"
    app.save(usersCol)

    const gruposCol = app.findCollectionByNameOrId('grupos_empresariais')
    gruposCol.listRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    gruposCol.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    gruposCol.createRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    gruposCol.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    gruposCol.deleteRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || user = @request.auth.id)'
    app.save(gruposCol)
  },
  (app) => {
    const usersCol = app.findCollectionByNameOrId('users')
    usersCol.updateRule =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || (id = @request.auth.id && @request.body.role:isset = false && @request.body.empresa:isset = false && @request.body.ativo:isset = false))"
    app.save(usersCol)

    const gruposCol = app.findCollectionByNameOrId('grupos_empresariais')
    gruposCol.listRule = '@request.auth.id != ""'
    gruposCol.viewRule = '@request.auth.id != ""'
    gruposCol.createRule = '@request.auth.id != "" && @request.auth.role != "cliente"'
    gruposCol.updateRule = '@request.auth.id != "" && @request.auth.role != "cliente"'
    gruposCol.deleteRule = '@request.auth.id != "" && @request.auth.role != "cliente"'
    app.save(gruposCol)
  },
)
