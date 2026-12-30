// Gravação de razão social pelo ORM, com o erro real de volta.
//
// POR QUE EXISTE: a carga em massa (cnpj_carga.js) usa SQL direto com
// `.execute()`, e o `.execute()` do JSVM NÃO devolve erro de constraint — a rota
// responde "sucesso" e a linha não entra. Serve para cadastrar poucas linhas e
// enxergar o erro, não para carga em massa.
//
// DEFEITO ENCONTRADO E CORRIGIDO AQUI (30/12/2026): a coleção cnpj_empresas tem
// uma coluna `basico_num` (inteiro, índice UNIQUE) que sobrou da tentativa de
// migração 0139. Ela NÃO é preenchida pelos INSERTs em SQL, então:
//   - as linhas gravadas em massa ficam com basico_num = NULL;
//   - ao regravar pelo ORM uma linha cujo basico_num já existe em OUTRO registro
//     (mesmo básico, id diferente), o banco recusa com
//     "basico_num: Value must be unique" — e por isso a razão social "sumia".
// A correção: procurar o registro existente por id, por cnpj_basico E por
// basico_num antes de criar, e gravar sempre os três campos juntos. Assim a
// linha antiga é atualizada em vez de duplicada.
//
// POST /backend/v1/cnpj/salvar  { linhas: "cnpj_basico|razao_social" }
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
      const numero = parseInt(basico, 10)

      // Procura o registro existente por três caminhos, do mais específico ao
      // mais amplo. Sem isso a gravação colide com basico_num.
      let rec = null

      // a) pelo id determinístico
      try {
        rec = $app.findRecordById('cnpj_empresas', 'e' + basico + '000000')
      } catch (_) {}

      // b) pelo básico em texto
      if (!rec) {
        try {
          const a = $app.findRecordsByFilter('cnpj_empresas', 'cnpj_basico = {:b}', '', 1, 0, {
            b: basico,
          })
          if (a.length > 0) rec = a[0]
        } catch (_) {}
      }

      // c) pelo número (a coluna que veio da migração 0139)
      if (!rec) {
        try {
          const a = $app.findRecordsByFilter('cnpj_empresas', 'basico_num = {:n}', '', 1, 0, {
            n: numero,
          })
          if (a.length > 0) rec = a[0]
        } catch (_) {}
      }

      if (!rec) {
        rec = new Record(col)
        rec.id = 'e' + basico + '000000'
      }

      try {
        // Os três campos juntos: um sem o outro reabre a colisão.
        rec.set('cnpj_basico', basico)
        rec.set('basico_num', numero)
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
