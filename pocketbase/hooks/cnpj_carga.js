// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// MODELAGEM (corrigida em 30/12/2026): a coleção cnpj_empresas guarda DOIS tipos
// de linha, distinguidos pelo preenchimento de cnpj_completo:
//
//   EMPRESA         → cnpj_basico (8), cnpj_completo NULL, razao_social.
//                     Vem do arquivo EMPRESAS.
//   ESTABELECIMENTO → cnpj_completo (14), cnpj_basico (8), nome_fantasia,
//                     situacao, CNAE e endereço. Vem de ESTABELECIMENTOS.
//
// A primeira versão gravava o CNPJ básico também em cnpj_completo e por isso a
// consulta por 14 dígitos nunca encontrava nada. O índice UNIQUE em
// cnpj_completo aceita vários NULLs no SQLite, então as linhas de empresa
// convivem sem conflito.
//
// Idempotência: `INSERT OR IGNORE` não protege linha com NULL. Cada bloco leva a
// cláusula `WHERE NOT EXISTS (...)` com o VALUES conforme a sintaxe do SQLite —
// `INSERT INTO t (cols) SELECT * FROM (VALUES (...),(...)) WHERE NOT EXISTS`.
// NÃO existe coluna `criado`/`alterado` no INSERT: são autodate, preenchidas pelo
// PocketBase; passá-las pelo SQL quebra.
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
      let bases = []

      const enviar = () => {
        if (bases.length === 0) return
        // Um VALUES por bloco; o NOT EXISTS usa o próprio VALUES como origem,
        // evitando repetir o SELECT para cada linha.
        const valores = []
        for (let i = 0; i < bases.length; i++) {
          const b = bases[i]
          valores.push(
            "('" +
              esc($security.randomString(15)) +
              "','" +
              b.basico +
              "',NULL,'" +
              esc(b.razao) +
              "')",
          )
        }
        const sql =
          'INSERT INTO cnpj_empresas (id, cnpj_basico, cnpj_completo, razao_social) ' +
          'SELECT column1, column2, column3, column4 FROM (VALUES ' +
          valores.join(',') +
          ') WHERE NOT EXISTS (SELECT 1 FROM cnpj_empresas t WHERE t.cnpj_basico = column2)'
        $app.db().newQuery(sql).execute()
        bases = []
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
        bases.push({ basico: basico, razao: razao.slice(0, 250) })
        enviados++
        if (bases.length >= BLOCO) enviar()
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
