// Rota minima absoluta de diagnostico: nao toca em tabela nenhuma.
//
// Se esta rota responder, o problema das outras duas esta na consulta a tabela
// cnpj_empresas (tabela ausente no banco em uso, ou driver rejeitando a query).
// Se esta tambem falhar com 500, o hook nao esta subindo no backend e o motivo
// tem de ser buscado fora do codigo.
//
// GET /backend/v1/cnpj/ping
routerAdd(
  'GET',
  '/backend/v1/cnpj/ping',
  (e) => {
    const info = { ok: true, hora: new Date().toISOString(), versao: 'v3' }

    // Teste 1: existe a tabela no banco que este backend usa?
    try {
      const r = $app
        .db()
        .newQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='cnpj_empresas'")
        .one()
      info.tabela_existe = r ? true : false
    } catch (err) {
      info.tabela_existe = 'erro: ' + String(err)
    }

    // Teste 2: SELECT trivial, sem bind e sem tabela propria.
    try {
      const r2 = $app.db().newQuery('SELECT 1 AS um').one()
      info.select_simples = r2.getInt('um')
    } catch (err) {
      info.select_simples = 'erro: ' + String(err)
    }

    // Teste 3: quantas tabelas existem (confirma que o banco responde).
    try {
      const r3 = $app
        .db()
        .newQuery("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'")
        .one()
      info.total_tabelas = r3.getInt('n')
    } catch (err) {
      info.total_tabelas = 'erro: ' + String(err)
    }

    return e.json(200, info)
  },
  $apis.requireAuth(),
)
