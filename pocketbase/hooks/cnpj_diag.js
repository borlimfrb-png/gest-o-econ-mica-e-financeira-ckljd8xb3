// Rota minima de diagnostico da base de CNPJ.
//
// Existe porque /backend/v1/cnpj/local/consultar devolvia 500 sem entrar no
// proprio codigo (o `try` interno nunca era alcancado), sintoma de hook que nao
// subiu corretamente no backend. Esta rota testa, em ordem, cada peca usada pela
// consulta, para identificar onde quebra:
//   1. o hook carregou?           (resposta chega)
//   2. a tabela existe?           (COUNT na cnpj_empresas)
//   3. o driver aceita :param?    (SELECT 1 com bind)
//   4. o banco responde a query real?
//
// GET /backend/v1/cnpj/diag
routerAdd(
  'GET',
  '/backend/v1/cnpj/diag',
  (e) => {
    const out = { passos: [] }

    out.passos.push({ passo: 'hook carregado', ok: true })

    try {
      const r = $app.db().newQuery('SELECT COUNT(*) AS n FROM cnpj_empresas').one()
      out.passos.push({ passo: 'count tabela', ok: true, total: r.getInt('n') })
    } catch (err) {
      out.passos.push({ passo: 'count tabela', ok: false, erro: String(err) })
    }

    try {
      const q = $app.db().newQuery('SELECT {:v} AS x')
      q.bind({ v: 7 })
      const r = q.one()
      out.passos.push({ passo: 'bind nomeado', ok: true, valor: r.getInt('x') })
    } catch (err) {
      out.passos.push({ passo: 'bind nomeado', ok: false, erro: String(err) })
    }

    try {
      const q = $app.db().newQuery('SELECT cnpj_completo, razao_social FROM cnpj_empresas LIMIT 3')
      const rows = q.all()
      const amostra = []
      for (let i = 0; i < rows.length; i++) {
        amostra.push({
          cnpj: rows[i].getString('cnpj_completo'),
          razao: rows[i].getString('razao_social'),
        })
      }
      out.passos.push({ passo: 'select real', ok: true, amostra: amostra })
    } catch (err) {
      out.passos.push({ passo: 'select real', ok: false, erro: String(err) })
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
