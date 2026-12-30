/**
 * Recurso de manutenção: renumerar os códigos CO- das contas de uma empresa em
 * ordem de cadastro.
 *
 * Serve para consertar o estrago do defeito de 30/12/2026, quando o hook de
 * geração de código gravou CO-1000 em todas as 214 contas da A C SEMENTE.
 * Fica como botão na tela do Plano de Contas (grupo "Editar Códigos") porque
 * qualquer empresa importada antes da correção pode ter o mesmo problema.
 *
 * O usuário vê a prévia (de → para) antes de gravar, e a ação é destrutiva no
 * sentido de que reescreve o código de todas as contas — por isso a confirmação
 * com contagem explícita, no padrão dos outros diálogos de operação em lote.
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
import { renumerarCodigosContas, type ResultadoRenumeracao } from '@/lib/renumerarCodigosContas'

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  empresaId: string
  empresaNome?: string
  onConcluido: () => void
}

export function ModalRenumerarCodigos({
  open,
  onOpenChange,
  empresaId,
  empresaNome,
  onConcluido,
}: Props) {
  const { toast } = useToast()
  const [prevendo, setPrevendo] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [previa, setPrevia] = useState<ResultadoRenumeracao | null>(null)
  const [resultado, setResultado] = useState<ResultadoRenumeracao | null>(null)

  async function prever() {
    if (!empresaId) {
      toast({
        title: 'Empresa não definida',
        description: 'Selecione uma empresa no filtro global.',
        variant: 'destructive',
      })
      return
    }
    setPrevendo(true)
    try {
      setPrevia(await renumerarCodigosContas(empresaId, { dryRun: true }))
    } catch (e: any) {
      toast({
        title: 'Não foi possível ler as contas',
        description: e?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setPrevendo(false)
    }
  }

  async function gravar() {
    setGravando(true)
    try {
      const r = await renumerarCodigosContas(empresaId)
      setResultado(r)
      onConcluido()
      toast({
        title: 'Códigos renumerados',
        description: `${r.renumerados} conta(s) renumerada(s)${
          r.erros.length ? ` · ${r.erros.length} erro(s)` : ''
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
    }
  }

  function fechar(aberto: boolean) {
    if (!aberto) {
      setPrevia(null)
      setResultado(null)
    }
    onOpenChange(aberto)
  }

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Hash className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            Renumerar códigos das contas
          </DialogTitle>
          <DialogDescription>
            Reatribui CO-001, CO-002, … na ordem em que as contas foram cadastradas
            {empresaNome ? ` em ${empresaNome}` : ''}. Use quando houver código repetido — o caso
            que o sistema teve em 30/12/2026, com todas as contas em CO-1000.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-2 text-sm">
          {!previa && !resultado && (
            <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                A numeração atual será substituída. O nome, o tipo, o centro de custo, a
                classificação da DRE e os vínculos <strong>não mudam</strong> — só o código e a
                sequência. Comece pela prévia para ver o que vai mudar.
              </span>
            </div>
          )}

          {previa && !resultado && (
            <div className="grid gap-2">
              <p className="text-sm">
                <strong>{previa.total}</strong> conta(s) na empresa ·{' '}
                <strong>{previa.renumerados}</strong> seriam renumeradas ·{' '}
                <strong>{previa.jaCorretos}</strong> já estão certas.
              </p>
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
                    {previa.amostra.map((a) => (
                      <tr key={a.nome + a.para} className="border-t">
                        <td className="p-2">{a.nome}</td>
                        <td className="p-2 font-mono text-slate-500">{a.de}</td>
                        <td className="p-2 font-mono font-semibold text-emerald-700">{a.para}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Primeiras 5 contas da lista, como amostra.
              </p>
            </div>
          )}

          {resultado && (
            <div className="flex gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>{resultado.renumerados}</strong> conta(s) renumerada(s),{' '}
                <strong>{resultado.jaCorretos}</strong> já estavam corretas.
                {resultado.erros.length > 0 && (
                  <>
                    {' '}
                    {resultado.erros.length} falha(s): {resultado.erros.slice(0, 3).join(' · ')}
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => fechar(false)} disabled={gravando}>
            Fechar
          </Button>
          {!resultado && (
            <Button variant="outline" onClick={prever} disabled={prevendo || gravando}>
              {prevendo && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
              Ver prévia
            </Button>
          )}
          {previa && !resultado && (
            <Button onClick={gravar} disabled={gravando}>
              {gravando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
              Renumerar {previa.renumerados} conta(s)
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalRenumerarCodigos
