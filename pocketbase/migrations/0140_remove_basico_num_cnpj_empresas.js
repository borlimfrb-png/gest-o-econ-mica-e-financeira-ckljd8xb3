// Remove a coluna `basico_num` que sobrou da migration 0139 (30/12/2026).
//
// O QUE ACONTECEU: a 0139 tentou mover o índice único de `cnpj_basico` (texto)
// para `basico_num` (inteiro) para acelerar a carga. Ela criou o campo e travou
// ao deduplicar 5,4 milhões de linhas, sendo removida do repositório — mas o
// CAMPO já havia sido criado no banco, com índice UNIQUE.
//
// POR QUE ISSO QUEBRAVA A CARGA: a carga em massa insere por SQL e não preenche
// `basico_num`. Com isso:
//   - as linhas gravadas ficavam com basico_num = NULL;
//   - ao regravar pelo ORM um básico que já tinha OUTRO registro com o mesmo
//     `basico_num` preenchido, o banco recusava com
//     "basico_num: Value must be unique" — e a razão social "desaparecia"
//     mesmo com a rota respondendo sucesso.
//
// A solução definitiva é remover o campo: a aceleração que ele traria não vale o
// risco, e a carga já roda em velocidade aceitável com o índice de texto.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('cnpj_empresas')
    try {
      if (col.fields.getByName('basico_num')) {
        col.fields.removeByName('basico_num')
      }
    } catch (_) {}
    app.save(col)
  },
  (app) => {
    // Sem volta: o campo era um resíduo de tentativa abandonada.
  },
)
