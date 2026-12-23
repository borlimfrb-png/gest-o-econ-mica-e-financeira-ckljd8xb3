/**
 * Hook central da tela Fluxo de Caixa (tesouraria) — módulo Financeiro.
 *
 * Carrega lançamentos manuais (lancamentos_caixa), baixas de títulos
 * (baixas_titulos) e títulos (pagar + receber) das empresas ativas
 * (FilterContext), mais o saldo inicial do ano (config_saldo_inicial).
 *
 * Regra central do acumulado: saldoAcumulado(mês) = saldo_inicial +
 * Σ entradas(até o mês) − Σ saídas(até o mês), onde:
 * - entradas = baixas de títulos a RECEBER no mês + lançamentos entrada
 * - saídas = baixas de títulos a PAGAR no mês + lançamentos saída
 * (baixa entra no mês de data_pagamento — nunca na competência do título).
 *
 * Realtime: useRealtimeDebounced em lancamentos_caixa e baixas_titulos.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { caixaService, titulosService, type BaixaRecord } from '@/services/titulosService'

export interface PontoFluxoCaixa {
  mes: number
  mesChave: string
  mesRotulo: string
  entradas: number
  saidas: number
  saldoMes: number
  saldoAcumulado: number
}

export interface UseFluxoCaixaResultado {
  lancamentos: Awaited<ReturnType<typeof caixaService.listarLancamentos>>
  baixas: BaixaRecord[]
  saldoInicial: number
  carregando: boolean
  recarregar: () => void
  salvarSaldoInicial: (saldo: number) => Promise<void>
  meses: PontoFluxoCaixa[]
  totaisAno: { entradas: number; saidas: number; saldoAcumuladoFinal: number }
  mesAtual: PontoFluxoCaixa | null
}

const ROTULOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

export function useFluxoCaixa(
  empresasIds: string[],
  ano: number,
  userId: string,
): UseFluxoCaixaResultado {
  const [lancamentos, setLancamentos] = useState<
    Awaited<ReturnType<typeof caixaService.listarLancamentos>>
  >([])
  const [baixas, setBaixas] = useState<BaixaRecord[]>([])
  const [saldoInicialRec, setSaldoInicialRec] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  // Realtime: baixas e lançamentos mudam o fluxo sem reload da página.
  useRealtimeDebounced(
    ['lancamentos_caixa', 'baixas_titulos'],
    () => recarregar(),
    !!empresasIds.length,
  )

  useEffect(() => {
    if (!empresasIds.length) {
      setLancamentos([])
      setBaixas([])
      setCarregando(false)
      return
    }
    let cancelado = false
    setCarregando(true)
    const filtro = `(${empresasIds.map((id) => `empresa='${id}'`).join(' || ')})`
    Promise.all([
      caixaService.listarLancamentos(empresasIds),
      titulosService.listarBaixas('receber', empresasIds),
      titulosService.listarBaixas('pagar', empresasIds),
    ])
      .then(([lc, bxRec, bxPag]) => {
        if (cancelado) return
        setLancamentos(lc)
        setBaixas([...bxRec, ...bxPag])
      })
      .catch(() => {
        if (!cancelado) {
          setLancamentos([])
          setBaixas([])
        }
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
  }, [empresasIds.join('|'), versao])

  // Saldo inicial: registro único por empresa+ano (config_saldo_inicial).
  useEffect(() => {
    const empresaId = empresasIds.length === 1 ? empresasIds[0] : ''
    if (!empresaId || !ano) {
      setSaldoInicialRec(0)
      return
    }
    let cancelado = false
    caixaService
      .obterSaldoInicial(empresaId, ano)
      .then((rec) => {
        if (!cancelado) setSaldoInicialRec(Number(rec?.saldo_inicial) || 0)
      })
      .catch(() => {
        if (!cancelado) setSaldoInicialRec(0)
      })
    return () => {
      cancelado = true
    }
  }, [empresasIds.join('|'), ano, versao])

  const salvarSaldoInicial = useCallback(
    async (saldo: number) => {
      const empresaId = empresasIds.length === 1 ? empresasIds[0] : ''
      if (!empresaId) throw new Error('Selecione uma única empresa para definir o saldo inicial')
      await caixaService.salvarSaldoInicial(empresaId, ano, saldo, userId)
      recarregar()
    },
    [empresasIds, ano, userId, recarregar],
  )

  /**
   * Meses do ano com entradas/saídas/acumulado. Em grupo (várias empresas),
   * o saldo inicial do grupo não existe como registro — o acumulado parte de 0.
   */
  const meses = useMemo<PontoFluxoCaixa[]>(() => {
    const porMes = Array.from({ length: 12 }, () => ({ entradas: 0, saidas: 0 }))
    for (const lc of lancamentos) {
      const m = Number((lc.data || '').slice(5, 7))
      if (!m || m < 1 || m > 12) continue
      const anoLc = (lc.data || '').slice(0, 4)
      if (anoLc && anoLc !== String(ano)) continue
      const valor = Number(lc.valor) || 0
      if (lc.tipo === 'saida') porMes[m - 1].saidas += valor
      else porMes[m - 1].entradas += valor
    }
    for (const b of baixas) {
      const m = Number((b.data_pagamento || '').slice(5, 7))
      if (!m || m < 1 || m > 12) continue
      const anoBx = (b.data_pagamento || '').slice(0, 4)
      if (anoBx && anoBx !== String(ano)) continue
      const valor = Number(b.valor_pago) || 0
      if (b.tipo === 'pagar') porMes[m - 1].saidas += valor
      else porMes[m - 1].entradas += valor
    }
    let acumulado = saldoInicialRec
    return porMes.map((p, i) => {
      const saldoMes = p.entradas - p.saidas
      acumulado += saldoMes
      return {
        mes: i + 1,
        mesChave: `${ano}-${String(i + 1).padStart(2, '0')}`,
        mesRotulo: ROTULOS[i],
        entradas: p.entradas,
        saidas: p.saidas,
        saldoMes,
        saldoAcumulado: acumulado,
      }
    })
  }, [lancamentos, baixas, saldoInicialRec, ano])

  const mesAtual = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 7)
    return meses.find((m) => m.mesChave === hoje) || null
  }, [meses])

  const totaisAno = useMemo(
    () => ({
      entradas: meses.reduce((s, m) => s + m.entradas, 0),
      saidas: meses.reduce((s, m) => s + m.saidas, 0),
      saldoAcumuladoFinal: meses.length ? meses[meses.length - 1].saldoAcumulado : 0,
    }),
    [meses],
  )

  return {
    lancamentos,
    baixas,
    saldoInicial: saldoInicialRec,
    carregando,
    recarregar,
    salvarSaldoInicial,
    meses,
    totaisAno,
    mesAtual,
  }
}
