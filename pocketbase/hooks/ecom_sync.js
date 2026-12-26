// E-Commerce > Integracoes: sincroniza pedidos e taxas de uma conexao.
// POST /backend/v1/ecommerce/sync  body: { conexao_id, dias? }
// Puxa os pedidos do marketplace, grava em ecom_pedidos (upsert por empresa +
// canal + numero_pedido) e registra o resultado em ecom_sync_logs.
// Runtime goja: logica inline, strings ASCII, uma rota por arquivo.
// (reaplicado para forcar deploy)
routerAdd(
  'POST',
  '/backend/v1/ecommerce/sync',
  (e) => {
    const auth = e.auth
    const role = auth.getString('role')
    if (role !== 'admin' && role !== 'empresa' && role !== 'financeiro') {
      return e.json(403, { message: 'Sem acesso as integracoes de E-Commerce.' })
    }
    const body = e.requestInfo().body || {}
    const conexaoId = String(body.conexao_id || '')
    if (!conexaoId) return e.json(400, { message: 'Informe conexao_id.' })

    let conexao = null
    try {
      conexao = $app.findRecordById('ecom_conexoes', conexaoId)
    } catch (x) {
      return e.json(404, { message: 'Conexao nao encontrada.' })
    }
    const empresa = conexao.getString('empresa')
    if (role !== 'admin' && auth.getString('empresa') !== empresa) {
      return e.json(403, { message: 'Sem acesso a esta conexao.' })
    }

    const chave = $secrets.get('ECOM_TOKEN_KEY') || ''
    if (!chave) return e.json(503, { configurado: false, message: 'Falta ECOM_TOKEN_KEY.' })

    const marketplace = conexao.getString('marketplace')
    let access = ''
    let refresh = ''
    try {
      access = $security.decrypt(conexao.getString('access_token'), chave)
      refresh = $security.decrypt(conexao.getString('refresh_token'), chave)
    } catch (x) {
      return e.json(500, { message: 'Nao consegui ler os tokens da conexao.' })
    }
    if (!access) return e.json(400, { message: 'Conexao sem token: reconecte o marketplace.' })

    let extra = {}
    try {
      extra = JSON.parse(conexao.getString('extra') || '{}')
    } catch (x) {
      extra = {}
    }

    // Renova o access token antes de usar. O access do ML dura 6h e o refresh e de
    // uso unico: guardar sempre o novo refresh.
    let tokenNota = ''
    try {
      const exp = String(conexao.getString('expira_em') || '')
      const expMs = exp ? new Date(exp.replace(' ', 'T') + 'Z').getTime() : 0
      const vencido = !expMs || expMs - Date.now() < 10 * 60 * 1000
      if (vencido && refresh) {
        let id = ''
        let sec = ''
        let urlTok = ''
        let corpo = ''
        if (marketplace === 'mercadolivre') {
          id = $secrets.get('ML_CLIENT_ID') || ''
          sec = $secrets.get('ML_CLIENT_SECRET') || ''
          urlTok = 'https://api.mercadolibre.com/oauth/token'
          corpo =
            'grant_type=refresh_token&client_id=' +
            encodeURIComponent(id) +
            '&client_secret=' +
            encodeURIComponent(sec) +
            '&refresh_token=' +
            encodeURIComponent(refresh)
        } else if (marketplace === 'tiktok') {
          id = $secrets.get('TIKTOK_APP_KEY') || ''
          sec = $secrets.get('TIKTOK_APP_SECRET') || ''
          urlTok =
            'https://auth.tiktok-shops.com/api/v2/token/refresh?app_key=' +
            encodeURIComponent(id) +
            '&app_secret=' +
            encodeURIComponent(sec) +
            '&refresh_token=' +
            encodeURIComponent(refresh) +
            '&grant_type=refresh_token'
        } else if (marketplace === 'magalu') {
          id = $secrets.get('MAGALU_CLIENT_ID') || ''
          sec = $secrets.get('MAGALU_CLIENT_SECRET') || ''
          urlTok = 'https://id.magalu.com/oauth/token'
          corpo = JSON.stringify({
            client_id: id,
            client_secret: sec,
            grant_type: 'refresh_token',
            refresh_token: refresh,
          })
        } else if (marketplace === 'shopee') {
          id = $secrets.get('SHOPEE_PARTNER_ID') || ''
          sec = $secrets.get('SHOPEE_PARTNER_KEY') || ''
          const p = '/api/v2/auth/access_token/get'
          const t = Math.floor(Date.now() / 1000)
          urlTok =
            'https://openplatform.shopee.com.br' +
            p +
            '?partner_id=' +
            encodeURIComponent(id) +
            '&timestamp=' +
            t +
            '&sign=' +
            String($security.hs256(String(id) + p + String(t), sec))
          corpo = JSON.stringify({
            refresh_token: refresh,
            shop_id: Number(extra.shop_id) || 0,
            partner_id: Number(id) || 0,
          })
        }
        if (urlTok) {
          const r = $http.send({
            url: urlTok,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: corpo,
            timeout: 25,
          })
          const j = r.json || {}
          const d = j.data || j
          const novo = String(d.access_token || '')
          if (novo) {
            const novoRef = String(d.refresh_token || '') || refresh
            access = novo
            refresh = novoRef
            const seg = Number(d.expires_in || d.access_token_expire_in) || 21600
            conexao.set('access_token', $security.encrypt(novo, chave))
            conexao.set('refresh_token', $security.encrypt(novoRef, chave))
            conexao.set(
              'expira_em',
              new Date(Date.now() + seg * 1000).toISOString().replace('T', ' '),
            )
            $app.save(conexao)
          } else {
            tokenNota = 'token nao renovou (' + String(r.statusCode) + ')'
          }
        }
      }
    } catch (x) {
      tokenNota = 'falha ao renovar token'
    }

    const canalId = String(extra.canal_id || '')
    if (!canalId) return e.json(400, { message: 'Conexao sem canal ligado: reconecte.' })

    const dias = Math.min(Math.max(Number(body.dias) || 7, 1), 30)
    const agora = new Date()
    const desde = new Date(agora.getTime() - dias * 24 * 3600 * 1000)

    function iso(d) {
      return d.toISOString()
    }
    function dataCurta(d) {
      return d.toISOString().slice(0, 10)
    }

    // ---------- busca os pedidos de cada marketplace ----------
    let pedidos = [] // { numero, data, total, comissao, frete, outras, imposto, status }
    let aviso = ''

    try {
      if (marketplace === 'mercadolivre') {
        const sellerId = String(extra.user_id || '')
        let offset = 0
        let total = 0
        while (offset < 200 && total < 200) {
          const u =
            'https://api.mercadolibre.com/orders/search?seller=' +
            encodeURIComponent(sellerId) +
            '&order.date_created.from=' +
            encodeURIComponent(iso(desde)) +
            '&order.date_created.to=' +
            encodeURIComponent(iso(agora)) +
            '&limit=50&offset=' +
            offset
          const res = $http.send({
            url: u,
            method: 'GET',
            headers: { Accept: 'application/json', Authorization: 'Bearer ' + access },
            timeout: 25,
          })
          if (res.statusCode >= 300) {
            aviso = 'ML respondeu ' + res.statusCode
            break
          }
          const j = res.json || {}
          const arr = j.results || []
          for (let i = 0; i < arr.length; i++) {
            const o = arr[i]
            let comissao = 0
            const items = o.order_items || []
            for (let k = 0; k < items.length; k++) comissao += Number(items[k].sale_fee || 0)
            let outras = 0
            const pgs = o.payments || []
            for (let k = 0; k < pgs.length; k++) outras += Number(pgs[k].marketplace_fee || 0)
            let st = 'pendente'
            if (o.status === 'cancelled') st = 'cancelado'
            else if (o.status === 'paid') st = 'repassado'
            pedidos.push({
              numero: String(o.id),
              data: String(o.date_created || '').slice(0, 10),
              total: Number(o.total_amount || 0),
              comissao: comissao,
              frete: 0,
              outras: outras,
              imposto: Number((o.taxes && o.taxes.amount) || 0),
              status: st,
            })
          }
          total += arr.length
          offset += 50
          if (arr.length < 50) break
        }
      } else if (marketplace === 'shopee') {
        const partnerId = $secrets.get('SHOPEE_PARTNER_ID') || ''
        const partnerKey = $secrets.get('SHOPEE_PARTNER_KEY') || ''
        const shopId = String(extra.shop_id || '')
        let cursor = ''
        for (let pagina = 0; pagina < 4; pagina++) {
          const path = '/api/v2/order/get_order_list'
          const ts = Math.floor(Date.now() / 1000)
          const base = String(partnerId) + path + String(ts) + access + shopId
          const sign = String($security.hs256(base, partnerKey))
          let u =
            'https://openplatform.shopee.com.br' +
            path +
            '?partner_id=' +
            encodeURIComponent(partnerId) +
            '&timestamp=' +
            ts +
            '&access_token=' +
            encodeURIComponent(access) +
            '&shop_id=' +
            encodeURIComponent(shopId) +
            '&sign=' +
            sign +
            '&time_range_field=create_time' +
            '&time_from=' +
            Math.floor(desde.getTime() / 1000) +
            '&time_to=' +
            Math.floor(agora.getTime() / 1000) +
            '&page_size=50'
          if (cursor) u += '&cursor=' + encodeURIComponent(cursor)
          const res = $http.send({
            url: u,
            method: 'GET',
            headers: { Accept: 'application/json' },
            timeout: 25,
          })
          if (res.statusCode >= 300) {
            aviso = 'Shopee respondeu ' + res.statusCode
            break
          }
          const j = res.json || {}
          if (j.error) {
            aviso = 'Shopee: ' + String(j.message || j.error)
            break
          }
          const resp = j.response || {}
          const lista = resp.order_list || []
          if (lista.length === 0) break
          // detalhe em lotes de 50
          for (let ini = 0; ini < lista.length; ini += 50) {
            const sns = []
            for (let k = ini; k < Math.min(ini + 50, lista.length); k++) sns.push(lista[k].order_sn)
            const path2 = '/api/v2/order/get_order_detail'
            const ts2 = Math.floor(Date.now() / 1000)
            const base2 = String(partnerId) + path2 + String(ts2) + access + shopId
            const sign2 = String($security.hs256(base2, partnerKey))
            const u2 =
              'https://openplatform.shopee.com.br' +
              path2 +
              '?partner_id=' +
              encodeURIComponent(partnerId) +
              '&timestamp=' +
              ts2 +
              '&access_token=' +
              encodeURIComponent(access) +
              '&shop_id=' +
              encodeURIComponent(shopId) +
              '&sign=' +
              sign2 +
              '&order_sn_list=' +
              encodeURIComponent(sns.join(',')) +
              '&response_optional_fields=order_status,pay_time,total_amount,order_income'
            const r2 = $http.send({
              url: u2,
              method: 'GET',
              headers: { Accept: 'application/json' },
              timeout: 25,
            })
            const j2 = r2.json || {}
            const det = (j2.response && j2.response.order_list) || []
            for (let k = 0; k < det.length; k++) {
              const o = det[k]
              const inc = o.order_income || {}
              let st = 'pendente'
              if (o.order_status === 'CANCELLED') st = 'cancelado'
              else if (
                o.order_status === 'COMPLETED' ||
                o.order_status === 'SHIPPED' ||
                o.order_status === 'TO_CONFIRM_RECEIVE'
              )
                st = 'repassado'
              pedidos.push({
                numero: String(o.order_sn),
                data: o.create_time ? dataCurta(new Date(Number(o.create_time) * 1000)) : '',
                total: Number(o.total_amount || inc.buyer_total_amount || 0),
                comissao: Number(inc.commission_fee || 0),
                frete: Number(inc.actual_shipping_fee || 0),
                outras: Number(inc.service_fee || 0) + Number(inc.seller_transaction_fee || 0),
                imposto: Number(inc.final_escrow_product_gst || inc.escrow_tax || 0),
                status: st,
              })
            }
          }
          if (!resp.more) break
          cursor = String(resp.next_cursor || '')
          if (!cursor) break
        }
      } else if (marketplace === 'tiktok') {
        const appKey = $secrets.get('TIKTOK_APP_KEY') || ''
        const appSecret = $secrets.get('TIKTOK_APP_SECRET') || ''
        // shop_cipher: descobre uma vez e guarda em extra
        let cipher = String(extra.shop_cipher || '')
        if (!cipher) {
          const ts0 = Math.floor(Date.now() / 1000)
          const p0 = '/authorization/202309/shops'
          const base0 = appSecret + p0 + 'app_key' + appKey + 'timestamp' + ts0 + appSecret
          const s0 = String($security.hs256(base0, appSecret))
          const r0 = $http.send({
            url:
              'https://open-api.tiktokglobalshop.com' +
              p0 +
              '?app_key=' +
              encodeURIComponent(appKey) +
              '&timestamp=' +
              ts0 +
              '&sign=' +
              s0,
            method: 'GET',
            headers: { Accept: 'application/json', 'x-tts-access-token': access },
            timeout: 25,
          })
          const j0 = r0.json || {}
          const sh = (j0.data && j0.data.shops) || []
          if (sh.length > 0) cipher = String(sh[0].cipher || sh[0].shop_cipher || '')
          if (cipher) {
            extra.shop_cipher = cipher
            try {
              conexao.set('extra', JSON.stringify(extra))
              $app.save(conexao)
            } catch (x) {}
          }
        }
        if (!cipher) {
          aviso = 'TikTok: nao obtive o shop_cipher'
        } else {
          let pageToken = ''
          for (let pagina = 0; pagina < 4; pagina++) {
            const path = '/order/202309/orders/search'
            const ts = Math.floor(Date.now() / 1000)
            const corpo = JSON.stringify({
              create_time_ge: Math.floor(desde.getTime() / 1000),
              create_time_lt: Math.floor(agora.getTime() / 1000),
            })
            // assinatura: secret + path + params ordenados + body + secret
            const q =
              'app_key' + appKey + 'page_size' + '50' + 'shop_cipher' + cipher + 'timestamp' + ts
            const base = appSecret + path + q + corpo + appSecret
            const sign = String($security.hs256(base, appSecret))
            let u =
              'https://open-api.tiktokglobalshop.com' +
              path +
              '?app_key=' +
              encodeURIComponent(appKey) +
              '&timestamp=' +
              ts +
              '&shop_cipher=' +
              encodeURIComponent(cipher) +
              '&page_size=50&sign=' +
              sign
            if (pageToken) u += '&page_token=' + encodeURIComponent(pageToken)
            const res = $http.send({
              url: u,
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-tts-access-token': access,
              },
              body: corpo,
              timeout: 25,
            })
            const j = res.json || {}
            if (j.code && j.code !== 0) {
              aviso = 'TikTok: ' + String(j.message || j.code)
              break
            }
            const d = j.data || {}
            const ords = d.orders || []
            for (let k = 0; k < ords.length; k++) {
              const o = ords[k]
              const p = o.payment || {}
              let st = 'pendente'
              if (o.status === 'CANCELLED') st = 'cancelado'
              else if (o.status === 'COMPLETED' || o.status === 'DELIVERED') st = 'repassado'
              pedidos.push({
                numero: String(o.id),
                data: o.create_time ? dataCurta(new Date(Number(o.create_time) * 1000)) : '',
                total: Number(p.total_amount || 0),
                comissao: 0,
                frete: Number(p.shipping_fee || 0),
                outras: 0,
                imposto: Number(p.tax || 0),
                status: st,
              })
            }
            if (!d.next_page_token) break
            pageToken = String(d.next_page_token)
          }
        }
      } else if (marketplace === 'amazon') {
        const clientId = $secrets.get('AMAZON_LWA_CLIENT_ID') || ''
        const clientSecret = $secrets.get('AMAZON_LWA_CLIENT_SECRET') || ''
        const tr = $http.send({
          url: 'https://api.amazon.com/auth/o2/token',
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body:
            'grant_type=refresh_token&refresh_token=' +
            encodeURIComponent(refresh) +
            '&client_id=' +
            encodeURIComponent(clientId) +
            '&client_secret=' +
            encodeURIComponent(clientSecret),
          timeout: 25,
        })
        const tj = tr.json || {}
        const lwa = String(tj.access_token || '')
        if (!lwa) aviso = 'Amazon: LWA nao devolveu access token'
        else {
          const u =
            'https://sellingpartnerapi-na.amazon.com/orders/v0/orders?MarketplaceIds=A2Q3Y263D00KWC' +
            '&CreatedAfter=' +
            encodeURIComponent(iso(desde)) +
            '&MaxResultsPerPage=100'
          const res = $http.send({
            url: u,
            method: 'GET',
            headers: { Accept: 'application/json', 'x-amz-access-token': lwa },
            timeout: 25,
          })
          if (res.statusCode >= 300) aviso = 'Amazon respondeu ' + res.statusCode
          else {
            const j = res.json || {}
            const ords = (j.payload && j.payload.Orders) || []
            for (let k = 0; k < ords.length; k++) {
              const o = ords[k]
              const tot = o.OrderTotal || {}
              let st = 'pendente'
              if (o.OrderStatus === 'Canceled') st = 'cancelado'
              else if (o.OrderStatus === 'Shipped' || o.OrderStatus === 'Delivered')
                st = 'repassado'
              pedidos.push({
                numero: String(o.AmazonOrderId),
                data: String(o.PurchaseDate || '').slice(0, 10),
                total: Number(tot.Amount || 0),
                comissao: 0,
                frete: 0,
                outras: 0,
                imposto: 0,
                status: st,
              })
            }
            if (ords.length >= 100 && j.payload && j.payload.NextToken) {
              aviso = 'Amazon: ha mais paginas (limite 100 por sync)'
            }
          }
        }
      } else if (marketplace === 'magalu') {
        const u =
          'https://api.magalu.com/seller/v1/orders?purchased_at__gte=' +
          encodeURIComponent(dataCurta(desde)) +
          '&purchased_at__lte=' +
          encodeURIComponent(dataCurta(agora)) +
          '&_limit=100'
        const res = $http.send({
          url: u,
          method: 'GET',
          headers: { Accept: 'application/json', Authorization: 'Bearer ' + access },
          timeout: 25,
        })
        if (res.statusCode >= 300) aviso = 'Magalu respondeu ' + res.statusCode
        else {
          const j = res.json || {}
          const ords = j.results || []
          for (let k = 0; k < ords.length; k++) {
            const o = ords[k]
            const a = o.amounts || {}
            const centavos = Number(a.normalizer || 100)
            const total = Number((a.total && a.total.total) || 0) / centavos
            const comissao = Number((a.commission && a.commission.total) || 0) / centavos
            const frete = Number((a.freight && a.freight.total) || 0) / centavos
            const imposto = Number((a.tax && a.tax.total) || 0) / centavos
            const desconto = Number((a.discount && a.discount.total) || 0) / centavos
            let st = 'pendente'
            if (o.status === 'cancelled') st = 'cancelado'
            else if (o.status === 'finished') st = 'repassado'
            pedidos.push({
              numero: String(o.code || o.id || ''),
              data: String(o.purchased_at || o.created_at || '').slice(0, 10),
              total: total,
              comissao: comissao,
              frete: frete,
              outras: desconto,
              imposto: imposto,
              status: st,
            })
          }
        }
      } else {
        return e.json(400, { message: 'Marketplace sem sincronizacao: ' + marketplace })
      }
    } catch (err) {
      aviso = 'falha de conexao com o marketplace: ' + String(err)
    }

    // ---------- grava em ecom_pedidos (upsert por numero) ----------
    let novos = 0
    let atualizados = 0
    const colPedidos = $app.findCollectionByNameOrId('ecom_pedidos')
    for (let i = 0; i < pedidos.length; i++) {
      const p = pedidos[i]
      if (!p.numero) continue
      let rec = null
      try {
        rec = $app.findFirstRecordByFilter(
          'ecom_pedidos',
          'empresa = {:e} && canal = {:c} && numero_pedido = {:n}',
          { e: empresa, c: canalId, n: p.numero },
        )
      } catch (x) {
        rec = null
      }
      const novo = !rec
      if (!rec) rec = new Record(colPedidos)
      rec.set('empresa', empresa)
      rec.set('canal', canalId)
      rec.set('numero_pedido', p.numero)
      if (p.data) rec.set('data_pedido', p.data)
      rec.set('valor_total', p.total)
      rec.set('comissao', p.comissao)
      rec.set('taxa_frete', p.frete)
      rec.set('outras_taxas', p.outras)
      rec.set('imposto', p.imposto)
      rec.set('status', p.status)
      rec.set('observacoes', 'Importado via API ' + marketplace)
      try {
        $app.save(rec)
        if (novo) novos += 1
        else atualizados += 1
      } catch (x) {}
    }

    // ---------- registra o log e o estado da conexao ----------
    const statusFinal = aviso && pedidos.length === 0 ? 'erro' : aviso ? 'parcial' : 'ok'
    try {
      const colLog = $app.findCollectionByNameOrId('ecom_sync_logs')
      const lg = new Record(colLog)
      lg.set('empresa', empresa)
      lg.set('conexao', conexaoId)
      lg.set('marketplace', marketplace)
      lg.set('status', statusFinal)
      lg.set('pedidos_novos', novos)
      lg.set('pedidos_atualizados', atualizados)
      lg.set('repasses_novos', 0)
      lg.set('mensagem', aviso || tokenNota || 'Sincronizacao concluida.')
      lg.set('iniciado_em', iso(desde))
      lg.set('finalizado_em', iso(agora))
      $app.save(lg)
    } catch (x) {}

    try {
      conexao.set('ultima_sync', agora.toISOString().replace('T', ' '))
      conexao.set('ultima_sync_status', statusFinal)
      conexao.set('ultima_sync_msg', aviso || tokenNota || 'Sincronizacao concluida.')
      if (statusFinal === 'erro') conexao.set('erro_msg', aviso)
      $app.save(conexao)
    } catch (x) {}

    return e.json(200, {
      ok: statusFinal !== 'erro',
      marketplace: marketplace,
      pedidos_encontrados: pedidos.length,
      novos: novos,
      atualizados: atualizados,
      aviso: aviso,
    })
  },
  $apis.requireAuth(),
)
