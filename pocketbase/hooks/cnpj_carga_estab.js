// Carga de ESTABELECIMENTOS (dados de contato/endereço) na base de CNPJ.
//
// Complementa cnpj_carga.js: aquele grava a razão social (arquivo EMPRESAS), e
// este grava o que o cadastro de fornecedor usa de verdade — nome fantasia,
// situação, CNAE, endereço e município (arquivo ESTABELECIMENTOS).
//
// POST /backend/v1/cnpj/carga-estab  { linhas: "cnpj|basico|fantasia|situacao|cnae|logradouro|numero|bairro|cep|uf|municipio" }
//
// Estratégia: UPDATE do registro existente pelo cnpj_completo; se não existir
// (estabelecimento de empresa que não está na base), INSERT. O UPDATE usa
// índice único, então é barato. Escapa aspas como no outro hook.
routerAdd(
  'POST',
  '/backend/v1/cnpj/carga-estab',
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
    const BLOCO = 200

    try {
      let partes = []

      const enviar = () => {
        if (partes.length === 0) return
        // UPSERT pelo índice único de cnpj_completo: atualiza o que existe e
        // insere o que falta, numa única instrução por bloco.
        const sql =
          'INSERT INTO cnpj_empresas ' +
          '(id, cnpj_completo, cnpj_basico, razao_social, nome_fantasia, situacao, cnae, uf, municipio, cep, logradouro, numero, bairro) VALUES ' +
          partes.join(',') +
          ' ON CONFLICT(cnpj_completo) DO UPDATE SET ' +
          'nome_fantasia=excluded.nome_fantasia, situacao=excluded.situacao, cnae=excluded.cnae, ' +
          'uf=excluded.uf, municipio=excluded.municipio, cep=excluded.cep, ' +
          'logradouro=excluded.logradouro, numero=excluded.numero, bairro=excluded.bairro'
        $app.db().newQuery(sql).execute()
        partes = []
      }

      for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i]
        if (!linha) continue
        const c = linha.split('|')
        if (c.length < 11) continue
        const cnpj = String(c[0] || '').replace(/\D/g, '')
        const basico = String(c[1] || '').replace(/\D/g, '')
        if (cnpj.length !== 14 || basico.length !== 8) continue
        // razao_social e obrigatoria no schema: usa o fantasia quando não houver
        // (o UPDATE de um registro já existente mantém a razão real da EMPRESA).
        const fantasia = esc(String(c[2] || '').slice(0, 250))
        const razaoFallback = fantasia || 'SEM NOME FANTASIA'
        partes.push(
          "('" +
            esc($security.randomString(15)) +
            "','" +
            cnpj +
            "','" +
            basico +
            "','" +
            razaoFallback +
            "','" +
            fantasia +
            "','" +
            esc(String(c[3] || '').slice(0, 40)) +
            "','" +
            esc(String(c[4] || '').slice(0, 10)) +
            "','" +
            esc(String(c[9] || '').slice(0, 2)) +
            "','" +
            esc(String(c[10] || '').slice(0, 120)) +
            "','" +
            esc(String(c[8] || '').slice(0, 8)) +
            "','" +
            esc(String(c[5] || '').slice(0, 200)) +
            "','" +
            esc(String(c[6] || '').slice(0, 20)) +
            "','" +
            esc(String(c[7] || '').slice(0, 120)) +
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
