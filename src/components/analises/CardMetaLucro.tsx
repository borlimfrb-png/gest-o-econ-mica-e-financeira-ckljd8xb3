import { useEffect, useState } from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { InputValorBrl } from '@/components/ui/input-valor-brl'
import { Progress } from '@/components/ui/progress'
import { Label } from '@/components/ui/label'
import { Target, Pencil, Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { metasLucroService } from '@/services/metasLucroService'
import { formatBrl } from '@/lib/analiseGeralCalculo'
import { parseNumeroBrl } from '@/lib/inputValorBrl'

/**
 * Card de Meta de Lucro da Análise Geral: define/edita a meta do ano na
 * coleção `metas_lucro` (serviço metasLucroService) e mostra o comparativo
 * Realizado × Meta com % de atingimento e barra de progresso.
 * Sem meta definida, apresenta o estado honesto "Definir meta".
 */

interface CardMetaLucroProps {
  empresaId: string | null
  ano: number
  /** Lucro realizado do exercício (null = sem dados). */
  lucro: number | null
  margemLucroPct?: number | null
  /** Meta atual; null/undefined = sem meta definida. */
  meta: number | null
  onMetaChange: (meta: number | null) => void
  disabled?: boolean
}

export function CardMetaLucro({
  empresaId,
  ano,
  lucro,
  meta,
  onMetaChange,
  disabled,
}: CardMetaLucroProps) {
  const [editando, setEditando] = useState(false)
  const [valorTexto, setValorTexto] = useState<string>('')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    setEditando(false)
  }, [empresaId, ano])

  const temMeta = meta !== null && meta > 0
  const atingimento = temMeta && lucro !== null ? (lucro / meta) * 100 : null
  const lacuna = temMeta && lucro !== null ? lucro - meta : null
  const progresso = atingimento !== null ? Math.max(0, Math.min(100, atingimento)) : 0

  const iniciarEdicao = () => {
    setValorTexto(temMeta ? String(meta) : '')
    setEditando(true)
  }

  const salvar = async () => {
    if (!empresaId || salvando) return
    const texto = valorTexto.trim()
    if (texto === '') {
      setEditando(false)
      return
    }
    const parseado = parseNumeroBrl(texto)
    if (parseado === undefined || !Number.isFinite(parseado)) {
      setEditando(false)
      return
    }
    setSalvando(true)
    try {
      // Upsert na coleção metas_lucro; 0/negativo remove a meta do ano.
      const salva = await metasLucroService.salvar({
        empresa: empresaId,
        ano,
        valor: parseado,
      })
      onMetaChange(salva ? salva.valor : null)
      setEditando(false)
      toast({
        title: salva ? 'Meta de lucro salva' : 'Meta de lucro removida',
        description: salva
          ? `Meta do exercício ${ano}: ${formatBrl(salva.valor)}`
          : `A meta do exercício ${ano} foi removida.`,
      })
    } catch (err) {
      console.error('Erro ao salvar meta de lucro:', err)
      toast({
        title: 'Erro ao salvar meta',
        description: 'Não foi possível salvar a meta de lucro. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const corAtingimento =
    atingimento === null
      ? 'text-muted-foreground'
      : atingimento >= 100
        ? 'text-emerald-700'
        : atingimento >= 75
          ? 'text-amber-700'
          : 'text-red-700'

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="h-5 w-5" aria-hidden="true" />
          Meta de Lucro {ano}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {editando ? (
          <div className="space-y-2">
            <Label htmlFor="meta-lucro-valor">Valor da meta (R$)</Label>
            <div className="flex items-center gap-2">
              <InputValorBrl
                id="meta-lucro-valor"
                value={
                  valorTexto === ''
                    ? undefined
                    : Number(
                        valorTexto
                          .replace(/\./g, '')
                          .replace(',', '.')
                          .replace(/[^\d.-]/g, ''),
                      )
                }
                onValueChange={(v) => setValorTexto(v !== undefined ? String(v) : '')}
                placeholder="0,00"
                disabled={disabled || salvando}
                autoComplete="off"
                aria-label={`Meta de lucro do exercício ${ano} em reais`}
              />
              <Button
                type="button"
                size="icon"
                aria-label="Salvar meta de lucro"
                onClick={salvar}
                disabled={disabled || salvando}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Cancelar edição da meta de lucro"
                onClick={() => setEditando(false)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Deixe o campo vazio e salve para remover a meta do exercício {ano}.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {temMeta ? 'Meta definida' : 'Sem meta definida'}
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums">
                  {temMeta ? formatBrl(meta) : '—'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={iniciarEdicao}
                disabled={disabled}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {temMeta ? 'Editar' : 'Definir meta'}
              </Button>
            </div>

            {temMeta && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Realizado: <strong className="tabular-nums">{formatBrl(lucro)}</strong>
                  </span>
                  <span className={cn('font-semibold tabular-nums', corAtingimento)}>
                    {atingimento === null
                      ? '—'
                      : `${atingimento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de atingimento`}
                  </span>
                </div>
                <Progress
                  value={progresso}
                  aria-label="Percentual de atingimento da meta de lucro"
                />
                <p className="text-xs text-muted-foreground">
                  {lacuna === null
                    ? '—'
                    : lacuna >= 0
                      ? `Superávit de ${formatBrl(lacuna)} sobre a meta.`
                      : `Faltam ${formatBrl(Math.abs(lacuna))} para alcançar a meta.`}
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default CardMetaLucro
