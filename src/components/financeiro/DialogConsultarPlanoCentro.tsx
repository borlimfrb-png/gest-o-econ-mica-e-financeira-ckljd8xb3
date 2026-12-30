/**
 * Consulta rápida de Plano de Contas e Centro de Custo durante o cadastro de um
 * título (Contas a Pagar / Receber).
 *
 * Por que existe: o título exige uma conta do plano e permite um centro, mas o
 * seletor só lista o que já foi importado. Quando o usuário não acha a conta
 * certa ele fecha o modal, vai ao cadastro, cria, volta e perde o que digitou —
 * e, pior, escolhe qualquer conta só para conseguir gravar (erro que só aparece
 * no fechamento).
 *
 * O diálogo lista o que já existe (busca por código ou nome) e permite criar um
 * centro de custo ali mesmo. A criação de conta NÃO é feita aqui: o plano tem
 * hierarquia, classificação da DRE e código sequencial gerado no servidor —
 * criar pela metade seria pior que não criar. Para a conta, o diálogo leva ao
 * cadastro completo e mostra o caminho.
 *
 * A coleção `centros` exige `tipo` (Receita/Despesa) além de nome, user e
 * empresa: sem ele o create volta 400 "Cannot be blank". Por isso o formulário
 * pede o tipo e já sugere Despesa, que é o caso de um título a pagar.
 */
import { useEffect, useMemo, useState } from 'react'
import { Search, Building2, ListTree } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { normalizarNome } from '@/lib/importacaoNfeTitulo'

export interface ContaConsulta {
  id: string
  codigo: string
  nome: string
}

export interface CentroConsulta {
  id: string
  nome: string
}

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  /** Empresa do título — o centro criado fica nela. */
  empresaId: string
  userId: string
  contas: ContaConsulta[]
  centros: CentroConsulta[]
  /** Conta marcada no título (destacada na lista). */
  contaSelecionada: string
  /** Tipo sugerido para o centro novo (título a pagar = Despesa). */
  tipoCentroSugerido?: 'Receita' | 'Despesa'
  /** Escolhe a conta e fecha. */
  onEscolherConta: (id: string) => void
  /** Recarrega a lista de centros depois de criar um. */
  onCentroCriado: (centro: CentroConsulta) => void
  /** Caminho do cadastro completo do plano de contas (para o aviso). */
  rotaPlanoContas?: string
}

export function DialogConsultarPlanoCentro({
  open,
  onOpenChange,
  empresaId,
  userId,
  contas,
  centros,
  contaSelecionada,
  tipoCentroSugerido = 'Despesa',
  onEscolherConta,
  onCentroCriado,
  rotaPlanoContas = '/plano-contas',
}: Props) {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [novoCentro, setNovoCentro] = useState('')
  const [tipoCentro, setTipoCentro] = useState<'Receita' | 'Despesa'>(tipoCentroSugerido)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!open) return
    setBusca('')
    setNovoCentro('')
    setTipoCentro(tipoCentroSugerido)
  }, [open, tipoCentroSugerido])

  /** Lista filtrada por código ou nome — aceita acento e caixa diferentes. */
  const contasFiltradas = useMemo(() => {
    const termo = normalizarNome(busca)
    if (!termo) return contas
    return contas.filter(
      (c) => normalizarNome(c.codigo).includes(termo) || normalizarNome(c.nome).includes(termo),
    )
  }, [contas, busca])

  const centrosFiltrados = useMemo(() => {
    const termo = normalizarNome(busca)
    if (!termo) return centros
    return centros.filter((c) => normalizarNome(c.nome).includes(termo))
  }, [centros, busca])

  async function criarCentro() {
    const nome = novoCentro.trim()
    if (!nome) return
    if (!empresaId || empresaId.startsWith('grupo-')) {
      toast({
        title: 'Empresa não definida',
        description: 'Selecione uma empresa no filtro global antes de criar o centro de custo.',
        variant: 'destructive',
      })
      return
    }
    if (centros.some((c) => normalizarNome(c.nome) === normalizarNome(nome))) {
      toast({
        title: 'Centro já existe',
        description: `Já há um centro de custo "${nome}" nesta empresa. Use o da lista.`,
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      // `tipo` é obrigatório na coleção: sem ele o backend responde
      // 400 "Cannot be blank" e o cadastro nunca fecha.
      const criado = await pb.collection('centros').create({
        empresa: empresaId,
        user: userId,
        nome,
        tipo: tipoCentro,
      })
      onCentroCriado({ id: criado.id, nome: criado.nome || nome })
      setNovoCentro('')
      toast({ title: 'Centro de custo criado', description: nome })
    } catch (e: any) {
      const detalhe = e?.response?.data
        ? Object.entries(e.response.data)
            .map(([campo, info]: [string, any]) => `${campo}: ${info?.message || 'inválido'}`)
            .join(' · ')
        : ''
      toast({
        title: 'Não foi possível criar o centro de custo',
        description: detalhe || e?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ListTree className="h-5 w-5 text-blue-600" aria-hidden="true" />
            Consultar Plano de Contas e Centro de Custo
          </DialogTitle>
          <DialogDescription>
            Procure a conta pelo código ou pelo nome, escolha direto para este título e, se faltar
            centro de custo, crie aqui mesmo sem perder o que já preencheu.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Busque por código (PC-210) ou por nome (energia, frete…)"
              className="pl-9"
              autoComplete="off"
            />
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <ListTree className="h-4 w-4" aria-hidden="true" />
              Plano de Contas
              <span className="text-xs font-normal text-muted-foreground">
                ({contasFiltradas.length} de {contas.length})
              </span>
            </p>
            <div className="max-h-64 overflow-y-auto rounded-md border">
              {contas.length === 0 && (
                <p className="p-3 text-sm text-muted-foreground">
                  Esta empresa não tem plano de contas. Cadastre o plano antes de lançar títulos.
                </p>
              )}
              {contas.length > 0 && contasFiltradas.length === 0 && (
                <p className="p-3 text-sm text-muted-foreground">Nenhuma conta com "{busca}".</p>
              )}
              {contasFiltradas.map((c) => {
                const atual = c.id === contaSelecionada
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onEscolherConta(c.id)
                      onOpenChange(false)
                    }}
                    className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      atual ? 'bg-blue-50 font-semibold dark:bg-blue-950' : ''
                    }`}
                  >
                    <span>
                      <span className="font-mono text-xs text-slate-500">{c.codigo}</span> {c.nome}
                    </span>
                    {atual && <span className="text-xs text-blue-700">selecionada</span>}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Não achou a conta certa? O plano tem hierarquia e classificação da DRE, então a conta
              é criada no{' '}
              <a className="font-semibold text-blue-700 underline" href={rotaPlanoContas}>
                cadastro do Plano de Contas
              </a>
              . O título que você está preenchendo continua aberto neste diálogo até você escolher.
            </p>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Centro de Custo
              <span className="text-xs font-normal text-muted-foreground">
                ({centrosFiltrados.length} de {centros.length})
              </span>
            </p>
            <div className="max-h-40 overflow-y-auto rounded-md border">
              {centrosFiltrados.length === 0 && (
                <p className="p-3 text-sm text-muted-foreground">
                  {centros.length === 0
                    ? 'Nenhum centro de custo cadastrado nesta empresa.'
                    : `Nenhum centro com "${busca}".`}
                </p>
              )}
              {centrosFiltrados.map((c) => (
                <div key={c.id} className="border-b px-3 py-1.5 text-sm last:border-b-0">
                  {c.nome}
                </div>
              ))}
            </div>

            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div className="grid gap-1">
                <Label htmlFor="novo-centro" className="text-xs">
                  Criar centro de custo nesta empresa
                </Label>
                <Input
                  id="novo-centro"
                  value={novoCentro}
                  onChange={(e) => setNovoCentro(e.target.value)}
                  placeholder="Ex.: Produção, Administrativo, Loja 2"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="novo-centro-tipo" className="text-xs">
                  Tipo
                </Label>
                <Select
                  value={tipoCentro}
                  onValueChange={(v) => setTipoCentro(v as 'Receita' | 'Despesa')}
                >
                  <SelectTrigger id="novo-centro-tipo" className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Despesa">Despesa</SelectItem>
                    <SelectItem value="Receita">Receita</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="button" onClick={criarCentro} disabled={salvando || !novoCentro.trim()}>
                {salvando ? 'Criando…' : 'Criar centro'}
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default DialogConsultarPlanoCentro
