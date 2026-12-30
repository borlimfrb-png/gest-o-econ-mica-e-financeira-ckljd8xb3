// Correção do gargalo de carga da base de CNPJ (30/12/2026).
//
// PROBLEMA MEDIDO
// A carga de empresas ficou quadrática: um lote de 20.000 linhas com 5,4 milhões
// de registros na tabela levava 45 a 59 segundos. O índice único existente era
// sobre `cnpj_basico`, um campo TEXTO de 8 dígitos, e o SQLite não o aproveitava
// na verificação de conflito do `INSERT OR IGNORE` — cada linha do lote varria a
// tabela. Com isso, carregar São Paulo inteiro levaria ~8 horas.
//
// CORREÇÃO
// Guardar o CNPJ básico também como NÚMERO (`basico_num`) e mover o índice único
// para essa coluna. Comparação de inteiro em índice B-tree é logarítmica e o
// `INSERT OR IGNORE` passa a detectar o conflito pelo índice, como esperado.
// O campo texto `cnpj_basico` continua existindo (é o que a tela exibe e o que
// preserva os zeros à esquerda).
//
// O índice único antigo sobre o campo texto é REMOVIDO: manter os dois faria o
// INSERT conferir a coluna lenta de qualquer jeito, sem ganho.
//
// A carga dos registros já existentes (`basico_num`) é feita aqui mesmo, numa
// única instrução, antes de criar o índice.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('cnpj_empresas')

    // 1. Campo numérico (aditivo: não mexe no texto que já está lá).
    let tem = false
    try {
      tem = !!col.fields.getByName('basico_num')
    } catch (_) {
      tem = false
    }
    if (!tem) {
      col.fields.add(
        new NumberField({ name: 'basico_num', required: false, onlyInt: true, min: 0 }),
      )
    }
    app.save(col)

    // 2. Preenche o numérico a partir do texto existente.
    $app
      .db()
      .newQuery(
        'UPDATE cnpj_empresas SET basico_num = CAST(cnpj_basico AS INTEGER) WHERE basico_num IS NULL',
      )
      .execute()

    // 3. Troca o índice: sai o do texto, entra o do número.
    const col2 = app.findCollectionByNameOrId('cnpj_empresas')
    col2.indexes = [
      'CREATE UNIQUE INDEX idx_cnpj_empresas_basico_num ON cnpj_empresas (basico_num)',
    ]
    app.save(col2)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('cnpj_empresas')
    col.indexes = ['CREATE UNIQUE INDEX idx_cnpj_empresas_basico ON cnpj_empresas (cnpj_basico)']
    app.save(col)
  },
)
