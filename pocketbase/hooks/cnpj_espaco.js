// Diagnóstico de espaço em uso no banco do Skip Cloud.
//
// POR QUE EXISTE: o Skip Cloud não mostra a cota de disco em painel nenhum, e a
// documentação oficial fala em "dezenas a centenas de milhões de registros" — não
// em GB. Para responder "quanto eu tenho e quanto já usei" com número real, esta
// rota conta as linhas de todas as tabelas.
//
// NOTA DE RUNTIME (aprendida na marra, 30/12/2026): `$app.db().newQuery(...).one()`
// e `.all()` NÃO são utilizáveis no JSVM — eles derrubam a requisição com 500 e o
// erro NÃO é capturável por try/catch (a primeira versão desta rota devolvia 500
// por causa disso). Só `.execute()` funciona, e ele não devolve linhas. Por isso
// aqui só se usa o ORM: `$app.countRecords()` e `$app.findRecordsByFilter()`.
//
// GET /backend/v1/cnpj/espaco
routerAdd(
  'GET',
  '/backend/v1/cnpj/espaco',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }

    // Coleções que interessam para a conta do espaço (as maiores).
    const nomes = [
      'cnpj_estabelecimentos',
      'cnpj_empresas',
      'lancamentos',
      'plano_contas',
      'contas',
      'centros',
      'empresas',
      'ecom_pedidos',
      'notas_fiscais',
      'recebiveis',
      'titulos_pagar',
      'titulos_receber',
      'movimentos_bancarios',
      'memoria_fornecedores_despesas',
      'agente_mensagens',
    ]

    const tabelas = []
    let totalLinhas = 0
    let totalBytes = 0

    for (let i = 0; i < nomes.length; i++) {
      try {
        const n = $app.countRecords(nomes[i])
        if (n > 0) {
          // Estimativa de bytes por tabela: busca uma amostra de até 200 registros
          // e mede o JSON serializado, extrapolando para o total. É estimativa,
          // não medida exata — serve para saber onde o espaço está.
          let media = 0
          try {
            const amostra = $app.findRecordsByFilter(nomes[i], '', '', 200, 0)
            let soma = 0
            for (let k = 0; k < amostra.length; k++) {
              soma += JSON.stringify(amostra[k]).length
            }
            media = amostra.length > 0 ? soma / amostra.length : 0
          } catch (_) {}
          const bytes = Math.round(media * n)
          tabelas.push({
            tabela: nomes[i],
            linhas: n,
            bytes_estimados: bytes,
            mb_estimado: Math.round((bytes / 1024 / 1024) * 10) / 10,
          })
          totalLinhas += n
          totalBytes += bytes
        }
      } catch (_) {}
    }

    tabelas.sort((a, b) => b.bytes_estimados - a.bytes_estimados)

    return e.json(200, {
      sucesso: true,
      total_linhas: totalLinhas,
      total_mb_estimado: Math.round((totalBytes / 1024 / 1024) * 10) / 10,
      tabelas: tabelas,
    })
  },
  $apis.requireAuth(),
)
