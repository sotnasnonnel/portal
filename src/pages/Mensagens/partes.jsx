import { useState } from 'react';
import { Award, HandHeart, PartyPopper, Rocket } from 'lucide-react';
import { tipoMensagem } from '../../config/mensagens';
import { iniciais } from '../../utils/pessoas';
import { useFotoFeed } from '../Feed/fotosFeedCtx';

// Peças pequenas da tela de Mensagens.

const ICONE_TIPO = {
  agradecimento: HandHeart,
  reconhecimento: Award,
  parabens: PartyPopper,
  incentivo: Rocket,
};

/**
 * Foto do Microsoft 365 (a mesma fila de fotos do feed, ver FotosFeed.jsx),
 * ou as iniciais quando não há foto ou o link venceu.
 */
export function AvatarPessoa({ id, nome, pequeno = false, grande = false }) {
  const foto = useFotoFeed(id);
  const [falhou, setFalhou] = useState(null);
  const mostrar = foto && falhou !== foto;
  const tam = grande ? ' is-grande' : pequeno ? ' is-pequeno' : '';
  return (
    <span className={`msg-av${tam}`} aria-hidden="true">
      {mostrar ? <img src={foto} alt="" onError={() => setFalhou(foto)} /> : iniciais(nome)}
    </span>
  );
}

/** Ícone de um tipo de mensagem (nada, se o tipo não existe). */
export function IconeTipo({ tipo, size = 15 }) {
  const Icone = ICONE_TIPO[tipo];
  return Icone ? <Icone size={size} aria-hidden="true" /> : null;
}

export function SeloTipo({ tipo }) {
  const t = tipoMensagem(tipo);
  if (!t) return null;
  const Icone = ICONE_TIPO[t.id];
  return (
    <span className={`msg-selo tom-${t.tom}`}>
      {Icone && <Icone size={13} aria-hidden="true" />} {t.label}
    </span>
  );
}
