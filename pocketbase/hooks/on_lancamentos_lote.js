/**
 * Hook para Gravação de Lançamentos em Lote Único Atômico
 * Endpoint: POST /backend/v1/lancamentos/lote
 *
 * Recebe:
 * {
 *   empresaId: string,
 *   lancamentos: Array<{
 *     plano_conta: string,
 *     data: string,
 *     valor: number,
 *     historico?: string,
 *     nota_fiscal_ref?: string
 *   }>,
 *   origem?: string,               // ex: 'importacao_ia_pdf', 'importacao_excel_ia', 'importacao_despesas_ia'
 *   arquivoNome?: string,
 *   periodoInicio?: string,
 *   periodoFim?: string,
 *   contaPrincipal?: string,
 *   bloquearSeExistente?: boolean  // ativa o bloqueio POR MÊS DE COMPETÊNCIA
 *   mesesParaSubstituir?: number[] // 1-12: meses ocupados que o usuário AUTORIZOU reimportar
 * }
 *
 * Comportamento:
 * 1. Autenticação obrigatória (bloqueia cliente, perfil somente leitura de importação).
 * 2. Validações prévias do lote (empresa válida, usuário ativo/autorizado, itens válidos).
 * 3. Gravação 100% ATÔMICA via $app.runInTransaction:
 *    - Se qualquer lançamento falhar, NENHUM registro é persistido (rollback total).
 *    - Meses em mesesParaSubstituir são LIMPOS dentro da mesma transação (mesma
 *      API do endpoint limpar-periodo: findRecordsByFilter + delete) antes da
 *      gravação — substituição, nunca soma (nada duplicado).
 *    - Registra auditoria consolidada de auditoria_lancamentos dentro da mesma transação.
 * 4. Retorna confirmação com contadores consolidados.
 */

routerAdd(
  'POST',
  '/backend/v1/lancamentos/lote',
  (e) => {
    try {
      const authRecord = e.auth
      const userId = authRecord?.id
      if (!userId) {
        return e.unauthorizedError('Usuário não autenticado.')
      }

      // Validação de perfil: 'cliente' não pode importar lançamentos
      const role = authRecord.get ? authRecord.get('role') : authRecord.role
      if (role === 'cliente') {
        return e.forbiddenError(
          'Acesso restrito: usuários com perfil cliente não possuem permissão para importar lançamentos.',
        )
      }

      const body = e.requestInfo().body || {}
      const empresaId = body.empresaId || body.empresa
      let itens = body.lancamentos || body.itens || []
      const origem = body.origem || 'importacao_lote'
      const arquivoNome = body.arquivoNome || ''
      const periodoInicio = body.periodoInicio || ''
      const periodoFim = body.periodoFim || periodoInicio
      const contaPrincipal = body.contaPrincipal || ''
      const bloquearSeExistente = body.bloquearSeExistente === true
      // Meses (1-12) que o usuário AUTORIZOU reimportar: os lançamentos antigos
      // daquele mês de competência são EXCLUÍDOS e substituídos pelos novos.
      let mesesParaSubstituir = []
      if (Array.isArray(body.meses_para_substituir)) {
        for (let si = 0; si < body.meses_para_substituir.length; si++) {
          const m = parseInt(String(body.meses_para_substituir[si]), 10)
          if (!isNaN(m) && m >= 1 && m <= 12 && mesesParaSubstituir.indexOf(m) === -1) {
            mesesParaSubstituir.push(m)
          }
        }
      }
      let mesesIgnorados = [] // meses descartados por já terem lançamentos
      let mesesSubstituidos = [] // meses efetivamente limpos e regravados
      let totalExcluidosSubstituicao = 0
      let anoLote = 0 // ano de competência do lote (p/ mensagens)
      let limitesPorMes = {} // mes -> {inicio, fim} do mês de competência (p/ limpeza)

      if (!empresaId) {
        return e.badRequestError('Empresa de destino é obrigatória.')
      }

      if (!Array.isArray(itens) || itens.length === 0) {
        return e.badRequestError('O lote não contém lançamentos para importar.')
      }

      // Validação de isolamento por empresa se não for admin
      const authEmpresa = authRecord.get ? authRecord.get('empresa') : authRecord.empresa
      if (role !== 'admin' && authEmpresa && authEmpresa !== empresaId) {
        return e.forbiddenError(
          'Permissão negada: você não possui permissão para gravar lançamentos nesta empresa.',
        )
      }

      // Valida se a empresa existe
      let empresaRecord
      try {
        empresaRecord = $app.findRecordById('empresas', empresaId)
      } catch (empErr) {
        return e.badRequestError('Empresa informada não foi encontrada no sistema.')
      }

      const empresaNome =
        empresaRecord.getString('nome_fantasia') ||
        empresaRecord.getString('razao_social') ||
        empresaRecord.getString('nome') ||
        'Empresa'

      // Pré-validação rigorosa de todos os itens antes de abrir a transação
      let valorTotalCalculado = 0
      const itensValidados = []

      for (let i = 0; i < itens.length; i++) {
        const item = itens[i]
        const linhaNum = i + 1

        if (!item || typeof item !== 'object') {
          return e.badRequestError(`Item #${linhaNum} inválido no lote.`)
        }

        const planoContaId = String(item.plano_conta || item.planoContaId || '').trim()
        if (!planoContaId) {
          return e.badRequestError(
            `Item #${linhaNum} sem Plano de Contas vinculado. Vincule todas as contas antes de importar.`,
          )
        }

        const rawData = String(item.data || '').trim()
        if (!rawData) {
          return e.badRequestError(`Item #${linhaNum} possui data vazia ou não informada.`)
        }

        // Formatação da data (aceita YYYY-MM-DD ou com hora)
        let dataFormatada = rawData
        if (dataFormatada.length === 7) {
          dataFormatada = `${dataFormatada}-01 12:00:00`
        } else if (dataFormatada.length === 10) {
          dataFormatada = `${dataFormatada} 12:00:00`
        }

        const numValor = Number(item.valor)
        if (isNaN(numValor) || numValor <= 0) {
          return e.badRequestError(
            `Item #${linhaNum} ("${item.historico || 'sem histórico'}") possui valor inválido (${item.valor}). O valor deve ser maior que zero.`,
          )
        }

        const historicoTexto = item.historico ? String(item.historico).trim() : ''

        valorTotalCalculado += numValor
        itensValidados.push({
          planoContaId,
          data: dataFormatada,
          valor: numValor,
          historico: historicoTexto,
          notaFiscalRef: item.nota_fiscal_ref || null,
        })
      }

      // BLOQUEIO POR MÊS DE COMPETÊNCIA: verifica NO SERVIDOR, mês a mês, quais
      // meses do lote já possuem lançamentos na DRE Gerencial (empresa + ano +
      // mês de competência da data). Meses já ocupados são descartados do lote —
      // nada deles é persistido (proteção anti-duplicação). Se TODOS os meses
      // pedidos estiverem bloqueados, nada é gravado e a rota responde 409.
      // Meses livres continuam sendo gravados normalmente.
      if (bloquearSeExistente) {
        // Meses distintos presentes no lote (a partir das datas já validadas)
        const mesesDoLote = []
        for (let i = 0; i < itensValidados.length; i++) {
          const mesItem = parseInt(String(itensValidados[i].data).slice(5, 7), 10)
          if (
            !isNaN(mesItem) &&
            mesItem >= 1 &&
            mesItem <= 12 &&
            mesesDoLote.indexOf(mesItem) === -1
          ) {
            mesesDoLote.push(mesItem)
          }
        }

        // Ano do lote: derivado da primeira data validada (fallback: periodoInicio)
        anoLote =
          parseInt(String(itensValidados[0]?.data || '').slice(0, 4), 10) ||
          parseInt(String(periodoInicio).slice(0, 4), 10) ||
          0

        // Verificação server-side por mês: cada mês é consultado individualmente
        // na coleção lancamentos (empresa + intervalo de datas da competência).
        // Meses autorizados em mesesParaSubstituir NÃO são bloqueados: são limpos
        // dentro da transação (substituição) e reportados como reimportados.
        const mesesBloqueados = []
        for (let mi = 0; mi < mesesDoLote.length; mi++) {
          const mes = mesesDoLote[mi]
          const mesStr = mes < 10 ? '0' + mes : String(mes)
          const ultimoDia = new Date(Date.UTC(anoLote, mes, 0)).getUTCDate()
          const inicioMes = `${anoLote}-${mesStr}-01 00:00:00.000Z`
          const fimMes = `${anoLote}-${mesStr}-${ultimoDia < 10 ? '0' + ultimoDia : ultimoDia} 23:59:59.999Z`
          limitesPorMes[mes] = { inicio: inicioMes, fim: fimMes }

          if (mesesParaSubstituir.indexOf(mes) !== -1) {
            continue
          }

          // findRecordsByFilter com limit 1 (mesma API usada com sucesso pelo
          // endpoint limpar-periodo deste arquivo) — countRecords não aceita
          // filtro cru + params na JSVM (TypeError: dbx.Expression).
          const existentes = $app.findRecordsByFilter(
            'lancamentos',
            'empresa = {:empresaId} && data >= {:inicio} && data <= {:fim}',
            'data',
            1,
            0,
            {
              empresaId: empresaId,
              inicio: inicioMes,
              fim: fimMes,
            },
          )
          if (existentes && existentes.length > 0) {
            mesesBloqueados.push(mes)
          }
        }

        // Descarta do lote os itens pertencentes a meses já ocupados
        let itensFiltrados = []
        if (mesesBloqueados.length > 0) {
          for (let i = 0; i < itensValidados.length; i++) {
            const item = itensValidados[i]
            const mesItem = parseInt(String(item.data).slice(5, 7), 10)
            if (mesesBloqueados.indexOf(mesItem) === -1) {
              itensFiltrados.push(item)
            }
          }
        } else {
          itensFiltrados = itensValidados
        }

        if (mesesBloqueados.length > 0) {
          const nomes = mesesBloqueados
            .map((m) => (m < 10 ? '0' + m : String(m)) + (anoLote ? '/' + anoLote : ''))
            .join(', ')

          // Todos os meses pedidos já existem: 409, nada é gravado.
          if (itensFiltrados.length === 0) {
            return e.json(409, {
              sucesso: false,
              bloqueado: true,
              meses_bloqueados: mesesBloqueados,
              error: `O(s) mês(es) ${nomes} já possuem lançamentos na DRE Gerencial desta empresa. Nada foi importado — nenhum dado foi alterado. Para reimportar por cima, apague primeiro os lançamentos pelo fluxo "Limpar Período" da DRE Gerencial.`,
            })
          }

          // Alguns meses bloqueados, outros livres: grava APENAS os meses livres
          // (substitui a lista que a transação vai persistir) e devolve os meses
          // ignorados na resposta final, para o resumo da tela.
          itensValidados.length = 0
          for (let i = 0; i < itensFiltrados.length; i++) {
            itensValidados.push(itensFiltrados[i])
          }
          valorTotalCalculado = itensValidados.reduce((acc, it) => acc + (it.valor || 0), 0)
          mesesIgnorados = mesesBloqueados
        }
      }
      // Localiza as collections necessárias
      const colLancamentos = $app.findCollectionByNameOrId('lancamentos')
      const colAuditoria = $app.findCollectionByNameOrId('auditoria_lancamentos')

      // Usuário autenticado para auditoria
      const usuarioNome =
        (authRecord.get ? authRecord.get('name') : authRecord.name) || 'Usuário do Sistema'
      const usuarioEmail = (authRecord.get ? authRecord.get('email') : authRecord.email) || ''

      let idsCriados = []
      let totalExcluidos = 0

      // EXECUÇÃO 100% ATÔMICA DENTRO DE UMA TRANSAÇÃO ÚNICA DO BANCO:
      // a limpeza dos meses autorizados para reimportação (mesma API do
      // endpoint limpar-periodo: findRecordsByFilter + delete, restrita à
      // empresa do usuário e ao mês de competência) acontece DENTRO da mesma
      // transação da gravação — se a gravação falhar, a exclusão é revertida
      // junto e nenhum dado antigo é perdido.
      const antigosParaLimpeza = []
      for (let mi = 0; mi < mesesParaSubstituir.length; mi++) {
        const mesLimpeza = mesesParaSubstituir[mi]
        const limites = limitesPorMes[mesLimpeza]
        if (!limites) continue

        const antigos = $app.findRecordsByFilter(
          'lancamentos',
          'empresa = {:empresaId} && data >= {:inicio} && data <= {:fim}',
          'data',
          0,
          0,
          {
            empresaId: empresaId,
            inicio: limites.inicio,
            fim: limites.fim,
          },
        )
        if (antigos && antigos.length > 0) {
          antigosParaLimpeza.push({ mes: mesLimpeza, limites: limites, antigos: antigos })
        }
      }

      $app.runInTransaction((txApp) => {
        idsCriados = []

        // 0. LIMPEZA dos meses autorizados para substituição (reimportação):
        // apaga os lançamentos antigos do mês de competência + auditoria da
        // exclusão (mesmo formato do limpar-periodo).
        for (let ci = 0; ci < antigosParaLimpeza.length; ci++) {
          const grupo = antigosParaLimpeza[ci]
          const mes = grupo.mes
          const limites = grupo.limites
          const antigos = grupo.antigos
          const mesStr = mes < 10 ? '0' + mes : String(mes)
          const dataInicioLimpeza = limites.inicio.slice(0, 10)
          const dataFimLimpeza = limites.fim.slice(0, 10)
          let valorSomado = 0

          for (let i = 0; i < antigos.length; i++) {
            const rec = antigos[i]
            const val = rec.getFloat ? rec.getFloat('valor') : Number(rec.get('valor') || 0)
            valorSomado += val
            txApp.delete(rec)
          }
          totalExcluidos += antigos.length
          totalExcluidosSubstituicao += antigos.length

          if (colAuditoria) {
            const auditRec = new Record(colAuditoria)
            auditRec.set('empresa', empresaId)
            auditRec.set('lancamento_id', 'limpeza_' + dataInicioLimpeza + '_' + dataFimLimpeza)
            auditRec.set('acao', 'exclusao')
            auditRec.set('usuario', userId)
            auditRec.set('usuario_nome', usuarioNome)
            auditRec.set('usuario_email', usuarioEmail)
            auditRec.set('valor', Math.round(valorSomado * 100) / 100)
            auditRec.set(
              'historico',
              '[Reimportação] Exclusão de ' +
                antigos.length +
                ' lançamentos de ' +
                mesStr +
                '/' +
                anoLote +
                ' para substituição',
            )
            auditRec.set(
              'conta_info',
              'Reimportação ' +
                mesStr +
                '/' +
                anoLote +
                ' (' +
                dataInicioLimpeza +
                ' a ' +
                dataFimLimpeza +
                ')',
            )
            auditRec.set('detalhes', {
              origem: 'reimportacao_mes',
              empresa_id: empresaId,
              empresaNome: empresaNome,
              mes_competencia: mes,
              ano_competencia: anoLote,
              periodo_inicio: dataInicioLimpeza,
              periodo_fim: dataFimLimpeza,
              quantidade_apagada: antigos.length,
              valor_total: Math.round(valorSomado * 100) / 100,
              data_execucao: new Date().toISOString(),
            })
            txApp.save(auditRec)
          }

          // Marca o mês como substituído (limpo e regravado no lote)
          if (mesesSubstituidos.indexOf(mes) === -1) {
            mesesSubstituidos.push(mes)
          }
        }

        // 1. Grava cada lançamento individual na collection lancamentos
        for (let i = 0; i < itensValidados.length; i++) {
          const it = itensValidados[i]
          const rec = new Record(colLancamentos)
          rec.set('empresa', empresaId)
          rec.set('plano_conta', it.planoContaId)
          rec.set('data', it.data)
          rec.set('valor', it.valor)
          if (it.historico) {
            rec.set('historico', it.historico)
          }
          rec.set('user', userId)
          if (it.notaFiscalRef) {
            rec.set('nota_fiscal_ref', it.notaFiscalRef)
          }

          // Persiste usando a instância transacional txApp
          txApp.save(rec)
          idsCriados.push(rec.id)
        }

        // 2. Grava a auditoria consolidada do lote (um único registro consolidado)
        if (colAuditoria) {
          const auditRec = new Record(colAuditoria)
          auditRec.set('empresa', empresaId)
          // Referência ao primeiro id criado ou identificador de lote
          auditRec.set('lancamento_id', idsCriados[0] || 'lote')
          auditRec.set('acao', 'criacao')
          auditRec.set('usuario', userId)
          auditRec.set('usuario_nome', usuarioNome)
          auditRec.set('usuario_email', usuarioEmail)
          auditRec.set('valor', valorTotalCalculado)
          auditRec.set(
            'historico',
            `[Lote Atômico] Importação de ${itensValidados.length} lançamentos (${origem})`,
          )
          auditRec.set(
            'conta_info',
            contaPrincipal ? `Conta-Mãe: ${contaPrincipal}` : 'Múltiplas Contas',
          )
          auditRec.set('detalhes', {
            modo: 'lote_atomico',
            origem: origem,
            arquivo: arquivoNome,
            total_itens: itensValidados.length,
            valor_total: valorTotalCalculado,
            periodo_inicio: periodoInicio,
            periodo_fim: periodoFim,
            conta_principal: contaPrincipal,
            ids_lancamentos: idsCriados.slice(0, 100),
          })

          txApp.save(auditRec)
        }
      })

      let mensagem = `${itensValidados.length} lançamentos importados com sucesso em lote atômico único.`
      if (mesesSubstituidos.length > 0) {
        const nomesSub = mesesSubstituidos
          .map((m) => (m < 10 ? '0' + m : String(m)) + (anoLote ? '/' + anoLote : ''))
          .join(', ')
        mensagem += ` Mês(es) reimportado(s) com SUBSTITUIÇÃO: ${nomesSub} — ${totalExcluidosSubstituicao} lançamento(s) antigo(s) apagado(s) antes da gravação.`
      }
      if (mesesIgnorados.length > 0) {
        const nomesIg = mesesIgnorados
          .map((m) => (m < 10 ? '0' + m : String(m)) + (anoLote ? '/' + anoLote : ''))
          .join(', ')
        mensagem += ` Mês(es) ignorado(s) por já existirem lançamentos na DRE Gerencial: ${nomesIg}. Nada duplicado foi gravado.`
      }

      return e.json(200, {
        sucesso: true,
        parcial: mesesIgnorados.length > 0,
        meses_bloqueados: mesesIgnorados,
        // Meses limpos e regravados por autorização do usuário (reimportação)
        meses_substituidos: mesesSubstituidos,
        total_excluidos_substituicao: totalExcluidosSubstituicao,
        message: mensagem,
        empresaId,
        empresaNome,
        totalItens: itensValidados.length,
        valorTotal: valorTotalCalculado,
        idsCriados,
      })
    } catch (err) {
      console.log('[Lote Atômico] Falha na gravação em lote:', err)
      return e.json(500, {
        sucesso: false,
        error:
          err?.message ||
          'Erro interno ao processar lote atômico de lançamentos. Nenhum registro foi gravado.',
      })
    }
  },
  $apis.requireAuth(),
)

/**
 * Endpoint: POST /backend/v1/lancamentos/limpar-periodo
 *
 * Limpa ou pré-visualiza lançamentos de uma empresa em determinado intervalo de datas.
 * - Modo "contar": retorna { total, valor_total, excluidos } sem apagar nada.
 * - Modo "executar": exclusão atômica em transação ($app.runInTransaction) e
 *   gravação de registro consolidado em auditoria_lancamentos.
 */
routerAdd(
  'POST',
  '/backend/v1/lancamentos/limpar-periodo',
  (e) => {
    try {
      const authRecord = e.auth
      const userId = authRecord?.id
      if (!userId) {
        return e.unauthorizedError('Usuário não autenticado.')
      }

      // Validação de perfil: 'cliente' bloqueado
      const role = authRecord.get ? authRecord.get('role') : authRecord.role
      if (role === 'cliente') {
        return e.forbiddenError(
          'Acesso restrito: usuários com perfil cliente não possuem permissão para excluir lançamentos.',
        )
      }

      const body = e.requestInfo().body || {}
      const empresaId = String(body.empresa || body.empresaId || '').trim()
      let dataInicio = String(body.data_inicio || body.dataInicio || '').trim()
      let dataFim = String(body.data_fim || body.dataFim || '').trim()
      const modo = String(body.modo || 'executar')
        .trim()
        .toLowerCase()

      if (!empresaId) {
        return e.badRequestError('O ID da empresa é obrigatório.')
      }

      if (!dataInicio || !dataFim) {
        return e.badRequestError(
          'O período informado é inválido. data_inicio e data_fim são obrigatórias.',
        )
      }

      // Normaliza para formato YYYY-MM-DD se vier datetime
      if (dataInicio.length > 10) {
        dataInicio = dataInicio.slice(0, 10)
      }
      if (dataFim.length > 10) {
        dataFim = dataFim.slice(0, 10)
      }

      if (dataInicio > dataFim) {
        return e.badRequestError('A data inicial não pode ser superior à data final.')
      }

      // Validação de isolamento por empresa se não for admin
      const authEmpresa = authRecord.get ? authRecord.get('empresa') : authRecord.empresa
      if (role !== 'admin' && authEmpresa && authEmpresa !== empresaId) {
        return e.forbiddenError(
          'Permissão negada: você não possui permissão para gerenciar lançamentos desta empresa.',
        )
      }

      // Valida existência da empresa
      let empresaRecord
      try {
        empresaRecord = $app.findRecordById('empresas', empresaId)
      } catch (empErr) {
        return e.badRequestError('Empresa informada não foi encontrada no sistema.')
      }

      const empresaNome =
        empresaRecord.getString('nome_fantasia') ||
        empresaRecord.getString('razao_social') ||
        empresaRecord.getString('nome') ||
        'Empresa'

      // Filtro para buscar apenas lançamentos da empresa dentro do intervalo de data
      const startBound = `${dataInicio} 00:00:00.000Z`
      const endBound = `${dataFim} 23:59:59.999Z`

      const filterExpr = 'empresa = {:empresaId} && data >= {:startBound} && data <= {:endBound}'
      const params = {
        empresaId: empresaId,
        startBound: startBound,
        endBound: endBound,
      }

      const lancamentosParaExcluir = $app.findRecordsByFilter(
        'lancamentos',
        filterExpr,
        'data',
        0,
        0,
        params,
      )

      let totalRegistros = 0
      let valorTotalSomado = 0

      if (lancamentosParaExcluir && lancamentosParaExcluir.length > 0) {
        totalRegistros = lancamentosParaExcluir.length
        for (let i = 0; i < lancamentosParaExcluir.length; i++) {
          const rec = lancamentosParaExcluir[i]
          const val = rec.getFloat ? rec.getFloat('valor') : Number(rec.get('valor') || 0)
          valorTotalSomado += val
        }
      }

      valorTotalSomado = Math.round(valorTotalSomado * 100) / 100

      // Modo "contar": retorna a contagem prévia sem apagar nada
      if (modo === 'contar') {
        return e.json(200, {
          sucesso: true,
          modo: 'contar',
          empresaId,
          empresaNome,
          data_inicio: dataInicio,
          data_fim: dataFim,
          total: totalRegistros,
          excluidos: totalRegistros,
          valor_total: valorTotalSomado,
        })
      }

      // Caso não existam lançamentos no período
      if (totalRegistros === 0) {
        return e.json(200, {
          sucesso: true,
          empresaId,
          empresaNome,
          data_inicio: dataInicio,
          data_fim: dataFim,
          excluidos: 0,
          valor_total: 0,
          message: 'Nenhum lançamento encontrado no período informado.',
        })
      }

      const usuarioNome =
        (authRecord.get ? authRecord.get('name') : authRecord.name) || 'Usuário do Sistema'
      const usuarioEmail = (authRecord.get ? authRecord.get('email') : authRecord.email) || ''

      const colAuditoria = $app.findCollectionByNameOrId('auditoria_lancamentos')

      // Execução em transação atômica
      $app.runInTransaction((txApp) => {
        // 1. Exclui cada lançamento individualmente
        for (let i = 0; i < lancamentosParaExcluir.length; i++) {
          const lRec = lancamentosParaExcluir[i]
          txApp.delete(lRec)
        }

        // 2. Grava registro consolidado de auditoria
        if (colAuditoria) {
          const auditRec = new Record(colAuditoria)
          auditRec.set('empresa', empresaId)
          auditRec.set('lancamento_id', `limpeza_${dataInicio}_${dataFim}`)
          auditRec.set('acao', 'exclusao')
          auditRec.set('usuario', userId)
          auditRec.set('usuario_nome', usuarioNome)
          auditRec.set('usuario_email', usuarioEmail)
          auditRec.set('valor', valorTotalSomado)
          auditRec.set(
            'historico',
            `[Limpeza de Período] Exclusão de ${totalRegistros} lançamentos (${dataInicio} a ${dataFim})`,
          )
          auditRec.set('conta_info', `Limpeza DRE Gerencial (${dataInicio} a ${dataFim})`)
          auditRec.set('detalhes', {
            origem: 'limpeza_periodo_dre',
            empresa_id: empresaId,
            empresaNome: empresaNome,
            periodo_inicio: dataInicio,
            periodo_fim: dataFim,
            quantidade_apagada: totalRegistros,
            valor_total: valorTotalSomado,
            data_execucao: new Date().toISOString(),
          })

          txApp.save(auditRec)
        }
      })

      return e.json(200, {
        sucesso: true,
        empresaId,
        empresaNome,
        data_inicio: dataInicio,
        data_fim: dataFim,
        excluidos: totalRegistros,
        valor_total: valorTotalSomado,
        message: `${totalRegistros} lançamentos excluídos permanentemente no período de ${dataInicio} a ${dataFim}.`,
      })
    } catch (err) {
      console.log('[Limpar Período] Erro ao excluir lançamentos:', err)
      return e.json(500, {
        sucesso: false,
        error:
          err?.message ||
          'Erro interno ao processar exclusão de lançamentos por período. Nenhuma alteração foi realizada.',
      })
    }
  },
  $apis.requireAuth(),
)
