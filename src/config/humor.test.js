import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resumoPeriodo, diaComDistribuicao, veResumoHumor, veRespostasHumor, filtrarRespostas, humorPorValor,
  alertaRh, semTratativa,
} from './humor.js';

const dia = (total, [a, b, c, d, e]) => ({
  total, muito_mal: a, triste: b, ok: c, feliz: d, muito_feliz: e,
});

test('dia com poucas respostas vem sem distribuição', () => {
  assert.equal(diaComDistribuicao(dia(2, [null, null, null, null, null])), false);
  assert.equal(diaComDistribuicao(dia(3, [0, 1, 1, 1, 0])), true);
});

test('resumo soma só os dias com distribuição, mas conta todas as respostas', () => {
  const r = resumoPeriodo([
    dia(4, [0, 1, 1, 1, 1]),            // soma 2+3+4+5 = 14
    dia(2, [null, null, null, null, null]), // escondido
  ]);
  assert.equal(r.respostas, 6);
  assert.equal(r.contados, 4);
  assert.equal(r.media, 3.5);
  assert.equal(r.pctBem, 50);
  assert.equal(r.pctMal, 25);
});

test('sem nada contável, média e porcentagens são nulas — nunca zero', () => {
  const r = resumoPeriodo([dia(1, [null, null, null, null, null])]);
  assert.equal(r.media, null);
  assert.equal(r.pctBem, null);
  assert.equal(r.respostas, 1);
});

test('só gestão e RH veem o resumo', () => {
  assert.equal(veResumoHumor({ perfil: 'gestor' }), true);
  assert.equal(veResumoHumor({ perfil: 'usuario' }), false);
  assert.equal(veResumoHumor({ perfil: 'usuario', rhDp: true }), true);
  // Leitor sem perfil de gestão (ve_ausencia_humor): sem isso a tela o devolvia para a Home.
  assert.equal(veResumoHumor({ perfil: null, veAusenciaHumor: true }), true);
  assert.equal(humorPorValor(3).rotulo, 'Ok');
});

// O gestor vê o resumo, mas a resposta por pessoa é só do RH.
test('resposta por pessoa é só do RH — gestor fica nos números', () => {
  assert.equal(veRespostasHumor({ perfil: 'gestor' }), false);
  assert.equal(veRespostasHumor({ perfil: 'coordenador' }), false);
  assert.equal(veRespostasHumor({ perfil: 'usuario', rhDp: true }), true);
  assert.equal(veRespostasHumor({ perfil: 'admin' }), true);
});

test('filtro da lista por pessoa ignora acento e caixa, e separa quem comentou', () => {
  const lista = [
    { nome: 'JOÃO SILVA', comentario: 'dia puxado' },
    { nome: 'Maria Souza', comentario: null },
  ];
  assert.deepEqual(filtrarRespostas(lista, { busca: 'joao' }).map((r) => r.nome), ['JOÃO SILVA']);
  assert.deepEqual(filtrarRespostas(lista, { soComentario: true }).map((r) => r.nome), ['JOÃO SILVA']);
  assert.equal(filtrarRespostas(lista, { busca: 'souza', soComentario: true }).length, 0);
  assert.equal(filtrarRespostas(lista).length, 2);
});

test('filtro do gráfico: dia e humor', () => {
  const lista = [
    { dia: '2026-10-15', nome: 'ANA', humor: 4 },
    { dia: '2026-10-15', nome: 'BIA', humor: 2 },
    { dia: '2026-10-16', nome: 'CAIO', humor: 4 },
  ];
  assert.deepEqual(filtrarRespostas(lista, { dia: '2026-10-15' }).map((r) => r.nome), ['ANA', 'BIA']);
  assert.deepEqual(filtrarRespostas(lista, { humor: 4 }).map((r) => r.nome), ['ANA', 'CAIO']);
  assert.deepEqual(filtrarRespostas(lista, { dia: '2026-10-15', humor: 4 }).map((r) => r.nome), ['ANA']);
});

// Pedido do RH (11/12/2026): só "Muito mal" e "Triste" disparam o e-mail.
test('alerta ao RH só em Muito mal e Triste', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(alertaRh), [true, true, false, false, false]);
  assert.equal(alertaRh('2'), true);
  assert.equal(alertaRh(null), false);
  assert.equal(alertaRh(0), false);
});

test('"sem tratativa" é Muito mal/Triste sem Comentário RH', () => {
  assert.equal(semTratativa({ humor: 1, comentario_rh: null }), true);
  assert.equal(semTratativa({ humor: 2, comentario_rh: '' }), true);
  assert.equal(semTratativa({ humor: 2, comentario_rh: 'Liguei para ela' }), false);
  assert.equal(semTratativa({ humor: 3, comentario_rh: null }), false);
});

test('filtro "sem tratativa" combina com os outros', () => {
  const lista = [
    { dia: '2026-12-10', nome: 'Ana', humor: 1, comentario: 'x', comentario_rh: null },
    { dia: '2026-12-10', nome: 'Bia', humor: 2, comentario: '', comentario_rh: 'Tratado' },
    { dia: '2026-12-09', nome: 'Caio', humor: 2, comentario: '', comentario_rh: null },
    { dia: '2026-12-10', nome: 'Duda', humor: 4, comentario: '', comentario_rh: null },
  ];
  const nomes = (f) => filtrarRespostas(lista, f).map((r) => r.nome);
  assert.deepEqual(nomes({ soSemTratativa: true }), ['Ana', 'Caio']);
  assert.deepEqual(nomes({ soSemTratativa: true, dia: '2026-12-10' }), ['Ana']);
  assert.deepEqual(nomes({ soSemTratativa: true, soComentario: true }), ['Ana']);
  assert.equal(nomes({}).length, 4);
});
