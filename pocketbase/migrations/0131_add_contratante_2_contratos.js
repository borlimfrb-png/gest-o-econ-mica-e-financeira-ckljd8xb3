migrate(
  (app) => {
    // Segundo contratante do contrato (28/12/2026): permite que o mesmo contrato
    // seja assinado por dois clientes. Opcional: contratos antigos e contratos de
    // cliente único continuam válidos, com o campo vazio.
    //
    // `contratante` (obrigatório, desde a 0022) segue sendo o primeiro cliente —
    // nada existente muda de significado. `contratante_2` é o segundo.
    const collection = app.findCollectionByNameOrId('contratos')
    const empresas = app.findCollectionByNameOrId('empresas')

    if (!collection.fields.getByName('contratante_2')) {
      collection.fields.add(
        new RelationField({
          name: 'contratante_2',
          required: false,
          collectionId: empresas.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
    }

    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('contratos')
      const field = collection.fields.getByName('contratante_2')
      if (field) {
        collection.fields.removeById(field.id)
        app.save(collection)
      }
    } catch (_) {}
  },
)
