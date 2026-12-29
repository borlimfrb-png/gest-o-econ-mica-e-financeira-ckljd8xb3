// E-Commerce > Integracoes: lista as conexoes (canais) da empresa.
// (reaplicado para forcar deploy)
// Devolve so o resumo: os tokens ficam criptografados na colecao e nunca saem.
// Regras: admin ve todas (ou filtra por empresa); empresa/financeiro so a propria.
routerAdd(
  'GET',
  '/backend/v1/ecommerce/conexoes',
  (e) => {
    const auth = e.auth
    const role = auth.getString('role')
    const isAdmin = role === 'admin'
    let empresa = String(e.request.url.query().get('empresa') || '')
    if (!isAdmin) {
      const emp = auth.getString('empresa')
      // Usuario sem empresa vinculada nao pode listar conexoes de nenhuma empresa.
      if (!emp) {
        return e.json(403, { message: 'Usuario sem empresa vinculada.' })
      }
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

    const out = []
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i]
      out.push({
        id: r.id,
        empresa: r.getString('empresa'),
        marketplace: r.getString('marketplace'),
        conta_externa: r.getString('conta_externa'),
        nome_conta: r.getString('nome_conta'),
        status: r.getString('status'),
        ativo: r.getBool('ativo'),
        ultima_sync: r.getString('ultima_sync'),
        ultima_sync_status: r.getString('ultima_sync_status'),
        ultima_sync_msg: r.getString('ultima_sync_msg'),
        erro_msg: r.getString('erro_msg'),
      })
    }
    return e.json(200, { conexoes: out })
  },
  $apis.requireAuth(),
)
