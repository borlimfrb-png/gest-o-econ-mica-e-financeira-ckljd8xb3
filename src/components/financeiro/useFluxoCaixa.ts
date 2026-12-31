/**
 * Hook central da tela Fluxo de Caixa (tesouraria) — módulo Financeiro.
 *
 * Carrega:
 *  - lançamentos manuais de caixa (`lancamentos_caixa`);
 *  - baixas de títulos a pagar e a receber (`baixas_titulos`);
 *  - **saldo real das contas bancárias** (`contas_bancarias` + `movimentos_bancarios`);
 *  - **títulos em aberto** (a pagar e a receber, ainda não baixados);
 *  - saldo inicial do ano (`config_saldo_inicial`).
 *
 * REGRA DE FECHAMENTO DO SALDO (alterada em 31/12/2026 a pedido do escritório:
 * "o Fluxo de Caixa tem que receber os lançamentos do Contas a Pagar e do Contas
 * a Receber e mais o saldo dos bancos"):
 *
 *   saldo_acumulado(mês) = saldo_inicial_ano
 *                        + Σ movimentos bancários até o mês
 *                        + Σ baixas de título até o mês
 *                        + Σ lançamentos manuais até o mês
 *
 * POR QUE O SALDO INICIAL PASSOU A VIR DOS BANCOS: antes ele era um número
 * digitado à mão (`config_saldo_inicial`), desconectado do Controle Bancário —
 * quem lançava depósito/retirada no banco não via reflexo nenhum aqui, e o
 * acumulado começava sempre de um valor fictício. Agora, quando existe conta
 * bancária cadastrada, o ponto de partida é a soma de `saldo_inicial` dessas
 * contas; o valor digitado manualmente continua valendo como reserva quando
 * não há banco cadastrado (nada piora para quem não usa o Controle Bancário).
 *
 * ATENÇÃO — DUPLA CONTAGEM: quando a baixa de um título gera movimento bancário
 * (o hook `on_baixa_titulo_conciliacao` grava `baixa_id` no movimento), contar a
 * baixa E o movimento somaria o mesmo dinheiro duas vezes. Por isso os movimentos
 * que têm `baixa_id` preenchido são ignorados na soma: o fato gerador é a baixa.
 *
 * TÍTULOS EM ABERTO entram como PREVISÃO, nunca no saldo realizado: são
 * separados `aPagar` / `aReceber` e projetados no mês do vencimento, para o dono
 * ver o caixa que vai entrar e sair. Somar previsão ao saldo realizado é o erro
 * clássico de fluxo de caixa — o dinheiro ainda não existe.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import {
  caixaService,
  titulosService,
  calcularStatusTitulo,
  type BaixaRecord,
  type TituloRecord,
} from '@/services/titulosService'
import {
  contasBancariasService,
  movimentosBancariosService,
  calcularSaldos,
  type ContaBancariaRecord,
  type MovimentoBancarioRecord,
} from '@/services/controleBancarioService'

export interface PontoFluxoCaixa {
  mes: number
  mesChave: string
  mesRotulo: string
  entradas: number
  saidas: number
  saldoMes: number
  saldoAcumulado: number
  /** Previsão de títulos a receber com vencimento neste mês. */
  previstoEntradas: number
  /** Previsão de títulos a pagar com vencimento neste mês. */
  previstoSaidas: number
  /** Acumulado + previsão (o que aconteceria se tudo vencesse e fosse pago). */
  saldoProjetado: number
}

export interface ContaSaldo {
  id: string
  nome: string
  saldo: number
}

export interface UseFluxoCaixaResultado {
  lancamentos: Awaited<ReturnType<typeof caixaService.listarLancamentos>>
  baixas: BaixaRecord[]
  saldoInicial: number
  /** Saldo real somado das contas bancárias no fim do ano. */
  saldoBancos: number
  contasSaldos: ContaSaldo[]
  /** Totais de títulos em aberto (previsão). */
  aPagar: number
  aReceber: number
  carregando: boolean
  recarregar: () => void
  salvarSaldoInicial: (saldo: number) => Promise<void>
  meses: PontoFluxoCaixa[]
  totaisAno: {
    entradas: number
    saidas: number
    saldoAcumuladoFinal: number
    previstoEntradas: number
    previstoSaidas: number
    saldoProjetadoFinal: number
  }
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
  const [contas, setContas] = useState<ContaBancariaRecord[]>([])
  const [movimentos, setMovimentos] = useState<MovimentoBancarioRecord[]>([])
  const [titulosPagar, setTitulosPagar] = useState<TituloRecord[]>([])
  const [titulosReceber, setTitulosReceber] = useState<TituloRecord[]>([])
  const [saldoInicialRec, setSaldoInicialRec] = useState(0)
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  // Realtime: qualquer fato novo de caixa/bancos/baixas atualiza o fluxo.
  useRealtimeDebounced(
    ['lancamentos_caixa', 'baixas_titulos', 'movimentos_bancarios', 'contas_bancarias'],
    () => recarregar(),
    !!empresasIds.length,
  )

  useEffect(() => {
    if (!empresasIds.length) {
      setLancamentos([])
      setBaixas([])
      setContas([])
      setMovimentos([])
      setTitulosPagar([])
      setTitulosReceber([])
      setCarregando(false)
      return
    }
    let cancelado = false
    setCarregando(true)
    Promise.all([
      caixaService.listarLancamentos(empresasIds),
      titulosService.listarBaixas('receber', empresasIds),
      titulosService.listarBaixas('pagar', empresasIds),
      contasBancariasService.getAll({ empresasIds }).catch(() => [] as ContaBancariaRecord[]),
      movimentosBancariosService
        .getAll({ empresasIds })
        .catch(() => [] as MovimentoBancarioRecord[]),
      titulosService.listarTodos('pagar', empresasIds).catch(() => [] as TituloRecord[]),
      titulosService.listarTodos('receber', empresasIds).catch(() => [] as TituloRecord[]),
    ])
      .then(([lc, bxRec, bxPag, cb, mv, tp, tr]) => {
        if (cancelado) return
        setLancamentos(lc)
        setBaixas([...bxRec, ...bxPag])
        setContas(cb)
        setMovimentos(mv)
        setTitulosPagar(tp)
        setTitulosReceber(tr)
      })
      .catch(() => {
        if (!cancelado) {
          setLancamentos([])
          setBaixas([])
          setContas([])
          setMovimentos([])
          setTitulosPagar([])
          setTitulosReceber([])
        }
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
  }, [empresasIds.join('|'), versao])

  // Saldo inicial digitado à mão: só vale quando NÃO há conta bancária (com
  // banco, o ponto de partida é o saldo das contas).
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

  /** Saldo por conta bancária (saldo inicial da conta + movimentos). */
  const contasSaldos = useMemo<ContaSaldo[]>(() => {
    if (!contas.length) return []
    return calcularSaldos(contas, movimentos).map((s) => ({
      id: s.conta.id,
      nome: s.conta.apelido || `${s.conta.banco}${s.conta.conta ? ` · ${s.conta.conta}` : ''}`,
      saldo: s.saldoAtual,
    }))
  }, [contas, movimentos])

  /**
   * Ponto de partida do acumulado: soma do saldo das contas bancárias quando
   * existem; senão o saldo inicial digitado. Ver o comentário do topo.
   */
  const saldoBancos = useMemo(() => {
    if (!contasSaldos.length) return 0
    return contasSaldos.reduce((s, c) => s + c.saldo, 0)
  }, [contasSaldos])

  const saldoPartida = contas.length > 0 ? saldoBancos : saldoInicialRec

  /** Títulos ainda em aberto, para previsão (nunca para o saldo realizado). */
  const emAberto = useMemo(() => {
    const baixasPorTitulo: Record<string, number> = {}
    for (const b of baixas) {
      baixasPorTitulo[b.titulo_id] =
        (baixasPorTitulo[b.titulo_id] || 0) + (Number(b.valor_pago) || 0)
    }
    const somar = (lista: TituloRecord[]) => {
      let total = 0
      const porMes = Array.from({ length: 12 }, () => 0)
      for (const t of lista) {
        const info = calcularStatusTitulo(
          t,
          baixas.filter((b) => b.titulo_id === t.id),
        )
        if (info.saldo <= 0.004) continue
        total += info.saldo
        const venc = (t.vencimento || '').slice(0, 10)
        if (venc.slice(0, 4) === String(ano)) {
          const m = Number(venc.slice(5, 7))
          if (m >= 1 && m <= 12) porMes[m - 1] += info.saldo
        }
      }
      return { total, porMes }
    }
    return { pagar: somar(titulosPagar), receber: somar(titulosReceber) }
  }, [titulosPagar, titulosReceber, baixas, ano])

  /**
   * Meses do ano com entradas/saídas realizadas e a previsão de títulos.
   *
   * Movimento bancário com `baixa_id` fica FORA da soma: ele é o espelho de uma
   * baixa que já entra na conta — somar os dois duplicaria o dinheiro.
   */
  const meses = useMemo<PontoFluxoCaixa[]>(() => {
    const porMes = Array.from({ length: 12 }, () => ({ entradas: 0, saidas: 0 }))

    for (const lc of lancamentos) {
      const d = lc.data || ''
      if (d.slice(0, 4) !== String(ano)) continue
      const m = Number(d.slice(5, 7))
      if (!m || m < 1 || m > 12) continue
      const valor = Number(lc.valor) || 0
      if (lc.tipo === 'saida') porMes[m - 1].saidas += valor
      else porMes[m - 1].entradas += valor
    }

    for (const b of baixas) {
      const d = b.data_pagamento || ''
      if (d.slice(0, 4) !== String(ano)) continue
      const m = Number(d.slice(5, 7))
      if (!m || m < 1 || m > 12) continue
      const valor = Number(b.valor_pago) || 0
      if (b.tipo === 'pagar') porMes[m - 1].saidas += valor
      else porMes[m - 1].entradas += valor
    }

    for (const mv of movimentos) {
      // Espelho de baixa já contabilizada: não soma de novo.
      if (mv.baixa_id) continue
      const d = mv.data || ''
      if (d.slice(0, 4) !== String(ano)) continue
      const m = Number(d.slice(5, 7))
      if (!m || m < 1 || m > 12) continue
      const valor = Number(mv.valor) || 0
      // O sentido da transferência vem do prefixo gravado pelo serviço (e| =
      // entrada no destino, s| = saída na origem).
      const entradaTransf =
        mv.tipo === 'transferencia' && (mv.transferencia_id || '').startsWith('e|')
      const ehEntrada = mv.tipo === 'deposito' || entradaTransf
      if (ehEntrada) porMes[m - 1].entradas += valor
      else porMes[m - 1].saidas += valor
    }

    let acumulado = saldoPartida
    let projetado = saldoPartida
    return porMes.map((p, i) => {
      const saldoMes = p.entradas - p.saidas
      acumulado += saldoMes
      const previstoEntradas = emAberto.receber.porMes[i]
      const previstoSaidas = emAberto.pagar.porMes[i]
      projetado =
        acumulado +
        emAberto.receber.porMes.slice(0, i + 1).reduce((s, v) => s + v, 0) -
        emAberto.pagar.porMes.slice(0, i + 1).reduce((s, v) => s + v, 0)
      return {
        mes: i + 1,
        mesChave: `${ano}-${String(i + 1).padStart(2, '0')}`,
        mesRotulo: ROTULOS[i],
        entradas: p.entradas,
        saidas: p.saidas,
        saldoMes,
        saldoAcumulado: acumulado,
        previstoEntradas,
        previstoSaidas,
        saldoProjetado: projetado,
      }
    })
  }, [lancamentos, baixas, movimentos, emAberto, saldoPartida, ano])

  const mesAtual = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 7)
    return meses.find((m) => m.mesChave === hoje) || null
  }, [meses])

  const totaisAno = useMemo(
    () => ({
      entradas: meses.reduce((s, m) => s + m.entradas, 0),
      saidas: meses.reduce((s, m) => s + m.saidas, 0),
      saldoAcumuladoFinal: meses.length ? meses[meses.length - 1].saldoAcumulado : 0,
      previstoEntradas: emAberto.receber.total,
      previstoSaidas: emAberto.pagar.total,
      saldoProjetadoFinal: meses.length ? meses[meses.length - 1].saldoProjetado : 0,
    }),
    [meses, emAberto],
  )

  return {
    lancamentos,
    baixas,
    saldoInicial: saldoPartida,
    saldoBancos,
    contasSaldos,
    aPagar: emAberto.pagar.total,
    aReceber: emAberto.receber.total,
    carregando,
    recarregar,
    salvarSaldoInicial,
    meses,
    totaisAno,
    mesAtual,
  }
}
