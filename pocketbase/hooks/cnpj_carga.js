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
// o mesmo arquivo duas vezes nao duplica.
//
// NOTAS DE RUNTIME (goja), aprendidas na marra em 30/12/2026:
//  - `$app.db()` NAO tem `runInTransaction` no JSVM.
//  - `q.bind(valor)` com um unico escalar NAO funciona: o esperado e
//    `q.bind({nome: valor})` (dbx.Params) e o SQL usa `{:nome}`.
//  - Valores sao escapados aqui com aspas simples dobradas, e o INSERT leva os
//    literais direto — sem bind — porque o SQL montado e curto e totalmente
//    controlado (so digitos no CNPJ e texto sem aspas na razao social).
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

    // Escapa aspas simples para o literal SQL ('' dentro de aspas simples).
    const esc = (txt) => String(txt || '').replace(/'/g, "''")

    // 300 linhas por INSERT: 4 colunas por linha, muito abaixo do limite de
    // variaveis/largura do SQLite e poucos round-trips.
    const BLOCO = 300

    try {
      let partes = []

      const enviar = () => {
        if (partes.length === 0) return
        const sql =
          'INSERT OR IGNORE INTO cnpj_empresas (id, cnpj_basico, cnpj_completo, razao_social) VALUES ' +
          partes.join(',')
        $app.db().newQuery(sql).execute()
        partes = []
      }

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

        const id = $security.randomString(15)
        partes.push(
          "('" +
            esc(id) +
            "','" +
            basico +
            "','" +
            basico +
            "','" +
            esc(razao.slice(0, 250)) +
            "')",
        )
        enviados++
        if (partes.length >= BLOCO) enviar()
      }
      enviar()
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err), enviados: enviados })
    }

    const ms = new Date().getTime() - inicio
    return e.json(200, {
      sucesso: true,
      recebidos: linhas.length,
      enviados: enviados,
      ms: ms,
      porRegistroMs: enviados ? Math.round((ms / enviados) * 1000) / 1000 : 0,
    })
  },
  $apis.requireAuth(),
)
