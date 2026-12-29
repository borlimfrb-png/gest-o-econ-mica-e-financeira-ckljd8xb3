import { useMemo, useState } from 'react'
import { AlertTriangle, Building2, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { EmpresaRecord } from '@/types/finance'

interface SeletorEmpresasUsuarioProps {
  /** Todas as empresas carregadas do backend (as mesmas do Dashboard). */
  empresas: EmpresaRecord[]
  /** IDs de empresas atualmente selecionadas no formulário. */
  selecionadas: string[]
  /** Alterna a seleção de uma empresa. */
  onToggle: (id: string) => void
  /** Marca todas as empresas (após o filtro aplicado). */
  onSelectTodas: (ids: string[]) => void
  /** Limpa todas as seleções. */
  onLimpar: () => void
  /** True quando a carga de empresas falhou (mostra aviso + Tentar novamente). */
  erro?: boolean
  /** True enquanto recarrega a lista de empresas. */
  carregando?: boolean
  /** Recarrega a lista de empresas do backend. */
  onRecarregar?: () => void
}

/**
 * Seletor de "Empresas Individuais" dos diálogos de criação/edição de usuário
 * (Cadastro → Usuários). Antes, uma falha na carga zerava a lista e o usuário
 * via o falso "Nenhuma empresa cadastrada". Agora: busca por nome/CNPJ,
 * aviso de erro com "Tentar novamente" e nunca engolimos erro como lista vazia.
 */
export function SeletorEmpresasUsuario({
  empresas,
  selecionadas,
  onToggle,
  onSelectTodas,
  onLimpar,
  erro = false,
  carregando = false,
  onRecarregar,
}: SeletorEmpresasUsuarioProps) {
  const [busca, setBusca] = useState('')

  const empresasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return empresas
    return empresas.filter(
      (emp) =>
        (emp.nome_fantasia || '').toLowerCase().includes(termo) ||
        (emp.nome || '').toLowerCase().includes(termo) ||
        (emp.cnpj || '').toLowerCase().includes(termo),
    )
  }, [empresas, busca])

  const selecionarFiltradas = () => {
    const atuais = new Set(selecionadas)
    empresasFiltradas.forEach((e) => atuais.add(e.id))
    onSelectTodas(Array.from(atuais))
  }

  return (
    <div className="space-y-2 bg-blue-50/50 p-3 rounded-lg border border-blue-100">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
          <Building2 className="w-4 h-4 text-blue-600" />
          Empresas Individuais
        </Label>
        <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px] font-bold px-1.5 py-0">
          {selecionadas.length} selecionada(s)
        </Badge>
      </div>
      <p className="text-[11px] text-blue-700/80">
        Selecione uma ou mais empresas às quais este usuário terá acesso.
      </p>

      <Input
        type="text"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar empresa por nome ou CNPJ..."
        aria-label="Buscar empresa por nome ou CNPJ"
        className="h-8 text-xs bg-white border-blue-200"
      />

      <div className="flex items-center gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={selecionarFiltradas}
          disabled={empresasFiltradas.length === 0}
          className="h-6 text-[10px] px-2 bg-white hover:bg-blue-50 text-blue-700 border-blue-200"
        >
          Marcar todas ({empresasFiltradas.length})
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLimpar}
          disabled={selecionadas.length === 0}
          className="h-6 text-[10px] px-2 bg-white hover:bg-slate-100 text-slate-600 border-slate-200"
        >
          Desmarcar todas
        </Button>
      </div>

      <div className="max-h-44 overflow-y-auto space-y-1 bg-white p-2 rounded border border-blue-100">
        {erro ? (
          <div className="flex flex-col items-center gap-2 p-3 text-center">
            <AlertTriangle className="w-5 h-5 text-amber-500" aria-hidden="true" />
            <p className="text-xs text-amber-700">Não foi possível carregar a lista de empresas.</p>
            {onRecarregar && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRecarregar}
                disabled={carregando}
                className="h-7 text-[11px] px-3 gap-1.5"
              >
                <RefreshCw
                  className={`w-3 h-3 ${carregando ? 'animate-spin motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                Tentar novamente
              </Button>
            )}
          </div>
        ) : empresasFiltradas.length === 0 ? (
          <p className="text-xs text-slate-400 italic p-2 text-center">
            {empresas.length === 0
              ? 'Nenhuma empresa cadastrada'
              : 'Nenhuma empresa encontrada para a busca'}
          </p>
        ) : (
          empresasFiltradas.map((emp) => {
            const isSelected = selecionadas.includes(emp.id)
            return (
              <label
                key={emp.id}
                className={`flex items-start gap-2.5 p-1.5 rounded cursor-pointer transition-colors text-xs ${
                  isSelected
                    ? 'bg-blue-50/80 text-blue-950 font-medium'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onToggle(emp.id)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-3.5 w-3.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{emp.nome_fantasia || emp.nome}</div>
                  <div className="text-[10px] text-slate-400 font-mono truncate">{emp.cnpj}</div>
                </div>
              </label>
            )
          })
        )}
      </div>
    </div>
  )
}
