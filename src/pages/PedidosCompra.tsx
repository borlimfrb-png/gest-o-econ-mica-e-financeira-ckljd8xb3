/**
 * Gestão Financeira › Pedidos de Compras
 *
 * Duas abas:
 * - Pedidos: pedido com fornecedor, itens, totais e status; ao marcar como
 *   recebido, os itens entram no Estoque de Produtos (cria o produto pelo
 *   código/nome quando ainda não existe).
 * - Fornecedores: cadastro completo (CNPJ/CPF, contato, endereço).
 *
 * Cada item pode apontar para um produto do catálogo da Formação de Preço
 * (relation em pedidos_compra_itens.produto, migração 0130), ou ser texto livre.
 */
import pb from '@/lib/pocketbase/client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import {
  estoqueService,
  fornecedoresService,
  pedidosCompraService,
  vinculoPrecoService,
} from '@/services/gestaoFinanceiraService'
import type {
  EstoqueMovimentoRecord,
  EstoqueProdutoRecord,
  FornecedorRecord,
  ItemPedidoDraft,
  PedidoCompraItemRecord,
  PedidoCompraRecord,
  ProdutoPrecoResumo,
  StatusPedidoCompra,
} from '@/types/gestaoFinanceira'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Building2,
  ClipboardList,
  Loader2,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'

function brl(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
}

function dataBr(iso?: string): string {
  if (!iso) return '—'
  const d = iso.slice(0, 10)
  const [a, m, dia] = d.split('-')
  return `${dia}/${m}/${a}`
}

const ROTULO_STATUS: Record<StatusPedidoCompra, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  recebido: 'Recebido',
  cancelado: 'Cancelado',
}

const COR_STATUS: Record<StatusPedidoCompra, string> = {
  rascunho: 'bg-slate-100 text-slate-700 border-slate-200',
  enviado: 'bg-blue-100 text-blue-800 border-blue-200',
  aprovado: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  recebido: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  cancelado: 'bg-rose-100 text-rose-800 border-rose-200',
}

// Coleções assinadas pelo realtime (fora do componente: a lista recriada a cada
// render derrubaria e reassinaria as inscrições em loop).
const COLECOES_REALTIME = ['pedidos_compra', 'pedidos_compra_itens', 'fornecedores']

interface FormPedido {
  id?: string
  fornecedor: string
  numero: string
  data_pedido: string
  previsao_entrega: string
  status: StatusPedidoCompra
  condicao_pagamento: string
  solicitante: string
  observacoes: string
}

const NOVO_PEDIDO: FormPedido = {
  fornecedor: '',
  numero: '',
  data_pedido: new Date().toISOString().slice(0, 10),
  previsao_entrega: '',
  status: 'rascunho',
  condicao_pagamento: '',
  solicitante: '',
  observacoes: '',
}

interface FormFornecedor {
  id?: string
  tipo_pessoa: 'PJ' | 'PF'
  cnpj_cpf: string
  razao_social: string
  nome_fantasia: string
  inscricao_estadual: string
  email: string
  telefone: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  estado: string
  prazo_entrega_dias: string
  observacoes: string
}

const NOVO_FORNECEDOR: FormFornecedor = {
  tipo_pessoa: 'PJ',
  cnpj_cpf: '',
  razao_social: '',
  nome_fantasia: '',
  inscricao_estadual: '',
  email: '',
  telefone: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  estado: '',
  prazo_entrega_dias: '',
  observacoes: '',
}

const ITEM_VAZIO: ItemPedidoDraft = { descricao: '', quantidade: 1, valor_unitario: 0 }

export default function PedidosCompra() {
  const { toast } = useToast()
  const { user } = useAuth()
  const { selectedEmpresaId, empresasIdsAtivas } = useFilter()

  const empresasIds = useMemo(() => empresasIdsAtivas || [], [empresasIdsAtivas])
  const empresaId =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
      ? selectedEmpresaId
      : empresasIds[0] || ''

  const [aba, setAba] = useState<'pedidos' | 'fornecedores'>('pedidos')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const [pedidos, setPedidos] = useState<PedidoCompraRecord[]>([])
  const [itens, setItens] = useState<PedidoCompraItemRecord[]>([])
  const [fornecedores, setFornecedores] = useState<FornecedorRecord[]>([])
  const [produtos, setProdutos] = useState<EstoqueProdutoRecord[]>([])
  const [movimentos, setMovimentos] = useState<EstoqueMovimentoRecord[]>([])
  // Catálogo de produtos da Formação de Preço: usado para escolher o item e para
  // vincular automaticamente no recebimento.
  const [produtosPreco, setProdutosPreco] = useState<ProdutoPrecoResumo[]>([])

  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusPedidoCompra>('todos')

  const [modalPedido, setModalPedido] = useState(false)
  const [formPedido, setFormPedido] = useState<FormPedido>(NOVO_PEDIDO)
  const [itensForm, setItensForm] = useState<ItemPedidoDraft[]>([ITEM_VAZIO])

  const [modalFornecedor, setModalFornecedor] = useState(false)
  const [formFornecedor, setFormFornecedor] = useState<FormFornecedor>(NOVO_FORNECEDOR)

  // Cadastro rápido de produto no catálogo da Formação de Preço
  const [modalProdutoCatalogo, setModalProdutoCatalogo] = useState(false)
  const [itemAlvoProduto, setItemAlvoProduto] = useState<number | null>(null)
  const [novoProduto, setNovoProduto] = useState({
    codigo: '',
    nome: '',
    unidade: 'UN',
    categoria: '',
    custo: '',
    preco_venda: '',
  })

  const [excluirPedido, setExcluirPedido] = useState<PedidoCompraRecord | null>(null)
  const [excluirFornecedor, setExcluirFornecedor] = useState<FornecedorRecord | null>(null)
  const [recebendo, setRecebendo] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    if (!empresasIds.length) {
      setPedidos([])
      setItens([])
      setFornecedores([])
      setProdutos([])
      setMovimentos([])
      setProdutosPreco([])
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      const [p, i, f, pr, mv, pp] = await Promise.all([
        pedidosCompraService.listar(empresasIds),
        pedidosCompraService.listarItens(empresasIds),
        fornecedoresService.listar(empresasIds),
        estoqueService.listarProdutos(empresasIds),
        estoqueService.listarMovimentos(empresasIds),
        vinculoPrecoService.listarProdutosPreco(empresasIds),
      ])
      setPedidos(p)
      setItens(i)
      setFornecedores(f)
      setProdutos(pr)
      setMovimentos(mv)
      setProdutosPreco(pp)
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar pedidos e fornecedores.',
      })
      console.error(err)
    } finally {
      setCarregando(false)
    }
  }, [empresasIds.join('|')])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced(COLECOES_REALTIME, () => carregar())

  const pedidosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return pedidos.filter((p) => {
      if (filtroStatus !== 'todos' && p.status !== filtroStatus) return false
      if (!termo) return true
      const fornecedorNome = (p.expand?.fornecedor?.razao_social || '').toLowerCase()
      return (
        (p.numero || '').toLowerCase().includes(termo) ||
        fornecedorNome.includes(termo) ||
        (p.solicitante || '').toLowerCase().includes(termo)
      )
    })
  }, [pedidos, busca, filtroStatus])

  const totalItensPedido = (pedidoId: string) => itens.filter((i) => i.pedido === pedidoId).length

  const abrirNovoPedido = () => {
    setFormPedido({ ...NOVO_PEDIDO, numero: String(pedidos.length + 1).padStart(4, '0') })
    setItensForm([ITEM_VAZIO])
    setModalPedido(true)
  }

  const abrirEdicaoPedido = (pedido: PedidoCompraRecord) => {
    setFormPedido({
      id: pedido.id,
      fornecedor: pedido.fornecedor || '',
      numero: pedido.numero || '',
      data_pedido: pedido.data_pedido?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      previsao_entrega: pedido.previsao_entrega?.slice(0, 10) || '',
      status: pedido.status,
      condicao_pagamento: pedido.condicao_pagamento || '',
      solicitante: pedido.solicitante || '',
      observacoes: pedido.observacoes || '',
    })
    const doPedido = itens
      .filter((i) => i.pedido === pedido.id)
      .map<ItemPedidoDraft>((i) => ({
        id: i.id,
        descricao: i.descricao,
        codigo: i.codigo,
        unidade: i.unidade,
        quantidade: Number(i.quantidade) || 0,
        valor_unitario: Number(i.valor_unitario) || 0,
        produto: i.produto,
      }))
    setItensForm(doPedido.length ? doPedido : [ITEM_VAZIO])
    setModalPedido(true)
  }

  const totalForm = itensForm.reduce(
    (s, i) => s + (Number(i.quantidade) || 0) * (Number(i.valor_unitario) || 0),
    0,
  )

  const salvarPedido = async () => {
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Empresa não selecionada',
        description: 'Escolha uma empresa específica no seletor do topo para lançar pedidos.',
      })
      return
    }
    if (!formPedido.fornecedor) {
      toast({
        variant: 'destructive',
        title: 'Fornecedor obrigatório',
        description: 'Selecione o fornecedor do pedido (cadastre um se a lista estiver vazia).',
      })
      return
    }
    const itensValidos = itensForm.filter(
      (i) => i.descricao.trim() && (Number(i.quantidade) || 0) > 0,
    )
    if (itensValidos.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sem itens',
        description: 'Inclua ao menos um item com descrição e quantidade.',
      })
      return
    }

    setSalvando(true)
    try {
      await pedidosCompraService.salvar(
        {
          id: formPedido.id,
          empresaId,
          userId: user?.id || '',
          fornecedor: formPedido.fornecedor,
          numero: formPedido.numero,
          data_pedido: formPedido.data_pedido,
          previsao_entrega: formPedido.previsao_entrega,
          status: formPedido.status,
          condicao_pagamento: formPedido.condicao_pagamento,
          solicitante: formPedido.solicitante,
          observacoes: formPedido.observacoes,
        },
        itensValidos,
        itens,
      )
      toast({
        title: formPedido.id ? 'Pedido atualizado' : 'Pedido criado',
        description: `${itensValidos.length} item(ns) — total ${brl(totalForm)}.`,
      })
      setModalPedido(false)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar pedido',
        description: err?.message || 'Verifique os dados informados.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const receberNoEstoque = async (pedido: PedidoCompraRecord) => {
    setRecebendo(pedido.id)
    try {
      const resultado = await estoqueService.receberPedido(
        pedido,
        itens,
        produtos,
        movimentos,
        { empresaId: pedido.empresa, userId: user?.id || '' },
        produtosPreco,
      )
      toast({
        title: 'Pedido recebido no estoque',
        description: `${resultado.recebidos} item(ns) lançado(s)${
          resultado.produtosCriados ? `, ${resultado.produtosCriados} produto(s) criado(s)` : ''
        }${resultado.jaRecebidos ? `, ${resultado.jaRecebidos} já estavam lançados` : ''}.`,
      })
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao receber pedido',
        description: err?.message || 'Não foi possível lançar a entrada no estoque.',
      })
    } finally {
      setRecebendo(null)
    }
  }

  const abrirNovoProdutoCatalogo = (idxItem: number | null) => {
    const item = idxItem !== null ? itensForm[idxItem] : undefined
    setItemAlvoProduto(idxItem)
    setNovoProduto({
      codigo: item?.codigo || '',
      nome: item?.descricao || '',
      unidade: item?.unidade || 'UN',
      categoria: '',
      custo: item?.valor_unitario ? String(item.valor_unitario) : '',
      preco_venda: '',
    })
    setModalProdutoCatalogo(true)
  }

  const salvarProdutoCatalogo = async () => {
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Empresa não selecionada',
        description: 'Escolha uma empresa específica no seletor do topo.',
      })
      return
    }
    if (!novoProduto.nome.trim()) {
      toast({ variant: 'destructive', title: 'Informe o nome do produto' })
      return
    }
    setSalvando(true)
    try {
      const criado = await pb.collection('produtos').create({
        empresa: empresaId,
        user: user?.id || '',
        codigo: novoProduto.codigo.trim() || undefined,
        nome: novoProduto.nome.trim(),
        unidade: novoProduto.unidade.trim().toUpperCase() || 'UN',
        categoria: novoProduto.categoria.trim() || undefined,
        custo: novoProduto.custo ? Number(novoProduto.custo) : undefined,
        preco_venda: novoProduto.preco_venda ? Number(novoProduto.preco_venda) : undefined,
      })

      // Espelha no Estoque já vinculado, para o recebimento ter onde dar saldo.
      await estoqueService.criarProduto({
        empresaId,
        userId: user?.id || '',
        codigo: novoProduto.codigo.trim() || undefined,
        nome: novoProduto.nome.trim(),
        unidade: novoProduto.unidade.trim().toUpperCase() || 'UN',
        categoria: novoProduto.categoria.trim() || undefined,
        preco_custo: novoProduto.custo ? Number(novoProduto.custo) : undefined,
        preco_venda: novoProduto.preco_venda ? Number(novoProduto.preco_venda) : undefined,
        produto_preco: criado.id,
        ativo: true,
      })

      if (itemAlvoProduto !== null) {
        setItensForm((lista) =>
          lista.map((x, i) =>
            i === itemAlvoProduto
              ? {
                  ...x,
                  produto: criado.id,
                  descricao: novoProduto.nome.trim(),
                  codigo: novoProduto.codigo.trim() || x.codigo,
                  unidade: novoProduto.unidade.trim().toUpperCase() || x.unidade,
                  valor_unitario: novoProduto.custo ? Number(novoProduto.custo) : x.valor_unitario,
                }
              : x,
          ),
        )
      }

      toast({
        title: 'Produto cadastrado',
        description: `${novoProduto.nome.trim()} foi criado na Formação de Preço e ligado ao Estoque.`,
      })
      setModalProdutoCatalogo(false)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar produto',
        description: err?.message || 'Verifique os dados informados.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const confirmarExclusaoPedido = async () => {
    if (!excluirPedido) return
    try {
      await pedidosCompraService.excluir(excluirPedido.id)
      toast({ title: 'Pedido excluído', description: 'O pedido e seus itens foram removidos.' })
      setExcluirPedido(null)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  const abrirNovoFornecedor = () => {
    setFormFornecedor(NOVO_FORNECEDOR)
    setModalFornecedor(true)
  }

  const abrirEdicaoFornecedor = (f: FornecedorRecord) => {
    setFormFornecedor({
      id: f.id,
      tipo_pessoa: f.tipo_pessoa || 'PJ',
      cnpj_cpf: f.cnpj_cpf || '',
      razao_social: f.razao_social || '',
      nome_fantasia: f.nome_fantasia || '',
      inscricao_estadual: f.inscricao_estadual || '',
      email: f.email || '',
      telefone: f.telefone || '',
      cep: f.cep || '',
      logradouro: f.logradouro || '',
      numero: f.numero || '',
      complemento: f.complemento || '',
      bairro: f.bairro || '',
      cidade: f.cidade || '',
      estado: f.estado || '',
      prazo_entrega_dias: f.prazo_entrega_dias ? String(f.prazo_entrega_dias) : '',
      observacoes: f.observacoes || '',
    })
    setModalFornecedor(true)
  }

  const salvarFornecedor = async () => {
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Empresa não selecionada',
        description: 'Escolha uma empresa específica no seletor do topo.',
      })
      return
    }
    if (!formFornecedor.razao_social.trim()) {
      toast({
        variant: 'destructive',
        title: 'Campo obrigatório',
        description: 'Informe a razão social ou o nome do fornecedor.',
      })
      return
    }
    const doc = formFornecedor.cnpj_cpf.replace(/\D/g, '')
    if (doc && doc.length !== 11 && doc.length !== 14) {
      toast({
        variant: 'destructive',
        title: 'Documento inválido',
        description: 'O CPF deve ter 11 dígitos e o CNPJ 14.',
      })
      return
    }

    setSalvando(true)
    try {
      const corpo = {
        tipo_pessoa: formFornecedor.tipo_pessoa,
        cnpj_cpf: formFornecedor.cnpj_cpf.trim() || undefined,
        razao_social: formFornecedor.razao_social.trim(),
        nome_fantasia: formFornecedor.nome_fantasia.trim() || undefined,
        inscricao_estadual: formFornecedor.inscricao_estadual.trim() || undefined,
        email: formFornecedor.email.trim() || undefined,
        telefone: formFornecedor.telefone.trim() || undefined,
        cep: formFornecedor.cep.trim() || undefined,
        logradouro: formFornecedor.logradouro.trim() || undefined,
        numero: formFornecedor.numero.trim() || undefined,
        complemento: formFornecedor.complemento.trim() || undefined,
        bairro: formFornecedor.bairro.trim() || undefined,
        cidade: formFornecedor.cidade.trim() || undefined,
        estado: formFornecedor.estado.trim().toUpperCase() || undefined,
        prazo_entrega_dias: formFornecedor.prazo_entrega_dias
          ? Number(formFornecedor.prazo_entrega_dias)
          : undefined,
        observacoes: formFornecedor.observacoes.trim() || undefined,
        ativo: true,
      }

      if (formFornecedor.id) {
        await fornecedoresService.atualizar(formFornecedor.id, corpo)
        toast({ title: 'Fornecedor atualizado', description: corpo.razao_social })
      } else {
        await fornecedoresService.criar({ ...corpo, empresaId, userId: user?.id || '' })
        toast({ title: 'Fornecedor cadastrado', description: corpo.razao_social })
      }
      setModalFornecedor(false)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar fornecedor',
        description: err?.message || 'Verifique os dados.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const confirmarExclusaoFornecedor = async () => {
    if (!excluirFornecedor) return
    try {
      await fornecedoresService.excluir(excluirFornecedor.id)
      toast({ title: 'Fornecedor excluído' })
      setExcluirFornecedor(null)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">Pedidos de Compras</h1>
          <p className="text-xs text-[#5B6B7F]">
            Solicite, aprove e receba compras — o recebimento alimenta o Estoque de Produtos.
          </p>
        </div>
        <div className="flex gap-2">
          {aba === 'pedidos' ? (
            <Button onClick={abrirNovoPedido} className="gap-2">
              <Plus className="w-4 h-4" />
              Novo Pedido
            </Button>
          ) : (
            <Button onClick={abrirNovoFornecedor} className="gap-2">
              <Plus className="w-4 h-4" />
              Novo Fornecedor
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setAba('pedidos')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            aba === 'pedidos'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <ClipboardList className="w-4 h-4 inline mr-1.5" />
          Pedidos ({pedidos.length})
        </button>
        <button
          type="button"
          onClick={() => setAba('fornecedores')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            aba === 'fornecedores'
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Building2 className="w-4 h-4 inline mr-1.5" />
          Fornecedores ({fornecedores.length})
        </button>
      </div>

      {aba === 'pedidos' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base">Pedidos registrados</CardTitle>
            <div className="flex gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar nº, fornecedor ou solicitante"
                  className="pl-8 h-9 w-64"
                />
              </div>
              <Select
                value={filtroStatus}
                onValueChange={(v) => setFiltroStatus(v as 'todos' | StatusPedidoCompra)}
              >
                <SelectTrigger className="h-9 w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os status</SelectItem>
                  <SelectItem value="rascunho">Rascunho</SelectItem>
                  <SelectItem value="enviado">Enviado</SelectItem>
                  <SelectItem value="aprovado">Aprovado</SelectItem>
                  <SelectItem value="recebido">Recebido</SelectItem>
                  <SelectItem value="cancelado">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {carregando ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Carregando pedidos...
              </div>
            ) : pedidosFiltrados.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground">
                Nenhum pedido encontrado. Clique em “Novo Pedido” para começar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                      <th className="py-2 pr-3">Nº</th>
                      <th className="py-2 pr-3">Fornecedor</th>
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Previsão</th>
                      <th className="py-2 pr-3">Itens</th>
                      <th className="py-2 pr-3 text-right">Total</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedidosFiltrados.map((p) => (
                      <tr key={p.id} className="border-b last:border-0 hover:bg-slate-50">
                        <td className="py-2 pr-3 font-semibold text-[#0B1F3A]">
                          {p.numero || '—'}
                        </td>
                        <td className="py-2 pr-3">{p.expand?.fornecedor?.razao_social || '—'}</td>
                        <td className="py-2 pr-3">{dataBr(p.data_pedido)}</td>
                        <td className="py-2 pr-3">{dataBr(p.previsao_entrega)}</td>
                        <td className="py-2 pr-3">{totalItensPedido(p.id)}</td>
                        <td className="py-2 pr-3 text-right font-medium">{brl(p.valor_total)}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded border font-semibold uppercase ${COR_STATUS[p.status]}`}
                          >
                            {ROTULO_STATUS[p.status]}
                          </span>
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex justify-end gap-1">
                            {p.status !== 'recebido' && p.status !== 'cancelado' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 gap-1"
                                onClick={() => receberNoEstoque(p)}
                                disabled={recebendo === p.id}
                                title="Receber no estoque"
                              >
                                {recebendo === p.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <PackageCheck className="w-3.5 h-3.5" />
                                )}
                                Receber
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2"
                              onClick={() => abrirEdicaoPedido(p)}
                              title="Editar"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-rose-600 hover:text-rose-700"
                              onClick={() => setExcluirPedido(p)}
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {aba === 'fornecedores' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fornecedores cadastrados</CardTitle>
          </CardHeader>
          <CardContent>
            {carregando ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Carregando fornecedores...
              </div>
            ) : fornecedores.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground">
                Nenhum fornecedor cadastrado ainda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                      <th className="py-2 pr-3">Razão social</th>
                      <th className="py-2 pr-3">CNPJ/CPF</th>
                      <th className="py-2 pr-3">Contato</th>
                      <th className="py-2 pr-3">Cidade/UF</th>
                      <th className="py-2 pr-3">Prazo</th>
                      <th className="py-2 pr-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fornecedores.map((f) => (
                      <tr key={f.id} className="border-b last:border-0 hover:bg-slate-50">
                        <td className="py-2 pr-3 font-medium text-[#0B1F3A]">
                          {f.razao_social}
                          {f.nome_fantasia ? (
                            <span className="text-xs text-slate-500 block">{f.nome_fantasia}</span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">{f.cnpj_cpf || '—'}</td>
                        <td className="py-2 pr-3">
                          <span className="block">{f.telefone || '—'}</span>
                          <span className="text-xs text-slate-500">{f.email || ''}</span>
                        </td>
                        <td className="py-2 pr-3">
                          {f.cidade ? `${f.cidade}${f.estado ? `/${f.estado}` : ''}` : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          {f.prazo_entrega_dias ? `${f.prazo_entrega_dias} dias` : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2"
                              onClick={() => abrirEdicaoFornecedor(f)}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-rose-600 hover:text-rose-700"
                              onClick={() => setExcluirFornecedor(f)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ------------------------------------------------ Modal Pedido */}
      <Dialog open={modalPedido} onOpenChange={setModalPedido}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{formPedido.id ? 'Editar Pedido' : 'Novo Pedido de Compra'}</DialogTitle>
            <DialogDescription>
              Informe o fornecedor e os itens. O total é calculado a partir dos itens.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label>Fornecedor *</Label>
                <Select
                  value={formPedido.fornecedor}
                  onValueChange={(v) => setFormPedido((p) => ({ ...p, fornecedor: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {fornecedores.length === 0 ? (
                      <SelectItem value="__vazio" disabled>
                        Cadastre um fornecedor primeiro
                      </SelectItem>
                    ) : (
                      fornecedores.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.razao_social}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Número</Label>
                <Input
                  value={formPedido.numero}
                  onChange={(e) => setFormPedido((p) => ({ ...p, numero: e.target.value }))}
                />
              </div>
              <div>
                <Label>Status</Label>
                <Select
                  value={formPedido.status}
                  onValueChange={(v) =>
                    setFormPedido((p) => ({ ...p, status: v as StatusPedidoCompra }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rascunho">Rascunho</SelectItem>
                    <SelectItem value="enviado">Enviado</SelectItem>
                    <SelectItem value="aprovado">Aprovado</SelectItem>
                    <SelectItem value="recebido">Recebido</SelectItem>
                    <SelectItem value="cancelado">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label>Data do pedido *</Label>
                <Input
                  type="date"
                  value={formPedido.data_pedido}
                  onChange={(e) => setFormPedido((p) => ({ ...p, data_pedido: e.target.value }))}
                />
              </div>
              <div>
                <Label>Previsão de entrega</Label>
                <Input
                  type="date"
                  value={formPedido.previsao_entrega}
                  onChange={(e) =>
                    setFormPedido((p) => ({ ...p, previsao_entrega: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label>Condição de pagamento</Label>
                <Input
                  placeholder="Ex: 30/60 dias"
                  value={formPedido.condicao_pagamento}
                  onChange={(e) =>
                    setFormPedido((p) => ({ ...p, condicao_pagamento: e.target.value }))
                  }
                />
              </div>
            </div>

            <div>
              <Label>Solicitante</Label>
              <Input
                placeholder="Quem pediu a compra"
                value={formPedido.solicitante}
                onChange={(e) => setFormPedido((p) => ({ ...p, solicitante: e.target.value }))}
              />
            </div>

            <div className="border rounded-lg p-3 bg-muted/20">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold">Itens do pedido</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1 h-7"
                  onClick={() => setItensForm((lista) => [...lista, ITEM_VAZIO])}
                >
                  <Plus className="w-3.5 h-3.5" /> Item
                </Button>
              </div>

              <p className="text-[11px] text-slate-500 mb-2">
                Escolha um produto do catálogo da Formação de Preço e o item é preenchido
                automaticamente — ou digite a descrição livremente. No recebimento, o produto é
                criado no Estoque quando ainda não existir.
              </p>

              <div className="space-y-2">
                {itensForm.map((item, idx) => (
                  <div key={idx} className="bg-white rounded p-2 border space-y-2">
                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <Label className="text-[11px]">Produto do catálogo</Label>
                        <Select
                          value={item.produto || '__avulso'}
                          onValueChange={(v) => {
                            if (v === '__novo') {
                              abrirNovoProdutoCatalogo(idx)
                              return
                            }
                            const escolhido =
                              v === '__avulso' ? undefined : produtosPreco.find((p) => p.id === v)
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      produto: escolhido?.id,
                                      descricao: escolhido ? escolhido.nome : x.descricao,
                                      codigo: escolhido?.codigo ?? x.codigo,
                                      unidade: escolhido?.unidade ?? x.unidade,
                                      valor_unitario: escolhido?.custo ?? x.valor_unitario,
                                    }
                                  : x,
                              ),
                            )
                          }}
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue placeholder="Item avulso" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__avulso">Item avulso (texto livre)</SelectItem>
                            {produtosPreco.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.codigo ? `${p.codigo} — ` : ''}
                                {p.nome}
                              </SelectItem>
                            ))}
                            <SelectItem value="__novo">+ Cadastrar novo produto…</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1 shrink-0"
                        title="Cadastrar produto no catálogo e usar neste item"
                        onClick={() => abrirNovoProdutoCatalogo(idx)}
                      >
                        <Package className="w-3.5 h-3.5" />
                        Novo
                      </Button>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-2">
                        <Label className="text-[11px]">Código</Label>
                        <Input
                          className="h-8"
                          value={item.codigo || ''}
                          onChange={(e) =>
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx ? { ...x, codigo: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="col-span-4">
                        <Label className="text-[11px]">Descrição *</Label>
                        <Input
                          className="h-8"
                          value={item.descricao}
                          onChange={(e) =>
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx ? { ...x, descricao: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="col-span-1">
                        <Label className="text-[11px]">Un.</Label>
                        <Input
                          className="h-8"
                          value={item.unidade || ''}
                          onChange={(e) =>
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx ? { ...x, unidade: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="col-span-2">
                        <Label className="text-[11px]">Qtd.</Label>
                        <Input
                          className="h-8"
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.quantidade}
                          onChange={(e) =>
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx ? { ...x, quantidade: Number(e.target.value) } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="col-span-2">
                        <Label className="text-[11px]">Vlr. unitário</Label>
                        <Input
                          className="h-8"
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.valor_unitario}
                          onChange={(e) =>
                            setItensForm((lista) =>
                              lista.map((x, i) =>
                                i === idx ? { ...x, valor_unitario: Number(e.target.value) } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-rose-600"
                          onClick={() =>
                            setItensForm((lista) =>
                              lista.length === 1 ? lista : lista.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end mt-3 text-sm font-semibold text-[#0B1F3A]">
                Total do pedido: {brl(totalForm)}
              </div>
            </div>

            <div>
              <Label>Observações</Label>
              <Textarea
                rows={2}
                value={formPedido.observacoes}
                onChange={(e) => setFormPedido((p) => ({ ...p, observacoes: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalPedido(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvarPedido} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              {formPedido.id ? 'Salvar alterações' : 'Criar pedido'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------------------------------------------- Modal Fornecedor */}
      <Dialog open={modalFornecedor} onOpenChange={setModalFornecedor}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{formFornecedor.id ? 'Editar Fornecedor' : 'Novo Fornecedor'}</DialogTitle>
            <DialogDescription>
              Dados usados nos pedidos de compra e nas notas de entrada.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label>Tipo</Label>
                <Select
                  value={formFornecedor.tipo_pessoa}
                  onValueChange={(v) =>
                    setFormFornecedor((f) => ({ ...f, tipo_pessoa: v as 'PJ' | 'PF' }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PJ">Pessoa Jurídica (CNPJ)</SelectItem>
                    <SelectItem value="PF">Pessoa Física (CPF)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{formFornecedor.tipo_pessoa === 'PJ' ? 'CNPJ' : 'CPF'}</Label>
                <Input
                  value={formFornecedor.cnpj_cpf}
                  onChange={(e) => setFormFornecedor((f) => ({ ...f, cnpj_cpf: e.target.value }))}
                  placeholder={
                    formFornecedor.tipo_pessoa === 'PJ' ? '00.000.000/0001-00' : '000.000.000-00'
                  }
                />
              </div>
              <div>
                <Label>Inscrição estadual</Label>
                <Input
                  value={formFornecedor.inscricao_estadual}
                  onChange={(e) =>
                    setFormFornecedor((f) => ({ ...f, inscricao_estadual: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label>Razão social / Nome *</Label>
                <Input
                  value={formFornecedor.razao_social}
                  onChange={(e) =>
                    setFormFornecedor((f) => ({ ...f, razao_social: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label>Nome fantasia</Label>
                <Input
                  value={formFornecedor.nome_fantasia}
                  onChange={(e) =>
                    setFormFornecedor((f) => ({ ...f, nome_fantasia: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <Label>E-mail</Label>
                <Input
                  type="email"
                  value={formFornecedor.email}
                  onChange={(e) => setFormFornecedor((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div>
                <Label>Telefone</Label>
                <Input
                  value={formFornecedor.telefone}
                  onChange={(e) => setFormFornecedor((f) => ({ ...f, telefone: e.target.value }))}
                />
              </div>
              <div>
                <Label>Prazo de entrega (dias)</Label>
                <Input
                  type="number"
                  min={0}
                  value={formFornecedor.prazo_entrega_dias}
                  onChange={(e) =>
                    setFormFornecedor((f) => ({ ...f, prazo_entrega_dias: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="border rounded-lg p-3 bg-muted/20 space-y-3">
              <div className="text-sm font-semibold">Endereço</div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <Label>CEP</Label>
                  <Input
                    value={formFornecedor.cep}
                    onChange={(e) => setFormFornecedor((f) => ({ ...f, cep: e.target.value }))}
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>Logradouro</Label>
                  <Input
                    value={formFornecedor.logradouro}
                    onChange={(e) =>
                      setFormFornecedor((f) => ({ ...f, logradouro: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <Label>Número</Label>
                  <Input
                    value={formFornecedor.numero}
                    onChange={(e) => setFormFornecedor((f) => ({ ...f, numero: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <Label>Complemento</Label>
                  <Input
                    value={formFornecedor.complemento}
                    onChange={(e) =>
                      setFormFornecedor((f) => ({ ...f, complemento: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <Label>Bairro</Label>
                  <Input
                    value={formFornecedor.bairro}
                    onChange={(e) => setFormFornecedor((f) => ({ ...f, bairro: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Cidade</Label>
                  <Input
                    value={formFornecedor.cidade}
                    onChange={(e) => setFormFornecedor((f) => ({ ...f, cidade: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>UF</Label>
                  <Input
                    maxLength={2}
                    value={formFornecedor.estado}
                    onChange={(e) =>
                      setFormFornecedor((f) => ({ ...f, estado: e.target.value.toUpperCase() }))
                    }
                  />
                </div>
              </div>
            </div>

            <div>
              <Label>Observações</Label>
              <Textarea
                rows={2}
                value={formFornecedor.observacoes}
                onChange={(e) => setFormFornecedor((f) => ({ ...f, observacoes: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalFornecedor(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvarFornecedor} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              {formFornecedor.id ? 'Salvar alterações' : 'Cadastrar fornecedor'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------- Modal novo produto (catálogo) */}
      <Dialog open={modalProdutoCatalogo} onOpenChange={setModalProdutoCatalogo}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="w-5 h-5 text-blue-600" />
              Novo produto
            </DialogTitle>
            <DialogDescription>
              O produto é criado no cadastro da Formação de Preço e já fica ligado ao Estoque, para
              receber saldo quando o pedido for recebido.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Código</Label>
                <Input
                  value={novoProduto.codigo}
                  onChange={(e) => setNovoProduto((p) => ({ ...p, codigo: e.target.value }))}
                />
              </div>
              <div className="col-span-2">
                <Label>Nome *</Label>
                <Input
                  value={novoProduto.nome}
                  onChange={(e) => setNovoProduto((p) => ({ ...p, nome: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Unidade</Label>
                <Input
                  value={novoProduto.unidade}
                  onChange={(e) => setNovoProduto((p) => ({ ...p, unidade: e.target.value }))}
                />
              </div>
              <div>
                <Label>Categoria</Label>
                <Input
                  value={novoProduto.categoria}
                  onChange={(e) => setNovoProduto((p) => ({ ...p, categoria: e.target.value }))}
                />
              </div>
              <div>
                <Label>Custo (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={novoProduto.custo}
                  onChange={(e) => setNovoProduto((p) => ({ ...p, custo: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label>Preço de venda (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={novoProduto.preco_venda}
                onChange={(e) => setNovoProduto((p) => ({ ...p, preco_venda: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setModalProdutoCatalogo(false)}
              disabled={salvando}
            >
              Cancelar
            </Button>
            <Button onClick={salvarProdutoCatalogo} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              Cadastrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!excluirPedido} onOpenChange={(o) => !o && setExcluirPedido(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir pedido?</AlertDialogTitle>
            <AlertDialogDescription>
              O pedido {excluirPedido?.numero} e todos os seus itens serão removidos. As entradas de
              estoque já lançadas permanecem.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusaoPedido}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!excluirFornecedor}
        onOpenChange={(o) => !o && setExcluirFornecedor(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fornecedor?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluirFornecedor?.razao_social} será removido do cadastro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusaoFornecedor}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
