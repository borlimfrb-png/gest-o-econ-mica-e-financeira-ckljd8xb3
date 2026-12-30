import type { LucideIcon } from 'lucide-react'
import {
  LayoutDashboard,
  BarChart3,
  Building2,
  PieChart,
  Tags,
  BookOpen,
  FolderTree,
  Building,
  Users,
  Shield,
  ShieldCheck,
  Network,
  FileText,
  Scale,
  Calendar,
  CheckCircle2,
  FileCheck2,
  Package,
  Layers,
  ClipboardList,
  Percent,
  Calculator,
  Presentation,
  Gauge,
  Activity,
  Coins,
  TrendingDown,
  TrendingUp,
  Clock,
  Flame,
  Target,
  Upload,
  Wrench,
  Truck,
  Bot,
  Settings,
  Bell,
  Sparkles,
  BrainCircuit,
  ShoppingCart,
  Receipt,
  Store,
  Landmark,
  RefreshCw,
  Wallet,
  Plug,
} from 'lucide-react'
import type { UserRole } from '@/types/finance'
import { perfilTemAcesso, type ModuloSistema } from '@/lib/permissoesPerfis'

export interface NavItemConfig {
  id: string
  name: string
  path: string
  icon: LucideIcon
  descricao?: string
  modulo?: ModuloSistema
  adminOnly?: boolean
  hideFinanceiro?: boolean
  hideComercial?: boolean
  badge?: string
  badgeVariant?: 'default' | 'emerald' | 'amber' | 'blue' | 'purple' | 'cyan'
  destaque?: boolean
  palavrasChave?: string[]
}

export interface NavGroupConfig {
  id: string
  label: string
  icon: LucideIcon
  tipo: 'dropdown' | 'mega' | 'link'
  path?: string // usado se for tipo 'link'
  modulo?: ModuloSistema
  adminOnly?: boolean
  hideFinanceiro?: boolean
  hideComercial?: boolean
  colunas?: {
    titulo?: string
    descricao?: string
    itens: NavItemConfig[]
  }[]
  itens?: NavItemConfig[]
  badge?: string
  subtitulo?: string
}

/**
 * Catálogo completo de itens e grupos da topbar com descrições ricas,
 * atalhos de busca rápida e suporte a mega-menu.
 */
export const MENU_GRUPOS: NavGroupConfig[] = [
  // 0. Análise Econômica e Financeira (Tela-Hub Executiva de Demonstrações Contábeis & Gerenciais)
  {
    id: 'analise-economica-financeira',
    label: 'Análise Econômica e Financeira',
    icon: Sparkles,
    tipo: 'link',
    path: '/analise-economica-financeira',
    modulo: 'analise_economica_financeira',
    badge: 'Hub',
    subtitulo: 'Balanço, DRE e Análises Gerenciais',
  },

  // 1. Dashboard (Dropdown / Mega compacto com Geral e BI)
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    tipo: 'dropdown',
    subtitulo: 'Painéis Executivos & BI',
    itens: [
      {
        id: 'dashboard-geral',
        name: 'Dashboard Geral',
        path: '/dashboard',
        icon: LayoutDashboard,
        descricao: 'Visão executiva geral, patrimônio líquido e KPIs',
        modulo: 'dashboard',
        palavrasChave: ['visão geral', 'patrimônio', 'kpi', 'receita', 'lucro'],
      },
      {
        id: 'dashboard-bi',
        name: 'Dashboard BI Interativo',
        path: '/dashboard-bi',
        icon: BarChart3,
        descricao: 'Apresentação executiva às empresas com drill-down e filtros',
        modulo: 'dashboard_bi',
        badge: 'BI',
        badgeVariant: 'amber',
        destaque: true,
        palavrasChave: ['bi', 'apresentação', 'gráficos', 'drill-down', 'filtros', 'inteligência'],
      },
    ],
  },

  // 2. Cadastros (Mega-menu organizado em colunas temáticas)
  {
    id: 'cadastros',
    label: 'Cadastros',
    icon: Building2,
    tipo: 'mega',
    subtitulo: 'Estrutura Empresarial e Contábil',
    colunas: [
      {
        titulo: 'Entidades & Estrutura',
        descricao: 'Empresas, grupos e centros de resultado',
        itens: [
          {
            id: 'cad-empresas',
            name: 'Empresas',
            path: '/empresas',
            icon: Building2,
            descricao: 'Gestão de empresas, holdings e filiais vinculadas',
            modulo: 'empresas',
            hideFinanceiro: true,
            palavrasChave: ['holding', 'cnpj', 'empresa', 'matriz', 'filial'],
          },
          {
            id: 'cad-grupos',
            name: 'Grupos de Empresas',
            path: '/cadastro/grupos-empresariais',
            icon: Network,
            descricao: 'Consolidação e agrupamento econômico de empresas',
            modulo: 'grupos_empresariais',
            hideFinanceiro: true,
            palavrasChave: ['grupo', 'grupos', 'conglomerado', 'consolidação', 'holding'],
          },
          {
            id: 'cad-centros',
            name: 'Centros de Custo',
            path: '/centros',
            icon: PieChart,
            descricao: 'Alocação de custos por unidade de negócio',
            modulo: 'centros',
            palavrasChave: ['centro de custo', 'unidade', 'departamento', 'rateio'],
          },
          {
            id: 'cad-setores',
            name: 'Setores de Mercado',
            path: '/planejamento/setores/cadastro',
            icon: Layers,
            descricao: 'Cadastro de setores, múltiplos de avaliação e benchmarks de mercado',
            modulo: 'planejamento_setores',
            badge: 'Setores',
            badgeVariant: 'blue',
            palavrasChave: [
              'setores',
              'setor',
              'cadastro setor',
              'múltiplos',
              'mercado',
              'benchmarks',
            ],
          },
        ],
      },
      {
        titulo: 'Estrutura Contábil',
        descricao: 'Plano de contas, tipos e classificação',
        itens: [
          {
            id: 'cad-tipos-despesas',
            name: 'Tipos de Despesas',
            path: '/tipos-despesas',
            icon: Tags,
            descricao: 'Categorias de despesas fixas, variáveis e operacionais',
            modulo: 'tipos_despesas',
            palavrasChave: ['despesas', 'categoria', 'custo fixo', 'custo variável'],
          },
          {
            id: 'cad-contas',
            name: 'Cadastro de Contas',
            path: '/contas',
            icon: BookOpen,
            descricao: 'Contas bancárias, caixas e contas patrimoniais',
            modulo: 'contas',
            palavrasChave: ['banco', 'caixa', 'contas bancárias', 'saldo'],
          },
          {
            id: 'cad-plano-contas',
            name: 'Plano de Contas',
            path: '/plano-contas',
            icon: FolderTree,
            descricao: 'Estruturação contábil e vínculos de centros de custo por empresa',
            modulo: 'plano_contas',
            badge: 'Contábil',
            badgeVariant: 'blue',
            palavrasChave: ['plano de contas', 'estrutura', 'vínculos', 'contabilidade'],
          },
        ],
      },
      {
        titulo: 'Consultoria & Segurança',
        descricao: 'Identidade, usuários e governança',
        itens: [
          {
            id: 'cad-minha-empresa',
            name: 'Minha Empresa',
            path: '/minha-empresa',
            icon: Building,
            descricao: 'Identidade visual, logotipo, certificado e dados fiscais',
            modulo: 'minha_empresa',
            palavrasChave: ['logo', 'certificado a1', 'dados fiscais', 'consultoria'],
          },
          {
            id: 'cad-grupos-admin',
            name: 'Grupos de Empresas',
            path: '/cadastro/grupos-empresariais',
            icon: Network,
            descricao: 'Gerenciamento de grupos econômicos e consolidação de empresas',
            modulo: 'grupos_empresariais',
            badge: 'Grupos',
            badgeVariant: 'purple',
            palavrasChave: [
              'grupo',
              'grupos',
              'econômico',
              'consolidação',
              'holding',
              'empresas participantes',
            ],
          },
          {
            id: 'cad-usuarios',
            name: 'Usuários & Permissões',
            path: '/admin/usuarios',
            icon: Users,
            descricao: 'Gestão de acessos, convites e perfis de usuário',
            adminOnly: true,
            modulo: 'admin_usuarios',
            badge: 'Admin',
            badgeVariant: 'purple',
            palavrasChave: ['permissão', 'usuários', 'convite', 'perfis', 'acesso'],
          },
          {
            id: 'cad-auditoria',
            name: 'Auditoria de Segurança',
            path: '/admin/auditoria',
            icon: Shield,
            descricao: 'Trilha de logs, verificação e monitoramento do sistema',
            adminOnly: true,
            modulo: 'admin_usuarios',
            badge: 'Admin',
            badgeVariant: 'purple',
            palavrasChave: ['segurança', 'logs', 'auditoria', 'rastreamento'],
          },
          {
            id: 'cad-otimizacao-banco',
            name: 'Otimização do Banco',
            path: '/admin/otimizacao',
            icon: Gauge,
            descricao: 'Análise e criação de índices para telas mais rápidas',
            adminOnly: true,
            modulo: 'admin_usuarios',
            badge: 'Admin',
            badgeVariant: 'purple',
            palavrasChave: [
              'otimização',
              'banco de dados',
              'índice',
              'performance',
              'lentidão',
              'velocidade',
            ],
          },
        ],
      },
    ],
  },

  // 3. Lançamentos (Dropdown rápido com Balanço e DRE)
  {
    id: 'lancamentos',
    label: 'Lançamentos',
    icon: FileText,
    tipo: 'dropdown',
    subtitulo: 'Movimentações Contábeis',
    itens: [
      {
        id: 'lanc-rapidos',
        name: 'Lançamentos Rápidos',
        path: '/lancamentos',
        icon: FileText,
        descricao: 'Entradas e saídas financeiras com categorização ágil',
        modulo: 'lancamentos',
        palavrasChave: ['lançamento', 'despesa', 'receita', 'movimentação', 'diário'],
      },
      {
        id: 'lanc-balanco-dre',
        name: 'Balanço & DRE Mensal',
        path: '__DYNAMIC_BALANCO_DRE__',
        icon: Scale,
        descricao: 'Estruturação mensal do Balanço Patrimonial e DRE',
        modulo: 'empresas',
        badge: 'Mensal',
        badgeVariant: 'emerald',
        palavrasChave: ['balanço patrimonial', 'dre mensal', 'fechamento', 'demonstração'],
      },
    ],
  },

  // 3.1. Gerencial (Menu com DRE, Análise de Faturamento, Despesas Fixas/Variáveis e Fluxo de Caixa)
  {
    id: 'gerencial',
    label: 'Gerencial',
    icon: BarChart3,
    tipo: 'dropdown',
    subtitulo: 'Demonstrações Gerenciais, Faturamento, Despesas & Fluxo de Caixa',
    itens: [
      {
        id: 'gerencial-dre',
        name: 'DRE',
        path: '/gerencial/dre',
        icon: BarChart3,
        descricao:
          'DRE gerencial matricial por período (até 12 meses) com base nos lançamentos rápidos',
        modulo: 'gerencial_dre',
        badge: 'Gerencial',
        badgeVariant: 'emerald',
        palavrasChave: [
          'dre',
          'dre gerencial',
          'demonstração do resultado',
          'receitas',
          'despesas fixas',
          'despesas variáveis',
          'lucro',
          'prejuízo',
          'comparativo',
        ],
      },
      {
        id: 'gerencial-projecao-dre',
        name: 'Projeção de DRE',
        path: '/gerencial/projecao-dre',
        icon: TrendingUp,
        descricao:
          'Projeção do resultado do exercício: meses realizados da DRE Gerencial e média mensal das rubricas para os meses restantes, com total do ano',
        modulo: 'gerencial_projecao_dre',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'projeção dre',
          'projeção de dre',
          'projecao dre',
          'projetar resultado',
          'previsão anual',
          'média mensal',
          'realizado projetado',
          'estimativa lucro',
          'projeção exercício',
        ],
      },
      {
        id: 'gerencial-comparativo-mensal',
        name: 'Comparativo DRE × Balanço',
        path: '/gerencial/comparativo-mensal',
        icon: Scale,
        descricao:
          'Comparação mês a mês (Jan–Dez) entre DRE Gerencial (Fluxo) e Balanço Patrimonial (Estoque), indicadores e gráficos integrados',
        modulo: 'gerencial_comparativo_mensal',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'comparativo dre balanço',
          'comparar dre e balanço',
          'dre e balanco mensal',
          'dre x balanço',
          'mês a mês',
          'liquidez mensal',
          'endividamento mensal',
          'roe mensal',
          'estoque e fluxo',
        ],
      },
      {
        id: 'gerencial-analise-faturamento',
        name: 'Análise de Faturamento',
        path: '/gerencial/analise-faturamento',
        icon: TrendingUp,
        descricao:
          'Análise do faturamento histórico por ano e mês, percentuais de participação e variação ano a ano de todos os anos',
        modulo: 'gerencial_analise_faturamento',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'faturamento',
          'análise de faturamento',
          'receitas todos os anos',
          'receita histórica',
          'evolução de vendas',
          'comparativo anual',
          'todos os anos',
          'percentual faturamento',
          'dre receitas',
          'faturamento anual',
        ],
      },
      {
        id: 'gerencial-despesas-fixas',
        name: 'Análise de Despesas Fixas',
        path: '/gerencial/despesas-fixas',
        icon: Tags,
        descricao:
          'Análise matricial das despesas fixas, percentuais sobre faturamento mensal e consolidação geral',
        modulo: 'gerencial_despesas_fixas',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'despesas fixas',
          'custos fixos',
          'análise despesas fixas',
          'percentual faturamento',
          'despesa fixa dre',
          'balanço gerencial',
          'faturamento mensal',
        ],
      },
      {
        id: 'gerencial-despesas-variaveis',
        name: 'Análise de Despesas Variáveis',
        path: '/gerencial/despesas-variaveis',
        icon: PieChart,
        descricao:
          'Análise matricial das despesas variáveis, percentuais sobre faturamento mensal e consolidação geral',
        modulo: 'gerencial_despesas_variaveis',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'despesas variáveis',
          'custos variáveis',
          'análise despesas variáveis',
          'percentual faturamento',
          'despesa variável dre',
          'balanço gerencial',
          'comissões',
          'fretes',
          'faturamento mensal',
        ],
      },
      {
        id: 'gerencial-comparativo-despesas',
        name: 'Comparativo Fixas × Variáveis',
        path: '/gerencial/comparativo-despesas',
        icon: Scale,
        descricao:
          'Comparativo simultâneo de Despesas Fixas vs Despesas Variáveis e apuração do peso de cada uma sobre o faturamento',
        modulo: 'gerencial_comparativo_despesas',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'comparativo fixas x variáveis',
          'fixas vs variáveis',
          'comparativo despesas',
          'peso sobre faturamento',
          'peso fixas',
          'peso variáveis',
          'diagnóstico de custos',
          'estrutura de custos',
          'faturamento mensal',
        ],
      },
      {
        id: 'gerencial-estudo-grupos',
        name: 'Estudo por Grupo de Despesas',
        path: '/gerencial/estudo-grupo-despesas',
        icon: Layers,
        descricao:
          'Estudo por grupo de despesa fixa comparado com o faturamento mensal: valor e percentual por grupo',
        modulo: 'gerencial_estudo_grupos',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'grupo de despesas',
          'estudo por grupo',
          'grupos de despesa',
          'despesas fixas por grupo',
          'percentual faturamento',
          'peso do grupo no faturamento',
          'classificação de despesas',
          'faturamento mensal',
        ],
      },
      {
        id: 'gerencial-analise-investimentos',
        name: 'Análise dos Investimentos',
        path: '/gerencial/analise-investimentos',
        icon: Percent,
        descricao:
          'Valores gastos nos centros de custo CC-127 e CC-128 com tendência mensal por período',
        modulo: 'gerencial_analise_investimentos',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'análise dos investimentos',
          'analise dos investimentos',
          'investimentos',
          'CC-127',
          'CC-128',
          'centro de custo investimentos',
        ],
      },
      {
        id: 'gerencial-analise-balanco',
        name: 'Análise do Balanço Patrimonial',
        path: '/gerencial/analise-balanco',
        icon: Scale,
        descricao:
          '9 indicadores de liquidez, endividamento e rentabilidade calculados sobre o Balanço Patrimonial e a DRE do exercício',
        modulo: 'gerencial_analise_balanco',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'análise do balanço patrimonial',
          'analise do balanco patrimonial',
          'balanço patrimonial',
          'balanco patrimonial',
          'análise de balanço',
          'indicadores de balanço',
          'liquidez corrente',
          'liquidez seca',
          'liquidez imediata',
          'liquidez geral',
          'endividamento',
          'roa',
          'roe',
        ],
      },
      {
        id: 'gerencial-margem-contribuicao',
        name: 'Margem de Contribuição',
        path: '/gerencial/margem-contribuicao',
        icon: Percent,
        descricao:
          'Margem de contribuição mês a mês (receita − despesas variáveis) com comparativo entre anos e gráfico de tendências',
        modulo: 'gerencial_margem_contribuicao',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'margem de contribuição',
          'margem contribuicao',
          'margem',
          'despesas variáveis',
          'receita menos despesas variáveis',
          'tendência margem',
          'comparativo anual margem',
          'contribuição por produto',
        ],
      },
      {
        id: 'gerencial-ponto-equilibrio',
        name: 'Ponto de Equilíbrio',
        path: '/gerencial/ponto-equilibrio',
        icon: Scale,
        descricao:
          'Ponto de equilíbrio contábil (despesas fixas ÷ margem de contribuição %), margem de segurança e grau de alavancagem operacional mês a mês',
        modulo: 'gerencial_ponto_equilibrio',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'ponto de equilíbrio',
          'ponto de equilibrio',
          'break even',
          'break-even',
          'margem de segurança',
          'margem de seguranca',
          'alavancagem operacional',
          'gao',
          'despesas fixas dividido margem',
          'receita mínima',
        ],
      },
      {
        id: 'gerencial-caixa-projetado',
        name: 'Caixa Projetado e Aging',
        path: '/gerencial/caixa-projetado',
        icon: Wallet,
        descricao:
          'Projeção de caixa de 3 a 24 meses a partir do saldo em aberto dos títulos e aging de recebíveis por faixa de atraso, com PDD sugerida',
        modulo: 'gerencial_caixa_projetado',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'caixa projetado',
          'projeção de caixa',
          'fluxo de caixa projetado',
          'aging',
          'aging de recebíveis',
          'inadimplência',
          'faixa de atraso',
          'pdd',
          'perda esperada',
          'quando o caixa aperta',
        ],
      },
      {
        id: 'gerencial-fluxo-caixa',
        name: 'Fluxo de Caixa (DRE)',
        path: '/gerencial/fluxo-caixa',
        icon: Coins,
        descricao:
          'Demonstração do fluxo de caixa estruturado por grupos DRE: operacional, financeiro e acumulado',
        modulo: 'gerencial_fluxo_caixa',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'fluxo de caixa',
          'fluxo de caixa dre',
          'geração operacional',
          'geração financeira',
          'entradas operacionais',
          'saídas operacionais',
          'acumulado',
          'tesouraria',
        ],
      },
      {
        id: 'gerencial-indicador-crescimento',
        name: 'Indicador de Crescimento',
        path: '/gerencial/indicador-crescimento',
        icon: TrendingUp,
        descricao:
          'Simulação de crescimento de faturamento, elasticidade de despesas fixas e variáveis e projeção do lucro',
        modulo: 'gerencial_indicador_crescimento',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'indicador de crescimento',
          'crescimento',
          'simulação dre',
          'simulador de crescimento',
          'projetar lucro',
          'simular faturamento',
          'elasticidade de custos',
          'despesas fixas e variáveis',
          'margem de segurança',
          'ponto de equilíbrio',
        ],
      },
      {
        id: 'gerencial-rentabilidade',
        name: 'Análise de Rentabilidade',
        path: '/gerencial/rentabilidade',
        icon: Percent,
        descricao:
          'Análise de faturamento vs lucro apurado no DRE, margens percentuais e gráfico evolutivo do período escolhido',
        modulo: 'gerencial_rentabilidade',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'análise de rentabilidade',
          'rentabilidade',
          'faturamento vs lucro',
          'lucro apurado',
          'margem sobre faturamento',
          'margens',
          'margem bruta',
          'margem operacional',
          'rentabilidade gerencial',
          'dre rentabilidade',
        ],
      },
      {
        id: 'gerencial-dashboard-bi',
        name: 'Dashboard BI Interativo',
        path: '/gerencial/dashboard-bi',
        icon: Sparkles,
        descricao:
          'Painel executivo interativo com KPIs consolidados DRE, evolução mensal, composição de despesas e margens',
        modulo: 'gerencial_dashboard_bi',
        badge: 'Novo',
        badgeVariant: 'cyan',
        destaque: true,
        palavrasChave: [
          'dashboard bi interativo',
          'dashboard bi gerencial',
          'bi interativo',
          'kpis consolidados',
          'evolução mensal faturamento',
          'faturamento vs despesas',
          'centros de custo donut',
          'painel executivo',
        ],
      },
      {
        id: 'gerencial-dashboard-executivo',
        name: 'Dashboard Executivo',
        path: '/gerencial/dashboard-executivo',
        icon: Presentation,
        descricao:
          'Dashboard executivo com KPIs consolidados, gráficos de evolução mensal, despesas e rentabilidade reagindo ao filtro global de empresa/grupo/ano',
        modulo: 'gerencial_dashboard_executivo',
        badge: 'Novo',
        badgeVariant: 'cyan',
        destaque: true,
        palavrasChave: [
          'dashboard executivo',
          'dashboard gerencial',
          'kpis executivos',
          'visão executiva',
          'resumo gerencial',
          'gráficos gerenciais',
          'evolução mensal',
          'comparativo anos',
        ],
      },
      {
        id: 'gerencial-lucratividade-centro-custo',
        name: 'Lucratividade por Centro de Custo',
        path: '/gerencial/lucratividade-centro-custo',
        icon: PieChart,
        descricao:
          'Relatório de lucratividade por centro de custo com KPIs, ranking, participação e drill-down mensal por centro, reagindo ao filtro global de empresa/grupo/ano',
        modulo: 'gerencial_lucratividade_centro',
        badge: 'Novo',
        badgeVariant: 'cyan',
        destaque: true,
        palavrasChave: [
          'lucratividade centro de custo',
          'rentabilidade centro de custo',
          'resultado por centro',
          'margem por centro',
          'ranking centros de custo',
          'drill-down centro',
        ],
      },
      {
        id: 'gerencial-indicadores',
        name: 'Indicadores',
        path: '/gerencial/indicadores',
        icon: Gauge,
        descricao:
          'Painel de indicadores financeiros clássicos (Liquidez, Endividamento, ROE, ROI, Margens e Prazos Médios)',
        modulo: 'gerencial_indicadores',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'indicadores gerenciais',
          'painel de indicadores',
          'liquidez corrente',
          'liquidez seca',
          'liquidez geral',
          'alavancagem divida pl',
          'roe',
          'roi',
          'margens',
          'prazos médios',
        ],
      },
    ],
  },

  // 4. Financeiro (Mega / Dropdown abrangente de rotinas financeiras)
  {
    id: 'financeiro',
    label: 'Financeiro',
    icon: Coins,
    tipo: 'dropdown',
    subtitulo: 'Recebíveis, Contratos & Documentos Fiscais',
    itens: [
      {
        id: 'fin-geral',
        name: 'Fluxo Financeiro',
        path: '/financeiro',
        icon: Calendar,
        descricao: 'Fluxo de caixa previsto x realizado, conciliação e calendário',
        modulo: 'financeiro',
        hideComercial: true,
        palavrasChave: ['fluxo de caixa', 'conciliação', 'contas a pagar', 'contas a receber'],
      },
      {
        id: 'fin-recebiveis',
        name: 'Baixa dos Recebíveis',
        path: '/baixa-recebiveis',
        icon: CheckCircle2,
        descricao: 'Gestão de títulos, recebimento, clientes e inadimplência',
        modulo: 'baixa_recebiveis',
        palavrasChave: ['recebíveis', 'cobrança', 'baixa de títulos', 'duplicatas', 'clientes'],
      },
      {
        id: 'fin-contratos',
        name: 'Contratos & Recorrência',
        path: '/contratos',
        icon: FileText,
        descricao: 'Contratos de prestação de serviços, parcelas e reajustes',
        modulo: 'contratos',
        palavrasChave: ['contratos', 'recorrência', 'mensalidades', 'honorários'],
      },
      {
        id: 'fin-nfse',
        name: 'Emissor NFS-e Nacional',
        path: '/notas-fiscais',
        icon: FileCheck2,
        descricao: 'Emissão de notas fiscais padrão nacional com certificado digital A1',
        modulo: 'notas_fiscais',
        badge: 'NFS-e',
        badgeVariant: 'blue',
        palavrasChave: ['nota fiscal', 'nfse', 'dps', 'danfse', 'tributos', 'emissão'],
      },
      {
        id: 'fin-nfse-validacao',
        name: 'Validação de NFS-e',
        path: '/notas-fiscais/validacao',
        icon: ShieldCheck,
        descricao:
          'Validação automática das notas fiscais e checagem de regras SEFIN / Receita Federal',
        modulo: 'notas_fiscais',
        badge: 'Novo',
        badgeVariant: 'emerald',
        palavrasChave: [
          'validação',
          'conferência',
          'sefin',
          'rejeição',
          'chave 50 dígitos',
          'nfse',
        ],
      },
    ],
  },

  // 5. Gestão Financeira (mega menu: Pedidos de Compras, Estoque, Fiscal)
  {
    id: 'gestao-financeira',
    label: 'Gestão Financeira',
    icon: Wallet,
    tipo: 'mega',
    // Módulo guarda-chuva (29/12/2026): permite ligar/desligar o grupo inteiro
    // de uma vez em Permissões por Perfil. Os itens têm módulos próprios.
    modulo: 'gestao_financeira',
    subtitulo: 'Contas, Caixa, Bancos, Compras, Estoque e Fiscal',
    colunas: [
      {
        titulo: 'Contas & Caixa',
        descricao: 'A pagar, a receber, fluxo de caixa e bancos',
        itens: [
          {
            id: 'gf-contas-pagar',
            name: 'Contas a Pagar',
            path: '/gerencial/contas-pagar',
            icon: TrendingDown,
            descricao:
              'Títulos de fornecedores amarrados ao Plano de Contas, com baixas totais/parciais e semáforo de vencimento',
            modulo: 'gerencial_contas_pagar',
            badge: 'Novo',
            badgeVariant: 'emerald',
            destaque: true,
            palavrasChave: [
              'contas a pagar',
              'títulos',
              'fornecedores',
              'pagamento',
              'baixa',
              'duplicatas a pagar',
              'vencimento',
            ],
          },
          {
            id: 'gf-contas-receber',
            name: 'Contas a Receber',
            path: '/gerencial/contas-receber',
            icon: TrendingUp,
            descricao:
              'Títulos de clientes amarrados ao Plano de Contas, com recebimentos totais/parciais e semáforo de vencimento',
            modulo: 'gerencial_contas_receber',
            badge: 'Novo',
            badgeVariant: 'emerald',
            destaque: true,
            palavrasChave: [
              'contas a receber',
              'títulos',
              'clientes',
              'recebimento',
              'baixa',
              'duplicatas a receber',
              'vencimento',
              'inadimplência',
            ],
          },
          {
            id: 'gf-fluxo-caixa',
            name: 'Fluxo de Caixa',
            path: '/gerencial/tesouraria',
            icon: Calendar,
            descricao:
              'Entradas × saídas, saldo acumulado, timeline de movimentos e baixa dos títulos',
            modulo: 'financeiro_fluxo_caixa',
            badge: 'Novo',
            badgeVariant: 'blue',
            destaque: true,
            palavrasChave: [
              'tesouraria',
              'caixa',
              'entradas',
              'saídas',
              'saldo',
              'baixar títulos',
              'movimentos',
              'lançamento manual',
            ],
          },
          {
            id: 'gf-controle-bancario',
            name: 'Controle Bancário',
            path: '/gerencial/controle-bancario',
            icon: Landmark,
            descricao:
              'Contas bancárias com saldo por banco, depósitos/retiradas, transferências e conciliação',
            modulo: 'gerencial_fin_controle_bancario',
            badge: 'Novo',
            badgeVariant: 'cyan',
            destaque: true,
            palavrasChave: [
              'controle bancário',
              'banco',
              'extrato',
              'conciliação',
              'saldo bancário',
              'transferência entre contas',
              'depósito',
              'saque',
            ],
          },
        ],
      },
      {
        titulo: 'Suprimentos',
        descricao: 'Requisição e recebimento de compras',
        itens: [
          {
            id: 'gf-pedidos-compra',
            name: 'Pedidos de Compras',
            path: '/gestao-financeira/pedidos-compra',
            icon: ClipboardList,
            descricao: 'Pedidos com fornecedor, itens, aprovação e recebimento no estoque',
            modulo: 'gestao_pedidos_compra',
            badge: 'Novo',
            badgeVariant: 'emerald',
            destaque: true,
            palavrasChave: [
              'pedido de compra',
              'compras',
              'fornecedor',
              'cotação',
              'requisição',
              'suprimentos',
            ],
          },
        ],
      },
      {
        titulo: 'Estoque & Documentos',
        descricao: 'Saldo, XML da NF-e e Contas a Pagar',
        itens: [
          {
            id: 'gf-estoque',
            name: 'Estoque de Produtos',
            path: '/gestao-financeira/estoque',
            icon: Package,
            descricao:
              'Saldo por movimentos, entrada por XML da NF-e e envio das notas ao Contas a Pagar',
            modulo: 'gestao_estoque',
            badge: 'XML',
            badgeVariant: 'blue',
            destaque: true,
            palavrasChave: [
              'estoque',
              'produto',
              'saldo',
              'inventário',
              'xml',
              'nfe',
              'nota de entrada',
              'importar nota',
            ],
          },
        ],
      },
      {
        titulo: 'Fiscal',
        descricao: 'Reforma Tributária e apuração assistida',
        itens: [
          {
            id: 'gf-fiscal',
            name: 'Fiscal',
            path: '/gestao-financeira/fiscal',
            icon: Scale,
            descricao:
              'Apuração de CBS, IBS e Imposto Seletivo na transição e acesso à Apuração Assistida',
            modulo: 'gestao_fiscal',
            badge: 'Reforma',
            badgeVariant: 'purple',
            destaque: true,
            palavrasChave: [
              'fiscal',
              'cbs',
              'ibs',
              'imposto seletivo',
              'reforma tributária',
              'apuração assistida',
              'impostos',
            ],
          },
        ],
      },
    ],
  },

  // 5. Formação de Preço (Mega menu com colunas de custos e precificação)
  {
    id: 'formacao-preco',
    label: 'Formação de Preço',
    icon: Calculator,
    tipo: 'mega',
    // Sem módulo no GRUPO de propósito (29/12/2026): o grupo só aparece se
    // algum item dele estiver liberado. Amarrar o grupo a 'formacao_preco'
    // fazia o mega-menu inteiro sumir quando só serviços ou transportes
    // estavam habilitados.
    subtitulo: 'Custos Industriais, Margens & Precificação',
    colunas: [
      {
        titulo: 'Estrutura de Custos',
        descricao: 'Insumos, fichas e tributação',
        itens: [
          {
            id: 'fp-produtos',
            name: 'Cadastro de Produtos',
            path: '/formacao-preco/produtos',
            icon: Package,
            descricao: 'Produtos acabados, famílias e precificação sugerida',
            modulo: 'formacao_preco',
            palavrasChave: ['produtos', 'catálogo', 'preço de venda', 'sku'],
          },
          {
            id: 'fp-materia-prima',
            name: 'Matéria Prima & Insumos',
            path: '/formacao-preco/materia-prima',
            icon: Layers,
            descricao: 'Custos unitários, curva ABC e controle de insumos',
            modulo: 'formacao_preco',
            palavrasChave: ['matéria prima', 'insumos', 'estoque', 'curva abc', 'custo'],
          },
          {
            id: 'fp-fichas-tecnicas',
            name: 'Ficha Técnica de Custo',
            path: '/formacao-preco/fichas-tecnicas',
            icon: ClipboardList,
            descricao: 'Composição de materiais, mão de obra e custos indiretos',
            modulo: 'formacao_preco',
            palavrasChave: ['ficha técnica', 'bom', 'composição', 'custo direto'],
          },
        ],
      },
      {
        titulo: 'Precificação & Simulação',
        descricao: 'Cálculo de mark-up e impostos',
        itens: [
          {
            id: 'fp-impostos',
            name: 'Configuração de Impostos',
            path: '/formacao-preco/impostos',
            icon: Percent,
            descricao: 'Alíquotas fiscais, regime de tributação e encargos sobre preço',
            modulo: 'formacao_preco',
            palavrasChave: ['impostos sobre venda', 'icms', 'pis', 'cofins', 'iss'],
          },
          {
            id: 'fp-simulador',
            name: 'Simulador de Preços & Mark-Up',
            path: '/formacao-preco/simulador',
            icon: Calculator,
            descricao: 'Simulação interativa com mark-up divisor e margem líquida alvo',
            modulo: 'formacao_preco',
            badge: 'Simulador',
            badgeVariant: 'amber',
            destaque: true,
            palavrasChave: [
              'mark-up',
              'simulador',
              'margem alvo',
              'preço sugerido',
              'ponto de lucro',
            ],
          },
          {
            id: 'fp-servicos',
            name: 'Formação de Preço de Serviços',
            path: '/formacao-preco/servicos',
            icon: Wrench,
            descricao: 'Hora técnica, mark-up divisor, simulador e ponto de equilíbrio de serviços',
            modulo: 'formacao_preco_servicos',
            palavrasChave: [
              'serviços',
              'consultoria',
              'hora técnica',
              'horas produtivas',
              'custo hora',
              'preço de serviço',
              'ponto de equilíbrio',
            ],
          },
          {
            id: 'fp-transportes',
            name: 'Formação de Preço - Transportes',
            path: '/formacao-preco/transportes',
            icon: Truck,
            descricao:
              'Preço do quilômetro por veículo: custos fixos e variáveis, impostos por regime, prazo de recebimento do frete e margem',
            modulo: 'formacao_preco_transportes',
            badge: 'Novo',
            badgeVariant: 'blue',
            destaque: true,
            palavrasChave: [
              'transportes',
              'frete',
              'quilômetro',
              'km rodado',
              'caminhão',
              'veículo',
              'custo por km',
              'combustível',
              'icms sobre frete',
            ],
          },
        ],
      },
    ],
  },

  // 6. Indicadores (Mega-menu amplo categorizado por perspectiva analítica)
  {
    id: 'indicadores',
    label: 'Indicadores',
    icon: Gauge,
    tipo: 'mega',
    subtitulo: 'Diagnóstico Financeiro & Métricas Econômicas',
    colunas: [
      {
        titulo: 'Apresentação & Painéis',
        descricao: 'Visões consolidadas e benchmarks',
        itens: [
          {
            id: 'ind-apresentacao',
            name: 'Apresentação de Indicadores',
            path: '/indicadores/apresentacao',
            icon: Presentation,
            descricao: 'Catálogo educativo e apresentação executiva dos KPIs',
            modulo: 'indicadores',
            badge: 'Apresentação',
            badgeVariant: 'emerald',
            destaque: true,
            palavrasChave: ['apresentação', 'guia', 'fórmulas', 'educativo', 'catálogo'],
          },
          {
            id: 'ind-painel',
            name: 'Painel & Benchmarks',
            path: '/indicadores/painel',
            icon: Gauge,
            descricao: 'Quadro geral com metas setoriais e comparação com o mercado',
            modulo: 'indicadores',
            palavrasChave: ['benchmarks', 'mercado', 'setor', 'painel geral', 'radar'],
          },
          {
            id: 'ind-valuation',
            name: 'Valuation da Empresa',
            path: '/indicadores/valuation',
            icon: TrendingUp,
            descricao: 'Avaliação patrimonial por Fluxo de Caixa Descontado e Múltiplos',
            modulo: 'indicadores_valuation',
            badge: 'Valuation',
            badgeVariant: 'purple',
            palavrasChave: ['valuation', 'fluxo de caixa descontado', 'fcd', 'valor da empresa'],
          },
          {
            id: 'ind-kanitz',
            name: 'Termômetro de Insolvência (Kanitz)',
            path: '/indicadores/kanitz',
            icon: Flame,
            descricao: 'Índice de solvência e saúde financeira preditiva',
            modulo: 'indicadores',
            palavrasChave: ['kanitz', 'falência', 'insolvência', 'solvência', 'risco'],
          },
        ],
      },
      {
        titulo: 'Liquidez & Capital',
        descricao: 'Fluxo, giro e endividamento',
        itens: [
          {
            id: 'ind-liquidez',
            name: 'Indicadores de Liquidez',
            path: '/indicadores/liquidez',
            icon: Activity,
            descricao: 'Liquidez Corrente, Seca, Imediata e Geral',
            modulo: 'indicadores',
            palavrasChave: ['liquidez corrente', 'liquidez seca', 'liquidez imediata'],
          },
          {
            id: 'ind-capital-giro',
            name: 'Capital de Giro (NCG)',
            path: '/indicadores/capital-giro',
            icon: Coins,
            descricao: 'Necessidade de Capital de Giro e Saldo de Tesouraria',
            modulo: 'indicadores',
            palavrasChave: ['ncg', 'capital de giro', 'tesouraria', 'ciclo financeiro'],
          },
          {
            id: 'ind-endividamento',
            name: 'Indicadores de Endividamento',
            path: '/indicadores/endividamento',
            icon: TrendingDown,
            descricao: 'Grau de endividamento, perfil e alavancagem',
            modulo: 'indicadores',
            palavrasChave: ['dívida', 'endividamento', 'passivo', 'alavancagem'],
          },
          {
            id: 'ind-estrutura',
            name: 'Estrutura de Capital',
            path: '/indicadores/estrutura-capital',
            icon: Building2,
            descricao: 'Composição das fontes de recursos próprios e de terceiros',
            modulo: 'indicadores',
            palavrasChave: ['recursos próprios', 'terceiros', 'patrimônio'],
          },
        ],
      },
      {
        titulo: 'Resultados & Eficiência',
        descricao: 'Rentabilidade, margens e equilíbrio',
        itens: [
          {
            id: 'ind-rentabilidade',
            name: 'Indicadores de Rentabilidade',
            path: '/indicadores/rentabilidade',
            icon: TrendingUp,
            descricao: 'ROE, ROA, Margem Bruta, Operacional e Líquida',
            modulo: 'indicadores',
            palavrasChave: ['roe', 'roa', 'margem líquida', 'lucratividade'],
          },
          {
            id: 'ind-ebitda',
            name: 'EBITDA (LAJIDA)',
            path: '/indicadores/ebitda',
            icon: TrendingUp,
            descricao: 'Geração operacional de caixa e margem EBITDA',
            modulo: 'indicadores',
            palavrasChave: ['ebitda', 'lajida', 'geração de caixa', 'caixa operacional'],
          },
          {
            id: 'ind-eficiencia',
            name: 'Eficiência Operacional',
            path: '/indicadores/eficiencia-operacional',
            icon: Clock,
            descricao: 'Prazos médios de estocagem, recebimento e pagamento (PME, PMR, PMP)',
            modulo: 'indicadores',
            palavrasChave: ['pme', 'pmr', 'pmp', 'ciclo operacional', 'giro de estoques'],
          },
          {
            id: 'ind-ponto-equilibrio',
            name: 'Ponto de Equilíbrio (Break-Even)',
            path: '/indicadores/ponto-equilibrio',
            icon: Scale,
            descricao: 'Ponto de equilíbrio contábil, econômico e financeiro',
            modulo: 'indicadores',
            palavrasChave: ['break even', 'ponto de equilíbrio', 'margem de segurança'],
          },
          {
            id: 'ind-economicos',
            name: 'Indicadores Econômicos Avançados',
            path: '/indicadores/economicos',
            icon: TrendingUp,
            descricao: 'Análise aprofundada de valor econômico e produtividade',
            modulo: 'indicadores',
            palavrasChave: ['eva', 'econômicos', 'produtividade'],
          },
        ],
      },
    ],
  },

  // 7. Planejamento (Dropdown com BSC)
  {
    id: 'planejamento',
    label: 'Planejamento',
    icon: Target,
    tipo: 'dropdown',
    subtitulo: 'Estratégia & Metas Empresariais',
    itens: [
      {
        id: 'plan-bsc',
        name: 'Balanced Scorecard (BSC)',
        path: '/planejamento/bsc',
        icon: Target,
        descricao: 'Gestão estratégica em 4 perspectivas com metas e planos de ação',
        modulo: 'planejamento',
        badge: 'BSC',
        badgeVariant: 'blue',
        palavrasChave: ['bsc', 'scorecard', 'metas', 'iniciativas', 'planos de ação', 'estratégia'],
      },
      {
        id: 'plan-setores',
        name: 'Setores (Mercado)',
        path: '/planejamento/setores',
        icon: Layers,
        descricao: 'Visão setorial, múltiplos de valuation e comparativo das empresas vs mercado',
        modulo: 'planejamento_setores',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'setores',
          'mercado',
          'setor',
          'segmento',
          'múltiplos',
          'benchmarks',
          'ebitda',
        ],
      },
      {
        id: 'plan-cadastro-setores',
        name: 'Cadastro de Setores',
        path: '/planejamento/setores/cadastro',
        icon: Layers,
        descricao: 'Gerenciar catálogo de setores, múltiplos de mercado e faixas financeiras',
        modulo: 'planejamento_setores',
        palavrasChave: ['setores', 'cadastro setores', 'mercado', 'setor', 'múltiplos'],
      },
      {
        id: 'plan-analise-geral',
        name: 'Análise Geral',
        path: '/planejamento/analise-geral',
        icon: Gauge,
        descricao:
          'Diagnóstico dos 29 indicadores com Faturamento, Lucro e Fluxo de Caixa resumidos, apontando o que está bom/ruim e o plano de ação para melhorar caixa e lucro',
        modulo: 'planejamento',
        palavrasChave: [
          'análise geral',
          '29 indicadores',
          'diagnóstico',
          'plano de ação',
          'fluxo de caixa',
          'lucro',
          'faturamento',
          'semáforo',
        ],
      },
      {
        id: 'plan-economico',
        name: 'PLANEJAMENTO ECONÔMICO',
        path: '/planejamento/economico',
        icon: BrainCircuit,
        descricao:
          'Agente de IA que analisa o DRE Gerencial (3 anos + atual) conta por conta, cruza com benchmarks do setor e projeta cada conta para o próximo ano',
        modulo: 'planejamento',
        badge: 'IA',
        badgeVariant: 'purple',
        palavrasChave: [
          'planejamento econômico',
          'projeção',
          'orçamento',
          'agente de ia',
          'borlim',
          'dre gerencial',
          'benchmark',
          'próximo ano',
          'projeta contas',
        ],
      },
      {
        id: 'plan-financeiro-12m',
        name: 'Planejamento Financeiro 12 Meses',
        path: '/gerencial/planejamento-financeiro-12-meses',
        icon: BrainCircuit,
        descricao:
          'Projeção de 12 meses montada a partir do histórico real do DRE Gerencial: receita, despesas, resultado e caixa acumulado com premissas ajustáveis',
        modulo: 'gerencial_planejamento_financeiro_12m',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'planejamento financeiro',
          '12 meses',
          'projeção',
          'orçamento',
          'fluxo de caixa',
          'caixa acumulado',
          'premissas',
          'investimentos',
        ],
      },
      {
        id: 'gerencial-dashboard-kpis-projetados',
        name: 'Dashboard de KPIs Projetados',
        path: '/gerencial/dashboard-kpis-projetados',
        icon: Gauge,
        descricao:
          'KPIs da projeção (receita, despesas, resultado, margem, ponto de equilíbrio, caixa e liquidez) com cenários, comparativo Projetado × Realizado e semáforo de desvio por mês',
        modulo: 'gerencial_dashboard_kpis_projetados',
        badge: 'Novo',
        badgeVariant: 'blue',
        palavrasChave: [
          'kpis projetados',
          'dashboard de kpis',
          'projeção',
          'cenários',
          'projetado realizado',
          'semáforo',
          'desvio',
          'ponto de equilíbrio',
          'liquidez',
          'caixa acumulado',
        ],
      },
    ],
  },

  // 8. Relatórios (Dropdown com Executivos e Consolidado Anual)
  {
    id: 'relatorios',
    label: 'Relatórios',
    icon: FileText,
    tipo: 'dropdown',
    subtitulo: 'Demonstrações & Pareceres Oficiais',
    itens: [
      {
        id: 'rel-executivos',
        name: 'Relatórios Executivos',
        path: '/relatorios',
        icon: FileText,
        descricao: 'Impressão e exportação de Balanço, DRE e Parecer Executivo',
        modulo: 'relatorios',
        palavrasChave: ['relatório', 'parecer', 'impressão a4', 'pdf', 'demonstrativos'],
      },
      {
        id: 'rel-anual',
        name: 'Relatório Consolidado Anual',
        path: '/relatorio-anual',
        icon: Calendar,
        descricao: 'Visão comparativa de 12 meses por tipo de conta com exportação CSV',
        modulo: 'relatorio_anual',
        palavrasChave: ['anual', '12 meses', 'comparativo anual', 'exportar csv'],
      },
    ],
  },

  // 9. Análise Tributária (Dropdown com Simulador de Regimes e Reforma Tributária)
  {
    id: 'analise-tributaria',
    label: 'Análise Tributária',
    icon: Calculator,
    tipo: 'dropdown',
    modulo: 'analise_tributaria',
    subtitulo: 'Simulador de Regimes & Reforma Tributária (CBS/IBS)',
    itens: [
      {
        id: 'trib-regimes',
        name: 'Simulador de Regimes',
        path: '/analise-tributaria',
        icon: Calculator,
        descricao: 'Comparativo entre Simples Nacional, Lucro Presumido e Lucro Real',
        modulo: 'analise_tributaria',
        palavrasChave: [
          'tributos',
          'impostos',
          'simulador de regimes',
          'simples nacional',
          'lucro presumido',
          'lucro real',
          'carga tributária',
        ],
      },
      {
        id: 'trib-reforma',
        name: 'Reforma Tributária',
        path: '/reforma-tributaria',
        icon: Scale,
        descricao: 'Cálculo de CBS (8,8%) e IBS (17,68%) com DRE e Centro de Custo CC-018',
        modulo: 'analise_tributaria',
        badge: 'LC 214/2025',
        badgeVariant: 'blue',
        destaque: true,
        palavrasChave: [
          'reforma tributária',
          'cbs',
          'ibs',
          'iva',
          'cc-018',
          'centro de custo cc-018',
          'crédito cbs',
          'crédito ibs',
          'lc 214',
          'imposto sobre valor agregado',
          'não-cumulativo',
        ],
      },
      {
        id: 'trib-calculadora',
        name: 'Calculadora',
        path: '/analise-tributaria/calculadora',
        icon: Calculator,
        descricao:
          'CBS, IBS e Imposto Seletivo no motor oficial da Receita Federal, com memória de cálculo',
        modulo: 'analise_tributaria',
        badge: 'Motor oficial',
        badgeVariant: 'emerald',
        palavrasChave: [
          'calculadora',
          'calculadora reforma',
          'cbs',
          'ibs',
          'imposto seletivo',
          'motor oficial',
          'receita federal',
          'ncm',
          'nbs',
          'cclasstrib',
          'cst',
          'memória de cálculo',
          'alíquota efetiva',
          'simulador cbs ibs',
        ],
      },
    ],
  },
  {
    id: 'ecommerce',
    label: 'E-Commerce',
    icon: ShoppingCart,
    tipo: 'dropdown',
    modulo: 'ecommerce',
    subtitulo: 'Conciliação de Repasses dos Marketplaces',
    itens: [
      {
        id: 'ecom-conciliacao',
        name: 'Conciliação de Repasses',
        path: '/ecommerce',
        icon: ShoppingCart,
        descricao: 'Pedido a pedido: o que cada canal deveria repassar x o que efetivamente pagou',
        modulo: 'ecommerce',
        badge: 'Novo',
        badgeVariant: 'emerald',
        destaque: true,
        palavrasChave: [
          'ecommerce',
          'e-commerce',
          'marketplace',
          'marketplaces',
          'mercado livre',
          'shopee',
          'amazon',
          'magalu',
          'tiktok shop',
          'conciliação',
          'repasse',
          'repasses',
          'comissão',
          'taxa',
          'divergência',
          'vendas online',
        ],
      },
      {
        id: 'ecom-pedidos',
        name: 'Pedidos',
        path: '/ecommerce/pedidos',
        icon: Package,
        descricao: 'Pedidos vendidos por canal, com total e taxas cobradas',
        modulo: 'ecommerce',
        palavrasChave: ['pedidos', 'vendas', 'canal', 'marketplace', 'loja'],
      },
      {
        id: 'ecom-repasses',
        name: 'Repasses',
        path: '/ecommerce/repasses',
        icon: Receipt,
        descricao: 'Extrato de repasses dos canais: venda, comissão, frete, taxa e estorno',
        modulo: 'ecommerce',
        palavrasChave: ['repasse', 'extrato', 'lançamentos', 'comissão', 'estorno', 'taxa'],
      },
      {
        id: 'ecom-canais',
        name: 'Canais de Venda',
        path: '/ecommerce/canais',
        icon: Store,
        descricao: 'Marketplaces da empresa e comissão padrão de cada canal',
        modulo: 'ecommerce',
        palavrasChave: ['canais', 'marketplaces', 'mercado livre', 'shopee', 'amazon', 'loja'],
      },
      {
        id: 'ecom-marketplace',
        name: 'Marketplace',
        path: '/ecommerce/marketplace',
        icon: Plug,
        descricao: 'Cadastro das plataformas de venda com as credenciais do aplicativo (admin)',
        modulo: 'ecommerce',
        adminOnly: true,
        badge: 'Admin',
        badgeVariant: 'purple',
        palavrasChave: [
          'marketplace',
          'plataformas',
          'credenciais',
          'client id',
          'client secret',
          'app',
          'integracao',
          'api',
          'mercadolivre',
          'shopee',
          'tiktok',
          'amazon',
          'magalu',
        ],
      },
      {
        id: 'ecom-integracoes',
        name: 'Integrações',
        path: '/ecommerce/integracoes',
        icon: RefreshCw,
        descricao:
          'Conectar a conta de vendedor dos marketplaces para importar pedidos e taxas por API',
        modulo: 'ecommerce',
        badge: 'API',
        badgeVariant: 'blue',
        destaque: true,
        palavrasChave: [
          'integração',
          'integracoes',
          'api',
          'sincronizar',
          'importar pedidos',
          'marketplace',
          'conectar',
          'oauth',
        ],
      },
    ],
  },
  {
    id: 'importacao',
    label: 'Importação',
    icon: Upload,
    tipo: 'dropdown',
    modulo: 'importacao',
    subtitulo: 'Carga de Dados',
    itens: [
      {
        id: 'importacao-geral',
        name: 'Importação de Dados',
        path: '/importacao',
        icon: Upload,
        descricao: 'Excel, PDF para Excel, balancetes e lançamentos com IA',
        modulo: 'importacao',
        palavrasChave: ['importar', 'excel', 'pdf', 'balancete', 'ocr', 'lancamentos'],
      },
      {
        id: 'importacao-despesas-ia',
        name: 'Despesas (IA)',
        path: '/importacao/despesas-ia',
        icon: Bot,
        descricao: 'Importação de despesas assistida por IA (PDF, imagem ou extrato)',
        modulo: 'importacao_despesas_ia',
        badge: 'IA',
        badgeVariant: 'purple',
        palavrasChave: [
          'despesas ia',
          'importar despesas',
          'ia',
          'extrato',
          'classificação automática',
          'plano de contas',
        ],
      },
    ],
  },
  // Acesso universal: troca da própria senha vale para QUALQUER usuário autenticado
  // (admin, empresa, financeiro, comercial e cliente) — sem exceção de perfil.
  {
    id: 'configuracoes',
    label: 'Configurações',
    icon: Settings,
    tipo: 'link',
    path: '/configuracoes',
    modulo: 'configuracoes',
    badge: 'Conta',
    subtitulo: 'Perfil, troca de senha e preferências da conta',
  },
  {
    id: 'agente-ia',
    label: 'Agente IA',
    icon: Sparkles,
    tipo: 'link',
    path: '/agente-ia',
    modulo: 'agente_ia',
    badge: 'IA',
    subtitulo: 'Diagnóstico Inteligente',
  },
]

/**
 * Filtra grupos e itens baseado nas permissões do perfil atual.
 */
export function filtrarMenuPorPerfil(
  grupos: NavGroupConfig[],
  role: UserRole | undefined,
  isAdmin: boolean,
  balancoDreUrl: string,
  temAcesso?: (modulo: ModuloSistema) => boolean,
): NavGroupConfig[] {
  // Função de acesso injetável: o app passa perfilTemAcessoDinamico (permite a
  // personalização por perfil da coleção permissoes_perfis); sem injeção usa o
  // fallback estático de permissoesPerfis.ts.
  const podeAcessar = temAcesso || ((m: ModuloSistema) => perfilTemAcesso(role, m))
  const isFinanceiro = role === 'financeiro'
  const isComercial = role === 'comercial'
  const isCliente = role === 'cliente'

  // Perfil Cliente: Acesso estritamente restrito à tela-hub e aos destinos liberados
  if (isCliente) {
    return [
      {
        id: 'analise-economica-financeira',
        label: 'Análise Econômica e Financeira',
        icon: Sparkles,
        tipo: 'link',
        path: '/analise-economica-financeira',
        modulo: 'analise_economica_financeira',
        badge: 'Hub',
        subtitulo: 'Balanço, DRE e Análises Gerenciais',
      },
      {
        id: 'cliente-destinos',
        label: 'Demonstrações & Análises',
        icon: BarChart3,
        tipo: 'dropdown',
        subtitulo: 'Atalhos diretos das demonstrações contábeis e gerenciais',
        itens: [
          {
            id: 'cliente-balanco',
            name: 'Balanço Patrimonial',
            path: '/cliente/balanco',
            icon: Scale,
            descricao: 'Estrutura de Ativo, Passivo e Patrimônio Líquido',
            modulo: 'cliente_balanco',
            badge: 'Balanço',
            badgeVariant: 'cyan',
          },
          {
            id: 'cliente-dre',
            name: 'DRE Gerencial',
            path: '/gerencial/dre',
            icon: BarChart3,
            descricao: 'Demonstração do Resultado do Exercício mensal',
            modulo: 'gerencial_dre',
            badge: 'Gerencial',
            badgeVariant: 'emerald',
          },
          {
            id: 'cliente-despesas-fixas',
            name: 'Despesas Fixas',
            path: '/gerencial/despesas-fixas',
            icon: Tags,
            descricao: 'Análise matricial de despesas fixas recorrentes',
            modulo: 'gerencial_despesas_fixas',
            badge: 'Fixas',
            badgeVariant: 'blue',
          },
          {
            id: 'cliente-despesas-variaveis',
            name: 'Despesas Variáveis',
            path: '/gerencial/despesas-variaveis',
            icon: PieChart,
            descricao: 'Custos variáveis, fretes, comissões e taxas de venda',
            modulo: 'gerencial_despesas_variaveis',
            badge: 'Variáveis',
            badgeVariant: 'amber',
          },
          {
            id: 'cliente-faturamento',
            name: 'Análise de Faturamento',
            path: '/gerencial/analise-faturamento',
            icon: TrendingUp,
            descricao: 'Histórico plurianual de faturamento e evolução de vendas',
            modulo: 'gerencial_analise_faturamento',
            badge: 'Faturamento',
            badgeVariant: 'emerald',
          },
          {
            id: 'cliente-rentabilidade',
            name: 'Análise de Rentabilidade',
            path: '/cliente/rentabilidade',
            icon: Percent,
            descricao: 'Faturamento vs lucro apurado, margens de rentabilidade e gráficos',
            modulo: 'cliente_rentabilidade',
            badge: 'Rentabilidade',
            badgeVariant: 'emerald',
            destaque: true,
          },
          {
            id: 'cliente-crescimento',
            name: 'Indicador de Crescimento',
            path: '/cliente/crescimento',
            icon: TrendingUp,
            descricao: 'Evolução de faturamento, taxas de crescimento mês a mês e comparativos',
            modulo: 'cliente_crescimento',
            badge: 'Crescimento',
            badgeVariant: 'cyan',
            destaque: true,
          },
          {
            id: 'cliente-agente-ia',
            name: 'Agente de IA Borlim',
            path: '/cliente/agente-ia',
            icon: Bot,
            descricao: 'Consultoria econômica e financeira com histórico por empresa ativa',
            modulo: 'cliente_agente_ia',
            badge: 'IA Borlim',
            badgeVariant: 'purple',
            destaque: true,
          },
        ],
      },
      {
        id: 'cliente-configuracoes',
        label: 'Configurações',
        icon: Settings,
        tipo: 'link',
        path: '/configuracoes',
        modulo: 'configuracoes',
        badge: 'Conta',
        subtitulo: 'Perfil, troca de senha e preferências da conta',
      },
    ]
  }

  const resolvePath = (p: string) => (p === '__DYNAMIC_BALANCO_DRE__' ? balancoDreUrl : p)

  const resolveItem = (item: NavItemConfig): NavItemConfig | null => {
    if (item.adminOnly && !isAdmin) return null
    if (isFinanceiro && item.hideFinanceiro) return null
    if (isComercial && item.hideComercial) return null
    if (item.modulo && !podeAcessar(item.modulo)) return null

    return {
      ...item,
      path: resolvePath(item.path),
    }
  }

  return grupos
    .map((grupo) => {
      if (grupo.adminOnly && !isAdmin) return null
      if (isFinanceiro && grupo.hideFinanceiro) return null
      if (isComercial && grupo.hideComercial) return null
      if (grupo.modulo && !podeAcessar(grupo.modulo)) return null

      // Se for link direto
      if (grupo.tipo === 'link') {
        return grupo
      }

      // Se for mega-menu com colunas
      if (grupo.tipo === 'mega' && grupo.colunas) {
        const colunasFiltradas = grupo.colunas
          .map((col) => {
            const itensValidos = col.itens
              .map(resolveItem)
              .filter((it): it is NavItemConfig => it !== null)
            return {
              ...col,
              itens: itensValidos,
            }
          })
          .filter((col) => col.itens.length > 0)

        if (colunasFiltradas.length === 0) return null
        return {
          ...grupo,
          colunas: colunasFiltradas,
        }
      }

      // Se for dropdown com lista direta de itens
      if (grupo.itens) {
        const itensValidos = grupo.itens
          .map(resolveItem)
          .filter((it): it is NavItemConfig => it !== null)
        if (itensValidos.length === 0) return null
        return {
          ...grupo,
          itens: itensValidos,
        }
      }

      return null
    })
    .filter((g): g is NavGroupConfig => g !== null)
}

/**
 * Coleta todos os itens navegáveis permitidos em formato plano
 * para a Busca de Comandos (Ctrl+K).
 */
export function extrairTodosItensNavegaveis(
  gruposFiltrados: NavGroupConfig[],
): (NavItemConfig & { grupoLabel: string; grupoId: string })[] {
  const lista: (NavItemConfig & { grupoLabel: string; grupoId: string })[] = []

  for (const grupo of gruposFiltrados) {
    if (grupo.tipo === 'link' && grupo.path) {
      lista.push({
        id: grupo.id,
        name: grupo.label,
        path: grupo.path,
        icon: grupo.icon,
        descricao: grupo.subtitulo,
        badge: grupo.badge,
        grupoLabel: 'Acesso Direto',
        grupoId: grupo.id,
      })
      continue
    }

    if (grupo.colunas) {
      for (const col of grupo.colunas) {
        for (const item of col.itens) {
          lista.push({
            ...item,
            grupoLabel: `${grupo.label}${col.titulo ? ` · ${col.titulo}` : ''}`,
            grupoId: grupo.id,
          })
        }
      }
    }

    if (grupo.itens) {
      for (const item of grupo.itens) {
        lista.push({
          ...item,
          grupoLabel: grupo.label,
          grupoId: grupo.id,
        })
      }
    }
  }

  return lista
}
