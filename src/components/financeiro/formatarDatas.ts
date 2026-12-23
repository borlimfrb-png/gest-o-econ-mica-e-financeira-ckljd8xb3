/** Formatação de datas pt-BR (frontend) usadas pelo módulo Financeiro. */

/** '2026-02-05' | ISO => '05/02/2026' */
export function formatarDataBr(iso: string | undefined | null): string {
  if (!iso) return '—'
  const soData = iso.slice(0, 10)
  const [ano, mes, dia] = soData.split('-')
  if (!ano || !mes || !dia) return soData
  return `${dia}/${mes}/${ano}`
}
