import { useEffect, useRef, useState } from 'react';
import sprite from '../../assets/natal/grinch-sorriso.webp';

// O Grinch do canto, no tema de Natal. Mesma mecânica do JS Paint
// (jspaint.app, src/theme.js, licença MIT; a folha de sprites também vem de
// lá): com o mouse em cima ele abre um sorriso, que se desfaz quando o mouse
// sai; clicar espera o sorriso fechar e ele some ("roubou o Natal").
// Sumiu, fica sumido só naquele dia (naquele navegador): no dia seguinte volta.

const QUADROS = 38;
const LARGURA = 100;
const ALTURA = 179;
const CHAVE = 'pts-grinch-sumiu';
// Dia pelo relógio do computador (não UTC): passou da meia-noite, ele volta.
const hoje = () => new Date().toLocaleDateString('sv-SE');

function jaSumiu() {
  try {
    return localStorage.getItem(CHAVE) === hoje();
  } catch {
    return false;
  }
}

export default function GrinchCanto() {
  const [visivel, setVisivel] = useState(() => !jaSumiu());
  const [saindo, setSaindo] = useState(false);
  const botao = useRef(null);
  // Estado da animação fora do React: ela roda a cada quadro.
  const st = useRef({ sorriso: 0, impulso: 0, alvo: 0, clicou: false, anim: 0 });

  useEffect(() => () => cancelAnimationFrame(st.current.anim), []);

  if (!visivel) return null;

  const sumir = () => {
    try {
      localStorage.setItem(CHAVE, hoje());
    } catch {
      // sem localStorage: some só nesta visita
    }
    setSaindo(true);
    setTimeout(() => setVisivel(false), 450);
  };

  const pintar = () => {
    const quadro = Math.floor(st.current.sorriso * (QUADROS - 1));
    if (botao.current) botao.current.style.backgroundPosition = `${-quadro * LARGURA}px 0`;
  };

  const animar = () => {
    const s = st.current;
    cancelAnimationFrame(s.anim);
    // Sem animação para quem pediu menos movimento: vai direto ao fim.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      s.sorriso = s.alvo;
      pintar();
      if (s.alvo === 1 && s.clicou) sumir();
      return;
    }
    s.sorriso += s.impulso * 0.5;
    s.impulso *= 0.9;
    if (s.alvo) s.impulso += 0.001;
    else s.impulso -= s.sorriso < 0.4 ? 0.0005 : 0.001;
    if (s.sorriso > 1) {
      s.sorriso = 1;
      s.impulso = 0;
      if (s.clicou) { pintar(); sumir(); return; }
    } else if (s.sorriso < 0) {
      s.sorriso = 0;
      s.impulso = 0;
    }
    pintar();
    if (s.sorriso !== s.alvo) s.anim = requestAnimationFrame(animar);
  };

  const sorrir = () => {
    st.current.alvo = 1;
    st.current.impulso = Math.max(st.current.impulso, 0.02);
    animar();
  };
  const desfazer = () => {
    st.current.alvo = st.current.clicou ? 1 : 0;
    animar();
  };
  const clicar = () => {
    if (st.current.sorriso === 1) { sumir(); return; }
    st.current.clicou = true;
    sorrir();
  };

  return (
    <button
      ref={botao}
      type="button"
      className={`pts-grinch ${saindo ? 'is-saindo' : ''}`}
      style={{ backgroundImage: `url(${sprite})`, width: LARGURA, height: ALTURA }}
      onMouseEnter={sorrir}
      onMouseLeave={desfazer}
      onFocus={sorrir}
      onBlur={desfazer}
      onClick={clicar}
      aria-label="Grinch: clique para ele ir embora"
      title="Psiu…"
    />
  );
}
