import test from 'node:test';
import assert from 'node:assert/strict';
import { mesmaPessoa, obraDaPessoa } from './obraDaPessoa.js';

// Nomes como o organograma guarda (abreviados) e como o cadastro do DP guarda.
const aloc = (nome, obra, percentual = 100) => ({ nome, obra, percentual });

test('nome abreviado do organograma casa com o nome do cadastro', () => {
  assert.ok(mesmaPessoa('ADAILTON ANDRADE', 'ADAILTON LUCAS GALINDO DE ANDRADE'));
  assert.ok(mesmaPessoa('ALDO SANTOS', 'ALDO WERLE DOS SANTOS'));
  assert.ok(mesmaPessoa('ALINNE DE SOUZA', 'ALINNE DE SOUZA OLIVEIRA'));
  assert.ok(mesmaPessoa('ANA CLAUDIA', 'ANA CLAUDIA RODRIGUES DA COSTA'));
});

test('acento e caixa não atrapalham', () => {
  assert.ok(mesmaPessoa('Bruno Souza', 'BRUNO JOSÉ DE SOUZA'));
  assert.ok(mesmaPessoa('DÁRIO TANDO', 'DARIO ADERITO CAMBA TANDO'));
});

test('pessoa diferente não casa', () => {
  assert.ok(!mesmaPessoa('ALEXANDRE MOREIRA', 'ALESSANDRO PEREIRA MOREIRA'));
  assert.ok(!mesmaPessoa('ANDRE GOMES', 'ANDRE LUIZ COSTA GUIMARAES'));
  assert.ok(!mesmaPessoa('', 'ANDRE GOMES'));
  assert.ok(!mesmaPessoa('ANDRE GOMES', ''));
});

test('uma alocação: sugere a obra', () => {
  const alocacoes = [aloc('ANA CLAUDIA', 'APER-CT01-CONS'), aloc('ANDRE GOMES', 'VALE-CT02')];
  assert.equal(obraDaPessoa(alocacoes, 'ANA CLAUDIA RODRIGUES DA COSTA'), 'APER-CT01-CONS');
});

test('linhas repetidas na mesma obra ainda sugerem', () => {
  const alocacoes = [aloc('ANA CLAUDIA', 'APER-CT01-CONS', 50), aloc('ANA CLAUDIA', 'APER-CT01-CONS', 50)];
  assert.equal(obraDaPessoa(alocacoes, 'ANA CLAUDIA RODRIGUES DA COSTA'), 'APER-CT01-CONS');
});

test('rateio entre obras não sugere nada', () => {
  const alocacoes = [aloc('ANA CLAUDIA', 'APER-CT01-CONS', 60), aloc('ANA CLAUDIA', 'VALE-CT02', 40)];
  assert.equal(obraDaPessoa(alocacoes, 'ANA CLAUDIA RODRIGUES DA COSTA'), '');
});

test('homônimo no organograma não sugere nada', () => {
  const alocacoes = [aloc('ANA CLAUDIA', 'APER-CT01-CONS'), aloc('ANA CLAUDIA RODRIGUES', 'VALE-CT02')];
  assert.equal(obraDaPessoa(alocacoes, 'ANA CLAUDIA RODRIGUES DA COSTA'), '');
});

test('fora do organograma não sugere nada', () => {
  assert.equal(obraDaPessoa([aloc('ANDRE GOMES', 'VALE-CT02')], 'ANA CLAUDIA RODRIGUES DA COSTA'), '');
  assert.equal(obraDaPessoa([], 'ANA CLAUDIA RODRIGUES DA COSTA'), '');
  assert.equal(obraDaPessoa(null, ''), '');
});
