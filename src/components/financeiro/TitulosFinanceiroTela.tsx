/**
 * Tela compartilhada de Contas a Pagar / Contas a Receber (módulo Financeiro).
 * Parametrizada pelo tipo do título — as páginas são wrappers finos.
 *
 * Empresa resolvida pelo FilterContext (selectedEmpresaId/empresasIdsAtivas) —
 * NUNCA useParams().id. Impressão/Excel saem do mesmo DOM do elemento
 * '-document' (padrão BotaoExportarExcel + ControleOrientacaoImpressao).
 *
 * ALTERAÇÕES DE 30/12/2026 (relato: "informo o fornecedor e o código de barras
 * e a tela sai / a busca do plano de contas faz a tela sair"):
 *
 * 1. CARGA PESADA NA ABERTURA. O carregamento das contas do plano usava
 *    fetchAllRecords de plano_contas com `expand=conta` e perPage 500: com o
 *    plano de uma empresa grande isso levava ~22s (medido no log do servidor),
 *    prendendo a tela e segurando os modais. Agora a lista de contas do título
 *    é montada a partir das CONTAS da empresa (1 consulta em 'contas', sem
 *    expand), e o vínculo com plano_contas só é lido para descobrir o centro
 *    sugerido — e apenas quando a tela de fato precisa dele.
 *
 * 2. RE-RENDER EM RAJADA. O efeito de contas/centros dependia de `idsEmpresas`
 *    (array novo a cada render do FilterContext) e disparava de novo a cada
 *    evento realtime, o que remontava a árvore no meio de um cadastro. A
 *    dependência passou a ser a chave estável `idsKey`.
 *
 * 3. LAYOUT. Cabeçalho com identidade do período, quatro cartões de indicador,
 *    filtros em faixa única e tabela com cabeçalho fixo; o estado vazio e o
 *    aviso de plano ausente ganharam cartão próprio.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarClock,
  CheckCircle2,
  FileCode2,
  Pencil,
  Plus,
  Printer,
  ScanLine,
  Trash2,
  Wallet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { useAuth } from '@/contexts/AuthContext'
import { ControleOrientacaoImpressao, ImpressaoAjusteLargura } from '@/lib/impressao'
import { BotaoExportarExcel } from '@/components/BotaoExportarExcel'
import { formatarMoedaBrl } from '@/lib/inputValorBrl'
import { formatarDataBr } from './formatarDatas'
import {
  carregarCentros,
  carregarContasPlano,
  useTitulosFinanceiro,
  type CentroOpcao,
  type ContaPlanoOpcao,
} from './useTitulosFinanceiro'
import { ModalTituloFinanceiro } from './ModalTituloFinanceiro'
import { ModalLeitorBoleto } from './ModalLeitorBoleto'
import { ModalBaixaTitulo } from './ModalBaixaTitulo'
import { ModalImportarXmlNfe } from './ModalImportarXmlNfe'
import { contasBancariasService } from '@/services/controleBancarioService'
import { fornecedoresService } from '@/services/gestaoFinanceiraService'
import type { FornecedorRecord } from '@/types/gestaoFinanceira'
import type { ContaBancariaLike } from '@/lib/matchContaBancaria'
import type { BoletoInterpretado } from '@/lib/boletoFebraban'
import {
  titulosService,
  type StatusTitulo,
  type TituloComBaixas,
  type TituloRecord,
  type TipoTitulo,
} from '@/services/titulosService'

const STATUS_META: Record<StatusTitulo, { label: string; badge: string }> = {
  aberto: { label: 'Aberto', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  pago_parcial: { label: 'Parcial', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  pago: { label: 'Pago', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  atrasado: { label: 'Atrasado', badge: 'bg-red-100 text-red-800 border-red-200' },
}

interface Props {
  tipo: TipoTitulo
  tituloRelatorio: string
  nomeBaseArquivo: string
  documentId: string
}

export function TitulosFinanceiroTela({
  tipo,
  tituloRelatorio,
  nomeBaseArquivo,
  documentId,
}: Props) {
  const isPagar = tipo === 'pagar'
  const isPagarTipo = isPagar
  const rotuloParte = isPagar ? 'Fornecedor/credor' : 'Cliente'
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

  const empresaIdParaTitulo =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
      ? selectedEmpresaId
      : idsEmpresas[0] || ''

  const { titulos, baixas, carregando, recarregar, excluirBaixa } = useTitulosFinanceiro(
    tipo,
    idsEmpresas,
    selectedEmpresaId || '',
    user?.id || '',
  )

  const [contas, setContas] = useState<ContaPlanoOpcao[]>([])
  const [centros, setCentros] = useState<CentroOpcao[]>([])
  const [contasBancarias, setContasBancarias] = useState<ContaBancariaLike[]>([])
  const [fornecedores, setFornecedores] = useState<FornecedorRecord[]>([])
  const [versaoFornecedores, setVersaoFornecedores] = useState(0)
  const [importarXmlAberto, setImportarXmlAberto] = useState(false)

  useEffect(() => {
    if (!isPagarTipo || !idsKey) {
      setFornecedores([])
      return
    }
    let ativo = true
    fornecedoresService
      .listar(idsEmpresas)
      .then((lista) => {
        if (ativo) setFornecedores(lista)
      })
      .catch(() => {
        if (ativo) setFornecedores([])
      })
    return () => {
      ativo = false
    }
    // idsKey é a chave estável; idsEmpresas é recriado a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPagarTipo, idsKey, versaoFornecedores])

  // Contas do plano e centros: dependem só da chave de empresas + do tipo.
  useEffect(() => {
    if (!idsKey) return
    let ativo = true
    Promise.all([carregarContasPlano(idsEmpresas, tipo), carregarCentros(idsEmpresas)]).then(
      ([cs, ct]) => {
        if (!ativo) return
        setContas(cs)
        setCentros(ct)
      },
    )
    return () => {
      ativo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, tipo])

  useEffect(() => {
    if (!idsKey) return
    let ativo = true
    contasBancariasService
      .getAll({ empresasIds: idsEmpresas })
      .then((lista) => {
        if (ativo) setContasBancarias(lista as unknown as ContaBancariaLike[])
      })
      .catch(() => {
        if (ativo) setContasBancarias([])
      })
    return () => {
      ativo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  const [statusFiltro, setStatusFiltro] = useState<'todos' | StatusTitulo>('todos')
  const [vencDe, setVencDe] = useState('')
  const [vencAte, setVencAte] = useState('')
  const [contaFiltro, setContaFiltro] = useState('todos')

  const filtrados = useMemo(
    () =>
      titulos.filter((t) => {
        if (statusFiltro !== 'todos' && t.status !== statusFiltro) return false
        if (contaFiltro !== 'todos' && t.titulo.plano_conta !== contaFiltro) return false
        const venc = t.titulo.vencimento?.slice(0, 10) || ''
        if (vencDe && venc < vencDe) return false
        if (vencAte && venc > vencAte) return false
        return true
      }),
    [titulos, statusFiltro, contaFiltro, vencDe, vencAte],
  )

  const kpis = useMemo(() => {
    let totalAberto = 0
    let totalVencido = 0
    let totalPeriodo = 0
    for (const t of filtrados) {
      totalPeriodo += Number(t.titulo.valor) || 0
      if (t.status !== 'pago') totalAberto += t.saldo
      if (t.status === 'atrasado') totalVencido += t.saldo
    }
    const mesChave = new Date().toISOString().slice(0, 7)
    const pagoMes = baixas
      .filter((b) => (b.data_pagamento || '').slice(0, 7) === mesChave)
      .reduce((s, b) => s + (Number(b.valor_pago) || 0), 0)
    return { totalAberto, totalVencido, pagoMes, totalPeriodo }
  }, [filtrados, baixas])

  const [modalTituloAberto, setModalTituloAberto] = useState(false)
  const [tituloEdicao, setTituloEdicao] = useState<TituloRecord | null>(null)
  const [itemBaixa, setItemBaixa] = useState<TituloComBaixas | null>(null)

  // Leitor de boleto fora do Dialog do título, para não derrubar o formulário.
  const [leitorBoletoAberto, setLeitorBoletoAberto] = useState(false)
  const [boletoPendente, setBoletoPendente] = useState<BoletoInterpretado | null>(null)

  function abrirLeitorBoleto() {
    setLeitorBoletoAberto(true)
  }

  function usarBoletoLido(_linha: string, dados: BoletoInterpretado) {
    setBoletoPendente(dados)
    setLeitorBoletoAberto(false)
    if (!modalTituloAberto) {
      setTituloEdicao(null)
    }
    setModalTituloAberto(true)
    toast({
      title: 'Boleto capturado',
      description:
        'Valor e vencimento preenchidos. Complete fornecedor, descrição e a conta do Plano de Contas para gravar.',
    })
  }

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome_fantasia || selectedEmpresa?.nome || '—'

  const periodoLabel =
    vencDe || vencAte
      ? `Vencimentos: ${vencDe ? formatarDataBr(vencDe) : 'início'} a ${vencAte ? formatarDataBr(vencAte) : 'fim'}`
      : 'Todos os vencimentos'

  function abrirNovo() {
    setTituloEdicao(null)
    setModalTituloAberto(true)
  }

  async function excluirTitulo(t: TituloComBaixas) {
    if (
      !window.confirm(
        `Excluir o título de ${t.titulo.parte} (${formatarMoedaBrl(t.titulo.valor)})? As baixas registradas também serão excluídas.`,
      )
    )
      return
    try {
      await titulosService.excluirComBaixas(tipo, t.titulo.id)
      toast({ title: 'Título excluído com sucesso' })
      recarregar()
    } catch {
      toast({ title: 'Erro ao excluir título', variant: 'destructive' })
    }
  }

  if (!idsEmpresas.length) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Selecione uma empresa no filtro global para acessar {tituloRelatorio.toLowerCase()}.
        </CardContent>
      </Card>
    )
  }

  const cartoes = [
    {
      rotulo: 'Total em aberto',
      valor: formatarMoedaBrl(kpis.totalAberto),
      classe: 'text-slate-800',
      icone: Wallet,
      corIcone: 'text-blue-600 bg-blue-50',
    },
    {
      rotulo: 'Vencido',
      valor: formatarMoedaBrl(kpis.totalVencido),
      classe: kpis.totalVencido > 0 ? 'text-red-600' : 'text-slate-800',
      icone: AlertTriangle,
      corIcone: kpis.totalVencido > 0 ? 'text-red-600 bg-red-50' : 'text-slate-500 bg-slate-100',
    },
    {
      rotulo: isPagar ? 'Pago no mês' : 'Recebido no mês',
      valor: formatarMoedaBrl(kpis.pagoMes),
      classe: 'text-emerald-600',
      icone: CheckCircle2,
      corIcone: 'text-emerald-600 bg-emerald-50',
    },
    {
      rotulo: 'Total do período',
      valor: formatarMoedaBrl(kpis.totalPeriodo),
      classe: 'text-slate-800',
      icone: isPagar ? ArrowUpCircle : ArrowDownCircle,
      corIcone: 'text-indigo-600 bg-indigo-50',
    },
  ]

  return (
    <div className="space-y-4">
      <ImpressaoAjusteLargura />

      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-700">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0B1F3A]">{tituloRelatorio}</h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{entidadeNome}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {periodoLabel}
              </span>
              {selectedAno ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Exercício {selectedAno}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={abrirNovo}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Novo título
          </Button>
          {isPagarTipo && (
            <Button size="sm" variant="outline" onClick={() => setLeitorBoletoAberto(true)}>
              <ScanLine className="mr-1 h-4 w-4" aria-hidden="true" />
              Ler boleto
            </Button>
          )}
          <ControleOrientacaoImpressao />
          {isPagarTipo && (
            <Button size="sm" variant="outline" onClick={() => setImportarXmlAberto(true)}>
              <FileCode2 className="mr-1 h-4 w-4" aria-hidden="true" />
              Importar XML
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" aria-hidden="true" />
            Imprimir
          </Button>
          <BotaoExportarExcel
            documentId={documentId}
            tituloRelatorio={tituloRelatorio}
            nomeBaseArquivo={nomeBaseArquivo}
            exercicio={selectedAno}
            desabilitado={carregando}
          />
        </div>
      </div>

      {/* Aviso: sem plano de contas não há título */}
      {isPagarTipo && !carregando && contas.length === 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex gap-3 py-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Esta empresa não tem Plano de Contas cadastrado
              </p>
              <p className="mt-1 text-sm text-amber-800">
                A conta do Plano de Contas é obrigatória em todo título. Sem ela o boleto é lido e o
                valor e o vencimento aparecem na tela, mas o título{' '}
                <strong>não pode ser gravado</strong>. Cadastre o plano desta empresa — ou copie o
                de outra empresa — antes de lançar contas a pagar.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => (window.location.href = '/plano-contas')}>
                  Cadastrar Plano de Contas
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => (window.location.href = '/empresas')}
                >
                  Ver Empresas
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Indicadores */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cartoes.map((c) => {
          const Icone = c.icone
          return (
            <Card key={c.rotulo} className="border-slate-200 shadow-xs">
              <CardContent className="flex items-center gap-3 py-4">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${c.corIcone}`}
                >
                  <Icone className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    {c.rotulo}
                  </p>
                  <p className={`truncate text-lg font-bold ${c.classe}`}>{c.valor}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Filtros */}
      <Card className="border-slate-200 shadow-xs">
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-status" className="text-xs">
              Status
            </Label>
            <Select
              value={statusFiltro}
              onValueChange={(v) => setStatusFiltro(v as 'todos' | StatusTitulo)}
            >
              <SelectTrigger id="fin-filtro-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="aberto">Aberto</SelectItem>
                <SelectItem value="pago_parcial">Parcial</SelectItem>
                <SelectItem value="pago">Pago</SelectItem>
                <SelectItem value="atrasado">Atrasado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-venc-de" className="text-xs">
              Vencimento de
            </Label>
            <Input
              id="fin-filtro-venc-de"
              type="date"
              value={vencDe}
              onChange={(e) => setVencDe(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-venc-ate" className="text-xs">
              Vencimento até
            </Label>
            <Input
              id="fin-filtro-venc-ate"
              type="date"
              value={vencAte}
              onChange={(e) => setVencAte(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5 lg:col-span-2">
            <Label htmlFor="fin-filtro-conta" className="text-xs">
              Conta do Plano de Contas
            </Label>
            <Select value={contaFiltro} onValueChange={setContaFiltro}>
              <SelectTrigger id="fin-filtro-conta">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas</SelectItem>
                {contas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.codigo} — {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Documento do relatório (impressão + Excel leem este DOM) */}
      <div id={documentId} className="impressao-pagina-shell space-y-3">
        <div className="border-b pb-2">
          <h2 className="text-base font-bold text-slate-800">{tituloRelatorio}</h2>
          <p className="text-xs text-muted-foreground">
            {entidadeNome} · {periodoLabel}
            {selectedAno ? ` · Exercício ${selectedAno}` : ''}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div>
            <span className="text-muted-foreground">Total em aberto: </span>
            <span className="font-semibold">{formatarMoedaBrl(kpis.totalAberto)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Vencido: </span>
            <span className="font-semibold">{formatarMoedaBrl(kpis.totalVencido)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">
              {isPagar ? 'Pago no mês' : 'Recebido no mês'}:{' '}
            </span>
            <span className="font-semibold">{formatarMoedaBrl(kpis.pagoMes)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Total do período: </span>
            <span className="font-semibold">{formatarMoedaBrl(kpis.totalPeriodo)}</span>
          </div>
        </div>

        <Card className="overflow-hidden border-slate-200 shadow-xs">
          <div className="max-h-[60vh] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-slate-50">
                <TableRow>
                  <TableHead>{rotuloParte}</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Conta do Plano de Contas</TableHead>
                  <TableHead>Emissão</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="print:hidden">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {carregando && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-6 text-center text-muted-foreground">
                      Carregando títulos…
                    </TableCell>
                  </TableRow>
                )}
                {!carregando && filtrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                      <Wallet className="mx-auto mb-2 h-6 w-6 text-slate-300" aria-hidden="true" />
                      Nenhum título encontrado com os filtros atuais.
                    </TableCell>
                  </TableRow>
                )}
                {filtrados.map((t) => {
                  const meta = STATUS_META[t.status]
                  const conta = t.titulo.expand?.plano_conta
                  return (
                    <TableRow key={t.titulo.id} className="hover:bg-slate-50/70">
                      <TableCell className="font-medium">{t.titulo.parte}</TableCell>
                      <TableCell className="text-slate-600">{t.titulo.documento || '—'}</TableCell>
                      <TableCell className="text-slate-600">
                        {conta?.codigo ? (
                          <span className="font-mono text-[11px] text-slate-500">
                            {conta.codigo}
                          </span>
                        ) : null}{' '}
                        {conta?.descricao || '—'}
                      </TableCell>
                      <TableCell>{formatarDataBr(t.titulo.data_emissao)}</TableCell>
                      <TableCell
                        className={t.status === 'atrasado' ? 'font-semibold text-red-600' : ''}
                      >
                        {formatarDataBr(t.titulo.vencimento)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatarMoedaBrl(t.titulo.valor)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatarMoedaBrl(t.saldo)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={meta.badge}>
                          {meta.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="print:hidden">
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              setTituloEdicao(t.titulo)
                              setModalTituloAberto(true)
                            }}
                            aria-label={`Editar título de ${t.titulo.parte}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs text-emerald-700"
                            disabled={t.saldo <= 0.004}
                            onClick={() => setItemBaixa(t)}
                            aria-label={`Dar baixa no título de ${t.titulo.parte}`}
                          >
                            Baixar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs text-destructive"
                            onClick={() => excluirTitulo(t)}
                            aria-label={`Excluir título de ${t.titulo.parte}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </Card>

        <p className="text-right text-[10px] text-muted-foreground">
          Emitido em {formatarDataBr(new Date().toISOString())} · Análise Econômica, Financeira e
          Tributária
        </p>
      </div>

      {/* Modais */}
      <ModalTituloFinanceiro
        open={modalTituloAberto}
        onOpenChange={(aberto) => {
          setModalTituloAberto(aberto)
          if (!aberto) setBoletoPendente(null)
        }}
        boletoPendente={boletoPendente}
        onBoletoAplicado={() => setBoletoPendente(null)}
        onLerBoleto={abrirLeitorBoleto}
        tipo={tipo}
        titulo={tituloEdicao}
        contas={contas}
        centros={centros}
        contasBancarias={contasBancarias}
        fornecedores={fornecedores}
        onFornecedorSalvo={() => setVersaoFornecedores((v) => v + 1)}
        onCentroCriado={(centro) =>
          setCentros((atual) => [...atual, centro].sort((a, b) => a.nome.localeCompare(b.nome)))
        }
        empresaId={empresaIdParaTitulo}
        userId={user?.id || ''}
        onSalvo={recarregar}
      />

      {isPagar && (
        <ModalLeitorBoleto
          open={leitorBoletoAberto}
          onOpenChange={setLeitorBoletoAberto}
          onCapturado={usarBoletoLido}
        />
      )}

      {isPagar && (
        <ModalImportarXmlNfe
          open={importarXmlAberto}
          onOpenChange={setImportarXmlAberto}
          empresaId={empresaIdParaTitulo}
          userId={user?.id || ''}
          empresasIds={idsEmpresas}
          fornecedores={fornecedores}
          onImportado={recarregar}
          onFornecedorCriado={() => setVersaoFornecedores((v) => v + 1)}
        />
      )}

      <ModalBaixaTitulo
        aberto={!!itemBaixa}
        onFechar={() => setItemBaixa(null)}
        item={itemBaixa}
        tipo={tipo}
        empresaId={empresaIdParaTitulo}
        userId={user?.id || ''}
        onBaixado={recarregar}
        onExcluirBaixa={(id) => {
          excluirBaixa(id)
        }}
        contasBancarias={contasBancarias}
        baixasDoTitulo={baixas
          .filter((b) => b.titulo_id === itemBaixa?.titulo.id)
          .map((b) => ({ id: b.id, valor_pago: b.valor_pago, data_pagamento: b.data_pagamento }))}
      />
    </div>
  )
}

export default TitulosFinanceiroTela
