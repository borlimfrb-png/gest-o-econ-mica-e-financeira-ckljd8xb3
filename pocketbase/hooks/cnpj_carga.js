// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// Grava na coleção cnpj_empresas, que guarda só o que é de empresa:
// cnpj_basico (8 dígitos) + razão social. O estabelecimento (CNPJ de 14 dígitos,
// fantasia e endereço) vive em cnpj_estabelecimentos, carregado pelo hook
// cnpj_carga_estab.js.
//
// Separar as duas era necessário: a primeira versão guardava tudo numa tabela e
// o campo de CNPJ completo, obrigatório, impedia gravar as linhas de empresa.
//
// Idempotência: a cada bloco, o NOT EXISTS sobre cnpj_basico evita duplicar
// quando o mesmo arquivo é carregado duas vezes.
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
        const valores = []
        for (let i = 0; i < bases.length; i++) {
          const b = bases[i]
          valores.push(
            "('" + esc($security.randomString(15)) + "','" + b.basico + "','" + esc(b.razao) + "')",
          )
        }
        const sql =
          'INSERT INTO cnpj_empresas (id, cnpj_basico, razao_social) ' +
          'SELECT column1, column2, column3 FROM (VALUES ' +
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
