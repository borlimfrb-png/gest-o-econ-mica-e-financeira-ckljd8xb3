/// <reference path="../pb_data/types.d.ts" />
//
// Migração 0141 — fila de assinatura da NFS-e
//
// POR QUE ESTA FILA EXISTE
// O Sefin exige o certificado A1 na CONEXÃO (mTLS) e o backend do Skip não faz
// mTLS. Por isso a assinatura e a transmissão rodam num serviço à parte, na
// máquina do escritório.
//
// Como essa máquina está atrás do roteador, o Skip não consegue chamá-la. Então
// o fluxo é o inverso: o Skip deixa a DPS nesta fila e o serviço do escritório
// BUSCA o trabalho, assina, transmite e devolve o resultado. Assim não há porta
// aberta nem endereço fixo — o serviço só faz chamadas de saída.
//
// REGRAS
// - `xml_dps` é o XML que o sistema já monta e valida.
// - O serviço pega só linha com status 'pendente' e marca 'processando' antes de
//   agir, para duas máquinas não assinarem a mesma nota.
// - `xml_assinado` e `resposta_sefin` guardam a prova do que foi feito.
// - Nada aqui apaga dado: o histórico fica.
migrate(
  (app) => {
    if (app.hasTable('nfse_fila_assinatura')) return

    const col = new Collection({
      type: 'base',
      name: 'nfse_fila_assinatura',
      // Somente superuser (o serviço usa a chave de admin): a fila carrega o XML
      // da nota e a resposta da Receita, dado do prestador.
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'empresa',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('empresas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'nota_id',
          type: 'text',
          required: false,
          max: 40,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['pendente', 'processando', 'assinada', 'transmitida', 'erro'],
        },
        {
          name: 'xml_dps',
          type: 'text',
          required: true,
          max: 0,
        },
        {
          name: 'xml_assinado',
          type: 'text',
          required: false,
          max: 0,
        },
        {
          name: 'resposta_sefin',
          type: 'text',
          required: false,
          max: 0,
        },
        {
          name: 'http_status',
          type: 'number',
          required: false,
          onlyInt: true,
        },
        {
          name: 'mensagem_erro',
          type: 'text',
          required: false,
          max: 2000,
        },
        {
          name: 'tentativas',
          type: 'number',
          required: false,
          onlyInt: true,
        },
        {
          name: 'processado_em',
          type: 'date',
          required: false,
        },
      ],
      indexes: [
        'CREATE INDEX idx_nfse_fila_status ON nfse_fila_assinatura (status)',
        'CREATE INDEX idx_nfse_fila_nota ON nfse_fila_assinatura (nota_id)',
      ],
    })

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('nfse_fila_assinatura')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
