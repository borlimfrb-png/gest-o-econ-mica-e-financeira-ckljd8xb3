import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Store,
  Save,
  Plug,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Info,
  RefreshCw,
  Lock,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import {
  ecommercePlataformasService,
  DETALHE_PLATAFORMA,
  ROTULO_CAMPO,
  type Plataforma,
  type PlataformaId,
} from '@/services/ecommercePlataformasService'

/**
 * E-Commerce > Marketplace.
 *
 * Cadastro das plataformas de venda com as credenciais do app que a consultoria
 * criou em cada portal. A partir daqui o cliente conecta a PRÓPRIA loja pela aba
 * Integrações: a autorização acontece no site do marketplace, e o sistema guarda
 * só o token resultante — a senha do cliente nunca passa por aqui.
 *
 * Os segredos são gravados criptografados no servidor e não voltam para a tela:
 * o campo aparece marcado como configurado, e deixá-lo vazio na edição mantém o
 * valor atual.
 */

const ORDEM: PlataformaId[] = ['mercadolivre', 'shopee', 'tiktok', 'amazon', 'magalu']

const CAMPOS_POR_PLATAFORMA: Record<PlataformaId, string[]> = {
  mercadolivre: ['client_id', 'client_secret'],
  shopee: ['partner_id', 'partner_key'],
  tiktok: ['service_id', 'app_key', 'app_secret'],
  amazon: ['app_id', 'client_id', 'client_secret'],
  magalu: ['client_id', 'client_secret'],
}

function dataHora(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function EcommerceMarketplace() {
  const { toast } = useToast()
  const { isAdmin } = useAuth()
  const [plataformas, setPlataformas] = useState<Plataforma[]>([])
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState<PlataformaId | ''>('')
  const [testando, setTestando] = useState<PlataformaId | ''>('')
  const [aberta, setAberta] = useState<PlataformaId | ''>('mercadolivre')

  // Rascunho por plataforma: segredos digitados ficam só no estado da tela.
  const [rascunho, setRascunho] = useState<Record<string, Record<string, string>>>({})

  const carregar = useCallback(async () => {
    setCarregando(true)
    const lista = await ecommercePlataformasService.listar()
    setPlataformas(lista)
    setCarregando(false)
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const porId = useMemo(() => {
    const mapa: Partial<Record<PlataformaId, Plataforma>> = {}
    for (const p of plataformas) mapa[p.marketplace] = p
    return mapa
  }, [plataformas])

  const valor = (mp: PlataformaId, campo: string): string => rascunho[mp]?.[campo] ?? ''
  const setValor = (mp: PlataformaId, campo: string, v: string) =>
    setRascunho((prev) => ({ ...prev, [mp]: { ...(prev[mp] || {}), [campo]: v } }))

  async function salvar(mp: PlataformaId) {
    const p = porId[mp]
    const campos = CAMPOS_POR_PLATAFORMA[mp]
    const corpo: Record<string, unknown> = {
      marketplace: mp,
      nome_exibicao: p?.nome_exibicao || DETALHE_PLATAFORMA[mp].nome,
      ambiente: p?.ambiente || 'producao',
      scopes: p?.scopes || '',
      observacoes: p?.observacoes || '',
      redirect_uri: p?.redirect_uri || '',
      // Só marca ativo quando todas as credenciais estiverem preenchidas
      // (as que já existem contam como preenchidas).
      ativo: campos.every(
        (c) => (rascunho[mp]?.[c] || '').trim().length > 0 || p?.preenchidos?.[c],
      ),
    }
    for (const c of campos) {
      const v = (rascunho[mp]?.[c] || '').trim()
      if (v) corpo[c] = v
    }

    setSalvando(mp)
    try {
      const r = await ecommercePlataformasService.salvar(corpo as never)
      if (!r.ok) {
        toast({
          variant: 'destructive',
          title: 'Não foi possível salvar',
          description:
            r.configurado === false
              ? `${r.message} Peça a chave de criptografia ao administrador.`
              : r.message,
        })
        return
      }
      toast({ title: 'Plataforma salva', description: DETALHE_PLATAFORMA[mp].nome })
      setRascunho((prev) => ({ ...prev, [mp]: {} }))
      await carregar()
    } finally {
      setSalvando('')
    }
  }

  async function testar(mp: PlataformaId) {
    setTestando(mp)
    try {
      const r = await ecommercePlataformasService.testar(mp)
      toast({
        variant: r.ok ? 'default' : 'destructive',
        title: r.ok ? 'Credenciais aceitas' : 'O portal recusou',
        description: r.mensagem,
      })
      await carregar()
    } finally {
      setTestando('')
    }
  }

  const configuradas = plataformas.filter(
    (p) => p.ativo && (p.campos || []).every((c) => p.preenchidos?.[c]),
  ).length

  if (!isAdmin) {
    return (
      <div className="p-8 text-center">
        <Lock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-700">
          Esta tela é exclusiva do administrador
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Ela guarda as credenciais dos aplicativos. O cliente conecta a própria loja em E-Commerce
          → Integrações.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-[#0B1F3A] tracking-tight">Marketplace</h1>
            <Badge className="bg-blue-600 text-white hover:bg-blue-600 text-[10px] font-bold px-2 py-0.5">
              {configuradas} de {ORDEM.length} configuradas
            </Badge>
          </div>
          <p className="text-xs text-[#5B6B7F] mt-1">
            Cadastre aqui as credenciais do aplicativo de cada plataforma. Depois o cliente entra em
            Integrações e autoriza a loja dele — a senha dele nunca passa pelo sistema.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={carregar}
          disabled={carregando}
          className="h-9 text-xs border-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${carregando ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
      </div>

      <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-[11px] text-blue-800 flex items-start gap-2">
        <Info className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          As credenciais ficam <strong>criptografadas no servidor</strong> e não voltam para esta
          tela: um campo marcado como <strong>configurado</strong> já tem valor guardado. Deixá-lo
          vazio ao salvar mantém o que já existe — só preencha para trocar.
        </span>
      </div>

      <div className="space-y-3">
        {ORDEM.map((mp) => {
          const p = porId[mp]
          const det = DETALHE_PLATAFORMA[mp]
          const campos = CAMPOS_POR_PLATAFORMA[mp]
          const completo = campos.every(
            (c) => (rascunho[mp]?.[c] || '').trim() || p?.preenchidos?.[c],
          )
          const expandido = aberta === mp

          return (
            <Card key={mp} className="bg-white border-slate-200 shadow-2xs">
              <CardHeader className="pb-3 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setAberta(expandido ? '' : mp)}
                  className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                      <Store className="w-4 h-4 text-blue-600 shrink-0" />
                      {det.nome}
                      {completo ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                        >
                          <CheckCircle2 className="w-3 h-3 mr-0.5" />
                          Configurada
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-amber-50 text-amber-700 border-amber-200"
                        >
                          <AlertTriangle className="w-3 h-3 mr-0.5" />
                          Falta credencial
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">{det.oQueTraz}</CardDescription>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {p?.ultimo_teste ? `Teste: ${dataHora(p.ultimo_teste)}` : 'nunca testada'}
                  </span>
                </button>
              </CardHeader>

              {expandido && (
                <CardContent className="p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {campos.map((campo) => (
                      <div key={campo} className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                          {ROTULO_CAMPO[campo] || campo}
                          {p?.preenchidos?.[campo] && (
                            <span className="text-[10px] font-normal text-emerald-700">
                              (configurado)
                            </span>
                          )}
                        </Label>
                        <Input
                          type="password"
                          autoComplete="off"
                          value={valor(mp, campo)}
                          onChange={(e) => setValor(mp, campo, e.target.value)}
                          placeholder={
                            p?.preenchidos?.[campo]
                              ? 'Deixe vazio para manter o atual'
                              : `Cole o ${ROTULO_CAMPO[campo] || campo}`
                          }
                          className="h-9 text-xs font-mono"
                        />
                      </div>
                    ))}

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">Ambiente</Label>
                      <Select
                        value={p?.ambiente || 'producao'}
                        onValueChange={(v) =>
                          setPlataformas((prev) =>
                            prev.map((x) =>
                              x.marketplace === mp
                                ? { ...x, ambiente: v as 'producao' | 'teste' }
                                : x,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="producao" className="text-xs">
                            Produção
                          </SelectItem>
                          <SelectItem value="teste" className="text-xs">
                            Teste
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">
                        Escopos (opcional)
                      </Label>
                      <Input
                        value={p?.scopes || ''}
                        onChange={(e) =>
                          setPlataformas((prev) =>
                            prev.map((x) =>
                              x.marketplace === mp ? { ...x, scopes: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder="Ex: offline_access read write"
                        className="h-9 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                      <ExternalLink className="w-3.5 h-3.5" />
                      Onde cadastrar o aplicativo
                    </p>
                    <p className="text-[11px] text-slate-600">{det.ondeCadastra}</p>
                    <p className="text-[11px] text-amber-800">{det.observacao}</p>
                  </div>

                  {p?.ultimo_teste_msg && (
                    <div
                      className={`rounded-lg border p-2.5 text-[11px] flex items-start gap-2 ${
                        p.ultimo_teste_status === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {p.ultimo_teste_status === 'ok' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      )}
                      <span>{p.ultimo_teste_msg}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => salvar(mp)}
                      disabled={salvando === mp}
                      className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      <Save className="w-3.5 h-3.5 mr-1.5" />
                      {salvando === mp ? 'Salvando…' : 'Salvar credenciais'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => testar(mp)}
                      disabled={testando === mp || !p?.ativo}
                      className="h-8 text-xs"
                    >
                      <Plug className="w-3.5 h-3.5 mr-1.5" />
                      {testando === mp ? 'Testando…' : 'Testar conexão'}
                    </Button>
                  </div>
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>

      <Card className="bg-slate-50 border-slate-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-bold text-slate-700">
            Como o cliente conecta a loja dele
          </CardTitle>
        </CardHeader>
        <CardContent className="text-[11px] text-slate-600 space-y-1">
          <p>
            1. A plataforma precisa estar <strong>configurada</strong> aqui, com as credenciais do
            aplicativo.
          </p>
          <p>
            2. O cliente entra em <strong>E-Commerce → Integrações</strong>, escolhe a empresa e
            clica em Conectar.
          </p>
          <p>
            3. Ele é levado ao site do marketplace, entra com a conta dele e autoriza. A senha dele
            nunca passa pelo sistema.
          </p>
          <p>
            4. Ao voltar, o sistema guarda o token e cria o canal automaticamente; a partir daí a
            sincronização de pedidos funciona sozinha.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
