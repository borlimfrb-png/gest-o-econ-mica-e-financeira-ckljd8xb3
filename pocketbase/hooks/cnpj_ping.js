// Ping de diagnostico minimo: cada passo numa rota propria, retorno em texto.
//
// Historico: /backend/v1/cnpj/diag e /backend/v1/cnpj/ping devolviam 500 mesmo
// com todo o corpo dentro de try/catch, o que indica que a excecao nao vem do
// SQL mas da propria API de banco do JSVM (metodo inexistente ou assinatura
// diferente). Aqui cada passo tem sua rota e devolve String(erro) completo.
//
// GET /backend/v1/cnpj/p1  → so responde (sem banco)
// GET /backend/v1/cnpj/p2  → newQuery + execute
// GET /backend/v1/cnpj/p3  → newQuery + one
// GET /backend/v1/cnpj/p4  → newQuery + bind + one
// GET /backend/v1/cnpj/p5  → all()
routerAdd(
  'GET',
  '/backend/v1/cnpj/p1',
  (e) => {
    return e.json(200, { ok: true, msg: 'rota viva' })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/cnpj/p2',
  (e) => {
    let r = 'sem erro'
    try {
      $app.db().newQuery('SELECT 1 AS um').execute()
    } catch (err) {
      r = String(err)
    }
    return e.json(200, { passo: 'execute', resultado: r })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/cnpj/p3',
  (e) => {
    let r = 'sem erro'
    let valor = ''
    try {
      const row = $app.db().newQuery('SELECT 1 AS um').one()
      valor = String(row)
    } catch (err) {
      r = String(err)
    }
    return e.json(200, { passo: 'one', resultado: r, valor: valor })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/cnpj/p4',
  (e) => {
    let r = 'sem erro'
    let valor = ''
    try {
      const q = $app.db().newQuery('SELECT {:v} AS x')
      q.bind({ v: 7 })
      const row = q.one()
      valor = String(row)
    } catch (err) {
      r = String(err)
    }
    return e.json(200, { passo: 'bind+one', resultado: r, valor: valor })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/cnpj/p5',
  (e) => {
    let r = 'sem erro'
    let n = -1
    try {
      const rows = $app.db().newQuery('SELECT cnpj_completo FROM cnpj_empresas LIMIT 2').all()
      n = rows.length
    } catch (err) {
      r = String(err)
    }
    return e.json(200, { passo: 'all', resultado: r, linhas: n })
  },
  $apis.requireAuth(),
)
