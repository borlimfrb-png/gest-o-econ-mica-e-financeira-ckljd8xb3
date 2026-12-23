/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0128 — Módulo Controle Bancário (subitem do menu Financeiro).
//
// Coleções:
// - contas_bancarias: contas de banco da empresa (banco, agência, conta,
//   apelido, cor de identificação visual, saldo inicial, ativo).
// - movimentos_bancarios: movimentos de cada conta (depósito, retirada,
//   transferência), com conta do Plano de Contas, centro de custo, estado de
//   conciliação e vínculo opcional com um título do Financeiro. Transferência
//   gera DOIS registros (saída na origem + entrada no destino) linkados por
//   transferencia_id.
//
// Regras no padrão do projeto (0126): admin vê tudo; empresa/financeiro só
// nas empresas vinculadas; cliente/comercial sem acesso.
migrate(
  (app) => {
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const planoCol = app.findCollectionByNameOrId('plano_contas')
    const centrosCol = app.findCollectionByNameOrId('centros')

    const regraLeitura =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && @request.auth.role != 'comercial' && (@request.auth.role = 'admin' || (@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each))"
    const regraEscrita =
      "@request.auth.id != '' && @request.auth.role != 'cliente' && @request.auth.role != 'comercial' && ((@request.auth.role = 'empresa' || @request.auth.role = 'financeiro') && (@request.body.empresa = @request.auth.empresa || @request.body.empresa ?= @request.auth.empresas:each || empresa = @request.auth.empresa || empresa ?= @request.auth.empresas:each) || @request.auth.role = 'admin')"

    function criarColecao(nome, campos, indexes) {
      try {
        return app.findCollectionByNameOrId(nome) // já existe: devolve (idempotente)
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
      return col
    }

    const autodates = [
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]

    const camposComuns = [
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
        required: false,
        collectionId: usersCol.id,
        cascadeDelete: false,
        maxSelect: 1,
      },
    ]

    // ---- contas_bancarias ---------------------------------------------------
    // Criada primeiro: movimentos referenciam a conta bancária.
    const contasBancariasCol = criarColecao(
      'contas_bancarias',
      [
        ...camposComuns,
        { name: 'banco', type: 'text', required: true, max: 120 },
        { name: 'agencia', type: 'text', required: false, max: 30 },
        { name: 'conta', type: 'text', required: false, max: 40 },
        { name: 'apelido', type: 'text', required: false, max: 120 },
        // Cor de identificação visual do card (classe Tailwind ou hex — a tela
        // aceita os dois; padrão do projeto: hex para uso inline em style).
        { name: 'cor', type: 'text', required: false, max: 40 },
        { name: 'saldo_inicial', type: 'number', required: false },
        { name: 'ativo', type: 'bool', required: false },
        { name: 'observacoes', type: 'text', required: false, max: 1000 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_contas_bancarias_empresa ON contas_bancarias (empresa)',
        'CREATE INDEX idx_contas_bancarias_empresa_ativo ON contas_bancarias (empresa, ativo)',
      ],
    )

    // ---- movimentos_bancarios ----------------------------------------------
    // Valor SEMPRE positivo; o sentido (entrada/saída) vem do tipo + da conta
    // origem/destino. Transferência cria dois registros linkados por
    // transferencia_id (um text com o id da contraparte, evitando relation
    // circular como em baixas_titulos.titulo_id).
    criarColecao(
      'movimentos_bancarios',
      [
        ...camposComuns,
        {
          name: 'conta_bancaria',
          type: 'relation',
          required: true,
          collectionId: contasBancariasCol.id,
          cascadeDelete: true,
          maxSelect: 1,
        },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['deposito', 'retirada', 'transferencia'],
        },
        { name: 'data', type: 'date', required: true },
        { name: 'valor', type: 'number', required: false, min: 0 },
        { name: 'descricao', type: 'text', required: false, max: 300 },
        {
          name: 'plano_conta',
          type: 'relation',
          required: false,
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
        { name: 'conciliado', type: 'bool', required: false },
        { name: 'conciliado_em', type: 'date' },
        { name: 'titulo_id', type: 'text', required: false, max: 30 },
        { name: 'transferencia_id', type: 'text', required: false, max: 80 },
        ...autodates,
      ],
      [
        'CREATE INDEX idx_mov_bancarios_empresa ON movimentos_bancarios (empresa)',
        'CREATE INDEX idx_mov_bancarios_conta ON movimentos_bancarios (conta_bancaria)',
        'CREATE INDEX idx_mov_bancarios_data ON movimentos_bancarios (data)',
        'CREATE INDEX idx_mov_bancarios_tipo ON movimentos_bancarios (tipo)',
        'CREATE INDEX idx_mov_bancarios_conciliado ON movimentos_bancarios (conciliado)',
        'CREATE INDEX idx_mov_bancarios_transferencia ON movimentos_bancarios (transferencia_id)',
      ],
    )
  },
  (app) => {
    const nomes = ['contas_bancarias', 'movimentos_bancarios']
    for (const nome of nomes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        app.delete(col)
      } catch (_) {}
    }
  },
)
