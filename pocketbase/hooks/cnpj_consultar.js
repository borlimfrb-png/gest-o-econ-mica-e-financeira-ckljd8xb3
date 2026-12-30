// Proxy da Consulta CNPJ oficial - API v2 do Serpro (base da Receita Federal).
//
// A Borlim contrata a API Consulta CNPJ (loja Serpro, certificado e-CNPJ).
// As chaves ficam em segredo do servidor e nunca no navegador:
//   SERPRO_CONSUMER_KEY / SERPRO_CONSUMER_SECRET
// Sem as chaves a rota responde 503 com configurado:false, e o formulario
// continua validando o CNPJ e aceitando o preenchimento manual.
//
// Fluxo: POST /token (Basic key:secret, grant_type=client_credentials)
// -> GET /consulta-cnpj-df/v2/basica/{cnpj} com Bearer.
// Runtime goja: tudo inline, strings ASCII, sem estado no topo do arquivo.

routerAdd(
  'GET',
  '/backend/v1/cnpj/consultar',
  (e) => {
    const key = $secrets.get('SERPRO_CONSUMER_KEY') || ''
    const secret = $secrets.get('SERPRO_CONSUMER_SECRET') || ''
    if (!key || !secret) {
      return e.json(503, {
        configurado: false,
        message: 'Consulta automatica de CNPJ nao configurada.',
      })
    }

    const cnpj = String(e.request.url.query().get('cnpj') || '').replace(/\D/g, '')
    if (cnpj.length !== 14) {
      return e.json(400, { configurado: true, message: 'CNPJ deve ter 14 digitos.' })
    }

    // Basic base64(key:secret) montado inline (o goja nao tem btoa).
    const raw = key + ':' + secret
    const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    let b64 = ''
    let i = 0
    while (i < raw.length) {
      const c1 = raw.charCodeAt(i)
      const c2 = i + 1 < raw.length ? raw.charCodeAt(i + 1) : -1
      const c3 = i + 2 < raw.length ? raw.charCodeAt(i + 2) : -1
      b64 += alfabeto.charAt(c1 >> 2)
      b64 += alfabeto.charAt(((c1 & 3) << 4) | (c2 >= 0 ? c2 >> 4 : 0))
      b64 +=
        c2 >= 0 ? alfabeto.charAt(c3 >= 0 ? ((c2 & 15) << 2) | (c3 >> 6) : (c2 & 15) << 2) : '='
      b64 += c3 >= 0 ? alfabeto.charAt(c3 & 63) : '='
      i += 3
    }

    let tr = null
    try {
      tr = $http.send({
        url: 'https://gateway.apiserpro.serpro.gov.br/token',
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + b64,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: 'grant_type=client_credentials',
        timeout: 20,
      })
    } catch (err) {
      return e.json(502, {
        configurado: true,
        message: 'Falha ao autenticar na API oficial do CNPJ.',
      })
    }
    if (!tr || tr.statusCode !== 200) {
      return e.json(502, {
        configurado: true,
        message: 'A API oficial recusou a autenticacao (status ' + (tr ? tr.statusCode : 0) + ').',
      })
    }
    const tj = tr.json || {}
    const token = String(tj.access_token || '')
    if (!token) {
      return e.json(502, {
        configurado: true,
        message: 'Token da API oficial nao veio na resposta.',
      })
    }

    // Ambiente do contrato: a demonstracao gratuita (30 dias ou 3.000
    // consultas) responde em outro host. O segredo SERPRO_CNPJ_AMBIENTE aceita
    // 'trial'/'demonstracao'; qualquer outro valor usa producao.
    const ambiente = String($secrets.get('SERPRO_CNPJ_AMBIENTE') || '')
      .toLowerCase()
      .trim()
    const trial = ambiente === 'trial' || ambiente === 'demonstracao' || ambiente === 'demo'
    const base = trial
      ? 'https://gateway.apiserpro.serpro.gov.br/consulta-cnpj-df-trial/v2/basica/'
      : 'https://gateway.apiserpro.serpro.gov.br/consulta-cnpj-df/v2/basica/'

    let res = null
    try {
      res = $http.send({
        url: base + cnpj,
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
        timeout: 25,
      })
    } catch (err) {
      return e.json(502, {
        configurado: true,
        message: 'Falha de conexao com a API oficial do CNPJ.',
      })
    }

    const st = res ? res.statusCode : 0
    if (st === 404) {
      return e.json(404, { configurado: true, message: 'CNPJ nao encontrado na base da Receita.' })
    }
    if (st === 400) {
      return e.json(400, { configurado: true, message: 'CNPJ invalido segundo a Receita.' })
    }
    if (st !== 200) {
      return e.json(502, {
        configurado: true,
        message: 'API oficial respondeu status ' + st + '.',
      })
    }

    return e.json(200, { configurado: true, dados: res.json })
  },
  $apis.requireAuth(),
)
