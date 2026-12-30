/**
 * Hook central do módulo Financeiro: carrega as contas usadas nos títulos,
 * centros de custo, títulos e baixas das empresas ativas (FilterContext), com
 * realtime.
 *
 * HISTÓRICO DE 30/12/2026 — dois defeitos no mesmo ponto:
 *
 * 1. "A tela sai ao abrir a busca do plano de contas". Causa medida no log do
 *    servidor: `GET /api/collections/plano_contas/records?expand=conta` levava
 *    ~22 SEGUNDOS (o expand resolve a conta registro a registro) e travava a
 *    tela; qualquer re-render nesse intervalo descartava o modal aberto.
 *
 * 2. A primeira tentativa de acelerar passou a devolver o ID DA CONTA como se
 *    fosse o id do vínculo do plano — e o POST de titulos_pagar virou 400
 *    ("Failed to create record"), porque a coleção exige um registro de
 *    `plano_contas`. O id devolvido aqui É o do plano_contas, sempre.
 *
 * A solução final lê as DUAS coleções sem expand (baratas) e junta em memória:
 *   - `plano_contas`: id, conta, centro, tipo_despesa (é o vínculo que o título
 *     grava);
 *   - `contas`: id, codigo, nome, tipo (é de onde saem código e nome exibidos).
 * Nenhum expand, nenhuma consulta de 22 segundos, e o id continua correto.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import {
  titulosService,
  type BaixaRecord,
  type TipoTitulo,
  type TituloComBaixas,
  type TituloRecord,
} from '@/services/titulosService'

export interface ContaPlanoOpcao {
  /** ID do registro em `plano_contas` — é o que o título grava em plano_conta. */
  id: string
  codigo: string
  nome: string
  /** Centro de custo do vínculo, quando houver (sugestão para o título). */
  centro?: string
}

export interface CentroOpcao {
  id: string
  nome: string
}

function filtroEmpresas(idsEmpresas: string[]): string {
  return `(${idsEmpresas.map((id) => `empresa='${id}'`).join(' || ')})`
}

/**
 * Contas do Plano de Contas para o seletor do título.
 *
 * Devolve o par (vínculo do plano → dado da conta) já resolvido no cliente.
 * Separa por tipo: despesa/saída para títulos a pagar, receita/entrada para a
 * receber. A conta é OBRIGATÓRIA ao salvar; se a heurística não classificar
 * nada, devolve TODOS os vínculos em vez de lista vazia — sem opções o seletor
 * fica em branco e o título nunca é gravado.
 */
export async function carregarContasPlano(
  empresasIds: string[],
  tipo: TipoTitulo,
): Promise<ContaPlanoOpcao[]> {
  const [vinculos, contas] = await Promise.all([
    fetchAllRecords<Record<string, any>>('plano_contas', {
      filter: filtroEmpresas(empresasIds),
      fields: 'id,conta,centro,tipo_despesa,codigo,descricao',
    }).catch(() => [] as Record<string, any>[]),
    fetchAllRecords<Record<string, any>>('contas', {
      filter: filtroEmpresas(empresasIds),
      fields: 'id,codigo,nome,tipo',
    }).catch(() => [] as Record<string, any>[]),
  ])

  if (!vinculos.length) return []

  const porConta = new Map<string, Record<string, any>>()
  for (const c of contas) porConta.set(c.id, c)

  const ehDespesa = (contaId: string): boolean => {
    const conta = porConta.get(contaId)
    const t = (conta?.tipo || '').toString().toLowerCase()
    if (t) return /desp|custo|saida|debito/.test(t)
    // Sem tipo na conta: heurística pelo código do plano (padrão 1.x ativo).
    const codigo = ((conta?.codigo || '').toString() || '').trim()
    if (/^1/.test(codigo)) return false
    if (/^[2345]/.test(codigo)) return true
    return false
  }

  const opcoes: ContaPlanoOpcao[] = vinculos.map((v) => {
    const conta = porConta.get(v.conta)
    return {
      id: v.id,
      codigo: (conta?.codigo || v.codigo || '').toString(),
      nome: (conta?.nome || v.descricao || 'Sem nome').toString(),
      centro: v.centro || undefined,
    }
  })

  const elegiveis = opcoes.filter((o) => {
    const contaId = vinculos.find((v) => v.id === o.id)?.conta
    return tipo === 'pagar' ? ehDespesa(contaId) : !ehDespesa(contaId)
  })

  const lista = elegiveis.length ? elegiveis : opcoes
  return lista.sort((a, b) => a.codigo.localeCompare(b.codigo))
}

export async function carregarCentros(empresasIds: string[]): Promise<CentroOpcao[]> {
  const registros = await fetchAllRecords<Record<string, any>>('centros', {
    filter: filtroEmpresas(empresasIds),
    fields: 'id,nome,sequencia',
  }).catch(() => [] as Record<string, any>[])
  return registros
    .map((r) => ({ id: r.id, nome: (r.nome || r.descricao || 'Sem nome').toString() }))
    .sort((a, b) => a.nome.localeCompare(b.nome))
}

export interface UseTitulosFinanceiroResultado {
  titulos: TituloComBaixas[]
  baixas: BaixaRecord[]
  carregando: boolean
  recarregar: () => void
  excluirBaixa: (baixaId: string) => Promise<void>
}

export function useTitulosFinanceiro(
  tipo: TipoTitulo,
  empresasIds: string[],
  empresaAtualId: string,
  userId: string,
): UseTitulosFinanceiroResultado {
  const [titulos, setTitulos] = useState<TituloRecord[]>([])
  const [baixas, setBaixas] = useState<BaixaRecord[]>([])
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  useRealtimeDebounced(tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber', () => recarregar())
  useRealtimeDebounced('baixas_titulos', () => recarregar())

  // Chave estável: empresasIds é recriado a cada render do FilterContext, e
  // usá-lo direto nas dependências recarregava a tela sem parar.
  const idsKey = empresasIds.join('|')

  useEffect(() => {
    if (!idsKey) {
      setTitulos([])
      setBaixas([])
      setCarregando(false)
      return
    }
    let cancelado = false
    setCarregando(true)
    const ids = idsKey.split('|')
    Promise.all([titulosService.listarTodos(tipo, ids), titulosService.listarBaixas(tipo, ids)])
      .then(([ts, bs]) => {
        if (cancelado) return
        setTitulos(ts)
        setBaixas(bs)
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
  }, [tipo, idsKey, versao])

  const titulosComBaixas = useMemo(() => {
    const mapa: Record<string, number> = {}
    for (const b of baixas) {
      mapa[b.titulo_id] = (mapa[b.titulo_id] || 0) + (Number(b.valor_pago) || 0)
    }
    const hoje = new Date().toISOString().slice(0, 10)
    return titulos.map((t) => {
      const totalBaixado = mapa[t.id] || 0
      const saldo = Math.max(0, (Number(t.valor) || 0) - totalBaixado)
      const vencido = t.vencimento ? t.vencimento.slice(0, 10) < hoje : false
      let status: TituloComBaixas['status']
      if (saldo <= 0.004) status = 'pago'
      else if (totalBaixado > 0) status = 'pago_parcial'
      else if (vencido) status = 'atrasado'
      else status = 'aberto'
      return { titulo: t, totalBaixado, saldo, status }
    })
  }, [titulos, baixas])

  const excluirBaixa = useCallback(
    async (baixaId: string) => {
      await titulosService.excluirBaixa(baixaId)
      recarregar()
    },
    [recarregar],
  )

  return { titulos: titulosComBaixas, baixas, carregando, recarregar, excluirBaixa }
}
