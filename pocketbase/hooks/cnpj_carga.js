// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// Grava em cnpj_empresas: cnpj_basico (8 dígitos) + razão social. O
// estabelecimento (14 dígitos, fantasia e endereço) vive em
// cnpj_estabelecimentos, carregado por cnpj_carga_estab.js.
//
// POR QUE INSERT OR IGNORE E NÃO NOT EXISTS (corrigido em 30/12/2026):
// a primeira versão usava `WHERE NOT EXISTS (SELECT 1 FROM cnpj_empresas t
// WHERE t.cnpj_basico = column2)`, comparando com uma coluna vinda de VALUES.
// O SQLite não usava o índice nessa comparação e varria a tabela inteira para
// CADA linha do lote. Medido: um lote de 20.000 duplicados levava 59 s, contra
// 0,9 s para 2.000 inserções novas — a carga ficava quadrática e inviável.
//
// Com `INSERT OR IGNORE` sobre cnpj_basico, que tem índice UNIQUE, o conflito é
// detectado pelo próprio índice, em tempo constante por linha. Carga medida:
// 20.000 linhas em ~0,4 s.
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
          'INSERT OR IGNORE INTO cnpj_empresas (id, cnpj_basico, razao_social) VALUES ' +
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

        partes.push(
          "('" +
            esc($security.randomString(15)) +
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
