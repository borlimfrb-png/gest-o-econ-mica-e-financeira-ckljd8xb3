import { useCallback, useEffect, useMemo, useState } from 'react'

import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { contasService, lancamentosService, planoContasService } from '@/services/financeService'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses, type DreMatrizResultado } from '@/lib/dreGerencialTypes'
import {
  calcularAnaliseFaturamento,
  type AnaliseFaturamentoResultado,
} from '@/lib/analiseFaturamentoCalculo'
import {
  anoTemMovimento,
  calcularAnaliseRentabilidade,
  type AnaliseRentabilidadeResultado,
} from '@/lib/analiseRentabilidadeCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/**
 * Carrega lançamentos, contas e plano de contas da empresa ativa (filtro global)
 * e calcula os três resumos executivos da tela Apresentação com os MESMOS motores
 * das telas completas: DRE Gerencial (calcularDreGerencialMatriz),
 * Análise de Faturamento (calcularAnaliseFaturamento) e
 * Análise de Rentabilidade (calcularAnaliseRentabilidade, que por sua vez reusa
 * a DRE Gerencial). Nenhum cálculo paralelo é inventado aqui.
 */
export function useResumosApresentacao(empresaId: string | null, ano: number) {
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [carregando, setCarregando] = useState(false)

  const carregar = useCallback(async () => {
    if (!empresaId) {
      setLancamentos([])
      setContas([])
      setPlanoContas([])
      return
    }
    setCarregando(true)
    try {
      const [lRes, cRes, pRes] = await Promise.allSettled([
        lancamentosService.getAll({ empresaId }),
        contasService.getAll({ empresaId }),
        planoContasService.getAll({ empresaId }),
      ])
      setLancamentos(lRes.status === 'fulfilled' ? lRes.value : [])
      setContas(cRes.status === 'fulfilled' ? cRes.value : [])
      setPlanoContas(pRes.status === 'fulfilled' ? pRes.value : [])
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Realtime com debounce (padrão do projeto) — lança recarga em rajadas de eventos
  useRealtimeDebounced(
    ['lancamentos', 'contas', 'plano_contas'],
    () => {
      carregar()
    },
    !!empresaId,
  )

  const meses = useMemo(() => gerarListaMeses(ano, 1, 12), [ano])

  const dre = useMemo<DreMatrizResultado | null>(
    () =>
      calcularDreGerencialMatriz(lancamentos, contas, meses, planoContas, {
        tipoRelatorio: 'dre',
      }),
    [lancamentos, contas, meses, planoContas],
  )

  const faturamento = useMemo<AnaliseFaturamentoResultado | null>(
    () => (empresaId ? calcularAnaliseFaturamento(lancamentos, contas, planoContas) : null),
    [empresaId, lancamentos, contas, planoContas],
  )

  const rentabilidade = useMemo<AnaliseRentabilidadeResultado | null>(
    () =>
      empresaId ? calcularAnaliseRentabilidade(lancamentos, contas, meses, planoContas) : null,
    [empresaId, lancamentos, contas, meses, planoContas],
  )

  // Honestidade de dados: só considera "com dados" quando algo foi apurado no exercício
  const dreTemDados = useMemo(() => {
    if (!dre) return false
    return (
      dre.grupos.some((g) => g.totalPeriodo !== 0) ||
      dre.lucroPrejuizo.totalPeriodo !== 0 ||
      dre.totalReceitasPeriodo !== 0
    )
  }, [dre])

  const faturamentoTemDados = useMemo(() => {
    if (!faturamento) return false
    const linha = faturamento.linhasPorAno.find((l) => l.ano === ano)
    if (!linha) return false
    return linha.totalAno !== 0 || Object.values(linha.mesesComDados).some(Boolean)
  }, [faturamento, ano])

  const rentabilidadeTemDados = anoTemMovimento(rentabilidade ?? undefined)

  return {
    carregando,
    temEmpresa: !!empresaId,
    ano,
    dre,
    dreTemDados,
    faturamento,
    faturamentoTemDados,
    rentabilidade,
    rentabilidadeTemDados,
  }
}

export type ResumosApresentacaoData = ReturnType<typeof useResumosApresentacao>
