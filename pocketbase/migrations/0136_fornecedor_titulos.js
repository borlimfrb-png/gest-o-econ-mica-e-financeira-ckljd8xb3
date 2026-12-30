/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0136 — vínculo do título com o fornecedor cadastrado
//
// O título sempre guardou o nome do fornecedor em `parte` (texto livre), porque
// o boleto não traz esse dado. Com a importação de XML da NF-e e o cadastro de
// fornecedor na própria tela do Contas a Pagar, o título passa a apontar também
// para o registro em `fornecedores` — o mesmo fornecedor não é digitado duas
// vezes com nome diferente e o CNPJ fica disponível para conciliação.
//
// A relation é OPCIONAL e NÃO substitui `parte`: título antigo continua válido
// com o nome em texto e `parte` segue obrigatório (é o que sai no relatório).
//
// As regras de acesso das coleções NÃO mudam: o vínculo novo não amplia quem vê
// o título (continua valendo a empresa do título).
//
// Mesmo padrão da migração 1733000007 (campo opcional + índice simples).
migrate(
  (app) => {
    const fornecedoresCol = app.findCollectionByNameOrId('fornecedores')

    function adicionarFornecedor(nomeColecao) {
      const col = app.findCollectionByNameOrId(nomeColecao)
      if (col.fields.getByName('fornecedor')) return // já existe: no-op
      col.fields.add(
        new RelationField({
          name: 'fornecedor',
          required: false,
          collectionId: fornecedoresCol.id,
          cascadeDelete: false,
          minSelect: 0,
          maxSelect: 1,
        }),
      )
      col.addIndex(`idx_${nomeColecao}_fornecedor`, false, 'fornecedor', '')
      app.save(col)
    }

    adicionarFornecedor('titulos_pagar')
    adicionarFornecedor('titulos_receber')
  },
  (app) => {
    for (const nome of ['titulos_pagar', 'titulos_receber']) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        if (col.fields.getByName('fornecedor')) {
          col.fields.removeByName('fornecedor')
        }
        try {
          col.removeIndex(`idx_${nome}_fornecedor`)
        } catch (_) {}
        app.save(col)
      } catch (_) {}
    }
  },
)
