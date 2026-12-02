import { useEffect, useMemo, useState } from 'react';
import { GEO, montarLayout, medirEstimado } from './layoutMontanha';

// A montanha desenhada. As palavras são posicionadas por montarLayout() e
// andam para o lugar novo com transição de CSS (transform e font-size): quando
// uma palavra sobe no ranking, ela desliza para cima em vez de pular.

const FONTE_PALAVRAS = "'Montserrat', 'Inter', 'Segoe UI', system-ui, sans-serif";
const PESO_PALAVRAS = 700;

// Medidor de largura de texto pelo canvas (a mesma fonte do SVG). Mede uma vez
// em 100 e escala: a largura é proporcional ao tamanho.
function criarMedidor() {
  if (typeof document === 'undefined') return medirEstimado;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return medirEstimado;
  ctx.font = `${PESO_PALAVRAS} 100px ${FONTE_PALAVRAS}`;
  const cache = new Map();
  return (texto, tam) => {
    let w = cache.get(texto);
    if (w === undefined) {
      w = ctx.measureText(texto).width;
      cache.set(texto, w);
    }
    return (w * tam) / 100;
  };
}

// Encosta com recortes, para não parecer um triângulo. Os recortes ficam fora
// da faixa onde as palavras entram (GEO.folga).
const CONTORNO = [
  [40, 680], [150, 560], [205, 540], [270, 452], [315, 415], [390, 332], [420, 300], [470, 232],
  [500, 200], [540, 150], [600, 70], [655, 140], [700, 205], [760, 290], [800, 312], [860, 400],
  [930, 470], [990, 522], [1060, 600], [1160, 680],
];
const FACE_SOMBRA = [
  [600, 70], [655, 140], [700, 205], [760, 290], [800, 312], [860, 400], [930, 470], [990, 522],
  [1060, 600], [1160, 680], [830, 680], [770, 560], [705, 420], [650, 260],
];
const NEVE = [
  [600, 70], [655, 140], [684, 182], [664, 176], [646, 198], [626, 172], [604, 194], [584, 170],
  [562, 190], [540, 168], [514, 182], [540, 150],
];
const NEVE_SOMBRA = [[600, 70], [655, 140], [684, 182], [664, 176], [646, 198], [626, 172], [612, 186], [620, 130]];
const FUNDO_ESQ = [[-520, 680], [-250, 500], [-110, 540], [120, 360], [230, 330], [330, 420], [470, 680]];
const FUNDO_DIR = [[740, 680], [880, 520], [1010, 380], [1110, 450], [1200, 420], [1420, 560], [1720, 680]];
const COLINAS = [[-1400, 680], [-900, 560], [-500, 610], [-150, 560], [200, 620], [600, 590], [1000, 620], [1350, 560], [1800, 610], [2600, 680]];

const pts = (lista) => lista.map(([x, y]) => `${x},${y}`).join(' ');

const NUVENS = [
  { y: 120, escala: 1.1, dur: 95, atraso: -20 },
  { y: 60, escala: 0.75, dur: 130, atraso: -85 },
  { y: 210, escala: 0.9, dur: 110, atraso: -55 },
  { y: 30, escala: 0.6, dur: 150, atraso: -130 },
];

function Nuvem({ y, escala, dur, atraso }) {
  return (
    <g className="mt-nuvem" style={{ animationDuration: `${dur}s`, animationDelay: `${atraso}s` }}>
      <g transform={`translate(0 ${y}) scale(${escala})`}>
        <ellipse cx="0" cy="0" rx="70" ry="26" />
        <ellipse cx="-38" cy="6" rx="44" ry="20" />
        <ellipse cx="42" cy="8" rx="48" ry="18" />
        <ellipse cx="6" cy="-16" rx="40" ry="24" />
      </g>
    </g>
  );
}

/**
 * palavras: [{chave, palavra, total, oculta, primeiro_em}]
 * efeitos: o mapa de useEfeitosMontanha (por chave: {tipo, n, atraso}).
 */
export default function MontanhaSvg({ palavras, efeitos, className = '', titulo = 'Montanha de palavras' }) {
  // A Montserrat vem do Google e o navegador só a baixa quando algo a usa: até
  // lá o canvas mede com a fonte de reserva, mais estreita, e as palavras
  // ficariam grudadas. Pede a fonte e remede a cada fonte que termina de
  // carregar (o load() pode responder antes de a folha do Google registrar a
  // Montserrat, e aí só o evento avisa).
  const [fontes, setFontes] = useState(0);
  useEffect(() => {
    const f = document.fonts;
    if (!f?.load) return undefined;
    let vivo = true;
    const remede = () => { if (vivo) setFontes((n) => n + 1); };
    f.addEventListener?.('loadingdone', remede);
    f.load(`${PESO_PALAVRAS} 100px Montserrat`).then(remede, () => {});
    f.ready?.then(remede);
    return () => { vivo = false; f.removeEventListener?.('loadingdone', remede); };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- remede quando as fontes chegam
  const medir = useMemo(() => criarMedidor(), [fontes]);
  const { itens, escondidas } = useMemo(() => montarLayout(palavras || [], medir), [palavras, medir]);
  const mapa = efeitos?.mapa || {};

  return (
    <svg
      className={`mt-svg ${className}`}
      viewBox={`0 0 ${GEO.largura} ${GEO.altura}`}
      preserveAspectRatio="xMidYMax meet"
      role="img"
      aria-label={`${titulo}: ${itens.map((i) => `${i.texto} (${i.total})`).join(', ') || 'ainda sem palavras'}`}
    >
      <defs>
        <linearGradient id="mt-g-corpo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6dccb" />
          <stop offset="1" stopColor="#f1d2bd" />
        </linearGradient>
        <linearGradient id="mt-g-fundo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#cfd9e4" />
          <stop offset="1" stopColor="#dde5ee" />
        </linearGradient>
        <filter id="mt-f-brilho" x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      <g className="mt-ceu" aria-hidden="true">
        {NUVENS.map((n) => <Nuvem key={n.dur} {...n} />)}
        <g className="mt-passaros">
          <path d="M0 0 q6 -6 12 0 q6 -6 12 0" />
          <path d="M34 12 q5 -5 10 0 q5 -5 10 0" />
        </g>
      </g>

      <g aria-hidden="true">
        <polygon className="mt-colinas" points={pts(COLINAS)} />
        <polygon className="mt-fundo mt-fundo-esq" points={pts(FUNDO_ESQ)} fill="url(#mt-g-fundo)" />
        <polygon className="mt-fundo mt-fundo-dir" points={pts(FUNDO_DIR)} fill="url(#mt-g-fundo)" />
      </g>

      <g className="mt-monte" aria-hidden="true">
        <polygon className="mt-corpo" points={pts(CONTORNO)} fill="url(#mt-g-corpo)" />
        <polygon className="mt-face" points={pts(FACE_SOMBRA)} />
        <polygon className="mt-neve" points={pts(NEVE)} />
        <polygon className="mt-neve-sombra" points={pts(NEVE_SOMBRA)} />
        <g className="mt-brilhos">
          <path d="M586 104 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3z" />
          <path d="M628 150 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2z" />
          <path d="M560 160 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" />
        </g>
        <g className="mt-bandeira">
          <line x1="600" y1="72" x2="600" y2="16" />
          <path className="mt-bandeira-pano" d="M601 17 L644 28 L601 40 Z" />
        </g>
      </g>

      <g className="mt-palavras">
        {itens.map((it) => {
          const ef = mapa[it.chave];
          return (
            <g
              key={it.chave}
              className="mt-p"
              style={{ transform: `translate(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px)` }}
            >
              {ef?.tipo === 'nova' && (
                <text key={`b${ef.n}`} className={`mt-p-aura faixa-${it.faixa}`} style={{ fontSize: it.tam }} textAnchor="middle" filter="url(#mt-f-brilho)">
                  {it.texto}
                </text>
              )}
              <text
                key={ef ? `t${ef.n}` : 't'}
                className={`mt-p-txt faixa-${it.faixa}${it.alterna ? ' is-alt' : ''}${ef ? ` mt-p-${ef.tipo}` : ''}`}
                style={{ fontSize: it.tam, ...(ef?.atraso ? { animationDelay: `${ef.atraso}ms` } : null) }}
                textAnchor="middle"
              >
                {it.texto}
              </text>
              {ef?.tipo === 'pulso' && (
                <text key={`m${ef.n}`} className="mt-mais1" y={-it.tam * 0.85} textAnchor="middle" style={{ fontSize: Math.max(16, it.tam * 0.42) }}>
                  +1
                </text>
              )}
            </g>
          );
        })}
      </g>

      {escondidas > 0 && (
        <text className="mt-escondidas" x={GEO.picoX} y={GEO.fimY + 22} fontSize={15} textAnchor="middle">
          {`+ ${escondidas} ${escondidas === 1 ? 'palavra' : 'palavras'} no pé da montanha`}
        </text>
      )}
    </svg>
  );
}
