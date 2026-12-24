/// <reference path="../pb_data/types.d.ts" />
//
// Migração 1733000007 — vínculo do título financeiro à conta bancária
// (Contas a Pagar / Contas a Receber).
//
// - titulos_pagar/titulos_receber: campo opcional `conta_bancaria` (relation
//   contas_bancarias), pré-preenchido pelo leitor de boletos com a conta do
//   banco emissor (código FEBRABAN nos 3 primeiros dígitos da linha
//   digitável/barcode).
// - baixas_titulos: campo opcional `conta_bancaria` idem, herdado do título
//   na hora da baixa — é o que alimenta a conciliação no Controle Bancário.
//
// Vínculo é OPCIONAL: nunca bloqueia o salvamento. Idempotente (detecta se o
// campo já existe antes de criar). Índice simples de campo único (padrão da
// migração 0011) — sem expressões SQL manuais.
migrate(
  (app) => {
    const contasBancariasCol = app.findCollectionByNameOrId('contas_bancarias')

    function adicionarContaBancaria(nomeColecao) {
      const col = app.findCollectionByNameOrId(nomeColecao)
      if (col.fields.getByName('conta_bancaria')) return // já existe: no-op
      col.fields.add(
        new RelationField({
          name: 'conta_bancaria',
          required: false,
          collectionId: contasBancariasCol.id,
          cascadeDelete: false,
          minSelect: 0,
          maxSelect: 1,
        }),
      )
      col.addIndex(`idx_${nomeColecao}_conta_bancaria`, false, 'conta_bancaria', '')
      app.save(col)
    }

    adicionarContaBancaria('titulos_pagar')
    adicionarContaBancaria('titulos_receber')
    adicionarContaBancaria('baixas_titulos')
  },
  (app) => {
    for (const nome of ['titulos_pagar', 'titulos_receber', 'baixas_titulos']) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        const f = col.fields.getByName('conta_bancaria')
        if (f) {
          col.fields.removeByName('conta_bancaria')
        }
        try {
          col.removeIndex(`idx_${nome}_conta_bancaria`)
        } catch (_) {}
        app.save(col)
      } catch (_) {}
    }
  },
)
