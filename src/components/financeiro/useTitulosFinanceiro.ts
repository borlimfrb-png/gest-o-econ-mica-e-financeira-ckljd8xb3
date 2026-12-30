/**
 * Hook central do módulo Financeiro: carrega as contas usadas nos títulos
 * (despesa/saída para pagar; receita/entrada para receber), centros de custo,
 * títulos e baixas das empresas ativas (FilterContext), com realtime.
 *
 * REESCRITA DE 30/12/2026 — a tela "saía" ao abrir a busca do plano de contas.
 * Causa medida no log do servidor: `GET /api/collections/plano_contas/records
 * ?expand=conta` levava ~22 SEGUNDOS no plano de uma empresa grande (o expand
 * de cada registro de plano obriga o backend a resolver a conta um a um), e a
 * tela ficava travada nesse intervalo; qualquer re-render nesse meio tempo
 * (realtime, foco de diálogo) descartava o modal aberto.
 *
 * Agora a lista de contas vem de UMA consulta em `contas` (que já tem código,
 * nome e tipo — é dela que saem os nomes exibidos), sem expand e sem paginar
 * centenas de vínculos. O vínculo `plano_contas` não é mais necessário para
 * montar o seletor; o centro sugerido é lido sob demanda pela tela do título.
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
  id: string
  codigo: string
  nome: string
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
 * Lê a coleção `contas` (1 requisição, sem expand) e separa por tipo:
 * despesa/saída para títulos a pagar, receita/entrada para a receber. A conta
 * do plano é OBRIGATÓRIA ao salvar; se a heurística não classificar nenhum
 * registro, devolve TODAS as contas em vez de uma lista vazia — sem opções o
 * seletor fica em branco e o título nunca é gravado (foi o defeito de
 * 30/12/2026: o boleto era lido e o salvamento bloqueado pela validação).
 */
export async function carregarContasPlano(
  empresasIds: string[],
  tipo: TipoTitulo,
): Promise<ContaPlanoOpcao[]> {
  const registros = await fetchAllRecords<Record<string, any>>('contas', {
    filter: filtroEmpresas(empresasIds),
    fields: 'id,codigo,nome,tipo,ordem',
  }).catch(() => [] as Record<string, any>[])

  const ehDespesa = (r: Record<string, any>): boolean => {
    const t = (r.tipo || '').toString().toLowerCase()
    if (!t) return false
    return /desp|custo|saida|debito/.test(t)
  }

  const elegiveis = registros.filter((r) => (tipo === 'pagar' ? ehDespesa(r) : !ehDespesa(r)))
  const lista = elegiveis.length ? elegiveis : registros

  return lista
    .map((r) => ({
      id: r.id,
      codigo: (r.codigo || '').toString(),
      nome: (r.nome || r.descricao || 'Sem nome').toString(),
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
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
  // usá-lo direto no array de dependências recarregava a tela sem parar.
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
