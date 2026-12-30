// E-Commerce > Marketplace: cadastro das plataformas de venda (credenciais do app).
//
//   GET  /backend/v1/ecommerce/plataformas        -> lista (segredos MASCARADOS)
//   PUT  /backend/v1/ecommerce/plataformas        -> cria/atualiza uma plataforma
//   POST /backend/v1/ecommerce/plataformas/testar -> valida as credenciais salvas
//
// Regras: so administrador. Os segredos ficam criptografados na colecao
// ecom_plataformas com a chave ECOM_TOKEN_KEY e NUNCA voltam para o navegador:
// a lista devolve apenas quais campos estao preenchidos.
// Sobrescrever um segredo so acontece quando o campo vem com valor novo; se vier
// vazio, o segredo atual e mantido (o front nao conhece o valor para reenviar).
routerAdd(
  'GET',
  '/backend/v1/ecommerce/plataformas',
  (e) => {
    const auth = e.auth
    if (auth.getString('role') !== 'admin') {
      return e.json(403, { message: 'Apenas o administrador gerencia as plataformas.' })
    }

    const definir = {
      mercadolivre: { nome: 'Mercado Livre', campos: ['client_id', 'client_secret'] },
      shopee: { nome: 'Shopee', campos: ['partner_id', 'partner_key'] },
      tiktok: { nome: 'TikTok Shop', campos: ['service_id', 'app_key', 'app_secret'] },
      amazon: { nome: 'Amazon', campos: ['app_id', 'client_id', 'client_secret'] },
      magalu: { nome: 'Magalu', campos: ['client_id', 'client_secret'] },
    }

    let recs = []
    try {
      recs = $app.findRecordsByFilter('ecom_plataformas', 'id != ""', 'marketplace', 50, 0)
    } catch (err) {
      recs = []
    }

    const porMarketplace = {}
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i]
      const mp = r.getString('marketplace')
      porMarketplace[mp] = {
        id: r.id,
        marketplace: mp,
        nome_exibicao: r.getString('nome_exibicao'),
        ativo: r.getBool('ativo'),
        ambiente: r.getString('ambiente') || 'producao',
        scopes: r.getString('scopes'),
        redirect_uri: r.getString('redirect_uri'),
        observacoes: r.getString('observacoes'),
        ultimo_teste: r.getString('ultimo_teste'),
        ultimo_teste_status: r.getString('ultimo_teste_status'),
        ultimo_teste_msg: r.getString('ultimo_teste_msg'),
        preenchidos: (function () {
          const out = {}
          const def = definir[mp] || { campos: [] }
          for (let k = 0; k < def.campos.length; k++) {
            const f = def.campos[k]
            out[f] = String(r.getString(f) || '').length > 0
          }
          return out
        })(),
      }
    }

    // Devolve SEMPRE as cinco plataformas, com ou sem cadastro.
    const lista = []
    const ordem = ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu']
    for (let i = 0; i < ordem.length; i++) {
      const mp = ordem[i]
      const def = definir[mp]
      const existente = porMarketplace[mp]
      if (existente) {
        existente.nome_exibicao = existente.nome_exibicao || def.nome
        existente.campos = def.campos
        lista.push(existente)
      } else {
        const vazios = {}
        for (let k = 0; k < def.campos.length; k++) vazios[def.campos[k]] = false
        lista.push({
          id: '',
          marketplace: mp,
          nome_exibicao: def.nome,
          ativo: false,
          ambiente: 'producao',
          campos: def.campos,
          preenchidos: vazios,
        })
      }
    }

    return e.json(200, { plataformas: lista })
  },
  $apis.requireAuth(),
)

routerAdd(
  'PUT',
  '/backend/v1/ecommerce/plataformas',
  (e) => {
    const auth = e.auth
    if (auth.getString('role') !== 'admin') {
      return e.json(403, { message: 'Apenas o administrador gerencia as plataformas.' })
    }

    const chave = $secrets.get('ECOM_TOKEN_KEY') || ''
    if (!chave) {
      return e.json(503, {
        configurado: false,
        message: 'Falta o segredo ECOM_TOKEN_KEY: sem ele nao ha como guardar as credenciais.',
      })
    }

    const body = e.requestInfo().body || {}
    const mp = String(body.marketplace || '').toLowerCase()
    const validos = ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu']
    if (validos.indexOf(mp) < 0) {
      return e.json(400, { message: 'Marketplace invalido.' })
    }

    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('ecom_plataformas', 'marketplace = {:m}', { m: mp })
    } catch (err) {
      rec = null
    }
    if (!rec) {
      rec = new Record($app.findCollectionByNameOrId('ecom_plataformas'))
      rec.set('marketplace', mp)
    }

    // Campos simples (nao secretos)
    if (body.nome_exibicao !== undefined) rec.set('nome_exibicao', String(body.nome_exibicao || ''))
    if (body.ativo !== undefined) rec.set('ativo', !!body.ativo)
    if (body.ambiente !== undefined) rec.set('ambiente', String(body.ambiente || 'producao'))
    if (body.scopes !== undefined) rec.set('scopes', String(body.scopes || ''))
    if (body.redirect_uri !== undefined) rec.set('redirect_uri', String(body.redirect_uri || ''))
    if (body.observacoes !== undefined) rec.set('observacoes', String(body.observacoes || ''))

    // Campos secretos: so sobrescreve quando vem valor novo e nao mascarado.
    const secretos = [
      'client_id',
      'client_secret',
      'app_id',
      'partner_id',
      'partner_key',
      'service_id',
      'app_key',
      'app_secret',
    ]
    for (let i = 0; i < secretos.length; i++) {
      const campo = secretos[i]
      if (body[campo] === undefined) continue
      const valor = String(body[campo] || '').trim()
      if (!valor) continue
      if (valor === '********') continue
      rec.set(campo, $security.encrypt(valor, chave))
    }

    try {
      $app.save(rec)
    } catch (err) {
      return e.json(400, { message: 'Nao consegui salvar: ' + String(err) })
    }

    return e.json(200, { ok: true, id: rec.id, marketplace: mp })
  },
  $apis.requireAuth(),
)

// Testa as credenciais salvas: faz uma chamada leve no portal do marketplace.
// Sucesso NAO garante que o app esta aprovado — apenas que as chaves existem e
// o portal responde.
routerAdd(
  'POST',
  '/backend/v1/ecommerce/plataformas/testar',
  (e) => {
    const auth = e.auth
    if (auth.getString('role') !== 'admin') {
      return e.json(403, { message: 'Apenas o administrador gerencia as plataformas.' })
    }
    const chave = $secrets.get('ECOM_TOKEN_KEY') || ''
    if (!chave) return e.json(503, { configurado: false, message: 'Falta ECOM_TOKEN_KEY.' })

    const body = e.requestInfo().body || {}
    const mp = String(body.marketplace || '').toLowerCase()

    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('ecom_plataformas', 'marketplace = {:m}', { m: mp })
    } catch (err) {
      rec = null
    }
    if (!rec) return e.json(400, { message: 'Cadastre as credenciais antes de testar.' })

    function ler(campo) {
      const bruto = rec.getString(campo) || ''
      if (!bruto) return ''
      try {
        return String($security.decrypt(bruto, chave))
      } catch (err) {
        return ''
      }
    }

    let ok = false
    let msg = ''

    try {
      if (mp === 'mercadolivre') {
        const id = ler('client_id')
        if (!id) return e.json(400, { message: 'Falta o Client ID.' })
        const r = $http.send({
          url: 'https://api.mercadolibre.com/applications/' + encodeURIComponent(id),
          method: 'GET',
          headers: { Accept: 'application/json' },
          timeout: 20,
        })
        ok = r.statusCode < 400
        msg = ok
          ? 'Client ID reconhecido pelo Mercado Livre.'
          : 'O Mercado Livre nao reconheceu este app (' + r.statusCode + ').'
      } else if (mp === 'shopee') {
        const pid = ler('partner_id')
        const pkey = ler('partner_key')
        if (!pid || !pkey) return e.json(400, { message: 'Falta Partner ID ou Partner Key.' })
        const path = '/api/v2/shop/auth_partner'
        const ts = Math.floor(Date.now() / 1000)
        const sign = String($security.hs256(String(pid) + path + String(ts), pkey))
        const r = $http.send({
          url:
            'https://openplatform.shopee.com.br' +
            path +
            '?partner_id=' +
            encodeURIComponent(pid) +
            '&timestamp=' +
            ts +
            '&sign=' +
            sign,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: '{}',
          timeout: 20,
        })
        const j = r.json || {}
        ok = r.statusCode < 400 && !j.error
        msg = ok
          ? 'Credenciais aceitas pela Shopee.'
          : 'Shopee recusou: ' + String(j.message || r.statusCode)
      } else if (mp === 'tiktok') {
        const svc = ler('service_id')
        const key = ler('app_key')
        if (!svc || !key) return e.json(400, { message: 'Falta Service ID ou App Key.' })
        ok = true
        msg =
          'Credenciais cadastradas. O TikTok Shop so confirma no momento da autorizacao da loja.'
      } else if (mp === 'amazon') {
        const cid = ler('client_id')
        const sec = ler('client_secret')
        if (!cid || !sec) return e.json(400, { message: 'Falta LWA Client ID ou Client Secret.' })
        const r = $http.send({
          url: 'https://api.amazon.com/auth/o2/token',
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body:
            'grant_type=client_credentials&client_id=' +
            encodeURIComponent(cid) +
            '&client_secret=' +
            encodeURIComponent(sec) +
            '&scope=sellingpartnerapi::notifications',
          timeout: 20,
        })
        ok = r.statusCode < 400
        msg = ok ? 'Credenciais LWA aceitas pela Amazon.' : 'Amazon recusou (' + r.statusCode + ').'
      } else if (mp === 'magalu') {
        const cid = ler('client_id')
        const sec = ler('client_secret')
        if (!cid || !sec) return e.json(400, { message: 'Falta Client ID ou Client Secret.' })
        ok = true
        msg = 'Credenciais cadastradas. O Magalu so confirma no momento da autorizacao da loja.'
      } else {
        return e.json(400, { message: 'Marketplace invalido.' })
      }
    } catch (err) {
      ok = false
      msg = 'Falha de conexao com o portal: ' + String(err)
    }

    try {
      rec.set('ultimo_teste', new Date().toISOString().replace('T', ' '))
      rec.set('ultimo_teste_status', ok ? 'ok' : 'erro')
      rec.set('ultimo_teste_msg', msg)
      $app.save(rec)
    } catch (err) {}

    return e.json(200, { ok: ok, mensagem: msg })
  },
  $apis.requireAuth(),
)
