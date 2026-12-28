migrate(
  (app) => {
    // Correção da migração anterior: ao liberar o contrato para o SEGUNDO
    // contratante, o updateRule e o deleteRule também ficaram abertos para ele.
    // Isso estava errado — o segundo cliente pode VER o contrato em que figura,
    // mas não deve poder alterá-lo nem apagá-lo: o contrato é da consultoria e a
    // responsabilidade de gestão é do contratante principal.
    //
    // Fica assim:
    //   list/view  -> contratante OU contratante_2 (os dois enxergam)
    //   update/del -> só contratante (o principal, quem contrata a gestão)
    //   create     -> só na própria empresa
    const collection = app.findCollectionByNameOrId('contratos')

    const leitura =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && (contratante = @request.auth.empresa || contratante_2 = @request.auth.empresa)))"

    const gestao =
      "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && contratante = @request.auth.empresa))"

    collection.listRule = leitura
    collection.viewRule = leitura
    collection.updateRule = gestao
    collection.deleteRule = gestao

    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('contratos')
      const base =
        "@request.auth.id != '' && (@request.auth.role = 'admin' || ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro' || @request.auth.role = 'comercial') && (contratante = @request.auth.empresa || contratante_2 = @request.auth.empresa)))"
      collection.listRule = base
      collection.viewRule = base
      collection.updateRule = base
      collection.deleteRule = base
      app.save(collection)
    } catch (_) {}
  },
)
