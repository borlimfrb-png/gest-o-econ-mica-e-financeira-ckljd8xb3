/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0123 — Formação de Preço - Transportes.
// Cria a coleção `veiculos_transporte` (idempotente — se já existir, no-op):
// cadastro de veículos por empresa para a calculadora do preço do quilômetro.
// Regras: perfis internos leem/escrevem (admin enxerga tudo, demais só a própria
// empresa); perfil cliente sem acesso a nenhuma operação.
migrate(
  (app) => {
    if (app.hasTable('veiculos_transporte')) {
      try {
        app.findCollectionByNameOrId('veiculos_transporte')
        return // já existe — nada a fazer
      } catch (_) {
        // tabela existe sem coleção registrada: segue para criar a coleção
      }
    } else {
      try {
        app.findCollectionByNameOrId('veiculos_transporte')
        return // coleção já registrada — nada a fazer
      } catch (_) {
        // nem tabela nem coleção: cria abaixo
      }
    }

    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const empresasCol = app.findCollectionByNameOrId('empresas')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.auth.role = 'financeiro' || empresa = @request.auth.empresa)"
    const regraEscritaRegistro =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || empresa = @request.auth.empresa)"
    const regraCriacao =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || @request.body.empresa = @request.auth.empresa)"

    const veiculos = new Collection({
      name: 'veiculos_transporte',
      type: 'base',
      listRule: regraLeitura,
      viewRule: regraLeitura,
      createRule: regraCriacao,
      updateRule: regraEscritaRegistro,
      deleteRule: regraEscritaRegistro,
      fields: [
        {
          name: 'usuario',
          type: 'relation',
          required: false,
          collectionId: usersCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'empresa',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'placa', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          maxSelect: 1,
          values: ['Caminhão', 'Carreta', 'Van', 'Carro', 'Outro'],
        },
        { name: 'descricao', type: 'text' },
        // Custos fixos mensais (R$)
        { name: 'custo_depreciacao', type: 'number' },
        { name: 'custo_seguro', type: 'number' },
        { name: 'custo_licenciamento_ipva', type: 'number' },
        { name: 'custo_salario_motorista', type: 'number' },
        { name: 'custo_manutencao_fixa', type: 'number' },
        { name: 'custo_rastreamento', type: 'number' },
        { name: 'custo_outros_fixos', type: 'number' },
        // Custos variáveis
        { name: 'consumo_km_l', type: 'number' },
        { name: 'preco_combustivel', type: 'number' },
        { name: 'custo_pneus_km', type: 'number' },
        { name: 'custo_manutencao_km', type: 'number' },
        // Operação
        { name: 'km_mensal', type: 'number' },
        { name: 'dias_operacionais', type: 'number', onlyInt: true },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_veiculos_transporte_empresa ON veiculos_transporte (empresa)'],
    })
    app.save(veiculos)
  },
  (app) => {
    // Revert: remove a coleção se existir
    try {
      const col = app.findCollectionByNameOrId('veiculos_transporte')
      app.delete(col)
    } catch (_) {
      // não existe — nada a fazer
    }
  },
)
