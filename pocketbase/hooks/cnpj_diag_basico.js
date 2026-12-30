// Diagnostico da base de CNPJ: mostra, para um CNPJ basico, quantas linhas
// existem em cnpj_empresas e qual a razao social gravada.
//
// Existe porque o envio reportava "enviados: 6" e a consulta continuava sem a
// razao social: era preciso ver o que estava de fato na tabela, em vez de supor.
// So admin. Devolve no maximo 5 linhas por basico, para nao expor a base.
//
// GET /backend/v1/cnpj/diag-basico?b=43409693
routerAdd(
  'GET',
  '/backend/v1/cnpj/diag-basico',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }
    const b = String(e.request.url.query().get('b') || '').replace(/\D/g, '')
    if (b.length !== 8) {
      return e.json(400, { sucesso: false, erro: 'Informe os 8 digitos.' })
    }
    try {
      const achados = $app.findRecordsByFilter('cnpj_empresas', 'cnpj_basico = {:b}', '', 5, 0, {
        b: b,
      })
      const linhas = []
      for (let i = 0; i < achados.length; i++) {
        linhas.push({
          id: achados[i].id,
          basico: achados[i].getString('cnpj_basico'),
          razao: achados[i].getString('razao_social'),
          tam_razao: (achados[i].getString('razao_social') || '').length,
        })
      }
      return e.json(200, { basico: b, encontrados: achados.length, linhas: linhas })
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err) })
    }
  },
  $apis.requireAuth(),
)
