import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFilter } from '@/contexts/FilterContext'
import { useMinhaEmpresa } from '@/contexts/MinhaEmpresaContext'
import { balancosService, dreService } from '@/services/financeService'
import type { BalancoRecord, DreRecord } from '@/types/finance'
import { lancamentosService, contasService, planoContasService } from '@/services/financeService'
import { derivarBalancoDoAno, derivarDreDoAno } from '@/lib/fechamentoExercicio'
import { estoqueService } from '@/services/gestaoFinanceiraService'
import { titulosService } from '@/services/titulosService'
import {
  calcularBalanco,
  calcularDre,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatInteger,
  formatCnpj,
} from '@/lib/financeCalculations'
import { useRealtime } from '@/hooks/use-realtime'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Cell,
  ReferenceLine,
  Legend,
} from 'recharts'
import {
  Scale,
  Building2,
  Calendar,
  Download,
  ShieldCheck,
  AlertCircle,
  PlusCircle,
  Layers,
  Info,
  BarChart3,
  DollarSign,
  SlidersHorizontal,
  RotateCcw,
  TrendingUp,
  Percent,
  Target,
  Activity,
  CheckCircle2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Boxes,
  TableProperties,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react'
import { ControleOrientacaoImpressao } from '@/lib/impressao'

/**
 * Ponto de Equilíbrio — indicadores Econômico, Financeiro e de Contingência
 * com matriz de sensibilidade.
 *
 * FONTE DE DADOS (28/12/2026): balanço e DRE do exercício. Quando o exercício
 * não tem os dois cadastrados — o caso do ano em curso —, eles são derivados
 * dos lançamentos (mesma regra da DRE Gerencial), dos títulos em aberto e do
 * estoque, por `derivarBalancoDoAno` / `derivarDreDoAno`. Antes a tela só
 * aceitava o registro manual e, sem ele, ficava em branco.
 */
export default function IndicadoresPontoEquilibrio() {
  const { selectedEmpresa, selectedEmpresaId, selectedAno, anosDisponiveis } = useFilter()
  const { minhaEmpresa } = useMinhaEmpresa()
  const navigate = useNavigate()

  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])
  const [loading, setLoading] = useState<boolean>(true)

  // Parâmetros editáveis (com override manual)
  const [custosFixosEdit, setCustosFixosEdit] = useState<string>('')
  const [custosVariaveisEdit, setCustosVariaveisEdit] = useState<string>('')
  const [depreciacaoEdit, setDepreciacaoEdit] = useState<string>('')
  const [lucroDesejadoEdit, setLucroDesejadoEdit] = useState<string>('')
  const [precoMedioEdit, setPrecoMedioEdit] = useState<string>('100')
  const [isManualOverride, setIsManualOverride] = useState<boolean>(false)
  const [expandDetails, setExpandDetails] = useState<boolean>(false)

  const loadData = async () => {
    if (!selectedEmpresaId) {
      setBalancos([])
      setDres([])
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      const [bList, dList] = await Promise.all([
        balancosService.getByEmpresa(selectedEmpresaId).catch(() => []),
        dreService.getByEmpresa(selectedEmpresaId).catch(() => []),
      ])
      setBalancos(bList)
      setDres(dList)
    } catch (err) {
      console.error('Erro ao carregar balanços e DRE para ponto de equilíbrio:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [selectedEmpresaId])

  useRealtime<BalancoRecord>('balancos', () => {
    loadData()
  })
  useRealtime<DreRecord>('dre', () => {
    loadData()
  })

  // ===== Fechamento pelas fontes =====
  // O ano em curso não tem balanço nem DRE cadastrados à mão. Agora o exercício
  // é derivado dos lançamentos (mesma regra da DRE Gerencial), dos títulos e do
  // estoque, e a tela avisa de onde veio cada número.
  const [derivado, setDerivado] = useState<{
    balanco: BalancoRecord | null
    dre: DreRecord | null
    origemBalanco: 'manual' | 'derivado' | null
    origemDre: 'manual' | 'derivado' | null
  }>({ balanco: null, dre: null, origemBalanco: null, origemDre: null })

  useEffect(() => {
    let cancelado = false
    const derivar = async () => {
      if (!selectedEmpresaId || selectedEmpresaId.startsWith('grupo-')) {
        if (!cancelado)
          setDerivado({ balanco: null, dre: null, origemBalanco: null, origemDre: null })
        return
      }
      const manualB = balancos.find((b) => Number(b.ano) === Number(selectedAno)) || null
      const manualD = dres.find((d) => Number(d.ano) === Number(selectedAno)) || null
      if (manualB && manualD) {
        if (!cancelado)
          setDerivado({
            balanco: manualB,
            dre: manualD,
            origemBalanco: 'manual',
            origemDre: 'manual',
          })
        return
      }
      try {
        const ids = [selectedEmpresaId]
        const [lancs, contas, planos] = await Promise.all([
          lancamentosService.getAll({ empresaId: selectedEmpresaId }).catch(() => []),
          contasService.getAll({ empresaId: selectedEmpresaId }).catch(() => []),
          planoContasService.getAll({ empresaId: selectedEmpresaId }).catch(() => []),
        ])
        let estoqueFinal: number | null = null
        try {
          const [produtos, movimentos] = await Promise.all([
            estoqueService.listarProdutos(ids).catch(() => []),
            estoqueService.listarMovimentos(ids).catch(() => []),
          ])
          const saldos = estoqueService.calcularSaldos(produtos, movimentos)
          const total = saldos.reduce((s, p) => s + (Number(p.valorEstoque) || 0), 0)
          estoqueFinal = total > 0 ? Number(total.toFixed(2)) : null
        } catch {
          estoqueFinal = null
        }
        let titulosReceber: Array<{ valor: number; baixado: number }> = []
        let titulosPagar: Array<{ valor: number; baixado: number }> = []
        try {
          const [receber, pagar] = await Promise.all([
            titulosService.listarTodos('receber', ids).catch(() => []),
            titulosService.listarTodos('pagar', ids).catch(() => []),
          ])
          titulosReceber = receber.map((t) => ({ valor: Number(t.valor) || 0, baixado: 0 }))
          titulosPagar = pagar.map((t) => ({ valor: Number(t.valor) || 0, baixado: 0 }))
        } catch {
          titulosReceber = []
          titulosPagar = []
        }

        const bDer = manualB
          ? null
          : derivarBalancoDoAno({
              lancamentos: lancs,
              contas,
              planoContas: planos,
              ano: selectedAno,
              valorEstoqueFinal: estoqueFinal,
              titulosReceber,
              titulosPagar,
            })
        const dDer = manualD
          ? null
          : derivarDreDoAno({ lancamentos: lancs, contas, planoContas: planos, ano: selectedAno })

        if (cancelado) return
        const balancoFinal =
          manualB ||
          (bDer
            ? ({
                ...(bDer.balanco as BalancoRecord),
                id: `derivado-${selectedAno}`,
                empresa: selectedEmpresaId,
              } as BalancoRecord)
            : null)
        const dreFinal =
          manualD ||
          (dDer
            ? ({
                ...(dDer.dre as DreRecord),
                id: `derivado-${selectedAno}`,
                empresa: selectedEmpresaId,
              } as DreRecord)
            : null)
        setDerivado({
          balanco: balancoFinal,
          dre: dreFinal,
          origemBalanco: manualB ? 'manual' : balancoFinal ? 'derivado' : null,
          origemDre: manualD ? 'manual' : dreFinal ? 'derivado' : null,
        })
      } catch (err) {
        console.error('Erro ao derivar demonstrações do ponto de equilíbrio:', err)
        if (!cancelado)
          setDerivado({
            balanco: manualB,
            dre: manualD,
            origemBalanco: manualB ? 'manual' : null,
            origemDre: manualD ? 'manual' : null,
          })
      }
    }
    derivar()
    return () => {
      cancelado = true
    }
  }, [selectedEmpresaId, selectedAno, balancos, dres])

  // Demonstrações efetivas do ano: cadastradas ou derivadas das fontes.
  const balancoAtual =
    derivado.origemBalanco !== null
      ? derivado.balanco
      : balancos.find((b) => Number(b.ano) === Number(selectedAno)) || null
  const dreAtual =
    derivado.origemDre !== null
      ? derivado.dre
      : dres.find((d) => Number(d.ano) === Number(selectedAno)) || null

  const calcB = useMemo(() => calcularBalanco(balancoAtual), [balancoAtual])
  const calcD = useMemo(() => calcularDre(dreAtual), [dreAtual])

  // Anos disponíveis: balanços, DRE e exercícios com lançamento (o ano em curso
  // entra por aqui — antes, sem balanço/DRE, ele nem aparecia na lista).
  const anosEmpresa = useMemo(() => {
    const anosSet = new Set<number>()
    balancos.forEach((b) => anosSet.add(b.ano))
    dres.forEach((d) => anosSet.add(d.ano))
    if (anosDisponiveis && anosDisponiveis.length > 0) {
      anosDisponiveis.forEach((a) => anosSet.add(a))
    }
    anosSet.add(selectedAno)
    const arr = Array.from(anosSet).sort((a, b) => b - a)
    return arr.length > 0 ? arr : [selectedAno]
  }, [balancos, dres, anosDisponiveis, selectedAno])

  // Receita líquida do exercício (DRE).
  const receitaLiquida = calcD.receitaLiquida

  // Custos e despesas variáveis padrão = custo das mercadorias/serviços vendidos.
  const defaultCustosVariaveis = useMemo(() => dreAtual?.custo_mercadorias || 0, [dreAtual])

  // Custos e despesas fixas padrão = despesas operacionais + financeiras.
  const defaultCustosFixos = useMemo(() => {
    const despOp = dreAtual?.despesas_operacionais || 0
    const despFin = dreAtual?.despesas_financeiras || 0
    return despOp + despFin
  }, [dreAtual])

  // Depreciação estimada: 10% do imobilizado, limitada à metade das despesas
  // operacionais.
  const defaultDepreciacao = useMemo(() => {
    const imobilizado = balancoAtual?.imobilizado || 0
    const intangivel = balancoAtual?.intangivel || 0
    const baseAtivoNaoCirc = imobilizado + intangivel
    if (baseAtivoNaoCirc > 0) {
      const estimativa = imobilizado * 0.1
      const despOp = dreAtual?.despesas_operacionais || 0
      return Math.min(estimativa, despOp > 0 ? despOp * 0.5 : estimativa)
    }
    return 0
  }, [balancoAtual, dreAtual])

  // Lucro desejado padrão: lucro líquido apurado ou 10% da receita líquida.
  const defaultLucroDesejado = useMemo(() => {
    if (calcD.lucroLiquido > 0) return calcD.lucroLiquido
    if (receitaLiquida > 0) return receitaLiquida * 0.1
    return 0
  }, [calcD.lucroLiquido, receitaLiquida])

  useEffect(() => {
    if (!isManualOverride) {
      setCustosFixosEdit(defaultCustosFixos.toString())
      setCustosVariaveisEdit(defaultCustosVariaveis.toString())
      setDepreciacaoEdit(defaultDepreciacao > 0 ? defaultDepreciacao.toFixed(2) : '0')
      setLucroDesejadoEdit(defaultLucroDesejado > 0 ? defaultLucroDesejado.toFixed(2) : '0')
      setPrecoMedioEdit('100')
    }
  }, [
    selectedEmpresaId,
    selectedAno,
    defaultCustosFixos,
    defaultCustosVariaveis,
    defaultDepreciacao,
    defaultLucroDesejado,
    isManualOverride,
  ])

  const custosFixos = isManualOverride ? Number(custosFixosEdit) || 0 : defaultCustosFixos
  const custosVariaveis = isManualOverride
    ? Number(custosVariaveisEdit) || 0
    : defaultCustosVariaveis
  const depreciacao = isManualOverride ? Number(depreciacaoEdit) || 0 : defaultDepreciacao
  const lucroDesejado = isManualOverride ? Number(lucroDesejadoEdit) || 0 : defaultLucroDesejado
  const precoMedioUnitario = Math.max(0.01, Number(precoMedioEdit) || 100)

  const handleResetDefaults = () => {
    setIsManualOverride(false)
    setCustosFixosEdit(defaultCustosFixos.toString())
    setCustosVariaveisEdit(defaultCustosVariaveis.toString())
    setDepreciacaoEdit(defaultDepreciacao > 0 ? defaultDepreciacao.toFixed(2) : '0')
    setLucroDesejadoEdit(defaultLucroDesejado > 0 ? defaultLucroDesejado.toFixed(2) : '0')
    setPrecoMedioEdit('100')
  }

  // ================= MATRIZ DE SENSIBILIDADE =================
  const variacoesFixos = [-0.2, -0.1, 0, 0.1, 0.2]
  const variacoesMC = [-0.1, -0.05, 0, 0.05, 0.1]

  // Margem de contribuição em R$ = receita líquida − custos variáveis.
  const margemContribuicaoReais = receitaLiquida - custosVariaveis
  const margemContribuicaoPercentual =
    receitaLiquida > 0 ? (margemContribuicaoReais / receitaLiquida) * 100 : 0
  const mcDecimal = margemContribuicaoPercentual / 100

  // PEC = custos fixos ÷ margem de contribuição.
  const pec = useMemo(() => {
    if (mcDecimal > 0 && custosFixos >= 0) return custosFixos / mcDecimal
    return 0
  }, [custosFixos, mcDecimal])

  // PEE = (custos fixos + lucro desejado) ÷ margem de contribuição.
  const pee = useMemo(() => {
    if (mcDecimal > 0) return (custosFixos + lucroDesejado) / mcDecimal
    return 0
  }, [custosFixos, lucroDesejado, mcDecimal])

  // PEF = (custos fixos − depreciação) ÷ margem de contribuição.
  const pef = useMemo(() => {
    if (mcDecimal > 0) return Math.max(0, custosFixos - depreciacao) / mcDecimal
    return 0
  }, [custosFixos, depreciacao, mcDecimal])

  const margemSegurancaReais = receitaLiquida - pec
  const margemSegurancaPercentual =
    receitaLiquida > 0 ? (margemSegurancaReais / receitaLiquida) * 100 : 0

  // Classificação da margem de segurança (mesma régua das telas irmãs).
  const classificar = (p: number): 'verde' | 'ambar' | 'vermelho' =>
    p >= 25 ? 'verde' : p >= 10 ? 'ambar' : 'vermelho'

  const corMargem = classificar(margemSegurancaPercentual)

  // Quantidade no ponto de equilíbrio (unidades) e preço médio.
  const pointUnidades = useMemo(() => {
    if (precoMedioUnitario > 0 && receitaLiquida > 0) {
      return Math.round(pec / precoMedioUnitario)
    }
    return 0
  }, [pec, precoMedioUnitario, receitaLiquida])

  // Base de comparação: PEC x receita (excedente).
  const excedenteContabil = receitaLiquida - pec
  const coberturaPec = pec > 0 ? (receitaLiquida / pec) * 100 : 0

  const loadingOuSemBase = loading && !balancoAtual && !dreAtual

  return (
    <div className="flex flex-col gap-0 min-h-screen print:min-h-0 bg-transparent pb-10">
      <div className="w-full max-w-[1600px] mx-auto px-2 sm:px-4 py-4 animate-fadeIn space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/indicadores')}
              className="h-8 px-2 text-xs gap-1.5"
            >
              Indicadores
            </Button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Scale className="w-4 h-4 text-blue-600" />
                Ponto de Equilíbrio
              </h1>
              <p className="text-[11px] text-slate-500">
                Contábil, econômico e financeiro — com matriz de sensibilidade
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <ControleOrientacaoImpressao />
          </div>
        </div>

        {/* Selo de origem: cadastrado em Empresas ou derivado das fontes */}
        {derivado.origemBalanco === 'derivado' && (
          <Card className="bg-sky-50 border-sky-200 shadow-2xs">
            <CardContent className="p-3 flex items-start gap-2 text-[11.5px] text-sky-900">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <span>
                O exercício {selectedAno} não tem balanço e DRE cadastrados: os valores abaixo foram{' '}
                <strong>derivados dos lançamentos</strong> (mesma regra da DRE Gerencial), dos
                títulos em aberto e do estoque. Cadastre o fechamento em Empresas para o número
                oficial passar a valer.
              </span>
            </CardContent>
          </Card>
        )}

        {/* Sem base para o exercício */}
        {!balancoAtual && !dreAtual ? (
          <Card className="bg-white border-amber-200 shadow-2xs overflow-hidden">
            <CardContent className="p-8 text-center flex flex-col items-center justify-center gap-4">
              {loadingOuSemBase ? (
                <>
                  <div className="w-14 h-14 rounded-2xl bg-slate-50 text-slate-400 flex items-center justify-center border border-slate-200">
                    <Scale className="w-7 h-7" />
                  </div>
                  <p className="text-xs text-slate-500">Carregando demonstrações do exercício…</p>
                </>
              ) : (
                <>
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
                    <AlertCircle className="w-7 h-7" />
                  </div>
                  <div className="max-w-md space-y-1.5">
                    <h3 className="text-base font-bold text-slate-800">
                      Sem base para o exercício {selectedAno}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      A empresa{' '}
                      <span className="font-semibold text-slate-900">
                        {selectedEmpresa?.nome || 'selecionada'}
                      </span>{' '}
                      não tem balanço ou DRE cadastrados em {selectedAno} e também não há
                      lançamentos suficientes para derivá-los. Lance os movimentos do período (ou
                      importe a DRE Gerencial) e os pontos de equilíbrio passam a ser calculados.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap justify-center pt-2">
                    {selectedEmpresaId && (
                      <Button
                        onClick={() => navigate('/gerencial/dre')}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs h-9 shadow-xs"
                      >
                        <PlusCircle className="w-4 h-4 mr-1.5" />
                        Ver a DRE Gerencial do exercício
                      </Button>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            {/* ================= CABEÇALHO DO EXERCÍCIO ================= */}
            <Card className="bg-white border-slate-200 shadow-2xs">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {selectedEmpresa?.nome || minhaEmpresa?.nome || 'Empresa'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {selectedEmpresa?.cnpj ? `CNPJ ${formatCnpj(selectedEmpresa.cnpj)} · ` : ''}
                      Exercício {selectedAno}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10.5px] font-mono">
                    Receita líquida: {formatCurrency(receitaLiquida)}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[10.5px] font-mono ${
                      corMargem === 'verde'
                        ? 'border-emerald-200 text-emerald-700 bg-emerald-50'
                        : corMargem === 'ambar'
                          ? 'border-amber-200 text-amber-700 bg-amber-50'
                          : 'border-rose-200 text-rose-700 bg-rose-50'
                    }`}
                  >
                    Margem de segurança: {formatPercent(margemSegurancaPercentual, 1)}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {/* ================= PARÂMETROS ================= */}
            <Card className="bg-white border-blue-200/80 shadow-2xs overflow-hidden">
              <CardHeader className="p-4 pb-3 bg-gradient-to-r from-blue-50/70 via-slate-50 to-slate-50 border-b border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                  <div>
                    <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                      Parâmetros e Estrutura de Custos ({selectedAno})
                    </CardTitle>
                    <CardDescription className="text-[11px] text-slate-500 mt-0.5">
                      Valores vindos do balanço e da DRE
                      {derivado.origemDre === 'derivado' ? ' (derivados dos lançamentos)' : ''}. O
                      que for alterado aqui vale só nesta tela.
                    </CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetDefaults}
                    className="h-8 text-xs gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar do DRE
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600">
                    Receita Líquida (DRE)
                  </Label>
                  <div className="h-9 flex items-center px-3 rounded-md border border-slate-200 bg-slate-50 font-mono text-xs font-bold text-slate-800">
                    {formatCurrency(receitaLiquida)}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600">
                    Custos Variáveis (CMV)
                  </Label>
                  <Input
                    type="number"
                    value={custosVariaveisEdit}
                    onChange={(e) => {
                      setIsManualOverride(true)
                      setCustosVariaveisEdit(e.target.value)
                    }}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600">Custos Fixos</Label>
                  <Input
                    type="number"
                    value={custosFixosEdit}
                    onChange={(e) => {
                      setIsManualOverride(true)
                      setCustosFixosEdit(e.target.value)
                    }}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600">
                    Depreciação / Amortização
                  </Label>
                  <Input
                    type="number"
                    value={depreciacaoEdit}
                    onChange={(e) => {
                      setIsManualOverride(true)
                      setDepreciacaoEdit(e.target.value)
                    }}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600">Lucro Desejado</Label>
                  <Input
                    type="number"
                    value={lucroDesejadoEdit}
                    onChange={(e) => {
                      setIsManualOverride(true)
                      setLucroDesejadoEdit(e.target.value)
                    }}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </CardContent>
            </Card>

            {/* ================= TRÊS PONTOS DE EQUILÍBRIO ================= */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <Card className="bg-white border-emerald-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    PE Contábil (PEC)
                  </CardTitle>
                  <CardDescription className="text-[10.5px]">
                    Cobre todos os custos fixos
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black font-mono text-emerald-700">
                    {pec > 0 ? formatCurrency(pec) : '—'}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500 space-y-1">
                    <div className="flex justify-between">
                      <span>Custos fixos</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatCurrency(custosFixos)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Margem de contribuição</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatPercent(margemContribuicaoPercentual, 2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Excedente contábil</span>
                      <span
                        className={`font-mono font-semibold ${
                          excedenteContabil >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(excedenteContabil)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-blue-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-blue-600" />
                    PE Econômico (PEE)
                  </CardTitle>
                  <CardDescription className="text-[10.5px]">
                    Fixos + lucro desejado
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black font-mono text-blue-700">
                    {pee > 0 ? formatCurrency(pee) : '—'}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500 space-y-1">
                    <div className="flex justify-between">
                      <span>Lucro desejado</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatCurrency(lucroDesejado)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Meta do sócio</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatCurrency(custosFixos + lucroDesejado)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-amber-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-amber-600" />
                    PE Financeiro (PEF)
                  </CardTitle>
                  <CardDescription className="text-[10.5px]">
                    Cobre saídas de caixa reais
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black font-mono text-amber-700">
                    {pef > 0 ? formatCurrency(pef) : '—'}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500 space-y-1">
                    <div className="flex justify-between">
                      <span>Depreciação</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatCurrency(depreciacao)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Fixos desembolsáveis</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {formatCurrency(Math.max(0, custosFixos - depreciacao))}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* ================= MARGEM DE SEGURANÇA E UNIDADES ================= */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <Card className="bg-white border-slate-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-slate-500" />
                    Margem de Segurança
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div
                    className={`text-2xl font-black font-mono ${
                      corMargem === 'verde'
                        ? 'text-emerald-700'
                        : corMargem === 'ambar'
                          ? 'text-amber-700'
                          : 'text-rose-600'
                    }`}
                  >
                    {formatPercent(margemSegurancaPercentual, 1)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Receita acima do PEC: {formatCurrency(margemSegurancaReais)}
                  </p>
                </CardContent>
              </Card>

              <Card className="bg-white border-slate-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-slate-500" />
                    Base Unidades
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black font-mono text-slate-800">
                    {pointUnidades > 0 ? formatInteger(pointUnidades) : '—'}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Label className="text-[10.5px] text-slate-500">Preço médio</Label>
                    <Input
                      type="number"
                      value={precoMedioEdit}
                      onChange={(e) => setPrecoMedioEdit(e.target.value)}
                      className="h-7 w-24 text-[11px] font-mono"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white border-slate-200 shadow-2xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-slate-500" />
                    Cobertura do PEC
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-black font-mono text-slate-800">
                    {coberturaPec > 0 ? formatPercent(coberturaPec, 1) : '—'}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Receita atual ÷ ponto de equilíbrio contábil
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* ================= GRÁFICO ================= */}
            <Card className="bg-white border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  Receita x Pontos de Equilíbrio
                </CardTitle>
                <CardDescription className="text-[11px]">
                  A barra da receita precisa passar das três para a empresa dar lucro
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { nome: 'Receita Líquida', valor: receitaLiquida, tipo: 'receita' },
                        { nome: 'PEC', valor: pec, tipo: 'pec' },
                        { nome: 'PEE', valor: pee, tipo: 'pee' },
                        { nome: 'PEF', valor: pef, tipo: 'pef' },
                      ]}
                      margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="nome" tick={{ fontSize: 10 }} interval={0} />
                      <YAxis
                        tick={{ fontSize: 9 }}
                        width={95}
                        tickFormatter={(v) => formatCurrency(Number(v))}
                      />
                      <RechartsTooltip
                        formatter={(v: number | string) => formatCurrency(Number(v))}
                      />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="valor" name="R$" radius={[4, 4, 0, 0]}>
                        {[
                          { tipo: 'receita', cor: '#0284c7' },
                          { tipo: 'pec', cor: '#059669' },
                          { tipo: 'pee', cor: '#2563eb' },
                          { tipo: 'pef', cor: '#d97706' },
                        ].map((c) => (
                          <Cell key={c.tipo} fill={c.cor} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* ================= MATRIZ DE SENSIBILIDADE ================= */}
            <Card className="bg-white border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                      <TableProperties className="w-4 h-4 text-blue-600" />
                      Matriz de Sensibilidade — Ponto de Equilíbrio (R$)
                    </CardTitle>
                    <CardDescription className="text-[11px]">
                      Linhas: variação dos custos fixos · Colunas: variação da margem de
                      contribuição
                    </CardDescription>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setExpandDetails((v) => !v)}
                    className="h-7 text-[11px] gap-1"
                  >
                    {expandDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    {expandDetails ? 'Recolher' : 'Como é calculado'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="p-2 text-left font-semibold text-slate-600 whitespace-nowrap">
                        Custos Fixos (linhas)
                      </th>
                      {variacoesMC.map((v) => (
                        <th
                          key={v}
                          className="p-2 text-right font-semibold text-slate-600 whitespace-nowrap"
                        >
                          MC {v > 0 ? '+' : ''}
                          {(v * 100).toFixed(0)}%
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {variacoesFixos.map((vf) => (
                      <tr key={vf} className="border-b border-slate-100 last:border-0">
                        <td className="p-2 font-semibold text-slate-700 whitespace-nowrap">
                          {vf > 0 ? '+' : ''}
                          {(vf * 100).toFixed(0)}%
                        </td>
                        {variacoesMC.map((vm) => {
                          const fixos = custosFixos * (1 + vf)
                          const mc = mcDecimal * (1 + vm)
                          const valor = mc > 0 ? fixos / mc : 0
                          const acimaDaReceita = valor > receitaLiquida
                          return (
                            <td
                              key={vm}
                              className={`p-2 text-right font-mono ${
                                valor <= 0
                                  ? 'text-slate-400'
                                  : acimaDaReceita
                                    ? 'text-rose-600'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {valor > 0 ? formatCurrency(valor) : '—'}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
              {expandDetails && (
                <CardContent className="pt-3">
                  <div className="rounded-lg border bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1.5">
                    <p>
                      <strong>Como a conta é feita:</strong> a receita vem da DRE do exercício; os
                      custos variáveis, do custo das mercadorias/serviços vendidos; os custos fixos,
                      das despesas operacionais mais as financeiras. A margem de contribuição é a
                      receita menos os custos variáveis, e o ponto de equilíbrio é o custo fixo
                      dividido por essa margem.
                    </p>
                    <p>
                      <strong>Quando aparece “—”:</strong> se a margem de contribuição for zero ou
                      negativa, não existe faturamento que cubra o custo fixo — dividir por margem
                      negativa daria um número sem significado, então o indicador fica indefinido em
                      vez de mostrar um valor falso.
                    </p>
                    <p>
                      <strong>PEE e PEF:</strong> o econômico soma o lucro desejado ao custo fixo
                      (quanto faturar para ganhar o que se pretende); o financeiro desconta a
                      depreciação (quanto faturar para cobrir só o que sai do caixa).
                    </p>
                    {derivado.origemDre === 'derivado' && (
                      <p>
                        <strong>Origem deste exercício:</strong> não havia DRE cadastrada; os
                        valores foram derivados dos lançamentos pela mesma regra da DRE Gerencial.
                      </p>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>

            {/* ================= CENÁRIOS ================= */}
            <Card className="bg-white border-slate-200 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  Cenários de Resultado
                </CardTitle>
                <CardDescription className="text-[11px]">
                  Resultado da receita atual em relação a cada ponto de equilíbrio
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { rotulo: 'Frente ao PEC', valor: receitaLiquida - pec, cor: 'emerald' },
                  { rotulo: 'Frente ao PEE', valor: receitaLiquida - pee, cor: 'blue' },
                  { rotulo: 'Frente ao PEF', valor: receitaLiquida - pef, cor: 'amber' },
                ].map((c) => {
                  const positivo = c.valor >= 0
                  return (
                    <div
                      key={c.rotulo}
                      className={`rounded-xl border p-3 ${
                        positivo
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-rose-200 bg-rose-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600">{c.rotulo}</span>
                        {positivo ? (
                          <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <ArrowDownRight className="w-4 h-4 text-rose-600" />
                        )}
                      </div>
                      <div
                        className={`mt-1 text-lg font-black font-mono ${
                          positivo ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(c.valor)}
                      </div>
                      <p className="text-[10.5px] text-slate-500 mt-0.5">
                        {positivo ? 'Receita cobre este ponto' : 'Receita abaixo deste ponto'}
                      </p>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  )
}
