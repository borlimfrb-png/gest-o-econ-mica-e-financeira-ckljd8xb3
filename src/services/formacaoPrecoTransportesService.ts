import pb from '@/lib/pocketbase/client'
import { fetchAllRecords } from '@/lib/pocketbase/fetchAll'
import type {
  ParametrosTributarios,
  VeiculoTransporte,
} from '@/lib/formacaoPrecoTransportesCalculo'

export interface ParametrosTransporteRecord {
  id: string
  empresa: string
  percentual_margem: number
  prazo_recebimento_dias: number
  taxa_juros_mensal: number
  simples_aliquota_efetiva: number
  icms_debito: number
  icms_credito: number
  pis_cofins_presumido: number
  pis_cofins_real: number
  irpj_csll: number
  created?: string
  updated?: string
  [key: string]: any
}

export interface SimulacaoTransporteRecord {
  id: string
  empresa: string
  veiculo_selecionado?: string
  percentual_margem: number
  prazo_recebimento_dias: number
  created?: string
  updated?: string
  [key: string]: any
}

const COLECAO_VEICULOS = 'veiculos_transporte'
const COLECAO_PARAMETROS = 'formacao_transporte_parametros'
const COLECAO_SIMULACAO = 'formacao_transporte_simulacoes'

export function paraVeiculoTransporte(rec: any): VeiculoTransporte {
  const n = (v: unknown) => {
    const x = Number(v)
    return Number.isFinite(x) && x > 0 ? x : 0
  }
  return {
    id: rec?.id,
    empresa: rec?.empresa,
    placa: rec?.placa || '',
    tipo: rec?.tipo || '',
    descricao: rec?.descricao || '',
    custo_depreciacao: n(rec?.custo_depreciacao),
    custo_seguro: n(rec?.custo_seguro),
    custo_licenciamento_ipva: n(rec?.custo_licenciamento_ipva),
    custo_salario_motorista: n(rec?.custo_salario_motorista),
    custo_manutencao_fixa: n(rec?.custo_manutencao_fixa),
    custo_rastreamento: n(rec?.custo_rastreamento),
    custo_outros_fixos: n(rec?.custo_outros_fixos),
    consumo_km_l: n(rec?.consumo_km_l),
    preco_combustivel: n(rec?.preco_combustivel),
    custo_pneus_km: n(rec?.custo_pneus_km),
    custo_manutencao_km: n(rec?.custo_manutencao_km),
    km_mensal: n(rec?.km_mensal),
    dias_operacionais: n(rec?.dias_operacionais),
    observacoes: rec?.observacoes || '',
    created: rec?.created,
    updated: rec?.updated,
  }
}

/**
 * CRUD de veículos, parâmetros e simulações da Formação de Preço - Transportes.
 * Escopo por empresa ativa (seletor do cabeçalho), no padrão das demais telas.
 */
export const formacaoPrecoTransportesService = {
  // ---------------- Veículos ----------------
  async listarVeiculos(empresaId?: string): Promise<VeiculoTransporte[]> {
    if (!empresaId) return []
    const recs = await fetchAllRecords<any>(COLECAO_VEICULOS, {
      filter: pb.filter('empresa = {:empresaId}', { empresaId }),
      sort: 'created',
    })
    return recs.map(paraVeiculoTransporte)
  },

  async criarVeiculo(empresaId: string, dados: Partial<VeiculoTransporte>) {
    return pb.collection(COLECAO_VEICULOS).create({
      empresa: empresaId,
      usuario: pb.authStore.record?.id,
      placa: dados.placa,
      tipo: dados.tipo || 'Caminhão',
      descricao: dados.descricao || '',
      custo_depreciacao: Number(dados.custo_depreciacao) || 0,
      custo_seguro: Number(dados.custo_seguro) || 0,
      custo_licenciamento_ipva: Number(dados.custo_licenciamento_ipva) || 0,
      custo_salario_motorista: Number(dados.custo_salario_motorista) || 0,
      custo_manutencao_fixa: Number(dados.custo_manutencao_fixa) || 0,
      custo_rastreamento: Number(dados.custo_rastreamento) || 0,
      custo_outros_fixos: Number(dados.custo_outros_fixos) || 0,
      consumo_km_l: Number(dados.consumo_km_l) || 0,
      preco_combustivel: Number(dados.preco_combustivel) || 0,
      custo_pneus_km: Number(dados.custo_pneus_km) || 0,
      custo_manutencao_km: Number(dados.custo_manutencao_km) || 0,
      km_mensal: Number(dados.km_mensal) || 0,
      dias_operacionais: Math.round(Number(dados.dias_operacionais) || 0),
      observacoes: dados.observacoes || '',
    })
  },

  async atualizarVeiculo(id: string, dados: Partial<VeiculoTransporte>) {
    return pb.collection(COLECAO_VEICULOS).update(id, {
      placa: dados.placa,
      tipo: dados.tipo || 'Caminhão',
      descricao: dados.descricao || '',
      custo_depreciacao: Number(dados.custo_depreciacao) || 0,
      custo_seguro: Number(dados.custo_seguro) || 0,
      custo_licenciamento_ipva: Number(dados.custo_licenciamento_ipva) || 0,
      custo_salario_motorista: Number(dados.custo_salario_motorista) || 0,
      custo_manutencao_fixa: Number(dados.custo_manutencao_fixa) || 0,
      custo_rastreamento: Number(dados.custo_rastreamento) || 0,
      custo_outros_fixos: Number(dados.custo_outros_fixos) || 0,
      consumo_km_l: Number(dados.consumo_km_l) || 0,
      preco_combustivel: Number(dados.preco_combustivel) || 0,
      custo_pneus_km: Number(dados.custo_pneus_km) || 0,
      custo_manutencao_km: Number(dados.custo_manutencao_km) || 0,
      km_mensal: Number(dados.km_mensal) || 0,
      dias_operacionais: Math.round(Number(dados.dias_operacionais) || 0),
      observacoes: dados.observacoes || '',
    })
  },

  async excluirVeiculo(id: string) {
    await pb.collection(COLECAO_VEICULOS).delete(id)
  },

  // ---------------- Parâmetros (1 registro por empresa) ----------------
  async getParametros(empresaId?: string): Promise<ParametrosTransporteRecord | null> {
    if (!empresaId) return null
    const list = await pb.collection(COLECAO_PARAMETROS).getList<ParametrosTransporteRecord>(1, 1, {
      filter: pb.filter('empresa = {:empresaId}', { empresaId }),
    })
    return list.items[0] ?? null
  },

  async salvarParametros(
    empresaId: string,
    dados: Partial<ParametrosTransporteRecord>,
    idExistente?: string,
  ): Promise<ParametrosTransporteRecord> {
    const payload = {
      empresa: empresaId,
      percentual_margem: Number(dados.percentual_margem) || 0,
      prazo_recebimento_dias: Number(dados.prazo_recebimento_dias) || 0,
      taxa_juros_mensal: Number(dados.taxa_juros_mensal) || 0,
      simples_aliquota_efetiva: Number(dados.simples_aliquota_efetiva) || 0,
      icms_debito: Number(dados.icms_debito) || 0,
      icms_credito: Number(dados.icms_credito) || 0,
      pis_cofins_presumido: Number(dados.pis_cofins_presumido) || 0,
      pis_cofins_real: Number(dados.pis_cofins_real) || 0,
      irpj_csll: Number(dados.irpj_csll) || 0,
    }
    if (idExistente) {
      return pb
        .collection(COLECAO_PARAMETROS)
        .update<ParametrosTransporteRecord>(idExistente, payload)
    }
    return pb.collection(COLECAO_PARAMETROS).create<ParametrosTransporteRecord>(payload)
  },

  // ---------------- Simulação persistida (1 registro por empresa) ----------------
  async getSimulacao(empresaId?: string): Promise<SimulacaoTransporteRecord | null> {
    if (!empresaId) return null
    const list = await pb.collection(COLECAO_SIMULACAO).getList<SimulacaoTransporteRecord>(1, 1, {
      filter: pb.filter('empresa = {:empresaId}', { empresaId }),
      sort: '-updated',
    })
    return list.items[0] ?? null
  },

  async salvarSimulacao(
    empresaId: string,
    dados: {
      veiculo_selecionado?: string
      percentual_margem: number
      prazo_recebimento_dias: number
    },
    idExistente?: string,
  ): Promise<SimulacaoTransporteRecord> {
    const payload = {
      empresa: empresaId,
      veiculo_selecionado: dados.veiculo_selecionado || '',
      percentual_margem: Number(dados.percentual_margem) || 0,
      prazo_recebimento_dias: Number(dados.prazo_recebimento_dias) || 0,
    }
    if (idExistente) {
      return pb
        .collection(COLECAO_SIMULACAO)
        .update<SimulacaoTransporteRecord>(idExistente, payload)
    }
    return pb.collection(COLECAO_SIMULACAO).create<SimulacaoTransporteRecord>(payload)
  },
}
