import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  podeAcessarMensagens, destinatariosPermitidos, problemaDaMensagem, separarCaixas,
  contarNaoLidas, situacaoEnviada, quandoFoi, primeiroNome, tipoMensagem, TEXTO_MAX, EM_PILOTO,
} from './mensagens.js';

test('piloto: só Lennon e Marcus entram, sem depender de maiúscula', () => {
  if (!EM_PILOTO) return;
  assert.equal(podeAcessarMensagens({ email: 'Lennon.Santos@phdengenharia.eng.br' }), true);
  assert.equal(podeAcessarMensagens({ email: 'marcus.guimaraes@phdengenharia.eng.br' }), true);
  assert.equal(podeAcessarMensagens({ email: 'outra.pessoa@phdengenharia.eng.br' }), false);
  assert.equal(podeAcessarMensagens(null), false);
});

const DIR = [
  { id: 'a', nome: 'LENNON SANTOS', email: 'lennon.santos@phdengenharia.eng.br' },
  { id: 'b', nome: 'MARCUS GUIMARAES', email: 'marcus.guimaraes@phdengenharia.eng.br' },
  { id: 'c', nome: 'ANA', email: 'ana@phdengenharia.eng.br' },
];

test('destinatários: nunca a própria pessoa; no piloto, só quem está nele', () => {
  const piloto = destinatariosPermitidos(DIR, 'b', { piloto: true });
  assert.deepEqual(piloto.map((p) => p.id), ['a']);
  const aberto = destinatariosPermitidos(DIR, 'b', { piloto: false });
  assert.deepEqual(aberto.map((p) => p.id), ['a', 'c']);
});

test('problemaDaMensagem aponta o que falta', () => {
  assert.match(problemaDaMensagem({ texto: 'oi' }), /para quem/);
  assert.match(problemaDaMensagem({ paraId: 'a', texto: '   ' }), /Escreva/);
  assert.match(problemaDaMensagem({ paraId: 'a', texto: 'x'.repeat(TEXTO_MAX + 1) }), /passa/);
  assert.match(problemaDaMensagem({ paraId: 'a', texto: 'oi', tipo: 'xingamento' }), /inválido/);
  assert.equal(problemaDaMensagem({ paraId: 'a', texto: 'Obrigado!', tipo: 'agradecimento' }), '');
  assert.equal(problemaDaMensagem({ paraId: 'a', texto: 'Obrigado!' }), '');
});

test('separa caixas, mais nova primeiro, e conta só recebidas não lidas', () => {
  const lista = [
    { id: 1, recebida: true, criado_em: '2026-12-01T10:00:00Z', lida_em: null },
    { id: 2, recebida: false, criado_em: '2026-12-01T11:00:00Z', lida_em: null },
    { id: 3, recebida: true, criado_em: '2026-12-01T12:00:00Z', lida_em: '2026-12-01T12:30:00Z' },
  ];
  const { recebidas, enviadas } = separarCaixas(lista);
  assert.deepEqual(recebidas.map((m) => m.id), [3, 1]);
  assert.deepEqual(enviadas.map((m) => m.id), [2]);
  assert.equal(contarNaoLidas(lista), 1);
});

test('situação da enviada: agradecida > lida > enviada', () => {
  assert.equal(situacaoEnviada({}), 'enviada');
  assert.equal(situacaoEnviada({ lida_em: 'x' }), 'lida');
  assert.equal(situacaoEnviada({ lida_em: 'x', agradecida_em: 'y' }), 'agradecida');
});

test('quandoFoi e primeiroNome', () => {
  const agora = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(quandoFoi('2026-12-01T11:59:40Z', agora), 'agora');
  assert.equal(quandoFoi('2026-12-01T11:30:00Z', agora), 'há 30 min');
  assert.equal(quandoFoi('2026-11-30T11:00:00Z', agora), 'ontem');
  assert.equal(primeiroNome('MARIA DA SILVA'), 'Maria');
  assert.equal(primeiroNome(''), '');
  assert.equal(tipoMensagem('parabens').label, 'Parabéns');
  assert.equal(tipoMensagem('nada'), null);
});
