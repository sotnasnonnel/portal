// Fantasias de Natal (molduras f-*): a foto da pessoa entra no buraco do rosto.
// As imagens vieram de imgsnatal/ (o fundo foi tirado aqui) e moram em
// assets/natal/fantasias. Banco: supabase_migration_pontos_fantasias.sql.
//
// Cada fantasia: a roupa (img), a proporção largura/altura dela, os buracos
// do rosto, em % da roupa (centro x/y, largura w, altura h), e a caixa do gorro
// (chapeu: x0, y0, x1, y1 em % da roupa). Nas bolinhas pequenas vai só o gorro,
// recortado da roupa (SeloMoldura).
// Na dupla de elfos o primeiro buraco é de quem usa e o segundo, do carregado.

import { temaNoMes } from './pontos';
import elfo from '../assets/natal/fantasias/elfo.webp';
import elfa from '../assets/natal/fantasias/elfa.webp';
import noel from '../assets/natal/fantasias/noel.webp';
import noelForte from '../assets/natal/fantasias/noel-forte.webp';
import grinch from '../assets/natal/fantasias/grinch.webp';
import amigos from '../assets/natal/fantasias/amigos.webp';
import mPhd from '../assets/natal/mascotes/phd.webp';
import mClaude from '../assets/natal/mascotes/claude.webp';
import mChatgpt from '../assets/natal/mascotes/chatgpt.webp';
import mGemini from '../assets/natal/mascotes/gemini.webp';

export const FANTASIAS = {
  'f-elfo': { nome: 'Elfo', img: elfo, proporcao: 0.5211, chapeu: [18.12, 0, 94.46, 20.67], rostos: [{ x: 57.71, y: 28.09, w: 50.24, h: 26.51 }] },
  'f-elfa': { nome: 'Elfa', img: elfa, proporcao: 0.6594, chapeu: [28.3, 0, 81.04, 17.21], rostos: [{ x: 50, y: 23.55, w: 31.87, h: 22.46 }] },
  'f-noel': { nome: 'Papai Noel', img: noel, proporcao: 0.508, chapeu: [31.95, 0, 87.96, 21.56], rostos: [{ x: 54.69, y: 26.65, w: 30.61, h: 18.14 }] },
  'f-noel-forte': { nome: 'Noel marombeiro', img: noelForte, proporcao: 0.9371, chapeu: [34.57, 0, 71.43, 14.06], rostos: [{ x: 51.12, y: 21.24, w: 28.36, h: 25.35 }] },
  'f-grinch': { nome: 'Grinch', img: grinch, proporcao: 0.4993, chapeu: [30.73, 0, 87.08, 19.67], rostos: [{ x: 55.23, y: 25.49, w: 37.09, h: 20.51 }] },
  'f-amigos': { nome: 'Dupla de elfos',
    img: amigos,
    chapeu: [0.87, 0, 46.79, 20.56],
    proporcao: 0.6414,
    rostos: [{ x: 31.2, y: 26, w: 27.45, h: 19.37 }, { x: 71, y: 36.27, w: 22.32, h: 15.49 }],
    comColega: true,
  },
};

// Na dupla de elfos, no colo pode ir um mascote no lugar de um colega (o banco
// aceita só estes ids: pontos_fantasia.mascote).
export const MASCOTES = {
  phd: { nome: 'PHD', img: mPhd },
  claude: { nome: 'Claude', img: mClaude },
  chatgpt: { nome: 'ChatGPT', img: mChatgpt },
  gemini: { nome: 'Gemini', img: mGemini },
};
// O logo fica no meio da imagem quadrada: centralizado e com folga.
export const ROSTO_MASCOTE = { fx: 0.5, fy: 0.5, fw: 0.72, giro: 0 };

/**
 * Rostos de uma fantasia, na ordem dos buracos. Fantasia de uma pessoa só:
 * só você. Na dupla de elfos o primeiro buraco é de quem carrega:
 * invertido = o outro (colega ou mascote) carrega você.
 */
export function naOrdem(id, eu, outro, invertido) {
  if (!FANTASIAS[id]?.comColega) return [eu];
  return invertido ? [outro, eu] : [eu, outro];
}

export const ehFantasia = (id) => !!id && Object.hasOwn(FANTASIAS, id);

/**
 * A fantasia só vale com o tema de Natal em uso, no mês dele. Fora disso a
 * moldura some (o banco também a esconde dos outros: pontos_visuais).
 */
export function molduraValendo(moldura, tema) {
  if (!ehFantasia(moldura)) return moldura || null;
  return tema === 'th-natal' && temaNoMes('th-natal') ? moldura : null;
}

/**
 * Enquadramento de um rosto na foto: centro do rosto (fx, fy, em fração da
 * foto), largura do rosto (fw, fração da largura da foto) e o giro da cabeça
 * em graus. É o que a detecção acha e o que o ajuste à mão mexe.
 */
export const ROSTO_PADRAO = { fx: 0.5, fy: 0.46, fw: 0.78, giro: 0 };

/** Quanto do buraco o rosto ocupa (o resto é testa, cabelo e queixo). */
export const ROSTO_NO_BURACO = 0.92;

export function normalizarRosto(r) {
  const v = { ...ROSTO_PADRAO, ...(r || {}) };
  const lim = (n, a, b) => Math.min(b, Math.max(a, Number.isFinite(n) ? n : a));
  return {
    fx: lim(v.fx, -0.5, 1.5),
    fy: lim(v.fy, -0.5, 1.5),
    fw: lim(v.fw, 0.08, 2),
    giro: lim(v.giro, -60, 60),
  };
}
