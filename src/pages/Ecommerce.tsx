import React, { useCallback, useEffect, useMemo, useState } from 'react'
import type { RecordModel } from 'pocketbase'
import {
  ShoppingCart,
  Plus,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingDown,
  Store,
  Receipt,
  Upload,
  Search,
  Info,
  XCircle,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useToast } from '@/hooks/use-toast'
import { useRealtime } from '@/hooks/use-realtime'
import { useSearchParams } from 'react-router-dom'
import {
  ecommerceIntegracoesService,
  MARKETPLACES,
  type ConexaoEcom,
  type MarketplaceId,
} from '@/services/ecommerceIntegracoesService'
import { useAuth } from '@/contexts/AuthContext'
import { useFilter } from '@/contexts/FilterContext'
import {
  ecomCanaisService,
  ecomPedidosService,
  ecomRepassesService,
  TIPOS_CANAL,
  STATUS_PEDIDO,
  TIPOS_REPASSE,
  type CanalEcomRecord,
  type PedidoEcomRecord,
  type RepasseEcomRecord,
  type TipoCanalEcom,
  type StatusPedidoEcom,
  type TipoRepasseEcom,
} from '@/services/ecommerceService'
import {
  conciliar,
  rotuloStatus,
  percentualDivergencia,
  TOLERANCIA_CONCILIACAO,
  type StatusConciliacao,
} from '@/lib/ecommerceConciliacao'

function moeda(n: number): string {
  return (Number(n) || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function dataBr(iso?: string): string {
  if (!iso) return '—'
  const d = iso.slice(0, 10)
  const [a, m, dia] = d.split('-')
  if (!a || !m || !dia) return '—'
  return `${dia}/${m}/${a}`
}

const EMPTY_CANAL = {
  nome: '',
  tipo: 'Mercado Livre' as TipoCanalEcom,
  comissao_percentual: '',
}

const EMPTY_PEDIDO = {
  canal: '',
  numero_pedido: '',
  data_pedido: new Date().toISOString().slice(0, 10),
  valor_produto: '',
  valor_frete: '',
  valor_desconto: '',
  comissao: '',
  taxa_frete: '',
  outras_taxas: '',
  imposto: '',
  status: 'pendente' as StatusPedidoEcom,
}

const EMPTY_REPASSE = {
  canal: '',
  data: new Date().toISOString().slice(0, 10),
  tipo: 'venda' as TipoRepasseEcom,
  numero_pedido: '',
  descricao: '',
  valor: '',
}

function numeroOuZero(v: string): number {
  const t = String(v || '').trim()
  if (!t) return 0
  const n = Number(t.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

export default function Ecommerce({ abaInicial = 'conciliacao' }: { abaInicial?: string }) {
  const { toast } = useToast()
  const [aba, setAba] = useState(abaInicial)

  // Ao navegar entre /ecommerce/<aba> o componente é o mesmo: sincroniza a aba.
  useEffect(() => {
    setAba(abaInicial)
  }, [abaInicial])
  const { user, isAdmin } = useAuth()
  const { selectedEmpresaId, isGrupoAtivo, grupoAtivo } = useFilter()

  const effectiveEmpresaId = selectedEmpresaId || user?.empresa || ''

  const empresasIdsDoGrupo = useMemo(() => {
    if (isGrupoAtivo && grupoAtivo && (grupoAtivo.empresas || []).length > 0) {
      return grupoAtivo.empresas
    }
    return undefined
  }, [isGrupoAtivo, grupoAtivo])

  const empresaParaCriar = useMemo(() => {
    if (effectiveEmpresaId && !effectiveEmpresaId.startsWith('grupo-')) return effectiveEmpresaId
    if (empresasIdsDoGrupo && empresasIdsDoGrupo.length > 0) return empresasIdsDoGrupo[0]
    return user?.empresa || ''
  }, [effectiveEmpresaId, empresasIdsDoGrupo, user?.empresa])

  const [searchParams, setSearchParams] = useSearchParams()
  const [conexoes, setConexoes] = useState<ConexaoEcom[]>([])
  const [conectando, setConectando] = useState<string>('')
  const [sincronizandoId, setSincronizandoId] = useState<string>('')
  const [canais, setCanais] = useState<CanalEcomRecord[]>([])
  const [pedidos, setPedidos] = useState<PedidoEcomRecord[]>([])
  const [repasses, setRepasses] = useState<RepasseEcomRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const [filtroCanal, setFiltroCanal] = useState('todos')
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusConciliacao>('todos')
  const [busca, setBusca] = useState('')

  const [modalCanal, setModalCanal] = useState(false)
  const [formCanal, setFormCanal] = useState(EMPTY_CANAL)
  const [modalPedido, setModalPedido] = useState(false)
  const [formPedido, setFormPedido] = useState(EMPTY_PEDIDO)
  const [modalRepasse, setModalRepasse] = useState(false)
  const [formRepasse, setFormRepasse] = useState(EMPTY_REPASSE)

  const [excluir, setExcluir] = useState<{
    colecao: 'canal' | 'pedido' | 'repasse'
    id: string
    rotulo: string
  } | null>(null)

  const carregar = useCallback(async () => {
    try {
      setLoading(true)
      const opts = empresasIdsDoGrupo
        ? { empresasIds: empresasIdsDoGrupo }
        : effectiveEmpresaId && !effectiveEmpresaId.startsWith('grupo-')
          ? { empresaId: effectiveEmpresaId }
          : undefined

      const [c, p, r] = await Promise.all([
        ecomCanaisService.getAll(opts),
        ecomPedidosService.getAll(opts),
        ecomRepassesService.getAll(opts),
      ])
      setCanais(c)
      setPedidos(p)
      setRepasses(r)
    } catch (err) {
      console.error('[Ecommerce] Falha ao carregar:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar o E-Commerce',
        description: 'Não foi possível carregar canais, pedidos e repasses.',
      })
    } finally {
      setLoading(false)
    }
  }, [effectiveEmpresaId, empresasIdsDoGrupo, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  const carregarConexoes = useCallback(async () => {
    const lista = await ecommerceIntegracoesService.listar(
      effectiveEmpresaId && !effectiveEmpresaId.startsWith('grupo-')
        ? effectiveEmpresaId
        : undefined,
    )
    setConexoes(lista)
  }, [effectiveEmpresaId])

  useEffect(() => {
    carregarConexoes()
  }, [carregarConexoes])

  // Retorno do OAuth: ?conectado=<marketplace> ou ?erro=<msg>
  useEffect(() => {
    const conectado = searchParams.get('conectado')
    const erro = searchParams.get('erro')
    if (conectado) {
      const nome = MARKETPLACES.find((m) => m.id === conectado)?.nome || conectado
      toast({ title: `${nome} conectado`, description: 'Já pode sincronizar os pedidos.' })
      setAba('integracoes')
      carregarConexoes()
      setSearchParams({}, { replace: true })
    } else if (erro) {
      toast({ variant: 'destructive', title: 'Não foi possível conectar', description: erro })
      setAba('integracoes')
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams, carregarConexoes, toast])

  async function conectar(marketplace: MarketplaceId) {
    if (!empresaParaCriar) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro superior antes de conectar.',
      })
      return
    }
    setConectando(marketplace)
    try {
      const r = await ecommerceIntegracoesService.iniciar(marketplace, empresaParaCriar)
      if (r.ok && r.url) {
        window.location.href = r.url
        return
      }
      toast({
        variant: 'destructive',
        title: 'Integração não disponível',
        description: r.message || 'Verifique se as credenciais do marketplace estão configuradas.',
      })
    } finally {
      setConectando('')
    }
  }

  async function sincronizar(conexao: ConexaoEcom) {
    setSincronizandoId(conexao.id)
    try {
      const r = await ecommerceIntegracoesService.sincronizar(conexao.id, 7)
      if (r.ok) {
        toast({
          title: 'Sincronização concluída',
          description: `${r.pedidos_encontrados || 0} pedido(s): ${r.novos || 0} novo(s), ${r.atualizados || 0} atualizado(s).${
            r.aviso ? ' ' + r.aviso : ''
          }`,
        })
      } else {
        toast({
          variant: 'destructive',
          title: 'Sincronização com problema',
          description: r.erro || r.aviso || 'Não foi possível sincronizar.',
        })
      }
      await carregar()
      await carregarConexoes()
    } finally {
      setSincronizandoId('')
    }
  }

  async function desconectar(conexao: ConexaoEcom) {
    const ok = await ecommerceIntegracoesService.desconectar(conexao.id)
    if (ok) {
      toast({
        title: 'Marketplace desconectado',
        description: conexao.nome_conta || conexao.marketplace,
      })
      await carregarConexoes()
    } else {
      toast({ variant: 'destructive', title: 'Não foi possível desconectar' })
    }
  }

  // RecordModel (contrato do SDK PocketBase) — os dados carregados já chegam
  // tipados pelos services; o callback só recarrega.
  useRealtime<RecordModel>('ecom_canais', () => carregar())
  useRealtime<RecordModel>('ecom_pedidos', () => carregar())
  useRealtime<RecordModel>('ecom_repasses', () => carregar())

  const nomeCanal = useCallback(
    (id?: string) => {
      if (!id) return 'Sem canal'
      return canais.find((c) => c.id === id)?.nome || 'Canal removido'
    },
    [canais],
  )

  // Conciliação (pedidos x repasses), filtrada por canal
  const { linhas, resumo } = useMemo(() => {
    const p = filtroCanal === 'todos' ? pedidos : pedidos.filter((x) => x.canal === filtroCanal)
    const r = filtroCanal === 'todos' ? repasses : repasses.filter((x) => x.canal === filtroCanal)
    return conciliar(
      p.map((x) => ({
        id: x.id,
        numero_pedido: x.numero_pedido,
        canal: x.canal,
        data_pedido: x.data_pedido,
        valor_total: x.valor_total,
        comissao: x.comissao,
        taxa_frete: x.taxa_frete,
        outras_taxas: x.outras_taxas,
        imposto: x.imposto,
        status: x.status,
      })),
      r.map((x) => ({
        id: x.id,
        numero_pedido: x.numero_pedido,
        canal: x.canal,
        data: x.data,
        tipo: x.tipo,
        valor: x.valor,
      })),
    )
  }, [pedidos, repasses, filtroCanal])

  const linhasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return linhas.filter((l) => {
      if (filtroStatus !== 'todos' && l.status !== filtroStatus) return false
      if (!termo) return true
      return (
        l.pedido.numero_pedido.toLowerCase().includes(termo) ||
        nomeCanal(l.pedido.canal).toLowerCase().includes(termo)
      )
    })
  }, [linhas, filtroStatus, busca, nomeCanal])

  const pct = percentualDivergencia(resumo)

  async function salvarCanal(e: React.FormEvent) {
    e.preventDefault()
    if (!empresaParaCriar) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro superior antes de cadastrar um canal.',
      })
      return
    }
    if (!formCanal.nome.trim()) {
      toast({ variant: 'destructive', title: 'Informe o nome do canal' })
      return
    }
    setSalvando(true)
    try {
      await ecomCanaisService.create({
        empresa: empresaParaCriar,
        nome: formCanal.nome,
        tipo: formCanal.tipo,
        comissao_percentual: numeroOuZero(formCanal.comissao_percentual),
        ativo: true,
      })
      toast({ title: 'Canal cadastrado', description: formCanal.nome.trim() })
      setFormCanal(EMPTY_CANAL)
      setModalCanal(false)
      await carregar()
    } catch (err) {
      console.error(err)
      toast({ variant: 'destructive', title: 'Erro ao salvar o canal' })
    } finally {
      setSalvando(false)
    }
  }

  async function salvarPedido(e: React.FormEvent) {
    e.preventDefault()
    if (!empresaParaCriar) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro superior antes de lançar um pedido.',
      })
      return
    }
    if (!formPedido.numero_pedido.trim()) {
      toast({ variant: 'destructive', title: 'Informe o número do pedido' })
      return
    }
    setSalvando(true)
    try {
      const produto = numeroOuZero(formPedido.valor_produto)
      const frete = numeroOuZero(formPedido.valor_frete)
      const desconto = numeroOuZero(formPedido.valor_desconto)
      const total = produto + frete - desconto
      await ecomPedidosService.create({
        empresa: empresaParaCriar,
        canal: formPedido.canal || undefined,
        numero_pedido: formPedido.numero_pedido,
        data_pedido: formPedido.data_pedido,
        valor_produto: produto,
        valor_frete: frete,
        valor_desconto: desconto,
        valor_total: total,
        comissao: numeroOuZero(formPedido.comissao),
        taxa_frete: numeroOuZero(formPedido.taxa_frete),
        outras_taxas: numeroOuZero(formPedido.outras_taxas),
        imposto: numeroOuZero(formPedido.imposto),
        status: formPedido.status,
      })
      toast({ title: 'Pedido lançado', description: formPedido.numero_pedido.trim() })
      setFormPedido(EMPTY_PEDIDO)
      setModalPedido(false)
      await carregar()
    } catch (err) {
      console.error(err)
      toast({ variant: 'destructive', title: 'Erro ao salvar o pedido' })
    } finally {
      setSalvando(false)
    }
  }

  async function salvarRepasse(e: React.FormEvent) {
    e.preventDefault()
    if (!empresaParaCriar) {
      toast({
        variant: 'destructive',
        title: 'Selecione uma empresa',
        description: 'Escolha a empresa no filtro superior antes de lançar um repasse.',
      })
      return
    }
    setSalvando(true)
    try {
      await ecomRepassesService.create({
        empresa: empresaParaCriar,
        canal: formRepasse.canal || undefined,
        data: formRepasse.data,
        tipo: formRepasse.tipo,
        numero_pedido: formRepasse.numero_pedido,
        descricao: formRepasse.descricao,
        valor: numeroOuZero(formRepasse.valor),
      })
      toast({
        title: 'Lançamento incluído',
        description: formRepasse.descricao || formRepasse.tipo,
      })
      setFormRepasse(EMPTY_REPASSE)
      setModalRepasse(false)
      await carregar()
    } catch (err) {
      console.error(err)
      toast({ variant: 'destructive', title: 'Erro ao salvar o lançamento' })
    } finally {
      setSalvando(false)
    }
  }

  async function confirmarExclusao() {
    if (!excluir) return
    try {
      if (excluir.colecao === 'canal') await ecomCanaisService.delete(excluir.id)
      if (excluir.colecao === 'pedido') await ecomPedidosService.delete(excluir.id)
      if (excluir.colecao === 'repasse') await ecomRepassesService.delete(excluir.id)
      toast({ title: 'Registro excluído', description: excluir.rotulo })
      setExcluir(null)
      await carregar()
    } catch (err) {
      console.error(err)
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  function corStatus(status: StatusConciliacao): string {
    if (status === 'conciliado') return 'bg-emerald-100 text-emerald-700 border-emerald-200'
    if (status === 'divergente') return 'bg-red-100 text-red-700 border-red-200'
    if (status === 'sem_repasse') return 'bg-amber-100 text-amber-700 border-amber-200'
    return 'bg-slate-100 text-slate-600 border-slate-200'
  }

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">E-Commerce</h1>
            <Badge className="bg-blue-600 text-white hover:bg-blue-600 text-[10px] font-bold px-2 py-0.5 uppercase tracking-wide">
              {canais.length} canais
            </Badge>
          </div>
          <p className="text-xs text-[#5B6B7F] mt-1">
            Conciliação financeira de marketplaces: confira se cada pedido foi repassado
            corretamente, apontando comissões, fretes, taxas e divergências.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={() => carregar()}
            size="sm"
            variant="outline"
            className="h-9 text-xs border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
            Atualizar
          </Button>
          <Button
            onClick={() => setModalPedido(true)}
            size="sm"
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold h-9 shadow-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Novo Pedido
          </Button>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Esperado
              </p>
              <p className="text-lg font-bold text-[#0B1F3A] mt-1">{moeda(resumo.totalEsperado)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Recebido
              </p>
              <p className="text-lg font-bold text-[#0B1F3A] mt-1">{moeda(resumo.totalRecebido)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Diferença
              </p>
              <p
                className={`text-lg font-bold mt-1 ${resumo.totalDiferenca < 0 ? 'text-red-600' : 'text-emerald-600'}`}
              >
                {moeda(resumo.totalDiferenca)}
              </p>
              <p className="text-[10px] text-slate-500">{pct.toFixed(2)}% do esperado</p>
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                resumo.totalDiferenca < 0
                  ? 'bg-red-50 text-red-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <TrendingDown className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Situação dos pedidos
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <Badge
                variant="outline"
                className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
              >
                {resumo.conciliados} ok
              </Badge>
              <Badge
                variant="outline"
                className="bg-red-50 text-red-700 border-red-200 text-[10px]"
              >
                {resumo.divergentes} diverg.
              </Badge>
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]"
              >
                {resumo.semRepasse} sem repasse
              </Badge>
              {resumo.repassesOrfaos.length > 0 && (
                <Badge
                  variant="outline"
                  className="bg-slate-50 text-slate-600 border-slate-200 text-[10px]"
                >
                  {resumo.repassesOrfaos.length} lanç. sem pedido
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={aba} onValueChange={setAba} className="space-y-4">
        <TabsList className="bg-slate-100">
          <TabsTrigger value="conciliacao" className="text-xs">
            Conciliação
          </TabsTrigger>
          <TabsTrigger value="pedidos" className="text-xs">
            Pedidos ({pedidos.length})
          </TabsTrigger>
          <TabsTrigger value="repasses" className="text-xs">
            Repasses ({repasses.length})
          </TabsTrigger>
          <TabsTrigger value="canais" className="text-xs">
            Canais ({canais.length})
          </TabsTrigger>
          <TabsTrigger value="integracoes" className="text-xs">
            Integrações ({conexoes.length})
          </TabsTrigger>
        </TabsList>

        {/* ---------------- CONCILIAÇÃO ---------------- */}
        <TabsContent value="conciliacao" className="space-y-3">
          <Card className="bg-white border-slate-200 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                    Pedido a pedido
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Esperado = total do pedido menos comissão, frete, taxas e imposto. Recebido =
                    soma dos lançamentos de repasse do pedido.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                    <Input
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar pedido ou canal"
                      className="h-8 text-xs pl-7 w-52"
                    />
                  </div>
                  <Select value={filtroCanal} onValueChange={setFiltroCanal}>
                    <SelectTrigger className="h-8 text-xs w-40 bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos" className="text-xs">
                        Todos os canais
                      </SelectItem>
                      {canais.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={filtroStatus}
                    onValueChange={(v) => setFiltroStatus(v as 'todos' | StatusConciliacao)}
                  >
                    <SelectTrigger className="h-8 text-xs w-40 bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos" className="text-xs">
                        Todas as situações
                      </SelectItem>
                      <SelectItem value="conciliado" className="text-xs">
                        Conciliado
                      </SelectItem>
                      <SelectItem value="divergente" className="text-xs">
                        Divergente
                      </SelectItem>
                      <SelectItem value="sem_repasse" className="text-xs">
                        Sem repasse
                      </SelectItem>
                      <SelectItem value="cancelado" className="text-xs">
                        Cancelado / devolvido
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 flex justify-center">
                  <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : linhasFiltradas.length === 0 ? (
                <div className="p-10 text-center">
                  <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-600">
                    Nenhum pedido para conciliar
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Lance os pedidos do canal em “Novo Pedido” e os lançamentos do extrato em
                    “Repasses”.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Pedido</th>
                        <th className="px-4 py-2.5 font-semibold">Canal</th>
                        <th className="px-4 py-2.5 font-semibold">Data</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Esperado</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Recebido</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Diferença</th>
                        <th className="px-4 py-2.5 font-semibold">Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhasFiltradas.map((l) => (
                        <tr
                          key={l.pedido.id}
                          className="border-b border-slate-100 hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1F3A]">
                            {l.pedido.numero_pedido}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {nomeCanal(l.pedido.canal)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {dataBr(l.pedido.data_pedido)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {moeda(l.esperado)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {moeda(l.recebido)}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                              Math.abs(l.diferenca) <= TOLERANCIA_CONCILIACAO
                                ? 'text-slate-500'
                                : l.diferenca < 0
                                  ? 'text-red-600'
                                  : 'text-emerald-600'
                            }`}
                          >
                            {moeda(l.diferenca)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${corStatus(l.status)}`}
                            >
                              {rotuloStatus(l.status)}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {resumo.repassesOrfaos.length > 0 && (
            <Card className="bg-amber-50/60 border-amber-200">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold text-amber-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  {resumo.repassesOrfaos.length} lançamento(s) de repasse sem pedido correspondente
                  — {moeda(resumo.totalOrfaos)}
                </CardTitle>
                <CardDescription className="text-[11px] text-amber-700">
                  Podem ser pedidos não lançados, vendas de outro período ou ajustes do canal.
                  Confira antes de considerar o mês fechado.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </TabsContent>

        {/* ---------------- PEDIDOS ---------------- */}
        <TabsContent value="pedidos" className="space-y-3">
          <Card className="bg-white border-slate-200 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-[#0B1F3A]">Pedidos</CardTitle>
                <CardDescription className="text-xs">
                  O que foi vendido em cada canal e as taxas que o canal cobrou.
                </CardDescription>
              </div>
              <Button
                onClick={() => setModalPedido(true)}
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Novo
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {pedidos.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Nenhum pedido lançado ainda.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Pedido</th>
                        <th className="px-4 py-2.5 font-semibold">Canal</th>
                        <th className="px-4 py-2.5 font-semibold">Data</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Comissão</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Frete</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pedidos.map((p) => (
                        <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1F3A]">
                            {p.numero_pedido}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{nomeCanal(p.canal)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{dataBr(p.data_pedido)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {moeda(p.valor_total || 0)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                            {moeda(p.comissao || 0)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                            {moeda(p.taxa_frete || 0)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge variant="outline" className="text-[10px] bg-slate-50">
                              {STATUS_PEDIDO.find((s) => s.valor === p.status)?.rotulo ||
                                'Pendente'}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                              onClick={() =>
                                setExcluir({
                                  colecao: 'pedido',
                                  id: p.id,
                                  rotulo: `Pedido ${p.numero_pedido}`,
                                })
                              }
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
        </TabsContent>

        {/* ---------------- REPASSES ---------------- */}
        <TabsContent value="repasses" className="space-y-3">
          <Card className="bg-white border-slate-200 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                  Lançamentos de repasse
                </CardTitle>
                <CardDescription className="text-xs">
                  O extrato do canal: venda (entra), comissão, frete, taxa e estorno (saem).
                </CardDescription>
              </div>
              <Button
                onClick={() => setModalRepasse(true)}
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Novo lançamento
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {repasses.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Nenhum lançamento de repasse ainda.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Data</th>
                        <th className="px-4 py-2.5 font-semibold">Canal</th>
                        <th className="px-4 py-2.5 font-semibold">Tipo</th>
                        <th className="px-4 py-2.5 font-semibold">Pedido</th>
                        <th className="px-4 py-2.5 font-semibold">Descrição</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Valor</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repasses.map((r) => (
                        <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 text-slate-600">{dataBr(r.data)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{nomeCanal(r.canal)}</td>
                          <td className="px-4 py-2.5">
                            <Badge variant="outline" className="text-[10px] bg-slate-50">
                              {TIPOS_REPASSE.find((t) => t.valor === r.tipo)?.rotulo || r.tipo}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {r.numero_pedido || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{r.descricao || '—'}</td>
                          <td
                            className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                              (r.valor || 0) < 0 ? 'text-red-600' : 'text-emerald-600'
                            }`}
                          >
                            {moeda(r.valor || 0)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                              onClick={() =>
                                setExcluir({
                                  colecao: 'repasse',
                                  id: r.id,
                                  rotulo: `Lançamento ${r.descricao || r.tipo}`,
                                })
                              }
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
        </TabsContent>

        {/* ---------------- CANAIS ---------------- */}
        <TabsContent value="canais" className="space-y-3">
          <Card className="bg-white border-slate-200 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-[#0B1F3A]">Canais de venda</CardTitle>
                <CardDescription className="text-xs">
                  Os marketplaces em que a empresa vende. A comissão padrão é só uma sugestão ao
                  lançar pedidos.
                </CardDescription>
              </div>
              <Button
                onClick={() => setModalCanal(true)}
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Novo canal
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              {canais.length === 0 ? (
                <div className="p-6 text-center">
                  <Store className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-600">Nenhum canal cadastrado</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Cadastre o primeiro marketplace para começar a conciliar.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {canais.map((c) => (
                    <div
                      key={c.id}
                      className="border border-slate-200 rounded-xl p-3 flex items-start justify-between gap-2 bg-slate-50/50"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#0B1F3A]">{c.nome}</p>
                        <p className="text-[11px] text-slate-500">{c.tipo}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Comissão padrão: {(c.comissao_percentual || 0).toFixed(2)}%
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                        onClick={() => setExcluir({ colecao: 'canal', id: c.id, rotulo: c.nome })}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- INTEGRAÇÕES (APIs) ---------------- */}
        <TabsContent value="integracoes" className="space-y-3">
          <Card className="bg-white border-slate-200 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-[#0B1F3A]">
                Integrações com os marketplaces
              </CardTitle>
              <CardDescription className="text-xs">
                Conecte a conta de vendedor de cada marketplace para importar pedidos e taxas
                automaticamente. A autorização é feita no site do próprio marketplace — a senha
                nunca passa por aqui.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {MARKETPLACES.map((m) => {
                  const conectada = conexoes.find((c) => c.marketplace === m.id)
                  return (
                    <div
                      key={m.id}
                      className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#0B1F3A]">{m.nome}</p>
                          <p className="text-[11px] text-slate-500">{m.descricao}</p>
                        </div>
                        {conectada ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                          >
                            Conectado
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-slate-100 text-slate-500"
                          >
                            Não conectado
                          </Badge>
                        )}
                      </div>

                      {conectada && (
                        <div className="text-[11px] text-slate-600 space-y-1">
                          <p>{conectada.nome_conta || conectada.conta_externa || '—'}</p>
                          <p className="text-[10px] text-slate-500">
                            Última sincronização:{' '}
                            {conectada.ultima_sync ? dataBr(conectada.ultima_sync) : 'nunca'}
                            {conectada.ultima_sync_status
                              ? ` · ${conectada.ultima_sync_status}`
                              : ''}
                          </p>
                          {conectada.ultima_sync_msg && (
                            <p className="text-[10px] text-slate-500">
                              {conectada.ultima_sync_msg}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2 mt-1">
                        {conectada ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={sincronizandoId === conectada.id}
                              onClick={() => sincronizar(conectada)}
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 mr-1 ${sincronizandoId === conectada.id ? 'animate-spin' : ''}`}
                              />
                              {sincronizandoId === conectada.id
                                ? 'Sincronizando…'
                                : 'Sincronizar 7 dias'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs text-slate-500 hover:text-red-600"
                              onClick={() => desconectar(conectada)}
                            >
                              Desconectar
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                            disabled={conectando === m.id}
                            onClick={() => conectar(m.id)}
                          >
                            {conectando === m.id ? 'Abrindo…' : 'Conectar'}
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="rounded-lg bg-blue-50 border border-blue-200 p-2.5 text-[11px] text-blue-800 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>
                  Ao conectar, o sistema cria automaticamente o canal e<strong> (API)</strong> e o
                  usa para gravar os pedidos. Cada sincronização traz os pedidos dos últimos 7 dias
                  e atualiza os já existentes pelo número do pedido. O status e as taxas são
                  reescritos conforme o marketplace devolve.
                </span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ---------------- MODAL CANAL ---------------- */}
      <Dialog open={modalCanal} onOpenChange={setModalCanal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-[#0B1F3A]">Novo canal</DialogTitle>
            <DialogDescription className="text-xs">
              Marketplace onde a empresa vende.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={salvarCanal} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome *</Label>
              <Input
                value={formCanal.nome}
                onChange={(e) => setFormCanal((p) => ({ ...p, nome: e.target.value }))}
                placeholder="Ex: Mercado Livre - Loja Principal"
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Tipo</Label>
                <Select
                  value={formCanal.tipo}
                  onValueChange={(v) => setFormCanal((p) => ({ ...p, tipo: v as TipoCanalEcom }))}
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_CANAL.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Comissão padrão (%)</Label>
                <Input
                  value={formCanal.comissao_percentual}
                  onChange={(e) =>
                    setFormCanal((p) => ({ ...p, comissao_percentual: e.target.value }))
                  }
                  placeholder="Ex: 14"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalCanal(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar canal'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ---------------- MODAL PEDIDO ---------------- */}
      <Dialog open={modalPedido} onOpenChange={setModalPedido}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-[#0B1F3A]">Novo pedido</DialogTitle>
            <DialogDescription className="text-xs">
              Informe o valor pago pelo comprador e as taxas que o canal cobrou.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={salvarPedido} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Canal</Label>
                <Select
                  value={formPedido.canal || 'NONE'}
                  onValueChange={(v) =>
                    setFormPedido((p) => ({ ...p, canal: v === 'NONE' ? '' : v }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE" className="text-xs text-slate-400">
                      (Sem canal)
                    </SelectItem>
                    {canais.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nº do pedido *</Label>
                <Input
                  value={formPedido.numero_pedido}
                  onChange={(e) => setFormPedido((p) => ({ ...p, numero_pedido: e.target.value }))}
                  placeholder="Ex: ML-2000012345"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Data</Label>
                <Input
                  type="date"
                  value={formPedido.data_pedido}
                  onChange={(e) => setFormPedido((p) => ({ ...p, data_pedido: e.target.value }))}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Valor do produto</Label>
                <Input
                  value={formPedido.valor_produto}
                  onChange={(e) => setFormPedido((p) => ({ ...p, valor_produto: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Frete cobrado</Label>
                <Input
                  value={formPedido.valor_frete}
                  onChange={(e) => setFormPedido((p) => ({ ...p, valor_frete: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Desconto</Label>
                <Input
                  value={formPedido.valor_desconto}
                  onChange={(e) => setFormPedido((p) => ({ ...p, valor_desconto: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Comissão</Label>
                <Input
                  value={formPedido.comissao}
                  onChange={(e) => setFormPedido((p) => ({ ...p, comissao: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Frete pago</Label>
                <Input
                  value={formPedido.taxa_frete}
                  onChange={(e) => setFormPedido((p) => ({ ...p, taxa_frete: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Outras taxas</Label>
                <Input
                  value={formPedido.outras_taxas}
                  onChange={(e) => setFormPedido((p) => ({ ...p, outras_taxas: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Imposto</Label>
                <Input
                  value={formPedido.imposto}
                  onChange={(e) => setFormPedido((p) => ({ ...p, imposto: e.target.value }))}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select
                value={formPedido.status}
                onValueChange={(v) =>
                  setFormPedido((p) => ({ ...p, status: v as StatusPedidoEcom }))
                }
              >
                <SelectTrigger className="h-9 text-xs bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_PEDIDO.map((s) => (
                    <SelectItem key={s.valor} value={s.valor} className="text-xs">
                      {s.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-lg bg-blue-50 border border-blue-200 p-2.5 text-[11px] text-blue-800 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                Total do pedido = produto + frete − desconto. O esperado de repasse desconta
                comissão, frete pago, outras taxas e imposto.
              </span>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalPedido(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar pedido'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ---------------- MODAL REPASSE ---------------- */}
      <Dialog open={modalRepasse} onOpenChange={setModalRepasse}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-[#0B1F3A]">
              Novo lançamento de repasse
            </DialogTitle>
            <DialogDescription className="text-xs">
              Use valor positivo para o que entra (venda) e negativo para o que sai (comissão,
              frete, taxa, estorno).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={salvarRepasse} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Canal</Label>
                <Select
                  value={formRepasse.canal || 'NONE'}
                  onValueChange={(v) =>
                    setFormRepasse((p) => ({ ...p, canal: v === 'NONE' ? '' : v }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE" className="text-xs text-slate-400">
                      (Sem canal)
                    </SelectItem>
                    {canais.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Data</Label>
                <Input
                  type="date"
                  value={formRepasse.data}
                  onChange={(e) => setFormRepasse((p) => ({ ...p, data: e.target.value }))}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Tipo</Label>
                <Select
                  value={formRepasse.tipo}
                  onValueChange={(v) =>
                    setFormRepasse((p) => ({ ...p, tipo: v as TipoRepasseEcom }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_REPASSE.map((t) => (
                      <SelectItem key={t.valor} value={t.valor} className="text-xs">
                        {t.rotulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nº do pedido</Label>
                <Input
                  value={formRepasse.numero_pedido}
                  onChange={(e) => setFormRepasse((p) => ({ ...p, numero_pedido: e.target.value }))}
                  placeholder="Ex: ML-2000012345"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Descrição</Label>
                <Input
                  value={formRepasse.descricao}
                  onChange={(e) => setFormRepasse((p) => ({ ...p, descricao: e.target.value }))}
                  placeholder="Ex: Repasse da 1ª quinzena"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Valor (R$)</Label>
              <Input
                value={formRepasse.valor}
                onChange={(e) => setFormRepasse((p) => ({ ...p, valor: e.target.value }))}
                placeholder="Ex: 85,00 ou -12,50"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalRepasse(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar lançamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ---------------- CONFIRMAR EXCLUSÃO ---------------- */}
      <AlertDialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">Excluir registro?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              {excluir?.rotulo} será removido definitivamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarExclusao}
              className="bg-red-600 hover:bg-red-700 text-xs"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
