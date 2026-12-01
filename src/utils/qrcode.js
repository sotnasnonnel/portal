// Gerador de QR Code (ISO/IEC 18004), modo byte, versões 1 a 10.
//
// Escrito aqui em vez de uma dependência: o portal só precisa de um QR para
// um link curto (a Montanha de Palavras), e o pacote que resolveria isso foi
// barrado na instalação. O desenho segue o algoritmo de referência do Project
// Nayuki (MIT): codifica, soma Reed-Solomon, intercala os blocos, desenha os
// padrões fixos, posiciona os dados em zigue-zague e escolhe a máscara de menor
// penalidade. Testes em qrcode.test.js conferem as tabelas e os vetores da norma.

// Níveis de correção. `bits` é o que vai no campo de formato (L=01, M=00, Q=11, H=10).
export const NIVEIS = {
  L: { ordem: 0, bits: 1 },
  M: { ordem: 1, bits: 0 },
  Q: { ordem: 2, bits: 3 },
  H: { ordem: 3, bits: 2 },
};

// Índice = versão (0 não existe). Só até a 10: um link do portal cabe folgado.
const ECC_POR_BLOCO = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
];
const BLOCOS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
];
export const VERSAO_MAXIMA = 10;

/** Módulos que sobram para dados+correção depois dos padrões fixos. */
export function modulosDeDados(versao) {
  let r = (16 * versao + 128) * versao + 64;
  if (versao >= 2) {
    const nAlin = Math.floor(versao / 7) + 2;
    r -= (25 * nAlin - 10) * nAlin - 55;
    if (versao >= 7) r -= 36;
  }
  return r;
}

/** Quantos bytes de DADOS (sem a correção) cabem na versão/nível. */
export function capacidadeDados(versao, nivel) {
  const o = NIVEIS[nivel].ordem;
  return Math.floor(modulosDeDados(versao) / 8) - ECC_POR_BLOCO[o][versao] * BLOCOS[o][versao];
}

// ---- Reed-Solomon em GF(256), polinômio 0x11D --------------------------------
function mult(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

export function divisorRS(grau) {
  const r = new Array(grau).fill(0);
  r[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i += 1) {
    for (let j = 0; j < r.length; j += 1) {
      r[j] = mult(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = mult(raiz, 0x02);
  }
  return r;
}

export function restoRS(dados, divisor) {
  const r = divisor.map(() => 0);
  for (const b of dados) {
    const fator = b ^ r.shift();
    r.push(0);
    divisor.forEach((c, i) => { r[i] ^= mult(c, fator); });
  }
  return r;
}

// ---- Campos de formato e versão ----------------------------------------------
/** Os 15 bits de formato (nível + máscara), já com BCH e a máscara 0x5412. */
export function bitsDeFormato(nivel, mascara) {
  const dado = (NIVEIS[nivel].bits << 3) | mascara;
  let resto = dado;
  for (let i = 0; i < 10; i += 1) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
  return ((dado << 10) | resto) ^ 0x5412;
}

/** Os 18 bits de versão (só existem da 7 em diante). */
export function bitsDeVersao(versao) {
  let resto = versao;
  for (let i = 0; i < 12; i += 1) resto = (resto << 1) ^ ((resto >>> 11) * 0x1f25);
  return (versao << 12) | resto;
}

export function posicoesAlinhamento(versao) {
  if (versao === 1) return [];
  const n = Math.floor(versao / 7) + 2;
  const passo = Math.ceil((versao * 4 + 4) / (n * 2 - 2)) * 2;
  const tamanho = versao * 4 + 17;
  const r = [6];
  for (let pos = tamanho - 7; r.length < n; pos -= passo) r.splice(1, 0, pos);
  return r;
}

const bit = (x, i) => ((x >>> i) & 1) !== 0;

const MASCARAS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function utf8(texto) {
  return Array.from(new TextEncoder().encode(texto));
}

/** Codewords de dados (modo byte + contagem + bytes + terminador + preenchimento). */
function codificar(bytes, versao, nivel) {
  const bits = [];
  const poe = (valor, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((valor >>> i) & 1); };
  poe(0b0100, 4);
  poe(bytes.length, versao <= 9 ? 8 : 16);
  bytes.forEach((b) => poe(b, 8));
  const capBits = capacidadeDados(versao, nivel) * 8;
  poe(0, Math.min(4, capBits - bits.length));
  poe(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) poe(pad, 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    out.push(b);
  }
  return out;
}

function intercalar(dados, versao, nivel) {
  const o = NIVEIS[nivel].ordem;
  const nBlocos = BLOCOS[o][versao];
  const eccLen = ECC_POR_BLOCO[o][versao];
  const brutos = Math.floor(modulosDeDados(versao) / 8);
  const nCurtos = nBlocos - (brutos % nBlocos);
  const lenCurto = Math.floor(brutos / nBlocos);
  const div = divisorRS(eccLen);
  const blocos = [];
  for (let i = 0, k = 0; i < nBlocos; i += 1) {
    const d = dados.slice(k, k + lenCurto - eccLen + (i < nCurtos ? 0 : 1));
    k += d.length;
    const ecc = restoRS(d, div);
    if (i < nCurtos) d.push(0);
    blocos.push(d.concat(ecc));
  }
  const r = [];
  for (let i = 0; i < blocos[0].length; i += 1) {
    blocos.forEach((b, j) => {
      if (i !== lenCurto - eccLen || j >= nCurtos) r.push(b[i]);
    });
  }
  return r;
}

function penalidade(m) {
  const n = m.length;
  let p = 0;
  const linha = (get) => {
    for (let a = 0; a < n; a += 1) {
      let corrida = 1;
      for (let b = 1; b <= n; b += 1) {
        if (b < n && get(a, b) === get(a, b - 1)) { corrida += 1; continue; }
        if (corrida >= 5) p += 3 + (corrida - 5);
        corrida = 1;
      }
      // Parecido com o padrão de localização (1:1:3:1:1 com 4 claros ao lado).
      for (let b = 0; b + 11 <= n; b += 1) {
        const s = [];
        for (let k = 0; k < 11; k += 1) s.push(get(a, b + k) ? 1 : 0);
        const t = s.join('');
        if (t === '10111010000' || t === '00001011101') p += 40;
      }
    }
  };
  linha((y, x) => m[y][x]);
  linha((x, y) => m[y][x]);
  for (let y = 0; y < n - 1; y += 1) {
    for (let x = 0; x < n - 1; x += 1) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
  }
  let escuros = 0;
  m.forEach((l) => l.forEach((c) => { if (c) escuros += 1; }));
  const total = n * n;
  const k = Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1;
  return p + Math.max(0, k) * 10;
}

/**
 * Matriz do QR (array de linhas de boolean, true = escuro) para o texto.
 * Escolhe a menor versão que cabe no nível pedido. Sem zona de silêncio: quem
 * desenha deixa a margem.
 */
export function gerarQr(texto, nivel = 'M') {
  const bytes = utf8(texto);
  let versao = 1;
  // 12 bits de cabeçalho até a versão 9 (modo + contagem de 8 bits), 20 na 10.
  while (versao <= VERSAO_MAXIMA
    && capacidadeDados(versao, nivel) * 8 < 4 + (versao <= 9 ? 8 : 16) + bytes.length * 8) versao += 1;
  if (versao > VERSAO_MAXIMA) throw new Error('Texto longo demais para o QR.');

  const n = versao * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fixo = Array.from({ length: n }, () => new Array(n).fill(false));
  const poe = (x, y, escuro) => { m[y][x] = escuro; fixo[y][x] = true; };

  for (let i = 0; i < n; i += 1) { poe(6, i, i % 2 === 0); poe(i, 6, i % 2 === 0); }
  const localizador = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx; const y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) poe(x, y, d !== 2 && d !== 4);
      }
    }
  };
  localizador(3, 3); localizador(n - 4, 3); localizador(3, n - 4);
  const alin = posicoesAlinhamento(versao);
  alin.forEach((ay, i) => alin.forEach((ax, j) => {
    const canto = (i === 0 && j === 0) || (i === 0 && j === alin.length - 1) || (i === alin.length - 1 && j === 0);
    if (canto) return;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) poe(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }));

  const formato = (mascara) => {
    const b = bitsDeFormato(nivel, mascara);
    for (let i = 0; i <= 5; i += 1) poe(8, i, bit(b, i));
    poe(8, 7, bit(b, 6));
    poe(8, 8, bit(b, 7));
    poe(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i += 1) poe(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i += 1) poe(n - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i += 1) poe(8, n - 15 + i, bit(b, i));
    poe(8, n - 8, true);
  };
  formato(0);
  if (versao >= 7) {
    const b = bitsDeVersao(versao);
    for (let i = 0; i < 18; i += 1) {
      const a = n - 11 + (i % 3); const c = Math.floor(i / 3);
      poe(a, c, bit(b, i)); poe(c, a, bit(b, i));
    }
  }

  const palavras = intercalar(codificar(bytes, versao, nivel), versao, nivel);
  let i = 0;
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    if (dir === 6) dir = 5;
    for (let v = 0; v < n; v += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = dir - j;
        const subindo = ((dir + 1) & 2) === 0;
        const y = subindo ? n - 1 - v : v;
        if (!fixo[y][x] && i < palavras.length * 8) {
          m[y][x] = bit(palavras[i >>> 3], 7 - (i & 7));
          i += 1;
        }
      }
    }
  }

  const aplicar = (k) => {
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) if (!fixo[y][x] && MASCARAS[k](x, y)) m[y][x] = !m[y][x];
    }
  };
  let melhor = 0; let menor = Infinity;
  for (let k = 0; k < 8; k += 1) {
    aplicar(k); formato(k);
    const p = penalidade(m);
    if (p < menor) { menor = p; melhor = k; }
    aplicar(k);
  }
  aplicar(melhor); formato(melhor);
  return m;
}

/** Caminho SVG (um quadrado por módulo escuro), com `margem` módulos de silêncio. */
export function caminhoQr(matriz, margem = 0) {
  let d = '';
  matriz.forEach((linha, y) => linha.forEach((c, x) => {
    if (c) d += `M${x + margem} ${y + margem}h1v1h-1z`;
  }));
  return d;
}
