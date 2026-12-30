// Limpeza total da base de CNPJ (para recarga do zero).
//
// POST /backend/v1/cnpj/limpar  { confirmar: true }
//
// Só admin. Existe porque o INSERT OR IGNORE não substitui um registro que já
// está lá: quando um teste gravou a mesma chave com dado falso, a recarga real
// era ignorada e a consulta continuava devolvendo o valor de teste. Para
// recarregar, limpa e carrega de novo.
routerAdd(
  'POST',
  '/backend/v1/cnpj/limpar',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }
    const body = e.requestInfo().body || {}
    if (body.confirmar !== true) {
      return e.json(400, { sucesso: false, erro: 'Envie { "confirmar": true }.' })
    }
    try {
      $app.db().newQuery('DELETE FROM cnpj_empresas').execute()
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err) })
    }
    return e.json(200, { sucesso: true, mensagem: 'Base de CNPJ limpa.' })
  },
  $apis.requireAuth(),
)
