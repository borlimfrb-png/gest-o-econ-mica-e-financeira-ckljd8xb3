import type { UserRole } from '@/types/finance'

export type ModuloSistema =
  | 'analise_economica_financeira'
  | 'cliente_balanco'
  | 'cliente_rentabilidade'
  | 'cliente_crescimento'
  | 'cliente_dashboard_bi'
  | 'cliente_indicadores'
  | 'cliente_agente_ia'
  | 'gerencial_agente_ia'
  | 'dashboard'
  | 'dashboard_bi'
  | 'empresas'
  | 'grupos_empresariais'
  | 'centros'
  | 'tipos_despesas'
  | 'contas'
  | 'plano_contas'
  | 'minha_empresa'
  | 'admin_usuarios'
  | 'lancamentos'
  | 'gerencial_dre'
  | 'gerencial_projecao_dre'
  | 'gerencial_comparativo_mensal'
  | 'gerencial_despesas_fixas'
  | 'gerencial_despesas_variaveis'
  | 'gerencial_comparativo_despesas'
  | 'gerencial_estudo_grupos'
  | 'gerencial_analise_investimentos'
  | 'gerencial_analise_balanco'
  | 'gerencial_margem_contribuicao'
  | 'gerencial_ponto_equilibrio'
  | 'gerencial_fluxo_caixa'
  | 'gerencial_caixa_projetado'
  | 'gerencial_contas_pagar'
  | 'gerencial_contas_receber'
  | 'gerencial_fin_controle_bancario'
  | 'financeiro_fluxo_caixa'
  | 'gerencial_analise_faturamento'
  | 'gerencial_indicador_crescimento'
  | 'gerencial_rentabilidade'
  | 'gerencial_dashboard_bi'
  | 'gerencial_dashboard_executivo'
  | 'gerencial_lucratividade_centro'
  | 'gerencial_planejamento_financeiro_12m'
  | 'gerencial_dashboard_kpis_projetados'
  | 'gerencial_indicadores'
  | 'gerencial_termometro_insolvencia'
  | 'gerencial_indicadores_avancados'
  | 'gerencial_conta_detalhe'
  | 'financeiro'
  | 'baixa_recebiveis'
  | 'contratos'
  | 'notas_fiscais'
  | 'formacao_preco'
  // Formação de Preço separada por tipo (29/12/2026): o admin liga/desliga
  // produtos (estrutura + simulador), serviços e transportes de forma independente.
  | 'formacao_preco_servicos'
  | 'formacao_preco_transportes'
  // Guarda-chuva do mega-menu Gestão Financeira: sem ele o grupo inteiro some
  // do menu, mesmo que os itens individuais estejam liberados.
  | 'gestao_financeira'
  | 'indicadores'
  | 'indicadores_valuation'
  | 'planejamento'
  | 'planejamento_setores'
  | 'analise_tributaria'
  | 'ecommerce'
  | 'importacao'
  | 'importacao_despesas_ia'
  | 'relatorios'
  | 'relatorio_anual'
  | 'agente_ia'
  | 'configuracoes'
  | 'gestao_pedidos_compra'
  | 'gestao_estoque'
  | 'gestao_fiscal'

export interface PerfilConfig {
  id: UserRole
  nome: string
  descricao: string
  badgeCor: string
  modulosPermitidos: ModuloSistema[]
}

/**
 * Mapa centralizado e extensível de perfis de usuário -> módulos permitidos.
 * Para adicionar novos perfis intermediários futuramente (ex: Operador, Comercial, Consultor):
 * Basta incluir uma nova entrada neste registro com a lista de módulos permitidos.
 */
export const PERFIS_ACESSO: Record<UserRole, PerfilConfig> = {
  admin: {
    id: 'admin',
    nome: 'Administrador (Super)',
    descricao: 'Acesso irrestrito a todos os módulos, relatórios, cadastros e gestão de usuários.',
    badgeCor: 'bg-purple-100 text-purple-800 border-purple-200',
    modulosPermitidos: [
      'dashboard',
      'dashboard_bi',
      'empresas',
      'grupos_empresariais',
      'centros',
      'tipos_despesas',
      'contas',
      'plano_contas',
      'minha_empresa',
      'analise_economica_financeira',
      'cliente_balanco',
      'admin_usuarios',
      'lancamentos',
      'gerencial_dre',
      'gerencial_projecao_dre',
      'gerencial_comparativo_mensal',
      'gerencial_despesas_fixas',
      'gerencial_despesas_variaveis',
      'gerencial_comparativo_despesas',
      'gerencial_estudo_grupos',
      'gerencial_margem_contribuicao',
      'gerencial_ponto_equilibrio',
      'gerencial_fluxo_caixa',
      'gerencial_caixa_projetado',
      'gerencial_contas_pagar',
      'gerencial_contas_receber',
      'gerencial_fin_controle_bancario',
      'financeiro_fluxo_caixa',
      'gerencial_analise_faturamento',
      'gerencial_indicador_crescimento',
      'gerencial_rentabilidade',
      'gerencial_dashboard_bi',
      'gerencial_dashboard_executivo',
      'gerencial_lucratividade_centro',
      'gerencial_planejamento_financeiro_12m',
      'gerencial_dashboard_kpis_projetados',
      'gerencial_indicadores',
      'gerencial_termometro_insolvencia',
      'gerencial_indicadores_avancados',
      'gerencial_conta_detalhe',
      'gerencial_analise_investimentos',
      'gerencial_analise_balanco',
      'financeiro',
      'baixa_recebiveis',
      'contratos',
      'notas_fiscais',
      'formacao_preco',
      'formacao_preco_servicos',
      'formacao_preco_transportes',
      'gestao_financeira',
      'indicadores',
      'indicadores_valuation',
      'planejamento',
      'planejamento_setores',
      'analise_tributaria',
      'ecommerce',
      'importacao',
      'importacao_despesas_ia',
      'relatorios',
      'relatorio_anual',
      'agente_ia',
      'gerencial_agente_ia',
      'configuracoes',
      'gestao_pedidos_compra',
      'gestao_estoque',
      'gestao_fiscal',
    ],
  },
  empresa: {
    id: 'empresa',
    nome: 'Usuário Empresa (Padrão)',
    descricao: 'Acesso aos módulos operacionais e de análise da sua empresa vinculada.',
    badgeCor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    modulosPermitidos: [
      'dashboard',
      'dashboard_bi',
      'empresas',
      'grupos_empresariais',
      'centros',
      'analise_economica_financeira',
      'cliente_balanco',
      'tipos_despesas',
      'contas',
      'plano_contas',
      'minha_empresa',
      'gerencial_dre',
      'gerencial_projecao_dre',
      'gerencial_comparativo_mensal',
      'gerencial_despesas_fixas',
      'gerencial_despesas_variaveis',
      'gerencial_comparativo_despesas',
      'gerencial_estudo_grupos',
      'gerencial_margem_contribuicao',
      'gerencial_ponto_equilibrio',
      'gerencial_fluxo_caixa',
      'gerencial_caixa_projetado',
      'gerencial_contas_pagar',
      'gerencial_contas_receber',
      'gerencial_fin_controle_bancario',
      'financeiro_fluxo_caixa',
      'gerencial_analise_faturamento',
      'gerencial_indicador_crescimento',
      'gerencial_rentabilidade',
      'gerencial_dashboard_bi',
      'gerencial_dashboard_executivo',
      'gerencial_lucratividade_centro',
      'gerencial_planejamento_financeiro_12m',
      'gerencial_indicadores',
      'gerencial_termometro_insolvencia',
      'gerencial_indicadores_avancados',
      'gerencial_conta_detalhe',
      'gerencial_analise_investimentos',
      'gerencial_analise_balanco',
      'financeiro',
      'baixa_recebiveis',
      'contratos',
      'notas_fiscais',
      'indicadores',
      'indicadores_valuation',
      'planejamento',
      'analise_tributaria',
      'ecommerce',
      'importacao',
      'importacao_despesas_ia',
      'relatorios',
      'relatorio_anual',
      'agente_ia',
      'gerencial_agente_ia',
      'configuracoes',
      'gestao_pedidos_compra',
      'gestao_estoque',
      'gestao_fiscal',
    ],
  },
  financeiro: {
    id: 'financeiro',
    nome: 'Financeiro',
    descricao:
      'Perfil focado: visualiza Recebíveis, Contratos, Notas Fiscais e Financeiro da sua empresa. Sem acesso a Lançamentos, Valuation ou áreas administrativas.',
    badgeCor: 'bg-blue-100 text-blue-800 border-blue-200',
    modulosPermitidos: [
      'dashboard',
      'gerencial_dre',
      'gerencial_projecao_dre',
      'gerencial_comparativo_mensal',
      'gerencial_despesas_fixas',
      'gerencial_despesas_variaveis',
      'gerencial_comparativo_despesas',
      'gerencial_fluxo_caixa',
      'gerencial_caixa_projetado',
      'gerencial_contas_pagar',
      'gerencial_contas_receber',
      'gerencial_fin_controle_bancario',
      'financeiro_fluxo_caixa',
      'gerencial_analise_faturamento',
      'gerencial_indicador_crescimento',
      'gerencial_rentabilidade',
      'gerencial_dashboard_bi',
      'gerencial_dashboard_executivo',
      'gerencial_lucratividade_centro',
      'gerencial_planejamento_financeiro_12m',
      'gerencial_dashboard_kpis_projetados',
      'gerencial_indicadores',
      'gerencial_termometro_insolvencia',
      'gerencial_indicadores_avancados',
      'gerencial_conta_detalhe',
      'financeiro',
      'baixa_recebiveis',
      'contratos',
      'notas_fiscais',
      'ecommerce',
      'centros',
      'tipos_despesas',
      'contas',
      'plano_contas',
      'minha_empresa',
      'configuracoes',
      'gestao_pedidos_compra',
      'gestao_estoque',
      'gestao_fiscal',
    ],
  },
  comercial: {
    id: 'comercial',
    nome: 'Comercial',
    descricao:
      'Acesso restrito ao ciclo comercial: Recebíveis, Contratos, Notas Fiscais e Minha Empresa. Bloqueado de módulos contábeis, valuation, formação de preço e administrativos.',
    badgeCor: 'bg-amber-100 text-amber-800 border-amber-200',
    modulosPermitidos: [
      'baixa_recebiveis',
      'contratos',
      'notas_fiscais',
      'minha_empresa',
      // Troca da própria senha: vale para QUALQUER usuário autenticado, sem exceção de perfil.
      'configuracoes',
    ],
  },
  cliente: {
    id: 'cliente',
    nome: 'Cliente',
    descricao:
      'Acesso exclusivo à tela-hub Análise Econômica e Financeira, Balanço Patrimonial, DRE, Rentabilidade e análises do hub.',
    badgeCor: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    modulosPermitidos: [
      'analise_economica_financeira',
      'cliente_balanco',
      'cliente_rentabilidade',
      'cliente_crescimento',
      'cliente_dashboard_bi',
      'cliente_indicadores',
      'cliente_agente_ia',
      'configuracoes',
      'gerencial_dre',
      'gerencial_despesas_fixas',
      'gerencial_despesas_variaveis',
      'gerencial_analise_faturamento',
      // Fluxo de Caixa (DRE): novo módulo do hub (card "fluxo-caixa") também para clientes
      'gerencial_fluxo_caixa',
      // Drill-down somente-leitura: destino dos links de código de conta do DRE
      // Gerencial e das telas de Despesas Fixas/Variáveis do hub. Sem ele, o clique
      // no código da conta navega e o ModuloRoute redireciona de volta ao hub
      // (para o cliente parece que "nada acontece").
      'gerencial_conta_detalhe',
    ],
  },
}

/**
 * Verifica se um perfil específico tem permissão para acessar determinado módulo.
 *
 * FUNÇÃO FALLBACK: usa apenas as listas estáticas deste arquivo. O app em execução
 * usa perfilTemAcessoDinamico (src/contexts/PermissoesDinamicasContext.tsx), que
 * consulta a personalização da coleção `permissoes_perfis` quando existir e cai
 * nesta função quando não há override. O admin é imune em ambos os caminhos.
 */
export function perfilTemAcesso(role: UserRole | undefined, modulo: ModuloSistema): boolean {
  const userRole = role || 'empresa'
  if (userRole === 'admin') {
    return PERFIS_ACESSO.admin.modulosPermitidos.includes(modulo)
  }
  const config = PERFIS_ACESSO[userRole] || PERFIS_ACESSO.empresa
  return config.modulosPermitidos.includes(modulo)
}

/**
 * Retorna as configurações legíveis do perfil.
 */
export function getPerfilConfig(role?: UserRole): PerfilConfig {
  const userRole = role || 'empresa'
  return PERFIS_ACESSO[userRole] || PERFIS_ACESSO.empresa
}

/**
 * Retorna a rota padrão inicial de navegação para cada perfil após login ou splash.
 */
export function getRotaInicialPorPerfil(role?: UserRole): string {
  switch (role) {
    case 'cliente':
      return '/analise-economica-financeira'
    case 'comercial':
      return '/baixa-recebiveis'
    case 'admin':
    case 'financeiro':
    case 'empresa':
    default:
      return '/dashboard'
  }
}

/**
 * Lista de todos os perfis disponíveis para formulários de seleção.
 */
export const LISTA_PERFIS = Object.values(PERFIS_ACESSO)
