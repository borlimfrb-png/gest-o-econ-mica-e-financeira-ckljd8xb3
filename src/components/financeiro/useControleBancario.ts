/**
 * Hook de dados do Controle Bancário: carrega contas + movimentos respeitando
 * o filtro global de empresa/grupo (useFilter → empresasIdsAtivas) e reage a
 * mudanças da coleção via useRealtimeDebounced (padrão useTitulosFinanceiro).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import {
  contasBancariasService,
  movimentosBancariosService,
  type ContaBancariaRecord,
  type MovimentoBancarioRecord,
} from '@/services/controleBancarioService'

interface Params {
  empresaId: string
  empresasIds?: string[]
}

export function useControleBancario({ empresaId, empresasIds }: Params) {
  const [contas, setContas] = useState<ContaBancariaRecord[]>([])
  const [movimentos, setMovimentos] = useState<MovimentoBancarioRecord[]>([])
  const [carregando, setCarregando] = useState(true)

  const empresasIdsEstaveis = useMemo(() => empresasIds, [empresasIds?.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = useCallback(async () => {
    const opts = empresasIdsEstaveis
      ? { empresasIds: empresasIdsEstaveis }
      : empresaId
        ? { empresaId }
        : undefined
    try {
      const [cs, ms] = await Promise.all([
        contasBancariasService.getAll(opts),
        movimentosBancariosService.getAll(opts),
      ])
      setContas(cs)
      setMovimentos(ms)
    } finally {
      setCarregando(false)
    }
  }, [empresaId, empresasIdsEstaveis])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced<ContaBancariaRecord>('contas_bancarias', () => {
    carregar()
  })
  useRealtimeDebounced<MovimentoBancarioRecord>('movimentos_bancarios', () => {
    carregar()
  })

  return { contas, movimentos, carregando, recarregar: carregar }
}
