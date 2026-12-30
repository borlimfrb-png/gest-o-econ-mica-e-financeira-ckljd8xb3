// Gera automaticamente o codigo sequencial por usuario (CO-001, CO-002, ...)
// ao criar uma nova conta. O codigo nunca muda apos criado e nao recicla
// codigos de contas excluidas. Mesmo padrao dos hooks de centros e plano de
// contas.
//
// DEFEITO QUE ORIGINOU ESTA VERSAO (30/12/2026) — "todas as contas aparecem
// com CO-1000": o maior numero era descoberto com ORDENACAO TEXTUAL do campo
// codigo. Como texto, 'CO-999' e MAIOR que 'CO-1000' (na 3a posicao '9' > '1').
// Pior: 'CO-999' tambem cai dentro do filtro de faixa
// ('codigo >= CO-1000 && codigo <= CO-9999'), e ordenado por -codigo ele vem
// como o primeiro resultado dessa faixa — a sonda entao lia 999 e nunca via os
// CO-1000 ja gravados. Resultado: o hook calculava 999 + 1 = 1000 e gravava
// CO-1000 em TODA conta nova, para sempre. Uma empresa importada ficou com 214
// contas e o mesmo codigo.
//
// CORRECAO: nenhuma decisao depende de comparacao textual. O hook percorre os
// codigos da empresa (somente os campos codigo e sequencia, 500 por pagina) e
// calcula o maior numero em aritmetica. E mais consultas que a tentativa
// anterior, mas e a unica forma correta enquanto existirem codigos de larguras
// diferentes convivendo no mesmo campo de texto. Com uma empresa de ~200
// contas isso custa 1 pagina.
onRecordCreate((e) => {
  const record = e.record

  let userId = record.getString('user')
  if (!userId) {
    return e.next()
  }

  const empresaId = record.getString('empresa')

  // Escopo do codigo: por EMPRESA quando o registro pertence a uma (o codigo
  // e sequencial dentro da empresa, igual ao PC- da plano_contas); por usuario
  // apenas quando nao houver empresa.
  let filtro = 'user = {:uid}'
  let params = { uid: userId }
  if (empresaId) {
    filtro = 'user = {:uid} && empresa = {:empresaId}'
    params = { uid: userId, empresaId: empresaId }
  }

  let maxN = 0
  const considerarCodigo = (codigo) => {
    if (!codigo) return
    const s = String(codigo)
    if (s.indexOf('CO-') !== 0) return
    const num = parseInt(s.slice(3), 10)
    if (!isNaN(num) && num > maxN) maxN = num
  }

  // Paginacao com apenas os campos necessarios. Para no maximo em 200 paginas
  // (100.000 contas) como trava de seguranca contra laco infinito.
  let pagina = 1
  let continuar = true
  while (continuar && pagina <= 200) {
    let lote = null
    try {
      lote = $app.findRecordsByFilter('contas', filtro, 'id', 500, (pagina - 1) * 500, params)
    } catch (_) {
      break
    }
    if (!lote || lote.length === 0) break

    for (const r of lote) {
      considerarCodigo(r.getString('codigo'))
      // O campo numerico sequencia, quando preenchido, tambem conta (protege
      // contra codigo editado a mao com numero menor).
      try {
        const seq = r.getFloat('sequencia')
        if (seq && seq > maxN) maxN = Math.floor(seq)
      } catch (_) {}
    }

    if (lote.length < 500) continuar = false
    pagina++
  }

  const proximo = maxN + 1
  record.set('codigo', 'CO-' + String(proximo).padStart(3, '0'))
  record.set('sequencia', proximo)

  e.next()
}, 'contas')
