import PocketBase from 'pocketbase'

const pb = new PocketBase(import.meta.env.VITE_POCKETBASE_URL)
pb.autoCancellation(false)

/**
 * Renovação de sessão x realtime (causa-raiz do "app sem dados").
 *
 * A conexão SSE não carrega token; a autorização do cliente realtime é fixada
 * no POST /api/realtime que registra as subscrições. Quando o token é renovado
 * (authRefresh — no login, na carga inicial e em garantirSessaoValida), o SDK
 * reenvia as subscrições existentes com o token NOVO, que não corresponde à
 * autorização da conexão aberta com o token ANTIGO → PocketBase responde
 * 403 "The current and the previous request authorization don't match"
 * (e depois 400 "Invalid realtime client"), o subscribe falha e o hook trata
 * o erro em silêncio — as listas ficam vazias mesmo com o banco íntegro.
 *
 * Correção: ao trocar o token, derrubamos a conexão SSE e forçamos uma nova
 * (via subscribe em 'PB_CONNECT'). O SDK mantém as subscrições registradas em
 * memória e as reenvia TODAS na nova conexão, já com o token vigente.
 * `disconnect()` é private no SDK 0.26.x — o cast é deliberado e comentado.
 */
let tokenAtual = pb.authStore.token

pb.authStore.onChange((novoToken) => {
  if (novoToken === tokenAtual) return
  tokenAtual = novoToken

  const realtime = pb.realtime as unknown as {
    disconnect?: () => void
    subscriptions?: Record<string, unknown>
  }

  if (!novoToken) {
    // Logout: encerra a SSE (as subscrições registradas são reenviadas
    // automaticamente no próximo login/connect).
    realtime.disconnect?.()
    return
  }

  const tinhaSubscricoes = Object.keys(realtime.subscriptions || {}).length > 0
  realtime.disconnect?.()

  if (tinhaSubscricoes) {
    // 'PB_CONNECT' só serve para forçar a reconexão — ao conectar, o SDK
    // reenvia todas as subscrições registradas com o token novo. O listener é
    // removido em seguida para não se acumular a cada renovação de token.
    pb.realtime
      .subscribe('PB_CONNECT', () => {})
      .then((remover) => remover().catch(() => {}))
      .catch(() => {
        /* reconexão falhou: o EventSource nativo tenta de novo sozinho */
      })
  }
})

export default pb
