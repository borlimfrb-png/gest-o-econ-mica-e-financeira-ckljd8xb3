/**
 * Sessão: renovação proativa do token e alerta de sessão expirada.
 *
 * Causa-raiz do bug "lê o boleto mas não grava": o guard do Layout usa
 * pb.authStore.isValid (verificação LOCAL do exp do JWT). Quando o token vence
 * no meio do salvamento, isAuthenticated vira false e o app expulsa o usuário
 * para "/" ANTES de a request de create sair — nenhum POST titulos_pagar no log
 * de requests. Aqui centralizamos a renovação (authRefresh) e a sinalização da
 * sessão expirada, sem limpar o authStore nem redirecionar automaticamente.
 */
import pb from '@/lib/pocketbase/client'

export const SESSAO_EXPIRADA_EVENT = 'sessao-expirada'

/** Minutos antes do exp do JWT para considerar o token "perto de vencer". */
const MARGEM_RENOVACAO_MS = 5 * 60 * 1000

/** Resultado de garantirSessaoValida(). */
export interface ResultadoSessao {
  ok: boolean
  /** true quando o token estava/continua válido sem precisar de refresh. */
  semRefresh: boolean
}

function expDoToken(token: string): number | null {
  try {
    const parte = token.split('.')[1]
    if (!parte) return null
    const json = JSON.parse(atob(parte.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof json.exp === 'number' ? json.exp * 1000 : null
  } catch {
    return null
  }
}

/** O token atual está válido (ou renovável localmente) — verificação local do exp. */
export function tokenPertoDeVencer(): boolean {
  const token = pb.authStore.token
  if (!token) return true
  const exp = expDoToken(token)
  if (exp === null) return !pb.authStore.isValid
  return exp - Date.now() < MARGEM_RENOVACAO_MS
}

/**
 * Garante um token utilizável antes de uma gravação:
 * 1. se válido e longe de vencer → segue;
 * 2. se válido mas perto de vencer (ou já vencido) → authRefresh;
 * 3. se o refresh falhar → dispara o alerta global de sessão expirada e
 *    retorna { ok: false } — NUNCA limpa o authStore nem redireciona.
 */
export async function garantirSessaoValida(): Promise<ResultadoSessao> {
  const token = pb.authStore.token
  if (!token || !pb.authStore.record?.id) {
    window.dispatchEvent(new CustomEvent(SESSAO_EXPIRADA_EVENT))
    return { ok: false, semRefresh: false }
  }

  if (pb.authStore.isValid && !tokenPertoDeVencer()) {
    return { ok: true, semRefresh: true }
  }

  try {
    await pb.collection('users').authRefresh()
    return { ok: true, semRefresh: false }
  } catch {
    // Sessão realmente expirada no servidor (refresh token revogado etc.):
    // sinaliza o alerta global, preserva o authStore (dados do usuário) e
    // NÃO redireciona — o componente decide o que fazer com ok=false.
    window.dispatchEvent(new CustomEvent(SESSAO_EXPIRADA_EVENT))
    return { ok: false, semRefresh: false }
  }
}
