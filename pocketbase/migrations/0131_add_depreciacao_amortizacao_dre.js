/// <reference path="../pb_data/types.d.ts" />

// Adiciona `depreciacao_amortizacao` à coleção `dre`.
//
// Por que: o EBITDA de verdade é EBIT + depreciação + amortização + exaustão.
// Até agora a coleção `dre` só tinha as rubricas de resultado (receita,
// custos, despesas operacionais, financeiras, IR), sem nenhum campo para a
// D&A. Sem ele, `calcularDre` devolvia EBITDA = EBIT e três telas de decisão
// (Z-Score de Altman, cobertura de juros, Dívida Líquida/EBITDA) tratavam o
// mesmo número por dois nomes diferentes.
//
// O campo é opcional e nasce em 0: nenhum cálculo quebra se ele ficar vazio —
// o sistema apenas sinaliza `ebitdaCompleto: false` e mostra que o EBITDA está
// igual ao EBIT por ausência de D&A no período. Quando o valor é informado
// (importação do balancete, ajuste manual ou preenchimento pelo recálculo), o
// EBITDA passa a ser apurado de verdade.
//
// Idempotente: só adiciona se o campo ainda não existir, para que a migração
// possa ser reaplicada sem erro em cópia/restauração do projeto.

migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('dre')
    if (!colecao) {
      console.log('[0131] Coleção `dre` não encontrada — migração ignorada.')
      return
    }

    try {
      colecao.fields.getByName('depreciacao_amortizacao')
      console.log('[0131] Campo `depreciacao_amortizacao` já existe — nada a fazer.')
      return
    } catch (_) {
      // não existe: segue para criar
    }

    colecao.fields.add(
      new NumberField({
        name: 'depreciacao_amortizacao',
        required: false,
        min: 0,
      }),
    )

    app.save(colecao)
    console.log('[0131] Campo `depreciacao_amortizacao` criado em `dre` (opcional, padrão 0).')
  },
  (app) => {
    // Rollback: remove apenas o campo, preservando todos os dados das demais rubricas.
    try {
      const colecao = app.findCollectionByNameOrId('dre')
      if (!colecao) return
      colecao.fields.removeByName('depreciacao_amortizacao')
      app.save(colecao)
      console.log('[0131] Rollback: campo `depreciacao_amortizacao` removido de `dre`.')
    } catch (err) {
      console.log('[0131] Rollback: campo já ausente ou coleção indisponível.', err)
    }
  },
)
