// Remove a coluna `basico_num` e o índice dela, resíduos da migration 0139.
//
// O QUE ACONTECEU: a 0139 tentou mover o índice único de `cnpj_basico` (texto)
// para `basico_num` (inteiro) para acelerar a carga. Ela criou o campo e travou
// ao deduplicar 5,4 milhões de linhas, sendo removida do repositório — mas o
// CAMPO e o ÍNDICE já existiam no banco.
//
// POR QUE ISSO QUEBRAVA A CARGA: a carga em massa insere por SQL e não preenche
// `basico_num`, então:
//   - as linhas gravadas ficavam com basico_num = NULL;
//   - ao regravar pelo ORM um básico que já tinha OUTRO registro com
//     `basico_num` preenchido, o banco recusava com
//     "basico_num: Value must be unique" — a razão social "desaparecia" mesmo
//     com a rota respondendo sucesso.
//
// DETALHE QUE FEZ A PRIMEIRA TENTATIVA FALHAR: apagar o campo sem apagar o
// índice deixa o CREATE INDEX apontando para coluna inexistente
// ("no such column: basico_num"). Por isso os `indexes` são redefinidos na
// mesma gravação, ficando só o índice único de `cnpj_basico`.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('cnpj_empresas')

    try {
      if (col.fields.getByName('basico_num')) {
        col.fields.removeByName('basico_num')
      }
    } catch (_) {}

    // Redefine a lista inteira: sai o índice da coluna removida, fica o do texto.
    col.indexes = ['CREATE UNIQUE INDEX idx_cnpj_empresas_basico ON cnpj_empresas (cnpj_basico)']
    app.save(col)
  },
  (app) => {
    // Sem volta: o campo era resíduo de uma tentativa abandonada.
  },
)
