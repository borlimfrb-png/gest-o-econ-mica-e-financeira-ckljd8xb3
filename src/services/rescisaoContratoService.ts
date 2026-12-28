import pb from '@/lib/pocketbase/client'
import type { ContratoRecord, RecebivelRecord } from '@/types/finance'

/**
 * Rescisão do contrato (28/12/2026).
 *
 * A cláusula quinta do contrato prevê rescisão por qualquer das partes com aviso
 * prévio de 30 dias, sem multa, sem indenização e SEM cobrança das mensalidades
 * remanescentes. Até aqui a cláusula existia no papel, mas o financeiro continuava
 * com todas as parcelas pendentes até o fim da vigência — o cliente rescindia e
 * recebia boleto do mês seguinte.
 *
 * O que este serviço faz, em uma transação de negócio:
 *  1. Registra o encerramento no contrato: data do aviso, data de encerramento
 *     (aviso + 30 dias), motivo e um resumo do que foi cancelado.
 *  2. Cancela (exclui) as parcelas em aberto cujo vencimento cai DEPOIS do
 *     encerramento — são exatamente as "mensalidades remanescentes" que a
 *     cláusula manda não cobrar.
 *  3. Preserva integralmente as parcelas PAGAS (histórico financeiro não se
 *     apaga) e as pendentes que vencem dentro do aviso (serviço foi prestado).
 *
 * Nada disso toca lançamento contábil: recebível pendente não é receita lançada.
 */

export interface ResultadoRescisao {
  contratoId: string
  dataAviso: string // YYYY-MM-DD
  dataEncerramento: string // YYYY-MM-DD
  parcelasCanceladas: number
  valorCancelado: number
  parcelasMantidas: number
  valorMantido: number
  parcelasPagasPreservadas: number
}

const DIAS_AVISO = 30

/** Soma dias a uma data YYYY-MM-DD, sem depender de fuso. */
export function somarDias(dataIso: string, dias: number): string {
  const [ano, mes, dia] = dataIso.slice(0, 10).split('-').map(Number)
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1))
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Data de encerramento = data do aviso + 30 dias (o prazo da cláusula). */
export function calcularDataEncerramento(dataAviso: string): string {
  return somarDias(dataAviso, DIAS_AVISO)
}

/**
 * Separa as parcelas do contrato entre as que devem ser canceladas e as que
 * permanecem. Função pura, testável sem backend.
 *
 * Regras:
 *  - Paga: sempre permanece (histórico).
 *  - Pendente com vencimento ATÉ a data de encerramento (inclusive): permanece,
 *    porque o serviço foi prestado dentro do aviso.
 *  - Pendente com vencimento DEPOIS do encerramento: cancela.
 */
export function separarParcelasRescisao(
  parcelas: Array<{ id: string; vencimento: string; valor: number; status?: string }>,
  dataEncerramento: string,
): {
  cancelar: Array<{ id: string; vencimento: string; valor: number }>
  manter: Array<{ id: string; vencimento: string; valor: number }>
  pagasPreservadas: Array<{ id: string; vencimento: string; valor: number }>
  valorCancelado: number
  valorMantido: number
} {
  const cancelar: Array<{ id: string; vencimento: string; valor: number }> = []
  const manter: Array<{ id: string; vencimento: string; valor: number }> = []
  const pagasPreservadas: Array<{ id: string; vencimento: string; valor: number }> = []
  const limite = dataEncerramento.slice(0, 10)

  for (const p of parcelas) {
    const item = { id: p.id, vencimento: p.vencimento, valor: Number(p.valor) || 0 }
    const venc = (p.vencimento || '').slice(0, 10)

    if (p.status === 'Pago') {
      pagasPreservadas.push(item)
      manter.push(item)
      continue
    }

    if (venc && venc > limite) {
      cancelar.push(item)
    } else {
      manter.push(item)
    }
  }

  return {
    cancelar,
    manter,
    pagasPreservadas,
    valorCancelado: cancelar.reduce((s, p) => s + p.valor, 0),
    valorMantido: manter.reduce((s, p) => s + p.valor, 0),
  }
}

export const rescisaoContratoService = {
  /**
   * Encerra o contrato por rescisão: registra o aviso e cancela as parcelas
   * remanescentes. Devolve o que foi feito para a tela mostrar ao usuário.
   */
  async rescindir(input: {
    contratoId: string
    dataAviso: string // YYYY-MM-DD
    motivo?: string
  }): Promise<ResultadoRescisao> {
    const { contratoId, motivo } = input
    const dataAviso = input.dataAviso.slice(0, 10)
    const dataEncerramento = calcularDataEncerramento(dataAviso)

    // 1. Parcelas do contrato
    const parcelas = await pb.collection('recebiveis').getFullList<RecebivelRecord>({
      filter: `contrato = '${contratoId}'`,
      sort: 'vencimento,parcela',
    })

    const separacao = separarParcelasRescisao(
      parcelas.map((p) => ({
        id: p.id,
        vencimento: p.vencimento,
        valor: p.valor,
        status: p.status,
      })),
      dataEncerramento,
    )

    // 2. Cancela só as pendentes depois do encerramento
    let canceladas = 0
    for (const p of separacao.cancelar) {
      try {
        await pb.collection('recebiveis').delete(p.id)
        canceladas += 1
      } catch (err) {
        console.warn('Falha ao cancelar parcela', p.id, err)
      }
    }

    // 3. Registra a rescisão no contrato
    const resumo =
      `Rescindido com aviso em ${dataAviso} e encerramento em ${dataEncerramento}. ` +
      `${canceladas} parcela(s) remanescente(s) cancelada(s), ` +
      `total de R$ ${separacao.valorCancelado.toFixed(2).replace('.', ',')} não cobrado. ` +
      `${separacao.manter.length} parcela(s) mantida(s) (serviço prestado e histórico pago).`

    await pb.collection('contratos').update<ContratoRecord>(contratoId, {
      status: 'Encerrado',
      data_rescisao_aviso: `${dataAviso} 12:00:00`,
      data_encerramento: `${dataEncerramento} 12:00:00`,
      motivo_rescisao: motivo || '',
      resumo_rescisao: resumo,
    })

    return {
      contratoId,
      dataAviso,
      dataEncerramento,
      parcelasCanceladas: canceladas,
      valorCancelado: separacao.valorCancelado,
      parcelasMantidas: separacao.manter.length,
      valorMantido: separacao.valorMantido,
      parcelasPagasPreservadas: separacao.pagasPreservadas.length,
    }
  },
}
