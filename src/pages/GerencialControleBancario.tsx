/**
 * Tela de Controle Bancário (módulo Financeiro — rota /gerencial/controle-bancario).
 *
 * KPIs (saldo consolidado, conciliado, diferença banco × livro com semáforo,
 * pendentes), cards coloridos por conta, tabela de movimentos com filtros,
 * conciliação ("saldo segundo o banco" + conciliar pendentes até a data),
 * gráfico ComposedChart da conta selecionada e impressão/Excel via DOM do
 * elemento '-document'.
 *
 * Empresa/grupo SEMPRE pelo FilterContext (useFilter) — NUNCA useParams().id.
 * Realtime via useRealtimeDebounced. Padrão da TitulosFinanceiroTela.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  CheckCircle2,
  Landmark,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { useFilter } from '@/contexts/FilterContext'
import { ControleOrientacaoImpressao, ImpressaoAjusteLargura } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { formatarMoedaBrl, parseNumeroBrl } from '@/lib/inputValorBrl'
import { formatarDataBr } from '@/components/financeiro/formatarDatas'
import { useControleBancario } from '@/components/financeiro/useControleBancario'
import { ModalContaBancaria } from '@/components/financeiro/ModalContaBancaria'
import { ModalMovimentoBancario } from '@/components/financeiro/ModalMovimentoBancario'
import { GraficoMovimentosBancarios } from '@/components/financeiro/GraficoMovimentosBancarios'
import {
  calcularSaldos,
  conciliacaoService,
  contasBancariasService,
  controleBancarioService,
  movimentosBancariosService,
  TIPOS_MOVIMENTO,
  type ContaBancariaRecord,
  type MovimentoBancarioRecord,
} from '@/services/controleBancarioService'

const DOCUMENT_ID = 'controle-bancario-document'
const NOME_BASE_ARQUIVO = 'controle-bancario'

function rotuloConta(c: ContaBancariaRecord | undefined): string {
  if (!c) return '—'
  const partes = [c.apelido || c.banco]
  if (c.apelido && c.banco) partes.push(c.banco)
  if (c.agencia) partes.push(`ag. ${c.agencia}`)
  if (c.conta) partes.push(`c/c ${c.conta}`)
  return partes.join(' · ')
}

function corConta(c: ContaBancariaRecord): string {
  return c.cor || '#3b82f6'
}

export function GerencialControleBancario() {
  const { toast } = useToast()
  const {
    selectedEmpresaId,
    empresasIdsAtivas,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
  } = useFilter()

  const empresaId = selectedEmpresaId || empresasIdsAtivas[0] || ''
  const idsEmpresas = useMemo(
    () =>
      empresasIdsAtivas.length ? empresasIdsAtivas : selectedEmpresaId ? [selectedEmpresaId] : [],
    [empresasIdsAtivas, selectedEmpresaId],
  )
  const idsKey = idsEmpresas.join('|')

  const { contas, movimentos, carregando, recarregar } = useControleBancario({
    empresaId,
    empresasIds: idsKey ? idsEmpresas : undefined,
  })

  // ----- Conciliação item a item: override otimista de "conciliado" por id.
  // Saldos, KPIs, filtros e o gráfico derivam de movimentosEfetivos, então a
  // tela atualiza na hora sem esperar o servidor; recarregar()/realtime limpa.
  const [overridesConciliado, setOverridesConciliado] = useState<Record<string, boolean>>({})
  const movimentosEfetivos = useMemo(
    () =>
      movimentos.map((m) =>
        m.id in overridesConciliado ? { ...m, conciliado: overridesConciliado[m.id] } : m,
      ),
    [movimentos, overridesConciliado],
  )
  useEffect(() => {
    setOverridesConciliado({})
  }, [movimentos])

  const saldos = useMemo(
    () => calcularSaldos(contas, movimentosEfetivos),
    [contas, movimentosEfetivos],
  )
  const saldosAtivos = useMemo(() => saldos.filter((s) => s.conta.ativo !== false), [saldos])

  // ----- KPIs consolidados -----
  const kpis = useMemo(() => {
    let saldoConsolidado = 0
    let saldoConciliado = 0
    let pendentes = 0
    let entradas = 0
    let saidas = 0
    for (const s of saldosAtivos) {
      saldoConsolidado += s.saldoAtual
      saldoConciliado += s.saldoConciliado
      pendentes += s.pendentes
      entradas += s.totalEntradas
      saidas += s.totalSaidas
    }
    return { saldoConsolidado, saldoConciliado, pendentes, entradas, saidas }
  }, [saldosAtivos])

  // ----- Filtros da tabela -----
  const [contaFiltro, setContaFiltro] = useState('todas')
  const [tipoFiltro, setTipoFiltro] = useState('todos')
  const [conciliadoFiltro, setConciliadoFiltro] = useState('todos')
  const [dataDe, setDataDe] = useState('')
  const [dataAte, setDataAte] = useState('')
  const [busca, setBusca] = useState('')
  const [contaGrafico, setContaGrafico] = useState('')

  const movimentosFiltrados = useMemo(
    () =>
      movimentosEfetivos.filter((m) => {
        if (contaFiltro !== 'todas' && m.conta_bancaria !== contaFiltro) return false
        if (tipoFiltro !== 'todos' && m.tipo !== tipoFiltro) return false
        if (conciliadoFiltro !== 'todos' && Boolean(m.conciliado) !== (conciliadoFiltro === 'sim'))
          return false
        const d = (m.data || '').slice(0, 10)
        if (dataDe && d < dataDe) return false
        if (dataAte && d > dataAte) return false
        if (busca) {
          const alvo = `${m.descricao || ''} ${m.expand?.conta_bancaria?.banco || ''} ${
            m.expand?.conta_bancaria?.apelido || ''
          } ${m.expand?.plano_conta?.nome || ''} ${m.expand?.plano_conta?.codigo || ''}`.toLowerCase()
          if (!alvo.includes(busca.toLowerCase())) return false
        }
        return true
      }),
    [movimentosEfetivos, contaFiltro, tipoFiltro, conciliadoFiltro, dataDe, dataAte, busca],
  )

  const totalFiltrado = useMemo(
    () =>
      movimentosFiltrados.reduce((s, m) => {
        const valor = Number(m.valor) || 0
        const ehEntradaTransferencia =
          m.tipo === 'transferencia' && (m.transferencia_id || '').startsWith('e|')
        const sinal =
          m.tipo === 'retirada' || (m.tipo === 'transferencia' && !ehEntradaTransferencia) ? -1 : 1
        return s + sinal * valor
      }, 0),
    [movimentosFiltrados],
  )

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || '—'

  const periodoLabel =
    dataDe || dataAte
      ? `Movimentos: ${dataDe ? formatarDataBr(dataDe) : 'início'} a ${
          dataAte ? formatarDataBr(dataAte) : 'fim'
        }`
      : 'Todos os movimentos'

  // ----- Modais -----
  const [modalContaAberto, setModalContaAberto] = useState(false)
  const [contaEdicao, setContaEdicao] = useState<ContaBancariaRecord | null>(null)
  const [modalMovimentoAberto, setModalMovimentoAberto] = useState(false)
  const [movimentoEdicao, setMovimentoEdicao] = useState<MovimentoBancarioRecord | null>(null)

  const contaGraficoEfetiva =
    contaGrafico || (contaFiltro !== 'todas' ? contaFiltro : saldosAtivos[0]?.conta.id || '')
  const saldoGrafico = saldosAtivos.find((s) => s.conta.id === contaGraficoEfetiva)

  // ----- Conciliação: "saldo segundo o banco" por conta -----
  const [saldoBancoStr, setSaldoBancoStr] = useState<Record<string, string>>({})
  const [conciliando, setConciliando] = useState<string | null>(null)
  const [alternandoId, setAlternandoId] = useState<string | null>(null)

  /** Diferença consolidada banco × livro (só contas com saldo informado). */
  const kpiDiferencaBanco = useMemo(() => {
    let banco = 0
    let livro = 0
    let contasInformadas = 0
    for (const s of saldosAtivos) {
      const informado = saldoBancoInformado(s.conta.id)
      if (informado === null) continue
      contasInformadas += 1
      banco += informado
      livro += s.saldoAtual
    }
    return { banco, livro, diferenca: banco - livro, contasInformadas }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saldosAtivos, saldoBancoStr])

  function saldoBancoInformado(contaId: string): number | null {
    const bruto = saldoBancoStr[contaId]?.trim()
    if (!bruto) return null
    return parseNumeroBrl(bruto) ?? null
  }

  function diferencaBancoLivro(s: { conta: ContaBancariaRecord; saldoAtual: number }): {
    valor: number
    temInformado: boolean
  } {
    const informado = saldoBancoInformado(s.conta.id)
    if (informado === null) return { valor: 0, temInformado: false }
    return { valor: informado - s.saldoAtual, temInformado: true }
  }

  function semaforoDiferenca(
    valor: number,
    temInformado: boolean,
  ): {
    badge: string
    rotulo: string
  } {
    if (!temInformado)
      return { badge: 'bg-slate-100 text-slate-600 border-slate-200', rotulo: 'Sem informação' }
    const abs = Math.abs(valor)
    if (abs < 0.005)
      return { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', rotulo: 'Conferido' }
    if (abs < 1)
      return { badge: 'bg-amber-100 text-amber-800 border-amber-200', rotulo: 'Diferença mínima' }
    return { badge: 'bg-red-100 text-red-800 border-red-200', rotulo: 'Divergência' }
  }

  /**
   * Concilia/desconcilia um movimento individual (checkbox ou duplo clique na
   * linha). Otimista: grava o override em memória — saldos/KPIs derivam dele e
   * atualizam na hora — persiste via serviço e limpa o override com o dado do
   * servidor (recarregar/realtime) ou volta atrás em caso de erro.
   */
  async function alternarConciliacao(m: MovimentoBancarioRecord) {
    const novoValor = !m.conciliado
    setOverridesConciliado((v) => ({ ...v, [m.id]: novoValor }))
    setAlternandoId(m.id)
    try {
      await conciliacaoService.alternar(m, novoValor)
      recarregar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao conciliar movimento:', err)
      toast({ variant: 'destructive', title: 'Erro ao atualizar conciliação' })
      setOverridesConciliado((v) => {
        const { [m.id]: _removido, ...resto } = v
        return resto
      })
    } finally {
      setAlternandoId(null)
    }
  }

  async function conciliarPendentes(s: { conta: ContaBancariaRecord }) {
    const dataLimite = saldoBancoStr[`${s.conta.id}__data`]?.trim()
    if (!dataLimite) {
      toast({
        variant: 'destructive',
        title: 'Informe a data do extrato',
        description: 'A conciliação em lote usa a data final do extrato bancário.',
      })
      return
    }
    setConciliando(s.conta.id)
    try {
      const qtd = await conciliacaoService.conciliarAte(movimentos, s.conta.id, dataLimite)
      toast({
        title:
          qtd > 0 ? `${qtd} movimento(s) conciliado(s)` : 'Nenhum movimento pendente até a data',
      })
      recarregar()
    } catch (err) {
      console.error('[ControleBancario] Erro na conciliação:', err)
      toast({ variant: 'destructive', title: 'Erro ao conciliar movimentos' })
    } finally {
      setConciliando(null)
    }
  }

  async function excluirMovimento(m: MovimentoBancarioRecord) {
    const rotulo =
      m.tipo === 'transferencia'
        ? 'a transferência (saída + entrada)'
        : `o movimento de ${formatarDataBr(m.data)}`
    if (!window.confirm(`Excluir ${rotulo} (${formatarMoedaBrl(Number(m.valor) || 0)})?`)) return
    try {
      if (m.tipo === 'transferencia') {
        await controleBancarioService.excluirTransferencia(m)
      } else {
        await movimentosBancariosService.delete(m.id)
      }
      toast({ title: 'Movimento excluído' })
      recarregar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao excluir movimento:', err)
      toast({ variant: 'destructive', title: 'Erro ao excluir movimento' })
    }
  }

  async function desativarConta(c: ContaBancariaRecord) {
    const novoAtivo = c.ativo === false
    if (
      !window.confirm(
        novoAtivo ? `Reativar a conta ${rotuloConta(c)}?` : `Desativar a conta ${rotuloConta(c)}?`,
      )
    )
      return
    try {
      await contasBancariasService.update(c.id, { ativo: novoAtivo })
      toast({ title: novoAtivo ? 'Conta reativada' : 'Conta desativada' })
      recarregar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao desativar conta:', err)
      toast({ variant: 'destructive', title: 'Erro ao atualizar conta' })
    }
  }

  async function excluirConta(c: ContaBancariaRecord) {
    if (
      !window.confirm(
        `Excluir DEFINITIVAMENTE a conta ${rotuloConta(c)} e TODOS os seus movimentos? Prefira desativar para manter o histórico.`,
      )
    )
      return
    try {
      await contasBancariasService.delete(c.id)
      toast({ title: 'Conta e movimentos excluídos' })
      recarregar()
    } catch (err) {
      console.error('[ControleBancario] Erro ao excluir conta:', err)
      toast({ variant: 'destructive', title: 'Erro ao excluir conta' })
    }
  }

  if (!empresaId && !idsKey) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Controle Bancário</CardTitle>
        </CardHeader>
        <CardContent className="py-10 text-center text-muted-foreground">
          Selecione uma empresa no filtro global para acessar o controle bancário.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <ImpressaoAjusteLargura />

      {/* Cabeçalho + ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Controle Bancário</h1>
          <p className="text-sm text-muted-foreground">
            {entidadeNome} · {periodoLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setContaEdicao(null)
              setModalContaAberto(true)
            }}
          >
            <Landmark className="mr-1 h-4 w-4" aria-hidden="true" />
            Nova conta
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setMovimentoEdicao(null)
              setModalMovimentoAberto(true)
            }}
          >
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Lançar movimento
          </Button>
          <ControleOrientacaoImpressao />
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" aria-hidden="true" />
            Imprimir
          </Button>
          <BotaoExportarExcel
            documentId={DOCUMENT_ID}
            tituloRelatorio="Controle Bancário"
            nomeBaseArquivo={NOME_BASE_ARQUIVO}
            exercicio={selectedAno}
            desabilitado={carregando}
          />
          <Button size="sm" variant="ghost" onClick={recarregar} aria-label="Recarregar dados">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Saldo consolidado</p>
            <p className="text-lg font-bold text-slate-800">
              {formatarMoedaBrl(kpis.saldoConsolidado)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Entradas {formatarMoedaBrl(kpis.entradas)} · Saídas {formatarMoedaBrl(kpis.saidas)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Saldo conciliado</p>
            <p className="text-lg font-bold text-emerald-600">
              {formatarMoedaBrl(kpis.saldoConciliado)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Diferença banco × livro</p>
            {kpiDiferencaBanco.contasInformadas > 0 ? (
              <>
                <p
                  className={`text-lg font-bold ${
                    Math.abs(kpiDiferencaBanco.diferenca) < 0.005
                      ? 'text-emerald-600'
                      : 'text-red-600'
                  }`}
                >
                  {formatarMoedaBrl(kpiDiferencaBanco.diferenca)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Banco {formatarMoedaBrl(kpiDiferencaBanco.banco)} × livro{' '}
                  {formatarMoedaBrl(kpiDiferencaBanco.livro)} ({kpiDiferencaBanco.contasInformadas}{' '}
                  {kpiDiferencaBanco.contasInformadas === 1 ? 'conta' : 'contas'})
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-bold text-slate-800">
                  {kpis.pendentes === 0 ? (
                    <span className="text-emerald-600">Sem pendências</span>
                  ) : (
                    formatarMoedaBrl(kpis.saldoConsolidado - kpis.saldoConciliado)
                  )}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Informe o saldo do extrato na conta para comparar com o livro
                </p>
              </>
            )}
            <Badge
              variant="outline"
              className={
                kpis.pendentes === 0
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : 'bg-amber-100 text-amber-800 border-amber-200'
              }
            >
              {kpis.pendentes} pendente(s)
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Pendentes de conciliação</p>
            <p className="text-lg font-bold text-amber-600">{kpis.pendentes}</p>
          </CardContent>
        </Card>
      </div>

      {/* Cards por conta bancária */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {saldos.length === 0 && !carregando && (
          <Card className="sm:col-span-2 lg:col-span-3">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Nenhuma conta bancária cadastrada. Clique em "Nova conta" para começar — o saldo
              consolidado soma o saldo inicial + entradas − saídas de cada conta.
            </CardContent>
          </Card>
        )}
        {saldos.map((s) => {
          const cor = corConta(s.conta)
          const dif = diferencaBancoLivro(s)
          const semaforo = semaforoDiferenca(dif.valor, dif.temInformado)
          const ativo = s.conta.ativo !== false
          return (
            <Card
              key={s.conta.id}
              className={`border-l-4 ${ativo ? '' : 'opacity-60'}`}
              style={{ borderLeftColor: cor }}
            >
              <CardContent className="pt-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-800">
                      <Building2
                        className="h-4 w-4 shrink-0"
                        style={{ color: cor }}
                        aria-hidden="true"
                      />
                      {rotuloConta(s.conta)}
                      {!ativo && <Badge variant="outline">Inativa</Badge>}
                    </p>
                    <p className="text-lg font-bold" style={{ color: cor }}>
                      {formatarMoedaBrl(s.saldoAtual)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Conciliado {formatarMoedaBrl(s.saldoConciliado)} · {s.pendentes} pendente(s)
                    </p>
                    <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-0.5">
                        <TrendingUp className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        {formatarMoedaBrl(s.totalEntradas)}
                      </span>
                      <span className="flex items-center gap-0.5">
                        <TrendingDown className="h-3 w-3 text-red-600" aria-hidden="true" />
                        {formatarMoedaBrl(s.totalSaidas)}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setContaEdicao(s.conta)
                        setModalContaAberto(true)
                      }}
                      aria-label={`Editar conta ${rotuloConta(s.conta)}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      onClick={() => desativarConta(s.conta)}
                      aria-label={
                        ativo
                          ? `Desativar conta ${rotuloConta(s.conta)}`
                          : `Reativar conta ${rotuloConta(s.conta)}`
                      }
                    >
                      {ativo ? 'Desativar' : 'Reativar'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs text-destructive"
                      onClick={() => excluirConta(s.conta)}
                      aria-label={`Excluir conta ${rotuloConta(s.conta)}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {/* Conciliação da conta */}
                <div className="mt-3 space-y-2 rounded-md border bg-muted/40 p-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label
                        htmlFor={`cb-saldo-banco-${s.conta.id}`}
                        className="text-[11px] font-medium"
                      >
                        Saldo segundo o banco
                      </Label>
                      <Input
                        id={`cb-saldo-banco-${s.conta.id}`}
                        value={saldoBancoStr[s.conta.id] || ''}
                        onChange={(e) =>
                          setSaldoBancoStr((v) => ({ ...v, [s.conta.id]: e.target.value }))
                        }
                        placeholder="Extrato"
                        inputMode="decimal"
                        autoComplete="off"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor={`cb-data-banco-${s.conta.id}`}
                        className="text-[11px] font-medium"
                      >
                        Data do extrato
                      </Label>
                      <Input
                        id={`cb-data-banco-${s.conta.id}`}
                        type="date"
                        value={saldoBancoStr[`${s.conta.id}__data`] || ''}
                        onChange={(e) =>
                          setSaldoBancoStr((v) => ({
                            ...v,
                            [`${s.conta.id}__data`]: e.target.value,
                          }))
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-muted-foreground">
                      Diferença:{' '}
                      <span
                        className={
                          dif.temInformado && Math.abs(dif.valor) >= 0.005
                            ? 'font-semibold text-red-600'
                            : 'font-semibold text-emerald-600'
                        }
                      >
                        {dif.temInformado ? formatarMoedaBrl(dif.valor) : '—'}
                      </span>
                      <Badge variant="outline" className={`ml-1 ${semaforo.badge}`}>
                        {semaforo.rotulo}
                      </Badge>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={conciliando === s.conta.id || s.pendentes === 0}
                      onClick={() => conciliarPendentes(s)}
                      aria-label={`Conciliar pendentes da conta ${rotuloConta(s.conta)}`}
                    >
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Conciliar pendentes até a data
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Filtros de movimentos */}
      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-conta">Conta</Label>
            <Select value={contaFiltro} onValueChange={setContaFiltro}>
              <SelectTrigger id="cbf-conta">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {contas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {rotuloConta(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-tipo">Tipo</Label>
            <Select value={tipoFiltro} onValueChange={setTipoFiltro}>
              <SelectTrigger id="cbf-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {TIPOS_MOVIMENTO.map((t) => (
                  <SelectItem key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-conciliado">Conciliado</Label>
            <Select value={conciliadoFiltro} onValueChange={setConciliadoFiltro}>
              <SelectTrigger id="cbf-conciliado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="sim">Conciliado</SelectItem>
                <SelectItem value="nao">Pendente</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-de">Data de</Label>
            <Input
              id="cbf-de"
              type="date"
              value={dataDe}
              onChange={(e) => setDataDe(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-ate">Data até</Label>
            <Input
              id="cbf-ate"
              type="date"
              value={dataAte}
              onChange={(e) => setDataAte(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cbf-busca">Busca</Label>
            <Input
              id="cbf-busca"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Descrição, banco, conta…"
              autoComplete="off"
            />
          </div>
        </CardContent>
      </Card>

      {/* Documento do relatório (impressão + Excel leem este DOM) */}
      <div id={DOCUMENT_ID} className="impressao-pagina-shell space-y-3">
        <div className="border-b pb-2">
          <h2 className="text-base font-bold text-slate-800">Controle Bancário</h2>
          <p className="text-xs text-muted-foreground">
            {entidadeNome} · {periodoLabel}
            {selectedAno ? ` · Exercício ${selectedAno}` : ''}
          </p>
        </div>

        {/* Resumo por conta */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Conta bancária</TableHead>
                <TableHead className="text-right">Saldo inicial</TableHead>
                <TableHead className="text-right">Entradas</TableHead>
                <TableHead className="text-right">Saídas</TableHead>
                <TableHead className="text-right">Saldo atual</TableHead>
                <TableHead className="text-right">Saldo conciliado</TableHead>
                <TableHead className="text-right">Pendentes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saldos.map((s) => (
                <TableRow key={s.conta.id}>
                  <TableCell className="font-medium">
                    <span
                      className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle"
                      style={{ backgroundColor: corConta(s.conta) }}
                      aria-hidden="true"
                    />
                    {rotuloConta(s.conta)}
                    {s.conta.ativo === false && ' (inativa)'}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatarMoedaBrl(Number(s.conta.saldo_inicial) || 0)}
                  </TableCell>
                  <TableCell className="text-right">{formatarMoedaBrl(s.totalEntradas)}</TableCell>
                  <TableCell className="text-right">{formatarMoedaBrl(s.totalSaidas)}</TableCell>
                  <TableCell className="text-right font-semibold">
                    {formatarMoedaBrl(s.saldoAtual)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatarMoedaBrl(s.saldoConciliado)}
                  </TableCell>
                  <TableCell className="text-right">{s.pendentes}</TableCell>
                </TableRow>
              ))}
              {saldos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                    Nenhuma conta cadastrada.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Conciliação: banco informado × livro */}
        {saldos.some((s) => saldoBancoInformado(s.conta.id) !== null) && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead colSpan={4} className="text-base font-bold">
                    Conciliação bancária
                  </TableHead>
                </TableRow>
                <TableRow>
                  <TableHead>Conta bancária</TableHead>
                  <TableHead className="text-right">Saldo segundo o banco</TableHead>
                  <TableHead className="text-right">Saldo em livro</TableHead>
                  <TableHead className="text-right">Diferença</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saldos
                  .filter((s) => saldoBancoInformado(s.conta.id) !== null)
                  .map((s) => {
                    const dif = diferencaBancoLivro(s)
                    const divergente = Math.abs(dif.valor) >= 0.005
                    return (
                      <TableRow key={s.conta.id}>
                        <TableCell className="font-medium">{rotuloConta(s.conta)}</TableCell>
                        <TableCell className="text-right">
                          {formatarMoedaBrl(saldoBancoInformado(s.conta.id) || 0)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatarMoedaBrl(s.saldoAtual)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-semibold ${
                            divergente ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          {formatarMoedaBrl(dif.valor)}
                          {divergente ? ' (divergência)' : ' (conferido)'}
                        </TableCell>
                      </TableRow>
                    )
                  })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Movimentos */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Conta</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead>Plano de contas</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Conciliado</TableHead>
                <TableHead className="print:hidden">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando && (
                <TableRow>
                  <TableCell colSpan={8} className="py-6 text-center text-muted-foreground">
                    Carregando movimentos…
                  </TableCell>
                </TableRow>
              )}
              {!carregando && movimentosFiltrados.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-6 text-center text-muted-foreground">
                    Nenhum movimento encontrado com os filtros atuais.
                  </TableCell>
                </TableRow>
              )}
              {movimentosFiltrados.map((m) => {
                const conta = m.expand?.conta_bancaria
                const ehEntradaTransferencia =
                  m.tipo === 'transferencia' && (m.transferencia_id || '').startsWith('e|')
                const saida =
                  m.tipo === 'retirada' || (m.tipo === 'transferencia' && !ehEntradaTransferencia)
                return (
                  <TableRow
                    key={m.id}
                    className="cursor-pointer"
                    title="Duplo clique concilia/desconcilia o movimento"
                    onDoubleClick={(e) => {
                      // O checkbox já trata o clique próprio: sem este guard, um
                      // duplo clique sobre o checkbox dispararia três alternâncias.
                      if ((e.target as HTMLElement).closest('[data-concilia-cell]')) return
                      void alternarConciliacao(m)
                    }}
                  >
                    <TableCell>{formatarDataBr(m.data)}</TableCell>
                    <TableCell>{rotuloConta(conta)}</TableCell>
                    <TableCell>
                      {m.tipo === 'deposito' && 'Depósito'}
                      {m.tipo === 'retirada' && 'Retirada'}
                      {m.tipo === 'transferencia' &&
                        (saida ? 'Transferência (saída)' : 'Transferência (entrada)')}
                    </TableCell>
                    <TableCell>{m.descricao || '—'}</TableCell>
                    <TableCell>
                      {m.expand?.plano_conta
                        ? `${m.expand.plano_conta.codigo || ''} ${m.expand.plano_conta.nome || ''}`.trim()
                        : '—'}
                    </TableCell>
                    <TableCell
                      className={`text-right ${saida ? 'text-red-600' : 'text-emerald-600'}`}
                    >
                      {saida ? '−' : '+'}
                      {formatarMoedaBrl(Number(m.valor) || 0)}
                    </TableCell>
                    <TableCell data-concilia-cell>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={Boolean(m.conciliado)}
                          onCheckedChange={() => void alternarConciliacao(m)}
                          disabled={alternandoId === m.id}
                          aria-label={
                            m.conciliado
                              ? `Desconciliar movimento de ${formatarDataBr(m.data)}`
                              : `Conciliar movimento de ${formatarDataBr(m.data)}`
                          }
                        />
                        {m.conciliado ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-100 text-emerald-800 border-emerald-200"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                            Sim
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-100 text-amber-800 border-amber-200"
                          >
                            Pendente
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="print:hidden">
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={m.tipo === 'transferencia'}
                          onClick={() => {
                            setMovimentoEdicao(m)
                            setModalMovimentoAberto(true)
                          }}
                          aria-label={`Editar movimento de ${formatarDataBr(m.data)}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs text-destructive"
                          onClick={() => excluirMovimento(m)}
                          aria-label={`Excluir movimento de ${formatarDataBr(m.data)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
              {movimentosFiltrados.length > 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-semibold">
                    Total filtrado
                  </TableCell>
                  <TableCell
                    className={`text-right font-bold ${
                      totalFiltrado < 0 ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {formatarMoedaBrl(totalFiltrado)}
                  </TableCell>
                  <TableCell colSpan={2} />
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <p className="text-right text-[10px] text-muted-foreground">
          Emitido em {formatarDataBr(new Date().toISOString())} · Análise Econômica, Financeira e
          Tributária
        </p>
      </div>

      {/* Gráfico da conta selecionada */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Evolução da conta
            </span>
            <Select value={contaGraficoEfetiva} onValueChange={setContaGrafico}>
              <SelectTrigger className="h-8 w-[260px]" aria-label="Conta para o gráfico">
                <SelectValue placeholder="Selecione a conta" />
              </SelectTrigger>
              <SelectContent>
                {saldosAtivos.map((s) => (
                  <SelectItem key={s.conta.id} value={s.conta.id}>
                    {rotuloConta(s.conta)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {contaGraficoEfetiva && saldoGrafico ? (
            <GraficoMovimentosBancarios
              movimentos={movimentosFiltrados}
              contaId={contaGraficoEfetiva}
              saldoInicial={Number(saldoGrafico.conta.saldo_inicial) || 0}
            />
          ) : (
            <div className="flex items-center justify-center rounded-md border border-dashed py-16 text-sm text-muted-foreground">
              Cadastre uma conta para ver o gráfico de evolução.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modais */}
      <ModalContaBancaria
        aberto={modalContaAberto}
        onFechar={() => setModalContaAberto(false)}
        conta={contaEdicao}
        empresaId={empresaId}
        onSalvo={recarregar}
      />
      <ModalMovimentoBancario
        aberto={modalMovimentoAberto}
        onFechar={() => setModalMovimentoAberto(false)}
        movimento={movimentoEdicao}
        contas={contas.filter((c) => c.ativo !== false)}
        empresaId={empresaId}
        onSalvo={recarregar}
      />
    </div>
  )
}

export default GerencialControleBancario
