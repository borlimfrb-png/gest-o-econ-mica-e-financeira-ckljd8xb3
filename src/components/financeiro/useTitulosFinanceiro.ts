/**
 * Hook central do módulo Financeiro: carrega contas do plano de contas
 * (despesa/saída para pagar; receita/entrada para receber), centros de custo,
 * títulos e baixas das empresas ativas (FilterContext), com realtime.
 *
 * A conta do plano (plano_contas) aponta para a coleção 'contas', que é de
 * onde vêm o NOME e o TIPO (Receita/Despesa) exibidos nos seletores e
 * relatórios — o registro de plano_contas em si costuma ter descricao vazia.
 *
 * Nunca usa useParams().id — empresa vem de selectedEmpresaId/empresasIdsAtivas.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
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
 * Heurística no padrão do app para separar contas de despesa/saída
 * (títulos a pagar) de receita/entrada (títulos a receber) do plano_contas:
 * primeiro pelo campo tipo/natureza quando existir; senão pelo código
 * (1.x/3.x/4.x/5.x = despesa, 2.x/3.1.x receitas — ver planoContasPadrao).
 *
 * A conta do plano é OBRIGATÓRIA ao salvar o título: se a heurística não
 * classificar nenhum registro (códigos fora do padrão, ex. "PC-001", ou sem
 * tipo), devolve TODAS as contas em vez de uma lista vazia — sem isso o
 * seletor fica sem opções e o título nunca é gravado (o boleto é lido, mas o
 * salvamento é bloqueado pela validação).
 */
export async function carregarContasPlano(
  empresasIds: string[],
  tipo: TipoTitulo,
): Promise<ContaPlanoOpcao[]> {
  const registros = await fetchAllRecords<Record<string, any>>('plano_contas', {
    filter: filtroEmpresas(empresasIds),
    expand: 'conta',
  }).catch(() => [] as Record<string, any>[])

  // Classificação: primeiro pelo tipo da conta vinculada (Receita/Despesa);
  // sem vínculo, heurística pelo código (1.x ativo = entrada; 2.x/3.x/4.x/5.x
  // = despesa — ver planoContasPadrao). Códigos fora do padrão (ex. "PC-226")
  // não classificam.
  const ehDespesa = (r: Record<string, any>): boolean => {
    const tipoConta = (r.expand?.conta?.tipo || '').toString().toLowerCase()
    if (tipoConta) return tipoConta === 'despesa'
    const campoTipo = (r.tipo || r.natureza || r.classificacao || '').toString().toLowerCase()
    if (campoTipo) {
      return /desp|saida|debito|custo/.test(campoTipo)
    }
    const codigo = (r.codigo || '').toString()
    if (/^1/.test(codigo)) return false // ativo/circulante: entrada
    if (/^2/.test(codigo)) return true // passivo: saída
    if (/^[345]/.test(codigo)) return true // resultado: despesas
    return false
  }

  const elegiveis = registros.filter((r) => (tipo === 'pagar' ? ehDespesa(r) : !ehDespesa(r)))
  // Fallback: nunca devolver lista vazia quando há registros — sem opções o
  // seletor obrigatório fica em branco e o título NUNCA é gravado (o boleto é
  // lido com sucesso, mas o salvamento é bloqueado pela validação).
  const lista = elegiveis.length ? elegiveis : registros
  return lista
    .map((r) => ({
      id: r.id,
      codigo: (r.codigo || '').toString(),
      // O nome real mora na conta vinculada; descricao do plano_contas é
      // secundária (muitas vezes vazia).
      nome: (r.expand?.conta?.nome || r.descricao || r.nome || 'Sem nome').toString(),
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
}

export async function carregarCentros(empresasIds: string[]): Promise<CentroOpcao[]> {
  const registros = await fetchAllRecords<Record<string, any>>('centros', {
    filter: filtroEmpresas(empresasIds),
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

  // Realtime nas três coleções que afetam os cálculos (padrão do app).
  useRealtimeDebounced(tipo === 'pagar' ? 'titulos_pagar' : 'titulos_receber', () => recarregar())
  useRealtimeDebounced('baixas_titulos', () => recarregar())

  useEffect(() => {
    if (!empresasIds.length) {
      setTitulos([])
      setBaixas([])
      setCarregando(false)
      return
    }
    let cancelado = false
    setCarregando(true)
    Promise.all([
      titulosService.listarTodos(tipo, empresasIds),
      titulosService.listarBaixas(tipo, empresasIds),
    ])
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
  }, [tipo, empresasIds.join('|'), versao])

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
