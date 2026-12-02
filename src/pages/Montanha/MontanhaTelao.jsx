import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Maximize2, Minimize2, FlaskConical, Smartphone, SlidersHorizontal, Home, X, CloudRain, Eye, EyeOff,
  Trash2, Loader2,
} from 'lucide-react';
import {
  ROTA_ENVIAR_PALAVRA, linkEnviarPalavra, resumoMontanha, somarPalavra, sortearExemplo, problemaDaPalavra,
  palavraExibida, ordenarPalavras,
} from '../../config/montanha';
import { ocultarPalavra, configurarMontanha, zerarMontanha } from '../../services/montanha';
import { useMontanha, useEfeitosMontanha } from './useMontanha';
import MontanhaSvg from './MontanhaSvg';
import { NumeroAnimado, QrCode, Letreiro } from './partes';
import './Montanha.css';

const CHUVA = 30;

// Tela grande da Montanha de Palavras: a que vai no telão do evento. Só quem
// modera entra (a rota devolve os demais para a tela de enviar).
export default function MontanhaTelao() {
  const { estado, palavras, erro, aoVivo, recarregar } = useMontanha();
  const [simulacao, setSimulacao] = useState(null);
  const [chuva, setChuva] = useState(0);
  const [moderar, setModerar] = useState(false);
  const lista = simulacao ?? palavras;
  const efeitos = useEfeitosMontanha(lista);
  const { enviadas, diferentes } = resumoMontanha(lista);
  const link = linkEnviarPalavra();

  // ---- tela cheia, com os controles sumindo quando o mouse para ----
  const raiz = useRef(null);
  const [cheia, setCheia] = useState(false);
  const [parado, setParado] = useState(false);
  useEffect(() => {
    const aoMudar = () => setCheia(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', aoMudar);
    return () => document.removeEventListener('fullscreenchange', aoMudar);
  }, []);
  useEffect(() => {
    if (!cheia) return undefined;
    let t = setTimeout(() => setParado(true), 2500);
    const mexeu = () => {
      setParado(false);
      clearTimeout(t);
      t = setTimeout(() => setParado(true), 2500);
    };
    window.addEventListener('mousemove', mexeu);
    return () => { clearTimeout(t); window.removeEventListener('mousemove', mexeu); setParado(false); };
  }, [cheia]);
  const alternarTelaCheia = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else raiz.current?.requestFullscreen?.();
  }, []);
  useEffect(() => {
    const tecla = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'f' || e.key === 'F') alternarTelaCheia();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alternarTelaCheia]);

  // ---- simulação: nada vai para o banco ----
  const entrarSimulacao = () => setSimulacao((palavras || []).filter((p) => !p.oculta));
  const sairSimulacao = () => { setChuva(0); setSimulacao(null); };
  const [textoSim, setTextoSim] = useState('');
  const [erroSim, setErroSim] = useState('');
  const adicionarSim = (e) => {
    e.preventDefault();
    const problema = problemaDaPalavra(textoSim);
    if (problema) { setErroSim(problema); return; }
    setSimulacao((l) => somarPalavra(l, textoSim.trim()));
    setTextoSim('');
    setErroSim('');
  };
  useEffect(() => {
    if (!chuva || !simulacao) return undefined;
    const t = setTimeout(() => {
      setSimulacao((l) => (l ? somarPalavra(l, sortearExemplo()) : l));
      setChuva((n) => n - 1);
    }, 260 + Math.random() * 260);
    return () => clearTimeout(t);
  }, [chuva, simulacao]);

  const fechado = estado && !estado.aberta;
  const vazio = lista && ordenarPalavras(lista).length === 0;

  return (
    <div ref={raiz} className={`mt-telao${cheia ? ' is-cheia' : ''}${parado ? ' is-parado' : ''}`}>
      <header className="mt-topo">
        <div className="mt-titulo">
          <p className="mt-sobretitulo">Montanha de palavras · RH PHD</p>
          <h1>{estado?.pergunta || 'Qual palavra define a PHD pra você?'}</h1>
          <p className="mt-contas">
            <span><b><NumeroAnimado valor={enviadas} /></b> {enviadas === 1 ? 'palavra enviada' : 'palavras enviadas'}</span>
            <span><b><NumeroAnimado valor={diferentes} /></b> {diferentes === 1 ? 'palavra diferente' : 'palavras diferentes'}</span>
          </p>
        </div>
        <div className={`mt-qr-card${fechado ? ' is-fechado' : ''}`}>
          <QrCode texto={link} className="mt-qr" titulo="QR code para mandar a sua palavra" />
          <div className="mt-qr-texto">
            {fechado ? (
              <>
                <strong>Envio encerrado</strong>
                <span>Obrigado a todo mundo que subiu a montanha com a gente!</span>
              </>
            ) : (
              <>
                <strong>Aponte a câmera e mande sua palavra</strong>
                <span>Mande até {estado?.max_por_pessoa ?? 3} palavras. Quanto mais gente repetir, mais alto ela sobe.</span>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mt-palco">
        <MontanhaSvg palavras={lista} efeitos={efeitos} titulo={estado?.pergunta} />
        {lista === null && (
          <div className="mt-palco-aviso"><Loader2 className="mt-gira" size={22} /> Carregando a montanha…</div>
        )}
        {vazio && (
          <div className="mt-palco-aviso mt-vazio">
            <strong>A montanha está esperando a primeira palavra</strong>
            <span>Aponte a câmera para o QR code e mande a sua.</span>
          </div>
        )}
        <Letreiro ultima={efeitos.ultima} />
      </main>

      <footer className="mt-rodape">
        <div className="mt-status">
          {simulacao ? (
            <span className="mt-status-sim"><FlaskConical size={14} /> Simulação: nada é salvo</span>
          ) : (
            <span className={`mt-status-vivo${aoVivo ? '' : ' is-off'}`}>
              <i aria-hidden="true" /> {aoVivo ? 'Ao vivo' : 'Reconectando…'}
            </span>
          )}
          {fechado && <span className="mt-status-fechado">Envio fechado</span>}
          {erro && <span className="mt-status-erro" title={erro}>Falha ao carregar</span>}
        </div>
        <nav className="mt-acoes" aria-label="Controles da montanha">
          <button type="button" onClick={simulacao ? sairSimulacao : entrarSimulacao} className={simulacao ? 'is-ativo' : ''}>
            <FlaskConical size={14} /> {simulacao ? 'Sair da simulação' : 'Simular'}
          </button>
          <Link to={ROTA_ENVIAR_PALAVRA} target="_blank" rel="noopener">
            <Smartphone size={14} /> Abrir tela de enviar
          </Link>
          <button type="button" onClick={alternarTelaCheia} title="Tela cheia (tecla F)">
            {cheia ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {cheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
          <button type="button" onClick={() => setModerar(true)} disabled={Boolean(simulacao)}
            title={simulacao ? 'Saia da simulação para moderar' : 'Pergunta, envio e palavras'}>
            <SlidersHorizontal size={14} /> Moderar
          </button>
          {!cheia && (
            <Link to="/home"><Home size={14} /> Home</Link>
          )}
        </nav>
      </footer>

      {simulacao && (
        <section className="mt-sim" aria-label="Simular a montanha">
          <h2>Simular a montanha</h2>
          <div className="mt-sim-botoes">
            <button type="button" onClick={() => setChuva((n) => n + CHUVA)}>
              <CloudRain size={14} /> {chuva ? `Chovendo… (${chuva})` : 'Chuva de exemplos'}
            </button>
            <button type="button" onClick={sairSimulacao}>Sair da simulação</button>
          </div>
          <form onSubmit={adicionarSim} className="mt-sim-form">
            <input
              value={textoSim}
              onChange={(e) => { setTextoSim(e.target.value); setErroSim(''); }}
              placeholder="Digite e aperte Enter"
              aria-label="Palavra da simulação"
              maxLength={20}
            />
            <button type="submit" className="mt-btn-primario">Adicionar</button>
          </form>
          {erroSim && <p className="mt-erro">{erroSim}</p>}
        </section>
      )}

      {moderar && (
        <PainelModerar
          estado={estado}
          palavras={palavras || []}
          onClose={() => setModerar(false)}
          aoMudar={recarregar}
        />
      )}
    </div>
  );
}

function PainelModerar({ estado, palavras, onClose, aoMudar }) {
  const [pergunta, setPergunta] = useState(estado?.pergunta || '');
  const [aberta, setAberta] = useState(estado?.aberta ?? true);
  const [maximo, setMaximo] = useState(estado?.max_por_pessoa ?? 3);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [confirmaZerar, setConfirmaZerar] = useState(false);

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const fazer = async (acao, msg) => {
    setSalvando(true); setErro(''); setOk('');
    try {
      await acao();
      setOk(msg);
      await aoMudar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const salvar = (e) => {
    e.preventDefault();
    const p = pergunta.trim();
    if (p.length < 3) { setErro('A pergunta precisa ter pelo menos 3 letras.'); return; }
    fazer(() => configurarMontanha({ pergunta: p, aberta, maxPorPessoa: Number(maximo) }), 'Salvo.');
  };

  const ordenadas = [...palavras].sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave));
  const total = palavras.reduce((s, p) => s + p.total, 0);

  return (
    <div className="mt-mod-fundo" onClick={onClose} role="presentation">
      <aside className="mt-mod" role="dialog" aria-modal="true" aria-label="Moderar a montanha" onClick={(e) => e.stopPropagation()}>
        <header className="mt-mod-topo">
          <h2>Moderar</h2>
          <button type="button" className="mt-icone" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </header>

        <form onSubmit={salvar} className="mt-mod-form">
          <label>
            <span>Pergunta</span>
            <textarea value={pergunta} onChange={(e) => setPergunta(e.target.value)} rows={2} maxLength={120} />
          </label>
          <div className="mt-mod-linha">
            <label className="mt-mod-check">
              <input type="checkbox" checked={aberta} onChange={(e) => setAberta(e.target.checked)} />
              <span>Envio aberto</span>
            </label>
            <label className="mt-mod-num">
              <span>Palavras por pessoa</span>
              <input type="number" min={1} max={20} value={maximo} onChange={(e) => setMaximo(e.target.value)} />
            </label>
          </div>
          <button type="submit" className="mt-btn-primario" disabled={salvando}>Salvar</button>
        </form>

        {erro && <p className="mt-erro">{erro}</p>}
        {ok && <p className="mt-ok">{ok}</p>}

        <h3>Palavras <small>{palavras.length} diferentes · {total} envios</small></h3>
        <p className="mt-mod-dica">Ocultar tira a palavra da montanha para todos. Ninguém, nem quem modera, vê quem mandou.</p>
        <ul className="mt-mod-lista">
          {ordenadas.length === 0 && <li className="mt-mod-vazia">Nenhuma palavra ainda.</li>}
          {ordenadas.map((p) => (
            <li key={p.chave} className={p.oculta ? 'is-oculta' : ''}>
              <span className="mt-mod-palavra">{palavraExibida(p.palavra)}</span>
              <span className="mt-mod-total">{p.total}</span>
              <button
                type="button"
                className="mt-icone"
                disabled={salvando}
                onClick={() => fazer(() => ocultarPalavra(p.chave, !p.oculta), p.oculta ? `"${palavraExibida(p.palavra)}" voltou.` : `"${palavraExibida(p.palavra)}" foi ocultada.`)}
                aria-label={p.oculta ? `Mostrar ${p.palavra}` : `Ocultar ${p.palavra}`}
                title={p.oculta ? 'Mostrar de novo' : 'Ocultar'}
              >
                {p.oculta ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-mod-zerar">
          {confirmaZerar ? (
            <>
              <p>Apagar as {total} palavras enviadas? Não tem volta.</p>
              <div>
                <button type="button" onClick={() => setConfirmaZerar(false)}>Cancelar</button>
                <button
                  type="button"
                  className="mt-btn-perigo"
                  disabled={salvando}
                  onClick={() => fazer(zerarMontanha, 'A montanha foi zerada.').then(() => setConfirmaZerar(false))}
                >
                  Apagar tudo
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="mt-link-perigo" onClick={() => setConfirmaZerar(true)} disabled={total === 0}>
              <Trash2 size={14} /> Zerar a montanha
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
