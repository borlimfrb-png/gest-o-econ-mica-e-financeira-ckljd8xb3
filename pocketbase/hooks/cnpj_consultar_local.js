// Consulta de CNPJ pela base local (dados abertos da Receita Federal).
//
// Rota: GET /backend/v1/cnpj/local/consultar?cnpj=00000000000191
// Caminho proprio porque /backend/v1/cnpj/consultar ja e o da integracao Serpro.
//
// ACHADO DE RUNTIME (30/12/2026), que custou varias tentativas: no JSVM do
// PocketBase 0.22, `$app.db().newQuery(...).one()` e `.all()` estouram 500
// ("Invalid variable type: must be a pointer" / erro generico do router). O que
// funciona e `.execute()` combinado com `$app.findRecordsByFilter`, que ja
// devolve registros tipados. Entao: a LEITURA usa o ORM ($app.findRecordsByFilter),
// que e estavel; a ESCRITA em massa usa SQL com .execute(), que tambem funciona
// (medido: 20.000 linhas em 394 ms).
routerAdd(
  'GET',
  '/backend/v1/cnpj/local/consultar',
  (e) => {
    const authRecord = e.auth
    if (!authRecord) {
      return e.json(401, { sucesso: false, erro: 'Sessao necessaria.' })
    }

    const cnpj = String(e.request.url.query().get('cnpj') || '').replace(/\D/g, '')
    if (cnpj.length !== 14) {
      return e.json(400, { sucesso: false, erro: 'Informe os 14 digitos do CNPJ.' })
    }

    const base = cnpj.substring(0, 8)

    // 1) CNPJ completo (estabelecimento exato).
    let registro = null
    try {
      const achados = $app.findRecordsByFilter('cnpj_empresas', 'cnpj_completo = {:c}', '', 1, 0, {
        c: cnpj,
      })
      if (achados.length > 0) registro = achados[0]
    } catch (_) {}

    // 2) Sem o estabelecimento: pelo prefixo da empresa (matriz ja carregada).
    if (!registro) {
      try {
        const porBase = $app.findRecordsByFilter(
          'cnpj_empresas',
          'cnpj_basico = {:b}',
          'cnpj_completo',
          1,
          0,
          { b: base },
        )
        if (porBase.length > 0) registro = porBase[0]
      } catch (_) {}
    }

    if (!registro) {
      return e.json(404, {
        sucesso: false,
        base: 'local',
        erro: 'CNPJ nao encontrado na base local.',
      })
    }

    const txt = (campo) => {
      try {
        return registro.getString(campo) || ''
      } catch (_) {
        return ''
      }
    }

    return e.json(200, {
      sucesso: true,
      base: 'local',
      dados: {
        cnpj: txt('cnpj_completo') || cnpj,
        cnpj_basico: txt('cnpj_basico'),
        razao_social: txt('razao_social'),
        nome_fantasia: txt('nome_fantasia'),
        situacao: txt('situacao'),
        cnae: txt('cnae'),
        uf: txt('uf'),
        municipio: txt('municipio'),
        cep: txt('cep'),
        logradouro: txt('logradouro'),
        numero: txt('numero'),
        bairro: txt('bairro'),
        telefone: txt('telefone'),
        email: txt('email'),
      },
    })
  },
  $apis.requireAuth(),
)
