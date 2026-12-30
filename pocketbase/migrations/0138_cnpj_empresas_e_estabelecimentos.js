// Base local do CNPJ, carregada dos arquivos abertos da Receita Federal.
//
// Por que existe: a consulta de CNPJ pela API oficial da Serpro exige contrato e
// certificado e-CNPJ, e a BrasilAPI foi descartada pela BORLIM (dependência não
// oficial). A Receita publica mensalmente o cadastro completo de CNPJ como dado
// aberto — é a MESMA base que a Serpro revende. Carregamos numa coleção própria
// e a consulta passa a ser local: sem chave, sem mensalidade, sem terceiro.
//
// DUAS COLEÇÕES, porque são duas naturezas de registro (corrigido em 30/12/2026):
//
//   cnpj_empresas         → razão social por CNPJ básico (8 dígitos).
//                           Arquivo EMPRESAS da Receita.
//   cnpj_estabelecimentos → nome fantasia, situação, CNAE e endereço por CNPJ
//                           completo (14 dígitos). Arquivo ESTABELECIMENTOS.
//
// A primeira tentativa guardou tudo numa tabela só e o campo de CNPJ completo
// ficava nulo nas linhas de empresa — o que quebrava tanto a constraint NOT NULL
// quanto a busca por 14 dígitos. Separar resolve os dois.
//
// Só admin lê e escreve: a base é operacional, não é dado de cliente. A tela
// consulta por um hook, que devolve apenas o registro pedido.
migrate(
  (app) => {
    const empresas = new Collection({
      name: 'cnpj_empresas',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'cnpj_basico', type: 'text', required: true, min: 8, max: 8, presentable: true },
        { name: 'razao_social', type: 'text', required: true, max: 250, presentable: true },
        { name: 'criado', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_cnpj_empresas_basico ON cnpj_empresas (cnpj_basico)'],
    })
    app.save(empresas)

    const estab = new Collection({
      name: 'cnpj_estabelecimentos',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'cnpj_completo', type: 'text', required: true, max: 14, presentable: true },
        { name: 'cnpj_basico', type: 'text', required: true, min: 8, max: 8 },
        { name: 'nome_fantasia', type: 'text', max: 250, presentable: true },
        { name: 'situacao', type: 'text', max: 40 },
        { name: 'cnae', type: 'text', max: 10 },
        { name: 'uf', type: 'text', max: 2 },
        { name: 'municipio', type: 'text', max: 120 },
        { name: 'cep', type: 'text', max: 8 },
        { name: 'logradouro', type: 'text', max: 200 },
        { name: 'numero', type: 'text', max: 20 },
        { name: 'bairro', type: 'text', max: 120 },
        { name: 'criado', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_cnpj_estab_cnpj ON cnpj_estabelecimentos (cnpj_completo)',
        'CREATE INDEX idx_cnpj_estab_basico ON cnpj_estabelecimentos (cnpj_basico)',
      ],
    })
    app.save(estab)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('cnpj_estabelecimentos'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('cnpj_empresas'))
    } catch (_) {}
  },
)
