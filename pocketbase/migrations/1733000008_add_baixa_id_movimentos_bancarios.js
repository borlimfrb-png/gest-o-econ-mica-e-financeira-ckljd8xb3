/// <reference path="../pb_data/types.d.ts" />
//
// Migração 1733000008 — Conciliação automática do fluxo de caixa.
//
// movimentos_bancarios ganha o campo text opcional `baixa_id`: é o vínculo
// do movimento bancário gerado automaticamente pela baixa de um título
// (pagar/receber) com o registro de baixas_titulos que o gerou.
//
// Uso:
// - idempotência: o hook da baixa consulta por baixa_id antes de criar —
//   se já existe movimento para aquela baixa, não duplica;
// - estorno: ao excluir a baixa, o hook encontra o movimento pelo baixa_id
//   e o remove (saldo da conta volta ao valor anterior).
//
// Texto (não relation), igual a titulo_id/transferencia_id: evita dependência
// circular e cascade involuntário. Idempotente e sem expressão SQL manual no
// índice (padrão da 1733000007 — CREATE INDEX com expressão quebrou o deploy
// da rodada 0.0.599).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('movimentos_bancarios')
    if (!col.fields.getByName('baixa_id')) {
      col.fields.add(new TextField({ name: 'baixa_id', required: false, max: 30 }))
      col.addIndex('idx_mov_bancarios_baixa_id', false, 'baixa_id', '')
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('movimentos_bancarios')
      if (col.fields.getByName('baixa_id')) {
        col.fields.removeByName('baixa_id')
      }
      try {
        col.removeIndex('idx_mov_bancarios_baixa_id')
      } catch (_) {}
      app.save(col)
    } catch (_) {}
  },
)
