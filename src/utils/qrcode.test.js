import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capacidadeDados, divisorRS, restoRS, bitsDeFormato, bitsDeVersao, posicoesAlinhamento, gerarQr,
} from './qrcode.js';

test('capacidade de dados bate com a tabela da norma (L e M, versões 1 a 10)', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => capacidadeDados(v, 'L')),
    [19, 34, 55, 80, 108, 136, 156, 194, 232, 274],
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => capacidadeDados(v, 'M')),
    [16, 28, 44, 64, 86, 108, 124, 154, 182, 216],
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((v) => capacidadeDados(v, 'Q')),
    [13, 22, 34, 48, 62],
  );
});

test('Reed-Solomon: vetor "HELLO WORLD" 1-M', () => {
  const dados = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepEqual(restoRS(dados, divisorRS(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('bits de formato e de versão', () => {
  assert.equal(bitsDeFormato('L', 4).toString(2).padStart(15, '0'), '110011000101111');
  assert.equal(bitsDeFormato('M', 0).toString(2).padStart(15, '0'), '101010000010010');
  assert.equal(bitsDeVersao(7).toString(2).padStart(18, '0'), '000111110010010100');
});

test('posições dos padrões de alinhamento', () => {
  assert.deepEqual(posicoesAlinhamento(1), []);
  assert.deepEqual(posicoesAlinhamento(2), [6, 18]);
  assert.deepEqual(posicoesAlinhamento(7), [6, 22, 38]);
  assert.deepEqual(posicoesAlinhamento(10), [6, 28, 50]);
});

test('matriz tem localizadores, faixa de sincronismo e o módulo escuro fixo', () => {
  const m = gerarQr('https://portal.phdengenharia.tech/#/montanha/enviar');
  const n = m.length;
  assert.equal((n - 17) % 4, 0);
  // Link de ~50 caracteres cabe na versão 4 (33x33) no nível M.
  assert.equal(n, 33);
  const localizador = (x0, y0) => {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        assert.equal(m[y0 + y][x0 + x], d !== 2, `localizador em ${x0},${y0}`);
      }
    }
  };
  localizador(0, 0); localizador(n - 7, 0); localizador(0, n - 7);
  for (let i = 8; i < n - 8; i += 1) {
    assert.equal(m[6][i], i % 2 === 0);
    assert.equal(m[i][6], i % 2 === 0);
  }
  assert.equal(m[n - 8][8], true);
});

test('as duas cópias do formato concordam', () => {
  const m = gerarQr('Montanha');
  const n = m.length;
  const a = []; const b = [];
  for (let i = 0; i <= 5; i += 1) a.push(m[i][8]);
  a.push(m[7][8], m[8][8], m[8][7]);
  for (let i = 9; i < 15; i += 1) a.push(m[8][14 - i]);
  for (let i = 0; i < 8; i += 1) b.push(m[8][n - 1 - i]);
  for (let i = 8; i < 15; i += 1) b.push(m[n - 15 + i][8]);
  assert.deepEqual(a, b);
});
