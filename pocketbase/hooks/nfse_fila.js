/**
 * Fila de assinatura da NFS-e — rotas usadas pelo agente do escritorio.
 *
 * O backend do Skip NAO faz mTLS, entao a assinatura e a transmissao ao Sefin
 * acontecem num agente que roda no PC do escritorio. Como ele esta atras do
 * roteador, o fluxo e o inverso: o Skip deixa a DPS na fila e o agente busca.
 *
 * Rotas (todas exigem admin):
 *   GET    /backend/v1/nfse/fila?status=pendente -> lista o que ha para fazer
 *   POST   /backend/v1/nfse/fila                  -> enfileira uma DPS
 *   PATCH  /backend/v1/nfse/fila/{id}             -> agente devolve o resultado
 *   DELETE /backend/v1/nfse/fila/{id}             -> remove item da fila
 *
 * Nada aqui assina nada: so guarda o XML e a resposta. Quem tem o certificado
 * e a senha e a maquina do escritorio, nunca este servidor.
 */
routerAdd(
  'GET',
  '/backend/v1/nfse/fila',
  (e) => {
    try {
      const auth = e.auth
      if (!auth) return e.json(401, { ok: false, erro: 'nao autenticado' })
      if (auth.getString('role') !== 'admin') {
        return e.json(403, { ok: false, erro: 'apenas administradores' })
      }

      const query = e.requestInfo().query || {}
      const status = String(query.status || 'pendente')
      const limite = Math.min(Number(query.limite) || 5, 20)

      // sem ordenacao no SQL: a colecao e pequena e a ordem nao e critica
      const registros = $app.findRecordsByFilter(
        'nfse_fila_assinatura',
        "status = '" + status + "'",
        '',
        limite,
        0,
      )

      const items = []
      for (let i = 0; i < registros.length; i++) {
        const r = registros[i]
        items.push({
          id: r.id,
          nota_id: r.getString('nota_id'),
          empresa: r.getString('empresa'),
          status: r.getString('status'),
          xml_dps: r.getString('xml_dps'),
          tentativas: r.getInt('tentativas'),
        })
      }

      return e.json(200, { ok: true, items: items, total: items.length })
    } catch (err) {
      return e.json(500, { ok: false, erro: String(err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/nfse/fila',
  (e) => {
    try {
      const auth = e.auth
      if (!auth) return e.json(401, { ok: false, erro: 'nao autenticado' })
      if (auth.getString('role') !== 'admin') {
        return e.json(403, { ok: false, erro: 'apenas administradores' })
      }

      const body = e.requestInfo().body || {}
      const xml = String(body.xml_dps || '')
      if (!xml || xml.indexOf('infDPS') < 0) {
        return e.json(400, { ok: false, erro: 'informe o XML da DPS em xml_dps' })
      }

      const col = $app.findCollectionByNameOrId('nfse_fila_assinatura')
      const rec = new Record(col)
      rec.set('status', 'pendente')
      rec.set('xml_dps', xml)
      rec.set('tentativas', 0)
      if (body.nota_id) rec.set('nota_id', String(body.nota_id))
      if (body.empresa) rec.set('empresa', String(body.empresa))
      $app.save(rec)

      return e.json(200, { ok: true, id: rec.id, status: 'pendente' })
    } catch (err) {
      return e.json(500, { ok: false, erro: String(err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'PATCH',
  '/backend/v1/nfse/fila/{id}',
  (e) => {
    try {
      const auth = e.auth
      if (!auth) return e.json(401, { ok: false, erro: 'nao autenticado' })
      if (auth.getString('role') !== 'admin') {
        return e.json(403, { ok: false, erro: 'apenas administradores' })
      }

      const id = e.request.pathValue('id')
      if (!id) return e.json(400, { ok: false, erro: 'id obrigatorio' })

      let rec
      try {
        rec = $app.findRecordById('nfse_fila_assinatura', id)
      } catch (_) {
        return e.json(404, { ok: false, erro: 'item nao encontrado' })
      }

      const body = e.requestInfo().body || {}
      const status = String(body.status || '')
      const permitidos = ['pendente', 'processando', 'assinada', 'transmitida', 'erro']
      if (status && permitidos.indexOf(status) < 0) {
        return e.json(400, { ok: false, erro: 'status invalido' })
      }

      if (status) rec.set('status', status)
      if (body.xml_assinado) rec.set('xml_assinado', String(body.xml_assinado))
      if (body.resposta_sefin) rec.set('resposta_sefin', String(body.resposta_sefin))
      if (body.http_status !== undefined) rec.set('http_status', Number(body.http_status) || 0)
      if (body.mensagem_erro !== undefined) rec.set('mensagem_erro', String(body.mensagem_erro))
      if (body.processado_em) rec.set('processado_em', String(body.processado_em))
      rec.set('tentativas', rec.getInt('tentativas') + 1)
      $app.save(rec)

      return e.json(200, { ok: true, id: rec.id, status: rec.getString('status') })
    } catch (err) {
      return e.json(500, { ok: false, erro: String(err) })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'DELETE',
  '/backend/v1/nfse/fila/{id}',
  (e) => {
    try {
      const auth = e.auth
      if (!auth) return e.json(401, { ok: false, erro: 'nao autenticado' })
      if (auth.getString('role') !== 'admin') {
        return e.json(403, { ok: false, erro: 'apenas administradores' })
      }

      const id = e.request.pathValue('id')
      if (!id) return e.json(400, { ok: false, erro: 'id obrigatorio' })

      let rec
      try {
        rec = $app.findRecordById('nfse_fila_assinatura', id)
      } catch (_) {
        return e.json(404, { ok: false, erro: 'item nao encontrado' })
      }

      $app.delete(rec)
      return e.json(200, { ok: true, removido: id })
    } catch (err) {
      return e.json(500, { ok: false, erro: String(err) })
    }
  },
  $apis.requireAuth(),
)
