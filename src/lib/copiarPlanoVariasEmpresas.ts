/**
 * Copia o plano de contas (contas + centro + tipo de despesa + classificacao
 * DRE) de uma empresa de origem para varias empresas de destino, no modo
 * "adicionar" — nao apaga nada que ja exista no destino.
 *
 * Reaproveita exatamente a rotina que a tela usa
 * (planoContasLoteService.copiarPlanoEntreEmpresas), para o resultado ser o
 * mesmo de uma copia feita pelo modal "Copiar Empresa". Roda no navegador
 * autenticado, empresa por empresa, e devolve o resumo de cada uma.
 *
 * Contexto (30/12/2026): pedido do FLAVIO para levar o plano da A C SEMENTE
 * (que acabou de ser montado) para as empresas que ainda estavam sem plano:
 * MOLARE, ACCET, LOTUS HAIR, MARCIO ROHWEDER, LF PAK e ELS MOVEIS.
 */
import {
  planoContasLoteService,
  type ResultadoCopiarPlanoEmpresa,
} from '@/services/planoContasLoteService'

export interface ResumoCopiaEmpresa {
  empresaId: string
  empresaNome: string
  ok: boolean
  erro?: string
  resultado?: ResultadoCopiarPlanoEmpresa
}

export interface ResumoCopiaVarias {
  origemId: string
  empresas: ResumoCopiaEmpresa[]
  totalCopiados: number
  totalErros: number
}

export async function copiarPlanoParaEmpresas(
  origemEmpresaId: string,
  destinos: Array<{ id: string; nome: string }>,
  onProgresso?: (msg: string) => void,
): Promise<ResumoCopiaVarias> {
  if (!origemEmpresaId) throw new Error('Empresa de origem obrigatória.')

  const resumo: ResumoCopiaVarias = {
    origemId: origemEmpresaId,
    empresas: [],
    totalCopiados: 0,
    totalErros: 0,
  }

  for (const destino of destinos) {
    if (destino.id === origemEmpresaId) continue
    onProgresso?.(`Copiando para ${destino.nome}…`)
    try {
      const resultado = await planoContasLoteService.copiarPlanoEntreEmpresas({
        origemEmpresaId,
        destinoEmpresaId: destino.id,
        modo: 'adicionar',
        copiarCentrosCusto: true,
      })
      resumo.empresas.push({
        empresaId: destino.id,
        empresaNome: destino.nome,
        ok: true,
        resultado,
      })
      resumo.totalCopiados += resultado.totalCopiados
      resumo.totalErros += resultado.totalErros
    } catch (e: any) {
      resumo.empresas.push({
        empresaId: destino.id,
        empresaNome: destino.nome,
        ok: false,
        erro: e?.message || 'Falha na cópia',
      })
      resumo.totalErros += 1
    }
  }

  onProgresso?.('Cópia concluída.')
  return resumo
}
