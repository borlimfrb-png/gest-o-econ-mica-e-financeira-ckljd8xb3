// Teste de carga: mede quanto tempo o PocketBase leva para inserir um lote de
// registros na coleção cnpj_empresas e se há limite prático por requisição.
//
// POST /backend/v1/cnpj/lote   { registros: [{cnpj_basico, razao_social}] }
// Resposta: quantos entraram e quanto tempo levou.
//
// Existe para decidir o tamanho do lote da carga completa da base aberta da
// Receita (71 milhões de empresas no país; carregamos só o que o escritório
// usa). Se o PocketBase não aguentar alguns milhares por requisição, a
// estratégia muda.
routerAdd(
  'POST',
  '/backend/v1/cnpj/lote',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }

    const body = e.requestInfo().body || {}
    const registros = body.registros || []
    if (!Array.isArray(registros) || registros.length === 0) {
      return e.json(400, { sucesso: false, erro: 'Envie registros.' })
    }
    if (registros.length > 5000) {
      return e.json(400, { sucesso: false, erro: 'Maximo de 5000 registros por lote.' })
    }

    const inicio = new Date().getTime()
    let gravados = 0
    const erros = []

    const col = $app.findCollectionByNameOrId('cnpj_empresas')

    for (let i = 0; i < registros.length; i++) {
      const r = registros[i]
      try {
        const rec = new Record(col)
        rec.set(
          'cnpj_basico',
          String(r.cnpj_basico || '')
            .replace(/\D/g, '')
            .padStart(8, '0'),
        )
        rec.set('razao_social', String(r.razao_social || '').slice(0, 250))
        if (r.nome_fantasia) rec.set('nome_fantasia', String(r.nome_fantasia).slice(0, 250))
        if (r.cnpj_completo) rec.set('cnpj_completo', String(r.cnpj_completo))
        if (r.situacao) rec.set('situacao', String(r.situacao))
        if (r.cnae) rec.set('cnae', String(r.cnae))
        if (r.uf) rec.set('uf', String(r.uf))
        if (r.municipio) rec.set('municipio', String(r.municipio))
        if (r.cep) rec.set('cep', String(r.cep))
        if (r.logradouro) rec.set('logradouro', String(r.logradouro))
        if (r.numero) rec.set('numero', String(r.numero))
        if (r.bairro) rec.set('bairro', String(r.bairro))
        if (r.telefone) rec.set('telefone', String(r.telefone))
        if (r.email) rec.set('email', String(r.email))
        $app.save(rec)
        gravados++
      } catch (err) {
        if (erros.length < 5) erros.push(String(err))
      }
    }

    const ms = new Date().getTime() - inicio
    return e.json(200, {
      sucesso: true,
      recebidos: registros.length,
      gravados: gravados,
      ms: ms,
      porRegistroMs: registros.length ? Math.round((ms / registros.length) * 100) / 100 : 0,
      erros: erros,
    })
  },
  $apis.requireAuth(),
)
