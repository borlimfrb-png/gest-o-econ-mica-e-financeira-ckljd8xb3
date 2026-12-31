/**
 * Fluxo de Caixa (tesouraria) — módulo Financeiro. Rota /gerencial/tesouraria.
 *
 * Empresa resolvida pelo FilterContext (selectedEmpresaId/empresasIdsAtivas) —
 * NUNCA useParams().id. Impressão/Excel saem do mesmo DOM do elemento
 * '-document' (padrão BotaoExportarExcel + ControleOrientacaoImpressao).
 *
 * ALTERAÇÃO DE 31/12/2026 — pedido do escritório: "o Fluxo de Caixa tem que
 * receber os lançamentos do Contas a Pagar e do Contas a Receber e mais o saldo
 * dos bancos".
 *
 * O que passou a entrar na conta (e antes não entrava):
 *   1. SALDO DAS CONTAS BANCÁRIAS (Controle Bancário): soma de saldo_inicial de
 *      cada conta + depósitos − retiradas (e as duas pernas da transferência).
 *      Virou o ponto de partida do acumulado quando existe conta cadastrada;
 *      o saldo inicial digitado à mão continua valendo quando não há banco.
 *   2. MOVIMENTOS BANCÁRIOS no mês do movimento.
 *   3. TÍTULOS EM ABERTO como PREVISÃO (a receber / a pagar), no mês do
 *      vencimento — separados do realizado, porque esse dinheiro ainda não
 *      existe.
 *
 * Os títulos do Contas a Pagar/Receber já entravam pelas BAIXAS (o pagamento ou
 * recebimento); o que faltava era o banco e a previsão dos títulos em aberto.
 *
 * Ver `useFluxoCaixa` para a regra do saldo e o tratamento da dupla contagem
 * (movimento bancário gerado por baixa não é somado duas vezes).
 */
import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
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
import { formatarDataBr } from '@/components/financeiro/formatarDatas'
import { carregarCentros, type CentroOpcao } from '@/components/financeiro/useTitulosFinanceiro'
import { ModalLancamentoCaixa } from '@/components/financeiro/ModalLancamentoCaixa'
import {
  DialogExcluirLancamento,
  ModalSaldoInicial,
} from '@/components/financeiro/ModaisFluxoCaixa'
import { type LancamentoCaixaRecord } from '@/services/titulosService'
import { useFluxoCaixa } from '@/components/financeiro/useFluxoCaixa'
import { PainelComposicaoFluxoCaixa } from '@/components/financeiro/PainelComposicaoFluxoCaixa'

const DOCUMENT_ID = 'gerencial-fluxo-caixa-document'
const TITULO_RELATORIO = 'Fluxo de Caixa (Tesouraria)'
const NOME_ARQUIVO = 'fluxo-de-caixa-tesouraria'

export default function GerencialFluxoCaixa() {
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

  const {
    lancamentos,
    baixas,
    saldoInicial,
    saldoBancos,
    contasSaldos,
    aPagar,
    aReceber,
    carregando,
    recarregar,
    salvarSaldoInicial,
    meses,
    totaisAno,
    mesAtual,
  } = useFluxoCaixa(idsEmpresas, selectedAno, user?.id || '')

  const [centros, setCentros] = useState<CentroOpcao[]>([])
  useEffect(() => {
    if (!idsKey) return
    let ativo = true
    carregarCentros(idsEmpresas).then((ct) => {
      if (ativo) setCentros(ct)
    })
    return () => {
      ativo = false
    }
  }, [idsKey, idsEmpresas])

  // ----- Modais -----
  const [modalLancamentoAberto, setModalLancamentoAberto] = useState(false)
  const [lancamentoEdicao, setLancamentoEdicao] = useState<LancamentoCaixaRecord | null>(null)
  const [lancamentoExclusao, setLancamentoExclusao] = useState<LancamentoCaixaRecord | null>(null)
  const [modalSaldoAberto, setModalSaldoAberto] = useState(false)

  const entidadeNome =
    isGrupoAtivo && grupoAtivo
      ? `Grupo ${grupoAtivo.nome}`
      : selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || '—'

  const rotuloAno = `Exercício ${selectedAno}`

  const lancamentosDoAno = useMemo(
    () => lancamentos.filter((l) => (l.data || '').slice(0, 4) === String(selectedAno)),
    [lancamentos, selectedAno],
  )

  const baixasDoAno = useMemo(
    () => baixas.filter((b) => (b.data_pagamento || '').slice(0, 4) === String(selectedAno)),
    [baixas, selectedAno],
  )

  // Tabela combinada de movimentações do ano (baixas + lançamentos manuais),
  // mais recente primeiro.
  const movimentacoes = useMemo(() => {
    type Mov = {
      id: string
      data: string
      descricao: string
      tipo: 'entrada' | 'saida'
      valor: number
      origem: 'baixa' | 'manual'
    }
    const lista: Mov[] = []
    for (const b of baixasDoAno) {
      lista.push({
        id: b.id,
        data: (b.data_pagamento || '').slice(0, 10),
        descricao:
          b.observacao || (b.tipo === 'pagar' ? 'Pagamento de título' : 'Recebimento de título'),
        tipo: b.tipo === 'pagar' ? 'saida' : 'entrada',
        valor: Number(b.valor_pago) || 0,
        origem: 'baixa',
      })
    }
    for (const l of lancamentosDoAno) {
      lista.push({
        id: l.id,
        data: (l.data || '').slice(0, 10),
        descricao: l.descricao || 'Lançamento manual',
        tipo: l.tipo,
        valor: Number(l.valor) || 0,
        origem: 'manual',
      })
    }
    return lista.sort((a, b) => b.data.localeCompare(a.data))
  }, [baixasDoAno, lancamentosDoAno])

  const dadosGrafico = useMemo(
    () =>
      meses.map((m) => ({
        mes: m.mesRotulo,
        entradas: m.entradas,
        saidas: m.saidas,
        saldoAcumulado: m.saldoAcumulado,
        saldoProjetado: m.saldoProjetado,
      })),
    [meses],
  )

  const kpis = {
    saldoMes: mesAtual?.saldoMes ?? 0,
    entradasMes: mesAtual?.entradas ?? 0,
    saidasMes: mesAtual?.saidas ?? 0,
    saldoAcumuladoAno: totaisAno.saldoAcumuladoFinal,
    saldoBancos,
    aPagar,
    aReceber,
    saldoProjetado: totaisAno.saldoProjetadoFinal,
  }

  if (!idsEmpresas.length) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Selecione uma empresa no filtro global para acessar o fluxo de caixa.
        </CardContent>
      </Card>
    )
  }

  function abrirNovo() {
    setLancamentoEdicao(null)
    setModalLancamentoAberto(true)
  }

  return (
    <div className="space-y-4">
      <ImpressaoAjusteLargura />

      {/* Cabeçalho + ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">{TITULO_RELATORIO}</h1>
          <p className="text-sm text-muted-foreground">
            {entidadeNome} · {rotuloAno}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={abrirNovo}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Novo lançamento
          </Button>
          <Button size="sm" variant="outline" onClick={() => setModalSaldoAberto(true)}>
            Saldo inicial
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
            exercicio={selectedAno}
            desabilitado={carregando}
          />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Saldo do mês</p>
            <p
              className={`text-lg font-bold ${
                kpis.saldoMes >= 0 ? 'text-slate-800' : 'text-red-600'
              }`}
            >
              {formatarMoedaBrl(kpis.saldoMes)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Entradas do mês</p>
            <p className="text-lg font-bold text-emerald-600">
              {formatarMoedaBrl(kpis.entradasMes)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Saídas do mês</p>
            <p className="text-lg font-bold text-red-600">{formatarMoedaBrl(kpis.saidasMes)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-muted-foreground">Saldo acumulado do ano</p>
            <p
              className={`text-lg font-bold ${
                kpis.saldoAcumuladoAno >= 0 ? 'text-slate-800' : 'text-red-600'
              }`}
            >
              {formatarMoedaBrl(kpis.saldoAcumuladoAno)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Documento do relatório (impressão + Excel leem este DOM) */}
      <div id={DOCUMENT_ID} className="impressao-pagina-shell space-y-3">
        <div className="border-b pb-2">
          <h2 className="text-base font-bold text-slate-800">{TITULO_RELATORIO}</h2>
          <p className="text-xs text-muted-foreground">
            {entidadeNome} · {rotuloAno} · Ponto de partida: {formatarMoedaBrl(saldoInicial)}
            {contasSaldos.length > 0 ? ' (saldo dos bancos)' : ' (saldo inicial informado)'}
          </p>
        </div>

        {/* Composição: de onde o saldo vem */}
        <PainelComposicaoFluxoCaixa
          saldoBancos={saldoBancos}
          contasSaldos={contasSaldos}
          entradasRealizadas={totaisAno.entradas}
          saidasRealizadas={totaisAno.saidas}
          saldoRealizado={totaisAno.saldoAcumuladoFinal}
          aReceber={aReceber}
          aPagar={aPagar}
          saldoProjetado={totaisAno.saldoProjetadoFinal}
          saldoInicialManual={saldoBancos > 0 ? saldoBancos : saldoInicial}
          formatar={formatarMoedaBrl}
        />

        {/* Gráfico mensal */}
        <div className="rounded-lg border p-3">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Entradas × Saídas por mês, saldo acumulado e projeção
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
                <Tooltip
                  formatter={(v: number | string) => formatarMoedaBrl(Number(v))}
                  labelFormatter={(l: unknown) => `Mês: ${String(l)}`}
                />
                <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                <Bar dataKey="entradas" name="Entradas" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="saidas" name="Saídas" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="saldoAcumulado"
                  name="Saldo realizado"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="saldoProjetado"
                  name="Saldo projetado"
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Movimentações do ano */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead>Origem</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="print:hidden">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando && (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                    Carregando movimentações…
                  </TableCell>
                </TableRow>
              )}
              {!carregando && movimentacoes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                    Nenhuma movimentação de caixa registrada no exercício {selectedAno}.
                  </TableCell>
                </TableRow>
              )}
              {movimentacoes.map((m) => {
                const lancManual =
                  m.origem === 'manual' ? lancamentosDoAno.find((l) => l.id === m.id) || null : null
                return (
                  <TableRow key={`${m.origem}-${m.id}`}>
                    <TableCell>{formatarDataBr(m.data)}</TableCell>
                    <TableCell>{m.descricao}</TableCell>
                    <TableCell>
                      {m.origem === 'baixa' ? (
                        <Badge
                          variant="outline"
                          className="bg-blue-100 text-blue-800 border-blue-200"
                        >
                          Baixa de título
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-slate-100 text-slate-700 border-slate-200"
                        >
                          Manual
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell
                      className={m.tipo === 'entrada' ? 'text-emerald-700' : 'text-red-700'}
                    >
                      {m.tipo === 'entrada' ? 'Entrada' : 'Saída'}
                    </TableCell>
                    <TableCell
                      className={`text-right ${
                        m.tipo === 'entrada' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.tipo === 'entrada' ? '' : '−'}
                      {formatarMoedaBrl(m.valor)}
                    </TableCell>
                    <TableCell className="print:hidden">
                      {lancManual ? (
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              setLancamentoEdicao(lancManual)
                              setModalLancamentoAberto(true)
                            }}
                            aria-label={`Editar lançamento ${m.descricao}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs text-destructive"
                            onClick={() => setLancamentoExclusao(lancManual)}
                            aria-label={`Excluir lançamento ${m.descricao}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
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
      <ModalLancamentoCaixa
        aberto={modalLancamentoAberto}
        onFechar={() => setModalLancamentoAberto(false)}
        lancamento={lancamentoEdicao}
        empresaId={selectedEmpresaId || idsEmpresas[0]}
        userId={user?.id || ''}
        centros={centros}
        onSalvo={recarregar}
      />
      <DialogExcluirLancamento
        open={!!lancamentoExclusao}
        onFechar={() => setLancamentoExclusao(null)}
        lancamento={lancamentoExclusao}
      />
      <ModalSaldoInicial
        aberto={modalSaldoAberto}
        onFechar={() => setModalSaldoAberto(false)}
        saldoAtual={saldoInicialManualParaModal(saldoBancos, saldoInicial)}
        onSalvar={salvarSaldoInicial}
      />
    </div>
  )
}

/**
 * O modal de "saldo inicial" edita o valor digitado à mão
 * (config_saldo_inicial), que só é usado quando não há conta bancária. Quando
 * há banco cadastrado, mostra o saldo dos bancos para o usuário entender de
 * onde vem o número — sem sobrescrever o que o Controle Bancário calcula.
 */
function saldoInicialManualParaModal(saldoBancos: number, saldoInicial: number): number {
  return saldoBancos > 0 ? saldoBancos : saldoInicial
}
