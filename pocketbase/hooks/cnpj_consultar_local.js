// Consulta de CNPJ pela base local (dados abertos da Receita Federal).
//
// Substitui a dependencia da API da Serpro: os dados vem da MESMA fonte oficial
// (Cadastro Nacional da Pessoa Juridica), carregados mensalmente nos arquivos
// publicos. Sem chave, sem contrato e sem terceiro no caminho.
//
// Rota: GET /backend/v1/cnpj/local/consultar?cnpj=00000000000191
// (caminho proprio porque /backend/v1/cnpj/consultar ja e o da integracao
// Serpro em cnpj_consultar.js — o roteador do PocketBase nao aceita dois
// padroes iguais e o backend nem sobe.)
//
// Regras:
//  - exige usuario autenticado;
//  - 503 quando a base esta vazia (carga ainda nao foi feita);
//  - 404 quando o CNPJ nao esta na base carregada, com o total de CNPJs, para
//    a tela nao confundir "nao achei" com "nao existe".
routerAdd(
  'GET',
  '/backend/v1/cnpj/local/consultar',
  (e) => {
    const authRecord = e.auth
    if (!authRecord) {
      return e.json(401, { sucesso: false, erro: 'Sessao necessaria.' })
    }

    const cnpj = String(e.request.url.query().get('cnpj') || '').replace(/\D/g, '')
    if (cnpj.length !== 14) {
      return e.json(400, { sucesso: false, erro: 'Informe os 14 digitos do CNPJ.' })
    }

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
        erro: 'A base de CNPJ ainda nao foi carregada.',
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
        erro: 'CNPJ nao encontrado na base local.',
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
