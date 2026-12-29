import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import type { UserRecord, UserRole } from '@/types/finance'
import { auditoriaCadastrosService } from './auditoriaCadastrosService'

export interface CreateUserInput {
  name: string
  email: string
  password: string
  passwordConfirm: string
  role: UserRole
  empresa?: string
  empresas?: string[]
  grupos_empresariais?: string[]
  ativo?: boolean
}

export interface UpdateUserInput {
  name?: string
  email?: string
  role?: UserRole
  empresa?: string | null
  empresas?: string[]
  grupos_empresariais?: string[]
  ativo?: boolean
  password?: string
  passwordConfirm?: string
}

export const usuariosService = {
  async getAll(): Promise<UserRecord[]> {
    // fetchAllRecords: paginação + retry/backoff de 429 — um getFullList cru
    // falhava em rajada de consultas e derrubava a carga inteira da tela
    // (Promise.all em AdminUsuarios), zerando inclusive o seletor de empresas.
    return await fetchAllRecords<UserRecord>('users', {
      sort: '-created',
      expand: 'empresa,empresas,grupos_empresariais',
    })
  },

  async getById(id: string): Promise<UserRecord> {
    return await pb.collection('users').getOne<UserRecord>(id, {
      expand: 'empresa,empresas,grupos_empresariais',
    })
  },

  async create(data: CreateUserInput): Promise<UserRecord> {
    const empresasIds =
      data.empresas && data.empresas.length > 0 ? data.empresas : data.empresa ? [data.empresa] : []
    const gruposIds = data.grupos_empresariais || []

    const payload: Record<string, any> = {
      name: data.name.trim(),
      email: data.email.trim(),
      password: data.password,
      passwordConfirm: data.passwordConfirm,
      role: data.role || 'empresa',
      empresa:
        data.role === 'admin'
          ? undefined
          : data.empresa || (empresasIds.length > 0 ? empresasIds[0] : undefined),
      empresas: data.role === 'admin' ? [] : empresasIds,
      grupos_empresariais: data.role === 'admin' ? [] : gruposIds,
      ativo: data.ativo ?? true,
      emailVisibility: true,
    }

    const record = await pb.collection('users').create<UserRecord>(payload, {
      expand: 'empresa,empresas,grupos_empresariais',
    })

    auditoriaCadastrosService
      .registrar({
        empresa: record.empresa || undefined,
        entidade: 'users',
        registro_id: record.id,
        registro_descricao: `${record.name || 'Usuário'} (${record.email}) - Perfil: ${record.role}`,
        acao: 'criacao',
        detalhes: {
          dados_novos: {
            name: record.name,
            email: record.email,
            role: record.role,
            empresa: record.empresa,
            empresas: record.empresas,
            grupos_empresariais: record.grupos_empresariais,
            ativo: record.ativo,
          },
        },
      })
      .catch(() => {})

    return record
  },

  async update(id: string, data: UpdateUserInput): Promise<UserRecord> {
    let anterior: UserRecord | null = null
    try {
      anterior = await pb.collection('users').getOne<UserRecord>(id)
    } catch {
      /* intentionally ignored */
    }

    const normalizaVinculos = (
      role: UserRole | undefined,
      empresasIn: string[] | undefined,
      empresaIn: string | undefined,
    ): { empresa: string | null; empresas: string[]; grupos_empresariais: string[] } => {
      if (role === 'admin') {
        return { empresa: null, empresas: [], grupos_empresariais: [] }
      }
      let empresasIds = empresasIn ?? []
      if (empresasIds.length === 0 && empresaIn) empresasIds = [empresaIn]
      const empresa = empresasIds.length > 0 ? empresasIds[0] : null
      return { empresa, empresas: empresasIds, grupos_empresariais: data.grupos_empresariais ?? [] }
    }

    let payload: Record<string, any> | null = null
    try {
      // A gravação da edição passa pelo hook de superuser
      // /backend/v1/admin/users/update — o PATCH direto do cliente em
      // /api/collections/users/records/:id não grava o cadastro de outro
      // usuário com segurança (a UI engolia o erro e o registro voltava como
      // estava). O hook valida e devolve { sucesso, erro } explícitos.
      const res = await pb.send<{
        sucesso: boolean
        erro?: string
        usuario?: Partial<UserRecord>
      }>('/backend/v1/admin/users/update', {
        method: 'POST',
        body: {
          usuario_id: id,
          name: data.name ?? '',
          email: data.email ?? '',
          role: data.role ?? '',
          ativo: data.ativo,
          ...normalizaVinculos(data.role, data.empresas, data.empresa),
        },
      })

      if (!res || !res.sucesso || !res.usuario) {
        throw new Error(res?.erro || 'Não foi possível salvar as alterações do cadastro.')
      }

      payload = res.usuario as Record<string, any>
    } catch (err: any) {
      // Erro do hook já vem com a mensagem clara ({ sucesso: false, erro }) —
      // repassa sem engolir. Erros de rede/caem no mesmo toast de falha.
      throw new Error(
        err?.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Não foi possível salvar as alterações do cadastro.',
      )
    }

    // Recarrega o registro real do banco (com expand) para a UI refletir o
    // que foi gravado de fato — nunca confiar só na resposta do hook
    let record: UserRecord
    try {
      record = await pb.collection('users').getOne<UserRecord>(id, {
        expand: 'empresa,empresas,grupos_empresariais',
      })
    } catch {
      record = anterior
        ? { ...anterior, ...(payload as Partial<UserRecord>) }
        : (payload as unknown as UserRecord)
    }

    const camposAlterados: Record<string, { antes: any; depois: any }> = {}
    if (anterior) {
      if (data.name !== undefined && data.name.trim() !== anterior.name) {
        camposAlterados.name = { antes: anterior.name, depois: record.name }
      }
      if (data.email !== undefined && data.email.trim() !== anterior.email) {
        camposAlterados.email = { antes: anterior.email, depois: record.email }
      }
      if (data.role !== undefined && data.role !== anterior.role) {
        camposAlterados.role = { antes: anterior.role, depois: record.role }
      }
      if (
        data.empresas !== undefined &&
        JSON.stringify(data.empresas) !== JSON.stringify(anterior.empresas)
      ) {
        camposAlterados.empresas = { antes: anterior.empresas, depois: record.empresas }
      }
      if (data.ativo !== undefined && data.ativo !== anterior.ativo) {
        camposAlterados.ativo = { antes: anterior.ativo, depois: record.ativo }
      }
    }

    auditoriaCadastrosService
      .registrar({
        empresa: record.empresa || anterior?.empresa || undefined,
        entidade: 'users',
        registro_id: record.id,
        registro_descricao: `${record.name || 'Usuário'} (${record.email}) - Perfil: ${record.role}`,
        acao: 'edicao',
        detalhes: {
          campos_alterados: Object.keys(camposAlterados).length > 0 ? camposAlterados : undefined,
          dados_anteriores: anterior
            ? {
                name: anterior.name,
                email: anterior.email,
                role: anterior.role,
                empresa: anterior.empresa,
                ativo: anterior.ativo,
              }
            : undefined,
          dados_novos: {
            name: record.name,
            email: record.email,
            role: record.role,
            empresa: record.empresa,
            empresas: record.empresas,
            grupos_empresariais: record.grupos_empresariais,
            ativo: record.ativo,
          },
        },
      })
      .catch(() => {})

    return record
  },

  async toggleAtivo(id: string, ativo: boolean): Promise<UserRecord> {
    let anterior: UserRecord | null = null
    try {
      anterior = await pb.collection('users').getOne<UserRecord>(id)
    } catch {
      /* intentionally ignored */
    }

    const record = await pb
      .collection('users')
      .update<UserRecord>(id, { ativo }, { expand: 'empresa' })

    auditoriaCadastrosService
      .registrar({
        empresa: record.empresa || anterior?.empresa || undefined,
        entidade: 'users',
        registro_id: record.id,
        registro_descricao: `${record.name || 'Usuário'} (${record.email}) - ${ativo ? 'Ativado' : 'Desativado'}`,
        acao: 'edicao',
        detalhes: {
          campos_alterados: {
            ativo: { antes: anterior?.ativo, depois: ativo },
          },
        },
      })
      .catch(() => {})

    return record
  },

  async resetPassword(id: string, newPassword: string): Promise<UserRecord> {
    // PATCH direto em /api/collections/users/records/:id falha para admin regular
    // (o PocketBase exige oldPassword quando um NÃO-superuser troca a senha de
    // outro registro auth). A redefinição passa pelo hook de superuser abaixo.
    const res = await pb.send<{ sucesso: boolean; erro?: string; usuario?: UserRecord }>(
      '/backend/v1/admin/users/reset-password',
      {
        method: 'POST',
        body: { usuario_id: id, nova_senha: newPassword },
      },
    )

    if (!res || !res.sucesso) {
      throw new Error(res?.erro || 'Não foi possível alterar a senha deste usuário.')
    }

    // Recarrega o registro para devolver o usuário atualizado (com expand)
    let record: UserRecord
    try {
      record = await pb.collection('users').getOne<UserRecord>(id, { expand: 'empresa' })
    } catch {
      record = res.usuario as UserRecord
    }

    auditoriaCadastrosService
      .registrar({
        empresa: record.empresa || undefined,
        entidade: 'users',
        registro_id: record.id,
        registro_descricao: `${record.name || 'Usuário'} (${record.email}) - Senha resetada manualmente`,
        acao: 'edicao',
        detalhes: {
          motivo: 'Redefinição direta de senha pelo administrador',
        },
      })
      .catch(() => {})

    return record
  },

  async delete(id: string): Promise<boolean> {
    let anterior: UserRecord | null = null
    try {
      anterior = await pb.collection('users').getOne<UserRecord>(id)
    } catch {
      /* intentionally ignored */
    }

    const res = await pb.collection('users').delete(id)

    if (res) {
      auditoriaCadastrosService
        .registrar({
          empresa: anterior?.empresa || undefined,
          entidade: 'users',
          registro_id: id,
          registro_descricao: anterior
            ? `${anterior.name || 'Usuário'} (${anterior.email})`
            : `Usuário #${id}`,
          acao: 'exclusao',
          detalhes: {
            dados_anteriores: anterior
              ? {
                  name: anterior.name,
                  email: anterior.email,
                  role: anterior.role,
                  empresa: anterior.empresa,
                  ativo: anterior.ativo,
                }
              : undefined,
          },
        })
        .catch(() => {})
    }

    return res
  },
}
