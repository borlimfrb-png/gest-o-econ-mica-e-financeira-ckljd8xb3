// Base local do CNPJ, carregada dos arquivos abertos da Receita Federal.
//
// Por que existe: a consulta de CNPJ pela API oficial da Serpro exige contrato e
// certificado e-CNPJ, e a BrasilAPI foi descartada pela BORLIM (dependência não
// oficial). A Receita publica mensalmente o cadastro completo de CNPJ como dado
// aberto — é a MESMA base que a Serpro revende. Carregamos numa estrutura
// própria e a consulta passa a ser local: sem chave, sem mensalidade, sem
// terceiro no caminho.
//
// DUAS COLEÇÕES, porque são duas naturezas de registro (corrigido em 30/12/2026):
//
//   cnpj_empresas         → razão social por CNPJ básico (8 dígitos).
//                           Arquivo EMPRESAS da Receita.
//   cnpj_estabelecimentos → nome fantasia, situação, CNAE e endereço por CNPJ
//                           completo (14 dígitos). Arquivo ESTABELECIMENTOS.
//
// A migration 0137 criou cnpj_empresas com todas as colunas e `cnpj_completo`
// obrigatório; as linhas de empresa (que só têm 8 dígitos) ficavam impossíveis de
// gravar. Esta migration AJUSTA a coleção que já existe — não cria outra — e
// acrescenta a de estabelecimentos.
//
// Só admin lê e escreve: a base é operacional, não é dado de cliente. A tela
// consulta por um hook, que devolve apenas o registro pedido.
migrate(
  (app) => {
    // 1. Ajusta cnpj_empresas: só o que é de empresa (básico + razão social).
    let empresas = null
    try {
      empresas = app.findCollectionByNameOrId('cnpj_empresas')
    } catch (_) {
      empresas = new Collection({
        name: 'cnpj_empresas',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [],
      })
    }

    // Remove os campos que pertencem ao estabelecimento (e o obrigatório que
    // impedia gravar CNPJ básico).
    const remover = [
      'cnpj_completo',
      'nome_fantasia',
      'situacao',
      'cnae',
      'uf',
      'municipio',
      'cep',
      'logradouro',
      'numero',
      'bairro',
      'telefone',
      'email',
      'atualizado_em',
    ]
    for (let i = 0; i < remover.length; i++) {
      try {
        empresas.fields.removeByName(remover[i])
      } catch (_) {}
    }

    // Garante os campos essenciais de empresa.
    if (!empresas.fields.getByName('cnpj_basico')) {
      empresas.fields.add(new TextField({ name: 'cnpj_basico', required: true, max: 8 }))
    }
    if (!empresas.fields.getByName('razao_social')) {
      empresas.fields.add(new TextField({ name: 'razao_social', required: true, max: 250 }))
    }
    empresas.indexes = [
      'CREATE UNIQUE INDEX idx_cnpj_empresas_basico ON cnpj_empresas (cnpj_basico)',
    ]
    app.save(empresas)

    // 2. Cria cnpj_estabelecimentos.
    let estab = null
    try {
      estab = app.findCollectionByNameOrId('cnpj_estabelecimentos')
    } catch (_) {
      estab = new Collection({
        name: 'cnpj_estabelecimentos',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'cnpj_completo', type: 'text', required: true, max: 14, presentable: true },
          { name: 'cnpj_basico', type: 'text', required: true, max: 8 },
          { name: 'nome_fantasia', type: 'text', max: 250 },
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
    }
    app.save(estab)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('cnpj_estabelecimentos'))
    } catch (_) {}
  },
)
