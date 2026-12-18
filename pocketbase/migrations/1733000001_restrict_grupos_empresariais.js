/// <reference path="../pb_data/types.d.ts" />

// Restringe list/view de grupos_empresariais: cada cliente vê apenas grupos
// vinculados às suas próprias empresas; admin continua vendo todos.
migrate(
  (app) => {
    const regraGrupos =
      '@request.auth.role = "admin" || @request.auth.empresas.id ?= empresas || @request.auth.empresas ?= empresas || @request.auth.empresa ?= empresas'
    const gruposCol = app.findCollectionByNameOrId('grupos_empresariais')
    gruposCol.listRule = regraGrupos
    gruposCol.viewRule = regraGrupos
    app.save(gruposCol)
  },
  (app) => {
    const gruposCol = app.findCollectionByNameOrId('grupos_empresariais')
    gruposCol.listRule = '@request.auth.id != ""'
    gruposCol.viewRule = '@request.auth.id != ""'
    app.save(gruposCol)
  },
)
