import { useEffect, useState } from 'react'
import type { KeyboardEvent, FocusEvent } from 'react'
import { Input } from '@/components/ui/input'
import { formatarDigitosComoMoeda, formatarMoedaBrl, parseNumeroBrl } from '@/lib/inputValorBrl'

/**
 * Input de valores monetários com experiência de digitação em moeda real (BRL):
 *
 * - Enquanto o usuário digita, o campo mostra "R$ 1.234,56" em tempo real:
 *   cada dígito entra como centavo (padrão dos gateways de pagamento),
 *   sempre com ponto de milhar e vírgula decimal.
 * - Colar "1234,56", "1.234,56" ou "R$ 1.234,56" funciona igual.
 * - `onValueChange(number | undefined)` — o estado da tela continua numérico,
 *   igual ao contrato anterior, então nenhuma fórmula muda de comportamento.
 * - Números negativos: digite o sinal "-" antes ou depois dos dígitos.
 *
 * Sem persistência a cada tecla: o valor só sobe para o estado da tela (que só
 * grava no backend no submit do formulário). O parse é sempre numérico —
 * nunca texto — então o risco antigo de campo guardando texto e multiplicando
 * por 100 ao salvar não existe aqui.
 */

interface InputValorBrlProps extends Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> {
  /** Valor numérico atual (undefined = vazio). */
  value?: number | null
  /** Chamado com o número parseado, ou undefined quando o campo fica vazio. */
  onValueChange?: (valor: number | undefined) => void
}

export function InputValorBrl({
  value,
  onValueChange,
  onBlur,
  onKeyDown,
  ...props
}: InputValorBrlProps) {
  // Texto formatado exibido no campo (sempre "R$ 1.234,56" quando há valor).
  const [texto, setTexto] = useState<string>(() =>
    value != null && value !== 0 ? formatarMoedaBrl(value) : '',
  )

  // Quando o valor muda por fora (ex.: troca de mês/registro no modal),
  // sincroniza o texto formatado — mas não atrapalha a digitação.
  useEffect(() => {
    setTexto((anterior) => {
      const parseado = parseNumeroBrl(anterior)
      const igual =
        (value == null && (anterior === '' || parseado === undefined)) ||
        (value != null && parseado !== undefined && Math.abs(parseado - value) < 1e-9)
      return igual ? anterior : value != null && value !== 0 ? formatarMoedaBrl(value) : ''
    })
  }, [value])

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    const num = parseNumeroBrl(texto)
    if (num === undefined || num === 0) {
      setTexto('')
      onValueChange?.(undefined)
    } else {
      setTexto(formatarMoedaBrl(num))
      onValueChange?.(num)
    }
    onBlur?.(e)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e)
  }

  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      value={texto}
      placeholder="R$ 0,00"
      onChange={(e) => {
        const bruto = e.target.value
        // Aceita o que vier da digitação/colagem com prefixo R$ e separadores.
        if (!/^-?[\d.,\sR$]*$/.test(bruto)) return
        const formatado = formatarDigitosComoMoeda(bruto)
        setTexto(formatado)
        onValueChange?.(formatado === '' ? undefined : parseNumeroBrl(formatado))
      }}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  )
}

export default InputValorBrl
