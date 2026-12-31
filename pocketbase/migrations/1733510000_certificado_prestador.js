/**
 * Alinha o cadastro do certificado com a empresa prestadora.
 *
 * POR QUE ESTE HOOK EXISTE
 * O certificado A1 estava sendo gravado num identificador de empresa diferente do
 * que a emissao usa como prestadora, entao o sistema dizia "sem certificado" mesmo
 * com o A1 carregado. O hook on_nfse_certificado.js passou a resolver o dono pelo
 * CNPJ da Minha Empresa; esta migracao conserta o que ja estava gravado, apontando
 * o registro existente para o cadastro cujo CNPJ e o da Minha Empresa.
 *
 * Regra: o A1 pertence a quem ASSINA a DPS (o prestador). Nada e apagado — apenas
 * a referencia `empresa` do certificado e corrigida.
 */
migrate(
  (app) => {
    try {
      // CNPJ da Minha Empresa (o prestador que assina)
      let cnpjPrest = ''
      try {
        const minhas = app.findRecordsByFilter('minha_empresa', '', '-created', 1, 0)
        if (minhas.length > 0) cnpjPrest = minhas[0].getString('cnpj')
      } catch (_) {}
      const alvo = String(cnpjPrest || '').replace(/[^0-9]/g, '')
      if (!alvo) return

      // Acha o cadastro de empresas com esse CNPJ
      let empresaId = ''
      try {
        const lista = app.findRecordsByFilter('empresas', '', '', 300, 0)
        for (let i = 0; i < lista.length; i++) {
          const c = String(lista[i].getString('cnpj') || '').replace(/[^0-9]/g, '')
          if (c === alvo) {
            empresaId = lista[i].id
            break
          }
        }
      } catch (_) {}
      if (!empresaId) return

      // Aponta para esse cadastro todo certificado que ainda esteja em outro id
      const certs = app.findRecordsByFilter('certificados_digitais', '', '', 50, 0)
      for (let i = 0; i < certs.length; i++) {
        const cert = certs[i]
        const atual = cert.getString('empresa')
        if (atual && atual !== empresaId) {
          cert.set('empresa', empresaId)
          app.save(cert)
        }
      }
    } catch (err) {
      console.log('[migracao certificado->prestador] aviso:', err)
    }
  },
  (app) => {
    // Sem volta: a referencia antiga era justamente o defeito.
  },
)
