/**
 * Escopo/Período dos resumos executivos da Apresentação (/indicadores/apresentacao):
 * "Ano completo" (comportamento original, padrão) ou um mês específico (jan–dez)
 * do exercício selecionado no filtro global.
 *
 * Os cálculos por mês derivam dos MESMOS motores já usados pelos resumos
 * (use-resumos-apresentacao e comparativoResumosApresentacao): quando o escopo
 * é "Mês", a lista de meses passada aos motores (e o ano da MC/faturamento)
 * fica restrita ao mês escolhido — nenhum cálculo paralelo, nenhuma consulta nova.
 */

export type EscopoPeriodoResumo = 'ano' | 'mes'

export const MESES_DO_ANO_PTBR = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const

/** Rótulo do destaque nos cabeçalhos dos blocos ("Exercício 2026" / "Março/2026"). */
export function rotuloDestaqueBloco(escopo: EscopoPeriodoResumo, ano: number, mes: number): string {
  return escopo === 'mes' ? `${MESES_DO_ANO_PTBR[mes - 1]}/${ano}` : `Exercício ${ano}`
}
