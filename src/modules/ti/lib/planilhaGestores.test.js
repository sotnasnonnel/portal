import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLUNAS_GESTORES, EXECUTIVOS, idsParaCadeia, linhasPorGestor,
} from './planilhaGestores.js';

const [LEO, BRUNO] = [...EXECUTIVOS];
const pessoas = [
  { id: 'ana', nome: 'ANA MARIA SOUZA', email: 'ana@phd.com.br' },
  { id: 'paulo', nome: 'PAULO CEZAR DE PAIVA NETO', email: 'paulo@phd.com.br' },
  { id: 'joao', nome: 'JOÃO PEDRO LIMA', email: 'joao@phd.com.br' },
  { id: BRUNO, nome: 'BRUNO ALBERTO AZEVEDO', email: 'bruno@phd.com.br' },
  { id: 'rita', nome: 'RITA FORA DO ORGANOGRAMA', email: 'rita@phd.com.br' },
  { id: 'dani', nome: 'DANIELA SEBRIAN', email: 'dani@phd.com.br' },
];
const organograma = [
  { nome: 'Ana Souza', nome_completo: 'ANA MARIA SOUZA', gerente: 'Paulo Paiva' },
  // No organograma o Paulo é gerente de si mesmo; o executivo vem do portal.
  { nome: 'Paulo Paiva', nome_completo: 'PAULO CEZAR DE PAIVA NETO', gerente: 'Paulo Paiva' },
  { nome: 'João Lima', nome_completo: 'JOAO PEDRO LIMA', gerente: 'Bruno Azevedo' },
  { nome: 'Bruno Azevedo', nome_completo: 'BRUNO ALBERTO AZEVEDO', gerente: 'Bruno Azevedo' },
];
const cadeias = new Map([
  ['paulo', [{ nivel: 1, id: LEO, nome: 'LEONARDO AUGUSTO OLIVEIRA DRUMOND', funcao: 'GERENTE EXECUTIVO' }]],
  ['rita', [
    { nivel: 1, id: 'coord', nome: 'COORD', funcao: 'COORDENADOR' },
    { nivel: 2, id: 'dani', nome: 'DANIELA SEBRIAN', funcao: 'GERENTE FINANCEIRO' },
    { nivel: 3, id: 'ceo', nome: 'CEO', funcao: 'CEO' },
  ]],
]);
const ativo = (responsavel, extra) => ({ numero_serie: 'S', tipo: 'Notebook', responsavel, ...extra });
const linha = (resp, extra) => linhasPorGestor([ativo(resp, extra)], pessoas, organograma, cadeias)[0];

test('gerente PHD do organograma; executivo subindo o portal a partir dele', () => {
  const l = linha('Ana@PHD.com.br', { modelo: 'Dell 5440', valor_mensal: '189.90' });
  assert.equal(l.length, COLUNAS_GESTORES.length);
  assert.deepEqual(l, ['S', 'Notebook — Dell 5440', 'ANA MARIA SOUZA', 'ana@phd.com.br',
    'LEONARDO AUGUSTO OLIVEIRA DRUMOND', 'PAULO CEZAR DE PAIVA NETO', 189.9]);
});

test('gerente que já é executivo: o mesmo nas duas colunas (nome casa sem acento)', () => {
  const l = linha('joao@phd.com.br');
  assert.equal(l[4], 'BRUNO ALBERTO AZEVEDO');
  assert.equal(l[5], 'BRUNO ALBERTO AZEVEDO');
});

test('fora do organograma: gerente pelo portal; sem executivo na cadeia, vazio', () => {
  const l = linha('rita@phd.com.br');
  assert.equal(l[5], 'DANIELA SEBRIAN');
  assert.equal(l[4], '');
});

test('só pede a cadeia de quem precisa (não a dos executivos)', () => {
  const ids = idsParaCadeia(['ana@phd.com.br', 'joao@phd.com.br', 'rita@phd.com.br'].map((e) => ativo(e)), pessoas, organograma);
  assert.deepEqual(ids.sort(), ['paulo', 'rita']);
});

test('sem responsável e sem valor: células vazias', () => {
  const [l] = linhasPorGestor([{ numero_serie: 'X', tipo: 'Monitor' }], pessoas, organograma, cadeias);
  assert.deepEqual(l, ['X', 'Monitor', '', '', '', '', null]);
});

test('responsável fora do cadastro: só o e-mail', () => {
  const l = linha('fora@x.com');
  assert.deepEqual(l.slice(2, 6), ['', 'fora@x.com', '', '']);
});
