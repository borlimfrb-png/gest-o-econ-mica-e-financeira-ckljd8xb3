/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0130 — ligação entre o Estoque de Produtos (Gestão Financeira), o
// cadastro de Produtos da Formação de Preço e os itens do Pedido de Compra.
//
// Os dois cadastros de produto continuam existindo e independentes:
//
// - produtos            → Formação de Preço (custo, preço de venda, margem,
//                         ficha técnica). Não é tocado aqui.
// - estoque_produtos    → Estoque (NCM, saldo por movimentos, entradas de nota)
//
// O vínculo é guardado em estoque_produtos.produto_preco (relation → produtos),
// fonte única da verdade: a tela de Formação de Preço descobre o produto de
// estoque correspondente filtrando por esse campo, sem um segundo campo
// sincronizado nos dois lados.
//
// pedidos_compra_itens.produto permite escolher o produto do catálogo na hora
// de montar o pedido, em vez de digitar a descrição solta.
migrate(
  (app) => {
    const produtosPreco = app.findCollectionByNameOrId('produtos')
    const estoqueProdutos = app.findCollectionByNameOrId('estoque_produtos')

    // ---- estoque_produtos.produto_preco -----------------------------------
    if (!estoqueProdutos.fields.getByName('produto_preco')) {
      estoqueProdutos.fields.add(
        new RelationField({
          name: 'produto_preco',
          collectionId: produtosPreco.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
    } else {
      // Campo já existe (reexecução): garante a opcionalidade.
      const campo = estoqueProdutos.fields.getByName('produto_preco')
      campo.required = false
      campo.cascadeDelete = false
    }

    const jaTemIndice = estoqueProdutos.indexes.some((i) =>
      String(i).includes('idx_estoque_produto_preco'),
    )
    if (!jaTemIndice) {
      estoqueProdutos.indexes = estoqueProdutos.indexes.concat([
        'CREATE INDEX idx_estoque_produto_preco ON estoque_produtos (produto_preco)',
      ])
    }

    app.save(estoqueProdutos)

    // ---- pedidos_compra_itens.produto -------------------------------------
    const itensCol = app.findCollectionByNameOrId('pedidos_compra_itens')
    if (!itensCol.fields.getByName('produto')) {
      itensCol.fields.add(
        new RelationField({
          name: 'produto',
          collectionId: estoqueProdutos.id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
    }

    const jaTemIndiceItem = itensCol.indexes.some((i) =>
      String(i).includes('idx_pedidos_itens_produto'),
    )
    if (!jaTemIndiceItem) {
      itensCol.indexes = itensCol.indexes.concat([
        'CREATE INDEX idx_pedidos_itens_produto ON pedidos_compra_itens (produto)',
      ])
    }

    app.save(itensCol)
  },
  (app) => {
    const estoqueProdutos = app.findCollectionByNameOrId('estoque_produtos')
    try {
      estoqueProdutos.fields.removeByName('produto_preco')
    } catch (_) {}
    estoqueProdutos.indexes = estoqueProdutos.indexes.filter(
      (i) => !String(i).includes('idx_estoque_produto_preco'),
    )
    app.save(estoqueProdutos)

    const itensCol = app.findCollectionByNameOrId('pedidos_compra_itens')
    try {
      itensCol.fields.removeByName('produto')
    } catch (_) {}
    itensCol.indexes = itensCol.indexes.filter(
      (i) => !String(i).includes('idx_pedidos_itens_produto'),
    )
    app.save(itensCol)
  },
)
