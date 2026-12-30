// Base local do CNPJ, carregada dos arquivos abertos da Receita Federal.
//
// Por que existe: a consulta de CNPJ pela API oficial da Serpro exige contrato
// e certificado e-CNPJ, e a BrasilAPI foi descartada pela BORLIM (dependência
// não oficial). A Receita publica mensalmente o cadastro completo de CNPJ como
// dado aberto — é a MESMA base que a Serpro revende. Carregamos o que o
// escritório usa (empresas e estabelecimentos do Brasil) numa coleção própria e
// a consulta passa a ser local, sem chave, sem mensalidade e sem terceiro.
//
// Só admin lê e escreve: a base é operacional, não é dado de cliente. A leitura
// pela tela (cadastro de fornecedor) passa por um hook, que devolve apenas o
// registro consultado.
migrate(
  (app) => {
    const collection = new Collection({
      name: 'cnpj_empresas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'cnpj_basico',
          type: 'text',
          required: true,
          min: 8,
          max: 8,
          presentable: true,
        },
        { name: 'razao_social', type: 'text', required: true, max: 250, presentable: true },
        { name: 'nome_fantasia', type: 'text', max: 250 },
        { name: 'cnpj_completo', type: 'text', max: 14 },
        { name: 'situacao', type: 'text', max: 40 },
        { name: 'cnae', type: 'text', max: 10 },
        { name: 'uf', type: 'text', max: 2 },
        { name: 'municipio', type: 'text', max: 120 },
        { name: 'cep', type: 'text', max: 8 },
        { name: 'logradouro', type: 'text', max: 200 },
        { name: 'numero', type: 'text', max: 20 },
        { name: 'bairro', type: 'text', max: 120 },
        { name: 'telefone', type: 'text', max: 40 },
        { name: 'email', type: 'text', max: 200 },
        { name: 'atualizado_em', type: 'text', max: 20 },
        { name: 'criado', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'alterado', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_cnpj_empresas_cnpj ON cnpj_empresas (cnpj_completo)',
        'CREATE INDEX idx_cnpj_empresas_basico ON cnpj_empresas (cnpj_basico)',
        'CREATE INDEX idx_cnpj_empresas_razao ON cnpj_empresas (razao_social)',
      ],
    })
    app.save(collection)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('cnpj_empresas'))
    } catch (_) {}
  },
)
