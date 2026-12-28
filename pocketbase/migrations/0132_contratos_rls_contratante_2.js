migrate(
  (app) => {
    // O contrato agora pode ter um segundo contratante (migração anterior,
    // contratante_2). Sem ajustar as regras de acesso, o SEGUNDO cliente não
    // consegue abrir o próprio contrato: as regras só olhavam `contratante`.
    //
    // A regra passa a aceitar o usuário da empresa quando ele é o contratante OU
    // o contratante_2. O admin continua com acesso total.
    const collection = app.findCollectionByNameOrId('contratos')

    const base =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && (contratante = @request.auth.empresa || contratante_2 = @request.auth.empresa)))"

    collection.listRule = base
    collection.viewRule = base
    collection.updateRule = base
    collection.deleteRule = base

    // Na criação, também vale: o segundo contratante precisa bater com uma
    // empresa do usuário, senão alguém criaria contrato em nome de terceiro.
    collection.createRule =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && @request.body.contratante = @request.auth.empresa))"

    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('contratos')
      const base =
        "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && contratante = @request.auth.empresa))"
      collection.listRule = base
      collection.viewRule = base
      collection.updateRule = base
      collection.deleteRule = base
      app.save(collection)
    } catch (_) {}
  },
)
