import React, { createContext, useContext, useState, useEffect } from 'react'
import {
  empresasService,
  gruposEmpresariaisService,
  balancosService,
  dreService,
  lancamentosService,
} from '@/services/financeService'
import pb from '@/lib/pocketbase/client'
import type { EmpresaRecord, GrupoEmpresarialRecord, BalancoRecord } from '@/types/finance'
import { useRealtime } from '@/hooks/use-realtime'
import { useAuth } from './AuthContext'
import { resolverEmpresasPermitidas, extractUserGruposIds } from '@/lib/vinculosEmpresas'

interface FilterContextType {
  empresas: EmpresaRecord[]
  grupos: GrupoEmpresarialRecord[]
  todasEntidades: EmpresaRecord[]
  selectedEmpresaId: string
  setSelectedEmpresaId: (id: string) => void
  selectedAno: number
  setSelectedAno: (ano: number) => void
  anosDisponiveis: number[]
  selectedEmpresa: EmpresaRecord | null
  isGrupoAtivo: boolean
  grupoAtivo: GrupoEmpresarialRecord | null
  empresasIdsAtivas: string[]
  balancosEmpresa: BalancoRecord[]
  isLoadingEmpresas: boolean
  /** true quando a última carga de empresas falhou (rede/429) e a lista ficou vazia. */
  erroEmpresas: boolean
  reloadEmpresas: () => Promise<void>
  selectedCentroCustoId: string
  setSelectedCentroCustoId: (id: string) => void
  userEmpresasIds: string[]
  userGruposIds: string[]
}

const FilterContext = createContext<FilterContextType | undefined>(undefined)

export const FilterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    isAuthenticated,
    isAdmin,
    empresaVinculadaId,
    user,
    userEmpresasIds: authEmpresasIds,
    userGruposIds: authGruposIds,
  } = useAuth()

  const [gruposState, setGruposState] = useState<GrupoEmpresarialRecord[]>([])

  // Grupos vinculados ao usuário
  const userGruposIds: string[] = React.useMemo(() => {
    if (isAdmin) return []
    const fromAuth = Array.isArray(authGruposIds) ? authGruposIds : []
    const fromUser = extractUserGruposIds(user)
    return Array.from(new Set([...fromAuth, ...fromUser].filter(Boolean)))
  }, [isAdmin, authGruposIds, user])

  // Lista de IDs de todas as empresas acessíveis pelo usuário autenticado (individuais + dos grupos vinculados)
  const userEmpresasIds: string[] = React.useMemo(() => {
    if (isAdmin) return []
    const resolucao = resolverEmpresasPermitidas({
      user,
      gruposDisponiveis: gruposState,
    })
    const list = [...resolucao.todasEmpresasIds]
    if (Array.isArray(authEmpresasIds) && authEmpresasIds.length > 0) {
      list.push(...authEmpresasIds)
    }
    if (empresaVinculadaId && !list.includes(empresaVinculadaId)) {
      list.push(empresaVinculadaId)
    }
    return Array.from(new Set(list.filter(Boolean)))
  }, [isAdmin, user, gruposState, authEmpresasIds, empresaVinculadaId])

  const isCliente = user?.role === 'cliente'

  // Para usuário não-admin com empresa única fixada (apenas 1 empresa e nenhum grupo vinculado)
  const empresaFixada =
    !isAdmin && !isCliente && userEmpresasIds.length === 1 && userGruposIds.length === 0
      ? userEmpresasIds[0]
      : null

  const [empresas, setEmpresas] = useState<EmpresaRecord[]>([])
  const [grupos, setGrupos] = useState<GrupoEmpresarialRecord[]>([])
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string>(() => {
    return localStorage.getItem('filter_selected_empresa_id') || ''
  })

  // Sincronizar persistência no localStorage
  useEffect(() => {
    if (selectedEmpresaId) {
      localStorage.setItem('filter_selected_empresa_id', selectedEmpresaId)
    }
  }, [selectedEmpresaId])
  const [selectedAno, setSelectedAno] = useState<number>(2024)
  const [balancosEmpresa, setBalancosEmpresa] = useState<BalancoRecord[]>([])
  const [anosDisponiveis, setAnosDisponiveis] = useState<number[]>([2024, 2023])
  const [isLoadingEmpresas, setIsLoadingEmpresas] = useState<boolean>(true)
  const [erroEmpresas, setErroEmpresas] = useState<boolean>(false)
  // Sequenciador de cargas: evita que uma carga antiga (iniciada antes de user/
  // vínculos estarem prontos) termine por último e sobrescreva a lista boa
  // com um resultado filtrado vazio.
  const cargaSeqRef = React.useRef(0)
  const [selectedCentroCustoId, setSelectedCentroCustoId] = useState<string>(() => {
    return localStorage.getItem('filter_centro_custo_id') || 'todos'
  })

  useEffect(() => {
    if (selectedCentroCustoId) {
      localStorage.setItem('filter_centro_custo_id', selectedCentroCustoId)
    }
  }, [selectedCentroCustoId])

  const loadEmpresasEGrupos = async () => {
    if (!isAuthenticated) return
    const cargaAtual = ++cargaSeqRef.current
    try {
      setIsLoadingEmpresas(true)
      setErroEmpresas(false)
      // 1. Grupos pré-hidratados que possam vir no expand do usuário autenticado
      const gruposDoExpand = (user?.expand?.grupos_empresariais || []) as GrupoEmpresarialRecord[]

      let falhaEmpresas = false
      const [listEmpresasRaw, listGruposRaw] = await Promise.all([
        empresasService.getAll().catch((err) => {
          falhaEmpresas = true
          console.warn('[FilterContext] Falha ao listar todas as empresas:', err)
          return [] as EmpresaRecord[]
        }),
        gruposEmpresariaisService.getAll().catch(() => [] as GrupoEmpresarialRecord[]),
      ])

      // Consolida grupos (listagem pública + expand do usuário)
      const gruposMap = new Map<string, GrupoEmpresarialRecord>()
      for (const g of listGruposRaw) {
        if (g?.id) gruposMap.set(g.id, g)
      }
      for (const g of gruposDoExpand) {
        if (g?.id && !gruposMap.has(g.id)) gruposMap.set(g.id, g)
      }

      // Se o usuário possui grupos vinculados não retornados ou incompletos, buscar getOne
      if (userGruposIds.length > 0) {
        const faltantes = userGruposIds.filter(
          (gid) => !gruposMap.has(gid) || !Array.isArray(gruposMap.get(gid)?.empresas),
        )
        if (faltantes.length > 0) {
          const buscados = await Promise.all(
            faltantes.map(async (gid) => {
              try {
                return await pb
                  .collection('grupos_empresariais')
                  .getOne<GrupoEmpresarialRecord>(gid, {
                    expand: 'empresas',
                  })
              } catch (e) {
                console.warn(`[FilterContext] Grupo ${gid} não pôde ser recuperado via getOne:`, e)
                return null
              }
            }),
          )
          for (const b of buscados) {
            if (b?.id) gruposMap.set(b.id, b)
          }
        }
      }

      const listGrupos = Array.from(gruposMap.values())
      setGruposState(listGrupos)

      // Mapa para deduplicação e acesso rápido
      const empresasMap = new Map<string, EmpresaRecord>()
      for (const emp of listEmpresasRaw) {
        if (emp?.id) {
          empresasMap.set(emp.id, emp)
        }
      }

      // Resolver todos os IDs de empresas autorizadas para o usuário (individuais + dos grupos vinculados)
      const vinculosCalculados = resolverEmpresasPermitidas({
        user,
        gruposDisponiveis: listGrupos,
      })
      const idsPermitidos = Array.from(
        new Set([...userEmpresasIds, ...vinculosCalculados.todasEmpresasIds].filter(Boolean)),
      )

      // DETERMINISMO TOTAL PARA VÍNCULOS (BUSCA PREVENTIVA INDIVIDUAL E INCONDICIONAL):
      // Para cada ID de vínculo do usuário (individuais + membros dos grupos) que não estiver presente na lista carregada,
      // fazer pb.collection('empresas').getOne(id) e mesclar no empresasMap.
      if (idsPermitidos.length > 0) {
        const idsAusentes = idsPermitidos.filter((id) => !empresasMap.has(id))
        if (idsAusentes.length > 0) {
          const fetchedIndividuais = await Promise.all(
            idsAusentes.map(async (id) => {
              try {
                return await pb.collection('empresas').getOne<EmpresaRecord>(id)
              } catch (err) {
                console.warn(`[FilterContext] Falha ao recuperar empresa individual id=${id}:`, err)
                return null
              }
            }),
          )

          for (const emp of fetchedIndividuais) {
            if (emp && emp.id) {
              empresasMap.set(emp.id, emp)
            }
          }
        }
      }

      const todasEmpresasCarregadas = Array.from(empresasMap.values())

      let empresasFiltradas: EmpresaRecord[] = todasEmpresasCarregadas
      let gruposFiltrados: GrupoEmpresarialRecord[] = listGrupos

      // Para perfil cliente: montar a lista estritamente a partir dos vínculos do usuário (individuais + empresas dos grupos);
      // manter o bloqueio de segurança (cliente só vê empresas e grupos dos vínculos dele).
      if (isCliente) {
        if (idsPermitidos.length > 0) {
          const listaCliente: EmpresaRecord[] = []
          for (const vId of idsPermitidos) {
            const empRecord = empresasMap.get(vId)
            if (empRecord && !listaCliente.some((e) => e.id === empRecord.id)) {
              listaCliente.push(empRecord)
            }
          }
          empresasFiltradas = listaCliente
        } else {
          empresasFiltradas = []
        }
        // Mantém apenas os grupos vinculados ao usuário cliente
        gruposFiltrados = listGrupos.filter((g) => userGruposIds.includes(g.id))
      } else if (!isAdmin && idsPermitidos.length > 0) {
        empresasFiltradas = todasEmpresasCarregadas.filter((e) => idsPermitidos.includes(e.id))
        const gruposPermitidosIds = userGruposIds
        gruposFiltrados = listGrupos.filter(
          (g) =>
            gruposPermitidosIds.includes(g.id) ||
            (g.empresas || []).some((empId) => idsPermitidos.includes(empId)),
        )
      }

      // PROTEÇÃO CONTRA A REINCIDÊNCIA DO "NENHUMA EMPRESA CADASTRADA":
      // se o filtro por vínculos descartou TODAS as empresas que o backend já
      // retornou (vínculo com formato inesperado, id desatualizado etc.), o
      // perfil NÃO-cliente volta a ver a lista autorizada pelo backend — a
      // consulta à coleção já é o limite de permissão real. Perfil cliente
      // mantém o bloqueio estrito pelos vínculos dele.
      if (!isCliente && empresasFiltradas.length === 0 && todasEmpresasCarregadas.length > 0) {
        console.warn(
          '[FilterContext] Filtro por vínculos zerou a lista de empresas; exibindo as empresas retornadas pelo backend.',
          {
            perfil: user?.role,
            idsPermitidos,
            carregadas: todasEmpresasCarregadas.length,
          },
        )
        empresasFiltradas = todasEmpresasCarregadas
      }

      // Ordenar alfabeticamente pelo nome/nome_fantasia para consistência no seletor
      empresasFiltradas.sort((a, b) => {
        const nomeA = a.nome_fantasia || a.nome || ''
        const nomeB = b.nome_fantasia || b.nome || ''
        return nomeA.localeCompare(nomeB)
      })

      if (import.meta.env.DEV) {
        console.log(
          `[FilterContext dev] empresas disponíveis (${empresasFiltradas.length}) vs. vinculadas (${userEmpresasIds.length}):`,
          {
            perfil: user?.role,
            userEmpresasIds,
            empresasDisponiveis: empresasFiltradas.map((e) => ({
              id: e.id,
              nome: e.nome,
              nome_fantasia: e.nome_fantasia,
            })),
          },
        )
      }

      // Uma carga mais recente começou: descarta este resultado obsoleto.
      if (cargaAtual !== cargaSeqRef.current) return

      setEmpresas(empresasFiltradas)
      setGrupos(gruposFiltrados)

      const todasEntidadesIds = [
        ...empresasFiltradas.map((e) => e.id),
        ...gruposFiltrados.map((g) => `grupo-${g.id}`),
      ]

      if (todasEntidadesIds.length > 0) {
        // Se a empresa atualmente selecionada não pertencer à lista permitida, redefine.
        // Dá preferência ao valor salvo no localStorage se ele pertencer à lista permitida.
        setSelectedEmpresaId((prevId) => {
          if (prevId && todasEntidadesIds.includes(prevId)) {
            return prevId
          }
          const savedId = localStorage.getItem('filter_selected_empresa_id')
          if (savedId && todasEntidadesIds.includes(savedId)) {
            return savedId
          }
          return todasEntidadesIds[0]
        })
      } else {
        setSelectedEmpresaId('')
      }

      // Consulta falhou e nada veio: sinalizar erro em vez de deixar a tela
      // dizer "Nenhuma empresa cadastrada" (mensagem enganosa).
      if (falhaEmpresas && empresasFiltradas.length === 0) {
        setErroEmpresas(true)
      }
    } catch (err) {
      console.error('Erro ao carregar empresas e grupos:', err)
      setErroEmpresas(true)
    } finally {
      setIsLoadingEmpresas(false)
    }
  }

  useEffect(() => {
    if (isAuthenticated) {
      loadEmpresasEGrupos()
    } else {
      setEmpresas([])
      setGrupos([])
      setSelectedEmpresaId('')
      setErroEmpresas(false)
    }
  }, [
    isAuthenticated,
    isAdmin,
    isCliente,
    empresaVinculadaId,
    user?.role,
    user?.empresa,
    JSON.stringify(user?.empresas || []),
    JSON.stringify((user as any)?.grupos_empresariais || []),
    JSON.stringify(authEmpresasIds || []),
    JSON.stringify(userEmpresasIds || []),
    JSON.stringify(userGruposIds || []),
  ])

  // Realtime empresas
  useRealtime<EmpresaRecord>(
    'empresas',
    () => {
      loadEmpresasEGrupos()
    },
    isAuthenticated,
  )

  // Realtime grupos_empresariais
  useRealtime<GrupoEmpresarialRecord>(
    'grupos_empresariais',
    () => {
      loadEmpresasEGrupos()
    },
    isAuthenticated,
  )

  // Carregar anos disponíveis a partir de balancos, dre e lançamentos da empresa selecionada
  const loadExerciciosEmpresa = async (empresaId: string) => {
    if (!empresaId) return
    try {
      // Se for grupo ('grupo-XXX'), não busca por empresa específica ou busca balancos das empresas do grupo
      const isGrupo = empresaId.startsWith('grupo-')
      const targetEmpresaId = isGrupo ? undefined : empresaId

      // Os anos vêm dos balanços, da DRE e do ANO MAIS ANTIGO/MAIS NOVO de
      // lançamento — duas consultas de 1 registro, em vez de baixar todos os
      // lançamentos da empresa só para descobrir quais anos existem (isso
      // estourava o limite de requisições com bases grandes).
      const [bList, dreList, faixaLanc] = await Promise.all([
        targetEmpresaId
          ? balancosService.getByEmpresa(targetEmpresaId).catch(() => [] as BalancoRecord[])
          : Promise.resolve([] as BalancoRecord[]),
        targetEmpresaId
          ? dreService.getByEmpresa(targetEmpresaId).catch(() => [])
          : Promise.resolve([]),
        targetEmpresaId
          ? lancamentosService
              .getPrimeiraEUltimaData(targetEmpresaId)
              .catch(() => ({ min: null, max: null }))
          : Promise.resolve({ min: null, max: null }),
      ])

      setBalancosEmpresa(bList)

      const anosBalancos = bList.map((b) => b.ano).filter(Boolean)
      const anosDre = dreList.map((d: any) => d.ano).filter(Boolean)
      const anosLancamentos: number[] = []
      for (const dataLanc of [faixaLanc.min, faixaLanc.max]) {
        if (!dataLanc) continue
        const y = new Date(dataLanc).getFullYear()
        if (!isNaN(y) && y > 1900 && y < 2100) anosLancamentos.push(y)
      }
      // Preenche a faixa entre o primeiro e o último ano com lançamento.
      if (anosLancamentos.length === 2) {
        const [menor, maior] = anosLancamentos.sort((a, b) => a - b)
        for (let y = menor + 1; y < maior; y++) anosLancamentos.push(y)
      }

      const anosCompletos = Array.from(
        new Set([...anosBalancos, ...anosDre, ...anosLancamentos]),
      ).sort((a, b) => b - a)

      if (anosCompletos.length > 0) {
        setAnosDisponiveis(anosCompletos)
        // Seleciona por padrão o ano mais recente que possua dados reais
        setSelectedAno((prevAno) => (anosCompletos.includes(prevAno) ? prevAno : anosCompletos[0]))
      } else {
        const anosPadrao = [new Date().getFullYear(), new Date().getFullYear() - 1]
        setAnosDisponiveis(anosPadrao)
        setSelectedAno((prevAno) => (anosPadrao.includes(prevAno) ? prevAno : anosPadrao[0]))
      }
    } catch (err) {
      console.error('Erro ao carregar exercícios da empresa:', err)
    }
  }

  useEffect(() => {
    if (selectedEmpresaId) {
      loadExerciciosEmpresa(selectedEmpresaId)
    }
  }, [selectedEmpresaId])

  // Realtime balancos
  useRealtime<BalancoRecord>(
    'balancos',
    () => {
      if (selectedEmpresaId) {
        loadExerciciosEmpresa(selectedEmpresaId)
      }
    },
    isAuthenticated,
  )

  // Realtime dre
  useRealtime(
    'dre',
    () => {
      if (selectedEmpresaId) {
        loadExerciciosEmpresa(selectedEmpresaId)
      }
    },
    isAuthenticated,
  )

  // Converte grupos em formato compatível com EmpresaRecord para renderização uniforme
  const entidadesGrupos: EmpresaRecord[] = grupos.map((g) => {
    const qtdEmpresas = (g.empresas || []).length
    return {
      id: `grupo-${g.id}`,
      collectionId: g.collectionId,
      collectionName: g.collectionName,
      created: g.created,
      updated: g.updated,
      nome: g.nome,
      nome_fantasia: `Grupo (${qtdEmpresas} ${qtdEmpresas === 1 ? 'empresa' : 'empresas'})`,
      cnpj: 'CONSOLIDADO',
      segmento: 'Outros' as any,
      observacoes: g.descricao || '',
      is_grupo: true,
      grupo_id: g.id,
      empresas_ids: g.empresas || [],
    } as EmpresaRecord
  })

  const todasEntidades = [...empresas, ...entidadesGrupos]

  const isGrupoAtivo = selectedEmpresaId.startsWith('grupo-')
  const grupoAtivo = isGrupoAtivo
    ? grupos.find((g) => `grupo-${g.id}` === selectedEmpresaId) || null
    : null

  const selectedEmpresa =
    todasEntidades.find((e) => e.id === selectedEmpresaId) ||
    empresas.find((e) => e.id === selectedEmpresaId) ||
    null

  // Lista desagregada de IDs de empresas ativas (para empresa única ou membros do grupo)
  // IMPORTANTE: Se o cliente tem selectedEmpresaId selecionada, ela é a empresa ativa.
  // Se ainda não houver selectedEmpresaId ou for grupo inválido, e o cliente tiver empresas vinculadas,
  // mantemos a primeira da lista como padrão até seleção, mas NUNCA forçamos apenas userEmpresasIds[0] se houver selectedEmpresaId válida.
  // IMPORTANTE: referência ESTÁVEL entre renders (useMemo por conteúdo). Array
  // novo a cada render entrava nas deps de useEffect/useCallback das telas do
  // hub (/analise-economica-financeira e /cliente/indicadores) e causava loop
  // infinito de consultas (Maximum update depth) — tela crashava e caía para "/".
  const empresasIdsAtivas: string[] = React.useMemo(() => {
    if (isGrupoAtivo && grupoAtivo && (grupoAtivo.empresas || []).length > 0) {
      return grupoAtivo.empresas || []
    }
    if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')) {
      return [selectedEmpresaId]
    }
    if (empresaFixada) {
      return [empresaFixada]
    }
    if (isCliente && userEmpresasIds.length > 0) {
      return selectedEmpresaId && userEmpresasIds.includes(selectedEmpresaId)
        ? [selectedEmpresaId]
        : [userEmpresasIds[0]]
    }
    return []
  }, [isGrupoAtivo, grupoAtivo, selectedEmpresaId, empresaFixada, isCliente, userEmpresasIds])

  return (
    <FilterContext.Provider
      value={{
        empresas,
        grupos,
        todasEntidades,
        selectedEmpresaId,
        setSelectedEmpresaId: (id: string) => {
          // Se for perfil cliente: restringe a seleção estritamente às empresas e grupos do seu vínculo
          if (isCliente) {
            const isGrupoValidoCliente =
              id.startsWith('grupo-') && userGruposIds.includes(id.replace(/^grupo-/, ''))
            if (userEmpresasIds.includes(id) || isGrupoValidoCliente) {
              setSelectedEmpresaId(id)
              localStorage.setItem('filter_selected_empresa_id', id)
            } else if (
              userEmpresasIds.length > 0 &&
              (!selectedEmpresaId ||
                (!userEmpresasIds.includes(selectedEmpresaId) &&
                  !(
                    selectedEmpresaId.startsWith('grupo-') &&
                    userGruposIds.includes(selectedEmpresaId.replace(/^grupo-/, ''))
                  )))
            ) {
              const fallbackId = userEmpresasIds[0]
              setSelectedEmpresaId(fallbackId)
              localStorage.setItem('filter_selected_empresa_id', fallbackId)
            }
            return
          }

          // Se for usuário com apenas uma empresa fixada, mantém ela
          if (empresaFixada) {
            setSelectedEmpresaId(empresaFixada)
            return
          }

          // Se for usuário não-admin com empresas vinculadas, só permite as suas
          if (!isAdmin && userEmpresasIds.length > 0) {
            const isGrupoPermitido =
              id.startsWith('grupo-') && grupos.some((g) => `grupo-${g.id}` === id)
            if (userEmpresasIds.includes(id) || isGrupoPermitido) {
              setSelectedEmpresaId(id)
            }
            return
          }

          setSelectedEmpresaId(id)
        },
        selectedAno,
        setSelectedAno,
        anosDisponiveis,
        selectedEmpresa,
        isGrupoAtivo,
        grupoAtivo,
        empresasIdsAtivas,
        balancosEmpresa,
        isLoadingEmpresas,
        erroEmpresas,
        reloadEmpresas: loadEmpresasEGrupos,
        selectedCentroCustoId,
        setSelectedCentroCustoId,
        userEmpresasIds,
        userGruposIds,
      }}
    >
      {children}
    </FilterContext.Provider>
  )
}

export function useFilter(): FilterContextType {
  const ctx = useContext(FilterContext)
  if (!ctx) {
    throw new Error('useFilter must be used within a FilterProvider')
  }
  return ctx
}
