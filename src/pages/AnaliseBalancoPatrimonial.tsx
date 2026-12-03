import { useState, useEffect, useMemo, useCallback } from 'react'
import { useFilter } from '@/contexts/FilterContext'
import { useRealtimeDebounced } from '@/hooks/use-realtime'
import { balancosService, dreService } from '@/services/financeService'
import {
  consolidarBalancoAnual,
  consolidarDreAnual,
  calcularIndicadores,
} from '@/lib/financeCalculations'
import type { BalancoRecord, DreRecord } from '@/types/finance'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Scale } from 'lucide-react'
import SecaoProjecaoBalancoFuturo from '@/components/SecaoProjecaoBalancoFuturo'

type StatusSemaforo = 'verde' | 'ambar' | 'vermelho' | 'neutro'

interface Indicador {
  id: string
  nome: string
  sigla: string
  valor: number | null
  unidade: '' | '%' | 'x'
  formula: string
  descricao: string
  faixas: { verde: string; ambar: string; vermelha: string }
  status: StatusSemaforo
  interpretacao: Record<Exclude<StatusSemaforo, 'neutro'>, string>
}

const SEM_DADOS =
  'Sem dados suficientes para o cálculo neste exercício. Importe o Balanço e a DRE do período para visualizar esta análise.'

function statusFaixas(
  valor: number | null,
  maiorMelhor: boolean,
  limiarVerde: number,
  limiarAmbar: number,
): StatusSemaforo {
  if (valor === null || !Number.isFinite(valor)) return 'neutro'
  if (maiorMelhor) {
    if (valor >= limiarVerde) return 'verde'
    if (valor >= limiarAmbar) return 'ambar'
    return 'vermelho'
  }
  if (valor <= limiarVerde) return 'verde'
  if (valor <= limiarAmbar) return 'ambar'
  return 'vermelho'
}

function badgeCor(status: StatusSemaforo): string {
  switch (status) {
    case 'verde':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300/40'
    case 'ambar':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300/40'
    case 'vermelho':
      return 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-300/40'
    default:
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-300/40'
  }
}

function textoStatus(status: StatusSemaforo): string {
  switch (status) {
    case 'verde':
      return 'Saudável'
    case 'ambar':
      return 'Atenção'
    case 'vermelho':
      return 'Crítico'
    default:
      return 'Sem dados'
  }
}

function formatarValor(valor: number | null, unidade: '' | '%' | 'x'): string {
  if (valor === null || !Number.isFinite(valor)) return '—'
  const num = valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  if (unidade === '%') return `${num}%`
  if (unidade === 'x') return `${num}x`
  return num
}

export default function AnaliseBalancoPatrimonial() {
  const { selectedEmpresaId, selectedEmpresa, selectedAno } = useFilter()

  const [loading, setLoading] = useState(true)
  const [balancos, setBalancos] = useState<BalancoRecord[]>([])
  const [dres, setDres] = useState<DreRecord[]>([])

  const anoAtivo = selectedAno || new Date().getFullYear()

  // A rota /gerencial/analise-balanco NÃO tem :id: a empresa ativa vem do
  // FilterContext (padrão das telas gerenciais), nunca de useParams.
  const empresaIdAlvo =
    selectedEmpresaId && !selectedEmpresaId.startsWith('grupo-') ? selectedEmpresaId : null

  const nomeEntidade = selectedEmpresa?.nome || selectedEmpresa?.nome_fantasia || 'Empresa'

  const carregar = useCallback(async () => {
    if (!empresaIdAlvo) {
      setBalancos([])
      setDres([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [bList, dList] = await Promise.all([
        balancosService.getByEmpresa(empresaIdAlvo).catch(() => [] as BalancoRecord[]),
        dreService.getByEmpresa(empresaIdAlvo).catch(() => [] as DreRecord[]),
      ])
      setBalancos(bList)
      setDres(dList)
    } finally {
      setLoading(false)
    }
  }, [empresaIdAlvo])

  useEffect(() => {
    carregar()
  }, [carregar])

  useRealtimeDebounced(['balancos', 'dre'], () => {
    carregar()
  })

  const balanco = useMemo(() => consolidarBalancoAnual(balancos, anoAtivo), [balancos, anoAtivo])
  const dre = useMemo(() => consolidarDreAnual(dres, anoAtivo), [dres, anoAtivo])
  const indicadoresCalc = useMemo(() => calcularIndicadores(balanco, dre), [balanco, dre])

  const indicadores: Indicador[] = useMemo(
    () => [
      {
        id: 'liquidezCorrente',
        nome: 'Liquidez Corrente',
        sigla: 'LC',
        valor: indicadoresCalc.liquidezCorrente,
        unidade: '',
        formula: 'AC ÷ PC',
        descricao: 'Capacidade de pagar dívidas de curto prazo com o ativo circulante.',
        faixas: { verde: '≥ 1,50', ambar: '1,00 a 1,50', vermelha: '< 1,00' },
        status: statusFaixas(indicadoresCalc.liquidezCorrente, true, 1.5, 1.0),
        interpretacao: {
          verde:
            'A empresa cobre suas obrigações de curto prazo com folga usando o ativo circulante — capital de giro confortável.',
          ambar:
            'A capacidade de pagamento de curto prazo está no limite: qualquer choque de caixa pode pressionar o capital de giro.',
          vermelho:
            'O ativo circulante não cobre o passivo circulante — risco de descapitalização e necessidade de renegociar prazos.',
        },
      },
      {
        id: 'liquidezSeca',
        nome: 'Liquidez Seca',
        sigla: 'LS',
        valor: indicadoresCalc.liquidezSeca,
        unidade: '',
        formula: '(AC − Estoques) ÷ PC',
        descricao: 'Liquidez sem depender da venda de estoques.',
        faixas: { verde: '≥ 1,00', ambar: '0,80 a 1,00', vermelha: '< 0,80' },
        status: statusFaixas(indicadoresCalc.liquidezSeca, true, 1.0, 0.8),
        interpretacao: {
          verde:
            'Mesmo sem depender de estoques, a empresa honra os compromissos de curto prazo com segurança.',
          ambar:
            'Excluindo estoques, a folga de pagamento fica apertada — monitore o giro de contas a receber e o caixa.',
          vermelho:
            'Sem contar os estoques, o caixa e os recebíveis não cobrem as dívidas de curto prazo — situação crítica de liquidez.',
        },
      },
      {
        id: 'liquidezImediata',
        nome: 'Liquidez Imediata',
        sigla: 'LI',
        valor: indicadoresCalc.liquidezImediata,
        unidade: '',
        formula: 'Disponível ÷ PC',
        descricao: 'Cobertura das dívidas de curto prazo apenas com caixa e aplicações.',
        faixas: { verde: '≥ 0,50', ambar: '0,20 a 0,50', vermelha: '< 0,20' },
        status: statusFaixas(indicadoresCalc.liquidezImediata, true, 0.5, 0.2),
        interpretacao: {
          verde:
            'O disponível (caixa e aplicações) sozinho cobre as obrigações imediatas — posição de caixa muito confortável.',
          ambar:
            'O disponível cobre parte relevante das obrigações imediatas, mas há dependência de recebimentos em dia.',
          vermelho:
            'O caixa disponível é insuficiente para compromissos imediatos — dependência total de recebimentos e renegociações.',
        },
      },
      {
        id: 'liquidezGeral',
        nome: 'Liquidez Geral',
        sigla: 'LG',
        valor: indicadoresCalc.liquidezGeral,
        unidade: '',
        formula: '(AC + RLP) ÷ (PC + PNC)',
        descricao: 'Cobertura de toda a dívida considerando direitos de longo prazo.',
        faixas: { verde: '≥ 1,50', ambar: '1,00 a 1,50', vermelha: '< 1,00' },
        status: statusFaixas(indicadoresCalc.liquidezGeral, true, 1.5, 1.0),
        interpretacao: {
          verde:
            'Somando direitos de curto e longo prazo, a empresa cobre todas as obrigações com folga.',
          ambar:
            'A cobertura total das dívidas (curto + longo prazo) está no limite — avalie o perfil de vencimentos.',
          vermelho:
            'Mesmo com o longo prazo somado, as obrigações superam os direitos — alavancagem elevada.',
        },
      },
      {
        id: 'endividamentoGeral',
        nome: 'Endividamento Geral',
        sigla: 'EG',
        valor: indicadoresCalc.endividamentoGeral,
        unidade: '%',
        formula: '(PC + PNC) ÷ Ativo Total',
        descricao: 'Parcela do ativo financiada por capital de terceiros.',
        faixas: { verde: '≤ 40%', ambar: '40% a 60%', vermelha: '> 60%' },
        status: statusFaixas(indicadoresCalc.endividamentoGeral, false, 40, 60),
        interpretacao: {
          verde: 'Baixa dependência de capital de terceiros no financiamento total da empresa.',
          ambar:
            'Parcela relevante do ativo é financiada por terceiros — acompanhe o custo das dívidas.',
          vermelho:
            'A maior parte do ativo é financiada por capital de terceiros — alavancagem elevada e risco financeiro alto.',
        },
      },
      {
        id: 'composicaoEndividamento',
        nome: 'Endividamento de Curto Prazo',
        sigla: 'ECP',
        valor: indicadoresCalc.composicaoEndividamento,
        unidade: '%',
        formula: 'PC ÷ Passivo Total',
        descricao: 'Concentração da dívida no curto prazo sobre o passivo total.',
        faixas: { verde: '≤ 30%', ambar: '30% a 50%', vermelha: '> 50%' },
        status: statusFaixas(indicadoresCalc.composicaoEndividamento, false, 30, 50),
        interpretacao: {
          verde:
            'A dívida concentrada no curto prazo é pequena diante do passivo total — perfil de vencimentos saudável.',
          ambar:
            'Parte expressiva das dívidas vence no curto prazo — renegocie prazos para aliviar o caixa.',
          vermelho:
            'A maior parte da dívida vence no curto prazo — pressão imediata sobre o caixa da operação.',
        },
      },
      {
        id: 'margemLiquida',
        nome: 'Margem Líquida',
        sigla: 'ML',
        valor: indicadoresCalc.margemLiquida,
        unidade: '%',
        formula: 'Lucro Líquido ÷ Receita Líquida',
        descricao: 'Quanto sobra de lucro para cada R$ 1,00 de receita.',
        faixas: { verde: '≥ 10%', ambar: '4% a 10%', vermelha: '< 4%' },
        status: statusFaixas(indicadoresCalc.margemLiquida, true, 10, 4),
        interpretacao: {
          verde: 'A operação converte uma fatia saudável da receita em lucro líquido.',
          ambar:
            'A margem está modesta: revise despesas fixas, custos e carga tributária para ganhar resultado.',
          vermelho:
            'A empresa retém muito pouco da receita como lucro — revisar precificação, custos e estrutura é urgente.',
        },
      },
      {
        id: 'roa',
        nome: 'Retorno sobre o Ativo',
        sigla: 'ROA',
        valor: indicadoresCalc.roa,
        unidade: '%',
        formula: 'Lucro Líquido ÷ Ativo Total',
        descricao: 'Eficiência do ativo total em gerar lucro.',
        faixas: { verde: '≥ 5%', ambar: '2% a 5%', vermelha: '< 2%' },
        status: statusFaixas(indicadoresCalc.roa, true, 5, 2),
        interpretacao: {
          verde:
            'Os ativos geram lucro com boa eficiência — boa utilização dos recursos da empresa.',
          ambar:
            'O retorno sobre os ativos está intermediário: existe ativo ocioso que poderia render mais.',
          vermelho:
            'Os ativos geram pouco lucro — excesso de investimento improdutivo diante do resultado.',
        },
      },
      {
        id: 'roe',
        nome: 'Retorno sobre o Patrimônio Líquido',
        sigla: 'ROE',
        valor: indicadoresCalc.roe,
        unidade: '%',
        formula: 'Lucro Líquido ÷ PL',
        descricao: 'Rentabilidade do capital próprio investido pelos sócios.',
        faixas: { verde: '≥ 15%', ambar: '8% a 15%', vermelha: '< 8%' },
        status: statusFaixas(indicadoresCalc.roe, true, 15, 8),
        interpretacao: {
          verde:
            'O capital próprio dos sócios rende bem — retorno atrativo sobre o patrimônio investido.',
          ambar:
            'O retorno sobre o patrimônio líquido é modesto — avalie reinvestimento, distribuição e margem.',
          vermelho:
            'O retorno sobre o capital dos sócios está fraco — o negócio remunera o capital abaixo do esperado.',
        },
      },
    ],
    [indicadoresCalc],
  )

  return (
    <div className="space-y-6 pb-8">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-sky-500/25 to-blue-600/20 border border-sky-400/40 flex items-center justify-center text-sky-600 dark:text-sky-300 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B1F3A] dark:text-slate-100">
              Análise do Balanço Patrimonial
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              9 indicadores de liquidez, endividamento e rentabilidade sobre o balanço do exercício
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="text-[11px] font-semibold bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
          >
            {nomeEntidade}
          </Badge>
          <Badge
            variant="outline"
            className="text-[11px] font-semibold bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
          >
            Exercício {anoAtivo}
          </Badge>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : !balanco || !dre ? (
        <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs">
          <CardContent className="py-16 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <Scale className="w-7 h-7 text-slate-400" />
            </div>
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
              Nenhum balanço ou DRE registrado para {nomeEntidade} no exercício {anoAtivo}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
              Importe o Balanço Patrimonial e a DRE em Lançamentos → Balanço &amp; DRE Mensal para
              que os 9 indicadores sejam apurados automaticamente sobre os dados reais da empresa.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {indicadores.map((ind) => (
              <Card
                key={ind.id}
                className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-md transition-shadow flex flex-col"
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300 px-1.5 py-0.5 rounded border border-blue-100 dark:border-blue-900">
                          {ind.sigla}
                        </span>
                        <CardTitle className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                          {ind.nome}
                        </CardTitle>
                      </div>
                      <CardDescription className="text-[11px] mt-1 leading-snug">
                        {ind.descricao}
                      </CardDescription>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeCor(ind.status)}`}
                    >
                      {textoStatus(ind.status)}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-end justify-between gap-3 p-3 rounded-xl bg-gradient-to-r from-slate-50 to-blue-50/40 dark:from-slate-800/60 dark:to-blue-950/30 border border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 block">
                        Valor Apurado
                      </span>
                      <span className="text-2xl font-extrabold tracking-tight text-[#0B1F3A] dark:text-slate-100 tabular-nums">
                        {formatarValor(ind.valor, ind.unidade)}
                      </span>
                    </div>
                    <code className="text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                      {ind.formula}
                    </code>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                    {ind.status === 'neutro' ? SEM_DADOS : ind.interpretacao[ind.status]}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                    <span className={`px-2 py-0.5 rounded-full border ${badgeCor('verde')}`}>
                      {ind.faixas.verde}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border ${badgeCor('ambar')}`}>
                      {ind.faixas.ambar}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border ${badgeCor('vermelho')}`}>
                      {ind.faixas.vermelha}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <SecaoProjecaoBalancoFuturo
            balancos={balancos}
            dres={dres}
            anoAtivo={anoAtivo}
            nomeEntidade={nomeEntidade}
          />
        </>
      )}
    </div>
  )
}
