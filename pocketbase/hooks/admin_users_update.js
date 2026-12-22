/**
 * Endpoint POST /backend/v1/admin/users/update
 *
 * Grava a edição do cadastro de um usuário a partir da tela de Admin de
 * Usuários (/admin/usuarios). O PATCH direto do cliente em
 * /api/collections/users/records/:id não grava de forma confiável aqui: além da
 * regra de update do PocketBase exigir payload específico para auth records
 * (que engole o erro na UI), o campo `email` de um registro auth é
 * "hidden" por padrão — o registro retornado pelo getOne do cliente não vem
 * com o e-mail, e um PATCH que reenvia `email: undefined/''` recusa ou
 * silencia a gravação. O hook roda como a app (privilégio de superuser), que
 * grava com os campos visíveis independentemente de emailVisibility, e devolve
 * erro explícito (contrato { sucesso, erro }) para a UI nunca fingir sucesso.
 *
 * Só permite quando o chamador tem role 'admin'. NÃO toca em senha: o campo
 * password nunca é aceito aqui — a redefinição continua no hook dedicado
 * admin_reset_password.js (POST /backend/v1/admin/users/reset-password).
 */
routerAdd('POST', '/backend/v1/admin/users/update', (e) => {
  const authRecord = e.auth
  if (!authRecord || authRecord.getString('role') !== 'admin') {
    return e.json(403, {
      sucesso: false,
      erro: 'Acesso restrito: apenas administradores podem editar cadastros de usuários.',
    })
  }

  const body = e.requestInfo().body || {}
  const usuarioId = String(body.usuario_id || '')

  if (!usuarioId) {
    return e.json(400, {
      sucesso: false,
      erro: 'Usuário de destino não informado.',
    })
  }

  if (body.password || body.passwordConfirm) {
    return e.json(400, {
      sucesso: false,
      erro: 'Este endpoint não altera senha. Use a opção "Redefinir senha" do painel de usuários.',
    })
  }

  let alvo
  try {
    alvo = $app.findRecordById('users', usuarioId)
  } catch (err) {
    return e.json(404, {
      sucesso: false,
      erro: 'Usuário não encontrado. Ele pode ter sido excluído por outro administrador.',
    })
  }

  // Coleta dos campos editáveis (strings sempre via .getString para não virar
  // [object Object] / undefined no JSVM)
  const novoNome = String(body.name === undefined ? '' : body.name || '').trim()
  const novoEmail = String(body.email === undefined ? '' : body.email || '').trim()
  const novoRole = String(body.role || '').trim()
  const novoAtivo = typeof body.ativo === 'boolean' ? body.ativo : null

  const empresasPayload = body.empresas === undefined ? null : body.empresas || []
  const gruposPayload =
    body.grupos_empresariais === undefined ? null : body.grupos_empresariais || []

  if (!novoNome || !novoEmail) {
    return e.json(400, {
      sucesso: false,
      erro: 'Nome e e-mail são obrigatórios.',
    })
  }

  const rolesValidos = ['admin', 'empresa', 'financeiro', 'comercial', 'cliente']
  if (!rolesValidos.includes(novoRole)) {
    return e.json(400, {
      sucesso: false,
      erro: 'Perfil de acesso inválido.',
    })
  }

  // Normalização dos vínculos (mesma regra da tela)
  let empresasIds = []
  let gruposIds = []
  let empresaPrincipal = ''
  if (novoRole === 'admin') {
    empresasIds = []
    gruposIds = []
    empresaPrincipal = ''
  } else {
    empresasIds = Array.isArray(empresasPayload)
      ? empresasPayload.map(function (v) {
          return String(v || '')
        })
      : []
    empresasIds = empresasIds.filter(function (v) {
      return v !== ''
    })
    gruposIds = Array.isArray(gruposPayload)
      ? gruposPayload.map(function (v) {
          return String(v || '')
        })
      : []
    gruposIds = gruposIds.filter(function (v) {
      return v !== ''
    })

    if (empresasIds.length === 0 && gruposIds.length === 0) {
      return e.json(400, {
        sucesso: false,
        erro: 'Selecione pelo menos uma empresa ou um grupo de empresas para este usuário.',
      })
    }
    empresaPrincipal = empresasIds.length > 0 ? empresasIds[0] : ''
  }

  // Validação dos vínculos contra as coleções reais (evita relation quebrada)
  for (var i = 0; i < empresasIds.length; i++) {
    try {
      $app.findRecordById('empresas', empresasIds[i])
    } catch (err) {
      return e.json(400, {
        sucesso: false,
        erro: 'Uma das empresas selecionadas não existe mais. Atualize a página e tente novamente.',
      })
    }
  }
  for (var g = 0; g < gruposIds.length; g++) {
    try {
      $app.findRecordById('grupos_empresariais', gruposIds[g])
    } catch (err) {
      return e.json(400, {
        sucesso: false,
        erro: 'Um dos grupos de empresas selecionados não existe mais. Atualize a página e tente novamente.',
      })
    }
  }

  // Snapshot para auditoria (antes da gravação)
  const dadosAnteriores = {
    name: alvo.getString('name'),
    email: alvo.getString('email'),
    role: alvo.getString('role'),
    empresa: alvo.getString('empresa'),
    empresas: alvo.get('empresas') || [],
    grupos_empresariais: alvo.get('grupos_empresariais') || [],
    ativo: alvo.getBool('ativo'),
  }

  // Gravação: sem setPassword / sem tocar nos campos de senha — a senha do
  // usuário editado permanece exatamente como está.
  alvo.set('name', novoNome)
  alvo.set('email', novoEmail)
  alvo.set('role', novoRole)
  alvo.set('empresa', empresaPrincipal)
  alvo.set('empresas', empresasIds)
  alvo.set('grupos_empresariais', gruposIds)
  if (novoAtivo !== null) {
    alvo.set('ativo', novoAtivo)
  }

  try {
    $app.save(alvo)
  } catch (err) {
    console.log('[router:admin_users_update] Erro ao gravar usuário:', String(err))
    return e.json(400, {
      sucesso: false,
      erro:
        'O PocketBase recusou a gravação. Verifique se o e-mail já não está em uso por outro usuário. Detalhe: ' +
        String(err),
    })
  }

  // Auditoria best-effort (não falha a operação se o log der erro) —
  // coleção auditoria_cadastros, igual ao padrão do reset-password
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria_cadastros')
    const auditRecord = new Record(auditCol, {
      empresa: empresaPrincipal || '',
      entidade: 'users',
      registro_id: alvo.id,
      registro_descricao: (novoNome || novoEmail || 'Usuário') + ' (' + novoEmail + ')',
      acao: 'edicao',
      usuario: authRecord.id,
      usuario_nome: authRecord.getString('name') || '',
      usuario_email: authRecord.getString('email') || '',
      detalhes: JSON.stringify({
        campos_alterados: {
          name: { antes: dadosAnteriores.name, depois: novoNome },
          email: { antes: dadosAnteriores.email, depois: novoEmail },
          role: { antes: dadosAnteriores.role, depois: novoRole },
          empresa: { antes: dadosAnteriores.empresa, depois: empresaPrincipal },
          empresas: { antes: dadosAnteriores.empresas, depois: empresasIds },
          grupos_empresariais: { antes: dadosAnteriores.grupos_empresariais, depois: gruposIds },
          ativo: {
            antes: dadosAnteriores.ativo,
            depois: novoAtivo !== null ? novoAtivo : dadosAnteriores.ativo,
          },
        },
      }),
    })
    $app.save(auditRecord)
  } catch (auditErr) {
    console.log('[router:admin_users_update] Aviso ao auditar:', String(auditErr))
  }

  return e.json(200, {
    sucesso: true,
    mensagem: 'Cadastro do usuário gravado com sucesso.',
    usuario: {
      id: alvo.id,
      name: alvo.getString('name'),
      email: alvo.getString('email'),
      role: alvo.getString('role'),
      empresa: alvo.getString('empresa'),
      empresas: alvo.get('empresas') || [],
      grupos_empresariais: alvo.get('grupos_empresariais') || [],
      ativo: alvo.getBool('ativo'),
    },
  })
})
