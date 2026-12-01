import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Send, X, Loader2, Lock, Mountain, MonitorPlay } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  moderaMontanha, problemaDaPalavra, palavraExibida, resumoMontanha, PALAVRA_MAX, ROTA_MONTANHA,
} from '../../config/montanha';
import { enviarPalavra, minhasPalavras, retirarPalavra } from '../../services/montanha';
import { useMontanha, useEfeitosMontanha } from './useMontanha';
import MontanhaSvg from './MontanhaSvg';
import { NumeroAnimado } from './partes';
import './Montanha.css';

// Tela de enviar (aberta pelo QR do telão): pensada para o celular. A pessoa
// manda a palavra e vê a montanha ao vivo logo abaixo.
export default function EnviarPalavra() {
  const { user } = useAuth();
  const { estado, palavras } = useMontanha();
  const efeitos = useEfeitosMontanha(palavras);
  const { enviadas, diferentes } = resumoMontanha(palavras);

  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [minhas, setMinhas] = useState(null);
  const [subiu, setSubiu] = useState(null); // { texto, n } da palavra que acabou de ir

  const carregarMinhas = useCallback(async () => {
    try { setMinhas(await minhasPalavras()); } catch { setMinhas((m) => m ?? []); }
  }, []);
  useEffect(() => { carregarMinhas(); }, [carregarMinhas]);

  const maximo = estado?.max_por_pessoa ?? 3;
  const restantes = Math.max(0, maximo - (minhas?.length ?? 0));
  const fechado = estado && !estado.aberta;
  const podeMandar = !fechado && restantes > 0;

  const mandar = async (e) => {
    e.preventDefault();
    const p = texto.trim();
    const problema = problemaDaPalavra(p);
    if (problema) { setErro(problema); return; }
    setEnviando(true);
    setErro('');
    try {
      await enviarPalavra(p);
      setSubiu((s) => ({ texto: palavraExibida(p), n: (s?.n || 0) + 1 }));
      setTexto('');
      await carregarMinhas();
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const retirar = async (chave) => {
    setErro('');
    try {
      await retirarPalavra(chave);
      await carregarMinhas();
    } catch (err) {
      setErro(err.message);
    }
  };

  return (
    <div className="mt-enviar">
      <header className="mt-enviar-topo">
        <Link to="/home" className="mt-voltar"><ArrowLeft size={16} /> Portal</Link>
        {moderaMontanha(user) && (
          <Link to={ROTA_MONTANHA} className="mt-voltar"><MonitorPlay size={16} /> Tela grande</Link>
        )}
      </header>

      <section className="mt-enviar-card">
        <p className="mt-sobretitulo">Montanha de palavras · RH PHD</p>
        <h1>{estado?.pergunta || 'Qual palavra define a PHD pra você?'}</h1>

        {fechado ? (
          <p className="mt-enviar-fechado"><Lock size={16} /> O envio de palavras foi encerrado. Veja como ficou a montanha.</p>
        ) : (
          <form onSubmit={mandar} className="mt-enviar-form">
            <input
              value={texto}
              onChange={(e) => { setTexto(e.target.value); setErro(''); }}
              placeholder={podeMandar ? 'Sua palavra' : 'Você já mandou as suas palavras'}
              aria-label="Sua palavra"
              maxLength={PALAVRA_MAX}
              autoCapitalize="sentences"
              autoComplete="off"
              enterKeyHint="send"
              disabled={!podeMandar || enviando}
            />
            <button type="submit" className="mt-btn-primario" disabled={!podeMandar || enviando || !texto.trim()}>
              {enviando ? <Loader2 size={18} className="mt-gira" /> : <Send size={18} />}
              <span>Mandar</span>
            </button>
          </form>
        )}
        {erro && <p className="mt-erro" role="alert">{erro}</p>}

        {subiu && (
          <div key={subiu.n} className="mt-subiu" role="status">
            <span className="mt-subiu-palavra">{subiu.texto}</span>
            <span className="mt-subiu-msg"><Mountain size={16} /> Sua palavra subiu a montanha!</span>
          </div>
        )}

        {minhas && minhas.length > 0 && (
          <div className="mt-minhas">
            <span className="mt-minhas-tit">Suas palavras</span>
            <ul>
              {minhas.map((m) => (
                <li key={m.chave}>
                  {palavraExibida(m.palavra)}
                  {!fechado && (
                    <button type="button" onClick={() => retirar(m.chave)} aria-label={`Tirar ${m.palavra}`} title="Tirar da montanha">
                      <X size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!fechado && minhas && (
          <p className="mt-enviar-dica">
            {restantes > 0
              ? `Uma palavra só por vez. Você ainda pode mandar ${restantes} ${restantes === 1 ? 'palavra' : 'palavras'}.`
              : `Você já mandou as suas ${maximo} palavras. Para trocar, tire uma.`}
            {' '}Ninguém vê quem mandou cada palavra.
          </p>
        )}
      </section>

      <section className="mt-enviar-montanha" aria-label="A montanha ao vivo">
        <p className="mt-contas">
          <span><b><NumeroAnimado valor={enviadas} /></b> {enviadas === 1 ? 'enviada' : 'enviadas'}</span>
          <span><b><NumeroAnimado valor={diferentes} /></b> {diferentes === 1 ? 'diferente' : 'diferentes'}</span>
        </p>
        <div className="mt-enviar-palco">
          <MontanhaSvg palavras={palavras} efeitos={efeitos} titulo={estado?.pergunta} />
        </div>
      </section>
    </div>
  );
}
