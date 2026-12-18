/**
 * Página Planejamento Financeiro 12 Meses (Menu Planejamento).
 *
 * Projeção de 12 meses derivada do histórico real do sistema (matriz DRE),
 * com premissas ajustáveis, tabela editável inline, KPIs, gráficos,
 * impressão total e exportação Excel. Tudo em memória — sem persistência.
 */

import { useEffect, useMemo, useState } from 'react'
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
import { ImpressaoAjusteLargura } from '@/components/impressao/ImpressaoAjusteLargura'
import { ControleOrientacaoImpressao } from '@/components/impressao/ControleOrientacaoImpressao'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { extrairParaExcel } from '@/lib/exportadorExcel'
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Landmark,
  FolderSearch,
  Printer,
  RotateCcw,
  ClipboardList,
  Loader2,
} from 'lucide-react'
import {
  calcularHistoricoAno,
  premissasPadrao,
  projetar,
  labelMes,
  type Premissas,
  type Overrides,
} from '@/lib/planejamentoFinanceiroCalculo'
import type {
  HistoricoAno,
  PlanejamentoFinanceiroResultado,
} from '@/lib/planejamentoFinanceiroCalculo'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import type { LancamentoRecord, ContaRecord, PlanoContaRecord } from '@/services/financeService'
import { parseNumeroBrl, formatarNumeroBrl } from '@/lib/inputValorBrl'
import {
  GraficoProjecaoMensal,
  GraficoComposicaoDespesas,
} from '@/components/planejamentoFinanceiro/GraficosPlanejamentoFinanceiro'
import { PainelPremissas } from '@/components/planejamentoFinanceiro/PainelPremissas'

const ANOS_Atras = 4

const fmtMoeda = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export default function PlanejamentoFinanceiro12Meses() {
  const { empresaAtiva, empresasIdsAtivas, empresasAtivas } = useFilter()
  const { toast } = useToast()
  useRealtimeDebounced('planejamento-financeiro')

  const hoje = useMemo(() => new Date(), [])
  const [anoBase, setAnoBase] = useState(() => hoje.getFullYear())
  const [lancamentos, setLancamentos] = useState<LancamentoRecord[]>([])
  const [contas, setContas] = useState<ContaRecord[]>([])
  const [planoContas, setPlanoContas] = useState<PlanoContaRecord[]>([])
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let ativo = true
    async function carregar() {
      if (!empresaAtiva && (empresasIdsAtivas?.length ?? 0) === 0) {
        if (ativo) {
          setLancamentos([])
          setContas([])
          setPlanoContas([])
          setCarregando(false)
        }
        return
      }
      if (ativo) setCarregando(true)
      try {
        const ids = empresaAtiva ? [empresaAtiva.id] : (empresasIdsAtivas ?? [])
        const anoFim = `${anoBase}-12-31`
        const [lanc, cont, plano] = await Promise.all([
          lancamentosService.getAll({ empresasIds: ids, dataFim: anoFim }),
          contasService.getAll({ empresasIds: ids }),
          planoContasService.getAll({ empresasIds: ids }),
        ])
        if (!ativo) return
        setLancamentos(lanc)
        setContas(cont)
        setPlanoContas(plano)
      } catch (e) {
        console.error(e)
        if (ativo) {
          toast({
            title: 'Erro ao carregar dados',
            description: 'Não foi possível ler os lançamentos do ano-base.',
            variant: 'destructive',
          })
        }
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    carregar()
    return () => {
      ativo = false
    }
  }, [empresaAtiva, empresasIdsAtivas, anoBase, toast])

  const historico: HistoricoAno | null = useMemo(
    () => calcularHistoricoAno(lancamentos, contas, planoContas, anoBase),
    [lancamentos, contas, planoContas, anoBase],
  )

  const [premissas, setPremissas] = useState<Premissas | null>(null)
  const [overrides, setOverrides] = useState<Overrides>({})

  // Ao trocar a base histórica, derivar premissas padrão (a menos que o usuário
  // já esteja editando — recalcular sugestão ao trocar empresa/ano explicitamente).
  useEffect(() => {
    if (historico) {
      setPremissas(premissasPadrao(historico))
      setOverrides({})
    }
  }, [historico.ano, historico.temDados]) // eslint-disable-line react-hooks/exhaustive-deps

  const projecao: PlanejamentoFinanceiroResultado | null = useMemo(() => {
    if (!historico || !historico.temDados || !premissas) return null
    return projetar(historico, premissas, overrides)
  }, [historico, premissas, overrides])

  const empresaNome = empresaAtiva
    ? empresaAtiva.nome
    : (empresasAtivas?.map((e) => e.nome).join(' + ') ?? 'Grupo')
  const escopoEmpresa = Boolean(empresaAtiva || (empresasIdsAtivas && empresasIdsAtivas.length > 0))
  const temDados = Boolean(historico?.temDados)

  function exportar() {
    if (!historico || !projecao || !premissas) return
    extrairParaExcel({
      nomeBaseArquivo: 'planejamento-financeiro',
      nomeEmpresa: empresaNome,
      ano: projecao.anoProjecao,
      abas: [
        {
          nome: 'Premissas',
          colunas: ['Premissa', 'Valor'],
          linhas: [
            ['Crescimento mensal da receita (%)', premissas.crescimentoReceitaPct],
            ['Reajuste mensal das despesas fixas (%)', premissas.reajusteFixasPct],
            ['Despesas variáveis (% da receita)', premissas.percVariaveisPct],
            ['Saldo inicial de caixa (R$)', premissas.saldoInicialCaixa],
            ...premissas.investimentosMensais.map((v, i) => [
              `Investimento ${labelMes(i)} (R$)`,
              v,
            ]),
          ],
        },
        {
          nome: 'Projeção 12 meses',
          colunas: [
            'Mês',
            'Receita (R$)',
            'Despesas fixas (R$)',
            'Despesas variáveis (R$)',
            'Investimentos (R$)',
            'Resultado (R$)',
            'Margem (%)',
            'Caixa acumulado (R$)',
            'Ponto de equilíbrio (R$)',
          ],
          linhas: projecao.meses.map((m) => [
            m.label,
            m.receita,
            m.despesasFixas,
            m.despesasVariaveis,
            m.investimentos,
            m.resultado,
            m.margemPct ?? '',
            m.caixaAcumulado,
            m.pontoEquilibrio ?? '',
          ]),
        },
        {
          nome: 'Histórico',
          colunas: [
            'Mês',
            'Receita (R$)',
            'Despesas fixas (R$)',
            'Despesas variáveis (R$)',
            'Resultado (R$)',
            'Margem contribuição (R$)',
            'Ponto de equilíbrio (R$)',
          ],
          linhas: historico.meses.map((m) => [
            m.label,
            m.receita,
            m.despesasFixas,
            m.despesasVariaveis,
            m.resultado,
            m.margemContribuicao,
            m.pontoEquilibrio ?? '',
          ]),
        },
      ],
    })
  }

  if (!escopoEmpresa) {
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
      <div className="space-y-4">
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
                {Array.from({ length: ANOS_Atras + 1 }, (_, i) => hoje.getFullYear() - i).map(
                  (a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ),
                )}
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
    <ImpressaoAjusteLargura>
      <div className="space-y-6 print:space-y-3">
        {/* ---------- Cabeçalho ---------- */}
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
                  {Array.from({ length: ANOS_Atras + 1 }, (_, i) => hoje.getFullYear() - i).map(
                    (a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <ControleOrientacaoImpressao />
            <BotaoExportarExcel
              aoClicar={exportar}
              desabilitado={!temDados}
              tooltip="Exporta premissas, projeção 12 meses e histórico"
            />
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
              Imprimir
            </Button>
          </div>
        </div>

        {/* ---------- Premissas ---------- */}
        <Card>
          <CardContent className="pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Premissas ajustáveis</h2>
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
            <PainelPremissas premissas={premissas} historico={historico} onChange={setPremissas} />
          </CardContent>
        </Card>

        {/* ---------- KPIs ---------- */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.titulo}>
              <CardContent className="pt-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-500">{k.titulo}</p>
                    <p className={`mt-1 truncate text-xl font-bold ${k.cor}`}>{k.valor}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{k.detalhe}</p>
                  </div>
                  <div className={`rounded-lg p-2 ${k.bg}`}>
                    <k.icone className={`h-4 w-4 ${k.cor}`} aria-hidden="true" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* ---------- Gráficos ---------- */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardContent className="pt-4">
              <h2 className="mb-2 text-sm font-semibold">
                Receita × Despesas × Resultado (12 meses)
              </h2>
              <GraficoProjecaoMensal meses={projecao.meses} />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <h2 className="mb-2 text-sm font-semibold">Composição das despesas</h2>
              <GraficoComposicaoDespesas meses={projecao.meses} />
            </CardContent>
          </Card>
        </div>

        {/* ---------- Tabela editável ---------- */}
        <Card>
          <CardContent className="pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Projeção mês a mês — {projecao.anoProjecao}</h2>
              {Object.keys(overrides).length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-slate-500"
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
              </Table>
            </div>
          </CardContent>
        </Card>

        <DocumentPrintFooter />
      </div>
    </ImpressaoAjusteLargura>
  )
}
