import { ordenarPalavras, palavraExibida } from '../../config/montanha.js';

// Geometria da montanha, em unidades do viewBox do SVG. O desenho
// (MontanhaSvg.jsx) e o encaixe das palavras usam os mesmos números.
export const GEO = {
  largura: 1200,
  altura: 680,
  picoX: 600,
  picoY: 70,
  baseY: 680,
  meiaBase: 560, // meia largura da montanha no chão
  neveY: 178, // onde a neve acaba
  inicioY: 206, // primeira linha de palavras (abaixo das pontas da neve)
  fimY: 650, // última linha de palavras termina aqui (acima da faixa do chão)
  folga: 0.86, // quanto da largura da encosta as palavras podem ocupar
};

export const TAM_MAX = 92;
export const TAM_MIN = 20;
const TAM_UNICO = 44; // todas com o mesmo total: tamanho médio
// Respiro entre palavras e entre linhas: uma parte proporcional ao tamanho e
// um piso fixo. Sem o piso, com muitas palavras pequenas, tudo encolhe junto e
// a montanha vira um bloco de texto embolado.
export const espacoEntre = (tam) => tam * 0.4 + 3;
const avancoLinha = (alt) => alt * 1.2 + 3;
// A sobra de cada linha é distribuída entre as palavras (a linha acompanha a
// encosta), até este múltiplo do espaço normal, para linha curta não espalhar.
const MAX_EXTRA = 1.6;

/** Largura útil da encosta na altura y. */
export function larguraEm(y, geo = GEO) {
  const meia = (geo.meiaBase * (y - geo.picoY)) / (geo.baseY - geo.picoY);
  return Math.max(0, 2 * meia * geo.folga - 24);
}

/** Tamanho da fonte (unidades do viewBox) para um total, antes de reduzir para caber. */
export function tamanhoPara(total, maxTotal) {
  if (maxTotal <= 1) return TAM_UNICO;
  const r = Math.max(0, (total - 1) / (maxTotal - 1));
  return TAM_MIN + (TAM_MAX - TAM_MIN) * r ** 0.65;
}

/** Faixa de cor: topo (terracota), alto, meio (azul) e base (azul claro). */
export function faixaPara(total, maxTotal) {
  if (maxTotal <= 1) return 'meio';
  const r = (total - 1) / (maxTotal - 1);
  if (r >= 0.66) return 'topo';
  if (r >= 0.4) return 'alto';
  if (r >= 0.12) return 'meio';
  return 'base';
}

/** Estimativa de largura sem canvas (testes; e se o canvas falhar). */
export function medirEstimado(texto, tam) {
  return String(texto).length * tam * 0.6;
}

// Tamanho com os dois apertos: `faixa` encolhe a diferença entre a maior e a
// menor (a do topo desce em direção ao piso), `geral` encolhe tudo junto.
const tamanhoApertado = (tamBase, { faixa, geral }) => (TAM_MIN + (tamBase - TAM_MIN) * faixa) * geral;

function empacotar(lista, aperto, medir, geo) {
  const linhas = [];
  let linha = null;
  let y = geo.inicioY;
  for (const p of lista) {
    const tam = tamanhoApertado(p.tamBase, aperto);
    const w = medir(p.texto, tam);
    const espaco = espacoEntre(tam);
    if (linha && linha.largura + espaco + w <= larguraEm(linha.y, geo)) {
      linha.itens.push({ ...p, tam, w });
      linha.largura += espaco + w;
      continue;
    }
    if (linha) y = linha.y + avancoLinha(linha.alt);
    // Palavra grande perto do pico não cabe: desce até a encosta ficar larga.
    while (larguraEm(y, geo) < w && y < geo.fimY) y += 4;
    if (y + tam > geo.fimY) return null;
    linha = { y, alt: tam, largura: w, itens: [{ ...p, tam, w }] };
    linhas.push(linha);
  }
  if (linha && linha.y + linha.alt > geo.fimY) return null;

  const itens = [];
  linhas.forEach((l, li) => {
    const base = l.y + l.alt * 0.8; // linha de base comum (as maiores mandam)
    const vaos = l.itens.length - 1;
    const sobra = Math.max(0, larguraEm(l.y, geo) - l.largura);
    const extraPorVao = vaos > 0 ? Math.min(sobra / vaos, espacoEntre(l.alt) * MAX_EXTRA) : 0;
    const larguraFinal = l.largura + extraPorVao * vaos;
    let x = geo.picoX - larguraFinal / 2;
    l.itens.forEach((it, i) => {
      if (i > 0) x += espacoEntre(it.tam) + extraPorVao;
      itens.push({
        chave: it.chave, texto: it.texto, total: it.total, faixa: it.faixa,
        x: x + it.w / 2, y: base, tam: it.tam,
        // Xadrez de tons: vizinhas de lado e de cima nunca têm a mesma cor.
        alterna: (li + i) % 2 === 1,
      });
      x += it.w;
    });
  });
  return itens;
}

/**
 * Onde cada palavra vai: { itens: [{chave, texto, total, faixa, x, y, tam}], escondidas }.
 * `x` é o centro e `y` a linha de base, em unidades do viewBox. Se não couber
 * tudo, primeiro aproxima o tamanho das maiores do das menores, depois encolhe
 * tudo; no limite, corta as menos repetidas (`escondidas`).
 */
export function montarLayout(palavras, medir = medirEstimado, geo = GEO) {
  const ordem = ordenarPalavras(palavras);
  if (!ordem.length) return { itens: [], escondidas: 0 };
  const maxT = ordem[0].total;
  const base = ordem.map((p) => ({
    chave: p.chave,
    texto: palavraExibida(p.palavra),
    total: p.total,
    faixa: faixaPara(p.total, maxT),
    tamBase: tamanhoPara(p.total, maxT),
  }));
  const tentativas = [];
  // Ordem do aperto: primeiro aproxima as grandes das pequenas, mas sem
  // apagar o destaque do topo (faixa >= 0.5); depois encolhe tudo; só no fim
  // achata o destaque de vez. Cortar palavra é o último recurso.
  for (let f = 1; f >= 0.5; f *= 0.9) tentativas.push({ faixa: f, geral: 1 });
  for (let g = 0.94; g >= 0.55; g *= 0.95) tentativas.push({ faixa: 0.5, geral: g });
  for (let g = 0.55; g >= 0.45; g *= 0.96) tentativas.push({ faixa: 0.3, geral: g });
  for (const aperto of tentativas) {
    const itens = empacotar(base, aperto, medir, geo);
    if (itens) return { itens, escondidas: 0 };
  }
  // Corta as menos repetidas: busca binária pelo maior número que cabe.
  const ultimo = tentativas[tentativas.length - 1];
  let lo = 0; let hi = base.length - 1; let melhor = [];
  while (lo <= hi) {
    const n = Math.floor((lo + hi) / 2);
    const itens = n > 0 ? empacotar(base.slice(0, n), ultimo, medir, geo) : [];
    if (itens) { melhor = itens; lo = n + 1; } else hi = n - 1;
  }
  return { itens: melhor, escondidas: base.length - melhor.length };
}
