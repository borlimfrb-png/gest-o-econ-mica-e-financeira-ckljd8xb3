// Carga de ESTABELECIMENTOS (contato/endereço) da base aberta da Receita.
//
// POST /backend/v1/cnpj/carga-estab
//   { linhas: "cnpj|basico|fantasia|situacao|cnae|logradouro|numero|bairro|cep|uf|municipio" }
//
// Grava em cnpj_estabelecimentos (CNPJ de 14 dígitos). A razão social fica em
// cnpj_empresas, ligada pelo CNPJ básico — a consulta junta as duas.
//
// DESEMPENHO (medido em 30/12/2026): este caminho insere 11 colunas por linha,
// contra 3 do de empresas, e custa ~3,5 ms por linha mesmo em lotes pequenos.
// Duas medidas que ajudam e estão aplicadas aqui:
//   - o `id` é o próprio CNPJ com prefixo ("s" + 14 dígitos), em vez de
//     $security.randomString por linha: 20.000 chamadas de geração de string
//     aleatória no goja custam caro e não servem para nada, já que o CNPJ é
//     único por definição (o índice é UNIQUE sobre cnpj_completo);
//   - bloco de 200 linhas por INSERT, que foi o melhor tamanho medido.
// Quem envia deve usar lotes de 500 a 2.000 linhas; acima disso o custo por
// linha sobe (montar o SQL grande em JavaScript é o gargalo, não o banco).
//
// Idempotência: INSERT OR IGNORE pelo índice único de cnpj_completo.
//
// NOTAS DE RUNTIME (goja): sem runInTransaction; `bind` só com objeto nomeado;
// `.one()` e `.all()` estouram 500 — só `.execute()` é confiável.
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
        const sql =
          'INSERT OR IGNORE INTO cnpj_estabelecimentos ' +
          '(id, cnpj_completo, cnpj_basico, nome_fantasia, situacao, cnae, uf, municipio, cep, logradouro, numero, bairro) VALUES ' +
          partes.join(',')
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

        // id = "s" + 14 dígitos = 15 caracteres. O PocketBase exige id de 15
        // chars; um id mais curto faz o INSERT falhar dentro do `execute()` sem
        // devolver erro ao JS, e a linha simplesmente não entra.
        partes.push(
          "('s" +
            cnpj +
            "','" +
            cnpj +
            "','" +
            basico +
            "','" +
            esc(String(c[2] || '').slice(0, 250)) +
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
