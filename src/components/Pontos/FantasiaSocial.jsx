import { useCallback, useEffect, useState } from 'react';
import { Heart, Loader2, Send, Trash2 } from 'lucide-react';
import { apagarComentarioFantasia, comentarFantasia, curtirFantasia, socialDaFantasia } from '../../services/pontos';
import { nomeProprio } from '../../utils/pessoas';

const primeiro = (n) => nomeProprio(n || '').split(' ')[0];

function quando(iso) {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// "Ana, Pedro e mais 3 curtiram" — quem curtiu, sem lista enorme.
function quemCurtiu(nomes, euCurti) {
  const outros = nomes.map(primeiro);
  if (outros.length === 0) return 'Seja o primeiro a curtir';
  const lista = outros.slice(0, 2).join(', ');
  const resto = outros.length - 2;
  const fim = outros.length === 1 ? 'curtiu' : 'curtiram';
  if (euCurti && outros.length === 1) return 'Você curtiu';
  return resto > 0 ? `${lista} e mais ${resto} curtiram` : `${lista} ${fim}`;
}

/**
 * Curtidas e comentários de uma fantasia (passo 6 da
 * supabase_migration_pontos_fantasias.sql). `onMudou` avisa a galeria para
 * atualizar as contagens da grade.
 */
export default function FantasiaSocial({ donoId, euSou, onMudou }) {
  const [dados, setDados] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const recarregar = useCallback(async () => {
    try {
      setDados(await socialDaFantasia(donoId));
    } catch (e) {
      setErro(e.message);
    }
  }, [donoId]);

  useEffect(() => {
    let vivo = true;
    socialDaFantasia(donoId)
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [donoId]);

  const curtir = async () => {
    if (!dados) return;
    const ligar = !dados.eu_curti;
    // Na hora, sem esperar o banco; volta atrás se falhar.
    setDados({ ...dados, eu_curti: ligar, curtidas: dados.curtidas + (ligar ? 1 : -1) });
    try {
      await curtirFantasia(donoId, ligar);
      await recarregar();
      onMudou?.();
    } catch (e) {
      setErro(e.message);
      await recarregar();
    }
  };

  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    setErro('');
    try {
      await comentarFantasia(donoId, texto);
      setTexto('');
      await recarregar();
      onMudou?.();
    } catch (er) {
      setErro(er.message);
    } finally {
      setEnviando(false);
    }
  };

  const apagar = async (id) => {
    try {
      await apagarComentarioFantasia(id);
      await recarregar();
      onMudou?.();
    } catch (e) {
      setErro(e.message);
    }
  };

  if (!dados) {
    return (
      <div className="fant-soc">
        {erro ? <p className="fant-soc-erro">{erro}</p> : <p className="fant-soc-vazio"><Loader2 size={16} className="fant-spin" /> Carregando…</p>}
      </div>
    );
  }

  const comentarios = dados.comentarios || [];
  return (
    <div className="fant-soc">
      <div className="fant-soc-curtir">
        <button
          type="button"
          className={`fant-soc-coracao ${dados.eu_curti ? 'is-on' : ''}`}
          onClick={curtir}
          aria-pressed={dados.eu_curti}
        >
          <Heart size={18} fill={dados.eu_curti ? 'currentColor' : 'none'} aria-hidden="true" />
          {dados.eu_curti ? 'Curtido' : 'Curtir'}
          {dados.curtidas > 0 && <b>{dados.curtidas}</b>}
        </button>
        <span className="fant-soc-quem">{quemCurtiu(dados.quem_curtiu || [], dados.eu_curti)}</span>
      </div>

      <ul className="fant-soc-lista" aria-label="Comentários">
        {comentarios.length === 0 && (
          <li className="fant-soc-vazio">{euSou ? 'Ainda sem comentários na sua fantasia.' : 'Nenhum comentário ainda. Diga o que achou!'}</li>
        )}
        {comentarios.map((c) => (
          <li key={c.id}>
            <b>{primeiro(c.nome)}</b> <span>{c.texto}</span>
            <small>
              {quando(c.criado_em)}
              {c.pode_apagar && (
                <button type="button" onClick={() => apagar(c.id)} aria-label="Apagar comentário" title="Apagar">
                  <Trash2 size={13} />
                </button>
              )}
            </small>
          </li>
        ))}
      </ul>

      <form className="fant-soc-form" onSubmit={enviar}>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value.slice(0, 280))}
          placeholder={euSou ? 'Responder aos colegas…' : 'Escreva um comentário…'}
          aria-label="Comentário"
          maxLength={280}
        />
        <button type="submit" className="fant-btn" disabled={!texto.trim() || enviando} aria-label="Enviar comentário">
          {enviando ? <Loader2 size={15} className="fant-spin" /> : <Send size={15} />}
        </button>
      </form>
      {erro && <p className="fant-soc-erro" role="alert">{erro}</p>}
    </div>
  );
}
