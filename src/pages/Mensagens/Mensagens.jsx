import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ArrowLeft, Check, CheckCheck, Heart, Inbox, Loader2, MessageCircleHeart, RefreshCw,
  Reply, Send, Trash2, X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  EM_PILOTO, TEXTO_MAX, TIPOS_MENSAGEM, contarNaoLidas, destinatariosPermitidos, primeiroNome,
  problemaDaMensagem, quandoFoi, separarCaixas, situacaoEnviada,
} from '../../config/mensagens';
import {
  agradecerMensagem, apagarMensagem, diretorioMensagens, enviarMensagem, listarMensagens,
  marcarMensagensLidas, ouvirMensagens,
} from '../../services/mensagens';
import { cargo, nomeProprio } from '../../utils/pessoas';
import { FotosFeedProvider } from '../Feed/FotosFeed';
import EscolherPessoa from './EscolherPessoa';
import { AvatarPessoa, IconeTipo, SeloTipo } from './partes';
import './Mensagens.css';

// Mensagens de reconhecimento (/mensagens): à esquerda escreve, à direita a
// caixa com o que chegou e o que foi mandado. Regras em config/mensagens.js.
//
// Links que a tela entende: ?msg=<id> (o aviso do sino: rola e destaca),
// ?aba=enviadas e ?para=<colaborador_id> (já abre com o destinatário).
export default function Mensagens() {
  return (
    <FotosFeedProvider>
      <PaginaMensagens />
    </FotosFeedProvider>
  );
}

function PaginaMensagens() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const destaque = params.get('msg');
  const aba = params.get('aba') === 'enviadas' ? 'enviadas' : 'recebidas';

  const [lista, setLista] = useState(null);
  const [erroLista, setErroLista] = useState('');
  const [pessoas, setPessoas] = useState(null);
  // Recebidas que chegaram sem ler nesta visita: continuam com a marca de
  // "nova" até sair da tela, mesmo já marcadas como lidas no banco.
  const [novas, setNovas] = useState(() => new Set());

  // ---- Carga e tempo real ----
  const carregar = useCallback(async () => {
    try {
      setLista(await listarMensagens());
      setErroLista('');
    } catch (e) {
      setErroLista(e.message);
    }
  }, []);

  useEffect(() => {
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
      .then((d) => { if (vivo) setPessoas(destinatariosPermitidos(d, user?.id)); })
      .catch(() => { if (vivo) setPessoas([]); });
    return () => { vivo = false; };
  }, [user?.id]);

  const { recebidas, enviadas } = useMemo(() => separarCaixas(lista || []), [lista]);
  const naoLidas = contarNaoLidas(lista || []);

  // Abriu a caixa de recebidas: o que estava sem ler passa a lido (e o aviso
  // no sino some junto), mas a marca de "nova" fica na tela.
  useEffect(() => {
    if (aba !== 'recebidas' || !lista) return;
    const ids = recebidas.filter((m) => !m.lida_em).map((m) => m.id);
    if (!ids.length) return;
    setNovas((s) => new Set([...s, ...ids]));
    const agora = new Date().toISOString();
    setLista((l) => l.map((m) => (ids.includes(m.id) ? { ...m, lida_em: agora } : m)));
    marcarMensagensLidas(ids).catch(() => {});
  }, [aba, lista, recebidas]);

  // Veio do sino: rola até a mensagem.
  useEffect(() => {
    if (!destaque || !lista) return;
    const el = document.getElementById(`msg-${destaque}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [destaque, lista, aba]);

  const trocarAba = (nova) => {
    const p = new URLSearchParams(params);
    p.delete('msg');
    if (nova === 'enviadas') p.set('aba', 'enviadas'); else p.delete('aba');
    setParams(p, { replace: true });
  };

  // ---- Escrever ----
  const [para, setPara] = useState(null);
  const [tipo, setTipo] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState('');
  const [enviadaPara, setEnviadaPara] = useState(null);
  const escreverRef = useRef(null);
  const paraRef = useRef(null);
  const textoRef = useRef(null);

  // ?para=<id>: chega com o destinatário escolhido (atalho para outras telas).
  const paraParam = params.get('para');
  useEffect(() => {
    if (!paraParam || !pessoas) return;
    const p = pessoas.find((x) => x.id === paraParam);
    if (p) setPara(p);
  }, [paraParam, pessoas]);

  const limpar = () => {
    setPara(null); setTipo(''); setTexto(''); setErroEnvio('');
  };

  const enviar = async (e) => {
    e?.preventDefault();
    const problema = problemaDaMensagem({ paraId: para?.id, texto, tipo });
    if (problema) {
      setErroEnvio(problema);
      if (!para) paraRef.current?.focus(); else textoRef.current?.focus();
      return;
    }
    setEnviando(true);
    setErroEnvio('');
    try {
      await enviarMensagem({ paraId: para.id, tipo, texto: texto.trim() });
      setEnviadaPara(para);
      limpar();
      await carregar();
    } catch (err) {
      setErroEnvio(err.message);
    } finally {
      setEnviando(false);
    }
  };

  // Responder = escrever de volta para quem mandou.
  const responder = (m) => {
    const p = pessoas?.find((x) => x.id === m.pessoa_id)
      || { id: m.pessoa_id, nome: m.pessoa_nome, funcao: m.pessoa_funcao };
    setPara(p);
    setEnviadaPara(null);
    setErroEnvio('');
    escreverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => textoRef.current?.focus({ preventScroll: true }), 300);
  };

  // ---- Ações na caixa ----
  const [acaoErro, setAcaoErro] = useState('');
  const agradecer = async (m) => {
    setAcaoErro('');
    const agora = new Date().toISOString();
    setLista((l) => l.map((x) => (x.id === m.id ? { ...x, agradecida_em: agora } : x)));
    try { await agradecerMensagem(m.id); } catch (err) { setAcaoErro(err.message); carregar(); }
  };
  const apagar = async (m) => {
    if (!window.confirm(`Apagar a mensagem para ${primeiroNome(m.pessoa_nome)}? Ela ainda não foi lida.`)) return;
    setAcaoErro('');
    try {
      await apagarMensagem(m.id);
      setLista((l) => l.filter((x) => x.id !== m.id));
    } catch (err) {
      setAcaoErro(err.message);
      carregar();
    }
  };

  const nomePara = primeiroNome(para?.nome);
  const restam = TEXTO_MAX - texto.length;
  const semPessoas = pessoas && pessoas.length === 0;

  return (
    <div className="msg-page">
      <Link to="/home" className="msg-voltar"><ArrowLeft size={16} /> Portal</Link>

      <header className="msg-hero">
        <span className="msg-hero-icone" aria-hidden="true"><MessageCircleHeart size={28} /></span>
        <div className="msg-hero-txt">
          <p className="msg-sobretitulo">Mensagens de reconhecimento</p>
          <h1>PHD Engenharia, o resultado é você!</h1>
          <p>Reconheça quem fez a diferença no seu dia a dia e veja o que deixaram para você.</p>
        </div>
        {EM_PILOTO && <span className="msg-piloto" title="Só Lennon e Marcus veem esta tela por enquanto">Em teste</span>}
      </header>

      {/* No celular (uma coluna), quem chega com mensagem nova ou pelo sino vê
          a caixa antes do formulário. */}
      <div className={`msg-grade${novas.size > 0 || destaque ? ' is-ler-primeiro' : ''}`}>
        {/* ---------------- Escrever ---------------- */}
        <section className="msg-card msg-escrever" ref={escreverRef} aria-labelledby="msg-escrever-tit">
          <h2 id="msg-escrever-tit"><Send size={18} /> Enviar uma mensagem</h2>

          {enviadaPara && (
            <div className="msg-ok" role="status">
              <Check size={18} />
              <span>
                Mensagem enviada para <b>{primeiroNome(enviadaPara.nome)}</b>.
                {' '}<button type="button" className="msg-link" onClick={() => trocarAba('enviadas')}>Ver nas enviadas</button>
              </span>
              <button type="button" className="msg-iconbtn" onClick={() => setEnviadaPara(null)} aria-label="Fechar aviso"><X size={16} /></button>
            </div>
          )}

          <form onSubmit={enviar} className="msg-form" noValidate>
            <div className="msg-campo">
              <label htmlFor="msg-para">Para quem?</label>
              <EscolherPessoa
                pessoas={pessoas}
                carregando={!pessoas}
                valor={para}
                inputRef={paraRef}
                onChange={(p) => { setPara(p); setErroEnvio(''); setEnviadaPara(null); if (p) setTimeout(() => textoRef.current?.focus(), 0); }}
              />
              {EM_PILOTO && (
                <span className="msg-dica">Durante o teste, só dá para mandar para quem está no teste.</span>
              )}
              {semPessoas && !EM_PILOTO && <span className="msg-dica">Não foi possível carregar a lista de pessoas.</span>}
            </div>

            <fieldset className="msg-campo msg-tipos">
              <legend>Tipo <span className="msg-opcional">(opcional)</span></legend>
              <div className="msg-tipos-lista">
                {TIPOS_MENSAGEM.map((t) => {
                  const on = tipo === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`msg-tipo tom-${t.tom}${on ? ' is-on' : ''}`}
                      aria-pressed={on}
                      onClick={() => setTipo(on ? '' : t.id)}
                    >
                      <IconeTipo tipo={t.id} /> {t.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="msg-campo">
              <label htmlFor="msg-texto">Mensagem</label>
              <textarea
                id="msg-texto"
                ref={textoRef}
                value={texto}
                onChange={(e) => { setTexto(e.target.value); setErroEnvio(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) enviar(e); }}
                placeholder={nomePara
                  ? `Conte para ${nomePara} o que fez diferença: uma ajuda, uma entrega, uma atitude…`
                  : 'Conte o que fez diferença: uma ajuda, uma entrega, uma atitude…'}
                maxLength={TEXTO_MAX}
                rows={6}
              />
              <span className={`msg-contador${restam < 100 ? ' is-perto' : ''}`} aria-live="polite">
                {texto.length}/{TEXTO_MAX}
              </span>
            </div>

            {erroEnvio && <p className="msg-erro" role="alert"><AlertCircle size={16} /> {erroEnvio}</p>}

            <div className="msg-form-pe">
              <p className="msg-assinatura">
                Vai com o seu nome{nomePara ? `, e ${nomePara} recebe um aviso no sino do portal` : ''}.
              </p>
              <div className="msg-form-botoes">
                {(para || tipo || texto) && (
                  <button type="button" className="msg-btn is-ghost" onClick={limpar} disabled={enviando}>Limpar</button>
                )}
                <button type="submit" className="msg-btn is-primario" disabled={enviando}>
                  {enviando ? <Loader2 size={16} className="msg-gira" /> : <Send size={16} />}
                  Enviar mensagem
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* ---------------- Caixa ---------------- */}
        <section className="msg-caixa" aria-label="Suas mensagens">
          <div className="msg-abas" role="tablist">
            <button type="button" role="tab" aria-selected={aba === 'recebidas'} className={aba === 'recebidas' ? 'is-on' : ''} onClick={() => trocarAba('recebidas')}>
              <Inbox size={16} /> Recebidas
              {lista && <span className="msg-conta">{recebidas.length}</span>}
              {naoLidas > 0 && <span className="msg-conta is-nova">{naoLidas} nova{naoLidas > 1 ? 's' : ''}</span>}
            </button>
            <button type="button" role="tab" aria-selected={aba === 'enviadas'} className={aba === 'enviadas' ? 'is-on' : ''} onClick={() => trocarAba('enviadas')}>
              <Send size={16} /> Enviadas
              {lista && <span className="msg-conta">{enviadas.length}</span>}
            </button>
          </div>

          {(erroLista || acaoErro) && (
            <p className="msg-erro" role="alert">
              <AlertCircle size={16} /> {erroLista || acaoErro}
              <button type="button" className="msg-iconbtn" onClick={() => { setAcaoErro(''); carregar(); }} aria-label="Tentar de novo" title="Tentar de novo">
                <RefreshCw size={15} />
              </button>
            </p>
          )}

          {!lista && !erroLista && (
            <div className="msg-vazio"><Loader2 size={18} className="msg-gira" /> Carregando mensagens…</div>
          )}

          {lista && aba === 'recebidas' && (
            recebidas.length === 0 ? (
              <div className="msg-vazio is-grande">
                <MessageCircleHeart size={28} />
                <b>Nenhuma mensagem por aqui ainda.</b>
                <span>Quando alguém mandar uma, ela aparece aqui e o sino avisa.</span>
              </div>
            ) : (
              <ul className="msg-lista">
                {recebidas.map((m) => (
                  <Recebida
                    key={m.id}
                    m={m}
                    nova={novas.has(m.id)}
                    destacada={destaque === m.id}
                    onAgradecer={() => agradecer(m)}
                    onResponder={() => responder(m)}
                  />
                ))}
              </ul>
            )
          )}

          {lista && aba === 'enviadas' && (
            enviadas.length === 0 ? (
              <div className="msg-vazio is-grande">
                <Send size={26} />
                <b>Você ainda não mandou nenhuma mensagem.</b>
                <span>Que tal começar por quem te ajudou esta semana?</span>
              </div>
            ) : (
              <ul className="msg-lista">
                {enviadas.map((m) => (
                  <Enviada key={m.id} m={m} destacada={destaque === m.id} onApagar={() => apagar(m)} />
                ))}
              </ul>
            )
          )}
        </section>
      </div>
    </div>
  );
}

function Pessoa({ m, prefixo }) {
  return (
    <div className="msg-pessoa">
      <AvatarPessoa id={m.pessoa_id} nome={m.pessoa_nome} />
      <div className="msg-pessoa-txt">
        <b>{prefixo}{nomeProprio(m.pessoa_nome)}</b>
        <span>{[m.pessoa_funcao && cargo(m.pessoa_funcao), quandoFoi(m.criado_em)].filter(Boolean).join(' · ')}</span>
      </div>
    </div>
  );
}

function Recebida({ m, nova, destacada, onAgradecer, onResponder }) {
  return (
    <li id={`msg-${m.id}`} className={`msg-item${nova ? ' is-nova' : ''}${destacada ? ' is-destaque' : ''}`}>
      <div className="msg-item-topo">
        <Pessoa m={m} />
        <div className="msg-item-selos">
          {nova && <span className="msg-selo-nova">Nova</span>}
          <SeloTipo tipo={m.tipo} />
        </div>
      </div>
      <p className="msg-texto">{m.texto}</p>
      <div className="msg-item-acoes">
        {m.agradecida_em ? (
          <span className="msg-agradecido"><Heart size={15} fill="currentColor" /> Você agradeceu</span>
        ) : (
          <button type="button" className="msg-btn is-sm is-coracao" onClick={onAgradecer}>
            <Heart size={15} /> Agradecer
          </button>
        )}
        <button type="button" className="msg-btn is-sm is-ghost" onClick={onResponder}>
          <Reply size={15} /> Responder
        </button>
      </div>
    </li>
  );
}

const SITUACAO = {
  enviada: { Icone: Check, texto: 'Enviada', classe: '' },
  lida: { Icone: CheckCheck, texto: 'Lida', classe: 'is-lida' },
  agradecida: { Icone: Heart, texto: 'Agradeceu', classe: 'is-agradecida' },
};

function Enviada({ m, destacada, onApagar }) {
  const s = SITUACAO[situacaoEnviada(m)];
  return (
    <li id={`msg-${m.id}`} className={`msg-item${destacada ? ' is-destaque' : ''}`}>
      <div className="msg-item-topo">
        <Pessoa m={m} prefixo="Para " />
        <div className="msg-item-selos">
          <SeloTipo tipo={m.tipo} />
        </div>
      </div>
      <p className="msg-texto">{m.texto}</p>
      <div className="msg-item-acoes">
        <span className={`msg-situacao ${s.classe}`}>
          <s.Icone size={15} fill={s.classe === 'is-agradecida' ? 'currentColor' : 'none'} /> {s.texto}
        </span>
        {!m.lida_em && (
          <button type="button" className="msg-btn is-sm is-ghost is-perigo" onClick={onApagar} title="Só dá para apagar enquanto não foi lida">
            <Trash2 size={15} /> Apagar
          </button>
        )}
      </div>
    </li>
  );
}
