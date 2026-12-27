/**
 * Caixa Projetado + Aging de Recebíveis (módulo Financeiro / Gestão Financeira).
 *
 * Rota /gerencial/caixa-projetado, módulo gerencial_caixa_projetado.
 *
 * O que esta tela responde e nenhuma outra respondia: "com o que já está em
 * carteira (a receber) e a pagar, quando o meu caixa aperta?" O sistema tinha
 * DRE (competência, sobre lançamentos) e Tesouraria (caixa realizado, só o que
 * já foi baixado) — nunca a ponte entre os dois.
 *
 * Fontes (todas já existentes, nenhuma coleção nova):
 *  - config_saldo_inicial  → saldo de abertura do ano
 *  - baixas_titulos        → entradas/saídas REALIZADAS até a data-base
 *  - lancamentos_caixa     → movimentos manuais de caixa até a data-base
 *  - titulos_receber/pagar → saldo EM ABERTO (aging + projeção)
 *
 * Empresa resolvida pelo FilterContext (selectedEmpresaId / empresasIdsAtivas) —
 * nunca useParams().id. Impressão/Excel saem do mesmo DOM do elemento
 * '-document' (padrão BotaoExportarExcel + ControleOrientacaoImpressao).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CircleDollarSign,
  Printer,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { ControleOrientacaoImpressao, ImpressaoAjusteLargura } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { formatarMoedaBrl } from '@/lib/inputValorBrl'
import { formatarDataBr } from '@/components/financeiro/formatarDatas'
import {
  caixaService,
  titulosService,
  type BaixaRecord,
  type LancamentoCaixaRecord,
  type TituloComBaixas,
} from '@/services/titulosService'
import {
  calcularCaixaProjetado,
  classificarRiscoCaixa,
  type CaixaProjetadoResultado,
  type FaixaAging,
  type TituloAgingBase,
} from '@/lib/caixaProjetadoCalculo'
import type { EmpresaRecord } from '@/types/finance'

const DOCUMENT_ID = 'gerencial-caixa-projetado-document'
const TITULO_RELATORIO = 'Caixa Projetado e Aging de Recebíveis'
const NOME_ARQUIVO = 'caixa-projetado-aging'

const META_RISCO: Record<
  ReturnType<typeof classificarRiscoCaixa>,
  { rotulo: string; classe: string; descricao: string }
> = {
  critico: {
    rotulo: 'Crítico',
    classe: 'bg-red-100 text-red-800 border-red-200',
    descricao: 'O caixa fica negativo já no mês corrente da projeção.',
  },
  atencao: {
    rotulo: 'Atenção',
    classe: 'bg-amber-100 text-amber-800 border-amber-200',
    descricao: 'O caixa fica negativo dentro do horizonte projetado.',
  },
  confortavel: {
    rotulo: 'Confortável',
    classe: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    descricao: 'O caixa se mantém positivo em todo o horizonte projetado.',
  },
  indefinido: {
    rotulo: 'Sem dados',
    classe: 'bg-slate-100 text-slate-700 border-slate-200',
    descricao: 'Não há horizonte de projeção para avaliar.',
  },
}

/** Data-base da análise: hoje, limitado ao exercício selecionado no filtro. */
function calcularDataBase(ano: number): string {
  const hoje = new Date()
  const isoHoje = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(
    hoje.getDate(),
  ).padStart(2, '0')}`
  if (!ano) return isoHoje
  if (hoje.getFullYear() === ano) return isoHoje
  if (hoje.getFullYear() > ano) return `${ano}-12-31`
  return `${ano}-01-01`
}

export default function CaixaProjetado() {
  const { toast } = useToast()
  const {
    selectedEmpresaId,
    empresasIdsAtivas,
    selectedEmpresa,
    isGrupoAtivo,
    grupoAtivo,
    selectedAno,
  } = useFilter()
  const { user } = useAuth()

  const idsEmpresas = useMemo(
    () =>
      empresasIdsAtivas.length ? empresasIdsAtivas : selectedEmpresaId ? [selectedEmpresaId] : [],
    [empresasIdsAtivas, selectedEmpresaId],
  )
  const idsKey = idsEmpresas.join('|')
  const exercicio = selectedAno || new Date().getFullYear()
  const dataBase = useMemo(() => calcularDataBase(exercicio), [exercicio])

  const [horizonte, setHorizonte] = useState(6)
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)

  const [baixasReceber, setBaixasReceber] = useState<BaixaRecord[]>([])
  const [baixasPagar, setBaixasPagar] = useState<BaixaRecord[]>([])
  const [lancamentosCaixa, setLancamentosCaixa] = useState<LancamentoCaixaRecord[]>([])
  const [titulosReceber, setTitulosReceber] = useState<TituloComBaixas[]>([])
  const [titulosPagar, setTitulosPagar] = useState<TituloComBaixas[]>([])
  const [saldoInicial, setSaldoInicial] = useState(0)

  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  useRealtimeDebounced(
    ['baixas_titulos', 'lancamentos_caixa', 'titulos_pagar', 'titulos_receber'],
    () => recarregar(),
    !!idsEmpresas.length,
  )

  useEffect(() => {
    if (!idsEmpresas.length) {
      setBaixasReceber([])
      setBaixasPagar([])
      setLancamentosCaixa([])
      setTitulosReceber([])
      setTitulosPagar([])
      setSaldoInicial(0)
      setCarregando(false)
      return
    }
    let cancelado = false
    setCarregando(true)

    const empresaUnica =
      selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-') ? selectedEmpresaId : ''

    Promise.all([
      titulosService.listarBaixas('receber', idsEmpresas),
      titulosService.listarBaixas('pagar', idsEmpresas),
      caixaService.listarLancamentos(idsEmpresas),
      titulosService.listarTodos('receber', idsEmpresas),
      titulosService.listarTodos('pagar', idsEmpresas),
      empresaUnica
        ? caixaService.obterSaldoInicial(empresaUnica, exercicio).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([bxRec, bxPag, lancs, titRec, titPag, saldoRec]) => {
        if (cancelado) return
        // Saldo em aberto por título = valor − baixas (mesma regra do módulo Financeiro).
        const totalBaixadoPorTitulo = (baixas: BaixaRecord[]) => {
          const mapa: Record<string, number> = {}
          for (const b of baixas) {
            mapa[b.titulo_id] = (mapa[b.titulo_id] || 0) + (Number(b.valor_pago) || 0)
          }
          return mapa
        }
        const montar = (titulos: typeof titRec, baixas: BaixaRecord[]): TituloComBaixas[] => {
          const mapa = totalBaixadoPorTitulo(baixas)
          return titulos.map((t) => {
            const totalBaixado = mapa[t.id] || 0
            const saldo = Math.max(0, (Number(t.valor) || 0) - totalBaixado)
            const vencido = t.vencimento ? t.vencimento.slice(0, 10) < dataBase : false
            const status: TituloComBaixas['status'] =
              saldo <= 0.004
                ? 'pago'
                : totalBaixado > 0
                  ? 'pago_parcial'
                  : vencido
                    ? 'atrasado'
                    : 'aberto'
            return { titulo: t, totalBaixado, saldo, status }
          })
        }

        setBaixasReceber(bxRec)
        setBaixasPagar(bxPag)
        setLancamentosCaixa(lancs)
        setTitulosReceber(montar(titRec, bxRec))
        setTitulosPagar(montar(titPag, bxPag))
        setSaldoInicial(Number(saldoRec?.saldo_inicial) || 0)
      })
      .catch(() => {
        if (!cancelado) {
          toast({
            variant: 'destructive',
            title: 'Falha ao carregar o caixa projetado',
            description: 'Não foi possível ler títulos, baixas e lançamentos de caixa.',
          })
        }
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })

    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, exercicio, dataBase, versao])

  const resultado: CaixaProjetadoResultado = useMemo(() => {
    // Realizados até a data-base (baixa entra pelo mês de pagamento; manual pela data).
    const ateDataBase = (dataIso?: string) => (dataIso || '').slice(0, 10) <= dataBase

    const entradasRealizadas =
      baixasReceber
        .filter((b) => b.tipo === 'receber' && ateDataBase(b.data_pagamento))
        .reduce((s, b) => s + (Number(b.valor_pago) || 0), 0) +
      lancamentosCaixa
        .filter((l) => l.tipo === 'entrada' && ateDataBase(l.data))
        .reduce((s, l) => s + (Number(l.valor) || 0), 0)

    const saidasRealizadas =
      baixasPagar
        .filter((b) => b.tipo === 'pagar' && ateDataBase(b.data_pagamento))
        .reduce((s, b) => s + (Number(b.valor_pago) || 0), 0) +
      lancamentosCaixa
        .filter((l) => l.tipo === 'saida' && ateDataBase(l.data))
        .reduce((s, l) => s + (Number(l.valor) || 0), 0)

    const paraAging = (titulos: TituloComBaixas[]): TituloAgingBase[] =>
      titulos
        .filter((t) => t.saldo > 0.004)
        .map((t) => ({
          id: t.titulo.id,
          parte: t.titulo.parte,
          descricao: t.titulo.descricao,
          vencimento: (t.titulo.vencimento || '').slice(0, 10),
          saldo: t.saldo,
        }))

    return calcularCaixaProjetado({
      dataBase,
      saldoInicial,
      entradasRealizadas,
      saidasRealizadas,
      recebiveis: paraAging(titulosReceber),
      pagaveis: paraAging(titulosPagar),
      mesesProjecao: horizonte,
    })
  }, [
    dataBase,
    saldoInicial,
    baixasReceber,
    baixasPagar,
    lancamentosCaixa,
    titulosReceber,
    titulosPagar,
    horizonte,
  ])

  const risco = classificarRiscoCaixa(resultado)
  const metaRisco = META_RISCO[risco]

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || '—'

  const dadosGrafico = resultado.projecao.map((p) => ({
    mes: p.rotulo,
    entradas: p.entradas,
    saidas: p.saidas,
    saldoAcumulado: p.saldoAcumulado,
  }))

  if (!idsEmpresas.length) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Selecione uma empresa no filtro global para projetar o caixa.
        </CardContent>
      </Card>
    )
  }

  const tabelaAging = (faixas: FaixaAging[], titulo: string, total: number) => (
    <div className="space-y-2">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {titulo}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Faixa</TableHead>
            <TableHead className="text-right">Títulos</TableHead>
            <TableHead className="text-right">Valor</TableHead>
            <TableHead className="text-right">% do total</TableHead>
            {titulo === 'Contas a receber' && (
              <>
                <TableHead className="text-right">PDD %</TableHead>
                <TableHead className="text-right">PDD</TableHead>
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {faixas.map((f) => (
            <TableRow key={f.faixa}>
              <TableCell className="whitespace-nowrap">{f.faixa}</TableCell>
              <TableCell className="text-right">{f.quantidade}</TableCell>
              <TableCell className="text-right">{formatarMoedaBrl(f.valor)}</TableCell>
              <TableCell className="text-right">{f.percentual.toFixed(1)}%</TableCell>
              {titulo === 'Contas a receber' && (
                <>
                  <TableCell className="text-right">{f.percentualPdd}%</TableCell>
                  <TableCell className="text-right">{formatarMoedaBrl(f.pdd)}</TableCell>
                </>
              )}
            </TableRow>
          ))}
          <TableRow className="font-semibold">
            <TableCell>Total</TableCell>
            <TableCell className="text-right">
              {faixas.reduce((s, f) => s + f.quantidade, 0)}
            </TableCell>
            <TableCell className="text-right">{formatarMoedaBrl(total)}</TableCell>
            <TableCell className="text-right">100,0%</TableCell>
            {titulo === 'Contas a receber' && (
              <>
                <TableCell className="text-right">—</TableCell>
                <TableCell className="text-right">
                  {formatarMoedaBrl(resultado.pddSugerido)}
                </TableCell>
              </>
            )}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )

  return (
    <div className="space-y-4">
      <ImpressaoAjusteLargura />

      {/* Cabeçalho + ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">{TITULO_RELATORIO}</h1>
          <p className="text-sm text-muted-foreground">
            {entidadeNome} · Data-base {formatarDataBr(dataBase)} · Horizonte de {horizonte} meses
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(horizonte)} onValueChange={(v) => setHorizonte(Number(v))}>
            <SelectTrigger className="h-8 w-[150px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[3, 6, 12, 18, 24].map((m) => (
                <SelectItem key={m} value={String(m)}>
                  {m} meses
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={recarregar} disabled={carregando}>
            <RefreshCw className="mr-1 h-4 w-4" aria-hidden="true" />
            Atualizar
          </Button>
          <ControleOrientacaoImpressao />
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" aria-hidden="true" />
            Imprimir
          </Button>
          <BotaoExportarExcel
            documentId={DOCUMENT_ID}
            tituloRelatorio={TITULO_RELATORIO}
            nomeBaseArquivo={NOME_ARQUIVO}
            exercicio={exercicio}
            desabilitado={carregando}
          />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" /> Saldo em caixa hoje
            </p>
            <p
              className={`text-lg font-bold ${
                resultado.saldoAtual >= 0 ? 'text-slate-800' : 'text-red-600'
              }`}
            >
              {formatarMoedaBrl(resultado.saldoAtual)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Saldo inicial {formatarMoedaBrl(resultado.saldoInicial)} + realizados
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> A receber em aberto
            </p>
            <p className="text-lg font-bold text-emerald-600">
              {formatarMoedaBrl(resultado.totalAReceber)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Líquido de PDD: {formatarMoedaBrl(resultado.recebiveisLiquidos)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" /> A pagar em aberto
            </p>
            <p className="text-lg font-bold text-red-600">
              {formatarMoedaBrl(resultado.totalAPagar)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Posição líquida de carteira: {formatarMoedaBrl(resultado.posicaoLiquida)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" /> Menor saldo do
              horizonte
            </p>
            <p
              className={`text-lg font-bold ${
                (resultado.menorSaldo?.valor || 0) >= 0 ? 'text-slate-800' : 'text-red-600'
              }`}
            >
              {formatarMoedaBrl(resultado.menorSaldo?.valor)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {resultado.menorSaldo?.rotulo || '—'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Alerta de risco */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        <Badge className={metaRisco.classe}>{metaRisco.rotulo}</Badge>
        <span className="text-sm text-slate-700">{metaRisco.descricao}</span>
        {resultado.mesesAteCaixaNegativo !== null && (
          <span className="text-sm text-slate-700">
            · Caixa negativo em{' '}
            <strong>
              {resultado.mesesAteCaixaNegativo === 0
                ? 'já'
                : `${resultado.mesesAteCaixaNegativo} ${
                    resultado.mesesAteCaixaNegativo === 1 ? 'mês' : 'meses'
                  }`}
            </strong>
          </span>
        )}
        {resultado.vencidoMaisAntigo && (
          <span className="flex items-center gap-1 text-sm text-slate-700">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            Título vencido mais antigo: {resultado.vencidoMaisAntigo.diasAtraso} dias (
            {resultado.vencidoMaisAntigo.tipo === 'receber' ? 'a receber' : 'a pagar'}) ·{' '}
            {formatarMoedaBrl(resultado.vencidoMaisAntigo.valor)}
          </span>
        )}
      </div>

      {/* Documento do relatório (impressão + Excel leem este DOM) */}
      <div id={DOCUMENT_ID} className="impressao-pagina-shell space-y-3">
        <div className="border-b pb-2">
          <h2 className="text-base font-bold text-slate-800">{TITULO_RELATORIO}</h2>
          <p className="text-xs text-muted-foreground">
            {entidadeNome} · Data-base {formatarDataBr(dataBase)} · Saldo inicial{' '}
            {formatarMoedaBrl(resultado.saldoInicial)}
          </p>
        </div>

        {/* Projeção mês a mês */}
        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Projeção de entradas × saídas e saldo acumulado
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dadosGrafico} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="mes"
                  tick={{ fontSize: 10 }}
                  interval={0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis hide />
                <RechartsTooltip
                  formatter={(v: number | string) => formatarMoedaBrl(Number(v))}
                  labelFormatter={(l: unknown) => `Mês: ${String(l)}`}
                />
                <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                <Bar
                  dataKey="entradas"
                  name="Entradas previstas"
                  fill="#10b981"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="saidas"
                  name="Saídas previstas"
                  fill="#f59e0b"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="saldoAcumulado"
                  name="Saldo acumulado"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tabela da projeção */}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mês</TableHead>
              <TableHead className="text-right">Entradas previstas</TableHead>
              <TableHead className="text-right">Saídas previstas</TableHead>
              <TableHead className="text-right">Saldo do mês</TableHead>
              <TableHead className="text-right">Saldo acumulado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregando && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Carregando…
                </TableCell>
              </TableRow>
            )}
            {!carregando && resultado.projecao.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  Sem horizonte de projeção.
                </TableCell>
              </TableRow>
            )}
            {resultado.projecao.map((p) => (
              <TableRow key={p.mesChave}>
                <TableCell className="whitespace-nowrap font-medium">{p.rotulo}</TableCell>
                <TableCell className="text-right text-emerald-700">
                  {formatarMoedaBrl(p.entradas)}
                </TableCell>
                <TableCell className="text-right text-red-600">
                  {formatarMoedaBrl(p.saidas)}
                </TableCell>
                <TableCell
                  className={`text-right ${p.saldoMes >= 0 ? 'text-slate-700' : 'text-red-600'}`}
                >
                  {formatarMoedaBrl(p.saldoMes)}
                </TableCell>
                <TableCell
                  className={`text-right font-semibold ${
                    p.saldoAcumulado >= 0 ? 'text-slate-800' : 'text-red-600'
                  }`}
                >
                  {formatarMoedaBrl(p.saldoAcumulado)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* Aging */}
        <div className="grid gap-4 lg:grid-cols-2">
          {tabelaAging(resultado.agingReceber, 'Contas a receber', resultado.totalAReceber)}
          {tabelaAging(resultado.agingPagar, 'Contas a pagar', resultado.totalAPagar)}
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Como ler: o saldo de partida é o saldo inicial do ano mais o que já foi efetivamente
          recebido e pago até a data-base. As entradas e saídas previstas vêm do saldo em aberto dos
          títulos, alocado no mês do vencimento; títulos já vencidos entram no primeiro mês
          (premissa de cobrança e pagamento imediatos). A PDD é uma estimativa gerencial de perda
          esperada por faixa de atraso (0% a vencer, 2% até 30 dias, 5% até 60, 15% até 90 e 40%
          acima de 90) e não representa lançamento contábil.
        </p>
      </div>
    </div>
  )
}
