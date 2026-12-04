import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * Base compartilhada dos blocos de resumo executivo da Tela Apresentação
 * (usada por SecoesResumoExecutivo e SecoesResumoOperacional).
 */

export function CabecalhoSecao({
  ordem,
  titulo,
  icone: Icone,
  destaque,
}: {
  ordem: string
  titulo: string
  icone: React.ElementType
  destaque: string
}) {
  return (
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-foreground">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Icone className="h-4 w-4" />
          </span>
          {ordem} — {titulo}
        </CardTitle>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 transition-colors group-hover:text-emerald-800 dark:text-emerald-300 dark:group-hover:text-emerald-200">
            Ver detalhes
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
          <Badge variant="outline" className="bg-muted/40 text-[10px] font-semibold">
            {destaque}
          </Badge>
        </div>
      </div>
    </CardHeader>
  )
}

// Envolve o card do resumo num link real (acessível por teclado) para a tela completa.
// A empresa/ano vêm do filtro global (FilterContext), padrão das navegações do app.
export function CardClicavel({
  to,
  rotulo,
  habilitado = true,
  children,
}: {
  to: string
  rotulo: string
  habilitado?: boolean
  children: React.ReactNode
}) {
  if (!habilitado) return <>{children}</>
  return (
    <Link
      to={to}
      aria-label={rotulo}
      className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
    >
      {children}
    </Link>
  )
}

// Drill-down do gráfico de um resumo: navega para a tela completa com o
// parâmetro do elemento clicado, sem disparar o clique do card (Link pai).
// Empresa/ano vêm do filtro global (FilterContext), padrão das navegações do app.
export type EventoDrillDown = { stopPropagation?: () => void; preventDefault?: () => void }

export function useDrillDown() {
  const navigate = useNavigate()
  return (to: string, evento?: EventoDrillDown) => {
    evento?.stopPropagation?.()
    evento?.preventDefault?.()
    navigate(to)
  }
}

export function AvisoSemDados({ mensagem }: { mensagem: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <span>{mensagem}</span>
    </div>
  )
}
