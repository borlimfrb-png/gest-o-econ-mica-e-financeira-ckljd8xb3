// E-Commerce > Integracoes: desconecta um marketplace (apaga a conexao).
// POST /backend/v1/ecommerce/conexoes/remover  body: { id }
// (reaplicado para forcar deploy)
routerAdd(
  'POST',
  '/backend/v1/ecommerce/conexoes/remover',
  (e) => {
    const auth = e.auth
    const role = auth.getString('role')
    if (role !== 'admin' && role !== 'empresa' && role !== 'financeiro') {
      return e.json(403, { message: 'Sem acesso as integracoes de E-Commerce.' })
    }
    const body = e.requestInfo().body || {}
    const id = String(body.id || '')
    if (!id) return e.json(400, { message: 'Informe o id da conexao.' })

    let rec = null
    try {
      rec = $app.findRecordById('ecom_conexoes', id)
    } catch (x) {
      return e.json(404, { message: 'Conexao nao encontrada.' })
    }
    if (role !== 'admin' && auth.getString('empresa') !== rec.getString('empresa')) {
      return e.json(403, { message: 'Sem acesso a esta conexao.' })
    }
    $app.delete(rec)
    return e.json(200, { ok: true })
  },
  $apis.requireAuth(),
)
