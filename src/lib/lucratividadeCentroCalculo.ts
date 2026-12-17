import type { ContaRecord, LancamentoRecord, PlanoContaRecord } from '@/types/finance'
import { obterClassificacaoDreConta } from './dreClassificacaoHeuristica'

/**
 * Motor de cálculo do relatório de LUCRATIVIDADE POR CENTRO DE CUSTO.
 *
 * Reaproveita a mesma classificação da DRE Gerencial (obterClassificacaoDreConta):
 * - Receita: 'Receita' + 'Receita Financeira'
 * - Despesas: 'Despesa Variável' + 'Despesa Fixa' + 'Despesa Financeira'
 * - 'NaoClassificado' NÃO entra na receita nem na despesa: é reportado à parte
 *   (naoClassificadoTotal) para não distorcer o resultado silenciosamente.
 *
 * O vínculo do lançamento ao centro de custo segue o mesmo caminho da DRE
 * (plano_contas = conta + centro), resolvendo expand e fallback pelo mapa de
 * plano_contas. Investimentos seguem o tratamento de quaisquer outros centros:
 * entram pela classificação da conta vinculada no plano de contas.
 */

export interface MesLucratividade {
  chave: string // '2026-01'
  rotulo: string // 'jan/2026'
}

export interface CentroLucratividadeItem {
  id: string
  nome: string
  codigo?: string
  sequencia: number | null
  temCentro: boolean // false = lançamentos sem centro de custo
  receita: number
  despesas: number
  resultado: number
  margem: number | null // % — null quando não há receita
  receitaPorMes: Record<string, number>
  despesasPorMes: Record<string, number>
}

export interface LucratividadeCentroResultado {
  temDados: boolean
  meses: MesLucratividade[]
  centros: CentroLucratividadeItem[]
  totalReceita: number
  totalDespesas: number
  resultado: number
  margemMedia: number | null
  naoClassificadoTotal: number
}

const NOME_MESES_CURTO = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

export function construirMesesLucratividade(ano: number): MesLucratividade[] {
  return NOME_MESES_CURTO.map((nome, i) => ({
    chave: `${ano}-${String(i + 1).padStart(2, '0')}`,
    rotulo: `${nome}/${ano}`,
  }))
}

const CLASSIFICACOES_RECEITA = new Set(['Receita', 'Receita Financeira'])
const CLASSIFICACOES_DESPESA = new Set(['Despesa Variável', 'Despesa Fixa', 'Despesa Financeira'])

interface InfoCentro {
  nome: string
  codigo: string
  sequencia: number | null
}

function compararCentros(a: CentroLucratividadeItem, b: CentroLucratividadeItem): number {
  if (a.temCentro !== b.temCentro) return a.temCentro ? -1 : 1
  const seqA = a.sequencia != null && !isNaN(Number(a.sequencia)) ? Number(a.sequencia) : null
  const seqB = b.sequencia != null && !isNaN(Number(b.sequencia)) ? Number(b.sequencia) : null
  if (seqA !== null && seqB !== null && seqA !== seqB) return seqA - seqB
  if (seqA !== null && seqB === null) return -1
  if (seqA === null && seqB !== null) return 1
  const codA = (a.codigo || '').trim()
  const codB = (b.codigo || '').trim()
  if (codA && codB && codA !== codB)
    return codA.localeCompare(codB, 'pt-BR', { sensitivity: 'base' })
  if (codA && !codB) return -1
  if (!codA && codB) return 1
  return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
}

export function calcularLucratividadeCentro(params: {
  lancamentos: LancamentoRecord[]
  contas: ContaRecord[]
  planoContas?: PlanoContaRecord[]
  centros?: { id: string; nome?: string; codigo?: string; sequencia?: number | null }[]
  ano: number
}): LucratividadeCentroResultado {
  const { lancamentos, contas, planoContas, centros, ano } = params
  const meses = construirMesesLucratividade(ano)
  const chavesValidas = new Set(meses.map((m) => m.chave))

  const contaMap = new Map<string, ContaRecord>()
  for (const c of contas) contaMap.set(c.id, c)

  const planoMap = new Map<string, PlanoContaRecord>()
  if (planoContas) {
    for (const p of planoContas) planoMap.set(p.id, p)
  }

  const centrosMap = new Map<string, InfoCentro>()
  for (const c of centros || []) {
    centrosMap.set(c.id, {
      nome: (c.nome || '').trim(),
      codigo: (c.codigo || '').trim(),
      sequencia: c.sequencia != null && !isNaN(Number(c.sequencia)) ? Number(c.sequencia) : null,
    })
  }

  // mapa: centroId('__sem_centro__' incluído) -> mês -> { receita, despesas }
  const mapaCentros = new Map<
    string,
    {
      info: InfoCentro
      temCentro: boolean
      receitaPorMes: Map<string, number>
      despesasPorMes: Map<string, number>
    }
  >()
  const garantirCentro = (id: string, info: InfoCentro, temCentro: boolean) => {
    let entrada = mapaCentros.get(id)
    if (!entrada) {
      entrada = {
        info,
        temCentro,
        receitaPorMes: new Map(),
        despesasPorMes: new Map(),
      }
      mapaCentros.set(id, entrada)
    } else if (temCentro && !entrada.temCentro) {
      // Lançamento posterior resolveu o nome/da informação do centro
      if (!entrada.info.nome && info.nome) entrada.info = info
      entrada.temCentro = true
    } else if (temCentro && !entrada.info.nome && info.nome) {
      entrada.info = info
    }
    return entrada
  }

  const infoSemCentro: InfoCentro = { nome: 'Sem centro de custo', codigo: '', sequencia: null }
  let naoClassificadoTotal = 0

  for (const lanc of lancamentos) {
    if (lanc.estornado) continue
    if (!lanc.data) continue
    const mesChave = lanc.data.slice(0, 7)
    if (!chavesValidas.has(mesChave)) continue

    // Resolve a conta contábil pelo mesmo caminho da DRE Gerencial
    const expandPlano = lanc.expand?.plano_conta
    const planoDoMapa = lanc.plano_conta ? planoMap.get(lanc.plano_conta) : undefined
    const contaExpandida = expandPlano?.expand?.conta || planoDoMapa?.expand?.conta
    let contaId: string | null =
      contaExpandida?.id || expandPlano?.conta || planoDoMapa?.conta || (lanc as any).conta || null

    if (!contaId && planoContas && planoContas.length > 0 && lanc.plano_conta) {
      const candidato = planoContas.find(
        (p) =>
          p.id === lanc.plano_conta ||
          (p.codigo && p.codigo.trim() === String(lanc.plano_conta).trim()) ||
          (p.codigo_empresa && p.codigo_empresa.trim() === String(lanc.plano_conta).trim()),
      )
      if (candidato) contaId = candidato.expand?.conta?.id || candidato.conta || null
    }

    const conta = contaId ? contaMap.get(contaId) : undefined
    if (conta && conta.nao_exibir_em_nada) continue

    const classificacao = obterClassificacaoDreConta(conta)
    if (classificacao && CLASSIFICACOES_RECEITA.has(classificacao)) {
      // receita
    } else if (classificacao && CLASSIFICACOES_DESPESA.has(classificacao)) {
      // despesa
    } else {
      // NaoClassificado ou conta desconhecida: não entra no resultado
      const valorNC = Math.abs(Number(lanc.valor) || 0)
      naoClassificadoTotal += valorNC
      continue
    }

    // Resolve o centro de custo
    const centroExpand = expandPlano?.expand?.centro || planoDoMapa?.expand?.centro
    const centroIdRaw: string | null =
      centroExpand?.id || expandPlano?.centro || planoDoMapa?.centro || (lanc as any).centro || null

    let entrada
    if (centroIdRaw) {
      const doCadastro = centrosMap.get(centroIdRaw)
      const info: InfoCentro = {
        nome: (centroExpand?.nome || doCadastro?.nome || '').trim(),
        codigo: ((centroExpand as any)?.codigo || doCadastro?.codigo || '').trim(),
        sequencia:
          centroExpand?.sequencia != null && !isNaN(Number(centroExpand.sequencia))
            ? Number(centroExpand.sequencia)
            : (doCadastro?.sequencia ?? null),
      }
      entrada = garantirCentro(centroIdRaw, info, true)
    } else {
      entrada = garantirCentro('__sem_centro__', infoSemCentro, false)
    }

    const valor = Number(lanc.valor) || 0
    if (classificacao && CLASSIFICACOES_RECEITA.has(classificacao)) {
      entrada.receitaPorMes.set(mesChave, (entrada.receitaPorMes.get(mesChave) || 0) + valor)
    } else {
      entrada.despesasPorMes.set(mesChave, (entrada.despesasPorMes.get(mesChave) || 0) + valor)
    }
  }

  const itens: CentroLucratividadeItem[] = []
  let totalReceita = 0
  let totalDespesas = 0

  for (const [id, entrada] of mapaCentros.entries()) {
    const receitaPorMes: Record<string, number> = {}
    const despesasPorMes: Record<string, number> = {}
    let receita = 0
    let despesas = 0
    for (const m of meses) {
      const r = entrada.receitaPorMes.get(m.chave) || 0
      const d = entrada.despesasPorMes.get(m.chave) || 0
      receitaPorMes[m.chave] = r
      despesasPorMes[m.chave] = d
      receita += r
      despesas += d
    }
    if (receita === 0 && despesas === 0) continue

    totalReceita += receita
    totalDespesas += despesas

    itens.push({
      id,
      nome:
        entrada.info.nome || (entrada.temCentro ? `Centro ${id.slice(-4)}` : 'Sem centro de custo'),
      codigo: entrada.info.codigo || undefined,
      sequencia: entrada.info.sequencia,
      temCentro: entrada.temCentro,
      receita,
      despesas,
      resultado: receita - despesas,
      margem: receita > 0 ? ((receita - despesas) / receita) * 100 : null,
      receitaPorMes,
      despesasPorMes,
    })
  }

  itens.sort(compararCentros)

  return {
    temDados: itens.length > 0,
    meses,
    centros: itens,
    totalReceita,
    totalDespesas,
    resultado: totalReceita - totalDespesas,
    margemMedia: totalReceita > 0 ? ((totalReceita - totalDespesas) / totalReceita) * 100 : null,
    naoClassificadoTotal,
  }
}
