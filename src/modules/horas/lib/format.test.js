import test from 'node:test';
import assert from 'node:assert/strict';
import {
  anoDoPeriodo, anosParaFiltro, intervaloTs, periodoDoAno, periodoInicial, periodoPadrao,
  semanasUteis, semanaUtil,
} from './format.js';

// ---- Semanas úteis -------------------------------------------------------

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

// ---- Filtro por ano ------------------------------------------------------

// 10/06/2026, hora local. Fixo para o teste não mudar de resultado amanhã.
const AGORA = new Date(2026, 5, 10, 15, 30).getTime();

test('periodoDoAno cobre o ano inteiro', () => {
  assert.deepEqual(periodoDoAno('2024', AGORA), { de: '2024-01-01', ate: '2024-12-31' });
  assert.deepEqual(periodoDoAno(2022, AGORA), { de: '2022-01-01', ate: '2022-12-31' });
});

test('o ano corrente para em hoje, não promete dezembro', () => {
  assert.deepEqual(periodoDoAno('2026', AGORA), { de: '2026-01-01', ate: '2026-06-10' });
});

test('anoDoPeriodo reconhece o ano inteiro e rejeita pedaço de ano', () => {
  assert.equal(anoDoPeriodo({ de: '2024-01-01', ate: '2024-12-31' }, AGORA), '2024');
  assert.equal(anoDoPeriodo({ de: '2026-01-01', ate: '2026-06-10' }, AGORA), '2026');
  // Um pedaço do ano é período personalizado, não "2024".
  assert.equal(anoDoPeriodo({ de: '2024-01-01', ate: '2024-06-30' }, AGORA), '');
  assert.equal(anoDoPeriodo({ de: '2024-03-01', ate: '2024-12-31' }, AGORA), '');
});

test('anoDoPeriodo devolve vazio para range ausente ou malformado', () => {
  assert.equal(anoDoPeriodo(null, AGORA), '');
  assert.equal(anoDoPeriodo({}, AGORA), '');
  assert.equal(anoDoPeriodo({ de: '', ate: '' }, AGORA), '');
  assert.equal(anoDoPeriodo({ de: 'abcd-01-01', ate: 'abcd-12-31' }, AGORA), '');
});

test('o período padrão de 30 dias não é reconhecido como ano', () => {
  assert.equal(anoDoPeriodo(periodoPadrao(30, AGORA), AGORA), '');
});

test('anosParaFiltro traz o corrente e os quatro anteriores, do mais novo', () => {
  assert.deepEqual(anosParaFiltro(AGORA), ['2026', '2025', '2024', '2023', '2022']);
});

test('as telas abrem no ano corrente, e o seletor já mostra o ano', () => {
  assert.deepEqual(periodoInicial(AGORA), { de: '2026-01-01', ate: '2026-06-10' });
  // Importa que o seletor reconheça o padrão: senão ele abriria em "Período"
  // mesmo mostrando o ano inteiro.
  assert.equal(anoDoPeriodo(periodoInicial(AGORA), AGORA), '2026');
});

test('o ano escolhido vira intervalo fechado no dia 31', () => {
  const { sinceTs, ateTs } = intervaloTs(periodoDoAno('2024', AGORA));
  assert.equal(new Date(sinceTs).getFullYear(), 2024);
  // ateTs é exclusivo e cai na virada para 01/01 do ano seguinte.
  assert.equal(new Date(ateTs).getFullYear(), 2025);
  assert.equal(new Date(ateTs).getMonth(), 0);
  assert.equal(new Date(ateTs).getDate(), 1);
});
