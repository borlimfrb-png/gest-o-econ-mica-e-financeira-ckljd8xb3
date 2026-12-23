import pb from '@/lib/pocketbase/client'

/**
 * Serviço das INTEGRAÇÕES de E-Commerce (APIs dos marketplaces).
 *
 * Fala somente com as rotas do backend (/backend/v1/ecommerce/*). Os tokens
 * nunca trafegam para o navegador: ficam cifrados em ecom_conexoes e só o
 * servidor os usa.
 */

export type MarketplaceId = 'mercadolivre' | 'shopee' | 'tiktok' | 'amazon' | 'magalu'

export interface MarketplaceInfo {
  id: MarketplaceId
  nome: string
  descricao: string
}

export const MARKETPLACES: MarketplaceInfo[] = [
  {
    id: 'mercadolivre',
    nome: 'Mercado Livre',
    descricao: 'Pedidos, comissão (sale_fee) e taxas do Mercado Livre',
  },
  { id: 'shopee', nome: 'Shopee', descricao: 'Pedidos, comissão e taxas da Shopee' },
  { id: 'tiktok', nome: 'TikTok Shop', descricao: 'Pedidos, frete e impostos do TikTok Shop' },
  { id: 'amazon', nome: 'Amazon', descricao: 'Pedidos do Amazon Brasil (SP-API)' },
  { id: 'magalu', nome: 'Magalu', descricao: 'Pedidos, comissão, frete e impostos do Magalu' },
]

export interface ConexaoEcom {
  id: string
  empresa: string
  marketplace: MarketplaceId
  conta_externa?: string
  nome_conta?: string
  status?: string
  ativo?: boolean
  ultima_sync?: string
  ultima_sync_status?: string
  ultima_sync_msg?: string
  erro_msg?: string
}

interface RespostaStart {
  url?: string
  redirect_uri?: string
  configurado?: boolean
  message?: string
}

interface RespostaSync {
  ok?: boolean
  marketplace?: string
  pedidos_encontrados?: number
  novos?: number
  atualizados?: number
  aviso?: string
}

function lerErro(erro: unknown): { status: number; message: string; configurado?: boolean } {
  const e = erro as { status?: number; response?: { message?: string; configurado?: boolean } }
  return {
    status: e?.status ?? 0,
    message: e?.response?.message || 'Falha ao falar com o servidor.',
    configurado: e?.response?.configurado,
  }
}

export const ecommerceIntegracoesService = {
  /** Lista as conexões da empresa (sem token). */
  async listar(empresaId?: string): Promise<ConexaoEcom[]> {
    const q = empresaId ? `?empresa=${encodeURIComponent(empresaId)}` : ''
    try {
      const r = await pb.send<{ conexoes: ConexaoEcom[] }>(`/backend/v1/ecommerce/conexoes${q}`, {
        method: 'GET',
      })
      return r?.conexoes || []
    } catch (erro) {
      const e = lerErro(erro)
      if (e.status === 404) return []
      console.warn('[ecommerceIntegracoes] falha ao listar conexões:', e.message)
      return []
    }
  },

  /** Pede a URL de autorização do marketplace (OAuth). */
  async iniciar(
    marketplace: MarketplaceId,
    empresa: string,
  ): Promise<{ ok: boolean; url?: string; message?: string; configurado?: boolean }> {
    try {
      const r = await pb.send<RespostaStart>('/backend/v1/ecommerce/oauth/start', {
        method: 'POST',
        body: { marketplace, empresa },
      })
      if (!r?.url) return { ok: false, message: r?.message || 'Não foi possível iniciar o OAuth.' }
      return { ok: true, url: r.url }
    } catch (erro) {
      const e = lerErro(erro)
      return { ok: false, message: e.message, configurado: e.configurado }
    }
  },

  /** Sincroniza pedidos e taxas de uma conexão. */
  async sincronizar(conexaoId: string, dias = 7): Promise<RespostaSync & { erro?: string }> {
    try {
      return await pb.send<RespostaSync>('/backend/v1/ecommerce/sync', {
        method: 'POST',
        body: { conexao_id: conexaoId, dias },
      })
    } catch (erro) {
      const e = lerErro(erro)
      return { ok: false, erro: e.message }
    }
  },

  /** Remove (desconecta) uma conexão. */
  async desconectar(id: string): Promise<boolean> {
    try {
      await pb.send('/backend/v1/ecommerce/conexoes/remover', { method: 'POST', body: { id } })
      return true
    } catch (erro) {
      console.warn('[ecommerceIntegracoes] falha ao desconectar:', lerErro(erro).message)
      return false
    }
  },
}
