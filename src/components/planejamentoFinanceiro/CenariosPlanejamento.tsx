/**
 * Gerenciador de CENÁRIOS do Planejamento Financeiro 12 Meses.
 *
 * Chips/abas no topo da tela: Base (fixo, cor neutra) + cenários salvos com
 * a cor de cada um; cenário ativo destacado. Ações: selecionar, salvar as
 * premissas atuais como novo cenário (dialog nome+cor), editar nome/cor e
 * excluir (com confirmação). O Base nunca é excluído nem renomeado.
 *
 * Cenários são POR EMPRESA/GRUPO + ANO-BASE: o escopo vem da tela via props
 * (FilterContext) e a recarga depois de criar/editar/excluir é da própria
 * lista do escopo — nunca recarrega cenários de outro escopo.
 */

import { useEffect, useState } from 'react'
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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'

export interface CenarioChip {
  id: string // 'base' ou id do registro
  nome: string
  cor: string
  base: boolean
}

export interface CenariosPlanejamentoProps {
  cenarios: CenarioChip[]
  idAtivo: string
  carregando: boolean
  /** Salva as premissas atuais como novo cenário (nome + cor). */
  onSalvarComo: (nome: string, cor: string) => Promise<void>
  /** Edita nome/cor de um cenário salvo (nunca do Base). */
  onEditar: (id: string, nome: string, cor: string) => Promise<void>
  /** Exclui um cenário salvo (nunca do Base). */
  onExcluir: (id: string) => Promise<void>
  onSelect: (id: string) => void
}

const CORES_SUGERIDAS: string[] = [
  '#22c55e',
  '#ef4444',
  '#3b82f6',
  '#f59e0b',
  '#a855f7',
  '#14b8a6',
  '#ec4899',
  '#64748b',
]

export function CenariosPlanejamento({
  cenarios,
  idAtivo,
  carregando,
  onSalvarComo,
  onEditar,
  onExcluir,
  onSelect,
}: CenariosPlanejamentoProps) {
  const [dialogAberto, setDialogAberto] = useState(false)
  const [modoEdicao, setModoEdicao] = useState<{ id: string; nomeInicial: string } | null>(null)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState(CORES_SUGERIDAS[0])
  const [salvando, setSalvando] = useState(false)
  const [excluirAlvo, setExcluirAlvo] = useState<CenarioChip | null>(null)

  // Reabre o dialog de "salvar como" limpo a cada abertura.
  useEffect(() => {
    if (dialogAberto && !modoEdicao) {
      setNome('')
      setCor(CORES_SUGERIDAS[0])
    }
  }, [dialogAberto, modoEdicao])

  const abrirSalvarComo = () => {
    setModoEdicao(null)
    setDialogAberto(true)
  }

  const abrirEdicao = (c: CenarioChip) => {
    setModoEdicao({ id: c.id, nomeInicial: c.nome })
    setNome(c.nome)
    setCor(c.cor)
    setDialogAberto(true)
  }

  const confirmarSalvar = async () => {
    const nomeFinal = nome.trim()
    if (!nomeFinal) return
    setSalvando(true)
    try {
      if (modoEdicao) {
        await onEditar(modoEdicao.id, nomeFinal, cor)
      } else {
        await onSalvarComo(nomeFinal, cor)
      }
      setDialogAberto(false)
    } finally {
      setSalvando(false)
    }
  }

  const confirmarExclusao = async () => {
    if (!excluirAlvo || excluirAlvo.base) return
    try {
      await onExcluir(excluirAlvo.id)
    } finally {
      setExcluirAlvo(null)
    }
  }

  return (
    <section aria-label="Cenários de planejamento" className="print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {cenarios.map((c) => {
          const ativo = c.id === idAtivo
          return (
            <div key={c.id} className="group relative">
              <button
                type="button"
                aria-pressed={ativo}
                onClick={() => onSelect(c.id)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  ativo
                    ? 'border-transparent text-white shadow-sm'
                    : 'border-border bg-background text-foreground hover:bg-accent',
                )}
                style={ativo ? { backgroundColor: c.cor, borderColor: c.cor } : undefined}
              >
                <span
                  className={cn('h-2 w-2 rounded-full', !ativo && 'opacity-70')}
                  style={{ backgroundColor: ativo ? '#ffffff' : c.cor }}
                  aria-hidden="true"
                />
                {c.nome}
              </button>
              {!c.base && (
                <div className="absolute -right-1 -top-1 hidden group-hover:flex">
                  <button
                    type="button"
                    aria-label={`Editar cenário ${c.nome}`}
                    className="rounded-full border bg-background p-0.5 text-slate-500 shadow-sm hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      abrirEdicao(c)
                    }}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Excluir cenário ${c.nome}`}
                    className="rounded-full border bg-background p-0.5 text-slate-500 shadow-sm hover:text-rose-600"
                    onClick={(e) => {
                      e.stopPropagation()
                      setExcluirAlvo(c)
                    }}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 rounded-full gap-1.5 text-xs"
          disabled={carregando}
          onClick={abrirSalvarComo}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Salvar como cenário
        </Button>
        {carregando && (
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
        )}
      </div>

      {/* Dialog salvar/editar cenário */}
      <Dialog
        open={dialogAberto}
        onOpenChange={(aberto) => {
          if (!salvando) setDialogAberto(aberto)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{modoEdicao ? 'Editar cenário' : 'Salvar como cenário'}</DialogTitle>
            <DialogDescription>
              {modoEdicao
                ? 'Altere o nome ou a cor de identificação do cenário.'
                : 'As premissas e edições da tabela atuais serão salvas neste cenário.'}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void confirmarSalvar()
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="cenario-nome">Nome do cenário</Label>
              <Input
                id="cenario-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Otimista, Pessimista, Cenário Investimentos"
                maxLength={60}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label>Cor de identificação</Label>
              <div
                className="flex flex-wrap items-center gap-2"
                role="radiogroup"
                aria-label="Cor de identificação"
              >
                {CORES_SUGERIDAS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={cor === c}
                    aria-label={`Cor ${c}`}
                    onClick={() => setCor(c)}
                    className={cn(
                      'h-7 w-7 rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      cor === c ? 'scale-110 border-foreground' : 'border-transparent',
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-500">
                  <input
                    type="color"
                    aria-label="Cor personalizada"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="h-7 w-9 cursor-pointer rounded border border-border bg-background p-0.5"
                  />
                  Personalizada
                </label>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={salvando}
                onClick={() => setDialogAberto(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={salvando || !nome.trim()}>
                {salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
                {modoEdicao ? 'Salvar alterações' : 'Salvar cenário'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão */}
      <AlertDialog
        open={excluirAlvo !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setExcluirAlvo(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir cenário “{excluirAlvo?.nome}”?</AlertDialogTitle>
            <AlertDialogDescription>
              O cenário e as premissas salvas nele serão removidos definitivamente. O cenário Base
              não é afetado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={salvando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-600"
              onClick={(e) => {
                e.preventDefault()
                void confirmarExclusao()
              }}
            >
              {salvando ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
