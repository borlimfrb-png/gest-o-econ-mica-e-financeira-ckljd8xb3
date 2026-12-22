/**
 * Validação de CNPJ e consulta de CEP para o cadastro de Empresas.
 *
 * CNPJ: normaliza, valida os dígitos verificadores e devolve um status legível
 * para o formulário (usado na hora do cadastro e também ao sair do campo).
 *
 * CEP: consulta o ViaCEP (API pública, com CORS liberado) e devolve o endereço
 * preenchido. A consulta só acontece com 8 dígitos e é tolerante a falha: sem
 * internet ou CEP inexistente, o usuário digita o endereço normalmente.
 */

export type StatusCnpj = 'vazio' | 'incompleto' | 'invalido' | 'valido'

export function somenteDigitos(valor: string): string {
  return (valor || '').replace(/\D/g, '')
}

/** Formata CNPJ (14 dígitos) como 00.000.000/0000-00; incompleto sai com a máscara parcial. */
export function mascararCnpj(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 14)
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

/** Validação dos dígitos verificadores do CNPJ (algoritmo oficial, módulo 11). */
export function cnpjValido(valor: string): boolean {
  const clean = somenteDigitos(valor)
  if (clean.length !== 14) return false
  if (/^(\d)\1+$/.test(clean)) return false

  let tamanho = clean.length - 2
  let numeros = clean.substring(0, tamanho)
  const digitos = clean.substring(tamanho)
  let soma = 0
  let pos = tamanho - 7
  for (let i = tamanho; i >= 1; i--) {
    soma += parseInt(numeros.charAt(tamanho - i), 10) * pos--
    if (pos < 2) pos = 9
  }
  let resultado = soma % 11 < 2 ? 0 : 11 - (soma % 11)
  if (resultado !== parseInt(digitos.charAt(0), 10)) return false

  tamanho = tamanho + 1
  numeros = clean.substring(0, tamanho)
  soma = 0
  pos = tamanho - 7
  for (let i = tamanho; i >= 1; i--) {
    soma += parseInt(numeros.charAt(tamanho - i), 10) * pos--
    if (pos < 2) pos = 9
  }
  resultado = soma % 11 < 2 ? 0 : 11 - (soma % 11)
  if (resultado !== parseInt(digitos.charAt(1), 10)) return false

  return true
}

/** Status do campo CNPJ para a mensagem de ajuda do formulário. */
export function statusCnpj(valor: string): StatusCnpj {
  const d = somenteDigitos(valor)
  if (d.length === 0) return 'vazio'
  if (d.length < 14) return 'incompleto'
  return cnpjValido(d) ? 'valido' : 'invalido'
}

/** Mensagem de apoio exibida abaixo do campo CNPJ. */
export function mensagemCnpj(valor: string): { texto: string; tipo: StatusCnpj } | null {
  const status = statusCnpj(valor)
  if (status === 'vazio') return null
  if (status === 'incompleto') {
    return { texto: 'Informe os 14 dígitos do CNPJ.', tipo: status }
  }
  if (status === 'invalido') {
    return { texto: 'CNPJ inválido: os dígitos verificadores não conferem.', tipo: status }
  }
  return { texto: 'CNPJ válido.', tipo: status }
}

/* ================================ CEP ================================ */

export interface EnderecoCep {
  logradouro: string
  bairro: string
  cidade: string
  estado: string
  complemento?: string
  ibge?: string
}

export type ResultadoCep =
  | { ok: true; endereco: EnderecoCep }
  | { ok: false; motivo: 'incompleto' | 'nao_encontrado' | 'falha' }

/**
 * Busca o endereço do CEP no ViaCEP. Não lança: devolve um resultado tipado
 * para o formulário decidir a mensagem.
 */
export async function buscarCep(cep: string): Promise<ResultadoCep> {
  const d = somenteDigitos(cep)
  if (d.length !== 8) return { ok: false, motivo: 'incompleto' }

  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${d}/json/`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    if (!resposta.ok) return { ok: false, motivo: 'falha' }

    const dados = (await resposta.json()) as {
      erro?: boolean | string
      logradouro?: string
      bairro?: string
      localidade?: string
      uf?: string
      complemento?: string
      ibge?: string
    }

    if (dados.erro === true || dados.erro === 'true') {
      return { ok: false, motivo: 'nao_encontrado' }
    }
    if (!dados.localidade || !dados.uf) return { ok: false, motivo: 'falha' }

    return {
      ok: true,
      endereco: {
        logradouro: dados.logradouro || '',
        bairro: dados.bairro || '',
        cidade: dados.localidade,
        estado: dados.uf.toUpperCase(),
        complemento: dados.complemento || '',
        ibge: dados.ibge || '',
      },
    }
  } catch {
    return { ok: false, motivo: 'falha' }
  }
}
