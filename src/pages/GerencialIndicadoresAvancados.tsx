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
} from 'lucide-react'
import { gerarListaMeses } from '@/lib/dreGerencialTypes'
import { calcularAnaliseRentabilidade } from '@/lib/analiseRentabilidadeCalculo'
import {
  derivarBalancoDoAno,
  derivarDreDoAno,
  type OrigemDemonstrativo,
} from '@/lib/fechamentoExercicio'
import { estoqueService, notasEntradaService } from '@/services/gestaoFinanceiraService'
import { titulosService } from '@/services/titulosService'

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
  const [estoquesAnterior, setEstoquesAnterior] = useState<number | null>(null)
  // Compras reais do período (notas de entrada), quando existirem: é o
  // denominador correto do PMP e é o que faltava para o ciclo não sair torto.
  const [comprasPeriodo, setComprasPeriodo] = useState<number | null>(null)
  // De onde vieram o balanço, o DRE e as compras — exibido na tela.
  const [origemBalanco, setOrigemBalanco] = useState<OrigemDemonstrativo | null>(null)
  const [origemDre, setOrigemDre] = useState<OrigemDemonstrativo | null>(null)
  const [detalheDerivacao, setDetalheDerivacao] = useState<string>('')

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

      // ============ Fontes operacionais ============
      // Quando não há balanço/DRE cadastrados do ano, o exercício é fechado a
      // partir do que o sistema já tem: lançamentos (DRE Gerencial), títulos,
      // estoque e notas de entrada (compras reais). Sem isso o ano em curso
      // aparecia em branco.
      setEstoquesAnterior(null)
      setComprasPeriodo(null)
      setDetalheDerivacao('')

      if (empresaIdAlvo) {
        const idsDaEmpresa = [empresaIdAlvo]

        // Balanço do exercício anterior: estoque inicial do PMP.
        try {
          const listaBalanco = await balancosService.getByEmpresa(empresaIdAlvo)
          const anterior = listaBalanco
            .filter((b) => Number(b.ano) === Number(anoInicial) - 1)
            .sort((a, b) => Number(b.mes ?? 12) - Number(a.mes ?? 12))
          setEstoquesAnterior(anterior.length ? Number(anterior[0].estoques) || 0 : null)
        } catch {
          setEstoquesAnterior(null)
        }

        // Se o balanço e a DRE cadastrados existem, eles mandam. As fontes
        // operacionais só entram quando falta um deles.
        if (balancoItem && dreItem) {
          // Compras reais ainda interessam ao PMP (denominador correto).
          try {
            const notas = await notasEntradaService.listar(idsDaEmpresa)
            const comprasNotas = notas
              .filter((n) => String(n.data_emissao || '').slice(0, 4) === String(anoInicial))
              .reduce((s, n) => s + (Number(n.valor_produtos) || 0), 0)
            setComprasPeriodo(comprasNotas > 0 ? Number(comprasNotas.toFixed(2)) : null)
          } catch {
            setComprasPeriodo(null)
          }
          setBalanco(balancoItem)
          setOrigemBalanco('manual')
          setDre(dreItem)
          setOrigemDre('manual')
          return
        }

        const [lancs, contas, planos] = await Promise.all([
          lancamentosService.getAll({ empresaId: empresaIdAlvo }).catch(() => []),
          contasService.getAll({ empresaId: empresaIdAlvo }).catch(() => []),
          planoContasService.getAll({ empresaId: empresaIdAlvo }).catch(() => []),
        ])

        // Estoque final (quantidade × custo) e compras reais do período.
        let estoqueFinal: number | null = null
        let comprasCalculadas: number | null = null
        try {
          const [produtos, movimentos, notas] = await Promise.all([
            estoqueService.listarProdutos(idsDaEmpresa).catch(() => []),
            estoqueService.listarMovimentos(idsDaEmpresa).catch(() => []),
            notasEntradaService.listar(idsDaEmpresa).catch(() => []),
          ])
          const saldos = estoqueService.calcularSaldos(produtos, movimentos)
          const totalEstoque = saldos.reduce((s, p) => s + (Number(p.valorEstoque) || 0), 0)
          estoqueFinal = totalEstoque > 0 ? Number(totalEstoque.toFixed(2)) : null

          const comprasNotas = notas
            .filter((n) => String(n.data_emissao || '').slice(0, 4) === String(anoInicial))
            .reduce((s, n) => s + (Number(n.valor_produtos) || 0), 0)
          comprasCalculadas = comprasNotas > 0 ? Number(comprasNotas.toFixed(2)) : null
        } catch {
          estoqueFinal = null
          comprasCalculadas = null
        }

        // Títulos em aberto entram no balanço derivado.
        let titulosReceber: Array<{ valor: number; baixado: number }> = []
        let titulosPagar: Array<{ valor: number; baixado: number }> = []
        try {
          const [receber, pagar] = await Promise.all([
            titulosService.listarTodos('receber', idsDaEmpresa).catch(() => []),
            titulosService.listarTodos('pagar', idsDaEmpresa).catch(() => []),
          ])
          titulosReceber = receber.map((t) => ({ valor: Number(t.valor) || 0, baixado: 0 }))
          titulosPagar = pagar.map((t) => ({ valor: Number(t.valor) || 0, baixado: 0 }))
        } catch {
          titulosReceber = []
          titulosPagar = []
        }

        // Balanço derivado, usado só quando não existe balanço cadastrado.
        let balancoFinal: BalancoRecord | null = balancoItem
        if (!balancoItem) {
          const derivado = derivarBalancoDoAno({
            lancamentos: lancs,
            contas,
            planoContas: planos,
            ano: anoInicial,
            valorEstoqueFinal: estoqueFinal,
            titulosReceber,
            titulosPagar,
          })
          balancoFinal = {
            ...(derivado.balanco as BalancoRecord),
            id: `derivado-${anoInicial}`,
            empresa: empresaIdAlvo,
          }
        }

        // DRE derivada, usada só quando não existe DRE cadastrada do ano.
        let dreFinal: DreRecord | null = dreItem
        if (!dreItem) {
          const d = derivarDreDoAno({
            lancamentos: lancs,
            contas,
            planoContas: planos,
            ano: anoInicial,
          })
          dreFinal = {
            ...(d.dre as DreRecord),
            id: `derivado-${anoInicial}`,
            empresa: empresaIdAlvo,
          }
          setDetalheDerivacao(
            d.naoClassificados > 0
              ? `DRE derivada de ${d.lancamentos} lançamento(s); R$ ${d.naoClassificados.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} em contas sem classificação na DRE Gerencial.`
              : `DRE derivada de ${d.lancamentos} lançamento(s) do exercício.`,
          )
        }

        setBalanco(balancoFinal)
        setOrigemBalanco(balancoItem ? 'manual' : balancoFinal ? 'derivado' : null)
        setDre(dreFinal)
        setOrigemDre(dreItem ? 'manual' : dreFinal ? 'derivado' : null)
        setComprasPeriodo(comprasCalculadas)
        return
      }

      // ============ Grupo / consolidado ============
      setBalanco(balancoItem)
      setOrigemBalanco(balancoItem ? 'manual' : null)
      setDre(dreItem)
      setOrigemDre(dreItem ? 'manual' : null)
      setComprasPeriodo(null)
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
      comprasPeriodo,
    })
  }, [balanco, dre, custoCapitalWacc, selectedEmpresa, estoquesAnterior, comprasPeriodo])

  const handleExportarExcel = () => {
    exportarIndicadoresAvancadosExcel(resultado, selectedEmpresa, anoInicial)
    toast({
      title: 'Planilha exportada com sucesso',
      description: 'O arquivo Excel foi gerado com os indicadores avançados.',
    })
  }

  const handleExportarCsv = () => {
    exportarIndicadoresAvancadosCsv(resultado, selectedEmpresa, anoInicial)
    toast({
      title: 'CSV exportado',
      description: 'O arquivo CSV foi gerado com os indicadores avançados.',
    })
  }

  const handleImprimir = () => {
    window.print()
  }

  return (
    <div className="flex flex-col gap-0 min-h-screen print:min-h-0 bg-transparent pb-10">
      <div className="w-full max-w-[1600px] mx-auto px-2 sm:px-4 py-4 animate-fadeIn space-y-4">
        {loading && (
          <div className="text-center text-xs text-slate-500 py-2">Carregando indicadores…</div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/gerencial/indicadores')}
              className="h-8 px-2 text-xs gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Indicadores
            </Button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600" />
                Indicadores Econômicos Avançados
              </h1>
              <p className="text-[11px] text-slate-500">
                EVA, DuPont, Ciclo de Conversão de Caixa e Cobertura de Juros
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <Select value={String(anoInicial)} onValueChange={(v) => setAnoInicial(Number(v))}>
                <SelectTrigger className="h-8 w-24 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(anosDisponiveis || [anoInicial, anoInicial - 1]).map((ano) => (
                    <SelectItem key={ano} value={String(ano)} className="text-xs">
                      {ano}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportarExcel}
              className="h-8 px-2.5 text-xs gap-1.5"
              title="Exportar Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Excel</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportarCsv}
              className="h-8 px-2.5 text-xs gap-1.5"
              title="Exportar CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">CSV</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={handleImprimir}
              className="h-8 px-2.5 text-xs gap-1.5"
              title="Imprimir Relatório A4"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">PDF/A4</span>
            </Button>

            <ControleOrientacaoImpressao />
          </div>
        </div>

        {/* Banner de Impressão A4 */}
        <div className="hidden print:block mb-6 border-b-2 border-slate-900 pb-4">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-xl font-bold text-slate-900 uppercase tracking-tight">
                Indicadores Econômicos Avançados — Relatório Executivo
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Empresa: <strong>{nomeEntidade}</strong> | Exercício: <strong>{anoInicial}</strong>
              </p>
            </div>
            <BorlimLogo size="sm" variant="dark" />
          </div>
        </div>

        {/* Origem dos demonstrativos: cadastrado ou derivado das fontes */}
        {resultado.resumo.temDados && (origemBalanco || origemDre) && (
          <Card className="bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 shadow-sm">
            <CardContent className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 text-[11.5px] text-sky-900 dark:text-sky-200">
              <Info className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                <strong>Balanço:</strong>{' '}
                {origemBalanco === 'manual'
                  ? 'cadastrado no sistema'
                  : 'derivado dos lançamentos e do Financeiro'}
                {' · '}
                <strong>DRE:</strong>{' '}
                {origemDre === 'manual' ? 'cadastrada no sistema' : 'derivada da DRE Gerencial'}
                {comprasPeriodo
                  ? ` · Compras do PMP: ${comprasPeriodo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em notas de entrada`
                  : ''}
                {detalheDerivacao ? ` — ${detalheDerivacao}` : ''}
              </span>
            </CardContent>
          </Card>
        )}

        {/* Alerta de ausência de base */}
        {!resultado.resumo.temDados && (
          <Card className="bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <div className="text-xs sm:text-sm">
                <strong>Sem base para o exercício {anoInicial}:</strong> não há balanço ou DRE
                cadastrados nem lançamentos suficientes para derivá-los. Lance os movimentos do
                período (ou importe a DRE Gerencial) e os indicadores passam a ser calculados.
              </div>
            </CardContent>
          </Card>
        )}

        {/* Barra de Premissas Ajustáveis para EVA e WACC */}
        <Card className="bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs print:hidden">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-500 shrink-0" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Premissas de Custo de Capital:
              </span>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <label htmlFor="input-wacc" className="text-xs text-slate-500 font-medium">
                  WACC (Custo de Capital):
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="input-wacc"
                    type="number"
                    step="0.5"
                    min="1"
                    max="50"
                    value={custoCapitalWacc}
                    onChange={(e) => setCustoCapitalWacc(Number(e.target.value) || 0)}
                    className="w-16 h-8 text-xs font-mono font-bold text-right rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2"
                  />
                  <span className="text-xs text-slate-400">% a.a.</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="input-ir" className="text-xs text-slate-500 font-medium">
                  IR/CSLL Efetivo:
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="input-ir"
                    type="number"
                    step="1"
                    min="0"
                    max="40"
                    value={aliquotaIrEfetiva}
                    onChange={(e) => setAliquotaIrEfetiva(Number(e.target.value) || 0)}
                    className="w-16 h-8 text-xs font-mono font-bold text-right rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2"
                  />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>
              <p className="basis-full text-[10.5px] text-slate-400 leading-snug">
                O NOPAT do EVA usa a alíquota do regime tributário cadastrado para a empresa (
                {selectedEmpresa?.forma_tributacao || 'não informado'}); o campo acima é referência.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* BLOCO 1: CARD EVA® — ECONOMIC VALUE ADDED */}
        <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-md overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-emerald-900/10 via-emerald-500/5 to-transparent pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-emerald-600 text-white font-mono text-[10px]">EVA</Badge>
                  <CardTitle className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    Valor Econômico Agregado (EVA)
                  </CardTitle>
                </div>
                <CardDescription className="text-xs text-slate-500 mt-1">
                  EVA = NOPAT − (Capital Investido × WACC)
                </CardDescription>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  EVA do Exercício
                </span>
                <span
                  className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${
                    resultado.eva.eva >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatMoeda(resultado.eva.eva)}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Margem EVA: {formatPercent(resultado.eva.margemEva)}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">NOPAT</span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatMoeda(resultado.eva.nopat)}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">EBIT × (1 − alíquota do regime)</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Capital Investido
                </span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatMoeda(resultado.eva.capitalInvestido)}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">PL + dívida onerosa total</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Custo do Capital
                </span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatMoeda(resultado.eva.custoCapital)}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Capital × {formatNumero(custoCapitalWacc, 2)}% a.a.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* BLOCO 2: DUPONT */}
        <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-md">
          <CardHeader className="bg-gradient-to-r from-blue-900/10 via-sky-500/5 to-transparent pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-blue-600 text-white font-mono text-[10px]">DUPONT</Badge>
                  <CardTitle className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    Decomposição do ROE (DuPont)
                  </CardTitle>
                </div>
                <CardDescription className="text-xs text-slate-500 mt-1">
                  ROE = Margem Líquida × Giro do Ativo × Alavancagem Financeira
                </CardDescription>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">ROE</span>
                <span
                  className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${
                    (resultado.dupont.roe ?? 0) >= 0 ? 'text-blue-600' : 'text-red-600'
                  }`}
                >
                  {formatPercent(resultado.dupont.roe)}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  ROA: {formatPercent(resultado.dupont.roa)}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Margem Líquida
                </span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatPercent(resultado.dupont.margemLiquida)}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Lucro Líquido / Receita Líquida</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Giro do Ativo
                </span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {resultado.dupont.giroAtivo !== null
                    ? `${formatNumero(resultado.dupont.giroAtivo)}x`
                    : '—'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Receita Líquida / Ativo Total</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">Alavancagem</span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {resultado.dupont.alavancagemFinanceira !== null
                    ? `${formatNumero(resultado.dupont.alavancagemFinanceira)}x`
                    : '—'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Ativo Total / Patrimônio Líquido</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* BLOCO 3: CICLO DE CONVERSÃO DE CAIXA (CCC / PME / PMR / PMP) */}
        <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-md">
          <CardHeader className="bg-gradient-to-r from-purple-900/10 via-indigo-500/5 to-transparent pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-purple-600 text-white font-mono text-[10px]">CCC</Badge>
                  <CardTitle className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    Ciclo de Conversão de Caixa (Base Comercial: 360 dias)
                  </CardTitle>
                </div>
                <CardDescription className="text-xs text-slate-500 mt-1">
                  CCC = PME (Estoques) + PMR (Recebimento) - PMP (Pagamento a Fornecedores).
                </CardDescription>
              </div>

              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Ciclo de Caixa (CCC)
                </span>
                <span className="text-2xl sm:text-3xl font-black font-mono text-purple-600 dark:text-purple-400 tracking-tight">
                  {resultado.ciclo.cicloConversaoCaixa !== null
                    ? `${Math.round(resultado.ciclo.cicloConversaoCaixa)} dias`
                    : '—'}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  Ciclo Operacional:{' '}
                  {resultado.ciclo.cicloOperacional !== null
                    ? `${Math.round(resultado.ciclo.cicloOperacional)} dias`
                    : '—'}
                </span>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  PME (Prazo Médio de Estoque)
                </span>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono">
                    {resultado.ciclo.pme !== null ? `${Math.round(resultado.ciclo.pme)} dias` : '—'}
                  </span>
                  <Clock className="w-4 h-4 text-purple-500" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">(Estoques / CMV) × 360</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  PMR (Recebimento de Vendas)
                </span>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono">
                    {resultado.ciclo.pmr !== null ? `${Math.round(resultado.ciclo.pmr)} dias` : '—'}
                  </span>
                  <Clock className="w-4 h-4 text-sky-500" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  (Contas a Receber / Receita) × 360
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  PMP (Pagamento a Fornecedores)
                </span>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono">
                    {resultado.ciclo.pmp !== null ? `${Math.round(resultado.ciclo.pmp)} dias` : '—'}
                  </span>
                  <Clock className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  (Fornecedores / Compras) × 360
                  <span className="block text-slate-400">
                    {resultado.ciclo.origemCompras === 'notas_entrada'
                      ? 'Compras reais (notas de entrada)'
                      : resultado.ciclo.origemCompras === 'variacao_estoques'
                        ? 'Compras pela variação de estoques'
                        : 'Compras aproximadas pelo CMV'}
                  </span>
                </p>
              </div>
            </div>

            {resultado.ciclo.pmpAproximado && (
              <div className="bg-amber-50/60 dark:bg-amber-950/20 p-3 rounded-xl border border-amber-200 dark:border-amber-800/50 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {resultado.ciclo.origemCompras === 'cmv'
                    ? `O PMP usou o CMV como aproximação de compras: não há nota de entrada lançada no exercício e não há balanço de ${anoInicial - 1} para usar a variação de estoques.`
                    : `O PMP foi derivado da variação de estoques (balanço de ${anoInicial - 1}). Para o prazo exato, lance as notas de entrada do período — elas passam a ser a fonte do cálculo.`}
                </span>
              </div>
            )}

            {resultado.ciclo.avisos.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                {resultado.ciclo.avisos.map((aviso, i) => (
                  <p key={i}>• {aviso}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* BLOCO 4: COBERTURA DE JUROS */}
        <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-md">
          <CardHeader className="bg-gradient-to-r from-amber-900/10 via-orange-500/5 to-transparent pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-amber-600 text-white font-mono text-[10px]">ICJ</Badge>
                  <CardTitle className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    Índice de Cobertura de Juros (EBIT / Despesas Financeiras)
                  </CardTitle>
                </div>
                <CardDescription className="text-xs text-slate-500 mt-1">
                  {DESCRICAO_CLASSIFICACAO_COBERTURA[resultado.cobertura.classificacao]}
                </CardDescription>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Cobertura
                </span>
                <span className="text-2xl sm:text-3xl font-black font-mono text-amber-600 tracking-tight">
                  {resultado.cobertura.cobertura !== null
                    ? `${formatNumero(resultado.cobertura.cobertura)}x`
                    : '—'}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  {ROTULO_CLASSIFICACAO_COBERTURA[resultado.cobertura.classificacao]}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">EBIT</span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatMoeda(resultado.cobertura.ebit)}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Despesas Financeiras
                </span>
                <div className="text-xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
                  {formatMoeda(resultado.cobertura.despesasFinanceiras)}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <DocumentPrintFooter />
      </div>
    </div>
  )
}
