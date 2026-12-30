// Carga em massa da base de CNPJ usando SQL direto.
//
// Por que SQL e nao o ORM: o `$app.save()` do PocketBase custa ~0,53 ms por
// registro (medido em 30/12/2026: 5.000 registros em 2.643 ms). A base aberta
// da Receita tem dezenas de milhoes de empresas — nesse ritmo qualquer volume
// util levaria horas. Um INSERT multi-linha usa o caminho rapido do SQLite.
//
// POST /backend/v1/cnpj/carga  { linhas: "basico|razao" separadas por \n }
// Resposta: quantas linhas foram enviadas e o tempo.
//
// Idempotente: INSERT OR IGNORE pelo indice unico de cnpj_completo, entao rodar
// o mesmo arquivo duas vezes nao duplica nada.
//
// NOTA DE RUNTIME (goja): o JSVM do PocketBase NAO expoe `runInTransaction` no
// `$app.db()`. Usamos `$app.db().newQuery(sql).bind(...).execute()` direto,
// que e o caminho suportado; o INSERT OR IGNORE por si so ja garante a
// idempotencia, sem precisar de transacao explicita.
routerAdd(
  'POST',
  '/backend/v1/cnpj/carga',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }

    const body = e.requestInfo().body || {}
    const brutas = String(body.linhas || '')
    if (!brutas) {
      return e.json(400, { sucesso: false, erro: 'Envie as linhas.' })
    }

    const linhas = brutas.split('\n')
    if (linhas.length > 20000) {
      return e.json(400, { sucesso: false, erro: 'Maximo de 20000 linhas por lote.' })
    }

    const inicio = new Date().getTime()
    let enviados = 0
    const erros = []

    // Bloco de 300 linhas = 1.200 parametros (4 por linha); abaixo do limite de
    // variaveis do SQLite, e poucos round-trips por lote.
    const BLOCO = 300

    try {
      let partes = []
      let params = []

      const enviar = () => {
        if (partes.length === 0) return
        const sql =
          'INSERT OR IGNORE INTO cnpj_empresas (id, cnpj_basico, cnpj_completo, razao_social) VALUES ' +
          partes.join(',')
        const q = $app.db().newQuery(sql)
        for (let i = 0; i < params.length; i++) {
          q.bind(params[i])
        }
        q.execute()
        partes = []
        params = []
      }

      const agora = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'

      for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i]
        if (!linha) continue
        const sep = linha.indexOf('|')
        if (sep < 1) continue
        const basico = linha.substring(0, sep).replace(/\D/g, '')
        const razao = linha
          .substring(sep + 1)
          .replace(/\|/g, ' ')
          .trim()
        if (basico.length !== 8 || !razao) continue

        partes.push('(?, ?, ?, ?)')
        params.push($security.randomString(15))
        params.push(basico)
        params.push(basico)
        params.push(razao.slice(0, 250))
        enviados++
        if (partes.length >= BLOCO) enviar()
      }
      enviar()
    } catch (err) {
      return e.json(500, {
        sucesso: false,
        erro: String(err),
        enviados: enviados,
      })
    }

    const ms = new Date().getTime() - inicio
    return e.json(200, {
      sucesso: true,
      recebidos: linhas.length,
      enviados: enviados,
      ms: ms,
      porRegistroMs: enviados ? Math.round((ms / enviados) * 1000) / 1000 : 0,
      erros: erros,
    })
  },
  $apis.requireAuth(),
)
