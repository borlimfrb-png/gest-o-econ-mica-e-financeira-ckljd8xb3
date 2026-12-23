/**
 * Gráfico de evolução do saldo da conta bancária selecionada (Controle
 * Bancário): barras de entradas e saídas mensais + linha do saldo acumulado.
 * ComposedChart do recharts, padrão dos demais gráficos do projeto.
 */
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatarMoedaBrl } from '@/lib/inputValorBrl'
import type { MovimentoBancarioRecord } from '@/services/controleBancarioService'

interface Props {
  movimentos: MovimentoBancarioRecord[]
  contaId: string
  saldoInicial: number
  altura?: number
}

export function GraficoMovimentosBancarios({
  movimentos,
  contaId,
  saldoInicial,
  altura = 280,
}: Props) {
  const dados = (() => {
    const porMes = new Map<string, { entradas: number; saidas: number }>()
    const corrente = { saldo: saldoInicial }
    const meses: { mes: string; entradas: number; saidas: number; saldo: number }[] = []

    const movimentosConta = movimentos
      .filter((m) => m.conta_bancaria === contaId)
      .sort((a, b) => (a.data || '').localeCompare(b.data || ''))

    for (const m of movimentosConta) {
      const mes = (m.data || '').slice(0, 7)
      if (!mes) continue
      if (!porMes.has(mes)) porMes.set(mes, { entradas: 0, saidas: 0 })
      const acc = porMes.get(mes)!
      const valor = Number(m.valor) || 0
      const ehEntradaTransferencia =
        m.tipo === 'transferencia' && (m.transferencia_id || '').startsWith('e|')
      if (m.tipo === 'deposito' || ehEntradaTransferencia) {
        acc.entradas += valor
      } else {
        acc.saidas += valor
      }
    }

    for (const [mes, acc] of porMes) {
      corrente.saldo += acc.entradas - acc.saidas
      meses.push({ mes, entradas: acc.entradas, saidas: acc.saidas, saldo: corrente.saldo })
    }
    return meses
  })()

  if (dados.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground"
        style={{ height: altura }}
      >
        Sem movimentos na conta selecionada no período.
      </div>
    )
  }

  return (
    <div style={{ width: '100%', height: altura }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="mes" fontSize={11} tickLine={false} />
          <YAxis
            fontSize={11}
            tickLine={false}
            tickFormatter={(v: number) =>
              Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
            }
          />
          <Tooltip
            formatter={(value: number | string, nome: string) => [
              formatarMoedaBrl(Number(value)),
              nome === 'entradas' ? 'Entradas' : nome === 'saidas' ? 'Saídas' : 'Saldo',
            ]}
          />
          <Legend
            formatter={(valor: string) =>
              valor === 'entradas' ? 'Entradas' : valor === 'saidas' ? 'Saídas' : 'Saldo acumulado'
            }
          />
          <Bar dataKey="entradas" fill="#10b981" name="entradas" radius={[2, 2, 0, 0]} />
          <Bar dataKey="saidas" fill="#ef4444" name="saidas" radius={[2, 2, 0, 0]} />
          <Line
            type="monotone"
            dataKey="saldo"
            name="saldo"
            stroke="#3b82f6"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
