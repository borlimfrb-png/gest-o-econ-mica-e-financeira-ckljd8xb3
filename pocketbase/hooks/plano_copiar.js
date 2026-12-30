// Copia o plano de contas completo (contas, centros, tipos de despesa e os
// vinculos de plano_contas) de uma empresa de origem para uma de destino.
//
// POST /backend/v1/plano/copiar  { origem: 'id', destino: 'id' }
// Resposta: contagens do que foi criado e reaproveitado.
//
// Por que no servidor: a copia pela tela faz 1 requisicao por registro
// (~470 por empresa). Em 30/12/2026, ao copiar para 6 empresas, o navegador
// estourava o limite de requisicoes (429) e a copia parava no meio. Aqui roda
// tudo numa requisicao so, dentro do proprio PocketBase.
//
// Regras:
// - NADA e apagado no destino (modo adicionar).
// - Conta/centro/tipo existente no destino e reaproveitado pelo NOME
//   normalizado (sem acento, caixa baixa) — nao duplica cadastro.
// - Item de plano_contas ja existente (mesma conta + mesmo centro) e pulado.
// - So admin executa.
// Runtime goja: tudo inline, strings ASCII, sem estado no topo.

routerAdd(
  'POST',
  '/backend/v1/plano/copiar',
  (e) => {
    const authRecord = e.auth
    if (!authRecord || authRecord.getString('role') !== 'admin') {
      return e.json(403, { sucesso: false, erro: 'Acesso restrito a administradores.' })
    }

    const body = e.requestInfo().body || {}
    const origem = String(body.origem || '')
    const destino = String(body.destino || '')

    if (!origem || !destino) {
      return e.json(400, { sucesso: false, erro: 'Informe a empresa de origem e a de destino.' })
    }
    if (origem === destino) {
      return e.json(400, { sucesso: false, erro: 'Origem e destino precisam ser diferentes.' })
    }

    // Normaliza nome para comparacao: sem acento, minusculo, sem espaco extra.
    // Feito com tabela de substituicao porque o goja nao tem normalize().
    function normalizar(texto) {
      let s = String(texto || '').toLowerCase()
      const de = 'áàâãäéèêëíìîïóòôõöúùûüçñ'
      const para = 'aaaaaeeeeiiiiooooouuuucn'
      let saida = ''
      for (let i = 0; i < s.length; i++) {
        const ch = s.charAt(i)
        const pos = de.indexOf(ch)
        saida += pos >= 0 ? para.charAt(pos) : ch
      }
      return saida.replace(/\s+/g, ' ').replace(/^ | $/g, '')
    }

    const resultados = {
      contasCriadas: 0,
      contasReaproveitadas: 0,
      centrosCriados: 0,
      centrosReaproveitados: 0,
      tiposCriados: 0,
      tiposReaproveitados: 0,
      vinculosCriados: 0,
      vinculosPulados: 0,
      erros: [],
    }

    try {
      // ---------- 1. Contas ----------
      const contasOrigem = $app.findRecordsByFilter('contas', 'empresa = {:e}', '', 0, 0, {
        e: origem,
      })
      const contasDestino = $app.findRecordsByFilter('contas', 'empresa = {:e}', '', 0, 0, {
        e: destino,
      })
      const mapaConta = {}
      for (let i = 0; i < contasDestino.length; i++) {
        mapaConta[normalizar(contasDestino[i].getString('nome'))] = contasDestino[i].id
      }

      const colContas = $app.findCollectionByNameOrId('contas')
      for (let i = 0; i < contasOrigem.length; i++) {
        const oc = contasOrigem[i]
        const chave = normalizar(oc.getString('nome'))
        if (mapaConta[chave]) {
          resultados.contasReaproveitadas++
          continue
        }
        try {
          const novo = new Record(colContas)
          novo.set('nome', oc.getString('nome'))
          novo.set('tipo', oc.getString('tipo'))
          novo.set('grupo', oc.getString('grupo'))
          novo.set('grupo_despesa', oc.getString('grupo_despesa'))
          novo.set('descricao', oc.getString('descricao'))
          novo.set('classificacao_dre', oc.getString('classificacao_dre'))
          novo.set('nao_exibir_dre', oc.getBool('nao_exibir_dre'))
          novo.set('nao_exibir_fluxo_caixa', oc.getBool('nao_exibir_fluxo_caixa'))
          novo.set('nao_exibir_em_nada', oc.getBool('nao_exibir_em_nada'))
          novo.set('empresa', destino)
          novo.set('user', oc.getString('user') || authRecord.id)
          $app.save(novo)
          mapaConta[chave] = novo.id
          resultados.contasCriadas++
        } catch (err) {
          resultados.erros.push('conta ' + oc.getString('nome') + ': ' + String(err))
        }
      }

      // ---------- 2. Centros ----------
      const centrosOrigem = $app.findRecordsByFilter('centros', 'empresa = {:e}', '', 0, 0, {
        e: origem,
      })
      const centrosDestino = $app.findRecordsByFilter('centros', 'empresa = {:e}', '', 0, 0, {
        e: destino,
      })
      const mapaCentro = {}
      for (let i = 0; i < centrosDestino.length; i++) {
        mapaCentro[normalizar(centrosDestino[i].getString('nome'))] = centrosDestino[i].id
      }

      const colCentros = $app.findCollectionByNameOrId('centros')
      for (let i = 0; i < centrosOrigem.length; i++) {
        const oce = centrosOrigem[i]
        const chave = normalizar(oce.getString('nome'))
        if (mapaCentro[chave]) {
          resultados.centrosReaproveitados++
          continue
        }
        try {
          const novo = new Record(colCentros)
          novo.set('nome', oce.getString('nome'))
          novo.set('tipo', oce.getString('tipo'))
          novo.set('descricao', oce.getString('descricao'))
          novo.set('empresa', destino)
          novo.set('user', oce.getString('user') || authRecord.id)
          $app.save(novo)
          mapaCentro[chave] = novo.id
          resultados.centrosCriados++
        } catch (err) {
          resultados.erros.push('centro ' + oce.getString('nome') + ': ' + String(err))
        }
      }

      // ---------- 3. Tipos de despesa ----------
      const tiposOrigem = $app.findRecordsByFilter('tipos_despesa', 'empresa = {:e}', '', 0, 0, {
        e: origem,
      })
      const tiposDestino = $app.findRecordsByFilter('tipos_despesa', 'empresa = {:e}', '', 0, 0, {
        e: destino,
      })
      const mapaTipo = {}
      for (let i = 0; i < tiposDestino.length; i++) {
        mapaTipo[normalizar(tiposDestino[i].getString('nome'))] = tiposDestino[i].id
      }

      const colTipos = $app.findCollectionByNameOrId('tipos_despesa')
      for (let i = 0; i < tiposOrigem.length; i++) {
        const ot = tiposOrigem[i]
        const chave = normalizar(ot.getString('nome'))
        if (mapaTipo[chave]) {
          resultados.tiposReaproveitados++
          continue
        }
        try {
          const novo = new Record(colTipos)
          novo.set('nome', ot.getString('nome'))
          novo.set('descricao', ot.getString('descricao'))
          novo.set('empresa', destino)
          novo.set('user', ot.getString('user') || authRecord.id)
          $app.save(novo)
          mapaTipo[chave] = novo.id
          resultados.tiposCriados++
        } catch (err) {
          resultados.erros.push('tipo ' + ot.getString('nome') + ': ' + String(err))
        }
      }

      // ---------- 4. Vinculos do plano ----------
      const planoOrigem = $app.findRecordsByFilter('plano_contas', 'empresa = {:e}', '', 0, 0, {
        e: origem,
      })
      const planoDestino = $app.findRecordsByFilter('plano_contas', 'empresa = {:e}', '', 0, 0, {
        e: destino,
      })
      const chavesExistentes = {}
      for (let i = 0; i < planoDestino.length; i++) {
        const p = planoDestino[i]
        chavesExistentes[p.getString('conta') + '::' + p.getString('centro')] = true
      }

      const colPlano = $app.findCollectionByNameOrId('plano_contas')
      for (let i = 0; i < planoOrigem.length; i++) {
        const op = planoOrigem[i]
        const contaOrigem = $app.findRecordById('contas', op.getString('conta'))
        const chaveConta = normalizar(contaOrigem.getString('nome'))
        const contaDestinoId = mapaConta[chaveConta]
        if (!contaDestinoId) {
          resultados.erros.push('vinculo sem conta no destino: ' + contaOrigem.getString('nome'))
          continue
        }

        let centroDestinoId = ''
        const centroOrigemId = op.getString('centro')
        if (centroOrigemId) {
          const centroOrigem = $app.findRecordById('centros', centroOrigemId)
          centroDestinoId = mapaCentro[normalizar(centroOrigem.getString('nome'))] || ''
        }

        const chaveVinculo = contaDestinoId + '::' + centroDestinoId
        if (chavesExistentes[chaveVinculo]) {
          resultados.vinculosPulados++
          continue
        }

        let tipoDestinoId = ''
        const tipoOrigemId = op.getString('tipo_despesa')
        if (tipoOrigemId) {
          try {
            const tipoOrigem = $app.findRecordById('tipos_despesa', tipoOrigemId)
            tipoDestinoId = mapaTipo[normalizar(tipoOrigem.getString('nome'))] || ''
          } catch (_) {}
        }

        try {
          const novo = new Record(colPlano)
          novo.set('empresa', destino)
          novo.set('conta', contaDestinoId)
          if (centroDestinoId) novo.set('centro', centroDestinoId)
          if (tipoDestinoId) novo.set('tipo_despesa', tipoDestinoId)
          novo.set('descricao', op.getString('descricao'))
          novo.set('codigo_empresa', op.getString('codigo_empresa'))
          novo.set('user', op.getString('user') || authRecord.id)
          $app.save(novo)
          chavesExistentes[chaveVinculo] = true
          resultados.vinculosCriados++
        } catch (err) {
          resultados.erros.push('vinculo ' + contaOrigem.getString('nome') + ': ' + String(err))
        }
      }
    } catch (err) {
      return e.json(500, { sucesso: false, erro: String(err), parcial: resultados })
    }

    return e.json(200, { sucesso: true, origem: origem, destino: destino, resultado: resultados })
  },
  $apis.requireAuth(),
)
