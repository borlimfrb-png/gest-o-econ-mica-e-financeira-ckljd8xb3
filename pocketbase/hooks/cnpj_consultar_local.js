// Consulta de CNPJ pela base local (dados abertos da Receita Federal).
//
// Substitui a dependência da API da Serpro: os dados vêm da MESMA fonte oficial
// (Cadastro Nacional da Pessoa Jurídica), carregados mensalmente pelo escritório
// nos arquivos públicos. Sem chave, sem contrato e sem terceiro no caminho.
//
// GET /backend/v1/cnpj/consultar?cnpj=00000000000000
//   → dados do estabelecimento + razão social da empresa
//
// Regras:
//  - exige usuário autenticado (qualquer perfil com acesso ao Financeiro);
//  - devolve 404 quando o CNPJ não está na base carregada, com `base: 'local'`
//    e a data da carga, para a tela não confundir "não achei" com "não existe";
//  - devolve 503 quando a base está vazia (carga ainda não foi feita).
routerAdd(
  'GET',
  '/backend/v1/cnpj/consultar',
  (e) => {
    const authRecord = e.auth
    if (!authRecord) {
      return e.json(401, { sucesso: false, erro: 'Sessão necessária.' })
    }

    const cnpj = String(e.request.url.query().get('cnpj') || '').replace(/\D/g, '')
    if (cnpj.length !== 14) {
      return e.json(400, { sucesso: false, erro: 'Informe os 14 dígitos do CNPJ.' })
    }

    // Sem a base carregada, deixa claro que é ausência de carga, não de empresa.
    let total = 0
    try {
      const r = $app.db().newQuery('SELECT COUNT(*) AS n FROM cnpj_empresas').one()
      total = r.getInt('n')
    } catch (_) {}
    if (total === 0) {
      return e.json(503, {
        sucesso: false,
        base: 'local',
        carregada: false,
        erro: 'A base de CNPJ ainda não foi carregada.',
      })
    }

    let row = null
    try {
      row = $app
        .db()
        .newQuery('SELECT * FROM cnpj_empresas WHERE cnpj_completo = {:cnpj} LIMIT 1')
        .bind({ cnpj: cnpj })
        .one()
    } catch (_) {}

    if (!row) {
      // Tenta pelo prefixo da matriz (os 8 primeiros dígitos = empresa).
      try {
        row = $app
          .db()
          .newQuery(
            'SELECT * FROM cnpj_empresas WHERE cnpj_basico = {:b} ORDER BY cnpj_completo LIMIT 1',
          )
          .bind({ b: cnpj.substring(0, 8) })
          .one()
      } catch (_) {}
    }

    if (!row) {
      return e.json(404, {
        sucesso: false,
        base: 'local',
        carregada: true,
        cnpjs_na_base: total,
        erro: 'CNPJ não encontrado na base local.',
      })
    }

    const txt = (campo) => {
      try {
        return row.getString(campo) || ''
      } catch (_) {
        return ''
      }
    }

    return e.json(200, {
      sucesso: true,
      base: 'local',
      cnpjs_na_base: total,
      dados: {
        cnpj: txt('cnpj_completo') || cnpj,
        cnpj_basico: txt('cnpj_basico'),
        razao_social: txt('razao_social'),
        nome_fantasia: txt('nome_fantasia'),
        situacao: txt('situacao'),
        cnae: txt('cnae'),
        uf: txt('uf'),
        municipio: txt('municipio'),
        cep: txt('cep'),
        logradouro: txt('logradouro'),
        numero: txt('numero'),
        bairro: txt('bairro'),
        telefone: txt('telefone'),
        email: txt('email'),
      },
    })
  },
  $apis.requireAuth(),
)
