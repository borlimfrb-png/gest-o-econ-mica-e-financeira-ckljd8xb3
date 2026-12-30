/**
 * Tela compartilhada de Contas a Pagar / Contas a Receber (módulo Financeiro).
 * Parametrizada pelo tipo do título — as páginas são wrappers finos.
 *
 * Empresa resolvida pelo FilterContext (selectedEmpresaId/empresasIdsAtivas) —
 * NUNCA useParams().id. Impressão/Excel saem do mesmo DOM do elemento
 * '-document' (padrão BotaoExportarExcel + ControleOrientacaoImpressao).
 */
import { useEffect, useMemo, useState } from 'react'
import { FileCode2, Pencil, Plus, Printer, ScanLine, Trash2 } from 'lucide-react'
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

  // Nunca enviar 'grupo-XXX' como empresa do título: a coleção titulos_pagar/
  // titulos_receber exige uma relation real de empresas — com grupo ativo o
  // create morria na validação (boleto lido, título nunca gravado). Com grupo
  // ativo grava na primeira empresa do grupo.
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
  // Contas bancárias do Controle Bancário — respeitam o filtro global de
  // empresa/grupo (mesmas empresas ativas dos títulos). Alimentam a pré-
  // seleção do boleto e a baixa/conciliação.
  const [contasBancarias, setContasBancarias] = useState<ContaBancariaLike[]>([])
  /**
   * Fornecedores das empresas ativas (so Contas a Pagar).
   * O boleto nao traz o nome do beneficiario e o titulo exige credor: com a
   * lista aqui da para escolher pelo nome/CNPJ em vez de digitar do zero.
   */
  const [fornecedores, setFornecedores] = useState<FornecedorRecord[]>([])
  const [versaoFornecedores, setVersaoFornecedores] = useState(0)
  const [importarXmlAberto, setImportarXmlAberto] = useState(false)

  // Recarrega a lista de fornecedores (cadastro na tela ou vindo do XML).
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
  }, [isPagarTipo, idsKey, idsEmpresas, versaoFornecedores])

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
  }, [idsKey, tipo, idsEmpresas])

  useEffect(() => {
    if (!idsKey) return
    let ativo = true
    contasBancariasService
      .getAll({ empresasIds: idsEmpresas })
      .then((lista) => {
        // ContaBancariaLike é a fatia estrutural usada pelo casamento de banco
        // (matchContaBancaria); o registro PocketBase satisfaz seus campos.
        if (ativo) setContasBancarias(lista as unknown as ContaBancariaLike[])
      })
      .catch(() => {
        if (ativo) setContasBancarias([])
      })
    return () => {
      ativo = false
    }
  }, [idsKey, idsEmpresas])

  // ----- Filtros locais -----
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

  // ----- Modais -----
  const [modalTituloAberto, setModalTituloAberto] = useState(false)
  const [tituloEdicao, setTituloEdicao] = useState<TituloRecord | null>(null)
  const [itemBaixa, setItemBaixa] = useState<TituloComBaixas | null>(null)

  // Leitor de boleto vive na TELA (fora do Dialog do título). O boleto lido
  // ("usar") também: fica pendente aqui até o modal do título aplicá-lo.
  // Corrige o bug "lê o boleto, clico em usar e não aparece nada": antes o
  // leitor era um Dialog aninhado dentro do modal do título e, ao fechar,
  // levava o modal pai junto (e os dados lidos com ele). Agora o clique em
  // "usar" SEMPRE garante o formulário do título aberto com valor e
  // vencimento preenchidos, mesmo após re-login inline ou remontagem.
  const [leitorBoletoAberto, setLeitorBoletoAberto] = useState(false)
  const [boletoPendente, setBoletoPendente] = useState<BoletoInterpretado | null>(null)

  function abrirLeitorBoleto() {
    setLeitorBoletoAberto(true)
  }

  function usarBoletoLido(_linha: string, dados: BoletoInterpretado) {
    setBoletoPendente(dados)
    setLeitorBoletoAberto(false)
    // Garante o formulário do título aberto por trás — se ele não estava
    // montado (ex.: usuário abriu o leitor por outro caminho), abre agora
    // com o boleto pendente aplicado no effect do modal.
    //
    // Aplicação idempotente: se o formulário JÁ estava aberto (edição em
    // andamento), não reseta nem fecha nada — o boleto fica pendente no
    // estado da tela e o modal aplica sobre os valores atuais, preservando
    // os campos que o usuário já preencheu.
    if (!modalTituloAberto) {
      setTituloEdicao(null)
    }
    setModalTituloAberto(true)
    toast({
      title: 'Boleto capturado',
      description:
        'Valor e vencimento preenchidos. Complete fornecedor, descrição e Plano de Contas para gravar.',
    })
  }

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || '—'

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

  return (
    <div className="space-y-4">
      <ImpressaoAjusteLargura />

      {/* Cabeçalho + ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">{tituloRelatorio}</h1>
          <p className="text-sm text-muted-foreground">
            {entidadeNome} · {periodoLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={abrirNovo}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Novo título
          </Button>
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

      {/* Sem plano de contas NAO existe titulo: o seletor de conta e obrigatorio
          e fica vazio, entao o boleto ate e lido (valor e vencimento aparecem),
          mas o "Cadastrar titulo" nao consegue gravar. Em 30/12/2026 esse foi o
          motivo real de "informei o codigo de barras e nada foi gravado" — o
          usuario foi procurar o defeito no leitor de boleto. Avisar aqui evita
          a cacada no lugar errado. */}
      {isPagarTipo && !carregando && contas.length === 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="py-4">
            <p className="text-sm font-semibold text-amber-900">
              Esta empresa não tem Plano de Contas cadastrado
            </p>
            <p className="mt-1 text-sm text-amber-800">
              A conta do Plano de Contas é obrigatória em todo título. Sem ela o boleto é lido e o
              valor e o vencimento aparecem na tela, mas o título{' '}
              <strong>não pode ser gravado</strong>. Cadastre o plano de contas desta empresa — ou
              copie o de outra empresa — antes de lançar contas a pagar.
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
          </CardContent>
        </Card>
      )}

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Total em aberto</p>
            <p className="text-lg font-bold text-slate-800">{formatarMoedaBrl(kpis.totalAberto)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Vencido</p>
            <p className="text-lg font-bold text-red-600">{formatarMoedaBrl(kpis.totalVencido)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">
              {isPagar ? 'Pago no mês' : 'Recebido no mês'}
            </p>
            <p className="text-lg font-bold text-emerald-600">{formatarMoedaBrl(kpis.pagoMes)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Total do período</p>
            <p className="text-lg font-bold text-slate-800">
              {formatarMoedaBrl(kpis.totalPeriodo)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-status">Status</Label>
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
            <Label htmlFor="fin-filtro-venc-de">Vencimento de</Label>
            <Input
              id="fin-filtro-venc-de"
              type="date"
              value={vencDe}
              onChange={(e) => setVencDe(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-venc-ate">Vencimento até</Label>
            <Input
              id="fin-filtro-venc-ate"
              type="date"
              value={vencAte}
              onChange={(e) => setVencAte(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fin-filtro-conta">Conta do Plano de Contas</Label>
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

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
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
                  <TableCell colSpan={10} className="py-6 text-center text-muted-foreground">
                    Carregando títulos…
                  </TableCell>
                </TableRow>
              )}
              {!carregando && filtrados.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10} className="py-6 text-center text-muted-foreground">
                    Nenhum título encontrado com os filtros atuais.
                  </TableCell>
                </TableRow>
              )}
              {filtrados.map((t) => {
                const meta = STATUS_META[t.status]
                const conta = t.titulo.expand?.plano_conta
                return (
                  <TableRow key={t.titulo.id}>
                    <TableCell className="font-medium">{t.titulo.parte}</TableCell>
                    <TableCell>{t.titulo.documento || '—'}</TableCell>
                    <TableCell>
                      {conta?.codigo ? `${conta.codigo} — ` : ''}
                      {conta?.descricao || '—'}
                    </TableCell>
                    <TableCell>{formatarDataBr(t.titulo.data_emissao)}</TableCell>
                    <TableCell
                      className={t.status === 'atrasado' ? 'font-semibold text-red-600' : ''}
                    >
                      {formatarDataBr(t.titulo.vencimento)}
                    </TableCell>
                    <TableCell className="text-right">{formatarMoedaBrl(t.titulo.valor)}</TableCell>
                    <TableCell className="text-right">{formatarMoedaBrl(t.saldo)}</TableCell>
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
          // Fechou o formulário com boleto ainda não aplicado: descarta para
          // não reaplicar em uma próxima abertura (aplicação idempotente).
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
