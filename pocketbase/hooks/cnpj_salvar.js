// Gravação de razão social pelo ORM, com o erro real de volta.
//
// POR QUE EXISTE: a carga em massa (cnpj_carga.js) usa SQL direto com
// `.execute()`, e o `.execute()` do JSVM NÃO devolve erro de constraint — a rota
// responde "sucesso" e a linha não entra. Cinco CNPJs do escritório caíam nesse
// silêncio e não havia como saber o motivo.
//
// Aqui a gravação é feita pelo ORM (`$app.save`), que lança exceção com o texto
// do problema (constraint, campo obrigatório, formato). Serve para cadastrar
// poucas linhas e enxergar o erro, não para carga em massa.
//
// POST /backend/v1/cnpj/salvar  { linhas: "cnpj_basico|razao_social" }
// Resposta: por linha, ok ou o texto do erro.
routerAdd(
  'POST',
  '/backend/v1/cnpj/salvar',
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
    if (linhas.length > 500) {
      return e.json(400, { sucesso: false, erro: 'Maximo de 500 linhas por vez.' })
    }

    const col = $app.findCollectionByNameOrId('cnpj_empresas')
    let ok = 0
    const resultados = []

    for (let i = 0; i < linhas.length; i++) {
      const linha = linhas[i]
      if (!linha) continue
      const sep = linha.indexOf('|')
      if (sep < 1) continue
      const basico = linha.substring(0, sep).replace(/\D/g, '')
      const razao = linha.substring(sep + 1).trim()
      if (basico.length !== 8 || !razao) continue

      // Se já existe, atualiza em vez de criar (o básico é único).
      let rec = null
      try {
        const achados = $app.findRecordsByFilter('cnpj_empresas', 'cnpj_basico = {:b}', '', 1, 0, {
          b: basico,
        })
        if (achados.length > 0) rec = achados[0]
      } catch (_) {}

      if (!rec) {
        rec = new Record(col)
        // id = "e" + 8 dígitos + "000000" = 15 caracteres (exigência do PocketBase).
        rec.id = 'e' + basico + '000000'
      }

      try {
        rec.set('cnpj_basico', basico)
        rec.set('razao_social', razao.slice(0, 250))
        $app.save(rec)
        ok++
        resultados.push({ basico: basico, ok: true })
      } catch (err) {
        resultados.push({ basico: basico, ok: false, erro: String(err) })
      }
    }

    return e.json(200, { sucesso: true, gravados: ok, resultados: resultados })
  },
  $apis.requireAuth(),
)
