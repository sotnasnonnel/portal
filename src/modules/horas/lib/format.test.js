import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semanasUteis, semanaUtil } from './format.js';

// 11/12/2026, sexta-feira.
const agora = new Date(2026, 11, 11, 15, 0).getTime();
const semanas = semanasUteis(agora);

test('semanasUteis começa na semana atual, de segunda a sexta', () => {
  assert.deepEqual(semanas[0], {
    value: '2026-12-07|2026-12-11',
    label: 'Semana 50 · 07/12 a 11/12',
    ano: 2026,
  });
});

test('semanasUteis numera pela semana ISO (29/12/2025 abre a semana 01 de 2026)', () => {
  const s = semanas.find((x) => x.value.startsWith('2025-12-29'));
  assert.equal(s.label, 'Semana 01 · 29/12 a 02/01');
  assert.equal(s.ano, 2026);
});

test('semanasUteis cobre o ano corrente e o anterior, e para aí', () => {
  assert.equal(semanas.at(-1).ano, 2025);
  assert.ok(semanas.at(-1).label.startsWith('Semana 01'));
  assert.ok(semanas.every((s) => s.ano >= 2025));
});

test('semanaUtil devolve a semana do dia, e o fim de semana fica na semana da segunda anterior', () => {
  assert.deepEqual(semanaUtil(new Date(2026, 11, 9, 10).getTime()), semanas[0]);
  assert.equal(semanaUtil(new Date(2026, 11, 13, 10).getTime()).label, 'Semana 50 · 07/12 a 11/12');
});
