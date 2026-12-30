// Consulta de CNPJ pela base local (dados abertos da Receita Federal).
//
// Rota: GET /backend/v1/cnpj/local/consultar?cnpj=00000000000191
// Caminho proprio porque /backend/v1/cnpj/consultar ja e o da integracao
// Serpro (cnpj_consultar.js): o roteador nao aceita dois padroes iguais.
//
// Diagnostico desta versao (30/12/2026): a consulta SQL estava retornando 500
// sem mensagem porque os erros eram engolidos por `catch (_) {}`. Agora a
// primeira falha de banco devolve o texto do erro — sem isso e impossivel saber
// se o problema e a query, o driver ou a colecao.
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

    const base = cnpj.substring(0, 8)

    // Uma unica consulta resolve: procura o CNPJ completo e, se nao achar,
    // cai para o prefixo da empresa (matriz/filial nao carregada).
    let row = null
    let erroSql = ''
    try {
      const q = $app
        .db()
        .newQuery(
          'SELECT cnpj_completo, cnpj_basico, razao_social, nome_fantasia, situacao, cnae, uf, municipio, cep, logradouro, numero, bairro FROM cnpj_empresas WHERE cnpj_completo = {:cnpj} OR cnpj_basico = {:b} ORDER BY (cnpj_completo = {:cnpj}) DESC LIMIT 1',
        )
      q.bind({ cnpj: cnpj, b: base })
      row = q.one()
    } catch (err) {
      erroSql = String(err)
    }

    if (erroSql) {
      return e.json(500, { sucesso: false, base: 'local', erro: 'Falha na consulta: ' + erroSql })
    }

    if (!row) {
      return e.json(404, {
        sucesso: false,
        base: 'local',
        carregada: true,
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
      },
    })
  },
  $apis.requireAuth(),
)
