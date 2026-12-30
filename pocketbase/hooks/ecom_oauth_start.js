// E-Commerce > Integracoes: inicia o OAuth de um marketplace.
// POST /backend/v1/ecommerce/oauth/start  body: { marketplace, empresa }
// Devolve { url } para o navegador abrir. O state e um JWT assinado que carrega
// marketplace + empresa + usuario (protege contra CSRF e dispensa tabela).
// (reaplicado para forcar deploy)
routerAdd(
  'POST',
  '/backend/v1/ecommerce/oauth/start',
  (e) => {
    const auth = e.auth
    const role = auth.getString('role')
    const isAdmin = role === 'admin'
    if (!isAdmin && role !== 'empresa' && role !== 'financeiro') {
      return e.json(403, { message: 'Sem acesso as integracoes de E-Commerce.' })
    }

    const body = e.requestInfo().body || {}
    const marketplace = String(body.marketplace || '').toLowerCase()
    let empresa = String(body.empresa || '')
    if (!isAdmin) {
      const emp = auth.getString('empresa')
      if (empresa && empresa !== emp) {
        return e.json(403, { message: 'Sem acesso a esta empresa.' })
      }
      empresa = emp
    }
    if (!empresa) return e.json(400, { message: 'Informe a empresa.' })

    const chave = $secrets.get('ECOM_TOKEN_KEY') || ''
    if (!chave) {
      return e.json(503, {
        configurado: false,
        message: 'Integracoes nao configuradas: falta o segredo ECOM_TOKEN_KEY.',
      })
    }

    // Credenciais: o cadastro em E-Commerce > Marketplace tem prioridade;
    // sem cadastro, cai nos segredos de ambiente (compatibilidade).
    function cred(campo, segredo) {
      try {
        const rec = $app.findFirstRecordByFilter('ecom_plataformas', 'marketplace = {:m}', {
          m: marketplace,
        })
        if (rec && rec.getBool('ativo')) {
          const bruto = rec.getString(campo) || ''
          if (bruto) return String($security.decrypt(bruto, chave))
        }
      } catch (err) {}
      return $secrets.get(segredo) || ''
    }

    // O redirect_uri tem de ser IDENTICO ao usado na troca do codigo (callback).
    // Tem de ser o host do BACKEND: o host do app e estatico e nao repassa /backend.
    const site =
      ($secrets.get('ECOM_OAUTH_REDIRECT') || '').trim() ||
      'https://' + String(e.request.host) + '/backend/v1/ecommerce/oauth/callback'
    const state = $security.createJWT({ m: marketplace, e: empresa, u: auth.id }, chave, 1800)

    let url = ''
    if (marketplace === 'mercadolivre') {
      const appId = cred('client_id', 'ML_CLIENT_ID')
      if (!appId) {
        return e.json(503, {
          configurado: false,
          message: 'Falta ML_CLIENT_ID (app do Mercado Livre).',
        })
      }
      // Sem scope a URL do ML e recusada: offline_access libera o refresh token e
      // read/write cobrem orders e shipments.
      const scopeMl = $secrets.get('ML_SCOPE') || 'offline_access read write'
      url =
        'https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=' +
        encodeURIComponent(appId) +
        '&redirect_uri=' +
        encodeURIComponent(site) +
        '&scope=' +
        encodeURIComponent(scopeMl) +
        '&state=' +
        encodeURIComponent(state)
    } else if (marketplace === 'shopee') {
      const partnerId = cred('partner_id', 'SHOPEE_PARTNER_ID')
      if (!partnerId) {
        return e.json(503, {
          configurado: false,
          message: 'Falta SHOPEE_PARTNER_ID (app da Shopee).',
        })
      }
      url =
        'https://open.shopee.com.br/auth?partner_id=' +
        encodeURIComponent(partnerId) +
        '&auth_type=seller&redirect_uri=' +
        encodeURIComponent(site) +
        '&response_type=code&state=' +
        encodeURIComponent(state)
    } else if (marketplace === 'tiktok') {
      const serviceId = cred('service_id', 'TIKTOK_SERVICE_ID')
      if (!serviceId) {
        return e.json(503, {
          configurado: false,
          message: 'Falta TIKTOK_SERVICE_ID (app do TikTok Shop).',
        })
      }
      url =
        'https://services.tiktokshop.com/open/authorize?service_id=' +
        encodeURIComponent(serviceId) +
        '&state=' +
        encodeURIComponent(state)
    } else if (marketplace === 'amazon') {
      const appId = cred('app_id', 'AMAZON_APP_ID')
      if (!appId) {
        return e.json(503, {
          configurado: false,
          message: 'Falta AMAZON_APP_ID (app SP-API da Amazon).',
        })
      }
      url =
        'https://sellercentral.amazon.com.br/apps/authorize/consent?application_id=' +
        encodeURIComponent(appId) +
        '&state=' +
        encodeURIComponent(state) +
        '&redirect_uri=' +
        encodeURIComponent(site)
    } else if (marketplace === 'magalu') {
      const clientId = cred('client_id', 'MAGALU_CLIENT_ID')
      if (!clientId) {
        return e.json(503, {
          configurado: false,
          message: 'Falta MAGALU_CLIENT_ID (app do Magalu Devs).',
        })
      }
      const scope =
        $secrets.get('MAGALU_SCOPE') ||
        'open:order-order-seller:read open:order-delivery-seller:read'
      url =
        'https://id.magalu.com/login?client_id=' +
        encodeURIComponent(clientId) +
        '&redirect_uri=' +
        encodeURIComponent(site) +
        '&scope=' +
        encodeURIComponent(scope) +
        '&response_type=code&choose_tenants=true&state=' +
        encodeURIComponent(state)
    } else {
      return e.json(400, { message: 'Marketplace desconhecido: ' + marketplace })
    }

    return e.json(200, { url: url, redirect_uri: site })
  },
  $apis.requireAuth(),
)
