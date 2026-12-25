// Conciliação automática do fluxo de caixa (módulo Financeiro).
//
// Ao gravar uma baixa de título (baixas_titulos — pagar OU receber) com
// conta_bancaria, cria automaticamente o movimento bancário correspondente:
// - tipo 'retirada' para baixa de pagar, 'deposito' para baixa de receber;
// - valor = valor_pago da baixa (não o total do título);
// - descrição "Baixa título a pagar Nº doc — Parte" (documento quando houver);
// - data = data_pagamento; vínculo: titulo_id + baixa_id;
// - nasce CONCILIADO (conciliado = true + conciliado_em) — é a baixa no
//   livro-caixa; o usuário só confirma contra o extrato se quiser.
//
// Estorno: ao EXCLUIR a baixa, remove o movimento vinculado (baixa_id),
// restaurando o saldo da conta.
//
// Idempotência: antes de criar, consulta por baixa_id — se já existe
// movimento para a baixa, não duplica (cobertura contra reprocessamento).
//
// Baixa SEM conta_bancaria: comportamento atual — nenhum movimento criado,
// nenhum erro.
//
// Regras críticas do projeto: TODA a lógica fica INLINE no corpo do callback
// (pool de VMs separado — nada de helpers top-level) e NUNCA usa
// Intl/toLocaleString (datas montadas à mão pt-BR, números crus).
//
// Nota: a gravação da baixa é direta da API (pb.collection('baixas_titulos')
// .create/.delete em titulosService) — por isso record hooks, não routerAdd.

onRecordAfterCreateSuccess((e) => {
  const record = e.record

  try {
    const contaBancariaId = record.getString('conta_bancaria')
    if (!contaBancariaId) {
      // Sem conta bancária: conciliação manual como sempre (sem erro).
      return e.next()
    }

    const baixaId = record.getString('id')
    const empresaId = record.getString('empresa')
    const userId = record.getString('user')
    const tipo = record.getString('tipo') // 'pagar' | 'receber'
    const tituloId = record.getString('titulo_id')
    const valorPago = record.getFloat('valor_pago')
    const dataPagamento = record.getString('data_pagamento')

    if (!empresaId || !tituloId || !(valorPago > 0)) {
      return e.next()
    }

    // ---- Idempotência: já existe movimento para esta baixa? ----------------
    try {
      const existentes = $app.findRecordsByFilter(
        'movimentos_bancarios',
        'baixa_id = {:baixaId}',
        '',
        1,
        0,
        { baixaId: baixaId },
      )
      if (existentes.length > 0) {
        return e.next() // movimento já criado — nunca duplicar
      }
    } catch (_) {}

    // ---- Título (parte/documento/conta do plano) ----------------------------
    // tipo 'pagar' → titulos_pagar; 'receber' → titulos_receber. Consultas
    // protegidas: se algo falhar, seguimos com rótulos genéricos (a baixa NUNCA
    // deve falhar por causa do movimento automático).
    let parte = ''
    let documento = ''
    let descricaoTitulo = ''
    let planoContaId = ''
    let centroId = ''
    try {
      const titulo = $app.findRecordById(
        tipo === 'receber' ? 'titulos_receber' : 'titulos_pagar',
        tituloId,
      )
      parte = titulo.getString('parte') || ''
      documento = titulo.getString('documento') || ''
      descricaoTitulo = titulo.getString('descricao') || ''
      planoContaId = titulo.getString('plano_conta') || ''
      centroId = titulo.getString('centro') || ''
    } catch (_) {}

    let rotuloTipo = 'a pagar'
    if (tipo === 'receber') rotuloTipo = 'a receber'

    const partesDesc = []
    partesDesc.push('Baixa título ' + rotuloTipo)
    if (documento) partesDesc.push('nº ' + documento)
    else if (tituloId) partesDesc.push(tituloId.slice(-6))
    if (parte) partesDesc.push('— ' + parte)
    else if (descricaoTitulo) partesDesc.push('— ' + descricaoTitulo)
    let descricao = partesDesc.join(' ')
    if (descricao.length > 300) descricao = descricao.slice(0, 300)

    // ---- Data do movimento --------------------------------------------------
    // data_pagamento vem 'YYYY-MM-DD' (ou completo) do frontend; a coleção é
    // date (DateTime do PocketBase aceita 'YYYY-MM-DD HH:mm:ss'). Sem Intl.
    let dataMovimento = dataPagamento
    if (dataMovimento && dataMovimento.indexOf(' ') === -1) {
      dataMovimento = dataMovimento + ' 12:00:00'
    }
    if (!dataMovimento) {
      const agora = new Date()
      const yyyy = agora.getFullYear()
      const mm = String(agora.getMonth() + 1).padStart(2, '0')
      const dd = String(agora.getDate()).padStart(2, '0')
      dataMovimento = `${yyyy}-${mm}-${dd} 12:00:00`
    }

    // ---- Cria o movimento bancário ------------------------------------------
    const col = $app.findCollectionByNameOrId('movimentos_bancarios')
    const movimento = new Record(col)
    movimento.set('empresa', empresaId)
    movimento.set('user', userId)
    movimento.set('conta_bancaria', contaBancariaId)
    movimento.set('tipo', tipo === 'receber' ? 'deposito' : 'retirada')
    movimento.set('data', dataMovimento)
    movimento.set('valor', valorPago)
    movimento.set('descricao', descricao)
    if (planoContaId) movimento.set('plano_conta', planoContaId)
    if (centroId) movimento.set('centro', centroId)
    movimento.set('conciliado', true)
    movimento.set('conciliado_em', new Date().toISOString())
    movimento.set('titulo_id', tituloId)
    movimento.set('baixa_id', baixaId)

    try {
      $app.save(movimento)
    } catch (err) {
      // Conciliação é opcional — a baixa nunca deve falhar por causa dela.
      console.error('Conciliacao automatica: falha ao criar movimento da baixa', err)
    }
  } catch (err) {
    console.error('Conciliacao automatica: erro no hook de baixa', err)
  }

  e.next()
}, 'baixas_titulos')

// Estorno de baixa = exclusão do registro em baixas_titulos: remove o
// movimento bancário vinculado (baixa_id), restaurando o saldo da conta.
// Se o usuário já mexeu no movimento (desconciliou/editou), ainda o removemos:
// ele nasceu da baixa e não deve sobreviver ao estorno.
onRecordAfterDeleteSuccess((e) => {
  const record = e.record

  try {
    const baixaId = record.getString('id')
    if (!baixaId) {
      return e.next()
    }

    let movimentos = []
    try {
      movimentos = $app.findRecordsByFilter(
        'movimentos_bancarios',
        'baixa_id = {:baixaId}',
        '',
        10,
        0,
        { baixaId: baixaId },
      )
    } catch (_) {}

    for (let i = 0; i < movimentos.length; i++) {
      try {
        $app.delete(movimentos[i])
      } catch (err) {
        console.error('Conciliacao automatica: falha ao remover movimento no estorno', err)
      }
    }
  } catch (err) {
    console.error('Conciliacao automatica: erro no hook de estorno', err)
  }

  e.next()
}, 'baixas_titulos')
