import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtime } from '@/hooks/use-realtime'
import {
  calcularPrecoKmLista,
  mapearRegime,
  PARAMETROS_TRIBUTARIOS_PADRAO,
  REGIMES_ROTULOS,
  type ParametrosTransporte,
  type ParametrosTributarios,
  type RegimeApuracao,
  type VeiculoTransporte,
} from '@/lib/formacaoPrecoTransportesCalculo'
import {
  formacaoPrecoTransportesService,
  type ParametrosTransporteRecord,
  type SimulacaoTransporteRecord,
} from '@/services/formacaoPrecoTransportesService'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip as TooltipUi,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { InputValorBrl } from '@/components/ui/input-valor-brl'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import DialogVeiculoTransporte from '@/components/formacaoPrecoTransportes/DialogVeiculoTransporte'
import GraficoDecomposicaoPrecoKm from '@/components/formacaoPrecoTransportes/GraficoDecomposicaoPrecoKm'
import GraficoComparativoPrecoKm from '@/components/formacaoPrecoTransportes/GraficoComparativoPrecoKm'
import ModalPdfFormacaoPrecoTransportes from '@/components/formacaoPrecoTransportes/ModalPdfFormacaoPrecoTransportes'
import type { ResultadoCalculoVeiculo } from '@/lib/formacaoPrecoTransportesCalculo'
import {
  FileDown,
  Info,
  Pencil,
  Plus,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
} from 'lucide-react'

const fmtBrl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtBrlKm = (v: number) => fmtBrl(v) + '/km'
const fmtNum = (v: number, casas = 2) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })
const SEM_DADO = '—'

function corMargem(margemPct: number): { label: string; cls: string } {
  if (margemPct >= 15) return { label: 'Saudável', cls: 'bg-emerald-100 text-emerald-800' }
  if (margemPct >= 8) return { label: 'Atenção', cls: 'bg-amber-100 text-amber-800' }
  return { label: 'Crítico', cls: 'bg-red-100 text-red-800' }
}

export default function FormacaoPrecoTransportes() {
  const { toast } = useToast()
  const { selectedEmpresaId, selectedEmpresa } = useFilter()

  const [veiculos, setVeiculos] = useState<VeiculoTransporte[]>([])
  const [paramRec, setParamRec] = useState<ParametrosTransporteRecord | null>(null)
  const [simRec, setSimRec] = useState<SimulacaoTransporteRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [veiculoEdit, setVeiculoEdit] = useState<VeiculoTransporte | null>(null)
  const [pdfOpen, setPdfOpen] = useState(false)

  const regime = useMemo(
    () => mapearRegime(selectedEmpresa?.forma_tributacao),
    [selectedEmpresa?.forma_tributacao],
  )

  // Parâmetros de cálculo: armazenados por empresa com fallback para os padrão do regime
  const paramCalculo: ParametrosTransporte = useMemo(() => {
    const padraoRegime = regime
      ? PARAMETROS_TRIBUTARIOS_PADRAO[regime]
      : PARAMETROS_TRIBUTARIOS_PADRAO.lucro_presumido
    const base: ParametrosTributarios = paramRec
      ? {
          simples_aliquota_efetiva:
            Number(paramRec.simples_aliquota_efetiva) || padraoRegime.simples_aliquota_efetiva,
          icms_debito: Number(paramRec.icms_debito) || padraoRegime.icms_debito,
          icms_credito: Number(paramRec.icms_credito) || padraoRegime.icms_credito,
          pis_cofins_presumido:
            Number(paramRec.pis_cofins_presumido) || padraoRegime.pis_cofins_presumido,
          pis_cofins_real: Number(paramRec.pis_cofins_real) || padraoRegime.pis_cofins_real,
          irpj_csll: Number(paramRec.irpj_csll) || padraoRegime.irpj_csll,
          taxa_juros_mensal: Number(paramRec.taxa_juros_mensal) || padraoRegime.taxa_juros_mensal,
        }
      : { ...padraoRegime }
    return {
      regime,
      parametros: base,
      percentual_margem: Number(paramRec?.percentual_margem) || PARAMETROS_PADRAO_MARGEM,
      prazo_recebimento_dias: Number(paramRec?.prazo_recebimento_dias) || PARAMETROS_PADRAO_PRAZO,
    }
  }, [paramRec, regime])

  const [margemInput, setMargemInput] = useState<string>('')
  const [prazoInput, setPrazoInput] = useState<string>('')
  const [taxaInput, setTaxaInput] = useState<string>('')
  const [aliquotasInput, setAliquotasInput] = useState<Record<string, string>>({})

  // Sincroniza os inputs locais quando os parâmetros carregados mudam
  useEffect(() => {
    setMargemInput(String(paramCalculo.percentual_margem || ''))
    setPrazoInput(String(paramCalculo.prazo_recebimento_dias || ''))
    setTaxaInput(String(paramCalculo.parametros.taxa_juros_mensal || ''))
    setAliquotasInput({
      simples_aliquota_efetiva: String(paramCalculo.parametros.simples_aliquota_efetiva || ''),
      icms_debito: String(paramCalculo.parametros.icms_debito || ''),
      icms_credito: String(paramCalculo.parametros.icms_credito || ''),
      pis_cofins_presumido: String(paramCalculo.parametros.pis_cofins_presumido || ''),
      pis_cofins_real: String(paramCalculo.parametros.pis_cofins_real || ''),
      irpj_csll: String(paramCalculo.parametros.irpj_csll || ''),
    })
  }, [paramCalculo])

  const carregarDados = useCallback(async () => {
    if (!selectedEmpresaId) {
      setVeiculos([])
      setParamRec(null)
      setSimRec(null)
      setLoading(false)
      return
    }
    try {
      setLoading(true)
      const [lista, param, sim] = await Promise.all([
        formacaoPrecoTransportesService.listarVeiculos(selectedEmpresaId),
        formacaoPrecoTransportesService.getParametros(selectedEmpresaId).catch(() => null),
        formacaoPrecoTransportesService.getSimulacao(selectedEmpresaId).catch(() => null),
      ])
      setVeiculos(lista)
      setParamRec(param)
      setSimRec(sim)
    } catch (err) {
      console.error('Erro ao carregar dados de Formação de Preço - Transportes:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar os veículos e parâmetros.',
      })
    } finally {
      setLoading(false)
    }
  }, [selectedEmpresaId, toast])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  useRealtime('veiculos_transporte', () => carregarDados())
  useRealtime('formacao_transporte_parametros', () => carregarDados())

  const resultados = useMemo(
    () => calcularPrecoKmLista(veiculos, paramCalculo),
    [veiculos, paramCalculo],
  )
  const veiculoSimulado = useMemo(
    () =>
      resultados.find((r) => r.veiculo.id === simRec?.veiculo_selecionado) || resultados[0] || null,
    [resultados, simRec?.veiculo_selecionado],
  )

  // Comparativo: mais barato e mais caro entre os veículos cadastrados
  const { maisBarato, maisCaro } = useMemo(() => {
    const validos = resultados.filter((r) => r.precoKm > 0)
    if (validos.length === 0) return { maisBarato: null, maisCaro: null }
    const ordenados = [...validos].sort((a, b) => a.precoKm - b.precoKm)
    return { maisBarato: ordenados[0], maisCaro: ordenados[ordenados.length - 1] }
  }, [resultados])

  const persistirParametros = async (dados: Partial<ParametrosTransporteRecord>) => {
    if (!selectedEmpresaId) return
    setSaving(true)
    try {
      const salvo = await formacaoPrecoTransportesService.salvarParametros(
        selectedEmpresaId,
        dados,
        paramRec?.id,
      )
      setParamRec(salvo)
    } catch (err) {
      console.error('Erro ao salvar parâmetros:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Não foi possível salvar os parâmetros de cálculo.',
      })
    } finally {
      setSaving(false)
    }
  }

  const persistirSimulacao = async (veiculoId?: string) => {
    if (!selectedEmpresaId) return
    try {
      const salvo = await formacaoPrecoTransportesService.salvarSimulacao(
        selectedEmpresaId,
        {
          veiculo_selecionado: veiculoId ?? simRec?.veiculo_selecionado ?? '',
          percentual_margem: paramCalculo.percentual_margem,
          prazo_recebimento_dias: paramCalculo.prazo_recebimento_dias,
        },
        simRec?.id,
      )
      setSimRec(salvo)
    } catch (err) {
      console.error('Erro ao salvar simulação:', err)
    }
  }

  const handleSalvarVeiculo = async (dados: VeiculoTransporte) => {
    if (!selectedEmpresaId) return
    try {
      if (dados.id) {
        await formacaoPrecoTransportesService.atualizarVeiculo(dados.id, dados)
      } else {
        await formacaoPrecoTransportesService.criarVeiculo(selectedEmpresaId, dados)
      }
      toast({ title: 'Veículo salvo', description: `Placa ${dados.placa} atualizado com sucesso.` })
      setDialogOpen(false)
      setVeiculoEdit(null)
      carregarDados()
    } catch (err) {
      console.error('Erro ao salvar veículo:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar veículo',
        description: 'Verifique os dados e tente novamente.',
      })
    }
  }

  const handleExcluirVeiculo = async (id: string, placa: string) => {
    try {
      await formacaoPrecoTransportesService.excluirVeiculo(id)
      toast({ title: 'Veículo excluído', description: `Placa ${placa} removida.` })
      carregarDados()
    } catch (err) {
      console.error('Erro ao excluir veículo:', err)
      toast({ variant: 'destructive', title: 'Erro ao excluir veículo' })
    }
  }

  if (!selectedEmpresaId) {
    return (
      <div className="container mx-auto p-6">
        <HeaderTela onExportarPdf={() => setPdfOpen(true)} exportarDesabilitado />
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Truck className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Selecione uma empresa no seletor do cabeçalho para calcular o preço do quilômetro dos
              veículos.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto space-y-4 p-6">
      <HeaderTela
        regime={regime}
        onExportarPdf={() => setPdfOpen(true)}
        exportarDesabilitado={loading || !veiculoSimulado}
      />

      {/* Aviso sem regime */}
      {!regime && (
        <Card className="border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950">
          <CardContent className="flex items-start gap-3 py-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="text-sm">
              <p className="font-medium">Regime de apuração não identificado</p>
              <p className="text-muted-foreground">
                A empresa ativa não tem a forma de tributação cadastrada. Os impostos não estão
                sendo calculados — cadastre a forma de tributação da empresa ou informe as alíquotas
                manualmente na aba Parâmetros.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="simulador">
        <TabsList>
          <TabsTrigger value="simulador">Simulador</TabsTrigger>
          <TabsTrigger value="veiculos">Veículos ({veiculos.length})</TabsTrigger>
          <TabsTrigger value="parametros">Parâmetros</TabsTrigger>
        </TabsList>

        {/* ---------------- Simulador ---------------- */}
        <TabsContent value="simulador" className="space-y-4">
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : veiculos.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <Truck className="h-10 w-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Nenhum veículo cadastrado. Cadastre o primeiro veículo na aba “Veículos” para
                  calcular o preço do quilômetro.
                </p>
                <Button
                  onClick={() => {
                    setVeiculoEdit(null)
                    setDialogOpen(true)
                  }}
                >
                  <Plus className="h-4 w-4" /> Cadastrar veículo
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-3">
                {/* Hidrômetro de margem */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">
                      Margem do veículo simulado
                    </CardTitle>
                    <CardDescription>{veiculoSimulado?.veiculo.placa || SEM_DADO}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-3xl font-bold">
                        {veiculoSimulado ? `${fmtNum(veiculoSimulado.margemPct, 1)}%` : SEM_DADO}
                      </span>
                      <Badge className={corMargem(veiculoSimulado?.margemPct ?? 0).cls}>
                        {corMargem(veiculoSimulado?.margemPct ?? 0).label}
                      </Badge>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{
                          width: `${Math.min(Math.max(veiculoSimulado?.margemPct ?? 0, 0), 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Preço do km:{' '}
                      <span className="font-semibold text-foreground">
                        {veiculoSimulado ? fmtBrlKm(veiculoSimulado.precoKm) : SEM_DADO}
                      </span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {maisBarato && (
                        <Badge className="gap-1 bg-emerald-100 text-emerald-800">
                          <TrendingDown className="h-3 w-3" aria-hidden="true" />
                          Mais barato: {maisBarato.veiculo.placa} ({fmtBrlKm(maisBarato.precoKm)})
                        </Badge>
                      )}
                      {maisCaro && maisCaro.veiculo.id !== maisBarato?.veiculo.id && (
                        <Badge className="gap-1 bg-red-100 text-red-800">
                          <TrendingUp className="h-3 w-3" aria-hidden="true" />
                          Mais caro: {maisCaro.veiculo.placa} ({fmtBrlKm(maisCaro.precoKm)})
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Seletor de veículo simulado + parâmetros rápidos */}
                <Card className="lg:col-span-2">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">Parâmetros da simulação</CardTitle>
                    <CardDescription>
                      Margem de lucro, prazo de recebimento do frete e taxa de juros mensal.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="grid gap-1.5">
                        <Label htmlFor="sim-margem" className="text-xs text-muted-foreground">
                          Margem de lucro (%)
                        </Label>
                        <InputValorBrl
                          id="sim-margem"
                          value={parseNumeroBrl(margemInput)}
                          onValueChange={(v) => setMargemInput(v === undefined ? '' : String(v))}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="sim-prazo" className="text-xs text-muted-foreground">
                          Prazo de recebimento (dias)
                        </Label>
                        <InputValorBrl
                          id="sim-prazo"
                          value={parseNumeroBrl(prazoInput)}
                          onValueChange={(v) => setPrazoInput(v === undefined ? '' : String(v))}
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="sim-taxa" className="text-xs text-muted-foreground">
                          Taxa de juros mensal (%)
                        </Label>
                        <InputValorBrl
                          id="sim-taxa"
                          value={parseNumeroBrl(taxaInput)}
                          onValueChange={(v) => setTaxaInput(v === undefined ? '' : String(v))}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        onClick={async () => {
                          await persistirParametros({
                            percentual_margem: Number(parseNumeroBrl(margemInput) ?? 0),
                            prazo_recebimento_dias: Number(parseNumeroBrl(prazoInput) ?? 0),
                            taxa_juros_mensal: Number(parseNumeroBrl(taxaInput) ?? 0),
                          })
                          await persistirSimulacao()
                          toast({
                            title: 'Simulação salva',
                            description: 'Parâmetros persistidos para esta empresa.',
                          })
                        }}
                        disabled={saving}
                      >
                        <Save className="h-4 w-4" /> Salvar simulação
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        Custo financeiro do prazo:{' '}
                        <span className="font-medium text-foreground">
                          {veiculoSimulado
                            ? fmtBrlKm(veiculoSimulado.custoFinanceiroPrazoKm)
                            : SEM_DADO}
                        </span>
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Comparativo do preço do km entre veículos (ranking) */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Comparativo do preço do km entre veículos
                  </CardTitle>
                  <CardDescription>
                    Preço final do quilômetro de todos os veículos cadastrados, do mais barato ao
                    mais caro. Recalcula ao trocar a empresa no seletor.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoComparativoPrecoKm resultados={resultados} />
                </CardContent>
              </Card>

              {/* Gráfico de decomposição */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Decomposição do preço do km por veículo
                  </CardTitle>
                  <CardDescription>
                    Custo fixo, custo variável, custo financeiro do prazo, impostos e margem
                    (R$/km).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GraficoDecomposicaoPrecoKm resultados={resultados} />
                </CardContent>
              </Card>

              {/* Tabela comparativa */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Comparativo entre veículos</CardTitle>
                  <CardDescription>
                    Preço do quilômetro de cada veículo com a decomposição completa.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <TabelaComparativa
                    resultados={resultados}
                    maisBarato={maisBarato}
                    maisCaro={maisCaro}
                    veiculoSelecionadoId={veiculoSimulado?.veiculo.id}
                    onSelect={(id) => persistirSimulacao(id)}
                    onEditar={(v) => {
                      setVeiculoEdit(v)
                      setDialogOpen(true)
                    }}
                    onExcluir={handleExcluirVeiculo}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* ---------------- Veículos ---------------- */}
        <TabsContent value="veiculos" className="space-y-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setVeiculoEdit(null)
                setDialogOpen(true)
              }}
            >
              <Plus className="h-4 w-4" /> Novo veículo
            </Button>
          </div>
          <Card>
            <CardContent className="pt-6">
              <TabelaVeiculos
                veiculos={veiculos}
                loading={loading}
                onEditar={(v) => {
                  setVeiculoEdit(v)
                  setDialogOpen(true)
                }}
                onExcluir={handleExcluirVeiculo}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- Parâmetros ---------------- */}
        <TabsContent value="parametros">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Alíquotas e regime de apuração{' '}
                {regime && <Badge variant="outline">{REGIMES_ROTULOS[regime]}</Badge>}
              </CardTitle>
              <CardDescription>
                Padrões plausíveis por regime — ajustáveis quando a empresa não traz alíquota
                armazenada. Salvos por empresa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {regime === 'simples_nacional' && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <AliquotaField
                    id="al-simples"
                    rotulo="Alíquota efetiva do Simples (%)"
                    valor={aliquotasInput.simples_aliquota_efetiva}
                    onChange={(v) =>
                      setAliquotasInput((p) => ({ ...p, simples_aliquota_efetiva: v }))
                    }
                    dica="Sobre a receita bruta; sem crédito de ICMS sobre combustível."
                  />
                </div>
              )}
              {regime && regime !== 'simples_nacional' && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <AliquotaField
                    id="al-icms-deb"
                    rotulo="ICMS débito na venda (%)"
                    valor={aliquotasInput.icms_debito}
                    onChange={(v) => setAliquotasInput((p) => ({ ...p, icms_debito: v }))}
                  />
                  <AliquotaField
                    id="al-icms-cred"
                    rotulo="Crédito de ICMS sobre combustível/manutenção (%)"
                    valor={aliquotasInput.icms_credito}
                    onChange={(v) => setAliquotasInput((p) => ({ ...p, icms_credito: v }))}
                  />
                  <AliquotaField
                    id="al-piscofins"
                    rotulo={
                      regime === 'lucro_real'
                        ? 'PIS/COFINS não-cumulativo (%)'
                        : 'PIS/COFINS cumulativo (%)'
                    }
                    valor={
                      regime === 'lucro_real'
                        ? aliquotasInput.pis_cofins_real
                        : aliquotasInput.pis_cofins_presumido
                    }
                    onChange={(v) =>
                      setAliquotasInput((p) =>
                        regime === 'lucro_real'
                          ? { ...p, pis_cofins_real: v }
                          : { ...p, pis_cofins_presumido: v },
                      )
                    }
                  />
                  <AliquotaField
                    id="al-irpj"
                    rotulo="IRPJ + CSLL (%)"
                    valor={aliquotasInput.irpj_csll}
                    onChange={(v) => setAliquotasInput((p) => ({ ...p, irpj_csll: v }))}
                  />
                </div>
              )}
              {!regime && (
                <p className="text-sm text-muted-foreground">
                  Defina a forma de tributação da empresa para calcular os impostos automaticamente.
                </p>
              )}
              <div>
                <Button
                  size="sm"
                  onClick={async () => {
                    const n = (s: string) => Number(parseNumeroBrl(s) ?? 0)
                    await persistirParametros({
                      simples_aliquota_efetiva: n(aliquotasInput.simples_aliquota_efetiva || '0'),
                      icms_debito: n(aliquotasInput.icms_debito || '0'),
                      icms_credito: n(aliquotasInput.icms_credito || '0'),
                      pis_cofins_presumido: n(aliquotasInput.pis_cofins_presumido || '0'),
                      pis_cofins_real: n(aliquotasInput.pis_cofins_real || '0'),
                      irpj_csll: n(aliquotasInput.irpj_csll || '0'),
                      taxa_juros_mensal: n(taxaInput || '0'),
                    })
                    toast({
                      title: 'Alíquotas salvas',
                      description: 'Parâmetros atualizados para esta empresa.',
                    })
                  }}
                  disabled={saving}
                >
                  <Save className="h-4 w-4" /> Salvar alíquotas
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <DialogVeiculoTransporte
        open={dialogOpen}
        veiculo={veiculoEdit}
        onSave={handleSalvarVeiculo}
        onCancel={() => {
          setDialogOpen(false)
          setVeiculoEdit(null)
        }}
      />

      <ModalPdfFormacaoPrecoTransportes
        open={pdfOpen}
        onOpenChange={setPdfOpen}
        empresaNome={selectedEmpresa?.nome || SEM_DADO}
        regime={regime ? REGIMES_ROTULOS[regime] : null}
        veiculo={veiculoSimulado}
        comparativos={resultados}
        precoMaisBarato={maisBarato?.precoKm ?? null}
        precoMaisCaro={maisCaro?.precoKm ?? null}
      />
    </div>
  )
}

const PARAMETROS_PADRAO_MARGEM = 15
const PARAMETROS_PADRAO_PRAZO = 30

function HeaderTela({
  regime,
  onExportarPdf,
  exportarDesabilitado,
}: {
  regime?: RegimeApuracao | null
  onExportarPdf: () => void
  exportarDesabilitado?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Truck className="h-6 w-6 text-primary" /> Formação de Preço - Transportes
        </h1>
        <p className="text-sm text-muted-foreground">
          Calculadora do preço do quilômetro por veículo, com impostos por regime de apuração e
          custo financeiro do prazo de recebimento do frete.
          {regime ? ` Regime: ${REGIMES_ROTULOS[regime]}.` : ''}
        </p>
      </div>
      <Button onClick={onExportarPdf} disabled={exportarDesabilitado}>
        <FileDown className="h-4 w-4" /> Exportar PDF
      </Button>
    </div>
  )
}

function AliquotaField({
  id,
  rotulo,
  valor,
  onChange,
  dica,
}: {
  id: string
  rotulo: string
  valor: string
  onChange: (v: string) => void
  dica?: string
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {rotulo}
      </Label>
      <InputValorBrl
        id={id}
        value={parseNumeroBrl(valor)}
        onValueChange={(v) => onChange(v === undefined ? '' : String(v))}
      />
      {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
    </div>
  )
}

function TabelaVeiculos({
  veiculos,
  loading,
  onEditar,
  onExcluir,
}: {
  veiculos: VeiculoTransporte[]
  loading: boolean
  onEditar: (v: VeiculoTransporte) => void
  onExcluir: (id: string, placa: string) => void
}) {
  const fixos = (v: VeiculoTransporte) =>
    (v.custo_depreciacao || 0) +
    (v.custo_seguro || 0) +
    (v.custo_licenciamento_ipva || 0) +
    (v.custo_salario_motorista || 0) +
    (v.custo_manutencao_fixa || 0) +
    (v.custo_rastreamento || 0) +
    (v.custo_outros_fixos || 0)

  if (loading) return <Skeleton className="h-40 w-full" />
  if (veiculos.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Nenhum veículo cadastrado — clique em “Novo veículo” para começar.
      </p>
    )
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Placa</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead className="text-right">Custos fixos/mês</TableHead>
          <TableHead className="text-right">Km mensal</TableHead>
          <TableHead className="text-right">Dias operacionais</TableHead>
          <TableHead className="text-right">Combustível (R$/km)</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {veiculos.map((v) => (
          <TableRow key={v.id}>
            <TableCell className="font-medium">{v.placa}</TableCell>
            <TableCell>{v.tipo || SEM_DADO}</TableCell>
            <TableCell className="text-right">{fmtBrl(fixos(v))}</TableCell>
            <TableCell className="text-right">
              {v.km_mensal ? fmtNum(v.km_mensal, 0) : SEM_DADO}
            </TableCell>
            <TableCell className="text-right">
              {v.dias_operacionais ? fmtNum(v.dias_operacionais, 0) : SEM_DADO}
            </TableCell>
            <TableCell className="text-right">
              {v.consumo_km_l > 0 ? fmtBrl(v.preco_combustivel / v.consumo_km_l) : SEM_DADO}
            </TableCell>
            <TableCell>
              <div className="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditar(v)}
                  aria-label={`Editar veículo ${v.placa}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onExcluir(v.id!, v.placa)}
                  aria-label={`Excluir veículo ${v.placa}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function TabelaComparativa({
  resultados,
  maisBarato,
  maisCaro,
  veiculoSelecionadoId,
  onSelect,
  onEditar,
  onExcluir,
}: {
  maisBarato: ResultadoCalculoVeiculo | null
  maisCaro: ResultadoCalculoVeiculo | null
  resultados: ReturnType<typeof calcularPrecoKmLista>
  veiculoSelecionadoId?: string
  onSelect: (id: string) => void
  onEditar: (v: VeiculoTransporte) => void
  onExcluir: (id: string, placa: string) => void
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Veículo</TableHead>
          <TableHead className="text-right">Custo fixo/km</TableHead>
          <TableHead className="text-right">Custo variável/km</TableHead>
          <TableHead className="text-right">Custo base/km</TableHead>
          <TableHead className="text-right">Custo prazo/km</TableHead>
          <TableHead className="text-right">Impostos/km</TableHead>
          <TableHead className="text-right">Margem/km</TableHead>
          <TableHead className="text-right font-semibold">Preço do km</TableHead>
          <TableHead className="text-right">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {resultados.map((r) => {
          const ehBarato = maisBarato?.veiculo.id === r.veiculo.id
          const ehCaro = maisCaro?.veiculo.id === r.veiculo.id
          return (
            <TableRow
              key={r.veiculo.id}
              className={r.veiculo.id === veiculoSelecionadoId ? 'bg-muted/50' : undefined}
            >
              <TableCell className="font-medium">
                {r.veiculo.placa}{' '}
                {ehBarato && (
                  <Badge className="ml-1 bg-emerald-100 text-emerald-800">Mais barato</Badge>
                )}
                {ehCaro && !ehBarato && (
                  <Badge className="ml-1 bg-red-100 text-red-800">Mais caro</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">{fmtBrl(r.decomposicao.custoFixoKm)}</TableCell>
              <TableCell className="text-right">{fmtBrl(r.decomposicao.custoVariavelKm)}</TableCell>
              <TableCell className="text-right">{fmtBrl(r.decomposicao.custoBaseKm)}</TableCell>
              <TableCell className="text-right">
                {fmtBrl(r.decomposicao.custoFinanceiroPrazoKm)}
              </TableCell>
              <TableCell className="text-right">
                {r.tributos.regime ? fmtBrl(r.decomposicao.impostos) : SEM_DADO}
              </TableCell>
              <TableCell className="text-right">{fmtBrl(r.decomposicao.margem)}</TableCell>
              <TableCell className="text-right font-semibold">{fmtBrl(r.precoKm)}</TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <TooltipProvider>
                    <TooltipUi>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onSelect(r.veiculo.id!)}
                          aria-label={`Selecionar veículo ${r.veiculo.placa} para o hidrômetro`}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Usar no hidrômetro de margem</TooltipContent>
                    </TooltipUi>
                  </TooltipProvider>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onEditar(r.veiculo as VeiculoTransporte)}
                    aria-label={`Editar veículo ${r.veiculo.placa}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onExcluir(r.veiculo.id!, r.veiculo.placa)}
                    aria-label={`Excluir veículo ${r.veiculo.placa}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
