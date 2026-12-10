import { useCallback, useEffect, useMemo, useState } from 'react'

import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { useFilter } from '@/contexts/FilterContext'
import { contasService, lancamentosService, planoContasService } from '@/services/financeService'
import { calcularDreGerencialMatriz } from '@/lib/dreGerencialCalculo'
import { gerarListaMeses, type DreMatrizResultado, type MesItem } from '@/lib/dreGerencialTypes'
import {
  calcularAnaliseFaturamento,
  type AnaliseFaturamentoResultado,
} from '@/lib/analiseFaturamentoCalculo'
import {
  anoTemMovimento,
  calcularAnaliseRentabilidade,
  type AnaliseRentabilidadeResultado,
} from '@/lib/analiseRentabilidadeCalculo'
import {
  calcularAnaliseDespesasFixas,
  type DespesasFixasAnaliseResultado,
} from '@/lib/despesasFixasCalculo'
import {
  calcularAnaliseDespesasVariaveis,
  type DespesasVariaveisAnaliseResultado,
} from '@/lib/despesasVariaveisCalculo'
import {
  calcularMargemContribuicao,
  type MargemContribuicaoResultado,
} from '@/lib/margemContribuicaoCalculo'
import { calcularFluxoCaixaDre, type FluxoCaixaDreResultado } from '@/lib/fluxoCaixaDreCalculo'
import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'

/**
 * Carrega lançamentos, contas e plano de contas da empresa ativa (filtro global)
 * e calcula os resumos executivos da tela Apresentação com os MESMOS motores
 * das telas completas: DRE Gerencial (calcularDreGerencialMatriz),
 * Análise de Faturamento (calcularAnaliseFaturamento),
 * Análise de Rentabilidade (calcularAnaliseRentabilidade),
 * Despesas Fixas (calcularAnaliseDespesasFixas),
 * Despesas Variáveis (calcularAnaliseDespesasVariaveis),
 * Margem de Contribuição (calcularMargemContribuicao) e
 * Fluxo de Caixa DRE (calcularFluxoCaixaDre). Nenhum cálculo paralelo é inventado aqui.
 */
export function useResumosApresentacao(
  empresaIdUnica: string | null,
  ano: number,
  mesFiltro: number | null = null,
) {
  const { isGrupoAtivo, empresasIdsAtivas } = useFilter()

  // Filtro de GRUPO: consolida as empresas do grupo; empresa única segue igual.
  const idsEfetivos: string[] = isGrupoAtivo
    ? empresasIdsAtivas
    : empresaIdUnica
      ? [empresaIdUnica]
      : []
  const idsKey = idsEfetivos.join(',')
  const empresaId = idsKey || null
  const idsRef = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])

  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [carregando, setCarregando] = useState(false)

  const carregar = useCallback(async () => {
    if (idsRef.length === 0) {
      setLancamentos([])
      setContas([])
      setPlanoContas([])
      return
    }
    setCarregando(true)
    // Empresa única: mesma consulta de antes. Grupo: consulta por todas as empresas do grupo.
    const filtro =
      isGrupoAtivo && idsRef.length > 1 ? { empresasIds: idsRef } : { empresaId: idsRef[0] }
    try {
      const [lRes, cRes, pRes] = await Promise.allSettled([
        lancamentosService.getAll(filtro),
        contasService.getAll(filtro),
        planoContasService.getAll(filtro),
      ])
      setLancamentos(lRes.status === 'fulfilled' ? lRes.value : [])
      setContas(cRes.status === 'fulfilled' ? cRes.value : [])
      setPlanoContas(pRes.status === 'fulfilled' ? pRes.value : [])
    } finally {
      setCarregando(false)
    }
  }, [idsRef, isGrupoAtivo])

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

  // Recorte mensal: com mês selecionado (1–12), os motores recebem só aquele
  // mês do exercício; com null, o ano inteiro (comportamento original).
  const meses = useMemo(
    () => (mesFiltro ? gerarListaMeses(ano, mesFiltro, 1) : gerarListaMeses(ano, 1, 12)),
    [ano, mesFiltro],
  )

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
    if (mesFiltro) return (linha.valoresPorMes[mesFiltro] || 0) !== 0
    return linha.totalAno !== 0 || Object.values(linha.mesesComDados).some(Boolean)
  }, [faturamento, ano, mesFiltro])

  const rentabilidadeTemDados = anoTemMovimento(rentabilidade ?? undefined)

  // ==========================================================
  // Despesas Fixas (mesmo motor da tela /gerencial/despesas-fixas)
  // ==========================================================
  const despesasFixas = useMemo<DespesasFixasAnaliseResultado | null>(
    () =>
      empresaId ? calcularAnaliseDespesasFixas(lancamentos, contas, meses, planoContas) : null,
    [empresaId, lancamentos, contas, meses, planoContas],
  )

  // ==========================================================
  // Despesas Variáveis (mesmo motor da tela /gerencial/despesas-variaveis)
  // ==========================================================
  const despesasVariaveis = useMemo<DespesasVariaveisAnaliseResultado | null>(
    () =>
      empresaId ? calcularAnaliseDespesasVariaveis(lancamentos, contas, meses, planoContas) : null,
    [empresaId, lancamentos, contas, meses, planoContas],
  )

  // ==========================================================
  // Margem de Contribuição (mesmo motor da tela /gerencial/margem-contribuicao)
  // ==========================================================
  const margemContribuicao = useMemo<MargemContribuicaoResultado | null>(
    () =>
      empresaId
        ? calcularMargemContribuicao({
            lancamentos,
            contas,
            planoContas,
            anoAtual: ano,
            mesFiltro: mesFiltro ?? undefined,
          })
        : null,
    [empresaId, lancamentos, contas, planoContas, ano, mesFiltro],
  )

  // ==========================================================
  // Fluxo de Caixa DRE (mesmo motor da tela /gerencial/fluxo-caixa)
  // ==========================================================
  const fluxoCaixa = useMemo<FluxoCaixaDreResultado | null>(
    () => (empresaId ? calcularFluxoCaixaDre(lancamentos, contas, meses, planoContas) : null),
    [empresaId, lancamentos, contas, meses, planoContas],
  )

  return {
    carregando,
    temEmpresa: !!empresaId,
    ano,
    lancamentos,
    contas,
    planoContas,
    meses: meses as MesItem[],
    dre,
    dreTemDados,
    faturamento,
    faturamentoTemDados,
    rentabilidade,
    rentabilidadeTemDados,
    despesasFixas,
    despesasVariaveis,
    margemContribuicao,
    fluxoCaixa,
  }
}

export type ResumosApresentacaoData = ReturnType<typeof useResumosApresentacao>
