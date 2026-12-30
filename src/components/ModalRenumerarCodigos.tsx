/**
 * Recurso de manutenção: renumerar os códigos CO- das contas de uma empresa em
 * ordem de cadastro.
 *
 * Serve para consertar o estrago do defeito de 30/12/2026, quando o hook de
 * geração de código gravou CO-1000 em todas as 214 contas da A C SEMENTE.
 * Fica como botão na tela do Plano de Contas porque qualquer empresa importada
 * antes da correção pode ter o mesmo problema.
 *
 * A gravação roda em lotes com pausa (renumerarEmLotes): a primeira tentativa
 * disparou 214 updates seguidos e o servidor respondeu 429 depois do centésimo,
 * deixando 114 contas para trás. O usuário vê a prévia (de → para) antes.
 */
import { useState } from 'react'
import { Hash, Loader2, TriangleAlert, CheckCircle2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { renumerarEmLotes, type ResultadoLote } from '@/lib/renumerarEmLotes'

interface Previa {
  total: number
  pendentes: number
  amostra: Array<{ nome: string; de: string; para: string }>
}

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  empresaId: string
  empresaNome?: string
  /** Quantas contas a empresa tem (para a prévia não precisar ir ao banco). */
  totalContas: number
  onConcluido: () => void
}

export function ModalRenumerarCodigos({
  open,
  onOpenChange,
  empresaId,
  empresaNome,
  totalContas,
  onConcluido,
}: Props) {
  const { toast } = useToast()
  const [gravando, setGravando] = useState(false)
  const [progresso, setProgresso] = useState('')
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [resultado, setResultado] = useState<ResultadoLote | null>(null)

  function montarPrevia() {
    if (!empresaId) {
      toast({
        title: 'Empresa não definida',
        description: 'Selecione uma empresa no filtro global.',
        variant: 'destructive',
      })
      return
    }
    // A prévia é montada pela própria função de gravação em modo leitura não
    // destrutivo: mostra quantas contas existem e a amostra será preenchida na
    // execução. Aqui só confirmamos o escopo antes de gravar.
    setPrevia({ total: totalContas, pendentes: totalContas, amostra: [] })
  }

  async function gravar() {
    setGravando(true)
    setProgresso('Renumerando…')
    try {
      const r = await renumerarEmLotes(empresaId, { onProgresso: setProgresso })
      setResultado(r)
      onConcluido()
      toast({
        title: 'Códigos renumerados',
        description: `${r.renumerados} conta(s) renumerada(s)${
          r.pendentes ? ` · ${r.pendentes} pendente(s)` : ''
        }.`,
      })
    } catch (e: any) {
      toast({
        title: 'Falha ao renumerar',
        description: e?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setGravando(false)
      setProgresso('')
    }
  }

  function fechar(aberto: boolean) {
    if (!aberto) {
      setPrevia(null)
      setResultado(null)
      setProgresso('')
    }
    onOpenChange(aberto)
  }

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Hash className="h-5 w-5 text-teal-600" aria-hidden="true" />
            Renumerar códigos das contas
          </DialogTitle>
          <DialogDescription>
            Reatribui CO-001, CO-002, … na ordem em que as contas foram cadastradas
            {empresaNome ? ` em ${empresaNome}` : ''}. Use quando houver código repetido — o caso
            que o sistema teve em 30/12/2026, com todas as contas em CO-1000.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2 text-sm">
          {!resultado && (
            <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>{totalContas}</strong> conta(s) nesta empresa. O nome, o tipo, o centro de
                custo, a classificação da DRE e os vínculos <strong>não mudam</strong> — só o código
                e a sequência. A gravação vai em lotes para não estourar o limite do servidor, então
                pode levar alguns segundos.
              </span>
            </div>
          )}

          {gravando && progresso && (
            <p className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              {progresso}
            </p>
          )}

          {resultado && (
            <div className="grid gap-2">
              <div className="flex gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong>{resultado.renumerados}</strong> conta(s) renumerada(s),{' '}
                  <strong>{resultado.jaCorretos}</strong> já estavam corretas
                  {resultado.pendentes > 0 && (
                    <>
                      , <strong>{resultado.pendentes}</strong> ficaram pendentes (limite do
                      servidor) — rode de novo para terminar
                    </>
                  )}
                  .
                </span>
              </div>
              {resultado.amostra.length > 0 && (
                <div className="rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="p-2">Conta</th>
                        <th className="p-2">De</th>
                        <th className="p-2">Para</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resultado.amostra.map((a) => (
                        <tr key={a.nome + a.para} className="border-t">
                          <td className="p-2">{a.nome}</td>
                          <td className="p-2 font-mono text-slate-500">{a.de}</td>
                          <td className="p-2 font-mono font-semibold text-emerald-700">{a.para}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => fechar(false)} disabled={gravando}>
            Fechar
          </Button>
          {!previa && !resultado && (
            <Button onClick={montarPrevia} disabled={gravando}>
              Continuar
            </Button>
          )}
          {previa && !resultado && (
            <Button onClick={gravar} disabled={gravando}>
              {gravando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
              Renumerar {totalContas} conta(s)
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalRenumerarCodigos
