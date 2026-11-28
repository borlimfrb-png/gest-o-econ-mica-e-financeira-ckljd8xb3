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
import type { TipoMetaGeral } from '@/types/finance'
import { formatBrl } from '@/lib/analiseGeralCalculo'
import { parseNumeroBrl } from '@/lib/inputValorBrl'

/**
 * Card de Meta da Análise Geral (Lucro, Faturamento ou Fluxo de Caixa):
 * define/edita a meta do ano na coleção `metas_lucro` (serviço
 * metasLucroService, campo `tipo`) e mostra o comparativo Realizado × Meta
 * com % de atingimento e barra de progresso. Sem meta definida, apresenta
 * o estado honesto "Definir meta" (nunca zero enganoso).
 */

const ROTULOS: Record<
  TipoMetaGeral,
  { titulo: string; descricao: string; labelCampo: string; labelAria: string }
> = {
  lucro: {
    titulo: 'Meta de Lucro',
    descricao: 'Lucro líquido desejado para o exercício',
    labelCampo: 'Valor da meta de lucro (R$)',
    labelAria: 'Meta de lucro',
  },
  faturamento: {
    titulo: 'Meta de Faturamento',
    descricao: 'Faturamento (receita bruta) desejado para o exercício',
    labelCampo: 'Valor da meta de faturamento (R$)',
    labelAria: 'Meta de faturamento',
  },
  fluxo: {
    titulo: 'Meta de Fluxo de Caixa',
    descricao: 'Fluxo de caixa (DRE) desejado para o exercício',
    labelCampo: 'Valor da meta de fluxo de caixa (R$)',
    labelAria: 'Meta de fluxo de caixa',
  },
}

interface CardMetaFinanceiraProps {
  empresaId: string | null
  ano: number
  tipo: TipoMetaGeral
  /** Realizado do exercício (mesmos cálculos da Análise Geral); null = sem dados. */
  realizado: number | null
  /** Meta vigente (carregada pela tela); null = sem meta definida. */
  meta: number | null
  onMetaChange: (meta: number | null) => void
  disabled?: boolean
}

export function CardMetaFinanceira({
  empresaId,
  ano,
  tipo,
  realizado,
  meta,
  onMetaChange,
  disabled,
}: CardMetaFinanceiraProps) {
  const rotulos = ROTULOS[tipo]
  const [editando, setEditando] = useState(false)
  const [valorTexto, setValorTexto] = useState<string>('')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()

  const temMeta = meta !== null && Number.isFinite(meta) && meta > 0
  const atingimento = temMeta && realizado !== null ? (realizado / meta) * 100 : null
  const lacuna = temMeta && realizado !== null ? realizado - meta : null
  const progresso = atingimento !== null ? Math.max(0, Math.min(100, atingimento)) : 0

  // Sai do modo edição ao trocar empresa/ano/meta (a tela recarrega os valores).
  useEffect(() => {
    setEditando(false)
  }, [empresaId, ano, tipo, meta])

  const iniciarEdicao = () => {
    setValorTexto(temMeta ? String(meta) : '')
    setEditando(true)
  }

  const salvar = async () => {
    if (!empresaId || salvando) return
    const texto = valorTexto.trim()
    setEditando(false)
    if (texto === '') return
    const parseado = parseNumeroBrl(texto)
    if (parseado === undefined || !Number.isFinite(parseado) || parseado <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Digite um valor maior que zero para a meta.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      // Upsert na coleção metas_lucro (chave única empresa+ano+tipo).
      const salva = await metasLucroService.salvar({
        empresa: empresaId,
        ano,
        valor: parseado,
        tipo,
      })
      onMetaChange(salva ? salva.valor : null)
      toast({
        title: `${rotulos.titulo} salva`,
        description: `Meta do exercício ${ano}: ${formatBrl(salva.valor)}`,
      })
    } catch (err) {
      console.error(`Erro ao salvar meta (${tipo}):`, err)
      toast({
        title: 'Erro ao salvar meta',
        description: `Não foi possível salvar a ${rotulos.titulo.toLowerCase()}. Tente novamente.`,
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
          {rotulos.titulo}
        </CardTitle>
        <p className="text-xs text-muted-foreground">{rotulos.descricao}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {editando ? (
          <div className="space-y-2">
            <Label htmlFor={`meta-${tipo}-valor`}>{rotulos.labelCampo}</Label>
            <div className="flex items-center gap-2">
              <InputValorBrl
                id={`meta-${tipo}-valor`}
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
                aria-label={`${rotulos.labelAria} em reais`}
              />
              <Button
                type="button"
                size="icon"
                aria-label={`Salvar ${rotulos.labelAria.toLowerCase()}`}
                onClick={() => void salvar()}
                disabled={disabled || salvando}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label={`Cancelar edição da ${rotulos.labelAria.toLowerCase()}`}
                onClick={() => setEditando(false)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Digite o valor da meta e confirme para salvar.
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

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Realizado: <strong className="tabular-nums">{formatBrl(realizado)}</strong>
                </span>
                <span className={cn('font-semibold tabular-nums', corAtingimento)}>
                  {atingimento === null
                    ? '—'
                    : `${atingimento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de atingimento`}
                </span>
              </div>
              {temMeta && (
                <>
                  <Progress
                    value={progresso}
                    aria-label={`Percentual de atingimento da ${rotulos.labelAria.toLowerCase()}`}
                  />
                  <p className="text-xs text-muted-foreground">
                    {lacuna === null
                      ? '—'
                      : lacuna >= 0
                        ? `Superávit de ${formatBrl(lacuna)} sobre a meta.`
                        : `Faltam ${formatBrl(Math.abs(lacuna))} para alcançar a meta.`}
                  </p>
                </>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default CardMetaFinanceira
