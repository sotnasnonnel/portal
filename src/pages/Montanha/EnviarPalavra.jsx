import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Send, X, Plus, Loader2, Lock, Mountain, MonitorPlay } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  moderaMontanha, problemaDaPalavra, palavraExibida, resumoMontanha, separarPalavras, chavePalavra,
  PALAVRA_MAX, ROTA_MONTANHA,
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

  const carregarMinhas = useCallback(() => minhasPalavras().then(
    (lista) => setMinhas(lista),
    () => setMinhas((m) => m ?? []),
  ), []);
  useEffect(() => { carregarMinhas(); }, [carregarMinhas]);

  const maximo = estado?.max_por_pessoa ?? 3;
  const restantes = Math.max(0, maximo - (minhas?.length ?? 0));
  const fechado = estado && !estado.aberta;
  const podeMandar = !fechado && restantes > 0;

  const campo = useRef(null);

  // Aceita uma palavra ou várias de uma vez ("Pessoas, Inovação"): cada uma
  // vai como um envio separado. Antes, duas palavras juntas davam "uma palavra
  // só" e a pessoa achava que só podia mandar uma.
  const mandar = async (e) => {
    e.preventDefault();
    const lista = separarPalavras(texto);
    if (!lista.length) { setErro('Escreva uma palavra.'); return; }
    for (const p of lista) {
      const problema = problemaDaPalavra(p);
      if (problema) { setErro(lista.length > 1 ? `"${p}": ${problema}` : problema); return; }
    }
    const jaMandei = new Set((minhas || []).map((m) => m.chave));
    const novas = lista.filter((p) => !jaMandei.has(chavePalavra(p)));
    if (!novas.length) {
      setErro(lista.length === 1 ? 'Você já mandou essa palavra.' : 'Você já mandou essas palavras.');
      return;
    }
    if (novas.length > restantes) {
      setErro(`Você pode mandar mais ${restantes} ${restantes === 1 ? 'palavra' : 'palavras'}: escolha ${restantes === 1 ? 'qual' : 'quais'}.`);
      return;
    }
    setEnviando(true);
    setErro('');
    const foram = [];
    let falha = '';
    for (const p of novas) {
      try {
        await enviarPalavra(p);
        foram.push(palavraExibida(p));
      } catch (err) {
        falha = novas.length > 1 ? `"${palavraExibida(p)}": ${err.message}` : err.message;
        break;
      }
    }
    if (foram.length) setSubiu((s) => ({ palavras: foram, n: (s?.n || 0) + 1 }));
    setTexto(falha ? novas.slice(foram.length).join(' ') : '');
    if (falha) setErro(falha);
    await carregarMinhas();
    setEnviando(false);
    // O campo fica focado (e o teclado aberto no celular): é o convite para a próxima.
    campo.current?.focus();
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
              ref={campo}
              value={texto}
              onChange={(e) => { setTexto(e.target.value); setErro(''); }}
              placeholder={!podeMandar ? 'Você já mandou as suas palavras' : minhas?.length ? 'Mais uma?' : 'Sua palavra'}
              aria-label="Sua palavra"
              maxLength={(PALAVRA_MAX + 2) * maximo}
              autoCapitalize="sentences"
              autoComplete="off"
              enterKeyHint="send"
              // readOnly, e não disabled, enquanto envia: disabled tira o foco
              // e fecha o teclado do celular entre uma palavra e outra.
              readOnly={enviando}
              disabled={!podeMandar}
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
            <span className="mt-subiu-palavra">{subiu.palavras.join(' · ')}</span>
            <span className="mt-subiu-msg">
              <Mountain size={16} />
              {subiu.palavras.length > 1 ? 'Suas palavras subiram a montanha!' : 'Sua palavra subiu a montanha!'}
              {restantes > 0 && !fechado && ` Cabem mais ${restantes}.`}
            </span>
          </div>
        )}

        {minhas && !(fechado && minhas.length === 0) && (
          <div className="mt-minhas">
            <span className="mt-minhas-tit">Suas palavras · {minhas.length} de {maximo}</span>
            {/* Um espaço por palavra que a pessoa pode mandar: os vazios
                mostram, sem precisar ler, que dá para mandar mais. */}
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
              {!fechado && Array.from({ length: restantes }, (_, i) => (
                <li key={`vazio-${i}`} className="is-vazio">
                  <button type="button" onClick={() => campo.current?.focus()} aria-label="Mandar mais uma palavra">
                    <Plus size={14} /> palavra
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!fechado && minhas && (
          <p className="mt-enviar-dica">
            {restantes > 0
              ? `Você pode mandar ${restantes === maximo ? `até ${maximo}` : `mais ${restantes}`} ${restantes === 1 ? 'palavra' : 'palavras'}, uma de cada vez ou separadas por espaço.`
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
