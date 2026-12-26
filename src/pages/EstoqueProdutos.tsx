/**
 * Gestão Financeira › Estoque de Produtos
 *
 * - Produtos com saldo calculado dos movimentos (entrada/saída/ajuste)
 * - Importação de NF-e por XML: cria a nota de entrada, casa os itens com os
 *   produtos (por código, depois NCM/nome) e lança as entradas no estoque
 * - Exportação das notas conferidas para o Contas a Pagar (titulos_pagar)
 * - Vínculo com o cadastro de Produtos da Formação de Preço: o estoque é a
 *   base de saldo, a Formação de Preço é a base de custo/preço/margem.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { carregarContasPlano } from '@/components/financeiro/useTitulosFinanceiro'
import { titulosService } from '@/services/titulosService'
import {
  estoqueService,
  notasEntradaService,
  vinculoPrecoService,
} from '@/services/gestaoFinanceiraService'
import { parseNfeXml, dataXmlParaIso, type NotaXmlNfe } from '@/lib/nfeXmlParser'
import type {
  EstoqueMovimentoRecord,
  EstoqueProdutoRecord,
  NotaFiscalEntradaItemRecord,
  NotaFiscalEntradaRecord,
  ProdutoPrecoResumo,
} from '@/types/gestaoFinanceira'
import pb from '@/lib/pocketbase/client'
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
  AlertCircle,
  ArrowDownCircle,
  CheckCircle2,
  FileCode2,
  FileDown,
  Link2,
  Loader2,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'

function brl(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
}

function num(v: number | undefined): string {
  if (v === undefined || v === null) return '—'
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

function dataBr(iso?: string): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

const COLECOES_REALTIME = ['estoque_produtos', 'estoque_movimentos', 'notas_fiscais_entrada']

interface FormProduto {
  id?: string
  codigo: string
  nome: string
  unidade: string
  categoria: string
  ncm: string
  cest: string
  cfop_padrao: string
  preco_custo: string
  preco_venda: string
  estoque_minimo: string
  localizacao: string
  observacoes: string
  produto_preco: string
}

const NOVO_PRODUTO: FormProduto = {
  codigo: '',
  nome: '',
  unidade: 'UN',
  categoria: '',
  ncm: '',
  cest: '',
  cfop_padrao: '',
  preco_custo: '',
  preco_venda: '',
  estoque_minimo: '',
  localizacao: '',
  observacoes: '',
  produto_preco: '',
}

export default function EstoqueProdutos() {
  const { toast } = useToast()
  const { user } = useAuth()
  const { selectedEmpresaId, empresasIdsAtivas } = useFilter()

  const empresasIds = useMemo(() => empresasIdsAtivas || [], [empresasIdsAtivas])
  const empresaId =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-')
      ? selectedEmpresaId
      : empresasIds[0] || ''

  const [aba, setAba] = useState<'saldo' | 'produtos' | 'notas'>('saldo')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const [produtos, setProdutos] = useState<EstoqueProdutoRecord[]>([])
  const [movimentos, setMovimentos] = useState<EstoqueMovimentoRecord[]>([])
  const [notas, setNotas] = useState<NotaFiscalEntradaRecord[]>([])
  const [notasItens, setNotasItens] = useState<NotaFiscalEntradaItemRecord[]>([])
  const [produtosPreco, setProdutosPreco] = useState<ProdutoPrecoResumo[]>([])
  const [busca, setBusca] = useState('')

  const [modalProduto, setModalProduto] = useState(false)
  const [formProduto, setFormProduto] = useState<FormProduto>(NOVO_PRODUTO)

  const [modalAjuste, setModalAjuste] = useState(false)
  const [ajuste, setAjuste] = useState({ produto: '', tipo: 'saida', quantidade: '1', motivo: '' })

  const [importando, setImportando] = useState(false)
  const [previa, setPrevia] = useState<{ xml: NotaXmlNfe; arquivo: string } | null>(null)

  const [notaParaExcluir, setNotaParaExcluir] = useState<NotaFiscalEntradaRecord | null>(null)
  const [produtoParaExcluir, setProdutoParaExcluir] = useState<EstoqueProdutoRecord | null>(null)

  const [modalExportar, setModalExportar] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [contasPlano, setContasPlano] = useState<
    Array<{ id: string; codigo: string; nome: string }>
  >([])
  const [planoContaId, setPlanoContaId] = useState('')
  const [vencimento, setVencimento] = useState('')
  const [notasSelecionadas, setNotasSelecionadas] = useState<string[]>([])

  const carregar = useCallback(async () => {
    if (!empresasIds.length) {
      setProdutos([])
      setMovimentos([])
      setNotas([])
      setNotasItens([])
      setProdutosPreco([])
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      const [p, m, n, ni, pp] = await Promise.all([
        estoqueService.listarProdutos(empresasIds),
        estoqueService.listarMovimentos(empresasIds),
        notasEntradaService.listar(empresasIds),
        notasEntradaService.listarItens(empresasIds),
        vinculoPrecoService.listarProdutosPreco(empresasIds),
      ])
      setProdutos(p)
      setMovimentos(m)
      setNotas(n)
      setNotasItens(ni)
      setProdutosPreco(pp)
    } catch (err) {
      console.error(err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar o estoque.',
      })
    } finally {
      setCarregando(false)
    }
  }, [empresasIds.join('|')])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced(COLECOES_REALTIME, () => carregar())

  const produtosComSaldo = useMemo(() => {
    const lista = estoqueService.calcularSaldos(produtos, movimentos)
    const termo = busca.trim().toLowerCase()
    if (!termo) return lista
    return lista.filter(
      (p) =>
        (p.nome || '').toLowerCase().includes(termo) ||
        (p.codigo || '').toLowerCase().includes(termo) ||
        (p.ncm || '').includes(termo),
    )
  }, [produtos, movimentos, busca])

  const resumo = useMemo(() => {
    const lista = estoqueService.calcularSaldos(produtos, movimentos)
    return {
      itens: lista.length,
      valor: lista.reduce((s, p) => s + p.valorEstoque, 0),
      abaixoMinimo: lista.filter((p) => p.abaixoMinimo).length,
      notas: notas.length,
      creditoEstimado: notas.reduce(
        (s, n) =>
          s +
          (Number(n.valor_cbs) || 0) +
          (Number(n.valor_ibs_estadual) || 0) +
          (Number(n.valor_ibs_municipal) || 0),
        0,
      ),
    }
  }, [produtos, movimentos, notas])

  const abrirNovoProduto = () => {
    setFormProduto(NOVO_PRODUTO)
    setModalProduto(true)
  }

  const abrirEdicaoProduto = (p: EstoqueProdutoRecord) => {
    setFormProduto({
      id: p.id,
      codigo: p.codigo || '',
      nome: p.nome || '',
      unidade: p.unidade || 'UN',
      categoria: p.categoria || '',
      ncm: p.ncm || '',
      cest: p.cest || '',
      cfop_padrao: p.cfop_padrao || '',
      preco_custo: p.preco_custo ? String(p.preco_custo) : '',
      preco_venda: p.preco_venda ? String(p.preco_venda) : '',
      estoque_minimo: p.estoque_minimo ? String(p.estoque_minimo) : '',
      localizacao: p.localizacao || '',
      observacoes: p.observacoes || '',
      produto_preco: p.produto_preco || '',
    })
    setModalProduto(true)
  }

  const salvarProduto = async () => {
    if (!empresaId) {
      toast({
        variant: 'destructive',
        title: 'Empresa não selecionada',
        description: 'Escolha uma empresa específica no seletor do topo.',
      })
      return
    }
    if (!formProduto.nome.trim()) {
      toast({
        variant: 'destructive',
        title: 'Campo obrigatório',
        description: 'Informe o nome do produto.',
      })
      return
    }
    setSalvando(true)
    try {
      const corpo = {
        codigo: formProduto.codigo.trim() || undefined,
        nome: formProduto.nome.trim(),
        unidade: formProduto.unidade.trim() || 'UN',
        categoria: formProduto.categoria.trim() || undefined,
        ncm: formProduto.ncm.replace(/\D/g, '') || undefined,
        cest: formProduto.cest.replace(/\D/g, '') || undefined,
        cfop_padrao: formProduto.cfop_padrao.trim() || undefined,
        preco_custo: formProduto.preco_custo ? Number(formProduto.preco_custo) : undefined,
        preco_venda: formProduto.preco_venda ? Number(formProduto.preco_venda) : undefined,
        estoque_minimo: formProduto.estoque_minimo ? Number(formProduto.estoque_minimo) : undefined,
        localizacao: formProduto.localizacao.trim() || undefined,
        observacoes: formProduto.observacoes.trim() || undefined,
        produto_preco: formProduto.produto_preco || '',
      }
      if (formProduto.id) {
        await estoqueService.atualizarProduto(formProduto.id, corpo)
        toast({ title: 'Produto atualizado', description: corpo.nome })
      } else {
        await estoqueService.criarProduto({ ...corpo, empresaId, userId: user?.id || '' })
        toast({ title: 'Produto cadastrado', description: corpo.nome })
      }
      setModalProduto(false)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar produto',
        description: err?.message || 'Verifique os dados.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const confirmarExclusaoProduto = async () => {
    if (!produtoParaExcluir) return
    try {
      await estoqueService.excluirProduto(produtoParaExcluir.id)
      toast({ title: 'Produto excluído' })
      setProdutoParaExcluir(null)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  const salvarAjuste = async () => {
    if (!empresaId || !ajuste.produto) {
      toast({
        variant: 'destructive',
        title: 'Dados incompletos',
        description: 'Selecione a empresa e o produto do ajuste.',
      })
      return
    }
    const qtd = Number(ajuste.quantidade)
    if (!qtd) {
      toast({ variant: 'destructive', title: 'Quantidade inválida' })
      return
    }
    setSalvando(true)
    try {
      await estoqueService.criarMovimento({
        empresaId,
        userId: user?.id || '',
        produto: ajuste.produto,
        tipo: ajuste.tipo as 'entrada' | 'saida' | 'ajuste',
        origem: 'ajuste_manual',
        data: new Date().toISOString(),
        quantidade: ajuste.tipo === 'saida' ? Math.abs(qtd) : qtd,
        observacoes: ajuste.motivo || undefined,
      })
      toast({ title: 'Movimento lançado', description: 'O saldo do produto foi atualizado.' })
      setModalAjuste(false)
      setAjuste({ produto: '', tipo: 'saida', quantidade: '1', motivo: '' })
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao lançar movimento',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setSalvando(false)
    }
  }

  /** Lê o XML no navegador e mostra a prévia antes de gravar. */
  const lerArquivoXml = async (arquivo: File) => {
    setImportando(true)
    try {
      const texto = await arquivo.text()
      const nota = parseNfeXml(texto)
      setPrevia({ xml: nota, arquivo: arquivo.name })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'XML não reconhecido',
        description: err?.message || 'Envie o XML da NF-e (modelo 55).',
      })
    } finally {
      setImportando(false)
    }
  }

  const confirmarImportacao = async () => {
    if (!previa || !empresaId) return
    const { xml } = previa
    setSalvando(true)
    try {
      const nota = await pb.collection('notas_fiscais_entrada').create({
        empresa: empresaId,
        user: user?.id || '',
        chave_acesso: xml.chave_acesso,
        numero: xml.numero,
        serie: xml.serie,
        modelo: xml.modelo,
        emitente_nome: xml.emitente_nome,
        emitente_cnpj: xml.emitente_cnpj,
        data_emissao: dataXmlParaIso(xml.data_emissao),
        data_entrada: new Date().toISOString(),
        valor_produtos: xml.valor_produtos,
        valor_frete: xml.valor_frete,
        valor_seguro: xml.valor_seguro,
        valor_desconto: xml.valor_desconto,
        valor_outras: xml.valor_outras,
        valor_ipi: xml.valor_ipi,
        valor_icms: xml.valor_icms,
        valor_icms_st: xml.valor_icms_st,
        valor_pis: xml.valor_pis,
        valor_cofins: xml.valor_cofins,
        valor_iss: xml.valor_iss,
        valor_cbs: xml.valor_cbs,
        valor_ibs_estadual: xml.valor_ibs_estadual,
        valor_ibs_municipal: xml.valor_ibs_municipal,
        valor_imposto_seletivo: xml.valor_imposto_seletivo,
        valor_total: xml.valor_total,
        status: 'importada',
      })

      let produtosCriados = 0
      for (const item of xml.itens) {
        const codigo = (item.codigo_produto || '').trim().toLowerCase()
        let produto = produtos.find(
          (p) => codigo && (p.codigo || '').trim().toLowerCase() === codigo,
        )
        if (!produto && item.ncm) {
          produto = produtos.find((p) => (p.ncm || '') && (p.ncm || '') === item.ncm)
        }

        if (!produto) {
          const doPreco = produtosPreco.find(
            (p) => (p.nome || '').trim().toLowerCase() === item.descricao.trim().toLowerCase(),
          )
          produto = await pb.collection('estoque_produtos').create({
            empresa: empresaId,
            user: user?.id || '',
            codigo: item.codigo_produto || doPreco?.codigo || undefined,
            nome: item.descricao,
            unidade: item.unidade || doPreco?.unidade || 'UN',
            categoria: doPreco?.categoria,
            ncm: item.ncm || undefined,
            cfop_padrao: item.cfop || undefined,
            preco_custo: item.valor_unitario,
            preco_venda: doPreco?.preco_venda,
            produto_preco: doPreco?.id,
            ativo: true,
          })
          produtosCriados++
        }

        await pb.collection('notas_fiscais_entrada_itens').create({
          empresa: empresaId,
          user: user?.id || '',
          nota: nota.id,
          produto: produto.id,
          codigo_produto: item.codigo_produto,
          descricao: item.descricao,
          ncm: item.ncm,
          cfop: item.cfop,
          cst: item.cst,
          unidade: item.unidade,
          quantidade: item.quantidade,
          valor_unitario: item.valor_unitario,
          valor_total: item.valor_total,
          valor_desconto: item.valor_desconto,
          aliquota_icms: item.aliquota_icms,
          valor_icms: item.valor_icms,
          aliquota_ipi: item.aliquota_ipi,
          valor_ipi: item.valor_ipi,
          aliquota_pis: item.aliquota_pis,
          valor_pis: item.valor_pis,
          aliquota_cofins: item.aliquota_cofins,
          valor_cofins: item.valor_cofins,
          aliquota_cbs: item.aliquota_cbs,
          valor_cbs: item.valor_cbs,
          aliquota_ibs: item.aliquota_ibs,
          valor_ibs: item.valor_ibs,
        })

        await pb.collection('estoque_movimentos').create({
          empresa: empresaId,
          user: user?.id || '',
          produto: produto.id,
          tipo: 'entrada',
          origem: 'nota_fiscal',
          nota: nota.id,
          data: new Date().toISOString(),
          quantidade: item.quantidade,
          valor_unitario: item.valor_unitario,
          documento: xml.numero ? `NF-e ${xml.numero}` : undefined,
        })
      }

      toast({
        title: 'Nota importada',
        description: `${xml.itens.length} item(ns) lançado(s) no estoque${
          produtosCriados ? ` — ${produtosCriados} produto(s) criado(s)` : ''
        }.`,
      })
      setPrevia(null)
      setAba('notas')
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao importar',
        description: err?.message || 'Não foi possível gravar a nota.',
      })
    } finally {
      setSalvando(false)
    }
  }

  const confirmarExclusaoNota = async () => {
    if (!notaParaExcluir) return
    try {
      await notasEntradaService.excluir(notaParaExcluir.id)
      toast({
        title: 'Nota excluída',
        description: 'Itens e movimentos ligados a ela saem junto.',
      })
      setNotaParaExcluir(null)
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  const abrirExportacao = async () => {
    const disponiveis = notas.filter((n) => !n.titulo_gerado && n.status !== 'contabilizada')
    if (!disponiveis.length) {
      toast({
        title: 'Nada a exportar',
        description: 'Todas as notas já foram enviadas ao Contas a Pagar.',
      })
      return
    }
    setNotasSelecionadas(disponiveis.map((n) => n.id))
    const hoje = new Date()
    const venc = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 10)
    setVencimento(venc.toISOString().slice(0, 10))

    const contas = await carregarContasPlano(empresasIds, 'pagar')
    setContasPlano(contas)
    setPlanoContaId(contas[0]?.id || '')
    setModalExportar(true)
  }

  const exportarParaContasPagar = async () => {
    if (!planoContaId) {
      toast({
        variant: 'destructive',
        title: 'Plano de contas obrigatório',
        description: 'Escolha a conta contábil da despesa/estoque para os títulos.',
      })
      return
    }
    if (!vencimento) {
      toast({ variant: 'destructive', title: 'Informe o vencimento' })
      return
    }

    const selecionadas = notas.filter((n) => notasSelecionadas.includes(n.id))
    if (!selecionadas.length) return

    setExportando(true)
    let criados = 0
    let falhas = 0
    try {
      for (const nota of selecionadas) {
        try {
          const titulo = await titulosService.criar('pagar', {
            empresa: nota.empresa,
            user: user?.id || '',
            parte: nota.emitente_nome || nota.expand?.fornecedor?.razao_social || 'Fornecedor',
            descricao: `NF-e ${nota.numero || ''}${nota.serie ? `/${nota.serie}` : ''} — importação XML`,
            documento: nota.chave_acesso?.slice(-12) || nota.numero,
            valor: Number(nota.valor_total) || 0,
            data_emissao: nota.data_emissao?.slice(0, 10),
            vencimento,
            plano_conta: planoContaId,
            observacoes: 'Gerado pelo Estoque (importação de XML da NF-e).',
          })
          await pb
            .collection('notas_fiscais_entrada')
            .update(nota.id, { titulo_gerado: titulo.id, status: 'contabilizada' })
          criados++
        } catch (e) {
          console.error('Falha ao gerar título da nota', nota.id, e)
          falhas++
        }
      }

      toast({
        title: 'Exportação concluída',
        description: `${criados} título(s) criado(s) no Contas a Pagar${
          falhas ? ` — ${falhas} falha(s)` : ''
        }.`,
      })
      setModalExportar(false)
      await carregar()
    } finally {
      setExportando(false)
    }
  }

  const vincularProdutoPreco = async (produtoId: string, precoId: string) => {
    try {
      await vinculoPrecoService.vincular(produtoId, precoId === '__nenhum' ? null : precoId)
      toast({ title: 'Vínculo atualizado' })
      await carregar()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao vincular',
        description: err?.message || 'Tente novamente.',
      })
    }
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">Estoque de Produtos</h1>
          <p className="text-xs text-[#5B6B7F]">
            Saldo por movimentos, entradas por XML da NF-e e envio das notas ao Contas a Pagar.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" className="gap-2" onClick={() => setModalAjuste(true)}>
            <ArrowDownCircle className="w-4 h-4" />
            Movimento
          </Button>
          <Button variant="outline" className="gap-2" onClick={abrirExportacao}>
            <FileDown className="w-4 h-4" />
            Exportar p/ Contas a Pagar
          </Button>
          <Button className="gap-2" onClick={abrirNovoProduto}>
            <Plus className="w-4 h-4" />
            Novo Produto
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Itens em estoque
            </div>
            <div className="text-xl font-bold text-[#0B1F3A]">{resumo.itens}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Valor em estoque
            </div>
            <div className="text-xl font-bold text-[#0B1F3A]">{brl(resumo.valor)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Abaixo do mínimo
            </div>
            <div
              className={`text-xl font-bold ${
                resumo.abaixoMinimo > 0 ? 'text-amber-600' : 'text-[#0B1F3A]'
              }`}
            >
              {resumo.abaixoMinimo}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              CBS/IBS nas notas
            </div>
            <div className="text-xl font-bold text-[#0B1F3A]">{brl(resumo.creditoEstimado)}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-blue-600" />
            Importar Nota Fiscal pelo XML
          </CardTitle>
        </CardHeader>
        <CardContent>
          <label
            className="flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-6 cursor-pointer hover:bg-slate-50 transition-colors"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files?.[0]
              if (f) lerArquivoXml(f)
            }}
          >
            <Upload className="w-7 h-7 text-slate-400 mb-2" />
            <span className="text-sm font-medium text-slate-700">
              {importando
                ? 'Lendo o arquivo...'
                : 'Arraste o XML da NF-e aqui ou clique para escolher'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              Lido no seu navegador: nada é enviado a terceiros. Aceita nfeProc ou NFe (modelo 55).
            </span>
            <input
              type="file"
              accept=".xml,text/xml,application/xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) lerArquivoXml(f)
                e.target.value = ''
              }}
            />
          </label>
        </CardContent>
      </Card>

      <div className="flex gap-2 border-b">
        {(
          [
            ['saldo', 'Saldo', Package],
            ['produtos', 'Produtos', Receipt],
            ['notas', `Notas de Entrada (${notas.length})`, FileCode2],
          ] as const
        ).map(([chave, rotulo, Icone]) => (
          <button
            key={chave}
            type="button"
            onClick={() => setAba(chave)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              aba === chave
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Icone className="w-4 h-4 inline mr-1.5" />
            {rotulo}
          </button>
        ))}
      </div>

      {aba !== 'notas' && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, código ou NCM"
            className="pl-8 h-9"
          />
        </div>
      )}

      {(aba === 'saldo' || aba === 'produtos') && (
        <Card>
          <CardContent className="pt-4">
            {carregando ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Carregando estoque...
              </div>
            ) : produtosComSaldo.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground">
                Nenhum produto no estoque. Cadastre um produto ou importe o XML de uma nota.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                      <th className="py-2 pr-3">Código</th>
                      <th className="py-2 pr-3">Produto</th>
                      <th className="py-2 pr-3">NCM</th>
                      <th className="py-2 pr-3">Un.</th>
                      <th className="py-2 pr-3 text-right">Saldo</th>
                      <th className="py-2 pr-3 text-right">Mínimo</th>
                      <th className="py-2 pr-3 text-right">Custo</th>
                      {aba === 'saldo' && <th className="py-2 pr-3 text-right">Valor</th>}
                      {aba === 'produtos' && <th className="py-2 pr-3 text-right">Venda</th>}
                      {aba === 'produtos' && <th className="py-2 pr-3">Formação de Preço</th>}
                      <th className="py-2 pr-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {produtosComSaldo.map((p) => (
                      <tr key={p.id} className="border-b last:border-0 hover:bg-slate-50">
                        <td className="py-2 pr-3">{p.codigo || '—'}</td>
                        <td className="py-2 pr-3 font-medium text-[#0B1F3A]">
                          {p.nome}
                          {p.categoria ? (
                            <span className="block text-[11px] text-slate-500">{p.categoria}</span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">{p.ncm || '—'}</td>
                        <td className="py-2 pr-3">{p.unidade || '—'}</td>
                        <td
                          className={`py-2 pr-3 text-right font-semibold ${
                            p.abaixoMinimo ? 'text-amber-600' : 'text-[#0B1F3A]'
                          }`}
                        >
                          {num(p.saldo)}
                          {p.abaixoMinimo && (
                            <TriangleAlert className="w-3.5 h-3.5 inline ml-1 text-amber-500" />
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right">{num(p.estoque_minimo)}</td>
                        <td className="py-2 pr-3 text-right">{brl(p.preco_custo)}</td>
                        {aba === 'saldo' && (
                          <td className="py-2 pr-3 text-right">{brl(p.valorEstoque)}</td>
                        )}
                        {aba === 'produtos' && (
                          <td className="py-2 pr-3 text-right">{brl(p.preco_venda)}</td>
                        )}
                        {aba === 'produtos' && (
                          <td className="py-2 pr-3">
                            <Select
                              value={p.produto_preco || '__nenhum'}
                              onValueChange={(v) => vincularProdutoPreco(p.id, v)}
                            >
                              <SelectTrigger className="h-7 text-xs w-52">
                                <SelectValue placeholder="Sem vínculo" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__nenhum">Sem vínculo</SelectItem>
                                {produtosPreco.map((pp) => (
                                  <SelectItem key={pp.id} value={pp.id}>
                                    {pp.codigo ? `${pp.codigo} — ` : ''}
                                    {pp.nome}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        )}
                        <td className="py-2 pr-3">
                          <div className="flex justify-end gap-1">
                            {aba === 'produtos' && !p.produto_preco && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-slate-500 hover:text-blue-600"
                                title="Criar no cadastro da Formação de Preço"
                                onClick={async () => {
                                  try {
                                    await vinculoPrecoService.criarProdutoPrecoAPartirDoEstoque(p, {
                                      empresaId: p.empresa,
                                      userId: user?.id || '',
                                    })
                                    toast({
                                      title: 'Produto criado na Formação de Preço',
                                      description: `${p.nome} já está vinculado.`,
                                    })
                                    await carregar()
                                  } catch (err: any) {
                                    toast({
                                      variant: 'destructive',
                                      title: 'Erro ao criar produto',
                                      description: err?.message || 'Tente novamente.',
                                    })
                                  }
                                }}
                              >
                                <Link2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2"
                              onClick={() => abrirEdicaoProduto(p)}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-rose-600"
                              onClick={() => setProdutoParaExcluir(p)}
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

      {aba === 'notas' && (
        <Card>
          <CardContent className="pt-4">
            {carregando ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Carregando notas...
              </div>
            ) : notas.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground">
                Nenhuma nota de entrada importada.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b">
                      <th className="py-2 pr-3">Nº/Série</th>
                      <th className="py-2 pr-3">Emitente</th>
                      <th className="py-2 pr-3">Emissão</th>
                      <th className="py-2 pr-3">Itens</th>
                      <th className="py-2 pr-3 text-right">Total</th>
                      <th className="py-2 pr-3 text-right">CBS/IBS</th>
                      <th className="py-2 pr-3">Situação</th>
                      <th className="py-2 pr-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notas.map((n) => (
                      <tr key={n.id} className="border-b last:border-0 hover:bg-slate-50">
                        <td className="py-2 pr-3 font-medium text-[#0B1F3A]">
                          {n.numero || '—'}
                          {n.serie ? `/${n.serie}` : ''}
                        </td>
                        <td className="py-2 pr-3">
                          {n.emitente_nome || n.expand?.fornecedor?.razao_social || '—'}
                          {n.emitente_cnpj ? (
                            <span className="block text-[11px] text-slate-500">
                              {n.emitente_cnpj}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">{dataBr(n.data_emissao)}</td>
                        <td className="py-2 pr-3">
                          {notasItens.filter((i) => i.nota === n.id).length}
                        </td>
                        <td className="py-2 pr-3 text-right font-medium">{brl(n.valor_total)}</td>
                        <td className="py-2 pr-3 text-right">
                          {brl(
                            (Number(n.valor_cbs) || 0) +
                              (Number(n.valor_ibs_estadual) || 0) +
                              (Number(n.valor_ibs_municipal) || 0),
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          {n.status === 'contabilizada' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Contabilizada
                            </span>
                          ) : n.status === 'conferida' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Conferida
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                              <AlertCircle className="w-3.5 h-3.5" /> Importada
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex justify-end gap-1">
                            {n.status !== 'contabilizada' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={async () => {
                                  await notasEntradaService.marcarStatus(n.id, 'conferida')
                                  await carregar()
                                }}
                              >
                                Conferir
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-rose-600"
                              onClick={() => setNotaParaExcluir(n)}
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

      {/* ---------------------------------------------- Prévia do XML */}
      <Dialog open={!!previa} onOpenChange={(o) => !o && setPrevia(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-blue-600" />
              Prévia da nota — {previa?.arquivo}
            </DialogTitle>
            <DialogDescription>
              Confira os dados lidos do XML. Ao confirmar, a nota é gravada e as entradas vão para o
              estoque.
            </DialogDescription>
          </DialogHeader>

          {previa && (
            <div className="space-y-4">
              {(previa.xml.avisos || []).length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
                  {previa.xml.avisos.map((a, i) => (
                    <div key={i} className="flex gap-1.5">
                      <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{a}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <div>
                  <div className="text-[11px] uppercase text-slate-500">Número/Série</div>
                  <div className="font-semibold">
                    {previa.xml.numero || '—'}/{previa.xml.serie || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-500">Emissão</div>
                  <div className="font-semibold">
                    {dataBr(dataXmlParaIso(previa.xml.data_emissao))}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[11px] uppercase text-slate-500">Emitente</div>
                  <div className="font-semibold">{previa.xml.emitente_nome || '—'}</div>
                  <div className="text-xs text-slate-500">{previa.xml.emitente_cnpj}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <div>
                  <div className="text-[11px] uppercase text-slate-500">Produtos</div>
                  <div className="font-semibold">{brl(previa.xml.valor_produtos)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-500">ICMS</div>
                  <div className="font-semibold">{brl(previa.xml.valor_icms)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-500">CBS</div>
                  <div className="font-semibold">{brl(previa.xml.valor_cbs)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-500">IBS (UF + Mun)</div>
                  <div className="font-semibold">
                    {brl(previa.xml.valor_ibs_estadual + previa.xml.valor_ibs_municipal)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr className="text-left uppercase tracking-wide text-slate-500">
                      <th className="p-2">Código</th>
                      <th className="p-2">Descrição</th>
                      <th className="p-2">NCM</th>
                      <th className="p-2">CFOP</th>
                      <th className="p-2 text-right">Qtd</th>
                      <th className="p-2 text-right">Unit.</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 text-right">CBS</th>
                      <th className="p-2 text-right">IBS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.xml.itens.map((i) => (
                      <tr key={i.numero_item} className="border-t">
                        <td className="p-2">{i.codigo_produto || '—'}</td>
                        <td className="p-2">{i.descricao}</td>
                        <td className="p-2">{i.ncm || '—'}</td>
                        <td className="p-2">{i.cfop || '—'}</td>
                        <td className="p-2 text-right">{num(i.quantidade)}</td>
                        <td className="p-2 text-right">{brl(i.valor_unitario)}</td>
                        <td className="p-2 text-right">{brl(i.valor_total)}</td>
                        <td className="p-2 text-right">{brl(i.valor_cbs)}</td>
                        <td className="p-2 text-right">{brl(i.valor_ibs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="text-right text-sm font-semibold text-[#0B1F3A]">
                Total da nota: {brl(previa.xml.valor_total)}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPrevia(null)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={confirmarImportacao} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirmar importação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------ Modal produto */}
      <Dialog open={modalProduto} onOpenChange={setModalProduto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{formProduto.id ? 'Editar Produto' : 'Novo Produto'}</DialogTitle>
            <DialogDescription>
              O NCM casa os itens da nota fiscal com o produto certo. O vínculo com a Formação de
              Preço liga este item ao cadastro de custo e preço de venda.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <Label>Código</Label>
                <Input
                  value={formProduto.codigo}
                  onChange={(e) => setFormProduto((p) => ({ ...p, codigo: e.target.value }))}
                />
              </div>
              <div className="col-span-2">
                <Label>Nome *</Label>
                <Input
                  value={formProduto.nome}
                  onChange={(e) => setFormProduto((p) => ({ ...p, nome: e.target.value }))}
                />
              </div>
              <div>
                <Label>Unidade</Label>
                <Input
                  value={formProduto.unidade}
                  onChange={(e) => setFormProduto((p) => ({ ...p, unidade: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <Label>NCM</Label>
                <Input
                  value={formProduto.ncm}
                  maxLength={8}
                  onChange={(e) => setFormProduto((p) => ({ ...p, ncm: e.target.value }))}
                />
              </div>
              <div>
                <Label>CEST</Label>
                <Input
                  value={formProduto.cest}
                  maxLength={7}
                  onChange={(e) => setFormProduto((p) => ({ ...p, cest: e.target.value }))}
                />
              </div>
              <div>
                <Label>CFOP padrão</Label>
                <Input
                  value={formProduto.cfop_padrao}
                  maxLength={4}
                  onChange={(e) => setFormProduto((p) => ({ ...p, cfop_padrao: e.target.value }))}
                />
              </div>
              <div>
                <Label>Categoria</Label>
                <Input
                  value={formProduto.categoria}
                  onChange={(e) => setFormProduto((p) => ({ ...p, categoria: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <Label>Preço de custo</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formProduto.preco_custo}
                  onChange={(e) => setFormProduto((p) => ({ ...p, preco_custo: e.target.value }))}
                />
              </div>
              <div>
                <Label>Preço de venda</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formProduto.preco_venda}
                  onChange={(e) => setFormProduto((p) => ({ ...p, preco_venda: e.target.value }))}
                />
              </div>
              <div>
                <Label>Estoque mínimo</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={formProduto.estoque_minimo}
                  onChange={(e) =>
                    setFormProduto((p) => ({ ...p, estoque_minimo: e.target.value }))
                  }
                />
              </div>
              <div>
                <Label>Localização</Label>
                <Input
                  value={formProduto.localizacao}
                  onChange={(e) => setFormProduto((p) => ({ ...p, localizacao: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <Label className="flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-blue-600" />
                Produto na Formação de Preço
              </Label>
              <Select
                value={formProduto.produto_preco || '__nenhum'}
                onValueChange={(v) =>
                  setFormProduto((p) => ({
                    ...p,
                    produto_preco: v === '__nenhum' ? '' : v,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sem vínculo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__nenhum">Sem vínculo</SelectItem>
                  {produtosPreco.map((pp) => (
                    <SelectItem key={pp.id} value={pp.id}>
                      {pp.codigo ? `${pp.codigo} — ` : ''}
                      {pp.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500 mt-1">
                Os dois cadastros continuam independentes: aqui fica o saldo e o NCM, na Formação de
                Preço o custo, a margem e a ficha técnica.
              </p>
            </div>

            <div>
              <Label>Observações</Label>
              <Textarea
                rows={2}
                value={formProduto.observacoes}
                onChange={(e) => setFormProduto((p) => ({ ...p, observacoes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalProduto(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvarProduto} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              {formProduto.id ? 'Salvar' : 'Cadastrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------ Modal ajuste */}
      <Dialog open={modalAjuste} onOpenChange={setModalAjuste}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Lançar movimento de estoque</DialogTitle>
            <DialogDescription>
              Use para baixa por venda/perda ou correção de inventário.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>Produto *</Label>
              <Select
                value={ajuste.produto}
                onValueChange={(v) => setAjuste((a) => ({ ...a, produto: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {produtos.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.codigo ? `${p.codigo} — ` : ''}
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Tipo</Label>
                <Select
                  value={ajuste.tipo}
                  onValueChange={(v) => setAjuste((a) => ({ ...a, tipo: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="entrada">Entrada</SelectItem>
                    <SelectItem value="saida">Saída</SelectItem>
                    <SelectItem value="ajuste">Ajuste (inventário)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Quantidade</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={ajuste.quantidade}
                  onChange={(e) => setAjuste((a) => ({ ...a, quantidade: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label>Motivo</Label>
              <Input
                value={ajuste.motivo}
                onChange={(e) => setAjuste((a) => ({ ...a, motivo: e.target.value }))}
                placeholder="Ex: venda balcão, perda, inventário"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalAjuste(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={salvarAjuste} disabled={salvando} className="gap-2">
              {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
              Lançar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------- Modal exportação */}
      <Dialog open={modalExportar} onOpenChange={setModalExportar}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Exportar para o Contas a Pagar</DialogTitle>
            <DialogDescription>
              Cada nota selecionada vira um título a pagar em nome do emitente, com vencimento único
              informado abaixo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
            </div>

            <div className="border rounded-lg divide-y max-h-64 overflow-y-auto">
              {notas
                .filter((n) => !n.titulo_gerado && n.status !== 'contabilizada')
                .map((n) => (
                  <label
                    key={n.id}
                    className="flex items-center gap-3 p-2 text-sm hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={notasSelecionadas.includes(n.id)}
                      onChange={(e) =>
                        setNotasSelecionadas((lista) =>
                          e.target.checked ? [...lista, n.id] : lista.filter((id) => id !== n.id),
                        )
                      }
                    />
                    <span className="flex-1">
                      NF-e {n.numero || '—'}
                      {n.serie ? `/${n.serie}` : ''} — {n.emitente_nome || 'Emitente'}
                    </span>
                    <span className="font-medium">{brl(n.valor_total)}</span>
                  </label>
                ))}
            </div>

            <div className="text-right text-sm font-semibold text-[#0B1F3A]">
              Total selecionado:{' '}
              {brl(
                notas
                  .filter((n) => notasSelecionadas.includes(n.id))
                  .reduce((s, n) => s + (Number(n.valor_total) || 0), 0),
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalExportar(false)} disabled={exportando}>
              Cancelar
            </Button>
            <Button onClick={exportarParaContasPagar} disabled={exportando} className="gap-2">
              {exportando && <Loader2 className="w-4 h-4 animate-spin" />}
              Gerar títulos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!notaParaExcluir} onOpenChange={(o) => !o && setNotaParaExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir nota de entrada?</AlertDialogTitle>
            <AlertDialogDescription>
              Os itens e os movimentos de estoque gerados por esta nota serão removidos. Títulos já
              enviados ao Contas a Pagar permanecem.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusaoNota}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!produtoParaExcluir}
        onOpenChange={(o) => !o && setProdutoParaExcluir(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir produto?</AlertDialogTitle>
            <AlertDialogDescription>
              {produtoParaExcluir?.nome} e todo o histórico de movimentos dele serão removidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusaoProduto}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
