migrate(
  (app) => {
    // Campos de rescisão contratual (28/12/2026).
    //
    // A cláusula quinta manda encerrar com aviso prévio de 30 dias, sem multa e
    // sem cobrar as mensalidades remanescentes. Para o financeiro conseguir
    // mostrar "contrato encerrado", o contrato precisa guardar quando foi avisado,
    // quando passou a valer o encerramento, por quê, e o resumo do que foi
    // cancelado nos títulos a receber.
    const collection = app.findCollectionByNameOrId('contratos')

    if (!collection.fields.getByName('status')) {
      collection.fields.add(
        new SelectField({
          name: 'status',
          required: false,
          maxSelect: 1,
          values: ['Vigente', 'Encerrado', 'Renovado'],
        }),
      )
    }

    if (!collection.fields.getByName('data_rescisao_aviso')) {
      collection.fields.add(new DateField({ name: 'data_rescisao_aviso', required: false }))
    }

    if (!collection.fields.getByName('data_encerramento')) {
      collection.fields.add(new DateField({ name: 'data_encerramento', required: false }))
    }

    if (!collection.fields.getByName('motivo_rescisao')) {
      collection.fields.add(new TextField({ name: 'motivo_rescisao', required: false, max: 1000 }))
    }

    if (!collection.fields.getByName('resumo_rescisao')) {
      collection.fields.add(new TextField({ name: 'resumo_rescisao', required: false, max: 4000 }))
    }

    app.save(collection)
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('contratos')
      for (const nome of [
        'status',
        'data_rescisao_aviso',
        'data_encerramento',
        'motivo_rescisao',
        'resumo_rescisao',
      ]) {
        const field = collection.fields.getByName(nome)
        if (field) collection.fields.removeById(field.id)
      }
      app.save(collection)
    } catch (_) {}
  },
)
