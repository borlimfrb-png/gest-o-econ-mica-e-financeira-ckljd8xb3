/**
 * Alerta global de sessão expirada — o salvamento NUNCA redireciona para "/".
 *
 * Sobreposto a tudo (Dialog incluído, z-index acima do overlay do shadcn):
 * avisa o usuário, oferece re-login na hora (sem perder a tela nem os dados do
 * modal aberto) e continua/loga seguindo o fluxo normal do app.
 */
import { useEffect, useState } from 'react'
import { AlertTriangle, LogIn } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SESSAO_EXPIRADA_EVENT } from '@/lib/sessao'
import { useAuth } from '@/contexts/AuthContext'

export function AlertaSessaoExpirada() {
  const { login } = useAuth()
  const [aberto, setAberto] = useState(false)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    const abrir = () => setAberto(true)
    window.addEventListener(SESSAO_EXPIRADA_EVENT, abrir)
    return () => window.removeEventListener(SESSAO_EXPIRADA_EVENT, abrir)
  }, [])

  async function relogar(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !senha) return
    setEntrando(true)
    setErro('')
    try {
      await login(email.trim(), senha)
      setAberto(false)
      setSenha('')
      setErro('')
    } catch (err: any) {
      setErro(
        err?.message === 'Este usuário está desativado. Entre em contato com o administrador.'
          ? err.message
          : 'E-mail ou senha incorretos. Tente novamente.',
      )
    } finally {
      setEntrando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogContent className="z-[100] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            Sessão expirada
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Sua sessão expirou e a última operação <strong>não foi concluída</strong>. Faça login
          novamente para continuar — a tela atual e os dados preenchidos foram preservados.
        </p>
        <form onSubmit={relogar} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="alerta-sessao-email">E-mail</Label>
            <Input
              id="alerta-sessao-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="alerta-sessao-senha">Senha</Label>
            <Input
              id="alerta-sessao-senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {erro && (
            <p className="text-sm text-destructive" role="alert">
              {erro}
            </p>
          )}
          <Button type="submit" disabled={entrando} className="w-full">
            <LogIn className="mr-1 h-4 w-4" aria-hidden="true" />
            {entrando ? 'Entrando…' : 'Entrar e continuar'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
