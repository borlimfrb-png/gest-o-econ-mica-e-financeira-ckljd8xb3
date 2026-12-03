/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0125 — Formação de Preço - Transportes.
// Garante os índices únicos por empresa nas coleções de parâmetros e de
// simulações: elas já existiam de uma tentativa anterior (migração 0124
// corrompida na linha 49 — campo `indexes` virou lixo de sintaxe e nunca
// chegou a ser aplicado), então a guarda idempotente da 0124 recriou as
// coleções sem tocar nos índices. Aqui o campo `indexes` é reescrito na
// coleção existente (o PocketBase sincroniza os índices no save).
//
migrate(
  (app) => {
    const par = app.findCollectionByNameOrId('formacao_transporte_parametros')
    par.indexes = [
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_formacao_transporte_parametros_empresa ON formacao_transporte_parametros (empresa)',
    ]
    app.save(par)

    const sim = app.findCollectionByNameOrId('formacao_transporte_simulacoes')
    sim.indexes = [
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_formacao_transporte_simulacoes_empresa ON formacao_transporte_simulacoes (empresa)',
    ]
    app.save(sim)
  },
  (app) => {
    // Revert: volta ao estado anterior (sem índices nessas coleções)
    const par = app.findCollectionByNameOrId('formacao_transporte_parametros')
    par.indexes = []
    app.save(par)

    const sim = app.findCollectionByNameOrId('formacao_transporte_simulacoes')
    sim.indexes = []
    app.save(sim)
  },
)
