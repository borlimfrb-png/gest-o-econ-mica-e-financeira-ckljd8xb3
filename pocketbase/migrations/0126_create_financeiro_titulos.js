/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0126 — módulo Financeiro (Contas a Pagar / Contas a Receber /
// Fluxo de Caixa).
//
// Coleções:
// - titulos_pagar: títulos a pagar (fornecedor, vencimento, plano de contas, centro)
// - titulos_receber: títulos a receber (cliente, vencimento, plano de contas, centro)
// - baixas_titulos: baixas (pagamentos/recebimentos) totais ou parciais,
//   ligadas ao título; são a FONTE DO FLUXO DE CAIXA
// - lancamentos_caixa: lançamentos manuais de caixa (entrada/saída avulsa)
// - config_saldo_inicial: saldo inicial de caixa por empresa + ano
//
// Regras no padrão do projeto (0116): @request.auth checado, admin vê tudo,
// empresa/financeiro só nas empresas vinculadas (empresa = user.empresa ou
// user.empresas), cliente sem acesso.
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const planoCol = app.findCollectionByNameOrId('plano_contas')
    const centrosCol = app.findCollectionByNameOrId('centros')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && (@request.auth.role = 'admin' || (@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (@request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each) || @request.auth.role = 'admin')"

    function criarColecao(nome, campos, indexes) {
      try {
        app.findCollectionByNameOrId(nome)
        return // já existe: no-op (idempotente)
      } catch (_) {}

      const col = new Collection({
        name: nome,
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        createRule: regraEscrita,
        updateRule: regraEscrita,
        deleteRule: regraEscrita,
        fields: campos,
        indexes: indexes,
      })
      app.save(col)
    }

    function camposComuns(userCascade) {
      return [
        {
          name: 'empresa',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: usersCol.id,
          cascadeDelete: userCascade,
          maxSelect: 1,
        },
      ]
    }

    const autodates = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    // ---- titulos_pagar / titulos_receber (espelhos) -------------------------
    function camposTitulo() {
      return [
        ...camposComuns(false),
        { name: 'parte', type: 'text', required: true, max: 200 },
        { name: 'descricao', type: 'text', required: true, max: 300 },
        { name: 'documento', type: 'text', required: false, max: 100 },
        { name: 'valor', type: 'number', required: false, min: 0 },
        { name: 'data_emissao', type: 'date' },
        { name: 'vencimento', type: 'date', required: true },
        {
          name: 'plano_conta',
          type: 'relation',
          required: true,
          collectionId: planoCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'centro',
          type: 'relation',
          required: false,
          collectionId: centrosCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'forma_pagamento', type: 'text', required: false, max: 100 },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ]
    }

    function indexesTitulo(nome) {
      return [
        `CREATE INDEX idx_${nome}_empresa ON ${nome} (empresa)`,
        `CREATE INDEX idx_${nome}_vencimento ON ${nome} (vencimento)`,
        `CREATE INDEX idx_${nome}_plano_conta ON ${nome} (plano_conta)`,
        `CREATE INDEX idx_${nome}_parte ON ${nome} (parte)`,
      ]
    }

    criarColecao('titulos_pagar', camposTitulo(), indexesTitulo('titulos_pagar'))
    criarColecao('titulos_receber', camposTitulo(), indexesTitulo('titulos_receber'))

    // ---- baixas_titulos -----------------------------------------------------
    // A baixa guarda tipo (pagar/receber) e o id do título em `titulo_id`
    // (text, para evitar relation dupla circular). O valor pago alimenta o
    // Fluxo de Caixa: tipo 'pagar' = saída; 'receber' = entrada.
    criarColecao(
      'baixas_titulos',
      [
        ...camposComuns(true),
        { name: 'titulo_id', type: 'text', required: true, max: 30 },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['pagar', 'receber'],
        },
        { name: 'valor_pago', type: 'number', required: false, min: 0 },
        { name: 'data_pagamento', type: 'date', required: true },
        { name: 'forma', type: 'text', required: false, max: 100 },
        { name: 'observacao', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_baixas_titulo ON baixas_titulos (titulo_id)',
        'CREATE INDEX idx_baixas_tipo ON baixas_titulos (tipo)',
        'CREATE INDEX idx_baixas_data ON baixas_titulos (data_pagamento)',
        'CREATE INDEX idx_baixas_empresa ON baixas_titulos (empresa)',
      ],
    )

    // ---- lancamentos_caixa --------------------------------------------------
    criarColecao(
      'lancamentos_caixa',
      [
        ...camposComuns(false),
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['entrada', 'saida'],
        },
        { name: 'data', type: 'date', required: true },
        { name: 'valor', type: 'number', required: false, min: 0 },
        { name: 'descricao', type: 'text', required: true, max: 300 },
        { name: 'categoria', type: 'text', required: false, max: 100 },
        {
          name: 'centro',
          type: 'relation',
          required: false,
          collectionId: centrosCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_lanc_caixa_empresa ON lancamentos_caixa (empresa)',
        'CREATE INDEX idx_lanc_caixa_data ON lancamentos_caixa (data)',
        'CREATE INDEX idx_lanc_caixa_tipo ON lancamentos_caixa (tipo)',
      ],
    )

    // ---- config_saldo_inicial ----------------------------------------------
    // Saldo inicial de caixa por empresa + ano (o período do Fluxo de Caixa é
    // livre: usamos o saldo do ano-base; o acumulado anterior ao período vem
    // das baixas/lançamentos anteriores a ele).
    criarColecao(
      'config_saldo_inicial',
      [
        ...camposComuns(false),
        { name: 'ano', type: 'number', required: true, onlyInt: true },
        { name: 'saldo_inicial', type: 'number', required: false },
        ...autodates,
      ],
      ['CREATE UNIQUE INDEX idx_saldo_inicial_emp_ano ON config_saldo_inicial (empresa, ano)'],
    )
  },
  (app) => {
    const nomes = [
      'titulos_pagar',
      'titulos_receber',
      'baixas_titulos',
      'lancamentos_caixa',
      'config_saldo_inicial',
    ]
    for (const nome of nomes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {}
    }
  },
)
