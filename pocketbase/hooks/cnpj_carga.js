// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// Grava em cnpj_empresas: cnpj_basico (texto de 8 dígitos, preserva zeros à
// esquerda) + basico_num (o mesmo valor como inteiro) + razão social.
//
// POR QUE EXISTE O CAMPO NUMÉRICO (medido em 30/12/2026):
// Com o índice único apenas sobre o texto `cnpj_basico`, o `INSERT OR IGNORE`
// não aproveitava o índice e varria a tabela para cada linha do lote. Um lote de
// 20.000 linhas com 5,4 milhões de registros levava 45 a 59 s — carga
// quadrática, ~8 horas para São Paulo inteiro. O índice único foi movido para
// `basico_num` (migração 0139): comparação de inteiro em B-tree é logarítmica e
// o conflito passa a ser detectado pelo índice.
//
// Nada aqui usa `WHERE NOT EXISTS`: essa forma também varria a tabela.
//
// NOTAS DE RUNTIME (goja), aprendidas na marra:
//  - `$app.db()` não tem runInTransaction;
//  - `q.bind(escalar)` não funciona (só `q.bind({nome: valor})`);
//  - `.one()` e `.all()` estouram 500 — somente `.execute()` é confiável.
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
    const esc = (txt) => String(txt || '').replace(/'/g, "''")
    const BLOCO = 250

    try {
      let partes = []

      const enviar = () => {
        if (partes.length === 0) return
        const sql =
          'INSERT OR IGNORE INTO cnpj_empresas (id, cnpj_basico, basico_num, razao_social) VALUES ' +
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

        // basico_num sem aspas: vai como número para o SQLite.
        partes.push(
          "('" +
            esc($security.randomString(15)) +
            "','" +
            basico +
            "'," +
            parseInt(basico, 10) +
            ",'" +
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
