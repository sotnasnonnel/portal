import test from 'node:test';
import assert from 'node:assert/strict';
import { filtrarPorPeriodo, opcoesDePeriodo, rotuloMes } from './periodo.js';

const itens = [
  { id: 1, em: '2026-12-01' },
  { id: 2, em: new Date(2026, 10, 30, 23, 30).toISOString() }, // 30/11 à noite, hora local
  { id: 3, em: new Date(2025, 11, 15).toISOString() },
  { id: 4, em: null },
];
const ids = (periodo) => filtrarPorPeriodo(itens, periodo, 'em').map((i) => i.id);

test('sem período, tudo passa, inclusive o que não tem data', () => {
  assert.deepEqual(ids(''), [1, 2, 3, 4]);
});

test('um mês, com a virada no dia local, e o ano todo', () => {
  assert.deepEqual(ids('2026-12'), [1]);
  assert.deepEqual(ids('2026-11'), [2]);
  assert.deepEqual(ids('2026'), [1, 2]);
});

test('opções saem dos dados, e o mês atual aparece mesmo vazio', () => {
  assert.deepEqual(opcoesDePeriodo(itens, 'em', '2027-01'), [
    { ano: '2027', meses: ['2027-01'] },
    { ano: '2026', meses: ['2026-12', '2026-11'] },
    { ano: '2025', meses: ['2025-12'] },
  ]);
  assert.equal(rotuloMes('2026-12'), 'Dezembro de 2026');
});
