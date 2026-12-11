import { Suspense, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { lazyPagina } from '../utils/lazyPagina';
import { useAuth } from '../contexts/AuthContext';
import Layout from '../components/Layout/Layout';
import { FeedbackProvider } from '../modules/reembolso/context/FeedbackContext';
import ReembolsoAppLayout from '../modules/reembolso/components/layout/AppLayout';
import SolicShell from '../modules/solic/app/components/AppShell';
import HorasShell from '../modules/horas/app/components/AppShell';
import { rotaInicial } from '../modules/horas/app/components/nav';
import { isHorasExtrasDp } from '../config/horasExtras';
import FinanceiroShell from '../modules/financeiro/app/components/AppShell';
import AdministrativoShell from '../modules/administrativo/app/components/AppShell';
import { podeAcessarAdm } from '../config/administrativo';
import { podeConsultarOrganograma } from '../config/organograma';
import { podeAjustarValores } from '../config/valores';
import ProgramasShell from '../modules/programas/app/components/AppShell';
import { podeAcessarProgramas } from '../config/programas';
import EstoqueShell from '../modules/estoque/app/components/AppShell';
import { podeAcessarEstoque } from '../config/estoque';
import MobilizacaoShell from '../modules/mobilizacao/app/components/AppShell';
import { podeAcessarMobilizacao } from '../config/mobilizacao';
import FrotaShell from '../modules/frota/app/components/AppShell';
import AlojamentosShell from '../modules/alojamentos/app/components/AppShell';
import { podeAcessarSetorAdm } from '../config/setorAdm';
import TiShell from '../modules/ti/app/components/AppShell';
import { podeAcessarTi, podeEditarTi, podeVerTransicoesTi } from '../config/ti';
import TorreShell from '../modules/torre/app/components/AppShell';
import { podeVerTorre } from '../config/torre';
import PlrShell from '../modules/plr/app/components/AppShell';
import { podeVerPlr, podeEditarPlr, rotaInicialPlr, veSetoresPlr } from '../config/plr';
import { podeAcessarFechamentoPj } from '../config/fechamentoPj';
import { podeAcessarGestaoAjudaCusto, ehDpAjudaCusto, ROTA_GESTAO_AJUDA_CUSTO } from '../config/gestaoAjudaCusto';
import { isAusenciaRh, veAprovacoes, veAusenciaTodos } from '../config/ausenciaProgramada';
import { veFeed } from '../config/feed';
import { TourProvider } from '../components/Tour/TourContext';
import VerComo from '../components/VerComo/VerComo';
import AvisoVersaoNova from '../components/AvisoVersaoNova/AvisoVersaoNova';
import { MODULOS_AUSENCIA } from '../config/modulosAusencia';
import {
  ROTA_FOLGA_CAMPO, isFolgaCampoRh, podeAcessarFolgaCampo,
  veAprovacoes as veAprovacoesFolga,
} from '../config/folgaCampo';
import {
  ROTA_ADICIONAL, podeRegistrarAdicional, veAprovacoesAdicional,
} from '../config/adicionalAusencia';
import { moderaMontanha, ROTA_MONTANHA, ROTA_ENVIAR_PALAVRA } from '../config/montanha';
import { podeAcessarMensagens, ROTA_MENSAGENS } from '../config/mensagens';

const Login = lazyPagina(() => import('../pages/Login/Login'));
const Privacidade = lazyPagina(() => import('../pages/Privacidade/Privacidade'));
// Dúvidas: os guias do DP para consulta (config/duvidas.js). Aberta a todo logado.
const Duvidas = lazyPagina(() => import('../pages/Duvidas/Duvidas'));
const Home = lazyPagina(() => import('../pages/Home/Home'));
const PortalAdmin = lazyPagina(() => import('../pages/PortalAdmin/PortalAdmin'));
const FaleConoscoCaixa = lazyPagina(() => import('../pages/FaleConosco/FaleConoscoCaixa'));
const CentralAprovacoes = lazyPagina(() => import('../modules/aprovacoes/app/page'));
const PainelHumor = lazyPagina(() => import('../pages/Humor/PainelHumor'));
const MontanhaTelao = lazyPagina(() => import('../pages/Montanha/MontanhaTelao'));
const EnviarPalavra = lazyPagina(() => import('../pages/Montanha/EnviarPalavra'));
const Mensagens = lazyPagina(() => import('../pages/Mensagens/Mensagens'));
const Pontos = lazyPagina(() => import('../pages/Pontos/Pontos'));
const Feed = lazyPagina(() => import('../pages/Feed/Feed'));
const Avisos = lazyPagina(() => import('../pages/Avisos/Avisos'));
const AvisoPagina = lazyPagina(() => import('../pages/Avisos/AvisoPagina'));
const EditorAviso = lazyPagina(() => import('../pages/Avisos/EditorAviso'));
const AdminCadastro = lazyPagina(() => import('../pages/Admin/AdminCadastro'));
const AdminListagem = lazyPagina(() => import('../pages/Admin/AdminListagem'));
const AdminCandidatos = lazyPagina(() => import('../pages/Admin/AdminCandidatos'));
const GestorDashboard = lazyPagina(() => import('../pages/Gestor/GestorDashboard'));
const GestorAprovacoes = lazyPagina(() => import('../pages/Gestor/GestorAprovacoes'));
const GestorDetalhes = lazyPagina(() => import('../pages/Gestor/GestorDetalhes'));
const GestorEquipe = lazyPagina(() => import('../pages/Gestor/GestorEquipe'));
const GestorAusencia = lazyPagina(() => import('../pages/Gestor/GestorAusencia'));
const RequisicoesHub = lazyPagina(() => import('../pages/Gestor/requisicoes/RequisicoesHub'));
const NovaRequisicao = lazyPagina(() => import('../pages/Gestor/requisicoes/NovaRequisicao'));
const AcompanharRequisicoes = lazyPagina(() => import('../pages/Gestor/requisicoes/AcompanharRequisicoes'));
const ConsultaOrganograma = lazyPagina(() => import('../pages/Gestor/organograma/ConsultaOrganograma'));
const AjustesValores = lazyPagina(() => import('../pages/Gestor/valores/AjustesValores'));
const UsuarioDashboard = lazyPagina(() => import('../pages/Usuario/UsuarioDashboard'));
const AdminSolicitacoes = lazyPagina(() => import('../pages/Admin/AdminSolicitacoes'));
const AdminFluxos = lazyPagina(() => import('../pages/Admin/AdminFluxos'));
const Reembolsos = lazyPagina(() => import('../modules/reembolso/pages/Reembolsos'));
const ReembolsoForm = lazyPagina(() => import('../modules/reembolso/pages/ReembolsoForm'));
const ReembolsoDetail = lazyPagina(() => import('../modules/reembolso/pages/ReembolsoDetail'));
const PrestacaoContas = lazyPagina(() => import('../modules/reembolso/pages/PrestacaoContas'));
const DashboardReembolso = lazyPagina(() => import('../modules/reembolso/pages/DashboardReembolso'));
const SolicDashboard = lazyPagina(() => import('../modules/solic/app/dashboard/page'));
const SolicSurvey = lazyPagina(() => import('../modules/solic/app/survey/page'));
const SolicSurveyNew = lazyPagina(() => import('../modules/solic/app/surveys/new/page'));
const SolicAsset = lazyPagina(() => import('../modules/solic/app/asset/page'));
const SolicAdminRequests = lazyPagina(() => import('../modules/solic/app/admin/requests/page'));
const SolicAdminPrazos = lazyPagina(() => import('../modules/solic/app/admin/prazos/page'));
const SolicAdminCadastros = lazyPagina(() => import('../modules/solic/app/admin/cadastros/page'));
const SolicAdminUsuarios = lazyPagina(() => import('../modules/solic/app/admin/usuarios/page'));
const SolicAdminContractNew = lazyPagina(() => import('../modules/solic/app/admin/contracts/new/page'));
const HorasApontar = lazyPagina(() => import('../modules/horas/app/apontar/page'));
const HorasRegistros = lazyPagina(() => import('../modules/horas/app/registros/page'));
const HorasDashboard = lazyPagina(() => import('../modules/horas/app/dashboard/page'));
const HorasConfig = lazyPagina(() => import('../modules/horas/app/config/page'));
const HorasConfigApontamento = lazyPagina(() => import('../modules/horas/app/config/apontamento/page'));
const HorasConfigProjetos = lazyPagina(() => import('../modules/horas/app/config/projetos/page'));
const HorasEquipe = lazyPagina(() => import('../modules/horas/app/equipe/page'));
const HorasExtrasNova = lazyPagina(() => import('../modules/horas/app/extras/nova/page'));
const HorasExtrasMinhas = lazyPagina(() => import('../modules/horas/app/extras/minhas/page'));
const HorasExtrasAprovacoes = lazyPagina(() => import('../modules/horas/app/extras/aprovacoes/page'));
// Tratamento do DP das horas extras: vive no módulo Gestão de Pessoas.
const PainelHorasExtras = lazyPagina(() => import('../pages/Admin/HorasExtras/PainelHorasExtras'));
const ExcecoesPrazoHE = lazyPagina(() => import('../pages/Admin/HorasExtras/ExcecoesPrazo'));
const AuditoriaHE = lazyPagina(() => import('../pages/Admin/HorasExtras/AuditoriaHorasExtras'));
const MinhaAusencia = lazyPagina(() => import('../pages/AusenciaProgramada/MinhaAusencia'));
// Avisos de desligamento enviados pelo DP "para conhecimento" — aberta a todo logado.
const AvisosConhecimento = lazyPagina(() => import('../pages/Conhecimento/AvisosConhecimento'));
const AprovacoesAusencia = lazyPagina(() => import('../pages/AusenciaProgramada/AprovacoesAusencia'));
const VisaoGeralAusencia = lazyPagina(() => import('../pages/AusenciaProgramada/VisaoGeralAusencia'));
const MinhaFolga = lazyPagina(() => import('../pages/FolgaCampo/MinhaFolga'));
const AprovacoesFolga = lazyPagina(() => import('../pages/FolgaCampo/AprovacoesFolga'));
const ConsultaFolga = lazyPagina(() => import('../pages/FolgaCampo/ConsultaFolga'));
const AdicionalAusencias = lazyPagina(() => import('../pages/AdicionalAusencia/AdicionalAusencias'));
// Fechamento PJ — fechamento mensal dos prestadores PJ, também dentro da Gestão de Pessoas.
const FechamentoPjShell = lazyPagina(() => import('../modules/fechamentoPj/app/components/FechamentoPjShell'));
// Gestão de Ajuda de Custo (Gestão de Pessoas): config/gestaoAjudaCusto.js.
const AcShell = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/components/AjudaCustoShell'));
const AcPainel = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/painel/Painel'));
const AcConferencia = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/conferencia/Conferencia'));
const AcConcessoes = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/concessoes/Concessoes'));
const AcAprovacao = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/aprovacao/Aprovacao'));
const AcPrazos = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/prazos/Prazos'));
const AcLotes = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/lotes/Lotes'));
const AcComunicacoes = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/comunicacoes/Comunicacoes'));
const AcAuditoria = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/auditoria/Auditoria'));
const AcHistorico = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/historico/Historico'));
const AcFechamento = lazyPagina(() => import('../modules/gestaoAjudaCusto/app/fechamento/Fechamento'));
const PjFolha = lazyPagina(() => import('../modules/fechamentoPj/app/folha/page'));
const PjPrestadores = lazyPagina(() => import('../modules/fechamentoPj/app/prestadores/page'));
const PjPrestador = lazyPagina(() => import('../modules/fechamentoPj/app/prestadores/detalhe'));
const PjFornecedores = lazyPagina(() => import('../modules/fechamentoPj/app/fornecedores/page'));
const PjRelatorios = lazyPagina(() => import('../modules/fechamentoPj/app/relatorios/page'));
const PjHistorico = lazyPagina(() => import('../modules/fechamentoPj/app/historico/page'));
const PjConfiguracoes = lazyPagina(() => import('../modules/fechamentoPj/app/configuracoes/page'));
const FinanceiroCartoes = lazyPagina(() => import('../modules/financeiro/app/cartoes/page'));
const FinanceiroDashboard = lazyPagina(() => import('../modules/financeiro/app/dashboard/page'));
const FinanceiroHub = lazyPagina(() => import('../modules/financeiro/app/solicitacoes/hub/page'));
const NovaSolicitacaoFin = lazyPagina(() => import('../modules/financeiro/app/solicitacoes/nova/page'));
const AcompanharFin = lazyPagina(() => import('../modules/financeiro/app/solicitacoes/acompanhar/page'));
const FinanceiroFluxos = lazyPagina(() => import('../modules/financeiro/app/fluxos/page'));
const CatalogoAdm = lazyPagina(() => import('../modules/administrativo/app/catalogo/page'));
const NovoChamadoAdm = lazyPagina(() => import('../modules/administrativo/app/novo/page'));
const MeusChamadosAdm = lazyPagina(() => import('../modules/administrativo/app/meus/page'));
const ConfigAdm = lazyPagina(() => import('../modules/administrativo/app/config/page'));
const AprovacoesAdm = lazyPagina(() => import('../modules/administrativo/app/aprovacoes/page'));
const FilaAdm = lazyPagina(() => import('../modules/administrativo/app/fila/page'));
const ChamadoAdm = lazyPagina(() => import('../modules/administrativo/app/chamado/page'));
const FluxosAdm = lazyPagina(() => import('../modules/administrativo/app/fluxos/page'));
const KanbanAdm = lazyPagina(() => import('../modules/administrativo/app/kanban/page'));
const SatisfacaoAdm = lazyPagina(() => import('../modules/administrativo/app/satisfacao/page'));
const DashboardAdm = lazyPagina(() => import('../modules/administrativo/app/dashboard/page'));
const InicioProgramas = lazyPagina(() => import('../modules/programas/app/inicio/page'));
const DashboardIdeias = lazyPagina(() => import('../modules/programas/app/dashboard/page'));
const CampoDeIdeias = lazyPagina(() => import('../modules/programas/app/ideias/page'));
const NovaIdeia = lazyPagina(() => import('../modules/programas/app/ideias/nova/page'));
const MinhasIndicacoes = lazyPagina(() => import('../modules/programas/app/alavanca/page'));
const NovaIndicacao = lazyPagina(() => import('../modules/programas/app/alavanca/nova/page'));
const PainelAlavanca = lazyPagina(() => import('../modules/programas/app/painelAlavanca/page'));
const FichaRoi = lazyPagina(() => import('../modules/programas/app/roi/page'));
const RankingInovacao = lazyPagina(() => import('../modules/programas/app/ranking/page'));
const IniciativasEmUso = lazyPagina(() => import('../modules/programas/app/iniciativas/page'));
const PedidosIniciativa = lazyPagina(() => import('../modules/programas/app/pedidos/page'));
const ProjetosDoAno = lazyPagina(() => import('../modules/programas/app/awards/page'));
const FormProjetoAwards = lazyPagina(() => import('../modules/programas/app/awards/FormProjeto'));
const ProjetosInscritos = lazyPagina(() => import('../modules/programas/app/awards/Inscritos'));
const PosicaoEstoque = lazyPagina(() => import('../modules/estoque/app/posicao/page'));
const EntradaEstoque = lazyPagina(() => import('../modules/estoque/app/entrada/page'));
const SaidaEstoque = lazyPagina(() => import('../modules/estoque/app/saida/page'));
const AjusteEstoque = lazyPagina(() => import('../modules/estoque/app/ajuste/page'));
const MovimentosEstoque = lazyPagina(() => import('../modules/estoque/app/movimentos/page'));
const DashboardEstoque = lazyPagina(() => import('../modules/estoque/app/dashboard/page'));

const KanbanMob = lazyPagina(() => import('../modules/mobilizacao/app/kanban/page'));
const FilaMob = lazyPagina(() => import('../modules/mobilizacao/app/fila/page'));
const ProcessosMob = lazyPagina(() => import('../modules/mobilizacao/app/processos/page'));
const MobilizadosMob = lazyPagina(() => import('../modules/mobilizacao/app/mobilizados/page'));
const HistoricoMob = lazyPagina(() => import('../modules/mobilizacao/app/historico/page'));
const ProcessoMob = lazyPagina(() => import('../modules/mobilizacao/app/processo/page'));
const NovaMob = lazyPagina(() => import('../modules/mobilizacao/app/nova/page'));
const DashboardMob = lazyPagina(() => import('../modules/mobilizacao/app/dashboard/page'));
const CatalogoMob = lazyPagina(() => import('../modules/mobilizacao/app/catalogo/page'));

const PainelFrota = lazyPagina(() => import('../modules/frota/app/painel/page'));
const VeiculosFrota = lazyPagina(() => import('../modules/frota/app/veiculos/page'));
const FaturasFrota = lazyPagina(() => import('../modules/frota/app/faturas/page'));
const MensalFrota = lazyPagina(() => import('../modules/frota/app/mensal/page'));
const CombustivelFrota = lazyPagina(() => import('../modules/frota/app/combustivel/page'));
const QuilometragemFrota = lazyPagina(() => import('../modules/frota/app/quilometragem/page'));
const ManutencaoFrota = lazyPagina(() => import('../modules/frota/app/manutencao/page'));
const OcorrenciasFrota = lazyPagina(() => import('../modules/frota/app/ocorrencias/page'));
const CondutoresFrota = lazyPagina(() => import('../modules/frota/app/condutores/page'));
const RelatoriosFrota = lazyPagina(() => import('../modules/frota/app/relatorios/page'));
const ConfiguracoesFrota = lazyPagina(() => import('../modules/frota/app/configuracoes/page'));

const InicioAloj = lazyPagina(() => import('../modules/alojamentos/app/inicio/page'));
const ListaAloj = lazyPagina(() => import('../modules/alojamentos/app/lista/page'));
const DetalheAloj = lazyPagina(() => import('../modules/alojamentos/app/detalhe/page'));
const OcupacaoAloj = lazyPagina(() => import('../modules/alojamentos/app/ocupacao/page'));
const PagamentosAloj = lazyPagina(() => import('../modules/alojamentos/app/pagamentos/page'));
const FaturasAloj = lazyPagina(() => import('../modules/alojamentos/app/faturas/page'));
const MobiliarioAloj = lazyPagina(() => import('../modules/alojamentos/app/mobiliario/page'));

const PainelTi = lazyPagina(() => import('../modules/ti/app/painel/page'));
const AtivosTi = lazyPagina(() => import('../modules/ti/app/ativos/page'));
const MovimentarTi = lazyPagina(() => import('../modules/ti/app/movimentar/page'));
const TermosTi = lazyPagina(() => import('../modules/ti/app/termos/page'));
const ModelosTi = lazyPagina(() => import('../modules/ti/app/modelos/page'));
const AlocarTi = lazyPagina(() => import('../modules/ti/app/alocar/page'));
const TransicoesTi = lazyPagina(() => import('../modules/ti/app/transicoes/page'));

const MapaTorre = lazyPagina(() => import('../modules/torre/app/mapa/page'));
const QuadroTorre = lazyPagina(() => import('../modules/torre/app/quadro/page'));
const EtapasTorre = lazyPagina(() => import('../modules/torre/app/etapas/page'));

const SetoresPlr = lazyPagina(() => import('../modules/plr/app/setores/page'));
const EditarPlr = lazyPagina(() => import('../modules/plr/app/editar/page'));
const ResultadoPlr = lazyPagina(() => import('../modules/plr/app/resultado/page'));

function RouteFallback() {
  return <div style={{ padding: 'var(--space-3xl)', textAlign: 'center' }}>Carregando...</div>;
}

// Índice da Gestão de Horas: usuário/gerente caem em "Apontar", a diretoria
// (que não aponta) cai no Dashboard Geral.
function HorasIndex() {
  const { modules } = useAuth();
  return <Navigate to={rotaInicial(modules?.horas || 'usuario')} replace />;
}

function LazyPage({ children }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

// Link direto para uma tela (o QR da Montanha de Palavras, um link colado no
// Teams) de quem ainda não entrou: guarda o destino antes de mandar para o
// login. O login da Microsoft volta para a raiz do portal, sem o #/rota, e
// VoltarAposLogin leva a pessoa para onde ela ia.
const CHAVE_VOLTAR = 'portal:voltar-apos-login';
function guardarDestino(location) {
  const destino = location.pathname + location.search;
  if (!destino || destino === '/' || destino === '/home') return;
  try { sessionStorage.setItem(CHAVE_VOLTAR, destino); } catch { /* sem storage */ }
}

function VoltarAposLogin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user) return;
    let destino = null;
    try {
      destino = sessionStorage.getItem(CHAVE_VOLTAR);
      sessionStorage.removeItem(CHAVE_VOLTAR);
    } catch { /* sem storage */ }
    if (destino && destino.startsWith('/')) navigate(destino, { replace: true });
  }, [user, navigate]);
  return null;
}

function ProtectedRoute({ children, allowedRoles }) {
  const { user, blocked, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteFallback />;
  if (blocked) return <Navigate to="/login" replace />;
  if (!user) {
    guardarDestino(location);
    return <Navigate to="/login" replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.perfil)) {
    return <Navigate to="/home" replace />;
  }
  return children;
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (user) return <Navigate to="/home" replace />;
  return children;
}

export function ModuleRoute({ module, children }) {
  const { modules } = useAuth();
  if (!modules[module]) return <Navigate to="/home" replace />;
  return children;
}

// Telas de DP das horas extras (painel, exceções, auditoria) dentro da Gestão de
// Pessoas. Gate só de UI — a RLS (app_private.is_horas_extras_dp) é quem protege
// os dados. Não dá para usar allowedRoles: um gestor com rh_dp mantém o perfil
// 'gestor' e mesmo assim é DP das horas extras.
// Atendimento em construção: só a lista de teste entra. Gate de UI — as
// tabelas do módulo seguem protegidas pela própria RLS.
function AdmEmBreveRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarAdm(user)) return <Navigate to="/home" replace />;
  return children;
}

// Consulta do Organograma: perfil de DP OU a flag avulsa (config/organograma.js).
// Não dá para usar ModuleRoute + allowedRoles: quem entra pela flag não tem
// perfil de DP nenhum. Gate de tela — os dados são views do backoffice_phd.
function OrganogramaRoute({ children }) {
  const { user } = useAuth();
  if (!podeConsultarOrganograma(user)) return <Navigate to="/home" replace />;
  return children;
}

// Ajustes de Valores: gestor/admin do DP OU a flag avulsa (config/valores.js).
// O gate de tela é o menos importante aqui — quem barra de verdade é a policy
// de escrita de precos_itens, que segue a mesma regra.
function ValoresRoute({ children }) {
  const { user } = useAuth();
  if (!podeAjustarValores(user)) return <Navigate to="/home" replace />;
  return children;
}

// Programas em construção: mesma trava do Atendimento. Gate de UI — as
// tabelas do módulo seguem protegidas pela própria RLS.
// Montanha de Palavras: a tela grande é só de quem modera; os demais (que
// chegam por um link antigo) vão para a de enviar.
function MontanhaRoute({ children }) {
  const { user } = useAuth();
  if (!moderaMontanha(user)) return <Navigate to={ROTA_ENVIAR_PALAVRA} replace />;
  return children;
}

// Mensagens de reconhecimento: em piloto, só quem está em LIBERADOS
// (config/mensagens.js). Trava de interface; a RLS segura as mensagens.
function MensagensRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarMensagens(user)) return <Navigate to="/home" replace />;
  return children;
}

function ProgramasEmBreveRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarProgramas(user)) return <Navigate to="/home" replace />;
  return children;
}

// Estoque em construção: mesma trava do Atendimento. Gate de UI — quem
// movimenta é decidido pela RLS (app_private.is_estoque_operador).
function EstoqueEmBreveRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarEstoque(user)) return <Navigate to="/home" replace />;
  return children;
}

// Mobilização em construção: mesma trava do Atendimento e do Estoque. Gate
// de UI — quem controla o processo é decidido pela RLS, que reusa o papel do
// Adm (app_private.is_adm_time).
// Torre de Controle: consulta para coordenação, gerência e diretoria. O gate
// olha o PERFIL (config/torre.js) — e, enquanto em construção, também a lista
// de liberados. A RLS é quem limita o conteúdo: cada um vê o que é seu.
function TorreRoute({ children }) {
  const { user, modules } = useAuth();
  if (!podeVerTorre(user, modules)) return <Navigate to="/home" replace />;
  return children;
}

// PLR: admin, gestor ou usuário (config/plr.js). Metas por setor não é do usuário
// e a edição é só do admin. Gate de UI — quem filtra setores e pessoas e barra a
// escrita são as RPCs plr_*.
function PlrRoute({ children }) {
  const { modules } = useAuth();
  if (!podeVerPlr(modules)) return <Navigate to="/home" replace />;
  return children;
}

function PlrEdicaoRoute({ children }) {
  const { modules } = useAuth();
  if (!podeEditarPlr(modules)) return <Navigate to={rotaInicialPlr(modules)} replace />;
  return children;
}

function PlrSetoresRoute({ children }) {
  const { modules } = useAuth();
  if (!veSetoresPlr(modules)) return <Navigate to={rotaInicialPlr(modules)} replace />;
  return children;
}

function PlrInicio() {
  const { modules } = useAuth();
  return <Navigate to={rotaInicialPlr(modules)} replace />;
}

function MobilizacaoEmBreveRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarMobilizacao(user)) return <Navigate to="/home" replace />;
  return children;
}

// Frota e Alojamentos (card "Administrativo"). Gate de UI — quem protege o dado
// é a RLS (app_private.setor_adm_time).
function SetorAdmRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarSetorAdm(user)) return <Navigate to="/home" replace />;
  return children;
}

// TI (controle de ativos). Gate de UI — quem protege o dado é a RLS
// (app_private.ti_time), que lê a mesma coluna colaboradores.ti_acesso.
function TiRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarTi(user)) return <Navigate to="/home" replace />;
  return children;
}

// Telas só do time de TI (painel, ativos). Quem consulta fica com Resumo e
// Termo de responsabilidade.
function TiTimeRoute({ children }) {
  const { user } = useAuth();
  if (!podeEditarTi(user)) return <Navigate to="/ti/modelos" replace />;
  return children;
}

// Transições: time de TI e quem está em TI_VER_TRANSICOES (config/ti.js).
function TiTransicoesRoute({ children }) {
  const { user } = useAuth();
  if (!podeVerTransicoesTi(user)) return <Navigate to="/ti/modelos" replace />;
  return children;
}

function TiInicio() {
  const { user } = useAuth();
  return <Navigate to={podeEditarTi(user) ? '/ti/painel' : '/ti/modelos'} replace />;
}

// Fechamento PJ: DP + lista de liberados enquanto em lançamento. Gate de UI —
// quem protege é app_private.pode_fechamento_pj() (mesma regra, mesma lista).
function FechamentoPjRoute({ children }) {
  const { user } = useAuth();
  if (!podeAcessarFechamentoPj(user)) return <Navigate to="/home" replace />;
  return children;
}

// Gestão de Ajuda de Custo: DP (Gerenciar acessos) vê tudo; gestor só a
// aprovação mensal. Gate de UI — quem protege é a RLS (app_private.ac_eh_dp).
function GestaoAjudaCustoRoute({ children, soDp = false }) {
  const { user } = useAuth();
  if (!podeAcessarGestaoAjudaCusto(user)) return <Navigate to="/home" replace />;
  if (soDp && !ehDpAjudaCusto(user)) return <Navigate to={`${ROTA_GESTAO_AJUDA_CUSTO}/aprovacao`} replace />;
  return children;
}

// Ausência Programada e Folga de Campo: o pedido é aberto a todo logado (sem
// ModuleRoute dp). A fila e a equipe são de quem tem cargo de gestão; o painel,
// do RH. Gates de UI — o banco filtra por aprovador, subárvore e
// app_private.is_ausencia_rh() / is_folga_campo_rh().
function AusenciaGestaoRoute({ rota, children }) {
  const { user } = useAuth();
  if (!veAprovacoes(user)) return <Navigate to={rota} replace />;
  return children;
}

function AusenciaRhRoute({ rota, children }) {
  const { user } = useAuth();
  if (!veAusenciaTodos(user)) return <Navigate to={rota} replace />;
  return children;
}

// A Folga de Campo está em piloto: quem não foi liberado cai na Home, mesmo
// digitando a rota na mão. Precisa ser componente (e não um filtro na lista de
// rotas): rota que não existe na árvore cairia no "*" e mandaria para a Home
// TAMBÉM quem tem acesso, no instante em que a sessão ainda está carregando.
function FolgaCampoRoute({ gestao = false, rh = false, children }) {
  const { user } = useAuth();
  if (!podeAcessarFolgaCampo(user)) return <Navigate to="/home" replace />;
  if (gestao && !veAprovacoesFolga(user)) return <Navigate to={ROTA_FOLGA_CAMPO} replace />;
  if (rh && !isFolgaCampoRh(user)) return <Navigate to={ROTA_FOLGA_CAMPO} replace />;
  return children;
}

// Adicional de Ausências: registrar é de coordenador e gestor; a fila, de quem
// aprova; o painel, do RH. Gate de UI — as RPCs validam de novo no banco.
function AdicionalRoute({ escopo, children }) {
  const { user } = useAuth();
  const pode = {
    meus: podeRegistrarAdicional(user),
    aprovar: veAprovacoesAdicional(user),
    todos: isAusenciaRh(user),
  }[escopo];
  if (!pode) return <Navigate to="/home" replace />;
  return children;
}

// As quatro telas dos dois módulos: mesmo componente, descritor diferente
// (config/modulosAusencia.js). `key` obriga o React a remontar ao trocar de
// módulo ou de escopo, em vez de reaproveitar o estado da tela anterior.
function rotasAusencia(mod) {
  return [
    <Route key={`${mod.chave}-minha`} path={mod.rota}
      element={<LazyPage><MinhaAusencia key={mod.chave} mod={mod} /></LazyPage>} />,
    <Route key={`${mod.chave}-aprovacoes`} path={`${mod.rota}/aprovacoes`}
      element={(
        <AusenciaGestaoRoute rota={mod.rota}>
          <LazyPage><AprovacoesAusencia key={mod.chave} mod={mod} /></LazyPage>
        </AusenciaGestaoRoute>
      )} />,
    <Route key={`${mod.chave}-equipe`} path={`${mod.rota}/equipe`}
      element={(
        <AusenciaGestaoRoute rota={mod.rota}>
          <LazyPage><VisaoGeralAusencia key={`${mod.chave}-equipe`} mod={mod} escopo="equipe" /></LazyPage>
        </AusenciaGestaoRoute>
      )} />,
    <Route key={`${mod.chave}-painel`} path={`${mod.rota}/painel`}
      element={(
        <AusenciaRhRoute rota={mod.rota}>
          <LazyPage><VisaoGeralAusencia key={`${mod.chave}-todos`} mod={mod} escopo="todos" /></LazyPage>
        </AusenciaRhRoute>
      )} />,
  ];
}

function FeedRoute({ children }) {
  const { user } = useAuth();
  if (!veFeed(user)) return <Navigate to="/home" replace />;
  return children;
}

function HorasDpRoute({ children }) {
  const { user } = useAuth();
  if (!isHorasExtrasDp(user)) return <Navigate to="/home" replace />;
  return children;
}

function SolicAdminRoute({ children }) {
  const { modules } = useAuth();
  if (modules.solic !== 'admin') return <Navigate to="/solic/dashboard" replace />;
  return children;
}

export default function AppRoutes() {
  return (
    <HashRouter>
      {/* Passo a passo vivo (components/Tour): dentro do router, porque cada
          passo depende da rota, e em volta das rotas, porque o tutorial
          atravessa telas (o do feed começa na Home) e não pode recomeçar a cada troca. */}
      {/* Ver como (só super admin, config/verComo.js): por cima de todas as telas. */}
      <VerComo />
      {/* Cartão "versão nova, atualize a página": aparece sozinho após uma publicação. */}
      <AvisoVersaoNova />
      <VoltarAposLogin />
      <TourProvider>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicRoute>
                <LazyPage>
                  <Login />
                </LazyPage>
              </PublicRoute>
            }
          />

          {/* Aviso de Privacidade (LGPD): fora do ProtectedRoute de propósito. A
              lei manda divulgar o contato do encarregado, e o link também fica na
              tela de login — onde ninguém está autenticado. Não mostra dado de
              ninguém: é texto institucional. */}
          <Route path="/privacidade" element={<LazyPage><Privacidade /></LazyPage>} />

          {/* Home do portal: tela cheia, fora do Layout do DP (sem sidebar/header) */}
          <Route
            path="/home"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <Home />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          {/* Central de Aprovações: aberta a todo logado. Cada módulo continua
              decidindo quem pode aprovar o quê — a central só junta e reusa. */}
          <Route
            path="/aprovacoes"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <CentralAprovacoes />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          {/* Montanha de Palavras: telão (só quem modera) e tela de enviar
              (todo logado; é para onde o QR do telão leva). */}
          <Route
            path={ROTA_MONTANHA}
            element={<ProtectedRoute><MontanhaRoute><LazyPage><MontanhaTelao /></LazyPage></MontanhaRoute></ProtectedRoute>}
          />
          <Route
            path={ROTA_ENVIAR_PALAVRA}
            element={<ProtectedRoute><LazyPage><EnviarPalavra /></LazyPage></ProtectedRoute>}
          />

          {/* Mensagens de reconhecimento entre colegas ("o resultado é você"). */}
          <Route
            path={`${ROTA_MENSAGENS}/*`}
            element={<ProtectedRoute><MensagensRoute><LazyPage><Mensagens /></LazyPage></MensagensRoute></ProtectedRoute>}
          />

          {/* Humor da equipe/empresa: só números agregados. A tela devolve para a
              Home quem não é gestão nem RH; a RPC barra de novo no banco. */}
          <Route
            path="/humor"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <PainelHumor />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          {/* Feed: lançado em 23/10/2026, todo logado entra (antes, só o super
              admin; o FeedRoute ainda passa por veFeed, para dar para fechar de
              novo pelo FEED_LIBERADO). As RPCs barram quem está inativo. */}
          <Route
            path="/feed"
            element={
              <ProtectedRoute>
                <FeedRoute>
                  <LazyPage>
                    <Feed />
                  </LazyPage>
                </FeedRoute>
              </ProtectedRoute>
            }
          />

          {/* Avisos: todo logado lê e publica; as RPCs barram quem está inativo
              e só deixam o autor (ou a moderação) editar e apagar. */}
          <Route path="/avisos" element={<ProtectedRoute><LazyPage><Avisos /></LazyPage></ProtectedRoute>} />

          {/* Dúvidas: guias do DP (PHD Experience e Ajuda de Custo), só leitura. */}
          <Route path="/duvidas" element={<ProtectedRoute><LazyPage><Duvidas /></LazyPage></ProtectedRoute>} />
          <Route path="/avisos/novo" element={<ProtectedRoute><LazyPage><EditorAviso /></LazyPage></ProtectedRoute>} />
          <Route path="/avisos/:id" element={<ProtectedRoute><LazyPage><AvisoPagina /></LazyPage></ProtectedRoute>} />
          <Route path="/avisos/:id/editar" element={<ProtectedRoute><LazyPage><EditorAviso /></LazyPage></ProtectedRoute>} />

          {/* Personalização: moldura, título, tema do mês e enfeite dos recados,
              tudo de graça; o RH modera o título personalizado. Aberta a todo
              logado; as RPCs decidem o resto. /pontos era o endereço antigo. */}
          <Route path="/pontos" element={<Navigate to="/personalizacao" replace />} />
          <Route
            path="/personalizacao"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <Pontos />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          {/* Fale conosco: aberto a todo logado. A RLS decide o que cada um vê —
              quem atende enxerga a fila inteira, os demais só o que enviaram. */}
          <Route
            path="/fale-conosco"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <FaleConoscoCaixa />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          {/* Gerenciamento de acessos do portal — só o super-admin (gate na própria página) */}
          <Route
            path="/portal-admin"
            element={
              <ProtectedRoute>
                <LazyPage>
                  <PortalAdmin />
                </LazyPage>
              </ProtectedRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >

            <Route
              path="/admin/cadastro"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['admin']}>
                    <LazyPage>
                      <AdminCadastro />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/candidatos"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['admin']}>
                    <LazyPage>
                      <AdminCandidatos />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/listagem"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['admin']}>
                    <LazyPage>
                      <AdminListagem />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/solicitacoes"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['admin']}>
                    <LazyPage>
                      <AdminSolicitacoes />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/fluxos"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['admin']}>
                    <LazyPage>
                      <AdminFluxos />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />

            {/* Horas Extras — tratamento do DP. O pedido, o acompanhamento e a
                aprovação ficam na Gestão de Horas (/horas/extras). */}
            <Route
              path="/admin/horas-extras"
              element={
                <ModuleRoute module="dp">
                  <HorasDpRoute>
                    <LazyPage>
                      <PainelHorasExtras />
                    </LazyPage>
                  </HorasDpRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/horas-extras/excecoes"
              element={
                <ModuleRoute module="dp">
                  <HorasDpRoute>
                    <LazyPage>
                      <ExcecoesPrazoHE />
                    </LazyPage>
                  </HorasDpRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/admin/horas-extras/auditoria"
              element={
                <ModuleRoute module="dp">
                  <HorasDpRoute>
                    <LazyPage>
                      <AuditoriaHE />
                    </LazyPage>
                  </HorasDpRoute>
                </ModuleRoute>
              }
            />

            {/* Fechamento PJ. A casca carrega a base e guarda a competência em exibição. */}
            <Route
              path="/admin/fechamento-pj"
              element={
                <ModuleRoute module="dp">
                  <FechamentoPjRoute>
                    <LazyPage>
                      <FechamentoPjShell />
                    </LazyPage>
                  </FechamentoPjRoute>
                </ModuleRoute>
              }
            >
              <Route index element={<LazyPage><PjFolha /></LazyPage>} />
              <Route path="prestadores" element={<LazyPage><PjPrestadores /></LazyPage>} />
              <Route path="prestadores/:id" element={<LazyPage><PjPrestador /></LazyPage>} />
              <Route path="fornecedores" element={<LazyPage><PjFornecedores /></LazyPage>} />
              <Route path="relatorios" element={<LazyPage><PjRelatorios /></LazyPage>} />
              <Route path="historico" element={<LazyPage><PjHistorico /></LazyPage>} />
              <Route path="configuracoes" element={<LazyPage><PjConfiguracoes /></LazyPage>} />
            </Route>

            {/* Gestão de Ajuda de Custo. A casca guarda a competência em exibição. */}
            <Route
              path={ROTA_GESTAO_AJUDA_CUSTO}
              element={
                <ModuleRoute module="dp">
                  <GestaoAjudaCustoRoute>
                    <LazyPage>
                      <AcShell />
                    </LazyPage>
                  </GestaoAjudaCustoRoute>
                </ModuleRoute>
              }
            >
              <Route index element={<GestaoAjudaCustoRoute soDp><LazyPage><AcPainel /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="conferencia" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcConferencia /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="concessoes" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcConcessoes /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="aprovacao" element={<LazyPage><AcAprovacao /></LazyPage>} />
              <Route path="prazos" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcPrazos /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="lotes" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcLotes /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="comunicacoes" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcComunicacoes /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="auditoria" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcAuditoria /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="historico" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcHistorico /></LazyPage></GestaoAjudaCustoRoute>} />
              <Route path="fechamento" element={<GestaoAjudaCustoRoute soDp><LazyPage><AcFechamento /></LazyPage></GestaoAjudaCustoRoute>} />
            </Route>

            {/* Para conhecimento: a RPC devolve só os avisos da própria pessoa. */}
            <Route path="/conhecimento" element={<LazyPage><AvisosConhecimento /></LazyPage>} />

            {MODULOS_AUSENCIA.flatMap((mod) => rotasAusencia(mod))}

            {/* Folga de Campo: módulo próprio, sem saldo (config/folgaCampo.js). */}
            <Route
              path={ROTA_FOLGA_CAMPO}
              element={<FolgaCampoRoute><LazyPage><MinhaFolga /></LazyPage></FolgaCampoRoute>}
            />
            <Route
              path={`${ROTA_FOLGA_CAMPO}/aprovacoes`}
              element={<FolgaCampoRoute gestao><LazyPage><AprovacoesFolga /></LazyPage></FolgaCampoRoute>}
            />
            <Route
              path={`${ROTA_FOLGA_CAMPO}/equipe`}
              element={<FolgaCampoRoute gestao><LazyPage><ConsultaFolga key="equipe" escopo="equipe" /></LazyPage></FolgaCampoRoute>}
            />
            <Route
              path={`${ROTA_FOLGA_CAMPO}/painel`}
              element={<FolgaCampoRoute rh><LazyPage><ConsultaFolga key="todos" escopo="todos" /></LazyPage></FolgaCampoRoute>}
            />

            {/* Adicional de Ausências (config/adicionalAusencia.js). `key` remonta
                a tela ao trocar de escopo. */}
            {[['meus', ROTA_ADICIONAL], ['aprovar', `${ROTA_ADICIONAL}/aprovacoes`], ['todos', `${ROTA_ADICIONAL}/painel`]]
              .map(([escopo, path]) => (
                <Route key={`adicional-${escopo}`} path={path}
                  element={(
                    <AdicionalRoute escopo={escopo}>
                      <LazyPage><AdicionalAusencias key={escopo} escopo={escopo} /></LazyPage>
                    </AdicionalRoute>
                  )} />
              ))}

            <Route
              path="/gestor"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <GestorDashboard />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/aprovacoes"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <GestorAprovacoes />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/aprovacoes/:id"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <GestorDetalhes />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/equipe"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <GestorEquipe />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/ausencia"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <GestorAusencia />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/minha-ausencia"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador']}>
                    <LazyPage>
                      <UsuarioDashboard />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/solicitacoes"
              element={
                <ModuleRoute module="dp">
                  <Navigate to="/gestor/solicitacoes/nova" replace />
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/solicitacoes/nova"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador', 'rh']}>
                    <LazyPage>
                      <RequisicoesHub />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/solicitacoes/nova/:tipo"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador', 'rh']}>
                    <LazyPage>
                      <NovaRequisicao />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
            <Route
              path="/gestor/solicitacoes/acompanhar"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['gestor', 'coordenador', 'rh']}>
                    <LazyPage>
                      <AcompanharRequisicoes />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />

            <Route
              path="/organograma"
              element={
                <ProtectedRoute>
                  <OrganogramaRoute>
                    <LazyPage>
                      <ConsultaOrganograma />
                    </LazyPage>
                  </OrganogramaRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/valores"
              element={
                <ProtectedRoute>
                  <ValoresRoute>
                    <LazyPage>
                      <AjustesValores />
                    </LazyPage>
                  </ValoresRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/usuario"
              element={
                <ModuleRoute module="dp">
                  <ProtectedRoute allowedRoles={['usuario']}>
                    <LazyPage>
                      <UsuarioDashboard />
                    </LazyPage>
                  </ProtectedRoute>
                </ModuleRoute>
              }
            />
          </Route>

          <Route
            element={
              <ProtectedRoute>
                <ModuleRoute module="reembolso">
                  <FeedbackProvider>
                    <ReembolsoAppLayout />
                  </FeedbackProvider>
                </ModuleRoute>
              </ProtectedRoute>
            }
          >
            <Route path="/reembolsos" element={<LazyPage><Reembolsos kind="reembolso" /></LazyPage>} />
            {/* Antes de /reembolsos/:id, senão "dashboard" cairia no detalhe. */}
            <Route path="/reembolsos/dashboard" element={<LazyPage><DashboardReembolso /></LazyPage>} />
            <Route path="/reembolsos/novo" element={<LazyPage><ReembolsoForm kind="reembolso" /></LazyPage>} />
            <Route path="/reembolsos/:id/editar" element={<LazyPage><ReembolsoForm kind="reembolso" /></LazyPage>} />
            <Route path="/reembolsos/:id" element={<LazyPage><ReembolsoDetail /></LazyPage>} />
            <Route path="/adiantamentos" element={<LazyPage><Reembolsos kind="adiantamento" /></LazyPage>} />
            <Route path="/adiantamentos/novo" element={<LazyPage><ReembolsoForm kind="adiantamento" /></LazyPage>} />
            <Route path="/adiantamentos/:id/editar" element={<LazyPage><ReembolsoForm kind="adiantamento" /></LazyPage>} />
            <Route path="/adiantamentos/:id" element={<LazyPage><ReembolsoDetail /></LazyPage>} />
            <Route path="/adiantamentos/:id/prestar-contas" element={<LazyPage><PrestacaoContas /></LazyPage>} />
          </Route>

          <Route
            path="/solic"
            element={
              <ProtectedRoute>
                <ModuleRoute module="solic">
                  <SolicShell />
                </ModuleRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/solic/dashboard" replace />} />
            <Route path="dashboard" element={<LazyPage><SolicDashboard /></LazyPage>} />
            <Route path="survey" element={<LazyPage><SolicSurvey /></LazyPage>} />
            <Route path="surveys/new" element={<LazyPage><SolicSurveyNew /></LazyPage>} />
            <Route path="asset" element={<LazyPage><SolicAsset /></LazyPage>} />
            <Route path="admin/requests" element={<SolicAdminRoute><LazyPage><SolicAdminRequests /></LazyPage></SolicAdminRoute>} />
            <Route path="admin/prazos" element={<SolicAdminRoute><LazyPage><SolicAdminPrazos /></LazyPage></SolicAdminRoute>} />
            <Route path="admin/cadastros" element={<SolicAdminRoute><LazyPage><SolicAdminCadastros /></LazyPage></SolicAdminRoute>} />
            <Route path="admin/usuarios" element={<SolicAdminRoute><LazyPage><SolicAdminUsuarios /></LazyPage></SolicAdminRoute>} />
            <Route path="admin/contracts/new" element={<SolicAdminRoute><LazyPage><SolicAdminContractNew /></LazyPage></SolicAdminRoute>} />
          </Route>

          <Route
            path="/horas"
            element={
              <ProtectedRoute>
                {/* Módulo aberto a todos os usuários logados (sem gate de permissão). */}
                <HorasShell />
              </ProtectedRoute>
            }
          >
            {/* A diretoria não aponta horas: o índice depende do papel. */}
            <Route index element={<HorasIndex />} />
            <Route path="apontar" element={<LazyPage><HorasApontar /></LazyPage>} />
            <Route path="dashboard" element={<LazyPage><HorasDashboard /></LazyPage>} />
            <Route path="registros" element={<LazyPage><HorasRegistros /></LazyPage>} />
            <Route path="config" element={<LazyPage><HorasConfig /></LazyPage>} />
            {/* Campos que a equipe pede antes de iniciar o cronômetro. */}
            <Route path="config/apontamento" element={<LazyPage><HorasConfigApontamento /></LazyPage>} />
            {/* Quem enxerga cada projeto no seletor do apontamento. */}
            <Route path="config/projetos" element={<LazyPage><HorasConfigProjetos /></LazyPage>} />
            <Route path="equipe" element={<LazyPage><HorasEquipe /></LazyPage>} />
            {/* Rota antiga de Projetos: virou a aba Configuração. */}
            <Route path="projetos" element={<Navigate to="/horas/config" replace />} />

            {/* Horas Extras: pedir, acompanhar e aprovar — aberto a todos os
                logados, como o resto do módulo. O tratamento do DP (painel,
                exceções de prazo e auditoria) fica na Gestão de Pessoas. */}
            <Route path="extras" element={<Navigate to="/horas/extras/minhas" replace />} />
            <Route path="extras/nova" element={<LazyPage><HorasExtrasNova /></LazyPage>} />
            <Route path="extras/minhas" element={<LazyPage><HorasExtrasMinhas /></LazyPage>} />
            <Route path="extras/aprovacoes" element={<LazyPage><HorasExtrasAprovacoes /></LazyPage>} />
          </Route>

          <Route
            path="/financeiro"
            element={
              <ProtectedRoute>
                <ModuleRoute module="financeiro">
                  <FinanceiroShell />
                </ModuleRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/financeiro/dashboard" replace />} />
            <Route path="dashboard" element={<LazyPage><FinanceiroDashboard /></LazyPage>} />
            <Route path="cartoes" element={<LazyPage><FinanceiroCartoes /></LazyPage>} />
            <Route path="solicitacoes" element={<Navigate to="/financeiro/solicitacoes/nova" replace />} />
            {/* Acesso ao módulo já é gateado por cargo (ModuleRoute financeiro); quem
                está aqui pode abrir. Sem restrição extra por perfil (que não reflete cargo). */}
            <Route path="solicitacoes/nova" element={<LazyPage><FinanceiroHub /></LazyPage>} />
            <Route path="solicitacoes/nova/:tipo" element={<LazyPage><NovaSolicitacaoFin /></LazyPage>} />
            <Route path="solicitacoes/acompanhar" element={<LazyPage><AcompanharFin /></LazyPage>} />
            <Route path="fluxos" element={<LazyPage><FinanceiroFluxos /></LazyPage>} />
          </Route>

          {/* Atendimento: módulo aberto a todos os logados (como o Controle de
              Horas), então só ProtectedRoute — sem ModuleRoute. A camada de
              aprovação/atendimento é que terá gate próprio quando existir.
              Enquanto está em construção, a rota inteira (e as filhas junto)
              devolve para a Home, exceto para quem está testando. */}
          <Route
            path="/administrativo"
            element={
              <ProtectedRoute>
                <AdmEmBreveRoute>
                  <AdministrativoShell />
                </AdmEmBreveRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/administrativo/novo" replace />} />
            <Route path="novo" element={<LazyPage><CatalogoAdm /></LazyPage>} />
            <Route path="novo/:classe/:servico" element={<LazyPage><NovoChamadoAdm /></LazyPage>} />
            <Route path="meus" element={<LazyPage><MeusChamadosAdm /></LazyPage>} />
            <Route path="aprovacoes" element={<LazyPage><AprovacoesAdm /></LazyPage>} />
            <Route path="fila" element={<LazyPage><FilaAdm /></LazyPage>} />
            <Route path="kanban" element={<LazyPage><KanbanAdm /></LazyPage>} />
            <Route path="chamado/:id" element={<LazyPage><ChamadoAdm /></LazyPage>} />
            <Route path="config" element={<LazyPage><ConfigAdm /></LazyPage>} />
            <Route path="fluxos" element={<LazyPage><FluxosAdm /></LazyPage>} />
            <Route path="dashboard" element={<LazyPage><DashboardAdm /></LazyPage>} />
            <Route path="satisfacao" element={<LazyPage><SatisfacaoAdm /></LazyPage>} />
          </Route>

          {/* Estoque: almoxarifado de EPIs e uniformes. Consultar é de todos os
              logados — é o que o Adm precisa antes de prometer um item; movimentar
              é do time do Adm, e quem barra é a RLS. Enquanto está em construção,
              a rota inteira devolve para a Home, exceto para quem está testando. */}
          <Route
            path="/estoque"
            element={
              <ProtectedRoute>
                <EstoqueEmBreveRoute>
                  <EstoqueShell />
                </EstoqueEmBreveRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/estoque/posicao" replace />} />
            <Route path="posicao" element={<LazyPage><PosicaoEstoque /></LazyPage>} />
            <Route path="entrada" element={<LazyPage><EntradaEstoque /></LazyPage>} />
            <Route path="saida" element={<LazyPage><SaidaEstoque /></LazyPage>} />
            <Route path="ajuste" element={<LazyPage><AjusteEstoque /></LazyPage>} />
            <Route path="movimentos" element={<LazyPage><MovimentosEstoque /></LazyPage>} />
            <Route path="dashboard" element={<LazyPage><DashboardEstoque /></LazyPage>} />
          </Route>

          {/* Mobilização: o passo a passo que a planilha controlava. Acompanhar é
              de todos os logados, como no Adm — a RLS mostra a cada um os
              processos em que ele está envolvido; abrir processo e configurar o
              catálogo são do time do Adm. Enquanto está em construção, a rota
              inteira devolve para a Home, exceto para quem está testando. */}
          <Route
            path="/mobilizacao"
            element={
              <ProtectedRoute>
                <MobilizacaoEmBreveRoute>
                  <MobilizacaoShell />
                </MobilizacaoEmBreveRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/mobilizacao/kanban" replace />} />
            <Route path="kanban" element={<LazyPage><KanbanMob /></LazyPage>} />
            <Route path="fila" element={<LazyPage><FilaMob /></LazyPage>} />
            <Route path="processos" element={<LazyPage><ProcessosMob /></LazyPage>} />
            <Route path="mobilizados" element={<LazyPage><MobilizadosMob /></LazyPage>} />
            <Route path="historico" element={<LazyPage><HistoricoMob /></LazyPage>} />
            <Route path="processo/:id" element={<LazyPage><ProcessoMob /></LazyPage>} />
            <Route path="nova" element={<LazyPage><NovaMob /></LazyPage>} />
            <Route path="dashboard" element={<LazyPage><DashboardMob /></LazyPage>} />
            <Route path="catalogo" element={<LazyPage><CatalogoMob /></LazyPage>} />
            {/* A torre saiu daqui e virou modulo proprio. A rota fica como
                redirecionamento porque ela circulou como link durante a revisao —
                tirar de vez transformaria esses links em volta para a Home, sem
                explicacao. */}
            <Route path="torre" element={<Navigate to="/torre/mapa" replace />} />
          </Route>

          {/* Card "Administrativo" da Home: as duas planilhas do setor viraram
              módulos, em lançamento restrito e sem consulta geral (config/setorAdm.js). */}
          <Route
            path="/frota"
            element={
              <ProtectedRoute>
                <SetorAdmRoute>
                  <FrotaShell />
                </SetorAdmRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/frota/painel" replace />} />
            <Route path="painel" element={<LazyPage><PainelFrota /></LazyPage>} />
            <Route path="veiculos" element={<LazyPage><VeiculosFrota /></LazyPage>} />
            <Route path="faturas" element={<LazyPage><FaturasFrota /></LazyPage>} />
            <Route path="mensal" element={<LazyPage><MensalFrota /></LazyPage>} />
            <Route path="combustivel" element={<LazyPage><CombustivelFrota /></LazyPage>} />
            <Route path="quilometragem" element={<LazyPage><QuilometragemFrota /></LazyPage>} />
            <Route path="manutencao" element={<LazyPage><ManutencaoFrota /></LazyPage>} />
            <Route path="ocorrencias" element={<LazyPage><OcorrenciasFrota /></LazyPage>} />
            <Route path="condutores" element={<LazyPage><CondutoresFrota /></LazyPage>} />
            <Route path="relatorios" element={<LazyPage><RelatoriosFrota /></LazyPage>} />
            <Route path="configuracoes" element={<LazyPage><ConfiguracoesFrota /></LazyPage>} />
          </Route>
          <Route
            path="/alojamentos"
            element={
              <ProtectedRoute>
                <SetorAdmRoute>
                  <AlojamentosShell />
                </SetorAdmRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/alojamentos/inicio" replace />} />
            <Route path="inicio" element={<LazyPage><InicioAloj /></LazyPage>} />
            <Route path="lista" element={<LazyPage><ListaAloj /></LazyPage>} />
            <Route path="imovel/:id" element={<LazyPage><DetalheAloj /></LazyPage>} />
            <Route path="ocupacao" element={<LazyPage><OcupacaoAloj /></LazyPage>} />
            <Route path="pagamentos" element={<LazyPage><PagamentosAloj /></LazyPage>} />
            {/* Subaba de Pagamentos: debaixo de /pagamentos para o menu acender o item certo. */}
            <Route path="pagamentos/faturas" element={<LazyPage><FaturasAloj /></LazyPage>} />
            <Route path="faturas" element={<Navigate to="/alojamentos/pagamentos/faturas" replace />} />
            <Route path="mobiliario" element={<LazyPage><MobiliarioAloj /></LazyPage>} />
          </Route>

          {/* TI: controle de ativos e termos de responsabilidade (config/ti.js). */}
          <Route
            path="/ti"
            element={
              <ProtectedRoute>
                <TiRoute>
                  <TiShell />
                </TiRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<TiInicio />} />
            <Route path="painel" element={<TiTimeRoute><LazyPage><PainelTi /></LazyPage></TiTimeRoute>} />
            <Route path="ativos" element={<TiTimeRoute><LazyPage><AtivosTi /></LazyPage></TiTimeRoute>} />
            <Route path="alocar" element={<TiTimeRoute><LazyPage><AlocarTi /></LazyPage></TiTimeRoute>} />
            <Route path="movimentar" element={<LazyPage><MovimentarTi /></LazyPage>} />
            <Route path="transicoes" element={<TiTransicoesRoute><LazyPage><TransicoesTi /></LazyPage></TiTransicoesRoute>} />
            {/* Pendências de termos virou a lista da tela de termos. */}
            <Route path="pendencias" element={<Navigate to="/ti/termos" replace />} />
            <Route path="termos" element={<LazyPage><TermosTi /></LazyPage>} />
            <Route path="modelos" element={<LazyPage><ModelosTi /></LazyPage>} />
          </Route>

          {/* Torre de Controle: a mesma visão da torre da Mobilização, servida
              como módulo próprio para quem não trabalha dentro dela. SÓ LEITURA —
              existe para a reunião de torre, onde o Adm apresenta e cada
              responsável confere o que é seu. */}
          <Route
            path="/torre"
            element={(
              <ProtectedRoute>
                <TorreRoute>
                  <TorreShell />
                </TorreRoute>
              </ProtectedRoute>
            )}
          >
            <Route index element={<Navigate to="/torre/mapa" replace />} />
            <Route path="mapa" element={<LazyPage><MapaTorre /></LazyPage>} />
            <Route path="quadro" element={<LazyPage><QuadroTorre /></LazyPage>} />
            <Route path="etapas" element={<LazyPage><EtapasTorre /></LazyPage>} />
          </Route>

          {/* PLR: metas e resultados por setor (aba SETORES da plr.xlsx) e o
              resultado por pessoa (aba CALCULO PLR, com os números do HUB).
              O gestor vê o setor dele, o usuário só a própria linha, e a edição
              é do admin. */}
          <Route
            path="/plr"
            element={(
              <ProtectedRoute>
                <PlrRoute>
                  <PlrShell />
                </PlrRoute>
              </ProtectedRoute>
            )}
          >
            <Route index element={<PlrInicio />} />
            <Route path="setores" element={<PlrSetoresRoute><LazyPage><SetoresPlr /></LazyPage></PlrSetoresRoute>} />
            <Route path="resultado" element={<LazyPage><ResultadoPlr /></LazyPage>} />
            <Route
              path="editar"
              element={<PlrEdicaoRoute><LazyPage><EditarPlr /></LazyPage></PlrEdicaoRoute>}
            />
          </Route>

          {/* Programas: os programas internos da PHD (Campo de Ideias e Alavanca).
              Aberto a todos os logados, como a Gestão de Horas — só o painel da
              Alavanca tem dono (o time comercial), e o gate dele fica na própria
              página. Enquanto está em construção, a rota inteira devolve para a
              Home, exceto para quem está testando. */}
          <Route
            path="/programas"
            element={
              <ProtectedRoute>
                <ProgramasEmBreveRoute>
                  <ProgramasShell />
                </ProgramasEmBreveRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/programas/inicio" replace />} />
            <Route path="inicio" element={<LazyPage><InicioProgramas /></LazyPage>} />
            {/* Mesma divisão dos dois programas: "ideias" é onde se participa
                (botões + o que eu registrei) e "dashboard" é onde se lê. A rota
                antiga de escolha entre as formas redireciona — link guardado não
                pode cair em página morta. */}
            <Route path="dashboard" element={<LazyPage><DashboardIdeias /></LazyPage>} />
            <Route path="ideias" element={<LazyPage><CampoDeIdeias /></LazyPage>} />
            <Route path="ideias/nova" element={<Navigate to="/programas/ideias" replace />} />
            <Route path="ideias/nova/:tipo" element={<LazyPage><NovaIdeia /></LazyPage>} />
            <Route path="ideias/:id/roi" element={<LazyPage><FichaRoi /></LazyPage>} />
            <Route path="ranking" element={<LazyPage><RankingInovacao /></LazyPage>} />
            <Route path="iniciativas" element={<LazyPage><IniciativasEmUso /></LazyPage>} />
            <Route path="pedidos" element={<LazyPage><PedidosIniciativa /></LazyPage>} />
            <Route path="alavanca" element={<LazyPage><MinhasIndicacoes /></LazyPage>} />
            <Route path="alavanca/nova" element={<LazyPage><NovaIndicacao /></LazyPage>} />
            {/* Irmão de /alavanca, e não filho: a sidebar marca o item ativo por
                startsWith, e aninhado os dois links acenderiam juntos. */}
            <Route path="painel-alavanca" element={<LazyPage><PainelAlavanca /></LazyPage>} />
            <Route path="awards" element={<LazyPage><ProjetosDoAno /></LazyPage>} />
            <Route path="awards/novo" element={<LazyPage><FormProjetoAwards /></LazyPage>} />
            <Route path="awards/:id/editar" element={<LazyPage><FormProjetoAwards /></LazyPage>} />
            <Route path="inscritos-awards" element={<LazyPage><ProjetosInscritos /></LazyPage>} />
          </Route>

          <Route path="*" element={<Navigate to="/home" replace />} />
        </Routes>
      </TourProvider>
    </HashRouter>
  );
}
