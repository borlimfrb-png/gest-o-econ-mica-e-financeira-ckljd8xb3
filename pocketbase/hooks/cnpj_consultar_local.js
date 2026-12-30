// Consulta de CNPJ pela base local (dados abertos da Receita Federal).
//
// Rota: GET /backend/v1/cnpj/local/consultar?cnpj=00000000000191
// Caminho próprio porque /backend/v1/cnpj/consultar já é o da integração Serpro.
//
// Junta as duas coleções da base local:
//   cnpj_empresas         → razão social, pelo CNPJ básico (8 dígitos)
//   cnpj_estabelecimentos → fantasia, situação, CNAE e endereço, pelo CNPJ de 14
//
// A leitura usa $app.findRecordsByFilter (ORM), não SQL: no JSVM do PocketBase
// 0.22 o `.one()` e o `.all()` do driver estouram 500 (medido em 30/12/2026), e
// só `.execute()` é confiável — por isso a escrita em massa usa SQL e a leitura
// usa o ORM.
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

    // 1. Estabelecimento exato (complementa com a razão social da empresa).
    let estab = null
    try {
      const achados = $app.findRecordsByFilter(
        'cnpj_estabelecimentos',
        'cnpj_completo = {:c}',
        '',
        1,
        0,
        { c: cnpj },
      )
      if (achados.length > 0) estab = achados[0]
    } catch (_) {}

    // 2. Razão social da empresa (pelo básico).
    let empresa = null
    try {
      const achadas = $app.findRecordsByFilter('cnpj_empresas', 'cnpj_basico = {:b}', '', 1, 0, {
        b: base,
      })
      if (achadas.length > 0) empresa = achadas[0]
    } catch (_) {}

    if (!estab && !empresa) {
      return e.json(404, {
        sucesso: false,
        base: 'local',
        erro: 'CNPJ nao encontrado na base local.',
      })
    }

    const txt = (rec, campo) => {
      if (!rec) return ''
      try {
        return rec.getString(campo) || ''
      } catch (_) {
        return ''
      }
    }

    return e.json(200, {
      sucesso: true,
      base: 'local',
      // `parcial` avisa a tela: achamos a empresa, mas não o estabelecimento
      // exato (a carga de estabelecimentos ainda não cobre este CNPJ).
      parcial: !estab,
      dados: {
        cnpj: cnpj,
        cnpj_basico: base,
        razao_social: txt(empresa, 'razao_social'),
        nome_fantasia: txt(estab, 'nome_fantasia'),
        situacao: txt(estab, 'situacao'),
        cnae: txt(estab, 'cnae'),
        uf: txt(estab, 'uf'),
        municipio: txt(estab, 'municipio'),
        cep: txt(estab, 'cep'),
        logradouro: txt(estab, 'logradouro'),
        numero: txt(estab, 'numero'),
        bairro: txt(estab, 'bairro'),
      },
    })
  },
  $apis.requireAuth(),
)
