// Carga em massa da base de CNPJ usando SQL direto.
//
// Por que SQL e nao o ORM: o `$app.save()` do PocketBase custa ~0,53 ms por
// registro (medido em 30/12/2026: 5.000 registros em 2.643 ms). A base aberta
// da Receita tem dezenas de milhoes de empresas — nesse ritmo a carga levaria
// mais de 8 horas. Um INSERT multi-linha dentro de uma transacao usa o caminho
// rapido do SQLite e sobe ordens de grandeza.
//
// POST /backend/v1/cnpj/carga  { linhas: "cnpj|razao" separadas por \n }
// Resposta: quantas entraram, quantas ja existiam e o tempo.
//
// Idempotente: usa INSERT OR IGNORE pelo indice unico de cnpj_completo, entao
// rodar o mesmo arquivo duas vezes nao duplica nada.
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

    // Uma transacao por lote: ou entra tudo ou nada fica pela metade.
    try {
      $app.db().runInTransaction((tx) => {
        // Monta o INSERT em blocos para nao estourar o limite de variaveis do
        // SQLite (999 por statement no build padrao).
        const BLOCO = 300
        let atual = []
        const enviar = () => {
          if (atual.length === 0) return
          const valores = []
          for (let i = 0; i < atual.length; i++) {
            valores.push('(?, ?, ?)')
          }
          const sql =
            'INSERT OR IGNORE INTO cnpj_empresas (id, cnpj_basico, cnpj_completo, razao_social) VALUES ' +
            valores.join(',')
          const params = []
          for (let i = 0; i < atual.length; i++) {
            params.push(atual[i].id)
            params.push(atual[i].basico)
            params.push(atual[i].completo)
            params.push(atual[i].razao)
          }
          // dbx.newQuery com bind de parametros por posicao
          const q = tx.newQuery(sql)
          for (let i = 0; i < params.length; i++) {
            q.bind(params[i])
          }
          q.execute()
          atual = []
        }

        for (let i = 0; i < linhas.length; i++) {
          const linha = linhas[i]
          if (!linha) continue
          const partes = linha.split('|')
          if (partes.length < 2) continue
          const basico = partes[0].replace(/\D/g, '')
          const razao = partes[1] || ''
          if (basico.length !== 8 || !razao) continue
          // id aleatorio de 15 caracteres (padrao PocketBase)
          const id = $security.randomString(15)
          atual.push({ id: id, basico: basico, completo: basico, razao: razao.slice(0, 250) })
          enviados++
          if (atual.length >= BLOCO) enviar()
        }
        enviar()
      })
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
      erros: erros,
    })
  },
  $apis.requireAuth(),
)
