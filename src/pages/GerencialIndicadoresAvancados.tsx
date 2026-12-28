import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtime } from '@/hooks/use-realtime'
import {
  balancosService,
  dreService,
  lancamentosService,
  contasService,
  planoContasService,
} from '@/services/financeService'
import type { BalancoRecord, DreRecord } from '@/types/finance'
import {
  calcularIndicadoresAvancados,
  ROTULO_CLASSIFICACAO_COBERTURA,
  DESCRICAO_CLASSIFICACAO_COBERTURA,
  type IndicadoresAvancadosResultado,
} from '@/lib/indicadoresAvancadosCalculo'
import {
  exportarIndicadoresAvancadosExcel,
  exportarIndicadoresAvancadosCsv,
} from '@/lib/indicadoresAvancadosExport'
import { DocumentPrintFooter } from '@/components/DocumentPrintFooter'
import { BorlimLogo } from '@/components/BorlimLogo'
import { ControleOrientacaoImpressao } from '@/lib/impressao'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ArrowLeft,
  Calendar,
  Printer,
  Download,
  Sparkles,
  FileSpreadsheet,
  AlertTriangle,
  Info,
  Layers,
  Clock,
  TrendingUp,
  Percent,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  PieChart,
} from 'lucide-react'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import { calcularAnaliseRentabilidade } from '@/lib/analiseRentabilidadeCalculo'

function formatNumero(valor: number | null, decimais = 2): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })
}

function formatPercent(valor: number | null, decimais = 2): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  return `${valor.toLocaleString('pt-BR', {
    minimumFractionDigits: decimais,
    maximumFractionDigits: decimais,
  })}%`
}

function formatMoeda(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function GerencialIndicadoresAvancados() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()
  const {
    selectedEmpresaId,
    selectedEmpresa,
    selectedAno,
    isGrupoAtivo,
    grupoAtivo,
    empresasIdsAtivas,
    anosDisponiveis,
  } = useFilter()

  const [loading, setLoading] = useState(true)
  const [balanco, setBalanco] = useState<BalancoRecord | null>(null)
  const [dre, setDre] = useState<DreRecord | null>(null)
  // Balanço do exercício anterior: usado para derivar as COMPRAS do PMP.
  // Sem ele, o PMP é aproximado pelo CMV e a tela sinaliza.
  const [estoquesAnterior, setEstoquesAnterior] = useState<number | null>(null)

  // Premissas customizáveis pelo usuário
  const [custoCapitalWacc, setCustoCapitalWacc] = useState<number>(12.0) // 12% a.a.
  const [aliquotaIrEfetiva, setAliquotaIrEfetiva] = useState<number>(15.0) // 15% Simples/LP

  const currentYear = selectedAno || new Date().getFullYear()
  const [anoInicial, setAnoInicial] = useState<number>(currentYear)

  useEffect(() => {
    if (selectedAno) {
      setAnoInicial(selectedAno)
    }
  }, [selectedAno])

  const isGrupoSelecionado = Boolean(selectedEmpresaId && selectedEmpresaId.startsWith('grupo-'))

  const empresaIdAlvo =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
      ? selectedEmpresaId
      : selectedEmpresa?.id || null

  const nomeEntidade = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo) {
      return `Grupo: ${grupoAtivo.nome}`
    }
    return selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || 'Empresa Ativa'
  }, [isGrupoAtivo, grupoAtivo, selectedEmpresa])

  const carregarDados = async () => {
    try {
      setLoading(true)

      const extrairSomaBalanco = (b: BalancoRecord): number => {
        return (
          (b.caixa_equivalentes || 0) +
          (b.aplicacoes_financeiras || 0) +
          (b.contas_receber || 0) +
          (b.estoques || 0) +
          (b.impostos_recuperar || 0) +
          (b.outros_ativo_circulante || 0) +
          (b.realizavel_longo_prazo || 0) +
          (b.investimentos || 0) +
          (b.imobilizado || 0) +
          (b.intangivel || 0) +
          (b.fornecedores || 0) +
          (b.emprestimos_curto_prazo || 0) +
          (b.obrigacoes_trabalhistas || 0) +
          (b.obrigacoes_tributarias || 0) +
          (b.outros_passivo_circulante || 0) +
          (b.emprestimos_longo_prazo || 0) +
          (b.outras_obrigacoes_longo_prazo || 0) +
          (b.capital_social || 0) +
          (b.reservas_lucros || 0) +
          (b.lucros_acumulados || 0)
        )
      }

      const selecionarMelhorBalanco = (list: BalancoRecord[]): BalancoRecord | null => {
        const doAno = list.filter((b) => Number(b.ano) === Number(anoInicial))
        const comDados = doAno.filter((b) => extrairSomaBalanco(b) > 0)
        if (comDados.length === 0) return null
        comDados.sort((a, b) => Number(b.mes ?? 12) - Number(a.mes ?? 12))
        return comDados[0]
      }

      const selecionarMelhorDre = (list: DreRecord[]): DreRecord | null => {
        const doAno = list.filter((d) => Number(d.ano) === Number(anoInicial))
        if (doAno.length === 0) return null
        const consolidado = doAno.find((d) => d.mes === 12 || !d.mes)
        if (consolidado) return consolidado
        doAno.sort((a, b) => Number(b.mes ?? 0) - Number(a.mes ?? 0))
        return doAno[0]
      }

      let balancoPromise: Promise<BalancoRecord | null>
      let drePromise: Promise<DreRecord | null>

      if (isGrupoSelecionado && selectedEmpresaId) {
        balancoPromise = balancosService
          .getByEmpresa(selectedEmpresaId)
          .then((list) => selecionarMelhorBalanco(list))
          .catch(() => null)
        drePromise = dreService
          .getByEmpresa(selectedEmpresaId)
          .then((list) => selecionarMelhorDre(list))
          .catch(() => null)
      } else if (empresaIdAlvo) {
        balancoPromise = balancosService
          .getByEmpresa(empresaIdAlvo)
          .then((list) => selecionarMelhorBalanco(list))
          .catch(() => null)
        drePromise = dreService
          .getByEmpresa(empresaIdAlvo)
          .then((list) => selecionarMelhorDre(list))
          .catch(() => null)
      } else if (empresasIdsAtivas.length > 0) {
        balancoPromise = balancosService
          .getAll()
          .then((allList) => {
            const listAtivas = allList.filter((b) => empresasIdsAtivas.includes(b.empresa))
            return selecionarMelhorBalanco(listAtivas)
          })
          .catch(() => null)
        drePromise = dreService
          .getAll()
          .then((allList) => {
            const listAtivas = allList.filter((d) => empresasIdsAtivas.includes(d.empresa))
            return selecionarMelhorDre(listAtivas)
          })
          .catch(() => null)
      } else {
        balancoPromise = Promise.resolve(null)
        drePromise = Promise.resolve(null)
      }

      const [balancoItem, dreItem] = await Promise.all([balancoPromise, drePromise])

      // Balanço do exercício anterior: só para o estoque inicial do PMP.
      if (empresaIdAlvo) {
        try {
          const listaBalanco = await balancosService.getByEmpresa(empresaIdAlvo)
          const anterior = listaBalanco
            .filter((b) => Number(b.ano) === Number(anoInicial) - 1)
            .sort((a, b) => Number(b.mes ?? 12) - Number(a.mes ?? 12))
          setEstoquesAnterior(anterior.length ? Number(anterior[0].estoques) || 0 : null)
        } catch {
          setEstoquesAnterior(null)
        }
      } else {
        setEstoquesAnterior(null)
      }

      // Fallback sintético DRE
      if (!dreItem && empresaIdAlvo) {
        try {
          const [lancs, contas, planos] = await Promise.all([
            lancamentosService.getAll({ empresaId: empresaIdAlvo }),
            contasService.getAll({ empresaId: empresaIdAlvo }),
            planoContasService.getAll({ empresaId: empresaIdAlvo }),
          ])
          const meses = gerarListaMeses(anoInicial, 1, 12)
          const rent = calcularAnaliseRentabilidade(lancs, contas, meses, planos)
          if (
            rent.faturamentoTotal > 0 ||
            rent.despesasFixasTotal > 0 ||
            rent.despesasVariaveisTotal > 0 ||
            rent.lucroTotal !== 0
          ) {
            const sintetico: DreRecord = {
              id: `sintetico-${anoInicial}`,
              collectionId: 'dres',
              collectionName: 'dres',
              created: new Date().toISOString(),
              updated: new Date().toISOString(),
              empresa: empresaIdAlvo,
              ano: anoInicial,
              mes: 12,
              receita_bruta: rent.faturamentoTotal,
              deducoes_receita: 0,
              custo_mercadorias: rent.despesasVariaveisTotal,
              despesas_operacionais: rent.despesasFixasTotal,
              despesas_financeiras: rent.despesasFinanceirasTotal,
              outras_receitas_despesas: rent.receitasFinanceirasTotal,
              imposto_renda: 0,
            }
            setDre(sintetico)
            setBalanco(balancoItem)
            return
          }
        } catch {
          // ignora fallback se falhar
        }
      }

      setBalanco(balancoItem)
      setDre(dreItem)
    } catch (err) {
      console.error('Erro ao carregar dados dos Indicadores Avançados:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os demonstrativos para os Indicadores Avançados.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [empresaIdAlvo, anoInicial, empresasIdsAtivas, isGrupoSelecionado, selectedEmpresaId])

  useRealtime('balancos', () => carregarDados())
  useRealtime('dres', () => carregarDados())
  useRealtime('lancamentos', () => carregarDados())

  const resultado = useMemo<IndicadoresAvancadosResultado>(() => {
    return calcularIndicadoresAvancados(balanco, dre, custoCapitalWacc, {
      formaTributacao: selectedEmpresa?.forma_tributacao || null,
      estoquesAnterior,
    })
  }, [balanco, dre, custoCapitalWacc, selectedEmpresa, estoquesAnterior])

  const coresCobertura: Record<string, string> = {
    confortavel: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    adequada: 'bg-blue-100 text-blue-800 border-blue-200',
    apertada: 'bg-amber-100 text-amber-800 border-amber-200',
    critica: 'bg-red-100 text-red-800 border-red-200',
    sem_dados: 'bg-slate-100 text-slate-700 border-slate-200',
  }

  const handleExportarExcel = () => {
    exportarIndicadoresAvancadosExcel(resultado, selectedEmpresa, anoInicial)
    toast({
      title: 'Planilha exportada',
      description: 'Os indicadores avançados foram gerados em Excel.',
    })
  }

  const handleExportarCsv = () => {
    exportarIndicadoresAvancadosCsv(resultado, selectedEmpresa, anoInicial)
    toast({
      title: 'CSV exportado',
      description: 'Os indicadores avançados foram gerados em CSV.',
    })
  }

  return (
    <div className="space-y-4">
      <ControleOrientacaoImpressao />

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/gerencial/indicadores')}>
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
            Indicadores
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Indicadores Econômicos Avançados</h1>
            <p className="text-sm text-muted-foreground">
              {nomeEntidade} · Exercício {anoInicial}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(anoInicial)} onValueChange={(v) => setAnoInicial(Number(v))}>
            <SelectTrigger className="h-8 w-[130px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(anosDisponiveis.length ? anosDisponiveis : [currentYear]).map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" aria-hidden="true" />
            Imprimir
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportarExcel}>
            <FileSpreadsheet className="mr-1 h-4 w-4" aria-hidden="true" />
            Excel
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportarCsv}>
            <Download className="mr-1 h-4 w-4" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      <Card className="print:hidden">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Premissas do cálculo
          </CardTitle>
          <CardDescription className="text-xs">
            Custo de capital do EVA e o regime tributário usado no NOPAT.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="text-xs font-medium text-muted-foreground">
              Custo de capital (WACC/KE) % a.a.
            </span>
            <input
              type="number"
              step="0.1"
              value={custoCapitalWacc}
              onChange={(e) => setCustoCapitalWacc(Number(e.target.value))}
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          <div>
            <span className="text-xs font-medium text-muted-foreground">
              Alíquota de referência %
            </span>
            <input
              type="number"
              step="0.1"
              value={aliquotaIrEfetiva}
              onChange={(e) => setAliquotaIrEfetiva(Number(e.target.value))}
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              O NOPAT do EVA usa a alíquota do regime tributário cadastrado para a empresa (
              {selectedEmpresa?.forma_tributacao || 'não informado'}), em vez de 34% fixos.
            </p>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Carregando demonstrativos…
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-4">
                <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <DollarSign className="h-3.5 w-3.5" aria-hidden="true" /> EVA
                </p>
                <p
                  className={`text-lg font-bold ${
                    resultado.eva.eva >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatMoeda(resultado.eva.eva)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  NOPAT {formatMoeda(resultado.eva.nopat)} · capital{' '}
                  {formatMoeda(resultado.eva.capitalInvestido)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Percent className="h-3.5 w-3.5" aria-hidden="true" /> ROE / ROA
                </p>
                <p className="text-lg font-bold text-slate-800">
                  {formatPercent(resultado.dupont.roe)} / {formatPercent(resultado.dupont.roa)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Giro {formatNumero(resultado.dupont.giroAtivo)}x · alavancagem{' '}
                  {formatNumero(resultado.dupont.alavancagemFinanceira)}x
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Ciclo de conversão de caixa
                </p>
                <p className="text-lg font-bold text-slate-800">
                  {resultado.ciclo.cicloConversaoCaixa === null
                    ? '—'
                    : `${formatNumero(resultado.ciclo.cicloConversaoCaixa, 0)} dias`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  PME {formatNumero(resultado.ciclo.pme, 0)} · PMR{' '}
                  {formatNumero(resultado.ciclo.pmr, 0)} · PMP{' '}
                  {formatNumero(resultado.ciclo.pmp, 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Cobertura de juros
                </p>
                <p className="text-lg font-bold text-slate-800">
                  {resultado.cobertura.cobertura === null
                    ? '—'
                    : `${formatNumero(resultado.cobertura.cobertura)}x`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {ROTULO_CLASSIFICACAO_COBERTURA[resultado.cobertura.classificacao]}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                EBIT e EBITDA por origem
              </CardTitle>
              <CardDescription className="text-xs">
                EBITDA = EBIT + depreciação + amortização + exaustão. Sem D&amp;A lançada no
                período, o EBITDA é igual ao EBIT — e isso aparece aqui, em vez de dois rótulos para
                o mesmo número.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">EBIT (LAJIR)</p>
                <p className="text-base font-semibold text-slate-800">
                  {formatMoeda(resultado.resumo.ebit)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">D&amp;A somada de volta</p>
                <p className="text-base font-semibold text-slate-800">
                  {formatMoeda(resultado.resumo.ebitda - resultado.resumo.ebit)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">EBITDA</p>
                <p className="text-base font-semibold text-slate-800">
                  {formatMoeda(resultado.resumo.ebitda)}
                </p>
                {!resultado.resumo.ebitdaCompleto && (
                  <Badge className="mt-1 border-amber-200 bg-amber-100 text-amber-800">
                    Sem D&amp;A lançada: EBITDA = EBIT
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>

          {resultado.ciclo.pmpAproximado && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <p className="text-xs text-amber-900">
                O PMP usou as compras aproximadas pelo CMV porque não há balanço do exercício
                anterior para derivar a variação de estoques. Cadastre o balanço do ano anterior
                para obter o prazo exato.
              </p>
            </div>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Layers className="h-4 w-4" aria-hidden="true" />
                Memória de cálculo
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <p className="text-xs font-semibold text-slate-700">Prazos médios</p>
                <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                  <li>PMR: {formatNumero(resultado.ciclo.pmr, 1)} dias</li>
                  <li>PMP: {formatNumero(resultado.ciclo.pmp, 1)} dias</li>
                  <li>
                    Compras usadas: {formatMoeda(resultado.ciclo.comprasBase)}
                    {resultado.ciclo.pmpAproximado
                      ? ' (aproximadas pelo CMV)'
                      : ' (variação de estoques)'}
                  </li>
                  <li>PME: {formatNumero(resultado.ciclo.pme, 1)} dias</li>
                </ul>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs font-semibold text-slate-700">EVA e cobertura de juros</p>
                <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                  <li>NOPAT: {formatMoeda(resultado.eva.nopat)}</li>
                  <li>Custo do capital: {formatMoeda(resultado.eva.custoCapital)}</li>
                  <li>EBIT: {formatMoeda(resultado.cobertura.ebit)}</li>
                  <li>
                    Despesas financeiras: {formatMoeda(resultado.cobertura.despesasFinanceiras)}
                  </li>
                </ul>
              </div>
            </CardContent>
          </Card>

          <div className="rounded-lg border p-3 text-[11px] leading-relaxed text-muted-foreground">
            <span className="flex items-center gap-1 font-medium text-slate-700">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              Nota metodológica
            </span>
            PMR, PMP e PME seguem uma regra única no sistema. O PMP usa as COMPRAS do período como
            denominador (Compras = CMV + Estoque Final − Estoque Inicial), e não mais as despesas
            operacionais — que inflavam o denominador e faziam o prazo de pagamento parecer menor do
            que é. A cobertura de juros usa EBIT ÷ despesas financeiras.
          </div>

          <DocumentPrintFooter />
        </>
      )}
    </div>
  )
}
