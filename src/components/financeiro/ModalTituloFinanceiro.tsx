/**
 * Modal de criação/edição de título (Contas a Pagar ou Contas a Receber).
 *
 * HISTÓRICO DAS CORREÇÕES (30/12/2026) — "informo o fornecedor e o código de
 * barras e a tela sai" / "faço a busca do plano de contas pelo botão e a tela
 * sai":
 *
 * 1. DIÁLOGO ANINHADO. A consulta de plano e o cadastro de fornecedor abriam
 *    como Dialog DENTRO deste Dialog. O Radix dispara `onOpenChange(false)` no
 *    diálogo de baixo quando outro assume o foco, e este componente repassava
 *    esse fechamento para a tela — o formulário sumia com o que já estava
 *    digitado (fornecedor, valor e vencimento do boleto). O mesmo padrão já
 *    tinha derrubado o leitor de boleto antes. Agora o fechamento solicitado
 *    enquanto um filho está aberto é IGNORADO (guard no onOpenChange), e a
 *    busca do plano passa a acontecer INLINE, sem abrir diálogo nenhum.
 *
 * 2. PLANO SEM BUSCA. O seletor despejava centenas de contas sem campo de
 *    busca; procurar "energia" exigia abrir o diálogo de consulta. Agora há um
 *    filtro por código/nome dentro do próprio modal, com a lista rolável — a
 *    conta escolhida fica destacada e a busca não perde o que foi digitado.
 *
 * 3. LAYOUT. Cabeçalho em faixa, corpo dividido em cartões (Credor, Valores,
 *    Classificação, Complemento) e rodapé fixo com o checklist do que falta
 *    para gravar. O resumo do boleto lido aparece logo abaixo do cabeçalho.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Landmark,
  ListTree,
  Plus,
  ScanLine,
  Search,
  User,
  Wallet,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import { garantirSessaoValida } from '@/lib/sessao'
import { pendenciasDoTitulo } from '@/lib/importacaoNfeTitulo'
import { titulosService, type TipoTitulo, type TituloRecord } from '@/services/titulosService'
import type { BoletoInterpretado } from '@/lib/boletoFebraban'
import type { FornecedorRecord } from '@/types/gestaoFinanceira'
import { DialogFornecedor } from './DialogFornecedor'
import { DialogConsultarPlanoCentro } from './DialogConsultarPlanoCentro'
import {
  encontrarContaDoBanco,
  type ContaBancariaLike,
  type MatchContaBancaria,
} from '@/lib/matchContaBancaria'
import { formatarDataBr } from './formatarDatas'

export interface ContaPlanoOpcao {
  id: string
  codigo: string
  nome: string
}

export interface CentroOpcao {
  id: string
  nome: string
}

export interface TituloFormValores {
  parte: string
  descricao: string
  documento: string
  valor: string
  data_emissao: string
  vencimento: string
  plano_conta: string
  centro: string
  forma_pagamento: string
  observacoes: string
  conta_bancaria: string
  /** Relation opcional → fornecedores (migração 0136). */
  fornecedor: string
}

const vazio: TituloFormValores = {
  parte: '',
  descricao: '',
  documento: '',
  valor: '',
  data_emissao: new Date().toISOString().slice(0, 10),
  vencimento: '',
  plano_conta: '',
  centro: '',
  forma_pagamento: '',
  observacoes: '',
  conta_bancaria: '',
  fornecedor: '',
}

/** Normaliza para busca: sem acento, minúsculo. */
function normalizar(txt: string): string {
  return (txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dados lidos no leitor de boleto (estado da TELA, sobrevive a remontagens). */
  boletoPendente: BoletoInterpretado | null
  /** Consome o boleto pendente após aplicá-lo (a tela limpa o estado). */
  onBoletoAplicado: () => void
  /** Abre o leitor de boleto que vive na TELA (fora deste Dialog). */
  onLerBoleto: () => void
  tipo: TipoTitulo
  titulo: TituloRecord | null
  contas: ContaPlanoOpcao[]
  centros: CentroOpcao[]
  contasBancarias: ContaBancariaLike[]
  fornecedores: FornecedorRecord[]
  onFornecedorSalvo: (f: FornecedorRecord) => void
  onCentroCriado: (centro: { id: string; nome: string }) => void
  empresaId: string
  userId: string
  onSalvo: () => void
}

export function ModalTituloFinanceiro({
  open,
  onOpenChange,
  boletoPendente,
  onBoletoAplicado,
  onLerBoleto,
  tipo,
  titulo,
  contas,
  centros,
  contasBancarias,
  fornecedores,
  onFornecedorSalvo,
  onCentroCriado,
  empresaId,
  userId,
  onSalvo,
}: Props) {
  const { toast } = useToast()
  const isPagar = tipo === 'pagar'
  const [valores, setValores] = useState<TituloFormValores>(vazio)
  const [salvando, setSalvando] = useState(false)
  const [boletoAplicado, setBoletoAplicado] = useState(false)
  const [matchBanco, setMatchBanco] = useState<MatchContaBancaria | null>(null)

  const [buscaFornecedor, setBuscaFornecedor] = useState('')
  const [listaFornecedorAberta, setListaFornecedorAberta] = useState(false)
  const [dialogFornecedor, setDialogFornecedor] = useState(false)
  /** Busca inline do plano de contas — sem diálogo, sem sair do modal. */
  const [buscaConta, setBuscaConta] = useState('')
  /** Diálogo auxiliar (centro de custo / visão completa do plano). */
  const [dialogConsulta, setDialogConsulta] = useState(false)

  const pendencias = pendenciasDoTitulo({
    parte: valores.parte,
    descricao: valores.descricao,
    valor: parseNumeroBrl(valores.valor),
    vencimento: valores.vencimento,
    plano_conta: valores.plano_conta,
  })

  const fornecedoresFiltrados = useMemo(() => {
    const termo = buscaFornecedor.trim().toLowerCase()
    const digitos = termo.replace(/\D/g, '')
    if (!termo) return fornecedores.slice(0, 20)
    return fornecedores
      .filter((f) => {
        const nome = `${f.razao_social} ${f.nome_fantasia || ''}`.toLowerCase()
        const doc = (f.cnpj_cpf || '').replace(/\D/g, '')
        return nome.includes(termo) || (digitos.length >= 3 && doc.includes(digitos))
      })
      .slice(0, 20)
  }, [fornecedores, buscaFornecedor])

  /** Contas filtradas pela busca inline (código ou nome). */
  const contasFiltradas = useMemo(() => {
    const termo = normalizar(buscaConta)
    const base = termo
      ? contas.filter(
          (c) => normalizar(c.codigo).includes(termo) || normalizar(c.nome).includes(termo),
        )
      : contas
    return base.slice(0, 60)
  }, [contas, buscaConta])

  const contaSelecionada = useMemo(
    () => contas.find((c) => c.id === valores.plano_conta) || null,
    [contas, valores.plano_conta],
  )

  useEffect(() => {
    setBoletoAplicado(false)
    if (!open) return
    if (titulo) {
      setValores({
        parte: titulo.parte || '',
        descricao: titulo.descricao || '',
        documento: titulo.documento || '',
        valor: titulo.valor ? String(titulo.valor).replace('.', ',') : '',
        data_emissao: titulo.data_emissao ? titulo.data_emissao.slice(0, 10) : '',
        vencimento: titulo.vencimento ? titulo.vencimento.slice(0, 10) : '',
        plano_conta: titulo.plano_conta || '',
        centro: titulo.centro || '',
        forma_pagamento: titulo.forma_pagamento || '',
        observacoes: titulo.observacoes || '',
        conta_bancaria: titulo.conta_bancaria || '',
        fornecedor: titulo.fornecedor || '',
      })
    } else {
      setValores(vazio)
    }
    setMatchBanco(null)
    setBuscaConta('')
  }, [open, titulo])

  const set = (campo: keyof TituloFormValores, v: string) =>
    setValores((atual) => ({ ...atual, [campo]: v }))

  function aplicarBoleto(dados: BoletoInterpretado) {
    setValores((atual) => ({
      ...atual,
      valor:
        dados.valor !== null && dados.valor > 0
          ? dados.valor.toFixed(2).replace('.', ',')
          : atual.valor,
      vencimento: dados.vencimento || atual.vencimento,
      forma_pagamento: atual.forma_pagamento.trim() || 'Boleto',
      descricao: atual.descricao.trim() || `Boleto ${dados.bancoNome || dados.banco}`.trim(),
      observacoes: [
        atual.observacoes?.trim() || '',
        `Linha digitável: ${dados.linhaDigitavelFormatada}`,
      ]
        .filter(Boolean)
        .join('\n'),
    }))
    const match = encontrarContaDoBanco(dados.linhaDigitavel || dados.codigoBarras, contasBancarias)
    setMatchBanco(match)
    if (match.conta) {
      const contaId = match.conta.id
      setValores((atual) => ({ ...atual, conta_bancaria: contaId }))
    }
  }

  // Aplica o boleto lido no leitor da tela (estado mora na TELA, sobrevive a
  // remontagem deste modal).
  useEffect(() => {
    if (!open || !boletoPendente) return
    aplicarBoleto(boletoPendente)
    setBoletoAplicado(true)
    onBoletoAplicado()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, boletoPendente])

  const valorNumerico = useMemo(() => parseNumeroBrl(valores.valor), [valores.valor])

  const validaErros = useMemo(() => {
    const erros: string[] = []
    if (!valores.parte.trim()) erros.push(isPagar ? 'Fornecedor/credor' : 'Cliente')
    if (!valores.descricao.trim()) erros.push('Descrição')
    if (!valorNumerico || valorNumerico <= 0) erros.push('Valor')
    if (!valores.vencimento) erros.push('Vencimento')
    if (!valores.plano_conta) erros.push('Conta do Plano de Contas')
    return erros
  }, [valores, valorNumerico, isPagar])

  async function salvar() {
    if (validaErros.length) {
      toast({
        title: 'Preencha os campos obrigatórios',
        description: validaErros.join(', '),
        variant: 'destructive',
      })
      return
    }
    if (!empresaId || empresaId.startsWith('grupo-')) {
      toast({
        title: 'Empresa não definida',
        description:
          'Selecione uma empresa no filtro global antes de salvar o título (não é possível gravar com um grupo selecionado).',
        variant: 'destructive',
      })
      return
    }
    if (!userId) {
      toast({
        title: 'Usuário não autenticado',
        description: 'Refaça o login para salvar o título.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const sessao = await garantirSessaoValida()
      if (!sessao.ok) {
        toast({
          title: 'Sessão expirada — faça login novamente',
          description:
            'Refaça o login no aviso exibido para continuar. O modal permanece aberto e os dados do boleto foram preservados.',
          variant: 'destructive',
        })
        return
      }
      const dados = {
        empresa: empresaId,
        user: userId,
        parte: valores.parte.trim(),
        descricao: valores.descricao.trim(),
        documento: valores.documento.trim() || undefined,
        valor: valorNumerico,
        data_emissao: valores.data_emissao || undefined,
        vencimento: valores.vencimento,
        plano_conta: valores.plano_conta,
        centro: valores.centro || undefined,
        forma_pagamento: valores.forma_pagamento.trim() || undefined,
        observacoes: valores.observacoes.trim() || undefined,
        conta_bancaria: valores.conta_bancaria || undefined,
        fornecedor: valores.fornecedor || undefined,
      }
      if (titulo) {
        await titulosService.atualizar(tipo, titulo.id, dados)
        toast({ title: 'Título atualizado com sucesso' })
      } else {
        await titulosService.criar(tipo, dados)
        toast({ title: `Título a ${isPagar ? 'pagar' : 'receber'} cadastrado com sucesso` })
      }
      onOpenChange(false)
      onSalvo()
    } catch (e: any) {
      const errosCampo: string[] = e?.response?.data
        ? Object.entries(e.response.data)
            .map(([campo, info]: [string, any]) => `${campo}: ${info?.message || 'inválido'}`)
            .slice(0, 5)
        : []
      toast({
        title: 'Erro ao salvar título',
        description:
          errosCampo.join(' · ') || e?.message || 'Tente novamente — o título não foi gravado.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  /**
   * Guard do diálogo aninhado: quando o cadastro de fornecedor ou a consulta de
   * plano estão abertos, um pedido de fechamento deste modal é ignorado. Era
   * assim que o formulário "saía" com o fornecedor e o boleto já preenchidos.
   */
  function aoMudarAbertura(aberto: boolean) {
    if (!aberto && (dialogFornecedor || dialogConsulta)) return
    onOpenChange(aberto)
  }

  const cartao = 'rounded-xl border border-slate-200 bg-white'
  const rotulo = 'text-[11px] font-semibold uppercase tracking-wide text-slate-500'

  return (
    <>
      <Dialog open={open} onOpenChange={aoMudarAbertura}>
        <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-3xl">
          {/* Faixa do cabeçalho */}
          <DialogHeader className="border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <DialogTitle className="flex items-center gap-2 text-base font-bold text-[#0B1F3A]">
                  <Wallet className="h-4.5 w-4.5 text-blue-600" aria-hidden="true" />
                  {titulo ? 'Editar' : 'Novo'} título a {isPagar ? 'pagar' : 'receber'}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs text-slate-500">
                  {isPagar
                    ? 'Amarre a obrigação ao Plano de Contas e ao centro de custo.'
                    : 'Amarre o direito de recebimento ao Plano de Contas e ao centro de custo.'}
                </DialogDescription>
              </div>
              {isPagar && (
                <Button type="button" size="sm" variant="outline" onClick={onLerBoleto}>
                  <ScanLine className="mr-1 h-4 w-4" aria-hidden="true" />
                  Ler boleto
                </Button>
              )}
            </div>

            {isPagar && boletoAplicado && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Dados do boleto aplicados: valor e vencimento preenchidos. Falta o fornecedor, a
                  descrição e a conta do Plano de Contas.
                </span>
              </div>
            )}
            {isPagar &&
              boletoAplicado &&
              matchBanco &&
              !matchBanco.arrecadacao &&
              matchBanco.bancoCodigo &&
              !matchBanco.conta && (
                <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Banco {matchBanco.bancoCodigo}
                  {matchBanco.bancoNome ? ` — ${matchBanco.bancoNome}` : ''} não está cadastrado no
                  Controle Bancário — selecione a conta manualmente ou cadastre-a depois.
                </div>
              )}
          </DialogHeader>

          {/* Corpo rolável */}
          <div className="max-h-[calc(92dvh-9.5rem)] space-y-3 overflow-y-auto overscroll-contain bg-slate-50/60 px-5 py-4">
            {/* Credor + descrição */}
            <section className={`${cartao} p-3.5`}>
              <p className={`${rotulo} mb-2 flex items-center gap-1.5`}>
                <User className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                {isPagar ? 'Credor' : 'Cliente'}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="relative grid gap-1.5">
                  <Label htmlFor="titulo-parte" className="text-xs">
                    {isPagar ? 'Fornecedor / credor *' : 'Cliente *'}
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="titulo-parte"
                      value={valores.parte}
                      onChange={(e) => {
                        set('parte', e.target.value)
                        set('fornecedor', '')
                        if (isPagar) {
                          setBuscaFornecedor(e.target.value)
                          setListaFornecedorAberta(true)
                        }
                      }}
                      onFocus={() => isPagar && setListaFornecedorAberta(true)}
                      placeholder={
                        isPagar ? 'Busque o fornecedor ou digite o nome' : 'Ex.: Cliente XYZ S.A.'
                      }
                      autoComplete="off"
                    />
                    {isPagar && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDialogFornecedor(true)}
                        title="Cadastrar um fornecedor novo"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  {isPagar && listaFornecedorAberta && fornecedores.length > 0 && (
                    <div className="absolute top-full z-20 max-h-56 w-full overflow-y-auto rounded-md border bg-white shadow-md">
                      {fornecedoresFiltrados.length === 0 && (
                        <p className="px-3 py-2 text-xs text-slate-500">
                          Nenhum fornecedor com esse nome ou CNPJ.
                        </p>
                      )}
                      {fornecedoresFiltrados.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-slate-100"
                          onClick={() => {
                            setValores((atual) => ({
                              ...atual,
                              parte: f.razao_social,
                              fornecedor: f.id,
                              documento: atual.documento || f.cnpj_cpf || '',
                            }))
                            setBuscaFornecedor('')
                            setListaFornecedorAberta(false)
                          }}
                        >
                          <span className="font-medium">{f.razao_social}</span>
                          {f.cnpj_cpf && (
                            <span className="text-[11px] text-slate-500">{f.cnpj_cpf}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-descricao" className="text-xs">
                    Descrição *
                  </Label>
                  <Input
                    id="titulo-descricao"
                    value={valores.descricao}
                    onChange={(e) => set('descricao', e.target.value)}
                    placeholder="Ex.: Compra de matéria-prima"
                    autoComplete="off"
                  />
                </div>
              </div>
            </section>

            {/* Valores e datas */}
            <section className={`${cartao} p-3.5`}>
              <p className={`${rotulo} mb-2 flex items-center gap-1.5`}>
                <CalendarDays className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Valores e datas
              </p>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-valor" className="text-xs">
                    Valor (R$) *
                  </Label>
                  <Input
                    id="titulo-valor"
                    inputMode="decimal"
                    value={valores.valor}
                    onChange={(e) => set('valor', e.target.value)}
                    placeholder="0,00"
                    className="font-semibold"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-emissao" className="text-xs">
                    Emissão
                  </Label>
                  <Input
                    id="titulo-emissao"
                    type="date"
                    value={valores.data_emissao}
                    onChange={(e) => set('data_emissao', e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-vencimento" className="text-xs">
                    Vencimento *
                  </Label>
                  <Input
                    id="titulo-vencimento"
                    type="date"
                    value={valores.vencimento}
                    onChange={(e) => set('vencimento', e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-documento" className="text-xs">
                    Documento / nº nota
                  </Label>
                  <Input
                    id="titulo-documento"
                    value={valores.documento}
                    onChange={(e) => set('documento', e.target.value)}
                    placeholder="Opcional"
                    autoComplete="off"
                  />
                </div>
              </div>
            </section>

            {/* Classificação: plano de contas com busca inline */}
            <section className={`${cartao} p-3.5`}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className={`${rotulo} flex items-center gap-1.5`}>
                  <ListTree className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  Classificação
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px] text-blue-700"
                  onClick={() => setDialogConsulta(true)}
                >
                  <Building2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Centro de custo
                </Button>
              </div>

              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-busca-conta" className="text-xs">
                    Conta do Plano de Contas ({isPagar ? 'despesa/saída' : 'receita/entrada'}) *
                  </Label>
                  {contaSelecionada ? (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                      <span className="truncate">
                        <span className="font-mono text-xs text-slate-500">
                          {contaSelecionada.codigo}
                        </span>{' '}
                        <span className="font-semibold text-slate-800">
                          {contaSelecionada.nome}
                        </span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 px-2 text-[11px]"
                        onClick={() => {
                          set('plano_conta', '')
                          setBuscaConta('')
                        }}
                      >
                        Trocar
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <Input
                          id="titulo-busca-conta"
                          value={buscaConta}
                          onChange={(e) => setBuscaConta(e.target.value)}
                          placeholder="Busque por código (CO-150) ou nome (energia, frete…)"
                          className="pl-8"
                          autoComplete="off"
                        />
                      </div>
                      <div className="max-h-44 overflow-y-auto rounded-md border bg-white">
                        {contas.length === 0 && (
                          <p className="p-3 text-xs text-slate-500">
                            Esta empresa não tem plano de contas. Cadastre o plano antes de lançar
                            títulos.
                          </p>
                        )}
                        {contas.length > 0 && contasFiltradas.length === 0 && (
                          <p className="p-3 text-xs text-slate-500">
                            Nenhuma conta com “{buscaConta}”.
                          </p>
                        )}
                        {contasFiltradas.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              set('plano_conta', c.id)
                              setBuscaConta('')
                            }}
                            className="flex w-full items-center gap-2 border-b px-3 py-1.5 text-left text-sm last:border-b-0 hover:bg-slate-50"
                          >
                            <span className="font-mono text-[11px] text-slate-500">{c.codigo}</span>
                            <span className="truncate text-slate-800">{c.nome}</span>
                          </button>
                        ))}
                      </div>
                      {contas.length > contasFiltradas.length && (
                        <p className="text-[11px] text-slate-500">
                          Mostrando {contasFiltradas.length} de {contas.length} contas — refine a
                          busca para ver outras.
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-centro" className="text-xs">
                    Centro de custo
                  </Label>
                  <Select
                    value={valores.centro}
                    onValueChange={(v) => set('centro', v === 'none' ? '' : v)}
                  >
                    <SelectTrigger id="titulo-centro">
                      <SelectValue placeholder="Opcional" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem centro</SelectItem>
                      {centros.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            {/* Complemento */}
            <section className={`${cartao} p-3.5`}>
              <p className={`${rotulo} mb-2 flex items-center gap-1.5`}>
                <Landmark className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Complemento
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-conta-bancaria" className="text-xs">
                    Conta bancária
                  </Label>
                  <Select
                    value={valores.conta_bancaria}
                    onValueChange={(v) => set('conta_bancaria', v === 'none' ? '' : v)}
                  >
                    <SelectTrigger id="titulo-conta-bancaria">
                      <SelectValue placeholder="Opcional — usada na baixa/conciliação" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem conta bancária</SelectItem>
                      {contasBancarias.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.apelido || c.banco}
                          {c.banco && c.apelido ? ` (${c.banco})` : ''}
                          {c.agencia || c.conta
                            ? ` · ${[c.agencia, c.conta].filter(Boolean).join('/')}`
                            : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="titulo-forma" className="text-xs">
                    Forma de {isPagar ? 'pagamento' : 'recebimento'}
                  </Label>
                  <Input
                    id="titulo-forma"
                    value={valores.forma_pagamento}
                    onChange={(e) => set('forma_pagamento', e.target.value)}
                    placeholder="Opcional (PIX, boleto, transferência…)"
                    autoComplete="off"
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="titulo-obs" className="text-xs">
                    Observações
                  </Label>
                  <Textarea
                    id="titulo-obs"
                    value={valores.observacoes}
                    onChange={(e) => set('observacoes', e.target.value)}
                    rows={2}
                    placeholder="Opcional"
                  />
                </div>
              </div>
            </section>

            {titulo && (
              <p className="text-[11px] text-slate-500">
                Cadastrado em {formatarDataBr(titulo.created)}.
              </p>
            )}
          </div>

          {/* Rodapé fixo com checklist */}
          <DialogFooter className="border-t border-slate-200 bg-white px-5 py-3 sm:justify-between">
            <div className="text-xs text-amber-700" role="status">
              {pendencias.length > 0 ? (
                <>
                  <span className="font-semibold">Falta para salvar: </span>
                  {pendencias.join(' · ')}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Tudo preenchido — pode gravar
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={salvar} disabled={salvando}>
                {salvando ? 'Salvando…' : titulo ? 'Salvar alterações' : 'Cadastrar título'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DialogConsultarPlanoCentro
        open={dialogConsulta}
        onOpenChange={setDialogConsulta}
        empresaId={empresaId}
        userId={userId}
        contas={contas}
        centros={centros}
        contaSelecionada={valores.plano_conta}
        tipoCentroSugerido={isPagar ? 'Despesa' : 'Receita'}
        onEscolherConta={(id) => set('plano_conta', id)}
        onCentroCriado={(centro) => {
          onCentroCriado(centro)
          set('centro', centro.id)
        }}
      />

      <DialogFornecedor
        open={dialogFornecedor}
        onOpenChange={setDialogFornecedor}
        empresaId={empresaId}
        userId={userId}
        fornecedores={fornecedores}
        onSalvo={(f) => {
          setValores((atual) => ({
            ...atual,
            parte: f.razao_social,
            fornecedor: f.id,
            documento: atual.documento || f.cnpj_cpf || '',
          }))
          setListaFornecedorAberta(false)
          onFornecedorSalvo(f)
        }}
      />
    </>
  )
}
