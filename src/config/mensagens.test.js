import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  podeAcessarMensagens, destinatariosPermitidos, problemaDaMensagem, conversasRecebidas,
  conversasEnviadas, conversaCom, contarNaoLidas, situacaoEnviada, quandoCurto, rotuloDia,
  agruparPorDia, horaCurta, destinoDoLink, primeiroNome, tipoMensagem, TEXTO_MAX, EM_PILOTO,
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

const LISTA = [
  { id: 1, recebida: true, pessoa_id: 'a', criado_em: '2026-12-01T10:00:00Z', lida_em: null },
  { id: 2, recebida: false, pessoa_id: 'a', criado_em: '2026-12-01T11:00:00Z', lida_em: null },
  { id: 3, recebida: true, pessoa_id: 'c', criado_em: '2026-12-01T12:00:00Z', lida_em: '2026-12-01T12:30:00Z' },
  { id: 4, recebida: true, pessoa_id: 'a', criado_em: '2026-12-01T09:00:00Z', lida_em: null },
];

test('recebidas: uma linha por pessoa, a mais recente em cima, com as não lidas', () => {
  const r = conversasRecebidas(LISTA);
  assert.deepEqual(r.map((c) => c.pessoa_id), ['c', 'a']);
  const a = r.find((c) => c.pessoa_id === 'a');
  assert.equal(a.ultima.id, 1); // a enviada (id 2) não conta nas recebidas
  assert.equal(a.naoLidas, 2);
  assert.equal(a.total, 2);
  assert.equal(contarNaoLidas(LISTA), 2);
});

test('enviadas: só o que eu mandei', () => {
  const e = conversasEnviadas(LISTA);
  assert.deepEqual(e.map((c) => c.pessoa_id), ['a']);
  assert.equal(e[0].ultima.id, 2);
});

test('conversa: as duas direções, da mais antiga para a mais nova', () => {
  assert.deepEqual(conversaCom(LISTA, 'a').map((m) => m.id), [4, 1, 2]);
  assert.deepEqual(conversaCom(LISTA, 'z'), []);
});

test('link do sino leva à conversa da mensagem', () => {
  const p = (q) => new URLSearchParams(q);
  assert.equal(destinoDoLink(p('msg=3'), LISTA), '/mensagens/c?msg=3');
  assert.equal(destinoDoLink(p('aba=enviadas&msg=2'), LISTA), '/mensagens/a?msg=2');
  assert.equal(destinoDoLink(p('para=a'), LISTA), '/mensagens/a');
  assert.equal(destinoDoLink(p('msg=99'), LISTA), null);
  assert.equal(destinoDoLink(p(''), LISTA), null);
});

test('situação da enviada: agradecida > lida > enviada', () => {
  assert.equal(situacaoEnviada({}), 'enviada');
  assert.equal(situacaoEnviada({ lida_em: 'x' }), 'lida');
  assert.equal(situacaoEnviada({ lida_em: 'x', agradecida_em: 'y' }), 'agradecida');
});

test('datas: hora hoje, Ontem, dia da semana, data', () => {
  // Datas no fuso da máquina, para o teste não depender de onde roda.
  const agora = new Date(2026, 11, 2, 15, 0).getTime(); // quarta, 02/12/2026
  const em = (dia, h = 9, min = 5) => new Date(2026, 11, dia, h, min).toISOString();
  assert.equal(horaCurta(em(2)), '09:05');
  assert.equal(quandoCurto(em(2), agora), '09:05');
  assert.equal(quandoCurto(em(1), agora), 'Ontem');
  assert.equal(quandoCurto(new Date(2026, 10, 29, 8).toISOString(), agora), 'Domingo');
  assert.equal(quandoCurto(new Date(2026, 10, 20, 8).toISOString(), agora), '20/11/26');
  assert.equal(rotuloDia(em(2), agora), 'Hoje');
  assert.equal(rotuloDia(em(1, 23, 59), agora), 'Ontem');
  assert.equal(rotuloDia(new Date(2026, 10, 20).toISOString(), agora), '20/11/2026');
});

test('agruparPorDia junta mensagens seguidas do mesmo dia', () => {
  const agora = new Date(2026, 11, 2, 15, 0).getTime();
  const msgs = [
    { id: 1, criado_em: new Date(2026, 11, 1, 10).toISOString() },
    { id: 2, criado_em: new Date(2026, 11, 1, 18).toISOString() },
    { id: 3, criado_em: new Date(2026, 11, 2, 8).toISOString() },
  ];
  const b = agruparPorDia(msgs, agora);
  assert.deepEqual(b.map((x) => [x.dia, x.itens.map((m) => m.id)]), [['Ontem', [1, 2]], ['Hoje', [3]]]);
});

test('primeiroNome e tipoMensagem', () => {
  assert.equal(primeiroNome('MARIA DA SILVA'), 'Maria');
  assert.equal(primeiroNome(''), '');
  assert.equal(tipoMensagem('parabens').label, 'Parabéns');
  assert.equal(tipoMensagem('nada'), null);
});
