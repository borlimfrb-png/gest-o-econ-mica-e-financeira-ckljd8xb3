/* Main App Component - Sistema de Gestão Econômica e Financeira */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { FilterProvider } from '@/contexts/FilterContext'
import { FerramentasProvider } from '@/contexts/FerramentasContext'
import {
  PermissoesDinamicasProvider,
  usePermissoesDinamicas,
} from '@/contexts/PermissoesDinamicasContext'
import { MinhaEmpresaProvider } from '@/contexts/MinhaEmpresaContext'
import {
  perfilTemAcesso,
  getRotaInicialPorPerfil,
  type ModuloSistema,
} from '@/lib/permissoesPerfis'
import { useFerramentas } from '@/contexts/FerramentasContext'
import { ShieldAlert } from 'lucide-react'

import { lazy, Suspense, useRef } from 'react'

import Index from './pages/Index'
import Layout from './components/Layout'
import WelcomeSplash, { hasSeenSplashThisSession } from './pages/WelcomeSplash'

const AnaliseEconomicaFinanceira = lazy(() => import('./pages/AnaliseEconomicaFinanceira'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const DashboardBi = lazy(() => import('./pages/DashboardBi'))
const Empresas = lazy(() => import('./pages/Empresas'))
const Centros = lazy(() => import('./pages/Centros'))
const AnaliseEmpresa = lazy(() => import('./pages/AnaliseEmpresa'))
const TiposDespesas = lazy(() => import('./pages/TiposDespesas'))
const Contas = lazy(() => import('./pages/Contas'))
const PlanoContas = lazy(() => import('./pages/PlanoContas'))
const Lancamentos = lazy(() => import('./pages/Lancamentos'))
const DreGerencial = lazy(() => import('./pages/DreGerencial'))
const ProjecaoDre = lazy(() => import('./pages/ProjecaoDre'))
const DespesasFixasAnalise = lazy(() => import('./pages/DespesasFixasAnalise'))
const DespesasVariaveisAnalise = lazy(() => import('./pages/DespesasVariaveisAnalise'))
const EstudoGrupoDespesas = lazy(() => import('./pages/EstudoGrupoDespesas'))
const AnaliseInvestimentos = lazy(() => import('./pages/AnaliseInvestimentos'))
const AnaliseBalancoPatrimonial = lazy(() => import('./pages/AnaliseBalancoPatrimonial'))
const MargemContribuicao = lazy(() => import('./pages/MargemContribuicao'))
const PontoEquilibrio = lazy(() => import('./pages/PontoEquilibrio'))
const AnaliseFaturamento = lazy(() => import('./pages/AnaliseFaturamento'))
const ComparativoDespesasAnalise = lazy(() => import('./pages/ComparativoDespesasAnalise'))
const FluxoCaixaDre = lazy(() => import('./pages/FluxoCaixaDre'))
const IndicadorCrescimento = lazy(() => import('./pages/IndicadorCrescimento'))
const AnaliseRentabilidade = lazy(() => import('./pages/AnaliseRentabilidade'))
const ContaDetalheGerencial = lazy(() => import('./pages/ContaDetalheGerencial'))
const ClienteRentabilidade = lazy(() => import('./pages/ClienteRentabilidade'))
const ClienteBalanco = lazy(() => import('./pages/ClienteBalanco'))
const ClienteCrescimento = lazy(() => import('./pages/ClienteCrescimento'))
const GerencialDashboardExecutivo = lazy(() => import('./pages/GerencialDashboardExecutivo'))
const LucratividadeCentroCusto = lazy(() => import('./pages/LucratividadeCentroCusto'))
const GerencialDashboardBi = lazy(() => import('./pages/GerencialDashboardBi'))
const ClienteDashboardBi = lazy(() => import('./pages/ClienteDashboardBi'))
const GerencialIndicadores = lazy(() => import('./pages/GerencialIndicadores'))
const ClienteIndicadores = lazy(() => import('./pages/ClienteIndicadores'))
const GerencialTermometroInsolvencia = lazy(() => import('./pages/GerencialTermometroInsolvencia'))
const GerencialIndicadoresAvancados = lazy(() => import('./pages/GerencialIndicadoresAvancados'))
const ComparativoMensalDreBalanco = lazy(() => import('./pages/ComparativoMensalDreBalanco'))
const Financeiro = lazy(() => import('./pages/Financeiro'))
const GerencialContasPagar = lazy(() => import('./pages/GerencialContasPagar'))
const GerencialContasReceber = lazy(() => import('./pages/GerencialContasReceber'))
const GerencialControleBancario = lazy(() => import('./pages/GerencialControleBancario'))
const GerencialFluxoCaixa = lazy(() => import('./pages/GerencialFluxoCaixa'))
const CaixaProjetado = lazy(() => import('./pages/CaixaProjetado'))
const BaixaRecebiveis = lazy(() => import('./pages/BaixaRecebiveis'))
const Contratos = lazy(() => import('./pages/Contratos'))
const NotasFiscais = lazy(() => import('./pages/NotasFiscais'))
const ValidacaoNfse = lazy(() => import('./pages/ValidacaoNfse'))
const Relatorios = lazy(() => import('./pages/Relatorios'))
const CadastroProdutos = lazy(() => import('./pages/CadastroProdutos'))
const CadastroMateriaPrima = lazy(() => import('./pages/CadastroMateriaPrima'))
const CadastroFichaTecnica = lazy(() => import('./pages/CadastroFichaTecnica'))
const Impostos = lazy(() => import('./pages/Impostos'))
const SimuladorPrecos = lazy(() => import('./pages/SimuladorPrecos'))
const FormacaoPrecoServicos = lazy(() => import('./pages/FormacaoPrecoServicos'))
const FormacaoPrecoTransportes = lazy(() => import('./pages/FormacaoPrecoTransportes'))
const RelatorioAnual = lazy(() => import('./pages/RelatorioAnual'))
const IndicadoresApresentacao = lazy(() => import('./pages/IndicadoresApresentacao'))
const IndicadoresLiquidez = lazy(() => import('./pages/IndicadoresLiquidez'))
const IndicadoresCapitalGiro = lazy(() => import('./pages/IndicadoresCapitalGiro'))
const IndicadoresEndividamento = lazy(() => import('./pages/IndicadoresEndividamento'))
const IndicadoresRentabilidade = lazy(() => import('./pages/IndicadoresRentabilidade'))
const IndicadoresEstruturaCapital = lazy(() => import('./pages/IndicadoresEstruturaCapital'))
const IndicadoresEbitda = lazy(() => import('./pages/IndicadoresEbitda'))
const IndicadoresEficienciaOperacional = lazy(
  () => import('./pages/IndicadoresEficienciaOperacional'),
)
const PainelIndicadores = lazy(() => import('./pages/PainelIndicadores'))
const IndicadoresEconomicos = lazy(() => import('./pages/IndicadoresEconomicos'))
const IndicadoresValuation = lazy(() => import('./pages/IndicadoresValuation'))
const IndicadoresPontoEquilibrio = lazy(() => import('./pages/IndicadoresPontoEquilibrio'))
const IndicadoresKanitz = lazy(() => import('./pages/IndicadoresKanitz'))
const AgenteIA = lazy(() => import('./pages/AgenteIA'))
const Importacao = lazy(() => import('./pages/Importacao'))
const DespesasIA = lazy(() => import('./pages/DespesasIA'))
const AnaliseTributaria = lazy(() => import('./pages/AnaliseTributaria'))
const ReformaTributaria = lazy(() => import('./pages/ReformaTributaria'))
const CalculadoraReformaTributaria = lazy(() => import('./pages/CalculadoraReformaTributaria'))
const Ecommerce = lazy(() => import('./pages/Ecommerce'))
const EcommerceMarketplace = lazy(() => import('./pages/EcommerceMarketplace'))
const BalancedScorecard = lazy(() => import('./pages/BalancedScorecard'))
const SetoresMercado = lazy(() => import('./pages/SetoresMercado'))
const CadastroSetores = lazy(() => import('./pages/CadastroSetores'))
const PlanejamentoEconomico = lazy(() => import('./pages/PlanejamentoEconomico'))
const PlanejamentoFinanceiro12Meses = lazy(() => import('./pages/PlanejamentoFinanceiro12Meses'))
const GerencialDashboardKpisProjetados = lazy(
  () => import('./pages/GerencialDashboardKpisProjetados'),
)
const AnaliseGeral = lazy(() => import('./pages/AnaliseGeral'))
const Configuracoes = lazy(() => import('./pages/Configuracoes'))
const GruposEmpresariais = lazy(() => import('./pages/GruposEmpresariais'))
const DashboardEmpresa = lazy(() => import('./pages/DashboardEmpresa'))
const MinhaEmpresa = lazy(() => import('./pages/MinhaEmpresa'))
const AdminUsuarios = lazy(() => import('./pages/AdminUsuarios'))
const AdminAuditoria = lazy(() => import('./pages/AdminAuditoria'))
const AdminOtimizacao = lazy(() => import('./pages/AdminOtimizacao'))
const NotFound = lazy(() => import('./pages/NotFound'))
const GestaoPedidosCompra = lazy(() => import('./pages/PedidosCompra'))
const GestaoEstoqueProdutos = lazy(() => import('./pages/EstoqueProdutos'))
const GestaoFiscal = lazy(() => import('./pages/Fiscal'))
const AlertaSessaoExpirada = lazy(() =>
  import('./components/AlertaSessaoExpirada').then((m) => ({ default: m.AlertaSessaoExpirada })),
)

// Componente para rotas exclusivas de administrador
function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isAdmin, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // Expiração do JWT (isValid local) não desloga mais — isAuthenticated do
  // AuthContext já cobre o registro remanescente; aqui só o logout real.
  if (!isAuthenticated || !user?.id) {
    return <Navigate to="/" replace />
  }

  if (!isAdmin) {
    const destino = getRotaInicialPorPerfil(user?.role)
    return <Navigate to={destino} replace />
  }

  return <>{children}</>
}

// Componente para rotas com verificação de perfil
//
// HISTERESE (corrige "HUB sai da tela após processar"): ao processar no HUB, os
// registros gravados disparam refetches realtime (FilterContext assina
// dre/balancos/empresas/grupos_empresariais); PermissoesDinamicasContext e
// FerramentasContext reavaliam e, num estado intermediário, o spinner volta a
// aparecer (desmontando os filhos e descartando o estado do usuário) ou
// perfilTemAcessoDinamico pisca falso — o <Navigate replace> expulsa o usuário
// logo depois do resultado renderizar. Para evitar isso, memorizamos a PRIMEIRA
// autorização bem-sucedida por módulo: depois de autorizado uma vez, transições
// transitórias de isCarregando/permissões não bloqueiam mais. O bloqueio volta
// quando a SESSÃO muda (logout/login de outro usuário), pois a chave de
// autorização inclui o id do usuário.
function ModuloRoute({ modulo, children }: { modulo: ModuloSistema; children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, isAdmin } = useAuth()
  const { desabilitadas, isCarregando: isCarregandoFerramentas } = useFerramentas()
  const { perfilTemAcessoDinamico, isCarregando: isCarregandoPermissoes } = usePermissoesDinamicas()

  // Chave de sessão: se outro usuário logar (logout/login), a histerese zera e
  // a verificação real de acesso roda de novo do zero.
  const chaveSessao = `${user?.id || 'anon'}`
  const autorizadoRef = useRef<string | null>(null)

  if (isAuthenticated && !isLoading && !isAdmin) {
    const carregando = isCarregandoFerramentas || isCarregandoPermissoes
    const temAcesso = perfilTemAcessoDinamico(user?.role, modulo)
    // Guarda a autorização válida (com ferramentas já carregadas) deste usuário+modulo.
    if (!carregando && temAcesso) {
      autorizadoRef.current = chaveSessao
    }
  }

  const autorizadoNestaSessao = autorizadoRef.current === chaveSessao

  // Spinner apenas na CARGA INICIAL (antes da primeira autorização): durante
  // refetches de fundo os contexts NÃO voltam isCarregando=true, e a histerese
  // garante que nem aqui nem no Navigate abaixo o usuário é expulso.
  if (
    isLoading ||
    (!autorizadoNestaSessao && !isAdmin && (isCarregandoFerramentas || isCarregandoPermissoes))
  ) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated || !user?.id) {
    return <Navigate to="/" replace />
  }

  if (!autorizadoNestaSessao && !perfilTemAcessoDinamico(user?.role, modulo)) {
    const destino = getRotaInicialPorPerfil(user?.role)
    return <Navigate to={destino} replace />
  }

  // Bloqueio por habilitação de ferramenta (toggles do admin em /admin/usuarios).
  // Perfil cliente AGORA também é bloqueado quando a ferramenta foi desabilitada para ele
  // (inclui os módulos cliente_* do hub dele). Administrador NUNCA é bloqueado
  // (acesso irrestrito de gestão).
  // Com a histerese ativa (já autorizado nesta sessão), o estado de ferramentas
  // também não derruba a tela em transição transitória.
  if (!autorizadoNestaSessao && !isAdmin && desabilitadas.has(modulo as string)) {
    return <FerramentaBloqueada />
  }

  return <>{children}</>
}

// Tela de bloqueio: módulo existe, mas a ferramenta não está habilitada para o usuário
function FerramentaBloqueada() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center">
        <ShieldAlert className="w-8 h-8 text-amber-600" />
      </div>
      <h1 className="text-xl font-bold text-[#0B1F3A]">Ferramenta não habilitada</h1>
      <p className="text-sm text-slate-600 max-w-md">
        Esta ferramenta não está habilitada para o seu usuário. Solicite ao administrador da
        consultoria (Cadastro → Usuários e Permissões → Habilitar Ferramentas) a liberação de
        acesso.
      </p>
      <button
        type="button"
        onClick={() => window.history.back()}
        className="mt-2 text-sm font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 cursor-pointer"
      >
        Voltar para a página anterior
      </button>
    </div>
  )
}

// Componente para rotas protegidas
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user, empresaVinculadaId } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated || !user?.id) {
    return <Navigate to="/" replace />
  }

  // Se o usuário autenticado acabou de acessar a aplicação ou recarregou e ainda não viu a splash inicial nesta sessão,
  // mas garantindo bypass seguro caso já possua contexto resolvido ou ambiente restrito a sessionStorage
  if (!hasSeenSplashThisSession()) {
    // Clientes sempre vão para a análise econômica direta sem reter na splash
    if (user?.role === 'cliente') {
      return <>{children}</>
    }
    // Se o usuário não-admin tem empresa única vinculada, não obriga re-seleção na splash
    if (empresaVinculadaId) {
      return <>{children}</>
    }
    return <Navigate to="/splash" state={{ from: window.location.pathname }} replace />
  }

  return <>{children}</>
}

// Componente para rota da tela inicial (Splash)
function SplashRoute() {
  const { isAuthenticated, isLoading, user } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-blue-400 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated || !user?.id) {
    return <Navigate to="/" replace />
  }

  return <WelcomeSplash />
}

const App = () => (
  <BrowserRouter>
    <ThemeProvider>
      <AuthProvider>
        <MinhaEmpresaProvider>
          <FilterProvider>
            <PermissoesDinamicasProvider>
              <FerramentasProvider>
                <TooltipProvider>
                  <Toaster />
                  <Sonner />
                  <AlertaSessaoExpirada />
                  <Suspense
                    fallback={
                      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center">
                        <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                      </div>
                    }
                  >
                    <Routes>
                      {/* Rota pública de login/cadastro */}
                      <Route path="/" element={<Index />} />

                      {/* Tela Inicial (Splash/Welcome com Logomarca da Consultoria) pós-autenticação */}
                      <Route path="/splash" element={<SplashRoute />} />

                      {/* Rotas autenticadas dentro do Layout Corporativo */}
                      <Route
                        element={
                          <ProtectedRoute>
                            <Layout />
                          </ProtectedRoute>
                        }
                      >
                        <Route
                          path="/analise-economica-financeira"
                          element={
                            <ModuloRoute modulo="analise_economica_financeira">
                              <AnaliseEconomicaFinanceira />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/dashboard"
                          element={
                            <ModuloRoute modulo="dashboard">
                              <Dashboard />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/dashboard-bi"
                          element={
                            <ModuloRoute modulo="dashboard_bi">
                              <DashboardBi />
                            </ModuloRoute>
                          }
                        />
                        <Route path="/bi" element={<Navigate to="/dashboard-bi" replace />} />
                        <Route
                          path="/dashboard/empresa/:id"
                          element={
                            <ModuloRoute modulo="dashboard">
                              <DashboardEmpresa />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/empresas"
                          element={
                            <ModuloRoute modulo="empresas">
                              <Empresas />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cadastro/grupos-empresariais"
                          element={
                            <ModuloRoute modulo="grupos_empresariais">
                              <GruposEmpresariais />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/grupos-empresariais"
                          element={
                            <ModuloRoute modulo="grupos_empresariais">
                              <GruposEmpresariais />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/empresas/:id"
                          element={
                            <ModuloRoute modulo="empresas">
                              <AnaliseEmpresa />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/centros"
                          element={
                            <ModuloRoute modulo="centros">
                              <Centros />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/tipos-despesas"
                          element={
                            <ModuloRoute modulo="tipos_despesas">
                              <TiposDespesas />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/contas"
                          element={
                            <ModuloRoute modulo="contas">
                              <Contas />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/plano-contas"
                          element={
                            <ModuloRoute modulo="plano_contas">
                              <PlanoContas />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/minha-empresa"
                          element={
                            <ModuloRoute modulo="minha_empresa">
                              <MinhaEmpresa />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/lancamentos"
                          element={
                            <ModuloRoute modulo="lancamentos">
                              <Lancamentos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/dre"
                          element={
                            <ModuloRoute modulo="gerencial_dre">
                              <DreGerencial />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/projecao-dre"
                          element={
                            <ModuloRoute modulo="gerencial_projecao_dre">
                              <ProjecaoDre />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/analise-faturamento"
                          element={
                            <ModuloRoute modulo="gerencial_analise_faturamento">
                              <AnaliseFaturamento />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/faturamento"
                          element={
                            <ModuloRoute modulo="gerencial_analise_faturamento">
                              <AnaliseFaturamento />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/despesas-fixas"
                          element={
                            <ModuloRoute modulo="gerencial_despesas_fixas">
                              <DespesasFixasAnalise />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/estudo-grupo-despesas"
                          element={
                            <ModuloRoute modulo="gerencial_estudo_grupos">
                              <EstudoGrupoDespesas />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/analise-investimentos"
                          element={
                            <ModuloRoute modulo="gerencial_analise_investimentos">
                              <AnaliseInvestimentos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/analise-balanco"
                          element={
                            <ModuloRoute modulo="gerencial_analise_balanco">
                              <AnaliseBalancoPatrimonial />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/margem-contribuicao"
                          element={
                            <ModuloRoute modulo="gerencial_margem_contribuicao">
                              <MargemContribuicao />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/ponto-equilibrio"
                          element={
                            <ModuloRoute modulo="gerencial_ponto_equilibrio">
                              <PontoEquilibrio />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/despesas-variaveis"
                          element={
                            <ModuloRoute modulo="gerencial_despesas_variaveis">
                              <DespesasVariaveisAnalise />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/comparativo-despesas"
                          element={
                            <ModuloRoute modulo="gerencial_comparativo_despesas">
                              <ComparativoDespesasAnalise />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/fluxo-caixa"
                          element={
                            <ModuloRoute modulo="gerencial_fluxo_caixa">
                              <FluxoCaixaDre />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/contas-pagar"
                          element={
                            <ModuloRoute modulo="gerencial_contas_pagar">
                              <GerencialContasPagar />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/contas-receber"
                          element={
                            <ModuloRoute modulo="gerencial_contas_receber">
                              <GerencialContasReceber />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/tesouraria"
                          element={
                            <ModuloRoute modulo="financeiro_fluxo_caixa">
                              <GerencialFluxoCaixa />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/controle-bancario"
                          element={
                            <ModuloRoute modulo="gerencial_fin_controle_bancario">
                              <GerencialControleBancario />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/caixa-projetado"
                          element={
                            <ModuloRoute modulo="gerencial_caixa_projetado">
                              <CaixaProjetado />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/indicador-crescimento"
                          element={
                            <ModuloRoute modulo="gerencial_indicador_crescimento">
                              <IndicadorCrescimento />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/rentabilidade"
                          element={
                            <ModuloRoute modulo="gerencial_rentabilidade">
                              <AnaliseRentabilidade />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/analise-rentabilidade"
                          element={
                            <ModuloRoute modulo="gerencial_rentabilidade">
                              <AnaliseRentabilidade />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/conta-detalhe"
                          element={
                            <ModuloRoute modulo="gerencial_conta_detalhe">
                              <ContaDetalheGerencial />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/balanco"
                          element={
                            <ModuloRoute modulo="cliente_balanco">
                              <ClienteBalanco />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/rentabilidade"
                          element={
                            <ModuloRoute modulo="cliente_rentabilidade">
                              <ClienteRentabilidade />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/crescimento"
                          element={
                            <ModuloRoute modulo="cliente_crescimento">
                              <ClienteCrescimento />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/dashboard-bi"
                          element={
                            <ModuloRoute modulo="gerencial_dashboard_bi">
                              <GerencialDashboardBi />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/dashboard-executivo"
                          element={
                            <ModuloRoute modulo="gerencial_dashboard_executivo">
                              <GerencialDashboardExecutivo />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/lucratividade-centro-custo"
                          element={
                            <ModuloRoute modulo="gerencial_lucratividade_centro">
                              <LucratividadeCentroCusto />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/dashboard-bi"
                          element={
                            <ModuloRoute modulo="cliente_dashboard_bi">
                              <ClienteDashboardBi />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/indicadores"
                          element={
                            <ModuloRoute modulo="gerencial_indicadores">
                              <GerencialIndicadores />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/indicadores"
                          element={
                            <ModuloRoute modulo="cliente_indicadores">
                              <ClienteIndicadores />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/termometro-insolvencia"
                          element={
                            <ModuloRoute modulo="gerencial_termometro_insolvencia">
                              <GerencialTermometroInsolvencia />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/indicadores-avancados"
                          element={
                            <ModuloRoute modulo="gerencial_indicadores_avancados">
                              <GerencialIndicadoresAvancados />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/comparativo-mensal"
                          element={
                            <ModuloRoute modulo="gerencial_comparativo_mensal">
                              <ComparativoMensalDreBalanco />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cliente/agente-ia"
                          element={
                            <ModuloRoute modulo="cliente_agente_ia">
                              <AgenteIA />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/agente-ia"
                          element={
                            <ModuloRoute modulo="gerencial_agente_ia">
                              <AgenteIA />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/financeiro"
                          element={
                            <ModuloRoute modulo="financeiro">
                              <Financeiro />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/baixa-recebiveis"
                          element={
                            <ModuloRoute modulo="baixa_recebiveis">
                              <BaixaRecebiveis />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/contratos"
                          element={
                            <ModuloRoute modulo="contratos">
                              <Contratos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/notas-fiscais"
                          element={
                            <ModuloRoute modulo="notas_fiscais">
                              <NotasFiscais />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/notas-fiscais/validacao"
                          element={
                            <ModuloRoute modulo="notas_fiscais">
                              <ValidacaoNfse />
                            </ModuloRoute>
                          }
                        />
                        {/* Formação de Preço - Custo */}
                        <Route
                          path="/formacao-preco/produtos"
                          element={
                            <ModuloRoute modulo="formacao_preco">
                              <CadastroProdutos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/materia-prima"
                          element={
                            <ModuloRoute modulo="formacao_preco">
                              <CadastroMateriaPrima />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/fichas-tecnicas"
                          element={
                            <ModuloRoute modulo="formacao_preco">
                              <CadastroFichaTecnica />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/impostos"
                          element={
                            <ModuloRoute modulo="formacao_preco">
                              <Impostos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/simulador"
                          element={
                            <ModuloRoute modulo="formacao_preco">
                              <SimuladorPrecos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/servicos"
                          element={
                            <ModuloRoute modulo="formacao_preco_servicos">
                              <FormacaoPrecoServicos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/formacao-preco/transportes"
                          element={
                            <ModuloRoute modulo="formacao_preco_transportes">
                              <FormacaoPrecoTransportes />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/apresentacao"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresApresentacao />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/painel"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <PainelIndicadores />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores"
                          element={<Navigate to="/indicadores/painel" replace />}
                        />
                        <Route
                          path="/indicadores/liquidez"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresLiquidez />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/capital-giro"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresCapitalGiro />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/endividamento"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresEndividamento />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/rentabilidade"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresRentabilidade />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/estrutura-capital"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresEstruturaCapital />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/ebitda"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresEbitda />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/eficiencia-operacional"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresEficienciaOperacional />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/economicos"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresEconomicos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/valuation"
                          element={
                            <ModuloRoute modulo="indicadores_valuation">
                              <IndicadoresValuation />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores-valuation"
                          element={
                            <ModuloRoute modulo="indicadores_valuation">
                              <IndicadoresValuation />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/valuation"
                          element={
                            <ModuloRoute modulo="indicadores_valuation">
                              <IndicadoresValuation />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/valuation"
                          element={
                            <ModuloRoute modulo="indicadores_valuation">
                              <IndicadoresValuation />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/ponto-equilibrio"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresPontoEquilibrio />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/indicadores/kanitz"
                          element={
                            <ModuloRoute modulo="indicadores">
                              <IndicadoresKanitz />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/planejamento/bsc"
                          element={
                            <ModuloRoute modulo="planejamento">
                              <BalancedScorecard />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/planejamento/setores"
                          element={
                            <ModuloRoute modulo="planejamento_setores">
                              <SetoresMercado />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/planejamento/setores/cadastro"
                          element={
                            <ModuloRoute modulo="planejamento_setores">
                              <CadastroSetores />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/planejamento/economico"
                          element={
                            <ModuloRoute modulo="planejamento">
                              <PlanejamentoEconomico />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/planejamento-financeiro-12-meses"
                          element={
                            <ModuloRoute modulo="gerencial_planejamento_financeiro_12m">
                              <PlanejamentoFinanceiro12Meses />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gerencial/dashboard-kpis-projetados"
                          element={
                            <ModuloRoute modulo="gerencial_dashboard_kpis_projetados">
                              <GerencialDashboardKpisProjetados />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/planejamento/analise-geral"
                          element={
                            <ModuloRoute modulo="planejamento">
                              <AnaliseGeral />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/cadastro/setores"
                          element={<Navigate to="/planejamento/setores/cadastro" replace />}
                        />
                        <Route
                          path="/planejamento"
                          element={<Navigate to="/planejamento/bsc" replace />}
                        />
                        <Route
                          path="/analise-tributaria"
                          element={
                            <ModuloRoute modulo="analise_tributaria">
                              <AnaliseTributaria />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/reforma-tributaria"
                          element={
                            <ModuloRoute modulo="analise_tributaria">
                              <ReformaTributaria />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/analise-tributaria/calculadora"
                          element={
                            <ModuloRoute modulo="analise_tributaria">
                              <CalculadoraReformaTributaria />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/conciliacao"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce abaInicial="conciliacao" />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/pedidos"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce abaInicial="pedidos" />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/repasses"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce abaInicial="repasses" />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/canais"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce abaInicial="canais" />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/integracoes"
                          element={
                            <ModuloRoute modulo="ecommerce">
                              <Ecommerce abaInicial="integracoes" />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/ecommerce/marketplace"
                          element={
                            <AdminRoute>
                              <EcommerceMarketplace />
                            </AdminRoute>
                          }
                        />
                        <Route
                          path="/relatorios"
                          element={
                            <ModuloRoute modulo="relatorios">
                              <Relatorios />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/relatorio-anual"
                          element={
                            <ModuloRoute modulo="relatorio_anual">
                              <RelatorioAnual />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/agente-ia"
                          element={
                            <ModuloRoute modulo="agente_ia">
                              <AgenteIA />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/importacao"
                          element={
                            <ModuloRoute modulo="importacao">
                              <Importacao />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gestao-financeira/pedidos-compra"
                          element={
                            <ModuloRoute modulo="gestao_pedidos_compra">
                              <GestaoPedidosCompra />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gestao-financeira/estoque"
                          element={
                            <ModuloRoute modulo="gestao_estoque">
                              <GestaoEstoqueProdutos />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/gestao-financeira/fiscal"
                          element={
                            <ModuloRoute modulo="gestao_fiscal">
                              <GestaoFiscal />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/importacao/despesas-ia"
                          element={
                            <ModuloRoute modulo="importacao_despesas_ia">
                              <DespesasIA />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/configuracoes"
                          element={
                            <ModuloRoute modulo="configuracoes">
                              <Configuracoes />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/admin/grupos-empresariais"
                          element={
                            <ModuloRoute modulo="grupos_empresariais">
                              <GruposEmpresariais />
                            </ModuloRoute>
                          }
                        />
                        <Route
                          path="/admin/usuarios"
                          element={
                            <AdminRoute>
                              <AdminUsuarios />
                            </AdminRoute>
                          }
                        />
                        <Route
                          path="/admin/auditoria"
                          element={
                            <AdminRoute>
                              <AdminAuditoria />
                            </AdminRoute>
                          }
                        />
                        <Route
                          path="/admin/otimizacao"
                          element={
                            <AdminRoute>
                              <AdminOtimizacao />
                            </AdminRoute>
                          }
                        />
                      </Route>

                      {/* Rota 404 */}
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </TooltipProvider>
              </FerramentasProvider>
            </PermissoesDinamicasProvider>
          </FilterProvider>
        </MinhaEmpresaProvider>
      </AuthProvider>
    </ThemeProvider>
  </BrowserRouter>
)
export default App
