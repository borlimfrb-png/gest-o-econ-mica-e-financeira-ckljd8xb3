/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0121 — generaliza `metas_lucro` para os três tipos de meta da
// Análise Geral (Lucro, Faturamento e Fluxo de Caixa):
// 1. adiciona o campo select `tipo` ('lucro' | 'faturamento' | 'fluxo');
// 2. backfill: toda meta já gravada vira tipo='lucro' (a coleção nasceu só
//    para Lucro — nenhum registro é perdido);
// 3. substitui o índice único (empresa, ano) por (empresa, ano, tipo) —
//    declarado na própria coleção (o PocketBase sincroniza os índices no save).
//
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('metas_lucro')

    // 1. Campo `tipo` obrigatório (regra de escrita do cliente sempre envia tipo;
    //    o backfill abaixo cobre os registros antigos).
    if (!col.fields.getByName('tipo')) {
      col.fields.add(
        new SelectField({
          name: 'tipo',
          values: ['lucro', 'faturamento', 'fluxo'],
          maxSelect: 1,
          required: true,
        }),
      )
    }

    // 3. Índices: único por empresa + ano + tipo (o antigo empresa+ano
    //    bloquearia a segunda meta do mesmo ano). IF NOT EXISTS: a migração
    //    é idempotente — rodar de novo sobre um banco já migrado é no-op.
    col.indexes = [
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_lucro_emp_ano_tipo ON metas_lucro (empresa, ano, tipo)',
      'CREATE INDEX IF NOT EXISTS idx_meta_lucro_empresa ON metas_lucro (empresa)',
      'CREATE INDEX IF NOT EXISTS idx_meta_lucro_ano ON metas_lucro (ano)',
    ]

    // Remove o índice único antigo (empresa, ano) — sem tipo ele impede a
    // segunda meta do mesmo ano. O PocketBase também deriva a remoção do diff
    // da coleção; o DROP explícito cobre bancos onde o índice ficou órfão.
    app.db().newQuery('DROP INDEX IF EXISTS idx_meta_lucro_emp_ano').execute()

    app.save(col)

    // 2. Backfill após o save (UPDATE direto no SQLite não passa pelas regras
    //    do PocketBase e é idempotente).
    app
      .db()
      .newQuery("UPDATE metas_lucro SET tipo = 'lucro' WHERE tipo = '' OR tipo IS NULL")
      .execute()
  },
  (app) => {
    const col = app.findCollectionByNameOrId('metas_lucro')
    if (col.fields.getByName('tipo')) col.fields.removeByName('tipo')
    col.indexes = [
      'CREATE UNIQUE INDEX idx_meta_lucro_emp_ano ON metas_lucro (empresa, ano)',
      'CREATE INDEX idx_meta_lucro_empresa ON metas_lucro (empresa)',
      'CREATE INDEX idx_meta_lucro_ano ON metas_lucro (ano)',
    ]
    app.save(col)
  },
)
