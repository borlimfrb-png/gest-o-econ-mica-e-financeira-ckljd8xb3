// E-Commerce > Integracoes: retorno do OAuth do marketplace.
// GET /backend/v1/ecommerce/oauth/callback?code=...&state=...
// Sem autenticacao de sessao: a prova e o JWT do `state` (assinado com
// ECOM_TOKEN_KEY, 30 min). Troca o code por token, guarda CIFRADO em
// ecom_conexoes, garante o canal em ecom_canais e devolve o navegador para a
// tela de Integracoes.
// (reaplicado para forcar deploy)
routerAdd('GET', '/backend/v1/ecommerce/oauth/callback', (e) => {
  const chave = $secrets.get('ECOM_TOKEN_KEY') || ''
  const site = ($secrets.get('SITE_URL') || '').replace(/\/+$/, '')
  // O redirect_uri da troca de codigo tem de ser EXATAMENTE o usado no start:
  // o host do backend (o navegador e que faz esse retorno).
  const redirectOAuth = 'https://' + String(e.request.host) + '/backend/v1/ecommerce/oauth/callback'
  function devolve(marketplace, ok, msg) {
    const extra = ok ? 'conectado=' + marketplace : 'erro=' + encodeURIComponent(msg || 'falha')
    return e.redirect(302, site + '/ecommerce/integracoes?' + extra)
  }
  if (!chave) return e.json(503, { message: 'ECOM_TOKEN_KEY ausente.' })

  const q = e.request.url.query()
  const state = String(q.get('state') || '')
  if (!state) return devolve('', false, 'state ausente')
  let claims = null
  try {
    claims = $security.parseJWT(state, chave)
  } catch (err) {
    return devolve('', false, 'state invalido')
  }
  const marketplace = String(claims.m || '')
  const empresa = String(claims.e || '')
  const userId = String(claims.u || '')
  if (!marketplace || !empresa) return devolve('', false, 'state incompleto')

  // Credenciais do app: cadastro em E-Commerce > Marketplace tem prioridade;
  // sem cadastro cai nos segredos de ambiente (compatibilidade).
  function cred(campo, segredo) {
    try {
      const r = $app.findFirstRecordByFilter('ecom_plataformas', 'marketplace = {:m}', {
        m: marketplace,
      })
      if (r && r.getBool('ativo')) {
        const bruto = r.getString(campo) || ''
        if (bruto) return String($security.decrypt(bruto, chave))
      }
    } catch (err) {}
    return $secrets.get(segredo) || ''
  }

  const code = String(q.get('code') || '')
  const pais = 'br'

  // ---------- troca do codigo por token, por marketplace ----------
  let access = ''
  let refresh = ''
  let expiraSeg = 3600
  let conta = ''
  let nomeConta = ''
  let extraObj = {}

  try {
    if (marketplace === 'mercadolivre') {
      const id = cred('client_id', 'ML_CLIENT_ID')
      const sec = cred('client_secret', 'ML_CLIENT_SECRET')
      const redirect = redirectOAuth
      const res = $http.send({
        url: 'https://api.mercadolibre.com/oauth/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body:
          'grant_type=authorization_code&client_id=' +
          encodeURIComponent(id) +
          '&client_secret=' +
          encodeURIComponent(sec) +
          '&code=' +
          encodeURIComponent(code) +
          '&redirect_uri=' +
          encodeURIComponent(redirect),
        timeout: 25,
      })
      if (res.statusCode >= 300)
        return devolve(marketplace, false, 'ML recusou o codigo (' + res.statusCode + ')')
      const j = res.json || {}
      access = String(j.access_token || '')
      refresh = String(j.refresh_token || '')
      expiraSeg = Number(j.expires_in) || 21600
      conta = String(j.user_id || '')
      extraObj = { user_id: String(j.user_id || '') }
      nomeConta = 'Mercado Livre #' + conta
    } else if (marketplace === 'shopee') {
      const partnerId = cred('partner_id', 'SHOPEE_PARTNER_ID')
      const partnerKey = cred('partner_key', 'SHOPEE_PARTNER_KEY')
      const shopId = String(q.get('shop_id') || '')
      const path = '/api/v2/auth/token/get'
      const ts = Math.floor(Date.now() / 1000)
      const base = String(partnerId) + path + String(ts)
      const sign = String($security.hs256(base, partnerKey))
      const res = $http.send({
        url:
          'https://openplatform.shopee.com.br' +
          path +
          '?partner_id=' +
          encodeURIComponent(partnerId) +
          '&timestamp=' +
          ts +
          '&sign=' +
          sign,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          code: code,
          shop_id: Number(shopId) || 0,
          partner_id: Number(partnerId) || 0,
        }),
        timeout: 25,
      })
      const j = res.json || {}
      if (!j.access_token)
        return devolve(
          marketplace,
          false,
          'Shopee recusou (' + String(j.message || res.statusCode) + ')',
        )
      access = String(j.access_token || '')
      refresh = String(j.refresh_token || '')
      expiraSeg = Number(j.expire_in) || 14400
      conta = shopId
      nomeConta = 'Shopee loja ' + shopId
      extraObj = { shop_id: shopId }
    } else if (marketplace === 'tiktok') {
      const appKey = cred('app_key', 'TIKTOK_APP_KEY')
      const appSecret = cred('app_secret', 'TIKTOK_APP_SECRET')
      const res = $http.send({
        url:
          'https://auth.tiktok-shops.com/api/v2/token/get?app_key=' +
          encodeURIComponent(appKey) +
          '&app_secret=' +
          encodeURIComponent(appSecret) +
          '&auth_code=' +
          encodeURIComponent(code) +
          '&grant_type=authorized_code',
        method: 'GET',
        headers: { Accept: 'application/json' },
        timeout: 25,
      })
      const j = res.json || {}
      const d = j.data || {}
      if (!d.access_token)
        return devolve(
          marketplace,
          false,
          'TikTok recusou (' + String(j.message || res.statusCode) + ')',
        )
      access = String(d.access_token || '')
      refresh = String(d.refresh_token || '')
      expiraSeg = Number(d.access_token_expire_in)
      if (!expiraSeg || expiraSeg > 1000000000) expiraSeg = 604800
      conta = String(d.shop_id || d.seller_name || '')
      nomeConta = 'TikTok Shop ' + String(d.shop_name || d.seller_name || conta)
      extraObj = {
        seller_name: String(d.seller_name || ''),
        open_id: String(d.open_id || ''),
        shop_id: String(d.shop_id || ''),
      }
    } else if (marketplace === 'amazon') {
      const clientId = cred('client_id', 'AMAZON_LWA_CLIENT_ID')
      const clientSecret = cred('client_secret', 'AMAZON_LWA_CLIENT_SECRET')
      const sellingPartner = String(q.get('selling_partner_id') || '')
      const res = $http.send({
        url: 'https://api.amazon.com/auth/o2/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body:
          'grant_type=authorization_code&code=' +
          encodeURIComponent(code) +
          '&client_id=' +
          encodeURIComponent(clientId) +
          '&client_secret=' +
          encodeURIComponent(clientSecret) +
          '&redirect_uri=' +
          encodeURIComponent(redirectOAuth),
        timeout: 25,
      })
      const j = res.json || {}
      if (!j.refresh_token)
        return devolve(
          marketplace,
          false,
          'Amazon recusou (' + String(j.error || res.statusCode) + ')',
        )
      access = String(j.access_token || '')
      refresh = String(j.refresh_token || '')
      expiraSeg = Number(j.expires_in) || 3600
      conta = sellingPartner
      nomeConta = 'Amazon ' + (sellingPartner || '')
      extraObj = { selling_partner_id: sellingPartner, marketplace_id: 'A2Q3Y263D00KWC' }
    } else if (marketplace === 'magalu') {
      const clientId = cred('client_id', 'MAGALU_CLIENT_ID')
      const clientSecret = cred('client_secret', 'MAGALU_CLIENT_SECRET')
      const res = $http.send({
        url: 'https://id.magalu.com/oauth/token',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectOAuth,
          code: code,
          grant_type: 'authorization_code',
        }),
        timeout: 25,
      })
      const j = res.json || {}
      if (!j.access_token)
        return devolve(
          marketplace,
          false,
          'Magalu recusou (' + String(j.error || res.statusCode) + ')',
        )
      access = String(j.access_token || '')
      refresh = String(j.refresh_token || '')
      expiraSeg = Number(j.expires_in) || 7200
      conta = String(j.account_id || j.seller_id || 'magalu')
      nomeConta = 'Magalu ' + conta
      extraObj = {}
    } else {
      return devolve('', false, 'marketplace desconhecido')
    }
  } catch (err) {
    return devolve(marketplace, false, 'falha de conexao com o marketplace')
  }

  if (!access) return devolve(marketplace, false, 'token nao veio')

  const expiraEm = new Date(Date.now() + expiraSeg * 1000).toISOString().replace('T', ' ')

  // ---------- guarda a conexao (upsert por empresa+marketplace+conta) ----------
  try {
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter(
        'ecom_conexoes',
        'empresa = {:e} && marketplace = {:m} && conta_externa = {:c}',
        { e: empresa, m: marketplace, c: conta },
      )
    } catch (x) {
      rec = null
    }
    if (!rec) {
      rec = new Record($app.findCollectionByNameOrId('ecom_conexoes'))
    }
    rec.set('empresa', empresa)
    rec.set('marketplace', marketplace)
    rec.set('conta_externa', conta)
    rec.set('nome_conta', nomeConta)
    rec.set('status', 'conectado')
    rec.set('access_token', $security.encrypt(access, chave))
    rec.set('refresh_token', refresh ? $security.encrypt(refresh, chave) : '')
    rec.set('expira_em', expiraEm)
    rec.set('extra', JSON.stringify(extraObj))
    rec.set('ativo', true)
    rec.set('erro_msg', '')
    if (userId) {
      try {
        rec.set('user', userId)
      } catch (x) {}
    }
    $app.save(rec)

    // Garante o canal em ecom_canais ligado a esta conexao
    try {
      const extra = JSON.parse(rec.getString('extra') || '{}')
      let canalId = String(extra.canal_id || '')
      if (canalId) {
        try {
          $app.findRecordById('ecom_canais', canalId)
        } catch (x) {
          canalId = ''
        }
      }
      if (!canalId) {
        const canalCol = $app.findCollectionByNameOrId('ecom_canais')
        const nomeCanal =
          marketplace === 'mercadolivre'
            ? 'Mercado Livre'
            : marketplace === 'shopee'
              ? 'Shopee'
              : marketplace === 'tiktok'
                ? 'TikTok Shop'
                : marketplace === 'amazon'
                  ? 'Amazon'
                  : 'Magalu'
        const tipoCanal =
          marketplace === 'mercadolivre'
            ? 'Mercado Livre'
            : marketplace === 'shopee'
              ? 'Shopee'
              : marketplace === 'tiktok'
                ? 'TikTok Shop'
                : marketplace === 'amazon'
                  ? 'Amazon'
                  : 'Magalu'
        let exist = null
        try {
          exist = $app.findFirstRecordByFilter('ecom_canais', 'empresa = {:e} && nome = {:n}', {
            e: empresa,
            n: nomeCanal + ' (API)',
          })
        } catch (x) {
          exist = null
        }
        if (!exist) {
          exist = new Record(canalCol)
          exist.set('empresa', empresa)
          exist.set('nome', nomeCanal + ' (API)')
          exist.set('tipo', tipoCanal)
          exist.set('ativo', true)
          exist.set('comissao_percentual', 0)
          if (userId) {
            try {
              exist.set('user', userId)
            } catch (x) {}
          }
          $app.save(exist)
        }
        extra.canal_id = exist.id
        rec.set('extra', JSON.stringify(extra))
        $app.save(rec)
      }
    } catch (x) {}
  } catch (err) {
    return devolve(marketplace, false, 'nao consegui salvar a conexao')
  }

  return devolve(marketplace, true, '')
})
