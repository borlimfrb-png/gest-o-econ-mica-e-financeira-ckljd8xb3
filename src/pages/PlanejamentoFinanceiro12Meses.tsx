/**
 * Página Planejamento Financeiro 12 Meses (Menu Planejamento).
 *
 * Projeção de 12 meses derivada do histórico real do sistema (matriz DRE),
 * com premissas ajustáveis, tabela editável inline, KPIs, gráficos,
 * impressão (vertical/horizontal) e exportação Excel. Tudo em memória —
 * sem persistência.
 *
 * Padrão das telas gerenciais (LucratividadeCentroCusto): empresa/grupo
 * resolvidos pelo FilterContext (NUNCA useParams().id), impressão via
 * lib/impressao, Excel via BotaoExportarExcel lendo o mesmo DOM do PDF.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { ImpressaoAjusteLargura, ControleOrientacaoImpressao } from '@/lib/impressao'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Landmark,
  FolderSearch,
  Printer,
  RotateCcw,
  ClipboardList,
} from 'lucide-react'
import {
  calcularHistoricoAno,
  premissasPadrao,
  projetar,
  type Premissas,
  type Overrides,
  type HistoricoAno,
  type PlanejamentoFinanceiroResultado,
} from '@/lib/planejamentoFinanceiroCalculo'
import { calcularComparativo, calcularRealizadoAno } from '@/lib/planejamentoFinanceiroComparativo'
import { SecaoComparativoPlanejadoRealizado } from '@/components/planejamentoFinanceiro/SecaoComparativo'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import type { LancamentoRecord, ContaRecord, PlanoContaRecord } from '@/types/finance'
import { parseNumeroBrl, formatarNumeroBrl } from '@/lib/inputValorBrl'
import {
  GraficoProjecaoMensal,
  GraficoComposicaoDespesas,
} from '@/components/planejamentoFinanceiro/GraficosPlanejamentoFinanceiro'
import { PainelPremissas } from '@/components/planejamentoFinanceiro/PainelPremissas'

const QTDE_ANOS_PASSADOS = 4
const hoje = new Date()

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export default function PlanejamentoFinanceiro12Meses() {
  const {
    selectedEmpresaId,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
    empresasIdsAtivas,
  } = useFilter()
  const { toast } = useToast()

  // Empresas-alvo da projeção: grupo ativo soma as empresas (NUNCA filtrar
  // lancamentos por 'grupo-XXX'); empresa ativa é consulta direta.
  const idsAlvo = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo?.empresas && grupoAtivo.empresas.length > 0) {
      return grupoAtivo.empresas
    }
    if (selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')) {
      return [selectedEmpresaId]
    }
    if (empresasIdsAtivas.length > 0) return empresasIdsAtivas
    return []
  }, [isGrupoAtivo, grupoAtivo, selectedEmpresaId, empresasIdsAtivas])
  const idsChave = idsAlvo.join(',')

  const [anoBase, setAnoBase] = useState(selectedAno)
  // O filtro global de exercício muda o ano-base da projeção.
  useEffect(() => {
    setAnoBase(selectedAno)
  }, [selectedAno])

  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [lancamentosRealizado, setLancamentosRealizado] = useState<LancamentoRecord[]>([])
  const [carregando, setCarregando] = useState(true)
  const [recarga, setRecarga] = useState(0)

  // Realtime debounced: rajadas de edição em lançamentos reprojetam após 1,5s.
  useRealtimeDebounced('lancamentos', () => setRecarga((r) => r + 1))

  const toastRef = useRef(toast)
  toastRef.current = toast

  const carregarDados = useCallback(async () => {
    const ids = idsChave ? idsChave.split(',') : []
    if (ids.length === 0) {
      setLancamentos([])
      setContas([])
      setPlanoContas([])
      setCarregando(false)
      return
    }
    setCarregando(true)
    const dataFim = `${anoBase}-12-31`
    const dataInicioRealizado = `${anoBase + 1}-01-01`
    const dataFimRealizado = `${anoBase + 1}-12-31`
    try {
      if (ids.length === 1) {
        const [lanc, cont, plano, lancReal] = await Promise.all([
          lancamentosService.getAll({ empresaId: ids[0], dataFim }),
          contasService.getAll({ empresaId: ids[0] }),
          planoContasService.getAll({ empresaId: ids[0] }),
          lancamentosService.getAll({
            empresaId: ids[0],
            dataInicio: dataInicioRealizado,
            dataFim: dataFimRealizado,
          }),
        ])
        setLancamentos(lanc)
        setContas(cont)
        setPlanoContas(plano)
        setLancamentosRealizado(lancReal)
      } else {
        const [lanc, cont, plano, lancReal] = await Promise.all([
          lancamentosService.getAll({ empresasIds: ids, dataFim }),
          contasService.getAll(),
          planoContasService.getAll(),
          lancamentosService.getAll({
            empresasIds: ids,
            dataInicio: dataInicioRealizado,
            dataFim: dataFimRealizado,
          }),
        ])
        const idsSet = new Set(ids)
        setLancamentos(lanc)
        setContas(cont.filter((c) => !c.empresa || idsSet.has(c.empresa)))
        setPlanoContas(plano.filter((p) => !p.empresa || idsSet.has(p.empresa)))
        setLancamentosRealizado(lancReal)
      }
    } catch (e) {
      console.error(e)
      toastRef.current({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível ler os lançamentos do ano-base.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [idsChave, anoBase])

  useEffect(() => {
    let ativo = true
    carregarDados().then(() => {
      if (!ativo) return
    })
    return () => {
      ativo = false
    }
  }, [carregarDados, recarga])

  const historico: HistoricoAno | null = useMemo(
    () => calcularHistoricoAno(lancamentos, contas, planoContas, anoBase),
    [lancamentos, contas, planoContas, anoBase],
  )

  const [premissas, setPremissas] = useState<Premissas | null>(null)
  const [overrides, setOverrides] = useState<Overrides>({})
  const [chaveBasePremissas, setChaveBasePremissas] = useState('')
  const chaveBase = `${idsChave}|${anoBase}`

  // Ao trocar a base histórica (empresa/grupo/ano), derivar premissas padrão
  // e limpar overrides. Edições de premissa NÃO rederivam (só a base muda).
  useEffect(() => {
    if (historico && chaveBase !== chaveBasePremissas) {
      setPremissas(premissasPadrao(historico))
      setOverrides({})
      setChaveBasePremissas(chaveBase)
    }
  }, [chaveBase, chaveBasePremissas, historico])

  const projecao: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissas) return null
    return projetar(historico, premissas, overrides)
  }, [historico, premissas, overrides])

  // ===== Comparativo Planejado × Realizado (camada nova, não altera a
  // projeção): realizado = DRE real do ANO DA PROJEÇÃO (anoBase + 1), lido
  // com a mesma classificação do histórico. Recalcula sozinho quando mudam
  // premissas/overrides (planejado), filtro global (recarga/ids/ano) e
  // realtime de lançamentos (recarga).
  const comparativo = useMemo(() => {
    if (!projecao) return null
    const anoProjecao = projecao.anoProjecao
    const realizadoPorMes = calcularRealizadoAno(
      lancamentosRealizado,
      contas,
      planoContas,
      anoProjecao,
    )
    return calcularComparativo(
      anoProjecao,
      projecao.meses,
      realizadoPorMes,
      premissas?.saldoInicialCaixa ?? 0,
    )
  }, [projecao, lancamentosRealizado, contas, planoContas, premissas])

  const empresaNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa
        ? selectedEmpresa.nome || selectedEmpresa.nome_fantasia || 'Empresa Ativa'
        : 'Todas as empresas (Consolidado)'

  const temDados = Boolean(historico?.temDados)

  if (idsAlvo.length === 0) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Card className="max-w-md">
          <CardContent className="pt-6 text-center space-y-2">
            <FolderSearch className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Nenhuma empresa ou grupo ativo</p>
            <p className="text-sm text-slate-500">
              Selecione uma empresa ou grupo no filtro global para montar o planejamento.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (carregando) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <Skeleton className="h-9 w-96" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  if (!temDados) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Card className="max-w-lg">
          <CardContent className="pt-6 text-center space-y-3">
            <ClipboardList className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            <p className="font-medium">Sem lançamentos em {anoBase}</p>
            <p className="text-sm text-slate-500">
              O planejamento deriva do histórico real do ano-base. Registre lançamentos de {anoBase}{' '}
              (ou selecione outro ano) para que a projeção dos 12 meses seguintes seja calculada.
            </p>
            <Select value={String(anoBase)} onValueChange={(v) => setAnoBase(Number(v))}>
              <SelectTrigger className="w-40" aria-label="Selecionar ano-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(
                  { length: QTDE_ANOS_PASSADOS + 1 },
                  (_, i) => hoje.getFullYear() - i,
                ).map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!historico || !projecao || !premissas) return null

  const kpis = [
    {
      titulo: 'Receita total projetada',
      valor: fmtMoeda(projecao.receitaTotal),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historico.receitaTotal)}`,
      icone: TrendingUp,
      cor: 'text-sky-600',
      bg: 'bg-sky-50',
    },
    {
      titulo: 'Despesas totais projetadas',
      valor: fmtMoeda(projecao.despesasTotais),
      detalhe: `Histórico ${anoBase}: ${fmtMoeda(historico.despesasFixasTotal + historico.despesasVariaveisTotal)}`,
      icone: TrendingDown,
      cor: 'text-rose-600',
      bg: 'bg-rose-50',
    },
    {
      titulo: 'Lucro projetado e margem média',
      valor: fmtMoeda(projecao.resultadoTotal),
      detalhe: `Margem média: ${fmtPct(projecao.margemMediaPct)} — Histórico ${anoBase}: ${fmtMoeda(historico.resultadoTotal)}`,
      icone: BarChart3,
      cor: projecao.resultadoTotal >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: projecao.resultadoTotal >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
    },
    {
      titulo: 'Ponto de equilíbrio médio (projetado)',
      valor: projecao.pontoEquilibrioMedio === null ? '—' : fmtMoeda(projecao.pontoEquilibrioMedio),
      detalhe: `Histórico: ${historico.pontoEquilibrioMedio === null ? '—' : fmtMoeda(historico.pontoEquilibrioMedio)}`,
      icone: Landmark,
      cor: 'text-violet-600',
      bg: 'bg-violet-50',
    },
  ]

  return (
    <div className="space-y-6 pb-8 print:space-y-3 print:p-0 print:m-0">
      <ImpressaoAjusteLargura />

      {/* ---------- Cabeçalho + ações ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:mb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Planejamento Financeiro 12 Meses</h1>
          <p className="text-sm text-slate-500">
            Projeção de {projecao.anoProjecao} derivada do histórico de {anoBase} — {empresaNome}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <Label htmlFor="ano-base" className="text-xs text-slate-500">
              Ano-base
            </Label>
            <Select value={String(anoBase)} onValueChange={(v) => setAnoBase(Number(v))}>
              <SelectTrigger id="ano-base" className="h-9 w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(
                  { length: QTDE_ANOS_PASSADOS + 1 },
                  (_, i) => hoje.getFullYear() - i,
                ).map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ControleOrientacaoImpressao />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs gap-1.5"
            onClick={() => window.print()}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Imprimir / Salvar PDF</span>
            <span className="lg:hidden" aria-hidden="true">
              Imprimir
            </span>
          </Button>
          <BotaoExportarExcel
            documentId="planejamento-financeiro-document"
            tituloRelatorio="Planejamento Financeiro 12 Meses"
            nomeBaseArquivo="planejamento-financeiro"
            exercicio={projecao.anoProjecao}
            desabilitado={carregando || !temDados}
          />
        </div>
      </div>

      <div id="planejamento-financeiro-document" className="space-y-6 print:space-y-3">
        {/* Cabeçalho do documento (impressão/Excel) */}
        <div className="hidden print:block">
          <h2 className="text-lg font-bold text-[#0B1F3A]">Planejamento Financeiro 12 Meses</h2>
          <p className="text-xs text-slate-600">
            {empresaNome} • Projeção {projecao.anoProjecao} (base {anoBase})
          </p>
        </div>

        {/* ---------- Premissas ---------- */}
        <section aria-label="Premissas ajustáveis">
          <Card>
            <CardContent className="pt-4">
              <div className="mb-3 flex items-center justify-between print:hidden">
                <h3 className="text-sm font-semibold">Premissas ajustáveis</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-slate-500"
                  onClick={() => {
                    setPremissas(premissasPadrao(historico))
                    setOverrides({})
                  }}
                >
                  <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
                  Restaurar cálculo
                </Button>
              </div>
              <PainelPremissas
                premissas={premissas}
                historico={historico}
                onChange={setPremissas}
              />
            </CardContent>
          </Card>
        </section>

        {/* ---------- KPIs ---------- */}
        <section aria-label="KPIs da projeção">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {kpis.map((k) => {
              const Icone = k.icone
              return (
                <Card key={k.titulo}>
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-500">{k.titulo}</p>
                        <p className={`mt-1 truncate text-xl font-bold ${k.cor}`}>{k.valor}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{k.detalhe}</p>
                      </div>
                      <div className={`rounded-lg p-2 ${k.bg}`}>
                        <Icone className={`h-4 w-4 ${k.cor}`} aria-hidden="true" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>

        {/* ---------- Gráficos ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardContent className="pt-4">
              <h3 className="mb-2 text-sm font-semibold">
                Receita × Despesas × Resultado (12 meses)
              </h3>
              <GraficoProjecaoMensal meses={projecao.meses} />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <h3 className="mb-2 text-sm font-semibold">Composição das despesas</h3>
              <GraficoComposicaoDespesas meses={projecao.meses} />
            </CardContent>
          </Card>
        </div>

        {/* ---------- Comparativo Planejado × Realizado ---------- */}
        {comparativo && <SecaoComparativoPlanejadoRealizado comparativo={comparativo} />}

        {/* ---------- Tabela editável ---------- */}
        <section aria-label="Projeção mês a mês">
          <Card>
            <CardContent className="pt-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Projeção mês a mês — {projecao.anoProjecao}
                </h3>
                {Object.keys(overrides).length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-slate-500 print:hidden"
                    onClick={() => setOverrides({})}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
                    Restaurar cálculo
                  </Button>
                )}
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 bg-white text-xs">Linha</TableHead>
                      {projecao.meses.map((m) => (
                        <TableHead key={m.indice} className="text-center text-xs">
                          {m.label}
                        </TableHead>
                      ))}
                      <TableHead className="text-center text-xs font-bold">TOTAL</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(
                      [
                        ['Receita projetada', 'receita', true],
                        ['Despesas fixas reajustadas', 'despesasFixas', true],
                        ['Despesas variáveis', 'despesasVariaveis', false],
                        ['Investimentos', 'investimentos', false],
                        ['Resultado projetado', 'resultado', false],
                        ['Margem %', 'margemPct', false],
                        ['Saldo de caixa acumulado', 'caixaAcumulado', false],
                        ['Ponto de equilíbrio', 'pontoEquilibrio', false],
                      ] as const
                    ).map(([nome, campo, editavel]) => (
                      <TableRow key={campo}>
                        <TableCell className="sticky left-0 bg-white text-xs font-medium">
                          {nome}
                        </TableCell>
                        {projecao.meses.map((m) => {
                          const bruto = m[campo] as number | null
                          if (editavel) {
                            const overrideAtual =
                              overrides[String(m.indice)]?.[
                                campo === 'receita' ? 'receita' : 'despesasFixas'
                              ]
                            const difere =
                              overrideAtual !== undefined &&
                              Math.abs(
                                (bruto ?? 0) -
                                  (m[
                                    campo === 'receita'
                                      ? 'receitaCalculada'
                                      : 'despesasFixasCalculada'
                                  ] as number),
                              ) > 0.004
                            return (
                              <TableCell key={m.indice} className="p-0.5">
                                <Input
                                  aria-label={`${nome} de ${m.label}`}
                                  inputMode="decimal"
                                  className={`h-8 px-1 text-right text-xs ${difere ? 'border-amber-400 bg-amber-50' : ''}`}
                                  value={
                                    overrideAtual !== undefined
                                      ? formatarNumeroBrl(overrideAtual)
                                      : formatarNumeroBrl(bruto ?? 0)
                                  }
                                  onChange={(e) => {
                                    const n = parseNumeroBrl(e.target.value)
                                    setOverrides((o) => {
                                      const chave = String(m.indice)
                                      const atual = { ...o[chave] }
                                      if (campo === 'receita') atual.receita = n ?? 0
                                      else atual.despesasFixas = n ?? 0
                                      return { ...o, [chave]: atual }
                                    })
                                  }}
                                />
                              </TableCell>
                            )
                          }
                          let texto: string
                          if (bruto === null || bruto === undefined) texto = '—'
                          else if (campo === 'margemPct') texto = fmtPct(bruto)
                          else texto = fmtMoeda(bruto)
                          return (
                            <TableCell
                              key={m.indice}
                              className={`text-right text-xs tabular-nums ${
                                campo === 'resultado' && bruto !== null
                                  ? bruto >= 0
                                    ? 'text-emerald-600'
                                    : 'text-rose-600'
                                  : ''
                              }`}
                            >
                              {texto}
                            </TableCell>
                          )
                        })}
                        <TableCell className="bg-slate-50 text-right text-xs font-semibold tabular-nums">
                          {campo === 'margemPct'
                            ? fmtPct(projecao.margemMediaPct)
                            : campo === 'caixaAcumulado'
                              ? fmtMoeda(projecao.caixaFinal)
                              : campo === 'pontoEquilibrio'
                                ? projecao.pontoEquilibrioMedio === null
                                  ? '—'
                                  : fmtMoeda(projecao.pontoEquilibrioMedio)
                                : fmtMoeda(
                                    campo === 'receita'
                                      ? projecao.receitaTotal
                                      : campo === 'despesasFixas'
                                        ? projecao.despesasFixasTotal
                                        : campo === 'despesasVariaveis'
                                          ? projecao.despesasVariaveisTotal
                                          : campo === 'investimentos'
                                            ? projecao.investimentosTotal
                                            : projecao.resultadoTotal,
                                  )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="text-xs font-bold">Caixa final projetado</TableCell>
                      <TableCell
                        colSpan={12}
                        className={`text-right text-sm font-bold tabular-nums ${
                          projecao.caixaFinal >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {fmtMoeda(projecao.caixaFinal)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Receita e despesas fixas são editáveis célula a célula (célula âmbar = valor
                manual). Variáveis = % da receita projetada; resultado desconta investimentos.
              </p>
            </CardContent>
          </Card>
        </section>

        <DocumentPrintFooter />
      </div>
    </div>
  )
}
