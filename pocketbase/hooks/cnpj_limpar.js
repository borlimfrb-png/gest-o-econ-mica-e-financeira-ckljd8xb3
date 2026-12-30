// Limpeza total da base de CNPJ (para recarga do zero).
//
// POST /backend/v1/cnpj/limpar  { confirmar: true }
//
// Só admin. Limpa as DUAS coleções da base local. Existe porque uma carga já
// gravada não é substituída por outra (INSERT OR IGNORE / NOT EXISTS): para
// recarregar depois de uma correção de formato, é preciso limpar antes.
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
      $app.db().newQuery('DELETE FROM cnpj_estabelecimentos').execute()
    } catch (_) {}
    try {
      $app.db().newQuery('DELETE FROM cnpj_empresas').execute()
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err) })
    }
    return e.json(200, { sucesso: true, mensagem: 'Base de CNPJ limpa.' })
  },
  $apis.requireAuth(),
)
