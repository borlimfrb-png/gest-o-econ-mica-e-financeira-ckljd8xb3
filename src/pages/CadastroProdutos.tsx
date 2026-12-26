import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { produtosService, fichasTecnicasService } from '@/services/formacaoPrecoService'
import { estoqueService, vinculoPrecoService } from '@/services/gestaoFinanceiraService'
import type { EstoqueProdutoRecord } from '@/types/gestaoFinanceira'
import type { ProdutoRecord, FichaTecnicaRecord } from '@/types/finance'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useRealtime } from '@/hooks/use-realtime'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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
  Package,
  Plus,
  Pencil,
  Trash2,
  Search,
  Download,
  AlertCircle,
  TrendingUp,
  Layers,
  ClipboardList,
  DollarSign,
  Info,
  Link as LinkIcon,
  Check,
  AlertTriangle,
  History,
  Building2,
  ArrowRightLeft,
  Boxes,
} from 'lucide-react'
import { ModalHistoricoPrecos } from '@/components/ModalHistoricoPrecos'
import { InputValorBrl } from '@/components/ui/input-valor-brl'
import { parseNumeroBrl } from '@/lib/inputValorBrl'
import { ModalPdfCapacidadeA4 } from '@/components/ModalPdfCapacidadeA4'
import { Alert, AlertDescription } from '@/components/ui/alert'

function formatBrl(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return '—'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return '—'
  return `${val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`
}

interface ProdutoFormData {
  empresa: string
  codigo: string
  nome: string
  unidade: string
  categoria: string
  capacidade_producao: string
  quantidade_vendida: string
  custo: string
  preco_venda: string
  margem_desejada: string
  observacoes: string
}

const EMPTY_PRODUTO: ProdutoFormData = {
  empresa: '',
  codigo: '',
  nome: '',
  unidade: 'UN',
  categoria: '',
  capacidade_producao: '',
  quantidade_vendida: '',
  custo: '',
  preco_venda: '',
  margem_desejada: '',
  observacoes: '',
}

type ProdutoErrors = Partial<Record<keyof ProdutoFormData | 'general', string>>

export default function CadastroProdutos() {
  const { toast } = useToast()
  const { selectedEmpresaId, setSelectedEmpresaId, empresas, selectedEmpresa } = useFilter()
  const { user } = useAuth()

  const [produtos, setProdutos] = useState<ProdutoRecord[]>([])
  const [fichas, setFichas] = useState<FichaTecnicaRecord[]>([])
  // Produtos do Estoque ligados a este cadastro: o vínculo mora em
  // estoque_produtos.produto_preco (não há campo espelho em produtos).
  const [estoqueProdutos, setEstoqueProdutos] = useState<EstoqueProdutoRecord[]>([])
  const [loading, setLoading] = useState(true)

  // Filtro e busca
  const [search, setSearch] = useState('')
  const [categoriaFilter, setCategoriaFilter] = useState('todas')

  // Modal Novo / Editar
  const [modalOpen, setModalOpen] = useState(false)
  const [editingProduto, setEditingProduto] = useState<ProdutoRecord | null>(null)
  const [formData, setFormData] = useState<ProdutoFormData>(EMPTY_PRODUTO)
  const [errors, setErrors] = useState<ProdutoErrors>({})
  const [saving, setSaving] = useState(false)

  // Modal Exclusão
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [produtoToDelete, setProdutoToDelete] = useState<ProdutoRecord | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Modal Vincular Preço Sugerido da Ficha ao Produto
  const [vincularOpen, setVincularOpen] = useState(false)
  const [produtoParaVincular, setProdutoParaVincular] = useState<ProdutoRecord | null>(null)
  const [fichaParaVincular, setFichaParaVincular] = useState<FichaTecnicaRecord | null>(null)
  const [tipoPrecoVinculo, setTipoPrecoVinculo] = useState<'margem' | 'markup'>('margem')
  const [vinculandoPreco, setVinculandoPreco] = useState(false)

  // Modal Histórico de Preços
  const [historicoModalOpen, setHistoricoModalOpen] = useState(false)
  const [produtoParaHistorico, setProdutoParaHistorico] = useState<ProdutoRecord | null>(null)

  // Modal Relatório PDF A4 Utilização da Capacidade
  const [modalPdfCapacidadeOpen, setModalPdfCapacidadeOpen] = useState(false)

  // Modal Mover / Transferir Empresa
  const [transferirModalOpen, setTransferirModalOpen] = useState(false)
  const [produtoParaTransferir, setProdutoParaTransferir] = useState<ProdutoRecord | null>(null)
  const [empresaDestinoId, setEmpresaDestinoId] = useState('')
  const [transferindo, setTransferindo] = useState(false)

  const loadData = async () => {
    try {
      setLoading(true)
      // Carrega produtos e fichas filtrando pela empresa selecionada (ou todos se nenhuma empresa)
      const [prodList, fichasList, estoqueList] = await Promise.all([
        produtosService.getAll(selectedEmpresaId || undefined),
        fichasTecnicasService.getAll(selectedEmpresaId || undefined),
        selectedEmpresaId
          ? estoqueService.listarProdutos([selectedEmpresaId]).catch(() => [])
          : Promise.resolve([] as EstoqueProdutoRecord[]),
      ])
      setProdutos(prodList)
      setFichas(fichasList)
      setEstoqueProdutos(estoqueList)
    } catch (err) {
      console.error('Erro ao carregar produtos:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar os produtos.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [selectedEmpresaId])

  useRealtime<ProdutoRecord>('produtos', () => loadData())
  useRealtime<FichaTecnicaRecord>('fichas_tecnicas', () => loadData())

  // Mapeamento produtoId -> ficha técnica
  const fichasMap = useMemo(() => {
    const map = new Map<string, FichaTecnicaRecord>()
    for (const f of fichas) {
      if (f.produto) {
        map.set(f.produto, f)
      }
    }
    return map
  }, [fichas])

  // produtoPrecoId → produto de estoque vinculado
  const vinculosEstoque = useMemo(
    () => vinculoPrecoService.montarMapaVinculos(estoqueProdutos),
    [estoqueProdutos],
  )

  // Categorias únicas
  const categorias = useMemo(() => {
    const set = new Set<string>()
    for (const p of produtos) {
      if (p.categoria?.trim()) set.add(p.categoria.trim())
    }
    return Array.from(set).sort()
  }, [produtos])

  // Produtos filtrados
  const produtosFiltrados = useMemo(() => {
    return produtos.filter((p) => {
      const matchSearch =
        search.trim() === '' ||
        p.nome.toLowerCase().includes(search.toLowerCase()) ||
        (p.codigo && p.codigo.toLowerCase().includes(search.toLowerCase())) ||
        (p.categoria && p.categoria.toLowerCase().includes(search.toLowerCase()))

      const matchCat =
        categoriaFilter === 'todas' || (p.categoria && p.categoria.trim() === categoriaFilter)

      return matchSearch && matchCat
    })
  }, [produtos, search, categoriaFilter])

  // Resumos estatísticos
  const stats = useMemo(() => {
    const total = produtos.length
    const comFicha = produtos.filter((p) => fichasMap.has(p.id)).length
    const margemMedia =
      produtos.length > 0
        ? produtos.reduce((acc, p) => {
            const custo = Number(p.custo) || 0
            const preco = Number(p.preco_venda) || 0
            if (preco > 0 && custo > 0) {
              return acc + ((preco - custo) / preco) * 100
            }
            return acc + (Number(p.margem_desejada) || 0)
          }, 0) / produtos.length
        : 0

    const produtosComCapacidade = produtos.filter(
      (p) =>
        p.capacidade_producao !== undefined &&
        p.capacidade_producao !== null &&
        Number(p.capacidade_producao) > 0,
    )

    let somaUtilizacao = 0
    let ociososCount = 0
    let gargaloCount = 0

    for (const p of produtosComCapacidade) {
      const cap = Number(p.capacidade_producao) || 0
      const vendida = Number(p.quantidade_vendida) || 0
      const utilPct = cap > 0 ? (vendida / cap) * 100 : 0
      somaUtilizacao += utilPct
      if (utilPct < 50) ociososCount++
      if (utilPct >= 90) gargaloCount++
    }

    const utilizacaoMedia =
      produtosComCapacidade.length > 0 ? somaUtilizacao / produtosComCapacidade.length : 0

    return {
      total,
      comFicha,
      margemMedia,
      produtosComCapacidadeCount: produtosComCapacidade.length,
      utilizacaoMedia,
      ociososCount,
      gargaloCount,
    }
  }, [produtos, fichasMap])

  const setField = <K extends keyof ProdutoFormData>(key: K, value: ProdutoFormData[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  // Converte o texto do estado (sempre String(number) ou '') em número.
  const parseCampoNum = (s: string): number => {
    if (s.trim() === '') return NaN
    const n = parseNumeroBrl(s)
    return n === undefined ? NaN : n
  }

  // Auto-cálculo da margem quando altera preço ou custo (ou vice-versa)
  const handleCustoOrPrecoChange = (
    tipo: 'custo' | 'preco_venda' | 'margem_desejada',
    val: number | undefined,
  ) => {
    const texto = val === undefined ? '' : String(val)
    setField(tipo, texto)
    const c = tipo === 'custo' ? (val ?? NaN) : parseCampoNum(formData.custo)
    const p = tipo === 'preco_venda' ? (val ?? NaN) : parseCampoNum(formData.preco_venda)
    const m = tipo === 'margem_desejada' ? (val ?? NaN) : parseCampoNum(formData.margem_desejada)

    if (tipo === 'margem_desejada' && !isNaN(m) && m < 100 && !isNaN(c) && c > 0) {
      const novoPreco = c / (1 - m / 100)
      if (novoPreco > 0) {
        setFormData((prev) => ({
          ...prev,
          margem_desejada: texto,
          preco_venda: novoPreco.toFixed(2),
        }))
      }
    } else if (
      (tipo === 'custo' || tipo === 'preco_venda') &&
      !isNaN(c) &&
      !isNaN(p) &&
      p > 0 &&
      c >= 0
    ) {
      const novaMargem = ((p - c) / p) * 100
      setFormData((prev) => ({
        ...prev,
        [tipo]: texto,
        margem_desejada: novaMargem > 0 ? novaMargem.toFixed(1) : '0',
      }))
    }
  }

  const validate = (form: ProdutoFormData): boolean => {
    const errs: ProdutoErrors = {}
    if (!form.nome.trim() || form.nome.trim().length < 2) {
      errs.nome = 'Informe o nome do produto (mínimo 2 caracteres)'
    }
    if (!form.empresa) {
      errs.general = 'Selecione uma empresa para vincular o produto'
    }
    if (!form.unidade.trim()) {
      errs.unidade = 'Informe a unidade de medida (ex: UN, KG, CX)'
    }
    if (form.capacidade_producao.trim() !== '') {
      const cap = parseCampoNum(form.capacidade_producao)
      if (isNaN(cap) || cap < 0) {
        errs.capacidade_producao = 'Informe um número válido para a capacidade de produção'
      }
    }
    if (form.quantidade_vendida.trim() !== '') {
      const qtd = parseCampoNum(form.quantidade_vendida)
      if (isNaN(qtd) || qtd < 0) {
        errs.quantidade_vendida = 'Informe um número válido para a quantidade vendida'
      }
    }
    if (form.custo.trim() !== '') {
      const c = parseCampoNum(form.custo)
      if (isNaN(c) || c < 0) errs.custo = 'Informe um custo válido'
    }
    if (form.preco_venda.trim() !== '') {
      const p = parseCampoNum(form.preco_venda)
      if (isNaN(p) || p < 0) errs.preco_venda = 'Informe um preço válido'
    }
    if (form.margem_desejada.trim() !== '') {
      const m = parseCampoNum(form.margem_desejada)
      if (isNaN(m) || m < 0 || m >= 100) errs.margem_desejada = 'Margem deve estar entre 0% e 99.9%'
    }

    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleOpenNew = () => {
    setEditingProduto(null)
    setFormData({
      ...EMPTY_PRODUTO,
      empresa: selectedEmpresaId || (empresas.length > 0 ? empresas[0].id : ''),
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleOpenEdit = (p: ProdutoRecord) => {
    setEditingProduto(p)
    setFormData({
      empresa: p.empresa || selectedEmpresaId || (empresas.length > 0 ? empresas[0].id : ''),
      codigo: p.codigo || '',
      nome: p.nome,
      unidade: p.unidade || 'UN',
      categoria: p.categoria || '',
      capacidade_producao:
        p.capacidade_producao !== undefined && p.capacidade_producao !== null
          ? String(p.capacidade_producao)
          : '',
      quantidade_vendida:
        p.quantidade_vendida !== undefined && p.quantidade_vendida !== null
          ? String(p.quantidade_vendida)
          : '',
      custo: p.custo !== undefined && p.custo !== null ? String(p.custo) : '',
      preco_venda:
        p.preco_venda !== undefined && p.preco_venda !== null ? String(p.preco_venda) : '',
      margem_desejada:
        p.margem_desejada !== undefined && p.margem_desejada !== null
          ? String(p.margem_desejada)
          : '',
      observacoes: p.observacoes || '',
    })
    setErrors({})
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate(formData)) return

    setSaving(true)
    try {
      const capNum =
        formData.capacidade_producao.trim() !== ''
          ? parseCampoNum(formData.capacidade_producao) || null
          : null
      const qtdVendidaNum =
        formData.quantidade_vendida.trim() !== ''
          ? parseCampoNum(formData.quantidade_vendida) || null
          : null
      const custoNum =
        formData.custo.trim() !== '' ? parseCampoNum(formData.custo) || undefined : undefined
      const precoNum =
        formData.preco_venda.trim() !== ''
          ? parseCampoNum(formData.preco_venda) || undefined
          : undefined
      const margemNum =
        formData.margem_desejada.trim() !== ''
          ? parseCampoNum(formData.margem_desejada) || undefined
          : undefined

      const payload = {
        empresa: formData.empresa || selectedEmpresaId || undefined,
        codigo: formData.codigo.trim() || undefined,
        nome: formData.nome.trim(),
        unidade: formData.unidade.trim().toUpperCase(),
        categoria: formData.categoria.trim() || undefined,
        capacidade_producao: capNum,
        quantidade_vendida: qtdVendidaNum,
        custo: custoNum,
        preco_venda: precoNum,
        margem_desejada: margemNum,
        observacoes: formData.observacoes.trim() || undefined,
      }

      if (editingProduto) {
        await produtosService.update(editingProduto.id, payload)
        toast({
          title: 'Produto atualizado',
          description: `"${payload.nome}" foi atualizado com sucesso.`,
        })
      } else {
        await produtosService.create(payload)
        toast({
          title: 'Produto cadastrado',
          description: `"${payload.nome}" foi adicionado com sucesso.`,
        })
      }

      setModalOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      setErrors((prev) => ({
        ...prev,
        general: err?.message || 'Erro ao salvar o produto.',
      }))
    } finally {
      setSaving(false)
    }
  }

  const handleOpenVincular = (p: ProdutoRecord) => {
    const ficha = fichasMap.get(p.id)
    if (!ficha) return
    setProdutoParaVincular(p)
    setFichaParaVincular(ficha)
    setTipoPrecoVinculo('margem')
    setVincularOpen(true)
  }

  const handleOpenHistorico = (p: ProdutoRecord) => {
    setProdutoParaHistorico(p)
    setHistoricoModalOpen(true)
  }

  const handleOpenTransferir = (p: ProdutoRecord) => {
    setProdutoParaTransferir(p)
    const outraEmpresa = empresas.find((e) => e.id !== p.empresa)
    setEmpresaDestinoId(outraEmpresa ? outraEmpresa.id : '')
    setTransferirModalOpen(true)
  }

  const handleConfirmarTransferencia = async () => {
    if (!produtoParaTransferir || !empresaDestinoId) {
      toast({
        variant: 'destructive',
        title: 'Selecione o destino',
        description: 'Por favor, escolha a empresa de destino.',
      })
      return
    }

    if (produtoParaTransferir.empresa === empresaDestinoId) {
      toast({
        variant: 'destructive',
        title: 'Empresa idêntica',
        description: 'A empresa de destino deve ser diferente da empresa atual.',
      })
      return
    }

    const empresaDestinoObj = empresas.find((e) => e.id === empresaDestinoId)
    const nomeDestino = empresaDestinoObj?.nome || 'nova empresa'

    setTransferindo(true)
    try {
      await produtosService.transferirEmpresa(produtoParaTransferir.id, empresaDestinoId)
      toast({
        title: 'Produto transferido!',
        description: `"${produtoParaTransferir.nome}" foi movido com sucesso para ${nomeDestino}. As fichas técnicas associadas também foram sincronizadas.`,
      })
      setTransferirModalOpen(false)
      setProdutoParaTransferir(null)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        variant: 'destructive',
        title: 'Erro ao transferir produto',
        description: err?.message || 'Não foi possível concluir a transferência.',
      })
    } finally {
      setTransferindo(false)
    }
  }

  const handleConfirmarVinculoPreco = async () => {
    if (!produtoParaVincular || !fichaParaVincular) return

    const custoTotal = Number(fichaParaVincular.custo_total) || 0
    const margem = Number(fichaParaVincular.margem_desejada) || 0
    const markup =
      fichaParaVincular.markup_desejado !== undefined && fichaParaVincular.markup_desejado !== null
        ? Number(fichaParaVincular.markup_desejado)
        : margem < 100 && margem > 0
          ? (margem / (100 - margem)) * 100
          : 50

    const precoMargem =
      Number(fichaParaVincular.preco_venda_sugerido) ||
      (margem < 100 && custoTotal > 0 ? custoTotal / (1 - margem / 100) : custoTotal)
    const precoMarkup =
      Number(fichaParaVincular.preco_venda_markup) ||
      (custoTotal > 0 ? custoTotal * (1 + markup / 100) : custoTotal)

    const precoFinal = tipoPrecoVinculo === 'margem' ? precoMargem : precoMarkup
    const margemFinal =
      tipoPrecoVinculo === 'margem'
        ? margem
        : precoFinal > 0
          ? ((precoFinal - custoTotal) / precoFinal) * 100
          : margem

    setVinculandoPreco(true)
    try {
      await fichasTecnicasService.vincularPrecoAoProduto(
        produtoParaVincular.id,
        precoFinal,
        margemFinal,
        tipoPrecoVinculo === 'margem' ? 'Preço Sugerido Margem' : 'Preço Sugerido Markup',
        `Preço vinculado a partir do preço sugerido por ${tipoPrecoVinculo === 'margem' ? 'Margem' : 'Markup'} da Ficha Técnica`,
      )
      toast({
        title: 'Preço vinculado com sucesso!',
        description: `O preço de "${produtoParaVincular.nome}" foi atualizado para ${formatBrl(
          precoFinal,
        )} (${tipoPrecoVinculo === 'margem' ? 'por margem' : 'por markup'}).`,
      })
      setVincularOpen(false)
      setProdutoParaVincular(null)
      setFichaParaVincular(null)
      await loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        variant: 'destructive',
        title: 'Erro ao vincular preço',
        description: err?.message || 'Não foi possível atualizar o preço do produto.',
      })
    } finally {
      setVinculandoPreco(false)
    }
  }

  const confirmDelete = (p: ProdutoRecord) => {
    setProdutoToDelete(p)
    setDeleteOpen(true)
  }

  const handleDelete = async () => {
    if (!produtoToDelete) return
    setDeleting(true)
    try {
      await produtosService.delete(produtoToDelete.id)
      toast({
        title: 'Produto excluído',
        description: `"${produtoToDelete.nome}" foi removido do sistema.`,
      })
      setDeleteOpen(false)
      setProdutoToDelete(null)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: err?.message || 'Não foi possível excluir o produto.',
      })
    } finally {
      setDeleting(false)
    }
  }

  /**
   * Cria o produto no Estoque (Gestão Financeira) já vinculado a este cadastro.
   * Os dois cadastros seguem existindo e independentes: aqui ficam custo,
   * preço, margem e ficha técnica; no estoque ficam NCM, saldo e movimentos.
   */
  const criarNoEstoque = async (p: ProdutoRecord) => {
    if (!selectedEmpresaId || selectedEmpresaId.startsWith('grupo-')) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no seletor do topo para criar o produto no estoque.',
      })
      return
    }
    try {
      const criado = await estoqueService.criarProduto({
        empresaId: selectedEmpresaId,
        userId: user?.id || '',
        codigo: p.codigo || undefined,
        nome: p.nome,
        unidade: p.unidade || 'UN',
        categoria: p.categoria || undefined,
        preco_custo: p.custo ?? undefined,
        preco_venda: p.preco_venda ?? undefined,
        produto_preco: p.id,
        ativo: true,
      })
      setEstoqueProdutos((lista) => [...lista, criado])
      toast({
        title: 'Produto criado no Estoque',
        description: `${p.nome} agora tem saldo no Estoque de Produtos, já vinculado a este cadastro.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar no estoque',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  // Exportar CSV
  const handleExportCsv = () => {
    if (produtos.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nada para exportar',
        description: 'Não há produtos cadastrados.',
      })
      return
    }

    const escapeCsv = (val: string | number | undefined | null): string => {
      if (val === null || val === undefined) return ''
      const s = String(val)
      if (/[;"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
      return s
    }

    const fmtNum = (n?: number) =>
      n !== undefined && n !== null
        ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : ''

    const fmtCap = (c?: number | null) =>
      c !== undefined && c !== null ? c.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : ''

    const headers = [
      'Código',
      'Produto',
      'Unidade',
      'Categoria',
      'Capacidade de Produção',
      'Quantidade Vendida',
      'Utilização (%)',
      'Status Utilização',
      'Custo (R$)',
      'Preço Venda (R$)',
      'Margem (%)',
      'Possui Ficha Técnica',
      'Estoque Vinculado',
      'Observações',
    ]

    const linhas = [headers.map(escapeCsv).join(';')]

    for (const p of produtosFiltrados) {
      const ficha = fichasMap.get(p.id)
      const custoFinal = ficha ? ficha.custo_total : p.custo
      const margemFinal =
        p.preco_venda && custoFinal && p.preco_venda > 0
          ? ((p.preco_venda - custoFinal) / p.preco_venda) * 100
          : p.margem_desejada

      const cap = Number(p.capacidade_producao)
      const hasCap =
        p.capacidade_producao !== undefined &&
        p.capacidade_producao !== null &&
        !isNaN(cap) &&
        cap > 0
      const qtdVendida = Number(p.quantidade_vendida) || 0
      const utilPct = hasCap ? (qtdVendida / cap) * 100 : null
      const statusUtilizacao = !hasCap
        ? 'Não informada'
        : utilPct! >= 80
          ? 'Gargalo Próximo'
          : utilPct! >= 50
            ? 'Moderada'
            : 'Ocioso'

      linhas.push(
        [
          p.codigo || '',
          p.nome,
          p.unidade,
          p.categoria || '',
          fmtCap(p.capacidade_producao),
          p.quantidade_vendida !== undefined && p.quantidade_vendida !== null
            ? fmtCap(p.quantidade_vendida)
            : '',
          utilPct !== null ? utilPct.toFixed(1) + '%' : '',
          statusUtilizacao,
          fmtNum(custoFinal),
          fmtNum(p.preco_venda),
          margemFinal !== undefined ? margemFinal.toFixed(1) + '%' : '',
          ficha ? 'Sim' : 'Não',
          vinculosEstoque[p.id] ? vinculosEstoque[p.id].nome : 'Não',
          p.observacoes || '',
        ]
          .map(escapeCsv)
          .join(';'),
      )
    }

    const csvContent = '\uFEFF' + linhas.join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    const dataStr = new Date().toISOString().slice(0, 10)
    link.setAttribute('download', `cadastro-produtos-${dataStr}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast({
      title: 'Exportação concluída',
      description: 'O arquivo CSV com os produtos foi baixado.',
    })
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Contexto da empresa ativa */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Empresa Selecionada:
              </span>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                {selectedEmpresa?.nome || 'Nenhuma selecionada'}
              </span>
              <Badge
                variant="outline"
                className="text-xs font-semibold bg-emerald-50 text-emerald-800 border-emerald-200"
              >
                {stats.total} {stats.total === 1 ? 'produto' : 'produtos'}
              </Badge>
              {fichas.length > 0 && (
                <Badge
                  variant="outline"
                  className="text-xs font-medium bg-blue-50/70 text-blue-700 border-blue-200"
                >
                  {fichas.length} {fichas.length === 1 ? 'ficha técnica' : 'fichas técnicas'}
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Os produtos e precificações exibidos pertencem exclusivamente a esta empresa.
            </p>
          </div>
        </div>

        {empresas.length > 1 && (
          <div className="flex items-center gap-2 w-full md:w-auto">
            <label
              htmlFor="empresa-filtro-prod"
              className="text-xs font-medium text-slate-600 shrink-0"
            >
              Trocar Empresa:
            </label>
            <select
              id="empresa-filtro-prod"
              value={selectedEmpresaId}
              onChange={(e) => setSelectedEmpresaId(e.target.value)}
              className="h-9 text-xs bg-white border border-slate-300 rounded-lg px-3 py-1 text-slate-800 font-medium focus:ring-2 focus:ring-blue-600 focus:outline-none w-full md:w-64"
            >
              {empresas.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.nome} ({emp.segmento || 'Empresa'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border-slate-200 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-medium">Total de Produtos</p>
              <h3 className="text-xl font-bold text-[#0B1F3A] mt-1">{stats.total}</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {stats.comFicha} com ficha técnica (
                {stats.total > 0 ? Math.round((stats.comFicha / stats.total) * 100) : 0}%)
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-medium">Média de Utilização</p>
              <h3 className="text-xl font-bold text-[#0B1F3A] mt-1">
                {stats.produtosComCapacidadeCount > 0
                  ? `${stats.utilizacaoMedia.toFixed(1)}%`
                  : '—'}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {stats.produtosComCapacidadeCount} de {stats.total} com capacidade
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-medium">Produtos Ociosos</p>
              <h3 className="text-xl font-bold text-rose-600 mt-1">{stats.ociososCount}</h3>
              <p className="text-[11px] text-rose-600/80 font-medium mt-0.5">
                Utilização &lt; 50% da capacidade
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 font-medium">Em Gargalo</p>
              <h3 className="text-xl font-bold text-emerald-600 mt-1">{stats.gargaloCount}</h3>
              <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                Utilização ≥ 90% (limite fabril)
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>
      {/* Ações e Filtros */}
      <Card className="bg-white border-slate-200 shadow-xs">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" />
                Catálogo de Produtos
              </CardTitle>
              <CardDescription className="text-xs">
                Produtos cadastrados com custos, preços de venda e fichas técnicas vinculadas.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                onClick={() => setModalPdfCapacidadeOpen(true)}
                variant="outline"
                size="sm"
                className="h-9 text-xs font-semibold bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 border-indigo-200 shadow-2xs"
                title="Emitir relatório executivo A4 com análise de capacidade e ociosidade"
              >
                <Layers className="w-3.5 h-3.5 mr-1.5 text-indigo-600" />
                Utilização da Capacidade (PDF/A4)
              </Button>
              <Button
                type="button"
                onClick={handleExportCsv}
                variant="outline"
                size="sm"
                className="h-9 text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Exportar CSV
              </Button>
              <Button
                type="button"
                onClick={handleOpenNew}
                size="sm"
                className="h-9 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Novo Produto
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-center gap-3 mb-4">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar por nome, código ou categoria..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>
            {categorias.length > 0 && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-xs text-slate-500 shrink-0 font-medium">Categoria:</span>
                <select
                  value={categoriaFilter}
                  onChange={(e) => setCategoriaFilter(e.target.value)}
                  className="h-9 text-xs bg-white border border-slate-200 rounded-md px-2.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-600 w-full sm:w-44"
                >
                  <option value="todas">Todas as categorias</option>
                  {categorias.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {loading ? (
            <div className="py-16 flex justify-center items-center">
              <div className="w-7 h-7 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : produtosFiltrados.length === 0 ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                <Package className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-semibold text-slate-800">Nenhum produto encontrado</h4>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {produtos.length === 0
                  ? 'Cadastre seu primeiro produto para iniciar a formação de preços e ficha técnica.'
                  : 'Nenhum resultado para os filtros de busca aplicados.'}
              </p>
              {produtos.length === 0 && (
                <Button
                  onClick={handleOpenNew}
                  size="sm"
                  className="mt-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Cadastrar Primeiro Produto
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-700 font-semibold">
                    <th className="py-3 px-3.5">Código</th>
                    <th className="py-3 px-3.5">Produto</th>
                    <th className="py-3 px-3.5">Unidade</th>
                    <th className="py-3 px-3.5">Categoria</th>
                    <th className="py-3 px-3.5 text-right">Capacidade</th>
                    <th className="py-3 px-3.5 text-right">Qtd Vendida</th>
                    <th className="py-3 px-3.5 text-center">Utilização</th>
                    <th className="py-3 px-3.5 text-right">Custo (R$)</th>
                    <th className="py-3 px-3.5 text-right">Preço Venda (R$)</th>
                    <th className="py-3 px-3.5 text-right">Margem (%)</th>
                    <th className="py-3 px-3.5 text-center">Ficha Técnica</th>
                    <th className="py-3 px-3.5 text-center">Estoque</th>
                    <th className="py-3 px-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtosFiltrados.map((p) => {
                    const ficha = fichasMap.get(p.id)
                    const custoFinal = ficha ? ficha.custo_total : p.custo
                    const precoVenda = p.preco_venda
                    const margemCalculada =
                      precoVenda && custoFinal && precoVenda > 0
                        ? ((precoVenda - custoFinal) / precoVenda) * 100
                        : p.margem_desejada
                    const margemPositiva = (margemCalculada || 0) >= 0
                    const vinculo = vinculosEstoque[p.id]

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3.5 font-mono font-semibold text-slate-600">
                          {p.codigo ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] font-mono bg-slate-50 text-slate-700"
                            >
                              {p.codigo}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-semibold text-slate-900">{p.nome}</div>
                          {p.observacoes && (
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">
                              {p.observacoes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 font-medium text-slate-600">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {p.unidade}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-slate-600">
                          {p.categoria ? (
                            <Badge className="text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                              {p.categoria}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          {p.capacidade_producao !== undefined &&
                          p.capacidade_producao !== null &&
                          p.capacidade_producao > 0 ? (
                            <Badge
                              variant="outline"
                              className="text-[11px] font-semibold bg-indigo-50/80 text-indigo-700 border-indigo-200"
                            >
                              {p.capacidade_producao.toLocaleString('pt-BR')} {p.unidade}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap font-medium text-slate-700">
                          {p.quantidade_vendida !== undefined && p.quantidade_vendida !== null ? (
                            <span>
                              {p.quantidade_vendida.toLocaleString('pt-BR')} {p.unidade}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-center whitespace-nowrap">
                          {(() => {
                            const cap = Number(p.capacidade_producao)
                            const hasCap =
                              p.capacidade_producao !== undefined &&
                              p.capacidade_producao !== null &&
                              !isNaN(cap) &&
                              cap > 0
                            if (!hasCap) {
                              return (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-medium bg-slate-100 text-slate-500 border-slate-200"
                                >
                                  Não informada
                                </Badge>
                              )
                            }
                            const vendida = Number(p.quantidade_vendida) || 0
                            const utilPct = (vendida / cap) * 100
                            if (utilPct >= 80) {
                              return (
                                <Badge className="text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  {utilPct.toFixed(1)}%{utilPct >= 90 ? ' · Gargalo' : ' · Alta'}
                                </Badge>
                              )
                            } else if (utilPct >= 50) {
                              return (
                                <Badge className="text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                  {utilPct.toFixed(1)}% · Moderada
                                </Badge>
                              )
                            }
                            return (
                              <Badge className="text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                {utilPct.toFixed(1)}% · Ocioso
                              </Badge>
                            )
                          })()}
                        </td>
                        <td className="py-3 px-3.5 text-right font-medium text-slate-800 whitespace-nowrap">
                          {formatBrl(custoFinal)}
                          {ficha && (
                            <span
                              className="ml-1 text-[10px] text-emerald-600 font-semibold"
                              title="Custo calculado via Ficha Técnica"
                            >
                              (Ficha)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right font-bold text-blue-900 whitespace-nowrap">
                          {formatBrl(precoVenda)}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          {margemCalculada !== undefined && margemCalculada !== null ? (
                            <span
                              className={`inline-flex items-center gap-0.5 font-bold ${
                                margemPositiva ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              <TrendingUp className="w-3 h-3" />
                              {margemCalculada.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-center whitespace-nowrap">
                          {ficha ? (
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={`/formacao-preco/fichas-tecnicas?produto=${p.id}`}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-md transition-colors"
                                title="Ver ficha técnica"
                              >
                                <ClipboardList className="w-3 h-3" />
                                {ficha.itens?.length || 0} insumos
                              </Link>
                              <Button
                                type="button"
                                onClick={() => handleOpenVincular(p)}
                                size="sm"
                                variant="outline"
                                className="h-6 px-1.5 text-[10px] text-blue-700 bg-blue-50/50 hover:bg-blue-100 border-blue-200 font-medium"
                                title="Vincular preço sugerido da ficha técnica ao produto"
                              >
                                <LinkIcon className="w-2.5 h-2.5 mr-1 text-blue-600" />
                                Vincular
                              </Button>
                            </div>
                          ) : (
                            <Link
                              to={`/formacao-preco/fichas-tecnicas?novoPara=${p.id}`}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600 hover:bg-blue-50 border border-dashed border-slate-300 px-2 py-0.5 rounded transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              Criar ficha
                            </Link>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-center whitespace-nowrap">
                          {vinculo ? (
                            <Link
                              to="/gestao-financeira/estoque"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 px-2 py-1 rounded-md transition-colors"
                              title={`Ver ${vinculo.nome} no Estoque de Produtos`}
                            >
                              <Boxes className="w-3 h-3" />
                              Ligado ao estoque
                            </Link>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-6 px-1.5 text-[10px] text-slate-600 border-dashed border-slate-300 font-medium"
                              title="Criar este produto no Estoque de Produtos, já vinculado"
                              onClick={() => criarNoEstoque(p)}
                            >
                              <Plus className="w-2.5 h-2.5 mr-1" />
                              Criar no estoque
                            </Button>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {empresas.length > 1 && (
                              <Button
                                onClick={() => handleOpenTransferir(p)}
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                                title="Mover/Transferir para outra empresa"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            <Button
                              onClick={() => handleOpenHistorico(p)}
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                              title="Histórico de alterações de preço"
                            >
                              <History className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              onClick={() => handleOpenEdit(p)}
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                              title="Editar produto"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              onClick={() => confirmDelete(p)}
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-slate-500 hover:text-red-600 hover:bg-red-50"
                              title="Excluir produto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      {/* Modal Cadastro/Edição de Produto */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[540px] bg-white">
          <form onSubmit={handleSave}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" />
                {editingProduto ? 'Editar Produto' : 'Novo Produto'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Preencha as informações do produto e os valores para precificação.
              </DialogDescription>
            </DialogHeader>

            {errors.general && (
              <Alert
                variant="destructive"
                className="mt-4 bg-red-50 border-red-200 text-red-800 py-2"
              >
                <AlertCircle className="h-4 w-4 text-red-600" />
                <AlertDescription className="text-xs font-medium">
                  {errors.general}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-3 py-4">
              <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <Label
                  htmlFor="prod-empresa"
                  className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  Empresa Cliente *
                </Label>
                <select
                  id="prod-empresa"
                  value={formData.empresa}
                  onChange={(e) => setField('empresa', e.target.value)}
                  className="w-full h-9 text-xs bg-white border border-slate-300 rounded-md px-2.5 text-slate-800 font-medium focus:ring-1 focus:ring-blue-600 focus:outline-none"
                  required
                >
                  <option value="" disabled>
                    Selecione a empresa...
                  </option>
                  {empresas.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.nome} {emp.cnpj ? `(${emp.cnpj})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-codigo" className="text-xs font-semibold text-slate-700">
                    Código / SKU
                  </Label>
                  <Input
                    id="prod-codigo"
                    placeholder="Ex: PRD-001"
                    value={formData.codigo}
                    onChange={(e) => setField('codigo', e.target.value)}
                    className="h-9 text-xs uppercase"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="prod-nome" className="text-xs font-semibold text-slate-700">
                    Nome do Produto *
                  </Label>
                  <Input
                    id="prod-nome"
                    placeholder="Ex: Gabinete Metálico Slim"
                    value={formData.nome}
                    onChange={(e) => setField('nome', e.target.value)}
                    className={`h-9 text-xs ${errors.nome ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                  />
                  {errors.nome && (
                    <p className="text-[11px] text-red-600 font-medium">{errors.nome}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-unidade" className="text-xs font-semibold text-slate-700">
                    Unidade de Medida *
                  </Label>
                  <Input
                    id="prod-unidade"
                    placeholder="UN, KG, M, CX, L, PAR"
                    value={formData.unidade}
                    onChange={(e) => setField('unidade', e.target.value)}
                    className={`h-9 text-xs uppercase ${errors.unidade ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                  />
                  {errors.unidade && (
                    <p className="text-[11px] text-red-600 font-medium">{errors.unidade}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prod-categoria" className="text-xs font-semibold text-slate-700">
                    Categoria
                  </Label>
                  <Input
                    id="prod-categoria"
                    placeholder="Ex: Gabinetes, Ferragens, Acessórios"
                    value={formData.categoria}
                    onChange={(e) => setField('categoria', e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50/70 border border-slate-200 rounded-lg">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="prod-capacidade"
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    Capacidade de Produção
                  </Label>
                  <InputValorBrl
                    id="prod-capacidade"
                    placeholder="Ex: 5000"
                    value={
                      formData.capacidade_producao === ''
                        ? undefined
                        : Number(formData.capacidade_producao)
                    }
                    onValueChange={(v) =>
                      setField('capacidade_producao', v === undefined ? '' : String(v))
                    }
                    className="h-9 text-xs bg-white"
                  />
                  {errors.capacidade_producao && (
                    <p className="text-[10px] text-red-600 font-medium">
                      {errors.capacidade_producao}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prod-quantidade-vendida"
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                    Quantidade Vendida no Período
                  </Label>
                  <InputValorBrl
                    id="prod-quantidade-vendida"
                    placeholder="Ex: 3800"
                    value={
                      formData.quantidade_vendida === ''
                        ? undefined
                        : Number(formData.quantidade_vendida)
                    }
                    onValueChange={(v) =>
                      setField('quantidade_vendida', v === undefined ? '' : String(v))
                    }
                    className="h-9 text-xs bg-white"
                  />
                  {errors.quantidade_vendida && (
                    <p className="text-[10px] text-red-600 font-medium">
                      {errors.quantidade_vendida}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                  Formação de Preço
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-custo" className="text-xs font-semibold text-slate-700">
                      Custo Unitário (R$)
                    </Label>
                    <InputValorBrl
                      id="prod-custo"
                      placeholder="0,00"
                      value={formData.custo === '' ? undefined : Number(formData.custo)}
                      onValueChange={(v) => handleCustoOrPrecoChange('custo', v)}
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prod-margem" className="text-xs font-semibold text-slate-700">
                      Margem Desejada (%)
                    </Label>
                    <InputValorBrl
                      id="prod-margem"
                      placeholder="Ex: 40,0"
                      value={
                        formData.margem_desejada === ''
                          ? undefined
                          : Number(formData.margem_desejada)
                      }
                      onValueChange={(v) => handleCustoOrPrecoChange('margem_desejada', v)}
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prod-preco" className="text-xs font-semibold text-slate-700">
                      Preço de Venda (R$)
                    </Label>
                    <InputValorBrl
                      id="prod-preco"
                      placeholder="0,00"
                      value={formData.preco_venda === '' ? undefined : Number(formData.preco_venda)}
                      onValueChange={(v) => handleCustoOrPrecoChange('preco_venda', v)}
                      className="h-9 text-xs bg-white font-bold text-blue-900"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Info className="w-3 h-3 text-blue-500 shrink-0" />
                  Ao criar uma Ficha Técnica detalhada, o custo e o preço sugerido serão
                  recalculados automaticamente.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-obs" className="text-xs font-semibold text-slate-700">
                  Observações / Detalhes
                </Label>
                <Textarea
                  id="prod-obs"
                  placeholder="Informações adicionais, especificações técnicas, acabamento etc."
                  value={formData.observacoes}
                  onChange={(e) => setField('observacoes', e.target.value)}
                  className="min-h-[70px] text-xs resize-y"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                className="text-xs h-9"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs h-9 shadow-xs"
              >
                {saving
                  ? 'Salvando...'
                  : editingProduto
                    ? 'Salvar Alterações'
                    : 'Cadastrar Produto'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Vincular Preço Sugerido da Ficha Técnica */}
      <Dialog open={vincularOpen} onOpenChange={setVincularOpen}>
        <DialogContent className="sm:max-w-[480px] bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-blue-600" />
              Vincular Preço Sugerido da Ficha ao Produto
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Escolha qual preço sugerido pela ficha técnica você deseja aplicar ao produto{' '}
              <strong className="text-slate-800">"{produtoParaVincular?.nome}"</strong>.
            </DialogDescription>
          </DialogHeader>

          {fichaParaVincular &&
            produtoParaVincular &&
            (() => {
              const custoTotal = Number(fichaParaVincular.custo_total) || 0
              const margem = Number(fichaParaVincular.margem_desejada) || 0
              const markup =
                fichaParaVincular.markup_desejado !== undefined &&
                fichaParaVincular.markup_desejado !== null
                  ? Number(fichaParaVincular.markup_desejado)
                  : margem < 100 && margem > 0
                    ? (margem / (100 - margem)) * 100
                    : 50

              const precoMargem =
                Number(fichaParaVincular.preco_venda_sugerido) ||
                (margem < 100 && custoTotal > 0 ? custoTotal / (1 - margem / 100) : custoTotal)
              const precoMarkup =
                Number(fichaParaVincular.preco_venda_markup) ||
                (custoTotal > 0 ? custoTotal * (1 + markup / 100) : custoTotal)

              return (
                <div className="space-y-4 py-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Custo Total da Ficha:</span>
                      <span className="font-bold text-slate-900">{formatBrl(custoTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Preço de Venda Atual no Produto:</span>
                      <span className="font-bold text-slate-700">
                        {formatBrl(produtoParaVincular.preco_venda)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-slate-700">
                      Selecione o Preço Sugerido para o Produto:
                    </Label>

                    <div
                      onClick={() => setTipoPrecoVinculo('margem')}
                      className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between ${
                        tipoPrecoVinculo === 'margem'
                          ? 'bg-emerald-50/80 border-emerald-500 ring-1 ring-emerald-500'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            tipoPrecoVinculo === 'margem'
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {tipoPrecoVinculo === 'margem' && <Check className="w-2.5 h-2.5" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            Preço Sugerido por Margem ({formatPct(margem)})
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Fórmula divisor: Custo / (1 - Margem)
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold text-emerald-800">
                        {formatBrl(precoMargem)}
                      </span>
                    </div>

                    <div
                      onClick={() => setTipoPrecoVinculo('markup')}
                      className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between ${
                        tipoPrecoVinculo === 'markup'
                          ? 'bg-blue-50/80 border-blue-500 ring-1 ring-blue-500'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            tipoPrecoVinculo === 'markup'
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {tipoPrecoVinculo === 'markup' && <Check className="w-2.5 h-2.5" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            Preço Sugerido por Markup ({formatPct(markup)})
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Fórmula multiplicador: Custo × (1 + Mk/100)
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold text-blue-800">
                        {formatBrl(precoMarkup)}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-amber-700 bg-amber-50 p-2.5 rounded border border-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                    <span>
                      O preço de venda do produto será atualizado para o valor selecionado e
                      sincronizado em tempo real com todas as telas do sistema.
                    </span>
                  </div>
                </div>
              )
            })()}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVincularOpen(false)}
              disabled={vinculandoPreco}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmarVinculoPreco}
              disabled={vinculandoPreco}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs h-9 shadow-xs"
            >
              {vinculandoPreco ? 'Atualizando...' : 'Confirmar e Atualizar Preço'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ModalHistoricoPrecos
        open={historicoModalOpen}
        onOpenChange={setHistoricoModalOpen}
        produto={produtoParaHistorico}
        onPrecoUpdated={loadData}
      />

      <ModalPdfCapacidadeA4
        open={modalPdfCapacidadeOpen}
        onOpenChange={setModalPdfCapacidadeOpen}
        produtos={produtosFiltrados}
      />

      {/* Modal Mover / Transferir Produto de Empresa */}
      <Dialog open={transferirModalOpen} onOpenChange={setTransferirModalOpen}>
        <DialogContent className="sm:max-w-[460px] bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-amber-600" />
              Transferir Produto de Empresa
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Mova o produto e suas fichas técnicas vinculadas para outra empresa cadastrada.
            </DialogDescription>
          </DialogHeader>

          {produtoParaTransferir && (
            <div className="space-y-4 py-3">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Produto:</span>
                  <span className="font-bold text-slate-900">{produtoParaTransferir.nome}</span>
                </div>
                {produtoParaTransferir.codigo && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Código / SKU:</span>
                    <span className="font-mono text-slate-700">{produtoParaTransferir.codigo}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Empresa de Origem:</span>
                  <span className="font-semibold text-slate-700">
                    {empresas.find((e) => e.id === produtoParaTransferir.empresa)?.nome ||
                      selectedEmpresa?.nome ||
                      'Empresa Atual'}
                  </span>
                </div>
                {fichasMap.has(produtoParaTransferir.id) && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Ficha Técnica Vinculada:</span>
                    <span>Sim (será transferida junto)</span>
                  </div>
                )}
                {vinculosEstoque[produtoParaTransferir.id] && (
                  <div className="flex justify-between text-cyan-700 font-medium">
                    <span>Produto no Estoque:</span>
                    <span>{vinculosEstoque[produtoParaTransferir.id].nome}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="empresa-destino-prod"
                  className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  Selecione a Empresa de Destino *
                </Label>
                <select
                  id="empresa-destino-prod"
                  value={empresaDestinoId}
                  onChange={(e) => setEmpresaDestinoId(e.target.value)}
                  className="w-full h-9 text-xs bg-white border border-slate-300 rounded-md px-2.5 text-slate-800 font-medium focus:ring-2 focus:ring-blue-600 focus:outline-none"
                >
                  <option value="" disabled>
                    Selecione o destino...
                  </option>
                  {empresas
                    .filter((emp) => emp.id !== produtoParaTransferir.empresa)
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nome} {emp.cnpj ? `(${emp.cnpj})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div className="text-[11px] text-amber-800 bg-amber-50 p-2.5 rounded border border-amber-200 flex items-start gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  Ao transferir, este produto deixará de constar na empresa de origem e passará a
                  ser gerenciado sob o CNPJ e regras da nova empresa selecionada.
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferirModalOpen(false)}
              disabled={transferindo}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmarTransferencia}
              disabled={transferindo || !empresaDestinoId}
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs h-9 shadow-xs"
            >
              {transferindo ? 'Transferindo...' : 'Confirmar Transferência'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-red-600 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" /> Excluir Produto?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Tem certeza que deseja excluir o produto{' '}
              <strong className="text-slate-900">"{produtoToDelete?.nome}"</strong>? Se este produto
              possuir uma ficha técnica associada, ela também será removida. Esta ação não pode ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting} className="text-xs h-9">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold text-xs h-9"
            >
              {deleting ? 'Excluindo...' : 'Sim, Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
