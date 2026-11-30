import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Users, BarChart3, Clock, CreditCard, Headset, Sparkles, ShieldCheck, LogOut, ArrowRight, Lock, Hourglass, Blocks, MessageSquarePlus, Megaphone, Radar, Star, Newspaper, Target, Building2, MonitorSmartphone, MountainSnow, MessageCircleHeart, HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePontos } from '../../contexts/PontosContext';
import { NATAL } from '../../config/natalImagens';
import CardFantasia from './CardFantasia';
import { novidadesDoFeed } from '../../services/feed';
import { veFeed } from '../../config/feed';
import Insignia from '../../components/Pontos/Insignia';
import { NOME_TITULO } from '../../config/pontos';
import { isSuperAdmin } from '../../config/superAdmin';
import { moderaMontanha, ROTA_MONTANHA } from '../../config/montanha';
import { podeAcessarMensagens, ROTA_MENSAGENS } from '../../config/mensagens';
import { contarMensagensNaoLidas } from '../../services/mensagens';
import { areasAdministrativoDe } from '../../config/administrativo';
import { podeAcessarSetorAdm } from '../../config/setorAdm';
import { podeAcessarTi, podeEditarTi } from '../../config/ti';
import { podeAcessarProgramas } from '../../config/programas';
import { podeVerTorre } from '../../config/torre';
import { podeVerPlr, rotaInicialPlr, veSetoresPlr, veTodosSetoresPlr } from '../../config/plr';
import { areasFinanceiroDe } from '../../config/financeiro';
import { FALE_CONOSCO_ATIVO, FALE_CONOSCO_OPEN_EVENT, SLA_HORAS, MSG_FALE_CONOSCO_TRAVADO, faleConoscoTravado } from '../../config/suporte';
import { NOVIDADES, ULTIMA_NOVIDADE, novidadesNaoVistas, tutorialDasNovidades } from '../../config/novidades';
import { useTour } from '../../components/Tour/TourContext';
import FaleConoscoModal from '../../components/FaleConosco/FaleConoscoModal';
import SolucoesModal from './SolucoesModal';
import ProgramasModal from './ProgramasModal';
import FinanceiroModal from './FinanceiroModal';
import HorasModal from './HorasModal';
import { AREAS_HORAS } from '../../config/horas';
import AdministrativoModal from './AdministrativoModal';
import SetorAdmModal from './SetorAdmModal';
import GestaoPessoasModal from './GestaoPessoasModal';
import HumorDoDia from './HumorDoDia';
import AniversariantesMes from './AniversariantesMes';
import AusenciasProximas from './AusenciasProximas';
import DestaqueDoDia from './DestaqueDoDia';
import AprovacoesHome from './AprovacoesHome';
import BuscaPortal from './BuscaPortal';
import ContratosHome from './ContratosHome';
import AvisosHome from '../Avisos/AvisosHome';
import { iniciais, nomeProprio } from '../../utils/pessoas';
import { areasGestaoPessoas } from '../../components/Layout/nav';
import NovidadesModal from '../../components/Novidades/NovidadesModal';
import AvisoTermoTi from '../../components/AvisoTermoTi/AvisoTermoTi';
import AvisoEvento from '../../components/AvisoEvento/AvisoEvento';
import { abrirAvisoEvento, fecharAvisoEvento } from '../../config/avisoEvento';
import { avisoTermoJaVisto, marcarAvisoTermoVisto, meusEquipamentosSemTermo } from '../../modules/ti/lib/avisoTermo';
import SinoNotificacoes from '../../components/Notificacoes/SinoNotificacoes';
import AtalhoAprovacoes from '../../modules/aprovacoes/AtalhoAprovacoes';
import AvatarUsuario from '../../components/UI/AvatarUsuario';
import { abrirFantasia } from '../../components/Pontos/abrirFantasia';
import { nomeCurto } from '../../utils/formatters';
import './Home.css';

const preCarregarLoja = () => { import('../Pontos/Pontos'); };

// "Terça-feira, 13 de outubro"
const hojePorExtenso = () => {
  const t = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export default function Home() {
  const { user, modules, logout, marcarNovidadesVistas } = useAuth();
  const saudacao = nomeProprio(nomeCurto(user?.nome));
  const { perfil, saldo, tema } = usePontos();
  // Aviso do sino de curtida ou comentário: /home?fantasia=<id> abre a fantasia.
  const [params, setParams] = useSearchParams();
  const fantasiaPedida = params.get('fantasia');
  useEffect(() => {
    if (!fantasiaPedida) return;
    abrirFantasia(fantasiaPedida);
    setParams((p) => { p.delete('fantasia'); return p; }, { replace: true });
  }, [fantasiaPedida, setParams]);
  const { iniciar } = useTour();
  const [novosNoFeed, setNovosNoFeed] = useState(0);
  useEffect(() => {
    let vivo = true;
    if (veFeed(user)) novidadesDoFeed().then((n) => { if (vivo) setNovosNoFeed(n); });
    return () => { vivo = false; };
  }, [user]);
  // Mensagens de reconhecimento que chegaram e ainda não foram lidas: vão na
  // descrição do card (os cards da Home não têm contador próprio).
  const [mensagensNovas, setMensagensNovas] = useState(0);
  useEffect(() => {
    let vivo = true;
    if (podeAcessarMensagens(user)) contarMensagensNaoLidas().then((n) => { if (vivo) setMensagensNovas(n); });
    return () => { vivo = false; };
  }, [user]);
  const [solucoesAbertas, setSolucoesAbertas] = useState(false);
  const [programasAbertos, setProgramasAbertos] = useState(false);
  const [financeiroAberto, setFinanceiroAberto] = useState(false);
  const [horasAberto, setHorasAberto] = useState(false);
  const [admAberto, setAdmAberto] = useState(false);
  const [setorAdmAberto, setSetorAdmAberto] = useState(false);
  const [gpAberto, setGpAberto] = useState(false);

  // "O que mudou na plataforma": a Home é a primeira tela depois do login, e é
  // aqui que o aviso aparece — uma vez por versão, por pessoa (o carimbo vai
  // para o banco em marcarNovidadesVistas). Fora isso, o botão da barra reabre
  // o histórico quando a pessoa quiser.
  const naoVistas = useMemo(() => novidadesNaoVistas(user?.novidadesVistoId), [user?.novidadesVistoId]);
  // Estado inicial e não efeito: a Home só monta com o usuário já carregado
  // (ProtectedRoute), então o que abre sozinho se decide no primeiro render.
  const [novidades, setNovidades] = useState(() => (naoVistas.length ? { itens: naoVistas, historico: false } : null));

  // Save the date do PHD Day: a cada entrada no portal, até 17/12. Vem antes
  // das Novidades e do aviso da TI, que esperam ele fechar.
  const [avisoEvento, setAvisoEvento] = useState(abrirAvisoEvento);

  // Termo de responsabilidade da TI: quem está com equipamento e ainda não
  // aceitou vê um aviso ao entrar (uma vez por sessão). Espera as Novidades
  // fecharem para não abrir um popup por cima do outro.
  const navigate = useNavigate();
  const [termoPendente, setTermoPendente] = useState([]);
  useEffect(() => {
    if (!user?.email || avisoTermoJaVisto(user.email)) return undefined;
    let vivo = true;
    meusEquipamentosSemTermo(user.email).then((lista) => { if (vivo) setTermoPendente(lista); });
    return () => { vivo = false; };
  }, [user?.email]);
  const fecharAvisoTermo = () => {
    marcarAvisoTermoVisto(user?.email);
    setTermoPendente([]);
  };

  const fecharNovidades = () => {
    // O aviso que abriu sozinho e traz um passo a passo (o `tutorial` da
    // versão, em config/novidades.js) emenda nele ao fechar, por qualquer
    // caminho: o botão já dizia "Ver como funciona", e quem fechou no X também
    // nunca viu onde clicar. Fechar o histórico não começa nada — lá o passo
    // a passo tem botão próprio.
    const tutorial = novidades && !novidades.historico ? tutorialDasNovidades(naoVistas) : null;
    setNovidades(null);
    // Carimba sempre a versão mais recente: quem fechou viu o que havia de novo,
    // e reabrir pelo botão não deve ressuscitar o aviso automático.
    if (naoVistas.length) marcarNovidadesVistas(ULTIMA_NOVIDADE.id);
    if (tutorial) iniciar(tutorial);
  };

  // Com as duas áreas liberadas, a escolha (Cartões / Reembolso) vem antes de
  // entrar, como no card "Programas". Com uma só, o popup teria um botão
  // sozinho — um clique a mais para não escolher nada —, então vai direto.
  const areasFin = areasFinanceiroDe(modules);
  // Gestão de Pessoas: sempre abre o popup de áreas. A Ausência Programada é
  // de todo colaborador, então até quem não tem perfil de DP (modules.dp) tem
  // pelo menos esse card — as demais áreas continuam só para quem já as tinha.
  const areasGp = areasGestaoPessoas({ perfil: user?.perfil, user });

  // Chamados, Estoque e Mobilização viraram um card só — são o mesmo time, e
  // três cards lado a lado faziam a Home pedir que a pessoa soubesse de antemão
  // em qual deles o que ela precisa mora. Com uma área só liberada o popup
  // teria um botão sozinho, então vai direto, como no card "Financeiro".
  const areasAdm = areasAdministrativoDe(user);

  const cards = [
    {
      acao: () => setGpAberto(true),
      icon: Users,
      tone: 'blue',
      title: 'Gestão de Pessoas',
      desc: 'Ausência programada, requisições e equipe',
      // Sem nenhuma área (caso raro): card com cadeado em vez de sumir.
      locked: areasGp.length === 0,
    },
    {
      to: '/solic/dashboard',
      icon: BarChart3,
      tone: 'teal',
      title: 'Dados',
      desc: 'Demandas de BI e acompanhamento',
      // Aberto a todo cadastrado: o perfil é auto-provisionado no login.
      // Sem perfil (caso raro), o card aparece com cadeado em vez de sumir.
      locked: !modules.solic,
    },
    {
      // Módulo aberto a todos: card sempre visível, sem gate de permissão.
      // Apontamento e Horas Extras se resolvem em telas diferentes, então o
      // card abre a escolha em popup (ver AREAS_HORAS em config/horas.js) —
      // mesmo desenho do card "Financeiro". Com Horas Extras oculta só sobra
      // uma área, e um popup de um botão só não faz sentido: vai direto.
      ...(AREAS_HORAS.length > 1
        ? { acao: () => setHorasAberto(true) }
        : { to: AREAS_HORAS[0].href }),
      icon: Clock,
      tone: 'teal',
      title: 'Gestão de Horas',
      desc: AREAS_HORAS.length > 1
        ? 'Apontamento por projeto e solicitação de horas extras'
        : 'Apontamento de horas por projeto',
    },
    {
      // Card guarda-chuva do time do Adm: Chamados, Estoque e Mobilização (ver
      // AREAS_ADMINISTRATIVO em config/administrativo.js). Cada área mantém o
      // próprio gate — Estoque e Mobilização seguem em lançamento restrito e
      // só aparecem no popup para quem já entrava neles.
      ...(areasAdm.length > 1
        ? { acao: () => setAdmAberto(true) }
        : { to: areasAdm[0]?.href || '/administrativo/novo' }),
      icon: Headset,
      tone: 'terracotta',
      title: 'Atendimento',
      desc: 'Chamados, almoxarifado e mobilização',
      locked: areasAdm.length === 0,
    },
    // O SETOR administrativo: Frota e Alojamentos (config/setorAdm.js). É
    // rotina interna do time, então quem não tem acesso nem vê o card, em vez
    // de vê-lo com cadeado.
    podeAcessarSetorAdm(user) && {
      acao: () => setSetorAdmAberto(true),
      icon: Building2,
      tone: 'blue',
      title: 'Administrativo',
      desc: 'Gestão de frota e de alojamentos',
    },
    // TI (config/ti.js): aberto a todos. O time de TI vê tudo; os demais
    // consultam os equipamentos deles e da equipe abaixo na hierarquia.
    podeAcessarTi(user) && {
      to: podeEditarTi(user) ? '/ti/painel' : '/ti/modelos',
      icon: MonitorSmartphone,
      tone: 'slate',
      title: 'TI',
      desc: podeEditarTi(user)
        ? 'Controle de ativos e termos de responsabilidade'
        : 'Seus equipamentos e os da sua equipe',
    },
    {
      // Aberto a todos os logados, como a Gestão de Horas (lançado em
      // 2026-08-28; a trava está em PROGRAMAS_EM_BREVE, config/programas.js).
      // Não navega: abre a escolha de programa em popup, e o programa
      // escolhido é que leva para dentro do módulo.
      acao: () => setProgramasAbertos(true),
      icon: Sparkles,
      tone: 'terracotta',
      title: 'Programas',
      desc: 'Campo de Ideias e indicações da Alavanca PHD',
      locked: !podeAcessarProgramas(user),
      emBreve: !podeAcessarProgramas(user),
    },
    {
      // Só consulta: o quadro e a lista de etapas, sem nenhuma edição. É a
      // tela da reunião de torre, para coordenação, gerência e diretoria.
      to: '/torre/mapa',
      icon: Radar,
      tone: 'slate',
      title: 'Torre de Controle',
      desc: 'Status dos seus chamados e mobilizações, num quadro só',
      locked: !podeVerTorre(user, modules),
      emBreve: !podeVerTorre(user, modules),
    },
    // PLR: só para admin, gestor ou usuário do módulo (config/plr.js). Quem não tem não vê o card nem com cadeado — PLR não é módulo "em breve", e
    // o cadeado faria a pessoa perguntar por um acesso que não vai ganhar.
    podeVerPlr(modules) && {
      to: rotaInicialPlr(modules),
      icon: Target,
      tone: 'blue',
      title: 'Resultados',
      desc: veTodosSetoresPlr(modules)
        ? 'Metas e resultados de todos os setores'
        : veSetoresPlr(modules)
          ? 'Metas e resultados do seu setor'
          : 'Os seus Resultados',
    },
    {
      // Cartões e Reembolso são duas rotinas sem relação uma com a outra, então
      // o card abre a escolha em popup (ver AREAS_FINANCEIRO em
      // config/financeiro.js). Com acesso a uma só, navega direto para ela —
      // é também o que garante porta de entrada para quem tem só o Reembolso,
      // que deixou de ser card próprio e virou grupo na sidebar do Financeiro.
      ...(areasFin.length > 1
        ? { acao: () => setFinanceiroAberto(true) }
        : { to: areasFin[0]?.href || '/financeiro' }),
      icon: CreditCard,
      tone: 'blue',
      title: 'Financeiro',
      desc: 'Cartões virtuais, limites e reembolsos',
      // Sem acesso: card aparece esmaecido/com cadeado. Liberação em "Gerenciar acessos".
      locked: areasFin.length === 0,
    },
    // Montanha de Palavras (config/montanha.js): o card leva ao telão, que é
    // só de quem modera. Os demais chegam à tela de enviar pelo QR, sem card.
    moderaMontanha(user) && {
      to: ROTA_MONTANHA,
      icon: MountainSnow,
      tone: 'terracotta',
      title: 'Montanha de Palavras',
      desc: 'Telão ao vivo: cada um manda a sua palavra pelo QR',
    },
    // Mensagens de reconhecimento (config/mensagens.js). Em piloto: o card só
    // aparece para quem está em LIBERADOS.
    podeAcessarMensagens(user) && {
      to: ROTA_MENSAGENS,
      icon: MessageCircleHeart,
      tone: 'terracotta',
      title: 'Mensagens',
      desc: mensagensNovas > 0
        ? `${mensagensNovas} mensage${mensagensNovas === 1 ? 'm nova' : 'ns novas'} para você`
        : 'Reconheça um colega e veja o que deixaram para você',
    },
    isSuperAdmin(user) && {
      to: '/portal-admin',
      icon: ShieldCheck,
      tone: 'slate',
      title: 'Gerenciar acessos',
      desc: 'Papéis e acessos de todos os usuários, em todos os apps',
    },
    {
      // Atalhos para as ferramentas externas da empresa: abre o popup
      // SolucoesModal (lista em src/config/solucoesIntegradas.js).
      acao: () => setSolucoesAbertas(true),
      icon: Blocks,
      tone: 'terracotta',
      title: 'Soluções Integradas',
      desc: 'Acesso rápido às ferramentas usadas na empresa',
    },
    {
      // Sempre o último card: os guias do DP para consulta (config/duvidas.js).
      to: '/duvidas',
      icon: HelpCircle,
      tone: 'blue',
      title: 'Dúvidas',
      desc: 'Benefícios, rotina de DP e Ajuda de Custo',
    },
  ].filter(Boolean);
  // Os travados saem da grade: ocupavam o lugar de um módulo que funciona e
  // disputavam a atenção com ele. Viram uma linha discreta no fim.
  const abertos = cards.filter((c) => !c.locked);
  const travados = cards.filter((c) => c.locked);

  return (
    <div className="home-hero">
      {FALE_CONOSCO_ATIVO && <FaleConoscoModal modulo="Portal" />}
      <header className="home-topbar">
        <div className="home-brand">
          <span className="home-logo-brand" role="img" aria-label="PHD Engenharia" />
        </div>
        <div className="home-user">
          {/* O canal também na Home: é a tela em que a pessoa está quando o que
              ela quer dizer é sobre o portal inteiro, e não sobre um módulo. */}
          {/* Histórico de novidades. Só o ícone, como o sino ao lado: o ponto
              acende quando há versão que esta pessoa ainda não viu — some
              assim que ela fecha o aviso. */}
          <button
            type="button"
            className="home-iconbtn home-novidades"
            onClick={() => setNovidades({ itens: NOVIDADES, historico: true })}
            aria-label={naoVistas.length > 0 ? 'Novidades (tem coisa nova)' : 'Novidades'}
            title="Novidades — o que mudou na plataforma"
          >
            <Megaphone size={18} />
            {naoVistas.length > 0 && <span className="home-novidades-dot" aria-hidden="true" />}
          </button>
          {/* Feed PHD: posts, curtidas e comentários (pages/Feed). */}
          {/* Post novo avisa SÓ aqui, com o número do que chegou desde a última
              visita; o sino fica para quando a pessoa é marcada. É também o
              primeiro passo do passo a passo do feed (data-tour). */}
          {veFeed(user) && (
          <Link to="/feed" className="home-iconbtn" data-tour="home-feed" title="Feed PHD — o que está rolando na empresa"
            aria-label={novosNoFeed > 0 ? `Feed PHD (${novosNoFeed} post${novosNoFeed === 1 ? '' : 's'} novo${novosNoFeed === 1 ? '' : 's'})` : 'Feed PHD'}>
            <Newspaper size={18} />
            {novosNoFeed > 0 && <span className="home-feed-contador" aria-hidden="true">{novosNoFeed > 9 ? '9+' : novosNoFeed}</span>}
          </Link>
          )}
          {/* Pontos: o saldo, ao lado de Novidades, leva para a Personalização.
              É também o alvo do "+N" que voa quando a pessoa ganha pontos. */}
          {saldo !== null && (
            <Link to="/personalizacao" className="home-pontos" data-pontos-alvo
              onMouseEnter={preCarregarLoja} onFocus={preCarregarLoja}
              aria-label={`${saldo} pontos. Abrir a Personalização`} title="Seus pontos. Troque por molduras, títulos e temas">
              <Star size={16} aria-hidden="true" /> <b>{saldo.toLocaleString('pt-BR')}</b> pts
            </Link>
          )}
          {/* A central de notificações é uma só; na Home ela fica no mesmo
              formato do botão de Novidades. */}
          <AtalhoAprovacoes className="home-iconbtn" />
          <SinoNotificacoes />
          {FALE_CONOSCO_ATIVO && (
          <button
            type="button"
            className="home-fale"
            onClick={() => window.dispatchEvent(new Event(FALE_CONOSCO_OPEN_EVENT))}
            disabled={faleConoscoTravado(user)}
            style={faleConoscoTravado(user) ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
            title={faleConoscoTravado(user)
              ? MSG_FALE_CONOSCO_TRAVADO
              : `Fale conosco — bug, melhoria ou elogio (resposta em até ${SLA_HORAS}h)`}
          >
            {faleConoscoTravado(user) ? <Lock size={16} /> : <MessageSquarePlus size={16} />}
            Fale conosco
          </button>
          )}
          {/* Tema de Natal: ao lado do Sair, sempre a moldura de Natal, seja qual for a escolhida. */}
          <AvatarUsuario className="home-avatar" iniciais={iniciais(user?.nome)} title={user?.nome}
            molduraFixa={tema === 'natal' ? 'm-natal' : null} />
          <button type="button" className="home-logout" onClick={logout}>
            <LogOut size={16} />
            Sair
          </button>
        </div>
      </header>

      <main className="home-main">
        <div className="home-col">
          <DestaqueDoDia />
          <div className="home-ola">
            <div>
              <h1>{saudacao ? `Olá, ${saudacao}!` : 'Olá!'} <span className="home-foguete" aria-hidden="true">🚀</span>
                {/* Tema de Natal: o presépio ao lado da árvore e do presente (styles/pontos.css). */}
                {tema === 'natal' && <img className="home-presepio" src={NATAL.presepio} alt="" aria-hidden="true" />}
              </h1>
              <p className="home-sub">{hojePorExtenso()}</p>
              {/* O título (insígnia) que a pessoa usa, abaixo da saudação. */}
              {perfil?.titulo && (
                <div className="home-pontos-linha">
                  <Insignia id={perfil.titulo} nome={NOME_TITULO[perfil.titulo]} texto={perfil.titulo_texto} mini />
                </div>
              )}
            </div>
            <HumorDoDia />
          </div>

          {/* Busca: acha qualquer tela, chamado ou ferramenta pelo nome, sem a
              pessoa precisar saber em qual card mora. */}
          <BuscaPortal onAcao={(a) => { if (a === 'solucoes') setSolucoesAbertas(true); }} />

          {/* A Central de Aprovações deixou de ser card: é a única coisa da
              Home que pede ação, então vem antes dos módulos. */}
          <AprovacoesHome />

          {/* Avisos da empresa (pages/Avisos): os mais recentes, um banner por vez. */}
          <AvisosHome />

          {/* Manutenção do cadastro de contratos. Só o super admin vê, e só
              quando há contrato sem o nome do cliente — o próprio componente
              decide isso e devolve null no resto do tempo. */}
          <ContratosHome />

          <h2 className="home-mods-tit">Seus módulos</h2>
          <div className="home-cards">
            {abertos.map((c) => {
              const Icon = c.icon;
              const conteudo = (
                <>
                  <span className={`home-card-icon tone-${c.tone}`}>
                    <Icon size={26} />
                  </span>
                  <h3>{c.title}</h3>
                  <p>{c.desc}</p>
                  <span className="home-card-cta">
                    {c.acao ? 'Escolher' : 'Acessar'} <ArrowRight size={15} />
                  </span>
                </>
              );
              // Card que ABRE um popup em vez de navegar. Botão, e não link:
              // não há para onde ir até a escolha ser feita.
              if (c.acao) {
                return (
                  <button key={c.title} type="button" className="home-card" onClick={c.acao} aria-haspopup="dialog">
                    {conteudo}
                  </button>
                );
              }
              return (
                <Link key={c.title} to={c.to} className="home-card">
                  {conteudo}
                </Link>
              );
            })}
          </div>

          {travados.length > 0 && (
            <div className="home-travados">
              Também no portal:
              {travados.map((c) => {
                // Dois motivos de travar, duas mensagens: "Em breve" é o módulo
                // que ainda não abriu para ninguém; "Sem acesso" é permissão
                // que falta a esta pessoa.
                const Trava = c.emBreve ? Hourglass : Lock;
                return (
                  <span
                    key={c.title}
                    className="home-travado"
                    title={c.emBreve ? 'Este módulo ainda está em construção' : 'Você não tem acesso a este módulo'}
                  >
                    <Trava size={13} aria-hidden="true" /> {c.title} <em>{c.emBreve ? 'em breve' : 'sem acesso'}</em>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <aside className="home-rail" aria-label="Pessoas">
          {/* Tema de Natal: a pessoa fantasiada, grande (pages/Home/CardFantasia.jsx). */}
          {tema === 'natal' && <CardFantasia />}
          {/* Só para o RH (empresa toda) e para quem tem liderados: o banco
              devolve a lista vazia aos demais, e o quadro não aparece. */}
          <AusenciasProximas />
          <AniversariantesMes />
        </aside>
      </main>

      <footer className="home-footer">
        PHD Engenharia
        {' · '}
        <Link to="/privacidade">Aviso de Privacidade</Link>
      </footer>

      {solucoesAbertas && <SolucoesModal onClose={() => setSolucoesAbertas(false)} />}
      {programasAbertos && <ProgramasModal onClose={() => setProgramasAbertos(false)} />}
      {financeiroAberto && <FinanceiroModal onClose={() => setFinanceiroAberto(false)} />}
      {horasAberto && <HorasModal onClose={() => setHorasAberto(false)} />}
      {admAberto && <AdministrativoModal areas={areasAdm} onClose={() => setAdmAberto(false)} />}
      {setorAdmAberto && <SetorAdmModal onClose={() => setSetorAdmAberto(false)} />}
      {gpAberto && <GestaoPessoasModal onClose={() => setGpAberto(false)} />}
      {!avisoEvento && !novidades && termoPendente.length > 0 && (
        <AvisoTermoTi
          ativos={termoPendente}
          onClose={fecharAvisoTermo}
          onAceitar={() => { fecharAvisoTermo(); navigate('/ti/termos'); }}
        />
      )}
      {avisoEvento && <AvisoEvento onClose={() => { fecharAvisoEvento(); setAvisoEvento(false); }} />}
      {!avisoEvento && novidades && (
        <NovidadesModal
          novidades={novidades.itens}
          historico={novidades.historico}
          onClose={fecharNovidades}
          onTutorial={(id) => { setNovidades(null); iniciar(id); }}
        />
      )}
    </div>
  );
}
