import { useState } from 'react';
import {
  AlertCircle, Award, Check, CheckCheck, HandHeart, Heart, Loader2, PartyPopper, RefreshCw, Rocket,
} from 'lucide-react';
import { situacaoEnviada } from '../../config/mensagens';
import { iniciais } from '../../utils/pessoas';
import { useFotoFeed } from '../Feed/fotosFeedCtx';

// Peças pequenas das telas de Mensagens.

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

const SITUACAO = {
  enviada: { Icone: Check, rotulo: 'Enviada' },
  lida: { Icone: CheckCheck, rotulo: 'Lida' },
  agradecida: { Icone: Heart, rotulo: 'Agradeceu' },
};

/** Tique da mensagem enviada: um (enviada), dois (lida) ou coração (agradeceu). */
export function IconeSituacao({ m, size = 16 }) {
  const s = situacaoEnviada(m);
  const { Icone, rotulo } = SITUACAO[s];
  return (
    <span className={`msg-situacao is-${s}`} title={rotulo} role="img" aria-label={rotulo}>
      <Icone size={size} fill={s === 'agradecida' ? 'currentColor' : 'none'} />
    </span>
  );
}

export function AvisoErro({ texto, onTentar }) {
  if (!texto) return null;
  return (
    <p className="msg-erro" role="alert">
      <AlertCircle size={16} /> <span>{texto}</span>
      {onTentar && (
        <button type="button" className="msg-iconbtn" onClick={onTentar} aria-label="Tentar de novo" title="Tentar de novo">
          <RefreshCw size={15} />
        </button>
      )}
    </p>
  );
}

export function Carregando({ texto = 'Carregando mensagens…' }) {
  return <div className="msg-carregando"><Loader2 size={18} className="msg-gira" /> {texto}</div>;
}
