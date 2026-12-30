// Correção do gargalo de carga da base de CNPJ (30/12/2026).
//
// PROBLEMA MEDIDO
// A carga de empresas ficou quadrática: um lote de 20.000 linhas com 5,4 milhões
// de registros na tabela levava 45 a 59 segundos. O índice único existente era
// sobre `cnpj_basico`, um campo TEXTO de 8 dígitos, e o SQLite não o aproveitava
// na verificação de conflito do `INSERT OR IGNORE` — cada linha do lote varria a
// tabela. Carregar São Paulo inteiro levaria ~8 horas.
//
// CORREÇÃO
// Guardar o CNPJ básico também como NÚMERO (`basico_num`) e mover o índice único
// para essa coluna: comparação de inteiro em índice B-tree é logarítmica.
// O campo texto `cnpj_basico` continua existindo (é o que a tela exibe e o que
// preserva os zeros à esquerda).
//
// DEDUPLICAÇÃO ANTES DO ÍNDICE
// A tabela acumulou pares repetidos durante as cargas de teste, feitas quando o
// índice ainda era outro. Antes de criar o índice único é preciso limpar: fica o
// registro de cada CNPJ básico com a razão social mais completa (a mais longa),
// que é a informação útil; os demais são descartados. Sem esse passo o CREATE
// INDEX falha com "UNIQUE constraint failed".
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
    app
      .db()
      .newQuery(
        'UPDATE cnpj_empresas SET basico_num = CAST(cnpj_basico AS INTEGER) WHERE basico_num IS NULL',
      )
      .execute()

    // 3. Remove repetidos: mantém, por CNPJ básico, o registro de razão social
    //    mais longa (a mais informativa). Registros sem básico válido saem.
    app
      .db()
      .newQuery(
        'DELETE FROM cnpj_empresas WHERE basico_num IS NULL OR basico_num = 0 OR rowid NOT IN (' +
          'SELECT rowid FROM (SELECT rowid, ROW_NUMBER() OVER (PARTITION BY basico_num ORDER BY LENGTH(razao_social) DESC, rowid ASC) AS n FROM cnpj_empresas WHERE basico_num IS NOT NULL) WHERE n = 1)',
      )
      .execute()

    // 4. Troca o índice: sai o do texto, entra o do número.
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
