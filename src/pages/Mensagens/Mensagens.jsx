import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router-dom';
import { ArrowLeft, Inbox, MessageCircleHeart, Search, SquarePen, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  EM_PILOTO, ROTA_ENVIAR_MENSAGEM, ROTA_MENSAGENS, contarNaoLidas, conversasEnviadas,
  conversasRecebidas, destinatariosPermitidos, destinoDoLink, quandoCurto, rotaConversa,
} from '../../config/mensagens';
import { filtrarPessoas, partesDestaque } from '../../config/feed';
import {
  agradecerMensagem, apagarMensagem, diretorioMensagens, enviarMensagem, listarMensagens,
  marcarMensagensLidas, ouvirMensagens,
} from '../../services/mensagens';
import { cargo, nomeProprio } from '../../utils/pessoas';
import { FotosFeedProvider } from '../Feed/FotosFeed';
import Conversa from './Conversa';
import { AvatarPessoa, AvisoErro, Carregando, IconeSituacao, IconeTipo } from './partes';
import './Mensagens.css';

// Mensagens de reconhecimento, no formato de aplicativo de mensagens (pensado
// primeiro para o celular). Três telas, regras em config/mensagens.js:
//   /mensagens            Recebidas: uma linha por pessoa que me mandou algo
//   /mensagens/enviar     Enviar: busca de pessoa, recentes e a lista toda
//   /mensagens/<pessoa>   a conversa com ela, balões dos dois lados
//
// Os avisos do sino apontam para /mensagens?msg=<id> (o link está gravado na
// notificação): a tela troca para a conversa certa.
export default function Mensagens() {
  return (
    <FotosFeedProvider>
      <AppMensagens />
    </FotosFeedProvider>
  );
}

function AppMensagens() {
  const { user } = useAuth();
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const [pessoas, setPessoas] = useState(null);
  const appRef = useRef(null);
  useTelaDoApp(appRef);

  // ---- Carga e tempo real ----
  const carregar = useCallback(async () => {
    try {
      setLista(await listarMensagens());
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }, []);

  useEffect(() => {
    // Carga inicial: o setState acontece depois da resposta do banco.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
    let t = null;
    // Várias mudanças juntas (agradecer marca lida e agradecida) viram uma recarga.
    const parar = ouvirMensagens(() => { clearTimeout(t); t = setTimeout(carregar, 250); });
    window.addEventListener('focus', carregar);
    return () => { clearTimeout(t); parar(); window.removeEventListener('focus', carregar); };
  }, [carregar]);

  useEffect(() => {
    let vivo = true;
    diretorioMensagens()
      .then((d) => {
        if (!vivo) return;
        const ordem = (a, b) => nomeProprio(a.nome).localeCompare(nomeProprio(b.nome), 'pt-BR');
        setPessoas(destinatariosPermitidos(d, user?.id).sort(ordem));
      })
      .catch(() => { if (vivo) setPessoas([]); });
    return () => { vivo = false; };
  }, [user?.id]);

  // ---- Links antigos (sino) ----
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.pathname !== ROTA_MENSAGENS) return;
    const temLink = params.get('msg') || params.get('para');
    if (!temLink || (!lista && !params.get('para'))) return;
    navigate(destinoDoLink(params, lista || []) || ROTA_MENSAGENS, { replace: true });
  }, [location.pathname, params, lista, navigate]);

  // ---- Ações (otimistas: a tela muda já, o banco confirma) ----
  const acoes = useMemo(() => {
    const mudar = (fn) => setLista((l) => (l ? fn(l) : l));
    return {
      recarregar: carregar,
      async enviar({ pessoa, tipo, texto }) {
        const id = await enviarMensagem({ paraId: pessoa.id, tipo, texto });
        mudar((l) => (l.some((m) => m.id === id) ? l : [...l, {
          id, recebida: false, pessoa_id: pessoa.id, pessoa_nome: pessoa.nome, pessoa_funcao: pessoa.funcao,
          tipo: tipo || null, texto, criado_em: new Date().toISOString(), lida_em: null, agradecida_em: null,
        }]));
        carregar();
      },
      marcarLidas(ids) {
        if (!ids.length) return;
        const agora = new Date().toISOString();
        mudar((l) => l.map((m) => (ids.includes(m.id) ? { ...m, lida_em: m.lida_em || agora } : m)));
        marcarMensagensLidas(ids).catch(() => {});
      },
      async agradecer(m) {
        const agora = new Date().toISOString();
        mudar((l) => l.map((x) => (x.id === m.id ? { ...x, agradecida_em: agora, lida_em: x.lida_em || agora } : x)));
        try { await agradecerMensagem(m.id); } catch (e) { setErro(e.message); carregar(); }
      },
      async apagar(m) {
        try {
          await apagarMensagem(m.id);
          mudar((l) => l.filter((x) => x.id !== m.id));
        } catch (e) {
          setErro(e.message);
          carregar();
        }
      },
    };
  }, [carregar]);

  const naoLidas = contarNaoLidas(lista || []);
  const comum = { lista, pessoas, erro, limparErro: () => setErro(''), acoes, naoLidas };

  return (
    <div className="msg-app" ref={appRef}>
      <Routes>
        <Route index element={<TelaRecebidas {...comum} />} />
        <Route path="enviar" element={<TelaEnviar {...comum} />} />
        <Route path=":pessoaId" element={<ConversaDaRota {...comum} />} />
        <Route path="*" element={<Navigate to={ROTA_MENSAGENS} replace />} />
      </Routes>
    </div>
  );
}

/**
 * A tela ocupa a área visível do aparelho e não rola a página por trás.
 * No celular, quando o teclado abre, a área visível encolhe (visualViewport):
 * a caixa de digitar acompanha e fica sempre logo acima do teclado.
 */
function useTelaDoApp(ref) {
  useEffect(() => {
    document.body.classList.add('msg-app-aberto');
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return () => document.body.classList.remove('msg-app-aberto');
    const aplicar = () => {
      el.style.setProperty('--msg-vh', `${vv.height}px`);
      el.style.setProperty('--msg-vtopo', `${vv.offsetTop}px`);
    };
    aplicar();
    vv.addEventListener('resize', aplicar);
    vv.addEventListener('scroll', aplicar);
    return () => {
      document.body.classList.remove('msg-app-aberto');
      vv.removeEventListener('resize', aplicar);
      vv.removeEventListener('scroll', aplicar);
    };
  }, [ref]);
}

function ConversaDaRota(props) {
  const { pessoaId } = useParams();
  // key: trocar de pessoa começa a conversa do zero (rolagem, "novas").
  return <Conversa key={pessoaId} pessoaId={pessoaId} {...props} />;
}

// ---------------------------------------------------------------- Partes comuns

function TopoLista({ titulo }) {
  return (
    <header className="msg-topo">
      <Link to="/home" className="msg-topo-btn" aria-label="Voltar ao portal" title="Voltar ao portal">
        <ArrowLeft size={22} />
      </Link>
      <div className="msg-topo-txt">
        <h1>{titulo}</h1>
        <p>PHD Engenharia, o resultado é você!</p>
      </div>
      {EM_PILOTO && <span className="msg-piloto" title="Só Lennon e Marcus veem esta tela por enquanto">Em teste</span>}
    </header>
  );
}

function Abas({ naoLidas }) {
  const classe = ({ isActive }) => `msg-aba${isActive ? ' is-on' : ''}`;
  return (
    <nav className="msg-abas" aria-label="Mensagens">
      <NavLink to={ROTA_MENSAGENS} end className={classe}>
        <span className="msg-aba-icone">
          <Inbox size={22} />
          {naoLidas > 0 && <b className="msg-aba-badge" aria-label={`${naoLidas} não lidas`}>{naoLidas > 99 ? '99+' : naoLidas}</b>}
        </span>
        Recebidas
      </NavLink>
      <NavLink to={ROTA_ENVIAR_MENSAGEM} className={classe}>
        <span className="msg-aba-icone"><SquarePen size={22} /></span>
        Enviar
      </NavLink>
    </nav>
  );
}

/** Uma linha da lista de conversas (Recebidas ou Recentes). */
function LinhaConversa({ c, de }) {
  const m = c.ultima;
  const nova = c.naoLidas > 0;
  return (
    <li>
      <Link to={rotaConversa(c.pessoa_id)} state={{ de }} className={`msg-linha-conv${nova ? ' is-nova' : ''}`}>
        <AvatarPessoa id={c.pessoa_id} nome={c.pessoa_nome} />
        <div className="msg-linha-meio">
          <b>{nomeProprio(c.pessoa_nome)}</b>
          <span className="msg-linha-previa">
            {m.recebida ? <IconeTipo tipo={m.tipo} size={14} /> : <IconeSituacao m={m} size={15} />}
            <span>{m.recebida ? '' : 'Você: '}{m.texto}</span>
          </span>
        </div>
        <div className="msg-linha-lado">
          <time dateTime={m.criado_em}>{quandoCurto(m.criado_em)}</time>
          {nova && <b className="msg-contador-novas" aria-label={`${c.naoLidas} novas`}>{c.naoLidas}</b>}
        </div>
      </Link>
    </li>
  );
}

// ---------------------------------------------------------------- Recebidas

function TelaRecebidas({ lista, erro, limparErro, acoes, naoLidas }) {
  const conversas = useMemo(() => conversasRecebidas(lista || []), [lista]);
  return (
    <>
      <TopoLista titulo="Recebidas" />
      <main className="msg-corpo">
        <AvisoErro texto={erro} onTentar={() => { limparErro(); acoes.recarregar(); }} />
        {!lista && !erro && <Carregando />}
        {lista && conversas.length === 0 && (
          <div className="msg-vazio">
            <span className="msg-vazio-icone"><MessageCircleHeart size={34} /></span>
            <b>Nenhuma mensagem por aqui ainda</b>
            <span>Quando alguém te mandar uma, ela aparece aqui e o sino do portal avisa.</span>
            <Link to={ROTA_ENVIAR_MENSAGEM} className="msg-btn is-primario"><SquarePen size={18} /> Mandar a primeira</Link>
          </div>
        )}
        {conversas.length > 0 && (
          <ul className="msg-lista-conv">
            {conversas.map((c) => <LinhaConversa key={c.pessoa_id} c={c} de="recebidas" />)}
          </ul>
        )}
      </main>
      <Abas naoLidas={naoLidas} />
    </>
  );
}

// ---------------------------------------------------------------- Enviar

const LOTE_PESSOAS = 40;

function TelaEnviar({ lista, pessoas, erro, limparErro, acoes, naoLidas }) {
  const [termo, setTermo] = useState('');
  const [mostrar, setMostrar] = useState(LOTE_PESSOAS);
  const recentes = useMemo(() => conversasEnviadas(lista || []), [lista]);
  const buscando = termo.trim().length > 0;
  const achados = useMemo(() => (buscando ? filtrarPessoas(pessoas || [], termo, 40) : []), [buscando, pessoas, termo]);

  return (
    <>
      <TopoLista titulo="Enviar mensagem" />
      <main className="msg-corpo">
        <div className="msg-busca">
          <Search size={18} className="msg-busca-lupa" aria-hidden="true" />
          <input
            type="search"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Buscar pessoa pelo nome"
            aria-label="Buscar pessoa pelo nome"
            autoComplete="off"
            enterKeyHint="search"
          />
          {termo && (
            <button type="button" className="msg-iconbtn" onClick={() => setTermo('')} aria-label="Limpar busca"><X size={18} /></button>
          )}
        </div>
        {EM_PILOTO && <p className="msg-dica">Durante o teste, só aparece quem está no teste.</p>}
        <AvisoErro texto={erro} onTentar={() => { limparErro(); acoes.recarregar(); }} />

        {buscando ? (
          achados.length ? (
            <ul className="msg-lista-conv">
              {achados.map((p) => <LinhaPessoa key={p.id} p={p} termo={termo} />)}
            </ul>
          ) : (
            <p className="msg-nada">Ninguém com esse nome.</p>
          )
        ) : (
          <>
            {recentes.length > 0 && (
              <>
                <h2 className="msg-secao">Recentes</h2>
                <ul className="msg-lista-conv">
                  {recentes.slice(0, 8).map((c) => <LinhaConversa key={c.pessoa_id} c={c} de="enviar" />)}
                </ul>
              </>
            )}
            <h2 className="msg-secao">Pessoas</h2>
            {!pessoas && <Carregando texto="Carregando pessoas…" />}
            {pessoas && pessoas.length === 0 && <p className="msg-nada">Ninguém disponível.</p>}
            {pessoas && pessoas.length > 0 && (
              <ul className="msg-lista-conv">
                {pessoas.slice(0, mostrar).map((p) => <LinhaPessoa key={p.id} p={p} />)}
              </ul>
            )}
            {pessoas && pessoas.length > mostrar && (
              <button type="button" className="msg-btn is-ghost msg-mais" onClick={() => setMostrar((n) => n + LOTE_PESSOAS)}>
                Ver mais pessoas
              </button>
            )}
          </>
        )}
      </main>
      <Abas naoLidas={naoLidas} />
    </>
  );
}

function LinhaPessoa({ p, termo = '' }) {
  const [antes, achado, depois] = partesDestaque(nomeProprio(p.nome), termo);
  return (
    <li>
      <Link to={rotaConversa(p.id)} state={{ de: 'enviar' }} className="msg-linha-conv">
        <AvatarPessoa id={p.id} nome={p.nome} />
        <div className="msg-linha-meio">
          <b>{antes}<mark>{achado}</mark>{depois}</b>
          {p.funcao && <span className="msg-linha-previa"><span>{cargo(p.funcao)}</span></span>}
        </div>
      </Link>
    </li>
  );
}
