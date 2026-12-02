// Desenha a fantasia de Natal numa imagem (PNG) para compartilhar: o mesmo
// encaixe do FotoFantasia.jsx, num cartão 4:5 com céu de noite e "Feliz Natal!".
// Fotos de fora do portal (o Storage do hub) passam por carregarFoto, para o
// canvas não ficar "sujo" e dar para exportar.

import { FANTASIAS, ROSTO_NO_BURACO, normalizarRosto } from '../config/fantasias';
import { iniciais } from './pessoas';

const LARG = 1080;
const ALT = 1350;

function carregar(src) {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => falha(new Error('Não deu para montar a imagem.'));
    img.src = src;
  });
}

// Foto de outro domínio (o link assinado do Storage do hub) "suja" o canvas e
// o navegador recusa exportar a imagem. Baixar com CORS e virar blob local
// resolve; o <img> da tela pode ter guardado a resposta sem CORS no cache,
// por isso o fetch não reaproveita o cache.
async function carregarFoto(src) {
  if (/^(data|blob):/.test(src) || new URL(src, location.href).origin === location.origin) return carregar(src);
  const res = await fetch(src, { mode: 'cors', cache: 'no-store' });
  if (!res.ok) throw new Error('Não deu para baixar a foto.');
  const url = URL.createObjectURL(await res.blob());
  try {
    return await carregar(url);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

// Pontinhos de neve sempre no mesmo lugar (sem Math.random: a imagem sai igual).
function neve(g) {
  g.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 140; i += 1) {
    const x = (i * 197.3) % LARG;
    const y = (i * 311.7) % (ALT - 160);
    const r = 1.5 + ((i * 7) % 5) * 0.6;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
}

/** Devolve um Blob PNG com a fantasia. pessoas: como no FotoFantasia. */
export async function desenharFantasia(id, pessoas = [], titulo = 'Feliz Natal!') {
  const f = FANTASIAS[id];
  const roupa = await carregar(f.img);
  const fotos = await Promise.all(f.rostos.map((_, i) => (pessoas[i]?.foto ? carregarFoto(pessoas[i].foto).catch(() => null) : null)));

  const c = document.createElement('canvas');
  c.width = LARG;
  c.height = ALT;
  const g = c.getContext('2d');

  // Fundo: noite verde-azulada com neve e um chão branco.
  const ceu = g.createLinearGradient(0, 0, 0, ALT);
  ceu.addColorStop(0, '#0f2c31');
  ceu.addColorStop(0.8, '#1c464c');
  g.fillStyle = ceu;
  g.fillRect(0, 0, LARG, ALT);
  neve(g);
  g.fillStyle = '#f6eedd';
  g.beginPath();
  g.ellipse(LARG / 2, ALT + 40, LARG * 0.75, 230, 0, 0, Math.PI * 2);
  g.fill();

  // A fantasia, a maior possível acima do texto.
  const caixaAlt = ALT - 260;
  let h = caixaAlt;
  let w = h * f.proporcao;
  if (w > LARG - 80) { w = LARG - 80; h = w / f.proporcao; }
  const x0 = (LARG - w) / 2;
  const y0 = 50 + (caixaAlt - h) / 2;

  f.rostos.forEach((b, i) => {
    const cx = x0 + (b.x / 100) * w;
    const cy = y0 + (b.y / 100) * h;
    const bw = (b.w / 100) * w;
    const bh = (b.h / 100) * h;
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#f1c9a5';
    g.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
    const img = fotos[i];
    if (img) {
      // Igual ao CSS: o centro do rosto vai ao centro do buraco e gira ali.
      const r = normalizarRosto(pessoas[i]?.rosto);
      const iw = (bw * ROSTO_NO_BURACO) / r.fw;
      const ih = (iw * img.naturalHeight) / img.naturalWidth;
      g.translate(cx, cy);
      g.rotate((-r.giro * Math.PI) / 180);
      g.drawImage(img, -r.fx * iw, -r.fy * ih, iw, ih);
    } else if (pessoas[i]?.nome) {
      g.fillStyle = '#6b3b1f';
      g.font = `800 ${Math.round(bh * 0.3)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(iniciais(pessoas[i].nome), cx, cy);
    }
    g.restore();
  });
  g.drawImage(roupa, x0, y0, w, h);

  // Texto embaixo, no chão de neve.
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#c41f26';
  g.font = '800 92px system-ui, sans-serif';
  g.fillText(titulo, LARG / 2, ALT - 70);

  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para montar a imagem.'))), 'image/png'));
}
