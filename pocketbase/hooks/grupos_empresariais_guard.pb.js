/// <reference path="../pb_data/types.d.ts" />

// Impede que um usuário comum associe a um grupo empresarial empresas que não
// estejam na sua própria lista (users.empresas + users.empresa legado).
// Admin e superusuário passam sem essa verificação.
// Toda a lógica fica inline: callbacks de hooks rodam em VM separada.

onRecordCreateRequest((e) => {
  if (e.hasSuperuserAuth && e.hasSuperuserAuth()) return e.next()
  const authUser = e.auth
  if (!authUser) throw new ForbiddenError('Acesso não permitido.')
  if (authUser.getString('role') !== 'admin') {
    const permitidas = authUser.getStringSlice('empresas') || []
    const legado = authUser.getString('empresa')
    if (legado && !permitidas.includes(legado)) permitidas.push(legado)
    const informadas = e.record.getStringSlice('empresas') || []
    if (informadas.some((id) => !permitidas.includes(id))) {
      throw new BadRequestError('Há empresa sem permissão na lista de empresas do grupo.')
    }
  }
  return e.next()
}, 'grupos_empresariais')

onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth && e.hasSuperuserAuth()) return e.next()
  const authUser = e.auth
  if (!authUser) throw new ForbiddenError('Acesso não permitido.')
  if (authUser.getString('role') !== 'admin') {
    const permitidas = authUser.getStringSlice('empresas') || []
    const legado = authUser.getString('empresa')
    if (legado && !permitidas.includes(legado)) permitidas.push(legado)
    const informadas = e.record.getStringSlice('empresas') || []
    if (informadas.some((id) => !permitidas.includes(id))) {
      throw new BadRequestError('Há empresa sem permissão na lista de empresas do grupo.')
    }
  }
  return e.next()
}, 'grupos_empresariais')
