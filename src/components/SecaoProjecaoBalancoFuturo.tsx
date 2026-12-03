import { useState, useMemo } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TrendingUp, Info, AlertTriangle } from 'lucide-react'
import {
  projetarBalancoFuturo,
  ROTULOS_COMPONENTES_BALANCO,
  type ChaveComponenteBalanço,
} from '@/lib/projecaoBalancoFuturo'
import { formatBrlMil } from '@/lib/financeCalculations'

const CORES: Record<ChaveComponenteBalanço, string> = {
  ativo_circulante: '#2563eb',
  ativo_nao_circulante: '#0891b2',
  passivo_circulante: '#dc2626',
  passivo_nao_circulante: '#ea580c',
  patrimonio_liquido: '#16a34a',
}

interface Props {
  balancos: import('@/types/finance').BalancoRecord[]
  dres: import('@/types/finance').DreRecord[]
  anoAtivo: number
  nomeEntidade: string
}

function badgeMetodo(metodo: 'cagr' | 'media_simples'): string {
  return metodo === 'cagr' ? 'CAGR (taxa composta)' : 'Média simples de crescimento'
}

export default function SecaoProjecaoBalancoFuturo({
  balancos,
  dres,
  anoAtivo,
  nomeEntidade,
}: Props) {
  const [periodos, setPeriodos] = useState(2)

  const resultado = useMemo(
    () => projetarBalancoFuturo({ balancos, dres, anoReferencia: anoAtivo, periodos }),
    [balancos, dres, anoAtivo, periodos],
  )

  const dadosGrafico = useMemo(() => {
    const historico = resultado.anosHistorico.map((a) => ({
      ano: String(a.ano),
      // série sólida: valores do histórico
      ativo_circulante: a.balanco.ativoCirculante,
      ativo_nao_circulante: a.balanco.ativoNaoCirculante,
      passivo_circulante: a.balanco.passivoCirculante,
      passivo_nao_circulante: a.balanco.passivoNaoCirculante,
      patrimonio_liquido: a.balanco.patrimonioLiquido,
      // série tracejada: nula nos anos históricos (exceto a emenda)
      proj_ativo_circulante: null,
      proj_ativo_nao_circulante: null,
      proj_passivo_circulante: null,
      proj_passivo_nao_circulante: null,
      proj_patrimonio_liquido: null,
    }))
    // ponto de emenda: repete o último ano real para a linha tracejada encostar no histórico
    const emenda =
      historico.length > 0
        ? {
            ano: `${resultado.ultimoAnoHistorico}`,
            ...historico[historico.length - 1],
          }
        : null
    const proj = resultado.anosProjetados.map((a) => ({
      ano: `${a.ano} (proj.)`,
      ativo_circulante: null as number | null,
      ativo_nao_circulante: null as number | null,
      passivo_circulante: null as number | null,
      passivo_nao_circulante: null as number | null,
      patrimonio_liquido: null as number | null,
      proj_ativo_circulante: a.componentes.ativo_circulante,
      proj_ativo_nao_circulante: a.componentes.ativo_nao_circulante,
      proj_passivo_circulante: a.componentes.passivo_circulante,
      proj_passivo_nao_circulante: a.componentes.passivo_nao_circulante,
      proj_patrimonio_liquido: a.componentes.patrimonio_liquido,
    }))
    const linhas = [...historico, ...proj]
    if (emenda) {
      linhas.splice(historico.length, 0, {
        ano: emenda.ano,
        ativo_circulante: emenda.ativo_circulante,
        ativo_nao_circulante: emenda.ativo_nao_circulante,
        passivo_circulante: emenda.passivo_circulante,
        passivo_nao_circulante: emenda.passivo_nao_circulante,
        patrimonio_liquido: emenda.patrimonio_liquido,
        proj_ativo_circulante: emenda.ativo_circulante,
        proj_ativo_nao_circulante: emenda.ativo_nao_circulante,
        proj_passivo_circulante: emenda.passivo_circulante,
        proj_passivo_nao_circulante: emenda.passivo_nao_circulante,
        proj_patrimonio_liquido: emenda.patrimonio_liquido,
      })
    }
    return linhas
  }, [resultado])

  if (!resultado.podeProjetar) {
    return (
      <Card className="bg-white dark:bg-slate-900 border-amber-300/60 dark:border-amber-800/50 shadow-xs">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-600 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div>
              <CardTitle className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                Projeção de Balanço Futuro
              </CardTitle>
              <CardDescription className="text-[11px]">
                Indisponível para {nomeEntidade} — histórico insuficiente
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
            {resultado.motivoInsuficiencia}
          </p>
        </CardContent>
      </Card>
    )
  }

  const ultimaProjeção = resultado.anosProjetados[resultado.anosProjetados.length - 1]

  return (
    <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
      <CardHeader className="pb-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-500/25 to-purple-600/20 border border-violet-400/40 flex items-center justify-center text-violet-600 dark:text-violet-300 shrink-0">
              <TrendingUp className="w-4.5 h-4.5" />
            </div>
            <div>
              <CardTitle className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                Projeção de Balanço Futuro
              </CardTitle>
              <CardDescription className="text-[11px]">
                Tendência das 5 grandes contas e dos indicadores para os próximos exercícios —{' '}
                {nomeEntidade}
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Períodos a projetar:
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3].map((n) => (
                <Button
                  key={n}
                  variant={periodos === n ? 'default' : 'outline'}
                  size="sm"
                  className="h-7 px-3 text-xs"
                  aria-pressed={periodos === n}
                  onClick={() => setPeriodos(n)}
                >
                  {n} {n === 1 ? 'ano' : 'anos'}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Método usado — sempre visível */}
        <div className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
          <Info className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
          <div className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="font-bold text-slate-700 dark:text-slate-200">Método: </span>
            {resultado.descricaoMetodo}
            <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
              Projeção calculada em memória a partir do histórico real cadastrado — não é persistida
              e não substitui o balanço contábil real.
            </div>
          </div>
        </div>

        {/* Gráfico histórico (sólido) + projeção (tracejada) */}
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dadosGrafico} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
              <XAxis dataKey="ano" tick={{ fontSize: 11 }} tickMargin={6} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) => formatBrlMil(v).replace(' mil', '')}
                width={64}
              />
              <Tooltip
                formatter={(value: number | string) => formatBrlMil(Number(value))}
                labelStyle={{ fontSize: 12, fontWeight: 700 }}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {(Object.keys(ROTULOS_COMPONENTES_BALANCO) as ChaveComponenteBalanço[]).map(
                (chave) => (
                  <Line
                    key={chave}
                    type="monotone"
                    dataKey={chave}
                    name={`${ROTULOS_COMPONENTES_BALANCO[chave]} (histórico)`}
                    stroke={CORES[chave]}
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls={false}
                    legendType="none"
                  />
                ),
              )}
              {(Object.keys(ROTULOS_COMPONENTES_BALANCO) as ChaveComponenteBalanço[]).map(
                (chave) => (
                  <Line
                    key={`proj_${chave}`}
                    type="monotone"
                    dataKey={`proj_${chave}`}
                    name={`${ROTULOS_COMPONENTES_BALANCO[chave]} (projeção)`}
                    stroke={CORES[chave]}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={{ r: 2.5, strokeDasharray: '2 2' }}
                    connectNulls
                    legendType="none"
                  />
                ),
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Tabela período a período */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 dark:bg-slate-800/60">
                <TableHead className="text-[11px] font-bold">Componente</TableHead>
                <TableHead className="text-[11px] font-bold text-right">
                  Base {resultado.ultimoAnoHistorico}
                </TableHead>
                {resultado.anosProjetados.map((a) => (
                  <TableHead key={a.ano} className="text-[11px] font-bold text-right">
                    {a.ano} <span className="font-normal text-slate-400">(proj.)</span>
                  </TableHead>
                ))}
                <TableHead className="text-[11px] font-bold text-right">Taxa/a</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resultado.componentes.map((c) => (
                <TableRow key={c.chave}>
                  <TableCell className="text-xs font-semibold text-[#0B1F3A] dark:text-slate-100">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full mr-2"
                      style={{ backgroundColor: CORES[c.chave] }}
                    />
                    {c.rotulo}
                  </TableCell>
                  <TableCell className="text-xs text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatBrlMil(c.baseHistorica)}
                  </TableCell>
                  {c.valores.map((v, i) => (
                    <TableCell
                      key={i}
                      className="text-xs text-right tabular-nums text-slate-700 dark:text-slate-200"
                    >
                      {formatBrlMil(v)}
                    </TableCell>
                  ))}
                  <TableCell className="text-xs text-right tabular-nums font-semibold">
                    {c.taxaMediaAno === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span
                        className={
                          c.taxaMediaAno >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {c.taxaMediaAno >= 0 ? '+' : ''}
                        {c.taxaMediaAno.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Indicadores projetados (mesmos 9 da tela) */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
            Indicadores projetados
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {resultado.anosProjetados.map((a) => (
              <div
                key={a.ano}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-gradient-to-b from-white to-slate-50/60 dark:from-slate-900 dark:to-slate-800/40"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                    {a.ano} (projetado)
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold border-violet-300/60 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40"
                  >
                    Projeção
                  </Badge>
                </div>
                {a.indicadoresDisponiveis ? (
                  <dl className="grid grid-cols-3 gap-1.5 text-[11px]">
                    {(
                      [
                        ['LC', a.indicadores.liquidezCorrente],
                        ['LS', a.indicadores.liquidezSeca],
                        ['LI', a.indicadores.liquidezImediata],
                        ['LG', a.indicadores.liquidezGeral],
                        ['EG', a.indicadores.endividamentoGeral, '%'],
                        ['ECP', a.indicadores.composicaoEndividamento, '%'],
                        ['ML', a.indicadores.margemLiquida, '%'],
                        ['ROA', a.indicadores.roa, '%'],
                        ['ROE', a.indicadores.roe, '%'],
                      ] as [string, number | null, ('' | '%')?][]
                    ).map(([sigla, valor, un]) => (
                      <div
                        key={sigla}
                        className="rounded-lg bg-white dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 px-1.5 py-1"
                      >
                        <dt className="text-[9px] font-bold text-slate-400 uppercase">{sigla}</dt>
                        <dd className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                          {valor === null || !Number.isFinite(valor)
                            ? '—'
                            : un === '%'
                              ? `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
                              : valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Indicadores não calculáveis para este período.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Nota de rodapé */}
        <p className="text-[10px] text-slate-400 dark:text-slate-500">
          Projeções são estimativas estatísticas baseadas exclusivamente no comportamento histórico
          de {nomeEntidade}. Último exercício real: {resultado.ultimoAnoHistorico} · Último período
          projetado: {ultimaProjeção.ano} · {badgeMetodo(resultado.metodo)}.
        </p>
      </CardContent>
    </Card>
  )
}
