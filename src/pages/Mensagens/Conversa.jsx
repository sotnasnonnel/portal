import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Heart, Loader2, Lock, Send, Sparkles, Trash2, X } from 'lucide-react';
import {
  ROTA_ENVIAR_MENSAGEM, ROTA_MENSAGENS, TEXTO_MAX, TIPOS_MENSAGEM, agruparPorDia, conversaCom,
  horaCurta, primeiroNome, problemaDaMensagem, tipoMensagem,
} from '../../config/mensagens';
import { cargo, nomeProprio } from '../../utils/pessoas';
import { AvatarPessoa, AvisoErro, Carregando, IconeSituacao, IconeTipo } from './partes';

// A conversa com uma pessoa: o que ela mandou à esquerda, o que eu mandei à
// direita, e a caixa de escrever presa embaixo, como num app de mensagens.
//
// - Abrir a conversa marca como lido o que ela tinha mandado (e o aviso do
//   sino some junto); a faixa "N mensagens novas" fica até sair da tela.
// - Coração ao lado do balão dela = Agradecer (avisa quem mandou).
// - Tocar num balão meu que ainda não foi lido mostra "Apagar".
// - ?msg=<id> (vindo do sino) rola até a mensagem e a destaca.

const ALTURA_MAX_TEXTO = 160; // px: a caixa cresce até ~6 linhas e depois rola

export default function Conversa({ pessoaId, lista, pessoas, erro, limparErro, acoes }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const destaque = params.get('msg');
  const voltar = location.state?.de === 'enviar' ? ROTA_ENVIAR_MENSAGEM : ROTA_MENSAGENS;

  const msgs = useMemo(() => conversaCom(lista || [], pessoaId), [lista, pessoaId]);
  const blocos = useMemo(() => agruparPorDia(msgs), [msgs]);
  const permitida = pessoas?.find((p) => p.id === pessoaId) || null;
  const pessoa = permitida
    || (msgs[0] && { id: pessoaId, nome: msgs[0].pessoa_nome, funcao: msgs[0].pessoa_funcao })
    || null;
  const nome = primeiroNome(pessoa?.nome);
  const carregado = !!lista && !!pessoas;

  // ---- Lidas e faixa de novas ----
  const [novas, setNovas] = useState(null); // { primeira, quantas } na hora em que abriu
  useEffect(() => {
    const ids = msgs.filter((m) => m.recebida && !m.lida_em).map((m) => m.id);
    if (!ids.length) return;
    // Foto do que estava sem ler ao abrir: a faixa não some quando o banco marca lido.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNovas((n) => n || { primeira: ids[0], quantas: ids.length });
    acoes.marcarLidas(ids);
  }, [msgs, acoes]);

  // ---- Rolagem ----
  const fioRef = useRef(null);
  const jaRolou = useRef(false);
  const pertoDoFim = useRef(true);
  const qtd = msgs.length;
  useLayoutEffect(() => {
    const fio = fioRef.current;
    if (!fio || !carregado) return;
    if (!jaRolou.current) {
      // Primeira vez: a mensagem do sino, ou a faixa de novas, ou o fim.
      jaRolou.current = true;
      const alvo = (destaque && document.getElementById(`msg-${destaque}`)) || fio.querySelector('.msg-faixa-novas');
      if (alvo) alvo.scrollIntoView({ block: 'center' });
      else fio.scrollTop = fio.scrollHeight;
      return;
    }
    fio.scrollTo({ top: fio.scrollHeight, behavior: 'smooth' });
  }, [qtd, carregado, destaque]);

  // O teclado abriu (a área encolheu): quem estava no fim continua no fim.
  useEffect(() => {
    const fio = fioRef.current;
    if (!fio || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { if (pertoDoFim.current) fio.scrollTop = fio.scrollHeight; });
    ro.observe(fio);
    return () => ro.disconnect();
  }, []);
  const aoRolar = (e) => {
    const f = e.currentTarget;
    pertoDoFim.current = f.scrollHeight - f.scrollTop - f.clientHeight < 80;
  };

  // ---- Ações nos balões ----
  const [aberta, setAberta] = useState(null);
  const apagar = (m) => {
    if (!window.confirm('Apagar esta mensagem? Ela ainda não foi lida.')) return;
    setAberta(null);
    acoes.apagar(m);
  };

  return (
    <>
      <header className="msg-topo is-conversa">
        <Link to={voltar} className="msg-topo-btn" aria-label="Voltar" title="Voltar">
          <ArrowLeft size={22} />
        </Link>
        {pessoa ? (
          <div className="msg-topo-pessoa">
            <AvatarPessoa id={pessoa.id} nome={pessoa.nome} />
            <div className="msg-topo-txt">
              <h1>{nomeProprio(pessoa.nome)}</h1>
              {pessoa.funcao && <p>{cargo(pessoa.funcao)}</p>}
            </div>
          </div>
        ) : (
          <div className="msg-topo-txt"><h1>Conversa</h1></div>
        )}
      </header>

      <main className="msg-fio" ref={fioRef} onScroll={aoRolar} onClick={() => setAberta(null)}>
        <AvisoErro texto={erro} onTentar={() => { limparErro(); acoes.recarregar(); }} />
        {!carregado && !erro && <Carregando />}

        {carregado && !pessoa && (
          <div className="msg-conv-intro">
            <b>Não encontramos essa pessoa.</b>
            <Link to={ROTA_ENVIAR_MENSAGEM} className="msg-btn is-primario">Escolher outra pessoa</Link>
          </div>
        )}

        {carregado && pessoa && (
          <p className="msg-privado"><Lock size={12} /> Só você e {nome} leem esta conversa.</p>
        )}

        {carregado && pessoa && msgs.length === 0 && (
          <div className="msg-conv-intro">
            <AvatarPessoa id={pessoa.id} nome={pessoa.nome} grande />
            <b>{nomeProprio(pessoa.nome)}</b>
            <p>
              Conte para {nome} o que fez diferença: uma ajuda, uma entrega, uma atitude.
              A mensagem vai com o seu nome, e {nome} recebe um aviso no sino do portal.
            </p>
          </div>
        )}

        {carregado && blocos.map((b) => (
          <section key={`${b.dia}-${b.itens[0].id}`} className="msg-bloco-dia" aria-label={b.dia}>
            <div className="msg-dia"><span>{b.dia}</span></div>
            {b.itens.map((m) => (
              <Fragment key={m.id}>
                {novas && m.id === novas.primeira && (
                  <div className="msg-faixa-novas">
                    <span>{novas.quantas === 1 ? '1 mensagem nova' : `${novas.quantas} mensagens novas`}</span>
                  </div>
                )}
                <Balao
                  m={m}
                  nome={nome}
                  destacado={destaque === String(m.id)}
                  aberto={aberta === m.id}
                  onAlternar={() => setAberta((a) => (a === m.id ? null : m.id))}
                  onAgradecer={() => acoes.agradecer(m)}
                  onApagar={() => apagar(m)}
                />
              </Fragment>
            ))}
          </section>
        ))}
      </main>

      {carregado && pessoa && (
        permitida
          ? <Escrever pessoa={permitida} nome={nome} acoes={acoes} />
          : <footer className="msg-escrever is-fechado">Durante o teste, só dá para mandar mensagem para quem está no teste.</footer>
      )}
    </>
  );
}

function Balao({ m, nome, destacado, aberto, onAlternar, onAgradecer, onApagar }) {
  const minha = !m.recebida;
  const t = tipoMensagem(m.tipo);
  const apagavel = minha && !m.lida_em;
  const alternar = (e) => { e.stopPropagation(); onAlternar(); };
  return (
    <div id={`msg-${m.id}`} className={`msg-linha ${minha ? 'is-minha' : 'is-dela'}`}>
      <div
        className={`msg-balao${t ? ` tom-${t.tom}` : ''}${destacado ? ' is-destaque' : ''}${aberto ? ' is-aberto' : ''}${m.agradecida_em ? ' tem-coracao' : ''}`}
        {...(apagavel ? {
          role: 'button', tabIndex: 0, onClick: alternar,
          onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(e); } },
          'aria-expanded': aberto, 'aria-label': 'Mensagem ainda não lida: toque para apagar',
        } : {})}
      >
        {t && <span className="msg-balao-tipo"><IconeTipo tipo={t.id} size={13} /> {t.label}</span>}
        <p className="msg-balao-texto">{m.texto}</p>
        <span className="msg-balao-pe">
          <time dateTime={m.criado_em}>{horaCurta(m.criado_em)}</time>
          {minha && <IconeSituacao m={m.agradecida_em ? { ...m, agradecida_em: null } : m} size={15} />}
        </span>
        {m.agradecida_em && (
          <span className="msg-balao-coracao" title={minha ? `${nome} agradeceu` : 'Você agradeceu'}>
            <Heart size={12} fill="currentColor" />
          </span>
        )}
      </div>

      {!minha && !m.agradecida_em && (
        <button type="button" className="msg-agradecer" onClick={(e) => { e.stopPropagation(); onAgradecer(); }} aria-label={`Agradecer a ${nome}`} title="Agradecer">
          <Heart size={18} />
        </button>
      )}
      {apagavel && aberto && (
        <button type="button" className="msg-apagar" onClick={(e) => { e.stopPropagation(); onApagar(); }}>
          <Trash2 size={15} /> Apagar
        </button>
      )}
    </div>
  );
}

function Escrever({ pessoa, nome, acoes }) {
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState('');
  const [tipos, setTipos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const textoRef = useRef(null);
  // Teclado de verdade (computador): Enter envia, Shift+Enter quebra a linha.
  // No celular, Enter quebra a linha e envia pelo botão, como nos apps.
  const tecladoFisico = useMemo(() => !!window.matchMedia?.('(pointer: fine)').matches, []);

  // A caixa cresce com o texto até um limite.
  useLayoutEffect(() => {
    const el = textoRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, ALTURA_MAX_TEXTO)}px`;
  }, [texto]);

  const enviar = async (e) => {
    e?.preventDefault();
    if (enviando) return;
    const limpo = texto.trim();
    const problema = problemaDaMensagem({ paraId: pessoa.id, texto: limpo, tipo });
    if (problema) { setErro(problema); textoRef.current?.focus(); return; }
    setEnviando(true);
    setErro('');
    try {
      await acoes.enviar({ pessoa, tipo, texto: limpo });
      setTexto('');
      setTipo('');
      setTipos(false);
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const restam = TEXTO_MAX - texto.length;
  const t = tipoMensagem(tipo);
  const podeEnviar = texto.trim().length > 0 && !enviando;

  return (
    <footer className="msg-escrever">
      {erro && (
        <p className="msg-erro is-escrever" role="alert">
          <span>{erro}</span>
          <button type="button" className="msg-iconbtn" onClick={() => setErro('')} aria-label="Fechar aviso"><X size={15} /></button>
        </p>
      )}

      {tipos && (
        <div className="msg-tipos" role="group" aria-label="Tipo da mensagem (opcional)">
          {TIPOS_MENSAGEM.map((x) => {
            const on = tipo === x.id;
            return (
              <button
                key={x.id}
                type="button"
                className={`msg-tipo tom-${x.tom}${on ? ' is-on' : ''}`}
                aria-pressed={on}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => { setTipo(on ? '' : x.id); setTipos(false); }}
              >
                <IconeTipo tipo={x.id} size={15} /> {x.label}
              </button>
            );
          })}
        </div>
      )}

      <form className="msg-escrever-linha" onSubmit={enviar}>
        <button
          type="button"
          className={`msg-escrever-tipo${t ? ` is-on tom-${t.tom}` : ''}`}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setTipos((v) => !v)}
          aria-expanded={tipos}
          aria-label={t ? `Tipo: ${t.label}. Trocar o tipo` : 'Escolher um tipo (opcional)'}
          title={t ? t.label : 'Tipo da mensagem (opcional)'}
        >
          {t ? <IconeTipo tipo={t.id} size={20} /> : <Sparkles size={20} />}
        </button>

        <div className="msg-escrever-campo">
          <textarea
            ref={textoRef}
            rows={1}
            value={texto}
            maxLength={TEXTO_MAX}
            onChange={(e) => { setTexto(e.target.value); if (erro) setErro(''); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && (tecladoFisico || e.ctrlKey || e.metaKey)) enviar(e);
            }}
            placeholder={t ? `${t.label} para ${nome}` : `Mensagem para ${nome}`}
            aria-label={t ? `Mensagem de ${t.label.toLowerCase()} para ${nome}` : `Mensagem para ${nome}`}
            enterKeyHint={tecladoFisico ? 'send' : 'enter'}
          />
          {restam < 100 && <span className={`msg-restam${restam < 20 ? ' is-fim' : ''}`}>{restam}</span>}
        </div>

        <button
          type="submit"
          className="msg-escrever-enviar"
          disabled={!podeEnviar}
          // Não tira o foco da caixa: no celular o teclado continua aberto.
          onPointerDown={(e) => e.preventDefault()}
          aria-label="Enviar"
          title="Enviar"
        >
          {enviando ? <Loader2 size={20} className="msg-gira" /> : <Send size={20} />}
        </button>
      </form>
    </footer>
  );
}
