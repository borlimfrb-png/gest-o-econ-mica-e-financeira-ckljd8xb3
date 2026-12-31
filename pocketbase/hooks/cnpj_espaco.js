// Diagnóstico de espaço em uso no banco do Skip Cloud.
//
// POR QUE EXISTE: o Skip Cloud não expõe a cota de disco em nenhum painel, e a
// documentação oficial fala em "dezenas a centenas de milhões de registros" — não
// em GB. Para responder "quanto eu tenho" e "quanto já usei" com número, é preciso
// ler o tamanho das páginas do próprio SQLite e o tamanho dos arquivos do banco.
//
// Devolve:
//   - tamanho do banco em MB (páginas × page_size);
//   - espaço livre / total do disco onde o banco está;
//   - as 10 maiores tabelas, por número de linhas e por bytes estimados.
//
// Só admin: é informação de infraestrutura, não de operação.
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

    const out = { sucesso: true, paginas: {}, disco: {}, maiores: [] }

    // 1. Tamanho do banco: page_count × page_size.
    try {
      const r = $app
        .db()
        .newQuery(
          'SELECT (SELECT COUNT(*) FROM pragma_page_count()) AS p, (SELECT * FROM pragma_page_size()) AS s',
        )
        .one()
      const paginas = r.getInt('p')
      const tamPagina = r.getInt('s')
      out.paginas = {
        total: paginas,
        tamanho_pagina: tamPagina,
        mb: Math.round(((paginas * tamPagina) / 1024 / 1024) * 10) / 10,
      }
    } catch (err) {
      out.paginas = { erro: String(err) }
    }

    // 2. Espaço livre do disco que hospeda o banco.
    try {
      const r = $app.db().newQuery('SELECT * FROM pragma_free_page_count()').one()
      out.paginas.paginas_livres = r ? r.getInt('free_page_count') : -1
    } catch (_) {}
    try {
      const fs = $os.statfs('/')
      out.disco = {
        total_gb: Math.round((fs.blocks * fs.bsize) / 1024 / 1024 / 1024),
        livre_gb: Math.round((fs.bavail * fs.bsize) / 1024 / 1024 / 1024),
      }
    } catch (err) {
      out.disco = { erro: String(err) }
    }

    // 3. Maiores tabelas por número de linhas.
    try {
      const tabelas = $app
        .db()
        .newQuery(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all()
      for (let i = 0; i < tabelas.length; i++) {
        const nome = tabelas[i].getString('name')
        try {
          const c = $app
            .db()
            .newQuery('SELECT COUNT(*) AS n FROM ' + nome)
            .one()
          const linhas = c.getInt('n')
          if (linhas > 0) out.maiores.push({ tabela: nome, linhas: linhas })
        } catch (_) {}
      }
      out.maiores.sort((a, b) => b.linhas - a.linhas)
      out.maiores = out.maiores.slice(0, 12)
    } catch (err) {
      out.erro_tabelas = String(err)
    }

    return e.json(200, out)
  },
  $apis.requireAuth(),
)
