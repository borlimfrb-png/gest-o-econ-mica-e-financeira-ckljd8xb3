import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import { buildEmpresasFilter, type QueryEmpresasOptions } from '@/services/financeService'

/**
 * Serviço do módulo Controle Bancário (subitem do menu Financeiro).
 *
 * Coleções: `contas_bancarias` e `movimentos_bancarios` (migração 0128).
 * Padrão do titulosService: o filtro por empresa/grupo vem de
 * buildEmpresasFilter (empresasIdsAtivas do FilterContext), valores crus do
 * backend (formatação pt-BR só no frontend) e realtime via useRealtimeDebounced
 * nas telas.
 */

export type TipoMovimentoBancario = 'deposito' | 'retirada' | 'transferencia'

export const TIPOS_MOVIMENTO: { valor: TipoMovimentoBancario; rotulo: string }[] = [
  { valor: 'deposito', rotulo: 'Depósito (entrada)' },
  { valor: 'retirada', rotulo: 'Retirada (saída)' },
  { valor: 'transferencia', rotulo: 'Transferência' },
]

export interface ContaBancariaRecord {
  id: string
  empresa: string
  user?: string
  banco: string
  agencia?: string
  conta?: string
  apelido?: string
  cor?: string
  saldo_inicial?: number
  ativo?: boolean
  observacoes?: string
  created?: string
  updated?: string
}

export interface MovimentoBancarioRecord {
  id: string
  empresa: string
  user?: string
  conta_bancaria: string
  tipo: TipoMovimentoBancario
  data: string
  valor?: number
  descricao?: string
  plano_conta?: string
  centro?: string
  conciliado?: boolean
  conciliado_em?: string
  titulo_id?: string
  /** Id da baixa (baixas_titulos) que gerou o movimento automaticamente. */
  baixa_id?: string
  /** Id da contraparte quando tipo = transferencia. */
  transferencia_id?: string
  created?: string
  updated?: string
  expand?: {
    conta_bancaria?: ContaBancariaRecord
    plano_conta?: { id: string; nome?: string; codigo?: string }
    centro?: { id: string; nome?: string; codigo?: string }
  }
}

function currentUserId(): string {
  return pb.authStore.record?.id || ''
}

const EXPAND = 'conta_bancaria,plano_conta,centro'

// ---------------------------------------------------------------------------
// Contas bancárias
// ---------------------------------------------------------------------------

export const contasBancariasService = {
  async getAll(options?: QueryEmpresasOptions): Promise<ContaBancariaRecord[]> {
    const params: Record<string, unknown> = { sort: '-created' }
    const filter = buildEmpresasFilter(options?.empresaId, options?.empresasIds)
    if (filter) params.filter = filter
    return await fetchAllRecords<ContaBancariaRecord>('contas_bancarias', params)
  },

  async create(data: {
    empresa: string
    banco: string
    agencia?: string
    conta?: string
    apelido?: string
    cor?: string
    saldo_inicial?: number
    ativo?: boolean
    observacoes?: string
  }): Promise<ContaBancariaRecord> {
    return await pb.collection('contas_bancarias').create<ContaBancariaRecord>({
      empresa: data.empresa,
      user: currentUserId() || undefined,
      banco: data.banco.trim(),
      agencia: data.agencia?.trim() || '',
      conta: data.conta?.trim() || '',
      apelido: data.apelido?.trim() || '',
      cor: data.cor || '#3b82f6',
      saldo_inicial: Number(data.saldo_inicial) || 0,
      ativo: data.ativo !== undefined ? data.ativo : true,
      observacoes: data.observacoes?.trim() || '',
    } as never)
  },

  async update(
    id: string,
    data: Partial<Omit<ContaBancariaRecord, 'id' | 'empresa' | 'user' | 'created' | 'updated'>>,
  ): Promise<ContaBancariaRecord> {
    return await pb.collection('contas_bancarias').update<ContaBancariaRecord>(id, data as never)
  },

  async delete(id: string): Promise<void> {
    await pb.collection('contas_bancarias').delete(id)
  },
}

// ---------------------------------------------------------------------------
// Movimentos bancários
// ---------------------------------------------------------------------------

export const movimentosBancariosService = {
  async getAll(options?: QueryEmpresasOptions): Promise<MovimentoBancarioRecord[]> {
    const params: Record<string, unknown> = {
      sort: '-data,-created',
      expand: EXPAND,
    }
    const filter = buildEmpresasFilter(options?.empresaId, options?.empresasIds)
    if (filter) params.filter = filter
    return await fetchAllRecords<MovimentoBancarioRecord>('movimentos_bancarios', params)
  },

  /**
   * Cria um movimento simples (depósito = entrada; retirada = saída).
   * Transferência NÃO passa por aqui — use criarTransferencia.
   */
  async create(data: {
    empresa: string
    conta_bancaria: string
    tipo: TipoMovimentoBancario
    data: string
    valor: number
    descricao?: string
    plano_conta?: string
    centro?: string
    titulo_id?: string
    conciliado?: boolean
    conciliado_em?: string
  }): Promise<MovimentoBancarioRecord> {
    return await pb.collection('movimentos_bancarios').create<MovimentoBancarioRecord>({
      empresa: data.empresa,
      user: currentUserId() || undefined,
      conta_bancaria: data.conta_bancaria,
      tipo: data.tipo,
      data: data.data,
      valor: Number(data.valor) || 0,
      descricao: data.descricao?.trim() || '',
      plano_conta: data.plano_conta || undefined,
      centro: data.centro || undefined,
      titulo_id: data.titulo_id || '',
      conciliado: data.conciliado !== undefined ? data.conciliado : false,
      conciliado_em: data.conciliado_em || '',
    } as never)
  },

  async update(
    id: string,
    data: Partial<
      Omit<MovimentoBancarioRecord, 'id' | 'empresa' | 'user' | 'created' | 'updated' | 'expand'>
    >,
  ): Promise<MovimentoBancarioRecord> {
    return await pb
      .collection('movimentos_bancarios')
      .update<MovimentoBancarioRecord>(id, data as never)
  },

  async delete(id: string): Promise<void> {
    await pb.collection('movimentos_bancarios').delete(id)
  },
}

// ---------------------------------------------------------------------------
// Transferência entre contas (saída na origem + entrada no destino)
// ---------------------------------------------------------------------------

export interface ResultadoTransferencia {
  saida: MovimentoBancarioRecord
  entrada: MovimentoBancarioRecord
}

export const controleBancarioService = {
  /**
   * Transferência entre duas contas do MESMO cadastro de empresa: cria a
   * saída na origem e a entrada no destino com o mesmo transferencia_id.
   * Se a segunda criação falha, a primeira é revertida (melhor esforço) para
   * não deixar o par desequilibrado.
   */
  async criarTransferencia(data: {
    empresa: string
    contaOrigem: string
    contaDestino: string
    data: string
    valor: number
    descricao?: string
  }): Promise<ResultadoTransferencia> {
    if (data.contaOrigem === data.contaDestino) {
      throw new Error('A conta de origem e de destino devem ser diferentes.')
    }
    const transferenciaId = `tr-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const base = {
      empresa: data.empresa,
      tipo: 'transferencia' as const,
      data: data.data,
      valor: Number(data.valor) || 0,
      descricao: data.descricao?.trim() || 'Transferência entre contas',
    }
    if (!data.empresa) {
      throw new Error('Empresa não definida — selecione uma empresa no filtro global.')
    }

    const saida = await movimentosBancariosService.create({
      ...base,
      conta_bancaria: data.contaOrigem,
    })
    try {
      const entrada = await movimentosBancariosService.create({
        ...base,
        conta_bancaria: data.contaDestino,
      })
      // Linka as duas metades depois de ambas existirem (o id da entrada só é
      // conhecido aqui). O prefixo marca o SENTIDO: s| = metade saída (origem),
      // e| = metade entrada (destino) — é assim que calcularSaldos distingue
      // as duas pernas da transferência.
      await Promise.all([
        movimentosBancariosService.update(saida.id, {
          transferencia_id: `s|${transferenciaId}|${entrada.id}`,
        }),
        movimentosBancariosService.update(entrada.id, {
          transferencia_id: `e|${transferenciaId}|${saida.id}`,
        }),
      ])
      return { saida, entrada }
    } catch (erro) {
      // Reverte a saída para não deixar transferência pela metade.
      try {
        await movimentosBancariosService.delete(saida.id)
      } catch {
        /* intentionally ignored */
      }
      throw erro
    }
  },

  /** Exclui as duas metades de uma transferência (pela contraparte). */
  async excluirTransferencia(movimento: MovimentoBancarioRecord): Promise<void> {
    const partes = (movimento.transferencia_id || '').split('|')
    const contraparteId = movimento.tipo === 'transferencia' ? partes[partes.length - 1] : ''
    await movimentosBancariosService.delete(movimento.id)
    if (contraparteId && contraparteId !== movimento.id) {
      try {
        await movimentosBancariosService.delete(contraparteId)
      } catch (_) {
        // Contraparte já excluída ou sem permissão: segue.
      }
    }
  },
}

// ---------------------------------------------------------------------------
// Conciliação
// ---------------------------------------------------------------------------

export const conciliacaoService = {
  /** Concilia/desconcilia um movimento individual. */
  async alternar(movimento: MovimentoBancarioRecord, conciliado: boolean): Promise<void> {
    await movimentosBancariosService.update(movimento.id, {
      conciliado,
      conciliado_em: conciliado ? new Date().toISOString() : '',
    })
  },

  /**
   * Concilia em lote todos os movimentos NÃO conciliados da conta até a data
   * (inclusive). Retorna quantos foram marcados.
   */
  async conciliarAte(
    movimentos: MovimentoBancarioRecord[],
    contaId: string,
    dataLimite: string,
  ): Promise<number> {
    const limite = dataLimite.slice(0, 10)
    const pendentes = movimentos.filter(
      (m) => m.conta_bancaria === contaId && !m.conciliado && (m.data || '').slice(0, 10) <= limite,
    )
    for (const m of pendentes) {
      await movimentosBancariosService.update(m.id, {
        conciliado: true,
        conciliado_em: new Date().toISOString(),
      })
    }
    return pendentes.length
  },
}

// ---------------------------------------------------------------------------
// Saldos
// ---------------------------------------------------------------------------

export interface SaldoConta {
  conta: ContaBancariaRecord
  saldoAtual: number
  saldoConciliado: number
  totalEntradas: number
  totalSaidas: number
  pendentes: number
}

/**
 * Saldo por conta: saldo_inicial + entradas − saídas, onde depósito e a
 * entrada de transferência somam e retirada e a saída de transferência subtraem.
 * Saldo conciliado: saldo inicial + apenas movimentos conciliados.
 */
export function calcularSaldos(
  contas: ContaBancariaRecord[],
  movimentos: MovimentoBancarioRecord[],
): SaldoConta[] {
  return contas.map((conta) => {
    let saldoAtual = Number(conta.saldo_inicial) || 0
    let saldoConciliado = Number(conta.saldo_inicial) || 0
    let totalEntradas = 0
    let totalSaidas = 0
    let pendentes = 0

    for (const m of movimentos) {
      if (m.conta_bancaria !== conta.id) continue
      const valor = Number(m.valor) || 0
      // Na transferência o SENTIDO vem do prefixo do transferencia_id gravado
      // pelo serviço (s| = metade saída na origem, e| = metade entrada no
      // destino) — nunca da descricao, que é texto livre do usuário.
      const ehEntradaTransferencia =
        m.tipo === 'transferencia' && (m.transferencia_id || '').startsWith('e|')
      const entrada = m.tipo === 'deposito' || ehEntradaTransferencia
      const saida = m.tipo === 'retirada' || (m.tipo === 'transferencia' && !ehEntradaTransferencia)
      if (entrada) {
        saldoAtual += valor
        totalEntradas += valor
      } else if (saida) {
        saldoAtual -= valor
        totalSaidas += valor
      }
      if (m.conciliado) {
        saldoConciliado += entrada ? valor : -valor
      } else {
        pendentes += 1
      }
    }

    return { conta, saldoAtual, saldoConciliado, totalEntradas, totalSaidas, pendentes }
  })
}
