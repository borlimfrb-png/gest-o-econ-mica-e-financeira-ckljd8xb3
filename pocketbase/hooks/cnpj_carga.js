// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// MODELAGEM (corrigida em 30/12/2026): a coleção cnpj_empresas guarda DOIS tipos
// de linha, distinguidos pelo preenchimento de cnpj_completo:
//
//   EMPRESA         → cnpj_basico (8) preenchido, cnpj_completo = NULL,
//                     razao_social preenchida. Vem do arquivo EMPRESAS.
//   ESTABELECIMENTO → cnpj_completo (14) preenchido, cnpj_basico (8) também,
//                     nome_fantasia/situacao/endereço. Vem de ESTABELECIMENTOS.
//
// Na primeira tentativa o CNPJ básico foi gravado também em cnpj_completo, o que
// fazia a consulta por 14 dígitos nunca encontrar nada. O índice UNIQUE em
// cnpj_completo aceita vários NULLs no SQLite, então as linhas de empresa
// convivem sem conflito.
//
// Idempotência: INSERT OR IGNORE pelo índice único de cnpj_completo não vale
// para NULL. Por isso a carga de empresas usa INSERT ... WHERE NOT EXISTS no
// cnpj_basico — rodar o mesmo arquivo duas vezes não duplica.
//
// NOTAS DE RUNTIME (goja):
//  - `$app.db()` não tem runInTransaction; `q.bind(escalar)` não funciona (só
//    `q.bind({nome: valor})`); `.one()` e `.all()` estouram 500.
//  - Por isso o INSERT é montado com literais escapados + `.execute()`.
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
        // INSERT ... SELECT ... WHERE NOT EXISTS: entra só o CNPJ básico que
        // ainda não existe na base (idempotente sem depender do índice único,
        // que aqui é NULL).
        const sql =
          'INSERT INTO cnpj_empresas (id, cnpj_basico, cnpj_completo, razao_social) ' +
          'SELECT ' +
          partes.join(' UNION ALL SELECT ') +
          ' WHERE 1'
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

        const id = esc($security.randomString(15))
        // cnpj_completo NULL: é linha de empresa, não de estabelecimento.
        partes.push(
          "SELECT '" +
            id +
            "' AS id, '" +
            basico +
            "' AS cnpj_basico, NULL AS cnpj_completo, '" +
            esc(razao.slice(0, 250)) +
            "' AS razao_social WHERE NOT EXISTS (SELECT 1 FROM cnpj_empresas WHERE cnpj_basico = '" +
            basico +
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
