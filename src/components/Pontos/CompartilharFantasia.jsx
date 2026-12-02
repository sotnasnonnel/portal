import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, MessageCircle, Newspaper, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import FotoFantasia from './FotoFantasia';
import { desenharFantasia } from '../../utils/desenharFantasia';
import * as feed from '../../services/feed';
import { precisaAceitarTermos } from '../../config/feed';

const MENSAGEM = 'Feliz Natal! 🎄 Que o fim de ano traga descanso, saúde e boas conversas. Um abraço!';

/**
 * A fantasia grande, para ver e compartilhar: no feed do portal (vira um post
 * com a imagem) ou no WhatsApp (no celular vai a imagem junto; no computador
 * a imagem é baixada e o WhatsApp abre com a mensagem, para anexar).
 */
export default function CompartilharFantasia({ id, pessoas, onFechar }) {
  const { user } = useAuth();
  const [texto, setTexto] = useState(MENSAGEM);
  const [fazendo, setFazendo] = useState(null); // 'feed' | 'wpp' | 'baixar'
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFechar]);

  const arquivo = async () => {
    const blob = await desenharFantasia(id, pessoas);
    return new File([blob], 'feliz-natal.png', { type: 'image/png' });
  };

  const baixar = (file) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const rodar = async (qual, fn) => {
    setFazendo(qual);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      if (e?.name !== 'AbortError') setMsg({ ok: false, t: e.message || 'Não deu certo. Tente de novo.' });
    } finally {
      setFazendo(null);
    }
  };

  const noFeed = () => rodar('feed', async () => {
    if (precisaAceitarTermos(await feed.termosAceitos())) {
      setMsg({ ok: false, t: 'termos' });
      return;
    }
    const file = await arquivo();
    const midia = await feed.subirMidias(user.id, [file]);
    try {
      await feed.postar(texto.trim(), midia, []);
    } catch (e) {
      await feed.apagarMidia(feed.arquivosDaMidia(midia));
      throw e;
    }
    setMsg({ ok: true, t: 'feed' });
  });

  const noWhatsApp = () => rodar('wpp', async () => {
    const file = await arquivo();
    // Celular: a folha de compartilhar do sistema leva imagem e texto.
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: texto.trim() });
      return;
    }
    // Computador: o link do WhatsApp não leva imagem; ela é baixada para anexar.
    baixar(file);
    window.open(`https://wa.me/?text=${encodeURIComponent(texto.trim())}`, '_blank', 'noopener');
    setMsg({ ok: true, t: 'A imagem foi baixada: anexe na conversa do WhatsApp que abriu.' });
  });

  const soBaixar = () => rodar('baixar', async () => baixar(await arquivo()));

  const ocupado = fazendo !== null;
  return (
    <div className="fant-ed-fundo" onClick={onFechar}>
      <div className="fant-ed fant-comp" role="dialog" aria-modal="true" aria-labelledby="fant-comp-tit" onClick={(e) => e.stopPropagation()}>
        <header className="fant-ed-head">
          <h2 id="fant-comp-tit">Compartilhar sua fantasia</h2>
          <button type="button" className="fant-ed-x" onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </header>
        <div className="fant-comp-corpo">
          <div className="fant-comp-palco">
            <FotoFantasia id={id} pessoas={pessoas} className="fant-comp-foto" />
          </div>
          <div className="fant-ed-ctrl">
            <label className="fant-ed-campo">
              <span>Mensagem</span>
              <textarea className="fant-comp-texto" rows={4} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <button type="button" className="fant-btn" onClick={noFeed} disabled={ocupado || !texto.trim()}>
              {fazendo === 'feed' ? <Loader2 size={15} className="fant-spin" /> : <Newspaper size={15} aria-hidden="true" />} Postar no feed
            </button>
            <button type="button" className="fant-btn fant-btn-wpp" onClick={noWhatsApp} disabled={ocupado}>
              {fazendo === 'wpp' ? <Loader2 size={15} className="fant-spin" /> : <MessageCircle size={15} aria-hidden="true" />} Enviar no WhatsApp
            </button>
            <button type="button" className="fant-btn is-sec" onClick={soBaixar} disabled={ocupado}>
              {fazendo === 'baixar' ? <Loader2 size={15} className="fant-spin" /> : <Download size={15} aria-hidden="true" />} Baixar a imagem
            </button>
            {msg?.t === 'feed' && (
              <p className="fant-ed-nota" role="status">Postado. <Link to="/feed" onClick={onFechar}>Ver no feed</Link></p>
            )}
            {msg?.t === 'termos' && (
              <p className="fant-ed-aviso" role="status">Para postar, aceite antes as regras do feed. <Link to="/feed" onClick={onFechar}>Abrir o feed</Link></p>
            )}
            {msg && msg.t !== 'feed' && msg.t !== 'termos' && (
              <p className={msg.ok ? 'fant-ed-nota' : 'fant-ed-aviso'} role="status">{msg.t}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
