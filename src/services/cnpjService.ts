/**
 * Consulta cadastral de CNPJ — caminho OFICIAL.
 *
 * Fala com a própria rota do backend (/backend/v1/cnpj/consultar), que por sua
 * vez chama a API Consulta CNPJ v2 do Serpro (base da Receita Federal) com as
 * credenciais guardadas em segredo no servidor. Nenhum serviço de terceiro é
 * chamado pelo navegador e nenhuma chave trafega para o front.
 *
 * Se o contrato com o Serpro ainda não estiver configurado (segredos
 * SERPRO_CONSUMER_KEY / SERPRO_CONSUMER_SECRET ausentes), a rota responde
 * 503 e esta função devolve motivo 'nao_configurado' — o formulário segue
 * validando o CNPJ e aceitando o preenchimento manual, sem travar nada.
 */
import pb from '@/lib/pocketbase/client'
import {
  cnpjValido,
  mapearCnpjSerpro,
  somenteDigitos,
  type DadosCnpj,
  type ResultadoCnpj,
} from '@/lib/cnpjCep'

export type { DadosCnpj, ResultadoCnpj }

type RespostaRota = {
  configurado?: boolean
  dados?: unknown
  message?: string
}

/**
 * Busca os dados cadastrais do CNPJ pela rota oficial do backend.
 * Não lança: devolve sempre um ResultadoCnpj tipado.
 */
export async function buscarCnpj(cnpj: string): Promise<ResultadoCnpj> {
  const d = somenteDigitos(cnpj)
  if (d.length !== 14 || !cnpjValido(d)) return { ok: false, motivo: 'invalido' }

  try {
    const r = await pb.send<RespostaRota>(
      `/backend/v1/cnpj/consultar?cnpj=${encodeURIComponent(d)}`,
      { method: 'GET' },
    )
    const dados = mapearCnpjSerpro(r?.dados)
    if (!dados) return { ok: false, motivo: 'falha' }
    return { ok: true, dados }
  } catch (erro) {
    const e = erro as { status?: number; response?: RespostaRota }
    const status = e?.status ?? 0
    const corpo = e?.response
    if (status === 503 || corpo?.configurado === false) {
      return { ok: false, motivo: 'nao_configurado' }
    }
    if (status === 404) return { ok: false, motivo: 'nao_encontrado' }
    if (status === 400) return { ok: false, motivo: 'invalido' }
    return { ok: false, motivo: 'falha' }
  }
}
