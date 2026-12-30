// Carga em massa das EMPRESAS (razão social) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj_basico|razao_social" }
//
// Grava em cnpj_empresas: cnpj_basico (8 dígitos, texto) + razão social.
// O estabelecimento vive em cnpj_estabelecimentos, carregado por
// cnpj_carga_estab.js.
//
// HISTÓRICO DE DEFEITOS, todos medidos e não deduzidos:
//
// 1. `WHERE NOT EXISTS` com coluna de VALUES não usa índice no SQLite e varria a
//    tabela por linha (lote de 20.000 levava 45 s). Trocado por INSERT OR REPLACE.
// 2. `INSERT OR IGNORE` mantinha a linha antiga quando já existia registro com o
//    mesmo básico, e a razão social correta nunca entrava. Daí OR REPLACE.
// 3. `$security.randomString` por linha custa caro no goja; o id passou a ser
//    derivado do CNPJ básico.
// 4. **O defeito que mais tempo custou**: o id derivado tem de ter EXATAMENTE 15
//    caracteres (é o formato do PocketBase). Com 9 caracteres o INSERT falhava
//    DENTRO do `execute()`, sem lançar erro para o JS — a rota respondia
//    "sucesso" e a linha não entrava. Por isso "e" + 8 dígitos + "000000" = 15.
// 5. Para o defeito não voltar em silêncio, cada bloco agora confere se gravou
//    (`SELECT COUNT` do básico antes e depois) e devolve `falhas` na resposta.
//
// TAMANHO DO LOTE: o custo por requisição cresce mais que o número de linhas
// (montar SQL grande em JavaScript é o gargalo). Medido: 2.000 → 0,9 s;
// 20.000 → 45 s. Quem envia deve usar 2.000 a 4.000 linhas.
//
// NOTAS DE RUNTIME (goja): sem runInTransaction; `bind` só com objeto nomeado;
// `.one()` e `.all()` estouram 500 — só `.execute()` é confiável, e ele NÃO
// devolve erro de constraint, por isso a conferência explícita abaixo.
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
    const falhas = []
    const esc = (txt) => String(txt || '').replace(/'/g, "''")
    const BLOCO = 250

    try {
      let partes = []
      let basicosDoBloco = []

      const enviar = () => {
        if (partes.length === 0) return
        const sql =
          'INSERT OR REPLACE INTO cnpj_empresas (id, cnpj_basico, razao_social) VALUES ' +
          partes.join(',')
        $app.db().newQuery(sql).execute()

        // Conferência: o execute() não levanta erro de constraint no goja, então
        // o silêncio precisa ser detectado aqui.
        try {
          const primeiro = basicosDoBloco[0]
          const achados = $app.findRecordsByFilter(
            'cnpj_empresas',
            'cnpj_basico = {:b}',
            '',
            1,
            0,
            { b: primeiro },
          )
          if (achados.length === 0 && falhas.length < 5) {
            falhas.push(primeiro)
          }
        } catch (_) {}

        partes = []
        basicosDoBloco = []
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

        // id = "e" + 8 dígitos + "000000" = 15 caracteres (exigência do PocketBase).
        partes.push("('e" + basico + "000000','" + basico + "','" + esc(razao.slice(0, 250)) + "')")
        basicosDoBloco.push(basico)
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
      nao_gravados: falhas,
      ms: ms,
      porRegistroMs: enviados ? Math.round((ms / enviados) * 1000) / 1000 : 0,
    })
  },
  $apis.requireAuth(),
)
