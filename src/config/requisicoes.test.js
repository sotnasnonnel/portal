import test from 'node:test';
import assert from 'node:assert/strict';
import { requisicoesDoUsuario, podeAbrirRequisicao, REQUISICOES } from './requisicoes.js';
import { usaAprovadorPadraoAjudaCusto } from './aprovacao.js';

test('gestor, coordenador e RH veem todas as requisições', () => {
  for (const perfil of ['gestor', 'coordenador', 'rh']) {
    assert.equal(requisicoesDoUsuario(perfil).length, REQUISICOES.length);
  }
});

test('os demais perfis só veem a Ajuda de Custo', () => {
  for (const perfil of ['usuario', 'admin', null, undefined]) {
    assert.deepEqual(requisicoesDoUsuario(perfil).map((r) => r.slug), ['ajuda-custo']);
  }
});

test('podeAbrirRequisicao segue o perfil, e slug inexistente passa (a tela volta ao hub)', () => {
  assert.equal(podeAbrirRequisicao('usuario', 'ajuda-custo'), true);
  assert.equal(podeAbrirRequisicao('usuario', 'desligamento'), false);
  assert.equal(podeAbrirRequisicao('gestor', 'desligamento'), true);
  assert.equal(podeAbrirRequisicao('usuario', 'nao-existe'), true);
});

test('Ajuda de Custo para si mesmo vai sempre ao superior direto, mesmo com fluxo', () => {
  assert.equal(usaAprovadorPadraoAjudaCusto({ solicitanteId: 'a', colaboradorId: 'a', temFluxo: true }), true);
});

test('Ajuda de Custo para outra pessoa usa o fluxo; sem fluxo, o superior direto', () => {
  assert.equal(usaAprovadorPadraoAjudaCusto({ solicitanteId: 'a', colaboradorId: 'b', temFluxo: true }), false);
  assert.equal(usaAprovadorPadraoAjudaCusto({ solicitanteId: 'a', colaboradorId: 'b', temFluxo: false }), true);
  // fluxo ainda não checado: não decide pelo padrão
  assert.equal(usaAprovadorPadraoAjudaCusto({ solicitanteId: 'a', colaboradorId: 'b', temFluxo: null }), false);
});
