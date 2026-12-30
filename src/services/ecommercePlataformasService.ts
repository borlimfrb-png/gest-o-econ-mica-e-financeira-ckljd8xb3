import pb from '@/lib/pocketbase/client'

/**
 * Serviço do cadastro de PLATAFORMAS de venda (E-Commerce > Marketplace).
 *
 * Fala só com as rotas /backend/v1/ecommerce/plataformas. As credenciais do app
 * (client id/secret, partner id/key, etc.) ficam criptografadas na coleção
 * `ecom_plataformas` e este serviço NUNCA as recebe de volta: a listagem traz
 * apenas quais campos já estão preenchidos (booleano), para a tela mostrar
 * "configurado" sem expor o segredo.
 */

export type PlataformaId = 'mercadolivre' | 'shopee' | 'tiktok' | 'amazon' | 'magalu'

export interface Plataforma {
  id: string
  marketplace: PlataformaId
  nome_exibicao: string
  ativo: boolean
  ambiente: 'producao' | 'teste'
  scopes?: string
  redirect_uri?: string
  observacoes?: string
  ultimo_teste?: string
  ultimo_teste_status?: string
  ultimo_teste_msg?: string
  /** Quais campos de credencial já têm valor (o valor em si não vem). */
  preenchidos: Record<string, boolean>
  /** Campos que este marketplace usa. */
  campos: string[]
}

export interface SalvarPlataformaInput {
  marketplace: PlataformaId
  nome_exibicao?: string
  ativo?: boolean
  ambiente?: 'producao' | 'teste'
  scopes?: string
  redirect_uri?: string
  observacoes?: string
  /** Só envie o segredo quando for novo; vazio mantém o atual. */
  client_id?: string
  client_secret?: string
  app_id?: string
  partner_id?: string
  partner_key?: string
  service_id?: string
  app_key?: string
  app_secret?: string
}

function lerErro(erro: unknown): { status: number; message: string; configurado?: boolean } {
  const e = erro as { status?: number; response?: { message?: string; configurado?: boolean } }
  return {
    status: e?.status ?? 0,
    message: e?.response?.message || 'Falha ao falar com o servidor.',
    configurado: e?.response?.configurado,
  }
}

/** Rótulos dos campos técnicos, para a tela não mostrar "client_id". */
export const ROTULO_CAMPO: Record<string, string> = {
  client_id: 'Client ID (App ID)',
  client_secret: 'Client Secret',
  app_id: 'Application ID',
  partner_id: 'Partner ID',
  partner_key: 'Partner Key',
  service_id: 'Service ID',
  app_key: 'App Key',
  app_secret: 'App Secret',
}

/** O que cada portal entrega, e o que ele exige de cadastro. */
export const DETALHE_PLATAFORMA: Record<
  PlataformaId,
  { nome: string; oQueTraz: string; ondeCadastra: string; observacao: string }
> = {
  mercadolivre: {
    nome: 'Mercado Livre',
    oQueTraz: 'Pedidos, comissão (sale_fee) e tarifas',
    ondeCadastra: 'DevCenter do Mercado Livre → criar aplicação',
    observacao:
      'O app fica em revisão por até 3 dias úteis; nesse período o login do vendedor falha. Exige a URL de retorno cadastrada igual à mostrada abaixo.',
  },
  shopee: {
    nome: 'Shopee',
    oQueTraz: 'Pedidos, comissão, frete e repasses',
    ondeCadastra: 'Shopee Open Platform → app de parceiro',
    observacao:
      'Para vender no Brasil a Shopee exige CNPJ ativo, inscrição estadual e ao menos uma venda nos últimos 30 dias; a liberação de produção leva cerca de 24h.',
  },
  tiktok: {
    nome: 'TikTok Shop',
    oQueTraz: 'Pedidos, frete e impostos',
    ondeCadastra: 'TikTok Shop Partner Center → App & Service',
    observacao:
      'A loja precisa estar ativa e com gerente de conta vinculado, usando o mesmo e-mail da loja. App privado dispensa revisão.',
  },
  amazon: {
    nome: 'Amazon',
    oQueTraz: 'Pedidos e taxas (SP-API)',
    ondeCadastra: 'Solution Provider Portal → app privado com auto-autorização',
    observacao:
      'Exige conta de vendedor Professional. O app privado permite até 10 autorizações automáticas.',
  },
  magalu: {
    nome: 'Magalu',
    oQueTraz: 'Pedidos, comissão, frete e impostos',
    ondeCadastra: 'ID Magalu (CLI) → idm client create',
    observacao:
      'O portal exige URL de política de privacidade e de termos de uso para liberar o cliente.',
  },
}

export const ecommercePlataformasService = {
  /** Lista as cinco plataformas (com ou sem cadastro). */
  async listar(): Promise<Plataforma[]> {
    try {
      const r = await pb.send<{ plataformas: Plataforma[] }>('/backend/v1/ecommerce/plataformas', {
        method: 'GET',
      })
      return r?.plataformas || []
    } catch (erro) {
      const e = lerErro(erro)
      console.warn('[ecommercePlataformas] falha ao listar:', e.message)
      return []
    }
  },

  /** Cria ou atualiza uma plataforma. Segredo vazio mantém o atual. */
  async salvar(
    input: SalvarPlataformaInput,
  ): Promise<{ ok: boolean; message?: string; configurado?: boolean }> {
    try {
      await pb.send('/backend/v1/ecommerce/plataformas', { method: 'PUT', body: input })
      return { ok: true }
    } catch (erro) {
      const e = lerErro(erro)
      return { ok: false, message: e.message, configurado: e.configurado }
    }
  },

  /** Testa as credenciais salvas contra o portal. */
  async testar(marketplace: PlataformaId): Promise<{ ok: boolean; mensagem: string }> {
    try {
      const r = await pb.send<{ ok: boolean; mensagem: string }>(
        '/backend/v1/ecommerce/plataformas/testar',
        { method: 'POST', body: { marketplace } },
      )
      return { ok: !!r?.ok, mensagem: r?.mensagem || '' }
    } catch (erro) {
      const e = lerErro(erro)
      return { ok: false, mensagem: e.message }
    }
  },
}
