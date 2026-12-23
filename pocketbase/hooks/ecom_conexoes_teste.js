// Teste: mesma logica da listagem de conexoes, em rota propria.
routerAdd(
  'GET',
  '/backend/v1/ecommerce/conexoes-teste',
  (e) => {
    const auth = e.auth
    const role = auth.getString('role')
    const isAdmin = role === 'admin'
    let empresa = String(e.request.url.query().get('empresa') || '')
    if (!isAdmin) {
      const emp = auth.getString('empresa')
      if (empresa && empresa !== emp) {
        return e.json(403, { message: 'Sem acesso as conexoes desta empresa.' })
      }
      empresa = emp
    }

    let recs = []
    try {
      if (empresa) {
        recs = $app.findRecordsByFilter('ecom_conexoes', 'empresa = {:e}', 'marketplace', 100, 0, {
          e: empresa,
        })
      } else {
        recs = $app.findRecordsByFilter('ecom_conexoes', 'id != ""', 'marketplace', 100, 0)
      }
    } catch (err) {
      recs = []
    }
    return e.json(200, { total: recs.length })
  },
  $apis.requireAuth(),
)
