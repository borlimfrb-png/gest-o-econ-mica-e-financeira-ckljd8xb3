/**
 * Gestão Financeira › Fiscal
 *
 * - Apuração da Reforma Tributária do Consumo (CBS/IBS/IS) por ano e mês,
 *   com alíquotas da tabela de transição editáveis no período
 * - Base de crédito: notas de entrada importadas (XML) no período
 * - Base de débito: receita informada ou somatório das saídas do DRE gerencial
 * - Ajustes manuais de débito/crédito por tributo
 * - Atalho para a Apuração Assistida oficial (CBS na Receita, IBS no CGIBS)
 * - Geração dos títulos do Contas a Pagar para os tributos a recolher
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { fiscalService, notasEntradaService } from '@/services/gestaoFinanceiraService'
import { carregarContasPlano } from '@/components/financeiro/useTitulosFinanceiro'
import {
  ALIQUOTAS_TRANSICAO,
  aliquotaDoAno,
  apurarPeriodo,
  tributosParaRecolhimento,
} from '@/lib/apuracaoTributaria'
import type { FiscalAjusteRecord, NotaFiscalEntradaRecord } from '@/types/gestaoFinanceira'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Building2,
  ExternalLink,
  Landmark,
  Loader2,
  Percent,
  Plus,
  ReceiptText,
  Scale,
  Trash2,
  TriangleAlert,
} from 'lucide-react'

function brl(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
}

function pct(v: number): string {
  return `${(v * 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}%`
}

// Coleções assinadas pelo realtime (constante fora do componente: uma lista
// recriada a cada render derrubaria e reassinaria as inscrições em loop).
const COLECOES_REALTIME = ['notas_fiscais_entrada', 'fiscal_ajustes_apuracao']

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const PORTAIS = [
  {
    nome: 'Apuração Assistida da CBS — Receita Federal',
    descricao:
      'Portal Nacional da Tributação sobre Bens e Serviços: débitos, créditos, pagamentos e emissão de DARF da CBS.',
    url: 'https://consumo.tributos.gov.br/',
    orgao: 'Receita Federal',
  },
  {
    nome: 'Portal do Contribuinte — Comitê Gestor do IBS',
    descricao:
      'Apuração Assistida do IBS: consulta e download dos arquivos, credenciais de acesso às APIs.',
    url: 'https://servicos.cgibs.gov.br/',
    orgao: 'CGIBS',
  },
  {
    nome: 'Documentação das APIs da apuração da CBS',
    descricao: 'Guias de integração das APIs assíncronas de débitos, créditos, pagamentos e DARF.',
    url: 'https://docs.receitafederal.gov.br/apuracao-cbs',
    orgao: 'Receita Federal',
  },
]

export default function Fiscal() {
  const { toast } = useToast()
  const { user } = useAuth()
  const { selectedEmpresaId, empresasIdsAtivas } = useFilter()

  const empresasIds = useMemo(() => empresasIdsAtivas || [], [empresasIdsAtivas])
  const empresaId =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
      ? selectedEmpresaId
      : empresasIds[0] || ''

  const hoje = new Date()
  const [ano, setAno] = useState(hoje.getFullYear())
  const [mes, setMes] = useState(hoje.getMonth() + 1)
  const [periodoAnual, setPeriodoAnual] = useState(false)

  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const [notas, setNotas] = useState<NotaFiscalEntradaRecord[]>([])
  const [ajustes, setAjustes] = useState<FiscalAjusteRecord[]>([])

  // Parâmetros do período (pré-preenchidos pela tabela de transição)
  const padraoAno = aliquotaDoAno(ano)
  const [cbs, setCbs] = useState(padraoAno.cbs * 100)
  const [ibsEst, setIbsEst] = useState(padraoAno.ibsEstadual * 100)
  const [ibsMun, setIbsMun] = useState(padraoAno.ibsMunicipal * 100)
  const [icms, setIcms] = useState(0)
  const [iss, setIss] = useState(0)
  const [receitaManual, setReceitaManual] = useState('')

  const [modalAjuste, setModalAjuste] = useState(false)
  const [ajusteForm, setAjusteForm] = useState({
    tributo: 'cbs' as 'cbs' | 'ibs' | 'is',
    tipo: 'debito' as 'debito' | 'credito',
    valor: '',
    justificativa: '',
  })

  const [modalGerar, setModalGerar] = useState(false)
  const [contasPlano, setContasPlano] = useState<
    Array<{ id: string; codigo: string; nome: string }>
  >([])
  const [planoContaId, setPlanoContaId] = useState('')
  const [vencimento, setVencimento] = useState('')

  useEffect(() => {
    const p = aliquotaDoAno(ano)
    setCbs(Number((p.cbs * 100).toFixed(4)))
    setIbsEst(Number((p.ibsEstadual * 100).toFixed(4)))
    setIbsMun(Number((p.ibsMunicipal * 100).toFixed(4)))
  }, [ano])

  const carregar = useCallback(async () => {
    if (!empresasIds.length) {
      setNotas([])
      setAjustes([])
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      const [n, a] = await Promise.all([
        notasEntradaService.listar(empresasIds),
        fiscalService.listarAjustes(empresasIds),
      ])
      setNotas(n)
      setAjustes(a)
    } catch (err) {
      console.error(err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar as notas e os ajustes fiscais.',
      })
    } finally {
      setCarregando(false)
    }
  }, [empresasIds.join('|')])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced(COLECOES_REALTIME, () => carregar())

  const notasDoPeriodo = useMemo(() => {
    return notas.filter((n) => {
      const data = (n.data_emissao || n.data_entrada || '').slice(0, 10)
      if (!data) return false
      if (ano && Number(data.slice(0, 4)) !== ano) return false
      if (!periodoAnual && Number(data.slice(5, 7)) !== mes) return false
      return true
    })
  }, [notas, ano, mes, periodoAnual])

  const ajustesDoPeriodo = useMemo(() => {
    return ajustes.filter((a) => {
      if (a.ano !== ano) return false
      if (!periodoAnual && a.mes !== mes) return false
      return true
    })
  }, [ajustes, ano, mes, periodoAnual])

  const bases = useMemo(() => {
    const baseEntradas = notasDoPeriodo.reduce((s, n) => {
      // Base de crédito: valor dos produtos + frete + seguro + outras
      // (ICMS-ST e IPI não compõem a base de CBS/IBS)
      const valor =
        (Number(n.valor_produtos) || 0) +
        (Number(n.valor_frete) || 0) +
        (Number(n.valor_seguro) || 0) +
        (Number(n.valor_outras) || 0) -
        (Number(n.valor_desconto) || 0)
      return s + Math.max(0, valor)
    }, 0)
    const baseSaidas = Number(receitaManual.replace(/\./g, '').replace(',', '.')) || 0
    return { baseEntradas, baseSaidas }
  }, [notasDoPeriodo, receitaManual])

  const resultado = useMemo(() => {
    const ajD = { cbs: 0, ibs: 0, is: 0 }
    const ajC = { cbs: 0, ibs: 0, is: 0 }
    for (const a of ajustesDoPeriodo) {
      const valor = Number(a.valor) || 0
      if (a.tipo === 'debito') ajD[a.tributo] += valor
      else ajC[a.tributo] += valor
    }

    return apurarPeriodo({
      ano,
      baseSaidas: bases.baseSaidas,
      baseEntradas: bases.baseEntradas,
      cbs: cbs / 100,
      ibsEstadual: ibsEst / 100,
      ibsMunicipal: ibsMun / 100,
      icmsEfetivo: icms / 100,
      issEfetivo: iss / 100,
      pis: 0.0165,
      cofins: 0.076,
      ajustesDebito: ajD,
      ajustesCredito: ajC,
    })
  }, [ano, bases, cbs, ibsEst, ibsMun, icms, iss, ajustesDoPeriodo])

  const tributosRecolher = useMemo(() => tributosParaRecolhimento(resultado), [resultado])

  const salvarAjuste = async () => {
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Empresa não selecionada',
        description: 'Escolha uma empresa específica no seletor do topo.',
      })
      return
    }
    const valor = Number(ajusteForm.valor)
    if (!valor) {
      toast({ variant: 'destructive', title: 'Informe o valor do ajuste' })
      return
    }
    setSalvando(true)
    try {
      await fiscalService.criarAjuste({
        empresaId,
        userId: user?.id || '',
        ano,
        mes,
        tributo: ajusteForm.tributo,
        tipo: ajusteForm.tipo,
        valor,
        justificativa: ajusteForm.justificativa || undefined,
      })
      toast({ title: 'Ajuste registrado', description: `${brl(valor)} no período.` })
      setModalAjuste(false)
      setAjusteForm({ tributo: 'cbs', tipo: 'debito', valor: '', justificativa: '' })
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar ajuste',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const excluirAjuste = async (id: string) => {
    try {
      await fiscalService.excluirAjuste(id)
      toast({ title: 'Ajuste removido' })
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao remover',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  const abrirGeracao = async () => {
    if (!tributosRecolher.length) {
      toast({
        title: 'Nada a recolher',
        description: 'A apuração do período não tem saldo devedor.',
      })
      return
    }
    const contas = await carregarContasPlano(empresasIds, 'pagar')
    setContasPlano(contas)
    setPlanoContaId(contas[0]?.id || '')
    const ultimoDia = new Date(ano, mes, 0).getDate()
    const venc = new Date(ano, mes, Math.min(ultimoDia, 25))
    setVencimento(venc.toISOString().slice(0, 10))
    setModalGerar(true)
  }

  const gerarContasAPagar = async () => {
    if (!planoContaId || !vencimento) {
      toast({
        variant: 'destructive',
        title: 'Dados incompletos',
        description: 'Escolha o plano de contas e o vencimento dos títulos.',
      })
      return
    }
    setSalvando(true)
    try {
      const resultadoGeracao = await fiscalService.gerarContasAPagar({
        empresaId,
        userId: user?.id || '',
        ano,
        mes,
        vencimento,
        planoContaId,
        tributos: tributosRecolher.map((t) => ({ tributo: t.tributo, saldo: t.saldo })),
        documentoBase: `APURACAO-${ano}-${String(mes).padStart(2, '0')}`,
      })
      toast({
        title: 'Contas a Pagar atualizado',
        description: `${resultadoGeracao.criados} título(s) criado(s)${
          resultadoGeracao.ignorados
            ? ` — ${resultadoGeracao.ignorados} já existia(m) para este período`
            : ''
        }.`,
      })
      setModalGerar(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao gerar títulos',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const anosDisponiveis = useMemo(() => {
    const base = ALIQUOTAS_TRANSICAO.map((a) => a.ano)
    const atual = new Date().getFullYear()
    if (!base.includes(atual)) base.push(atual)
    return Array.from(new Set(base)).sort()
  }, [])

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">Fiscal</h1>
          <p className="text-xs text-[#5B6B7F]">
            Apuração de CBS, IBS e Imposto Seletivo na transição da Reforma Tributária do Consumo.
          </p>
        </div>
        <div className="flex gap-2 items-end flex-wrap">
          <div>
            <Label className="text-[11px]">Ano</Label>
            <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
              <SelectTrigger className="h-9 w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {anosDisponiveis.map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!periodoAnual && (
            <div>
              <Label className="text-[11px]">Mês</Label>
              <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
                <SelectTrigger className="h-9 w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESES.map((m, i) => (
                    <SelectItem key={m} value={String(i + 1)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button
            variant={periodoAnual ? 'default' : 'outline'}
            className="h-9"
            onClick={() => setPeriodoAnual((v) => !v)}
          >
            {periodoAnual ? 'Período: ano todo' : 'Período: mensal'}
          </Button>
        </div>
      </div>

      {carregando ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-10 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando dados fiscais...
        </div>
      ) : (
        <>
          {/* Parâmetros */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Percent className="w-4 h-4 text-blue-600" />
                Parâmetros do período
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900">
                {padraoAno.observacao}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div>
                  <Label className="text-[11px]">CBS (%)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={cbs}
                    onChange={(e) => setCbs(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">IBS estadual (%)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={ibsEst}
                    onChange={(e) => setIbsEst(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">IBS municipal (%)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={ibsMun}
                    onChange={(e) => setIbsMun(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">ICMS efetivo (%)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={icms}
                    onChange={(e) => setIcms(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">ISS efetivo (%)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={iss}
                    onChange={(e) => setIss(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <Label className="text-[11px]">Receita / saídas tributadas do período (R$)</Label>
                  <Input
                    placeholder="0,00"
                    value={receitaManual}
                    onChange={(e) => setReceitaManual(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Entradas de nota fiscal (crédito)</Label>
                  <div className="h-10 flex items-center px-3 rounded-md border bg-slate-50 text-sm font-semibold text-[#0B1F3A]">
                    {brl(bases.baseEntradas)}
                  </div>
                </div>
                <div>
                  <Label className="text-[11px]">Notas no período</Label>
                  <div className="h-10 flex items-center px-3 rounded-md border bg-slate-50 text-sm font-semibold text-[#0B1F3A]">
                    {notasDoPeriodo.length}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Apuração */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-600" />
                Apuração — {periodoAnual ? `Ano ${ano}` : `${MESES[mes - 1]}/${ano}`}
              </CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setModalAjuste(true)}>
                  <Plus className="w-4 h-4 mr-1" /> Ajuste
                </Button>
                <Button size="sm" onClick={abrirGeracao}>
                  <ReceiptText className="w-4 h-4 mr-1" /> Gerar Contas a Pagar
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                      <th className="py-2 pr-3">Tributo</th>
                      <th className="py-2 pr-3 text-right">Alíquota</th>
                      <th className="py-2 pr-3 text-right">Débito</th>
                      <th className="py-2 pr-3 text-right">Crédito</th>
                      <th className="py-2 pr-3 text-right">Ajustes</th>
                      <th className="py-2 pr-3 text-right">Saldo</th>
                      <th className="py-2 pr-3">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.tributos.map((t) => (
                      <tr key={t.tributo} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium text-[#0B1F3A]">{t.tributo}</td>
                        <td className="py-2 pr-3 text-right">{pct(t.aliquota)}</td>
                        <td className="py-2 pr-3 text-right">{brl(t.debito)}</td>
                        <td className="py-2 pr-3 text-right">{brl(t.credito)}</td>
                        <td className="py-2 pr-3 text-right">
                          {t.ajusteDebito || t.ajusteCredito
                            ? brl(t.ajusteDebito - t.ajusteCredito)
                            : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold">{brl(t.saldo)}</td>
                        <td className="py-2 pr-3">
                          {t.situacao === 'a_recolher' ? (
                            <span className="text-[11px] font-semibold text-rose-700">
                              A recolher
                            </span>
                          ) : t.situacao === 'a_compensar' ? (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              A compensar
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Sem movimento</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] uppercase text-slate-500">Débitos</div>
                  <div className="text-lg font-bold text-[#0B1F3A]">
                    {brl(resultado.totalDebitos)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] uppercase text-slate-500">Créditos</div>
                  <div className="text-lg font-bold text-[#0B1F3A]">
                    {brl(resultado.totalCreditos)}
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] uppercase text-slate-500">Saldo a recolher</div>
                  <div className="text-lg font-bold text-rose-700">{brl(resultado.saldoTotal)}</div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="text-[11px] uppercase text-slate-500">Carga efetiva</div>
                  <div className="text-lg font-bold text-[#0B1F3A]">
                    {resultado.cargaEfetivaPercent.toLocaleString('pt-BR')}%
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                {resultado.alertas.map((a, i) => (
                  <div key={i} className="flex gap-1.5 text-xs text-amber-800">
                    <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{a}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Ajustes */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ajustes do período</CardTitle>
            </CardHeader>
            <CardContent>
              {ajustesDoPeriodo.length === 0 ? (
                <div className="text-sm text-muted-foreground">
                  Nenhum ajuste manual neste período.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                        <th className="py-2 pr-3">Tributo</th>
                        <th className="py-2 pr-3">Tipo</th>
                        <th className="py-2 pr-3 text-right">Valor</th>
                        <th className="py-2 pr-3">Justificativa</th>
                        <th className="py-2 pr-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ajustesDoPeriodo.map((a) => (
                        <tr key={a.id} className="border-b last:border-0">
                          <td className="py-2 pr-3 uppercase">{a.tributo}</td>
                          <td className="py-2 pr-3 capitalize">{a.tipo}</td>
                          <td className="py-2 pr-3 text-right font-medium">{brl(a.valor)}</td>
                          <td className="py-2 pr-3 text-slate-600">{a.justificativa || '—'}</td>
                          <td className="py-2 pr-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-rose-600"
                              onClick={() => excluirAjuste(a.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Apuração Assistida oficial */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Landmark className="w-4 h-4 text-purple-600" />
            Apuração Assistida oficial
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-slate-600">
            A apuração assistida é a conferência oficial feita pelo Fisco a partir dos seus
            documentos fiscais. O acesso é por conta <strong>gov.br</strong> (nível prata ou ouro) e
            exige que você represente a empresa no CNPJ ou seja procurador autorizado.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PORTAIS.map((p) => (
              <a
                key={p.url}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="border rounded-lg p-3 hover:bg-slate-50 transition-colors group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-slate-500">
                      {p.orgao}
                    </div>
                    <div className="text-sm font-semibold text-[#0B1F3A] leading-snug">
                      {p.nome}
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0" />
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5">{p.descricao}</p>
              </a>
            ))}
          </div>
          <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
            <Building2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              O portal abre em outra aba com o login do gov.br. Este módulo não guarda credenciais
              nem certificados: a conferência oficial é feita diretamente no portal.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Modal ajuste */}
      <Dialog open={modalAjuste} onOpenChange={setModalAjuste}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo ajuste de apuração</DialogTitle>
            <DialogDescription>
              Use para débitos e créditos que não vêm de documento fiscal (ex.: crédito de
              implantação, estorno).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Tributo</Label>
                <Select
                  value={ajusteForm.tributo}
                  onValueChange={(v) =>
                    setAjusteForm((f) => ({ ...f, tributo: v as 'cbs' | 'ibs' | 'is' }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cbs">CBS</SelectItem>
                    <SelectItem value="ibs">IBS</SelectItem>
                    <SelectItem value="is">Imposto Seletivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Tipo</Label>
                <Select
                  value={ajusteForm.tipo}
                  onValueChange={(v) =>
                    setAjusteForm((f) => ({ ...f, tipo: v as 'debito' | 'credito' }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debito">Débito</SelectItem>
                    <SelectItem value="credito">Crédito</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Valor (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                value={ajusteForm.valor}
                onChange={(e) => setAjusteForm((f) => ({ ...f, valor: e.target.value }))}
              />
            </div>
            <div>
              <Label>Justificativa</Label>
              <Input
                value={ajusteForm.justificativa}
                onChange={(e) => setAjusteForm((f) => ({ ...f, justificativa: e.target.value }))}
                placeholder="Ex: crédito de implantação, estorno de nota"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalAjuste(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvarAjuste} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal gerar contas a pagar */}
      <Dialog open={modalGerar} onOpenChange={setModalGerar}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Gerar títulos no Contas a Pagar</DialogTitle>
            <DialogDescription>
              Cada tributo com saldo devedor vira um título a pagar. Um tributo já gerado neste
              período não é duplicado.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Plano de contas *</Label>
              <Select value={planoContaId} onValueChange={setPlanoContaId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a conta" />
                </SelectTrigger>
                <SelectContent>
                  {contasPlano.length === 0 ? (
                    <SelectItem value="__vazio" disabled>
                      Nenhuma conta de despesa cadastrada
                    </SelectItem>
                  ) : (
                    contasPlano.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.codigo ? `${c.codigo} — ` : ''}
                        {c.nome}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Vencimento *</Label>
              <Input
                type="date"
                value={vencimento}
                onChange={(e) => setVencimento(e.target.value)}
              />
            </div>
            <div className="border rounded-lg divide-y text-sm">
              {tributosRecolher.map((t) => (
                <div key={t.tributo} className="flex justify-between p-2">
                  <span>{t.tributo}</span>
                  <span className="font-medium">{brl(t.saldo)}</span>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalGerar(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={gerarContasAPagar} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              Gerar títulos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
