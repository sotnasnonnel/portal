import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acharObra, agruparPorCliente, clientesAPreencher, eCorporativo, mapearObra,
  normalizarCodigoObra, ordenarObras, rotuloObra,
} from './obras.js';

const obra = (cod_phd, cod_ct, cliente) => mapearObra({ cod_phd, cod_ct, cliente });

const LISTA = [
  obra('ADMB-CT16-PORT', 'ADMB-CT16', 'ADM DO BRASIL'),
  obra('APER-CT01-CONS', 'APER-CT01', 'APERAM'),
  // Mesmo contrato, dois produtos: o cod_ct não distingue os dois.
  obra('GERD-CT14-PIND', 'GERD-CT14', 'GERDAU'),
  obra('GERD-CT14-GERE', 'GERD-CT14', 'GERDAU'),
  obra('CORP>ADM', 'CORP>ADM', null),
];

test('rótulo junta código e cliente, e cai no código sozinho sem cliente', () => {
  assert.equal(rotuloObra(LISTA[0]), 'ADMB-CT16-PORT — ADM DO BRASIL');
  // Centro corporativo não tem cliente: mostra só o código, sem inventar nome.
  assert.equal(rotuloObra(LISTA[4]), 'CORP>ADM');
  assert.equal(rotuloObra(null), '');
});

test('centro corporativo é o que tem ">" no código', () => {
  assert.equal(eCorporativo('CORP>ADM'), true);
  assert.equal(eCorporativo('CSPI>GBA'), true);
  assert.equal(eCorporativo('OPER>QUAL'), true);
  assert.equal(eCorporativo('ADMB-CT16-PORT'), false);
  assert.equal(eCorporativo(null), false);
});

test('mapear limpa espaço e troca vazio por null', () => {
  const o = mapearObra({
    cod_phd: '  ADMB-CT16-PORT ', cod_ct: '', cliente: '  ADM DO BRASIL ', produto: 'GERE', gerente: '',
  });
  assert.equal(o.codPhd, 'ADMB-CT16-PORT');
  assert.equal(o.codCt, null);
  assert.equal(o.cliente, 'ADM DO BRASIL');
  assert.equal(o.produto, 'GERE');
  assert.equal(o.gerente, null);
  assert.equal(o.corporativo, false);
});

test('normalizar deixa comparável e devolve vazio para o que não é código', () => {
  assert.equal(normalizarCodigoObra(' admb-ct16-port '), 'ADMB-CT16-PORT');
  assert.equal(normalizarCodigoObra('ADMB   CT16'), 'ADMB CT16');
  assert.equal(normalizarCodigoObra(''), '');
  assert.equal(normalizarCodigoObra(null), '');
  assert.equal(normalizarCodigoObra(undefined), '');
});

test('achar obra: pelo cod_phd, com caixa e espaço soltos', () => {
  assert.equal(acharObra(LISTA, 'ADMB-CT16-PORT').cliente, 'ADM DO BRASIL');
  assert.equal(acharObra(LISTA, ' admb-ct16-port ').codPhd, 'ADMB-CT16-PORT');
});

test('achar obra: pelo cod_ct, que é o que o portal gravava antes', () => {
  assert.equal(acharObra(LISTA, 'ADMB-CT16').codPhd, 'ADMB-CT16-PORT');
  assert.equal(acharObra(LISTA, 'aper-ct01').codPhd, 'APER-CT01-CONS');
});

test('cod_ct de duas obras não resolve: escolher no palpite joga a despesa na errada', () => {
  assert.equal(acharObra(LISTA, 'GERD-CT14'), null);
  // Mas o código completo de cada uma continua resolvendo.
  assert.equal(acharObra(LISTA, 'GERD-CT14-GERE').codPhd, 'GERD-CT14-GERE');
});

test('achar obra: nada para código ausente, texto solto ou lista vazia', () => {
  assert.equal(acharObra(LISTA, 'ENGENHARIA DIGITAL'), null);
  assert.equal(acharObra(LISTA, ''), null);
  assert.equal(acharObra(LISTA, null), null);
  assert.equal(acharObra([], 'ADMB-CT16-PORT'), null);
  assert.equal(acharObra(undefined, 'ADMB-CT16-PORT'), null);
});

test('ordenar é pelo código, sem mexer na lista recebida', () => {
  const fora = [LISTA[2], LISTA[0], LISTA[4]];
  assert.deepEqual(ordenarObras(fora).map((o) => o.codPhd), ['ADMB-CT16-PORT', 'CORP>ADM', 'GERD-CT14-PIND']);
  assert.equal(fora[0].codPhd, 'GERD-CT14-PIND');
});

// ---------------------------------------------------------------------------
// clientesAPreencher: o que o botão "Atualizar contratos" da Home grava.
// ---------------------------------------------------------------------------

test('preenche o cliente de quem está sem, pelo origem_cod_phd e pelo nome', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [
      { id: 1, nome: 'ADMB-CT16-PORT', cliente: null, origem_cod_phd: 'ADMB-CT16-PORT' },
      // criado à mão: sem origem_cod_phd, o nome é o próprio código
      { id: 2, nome: 'APER-CT01-CONS', cliente: '', origem_cod_phd: null },
    ],
  });
  assert.deepEqual(r, [
    { id: 1, nome: 'ADMB-CT16-PORT', cliente: 'ADM DO BRASIL' },
    { id: 2, nome: 'APER-CT01-CONS', cliente: 'APERAM' },
  ]);
});

test('nunca sobrescreve cliente já gravado, mesmo divergindo do organograma', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [
      { id: 1, nome: 'ADMB-CT16-PORT', cliente: 'ADM do Brasil', origem_cod_phd: 'ADMB-CT16-PORT' },
      { id: 2, nome: 'APER-CT01-CONS', cliente: '  APERAM  ', origem_cod_phd: 'APER-CT01-CONS' },
    ],
  });
  assert.deepEqual(r, []);
});

test('painel PBI- fica fora: o prefixo é tipo de entrega, não obra', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [{ id: 1, nome: 'PBI-ADMB-CT16-PORT', cliente: null, origem_cod_phd: 'ADMB-CT16-PORT' }],
  });
  assert.deepEqual(r, []);
});

test('projeto interno sem obra no organograma fica fora: não ter cliente ali é o certo', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [
      { id: 1, nome: 'MANUTENÇÃO PREVENTIVA', cliente: null, origem_cod_phd: null },
      { id: 2, nome: 'INTERNO / ADMINISTRATIVO', cliente: null, origem_cod_phd: null },
    ],
  });
  assert.deepEqual(r, []);
});

test('obra do organograma sem cliente não gera mudança (centro corporativo)', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [{ id: 1, nome: 'CORP>ADM', cliente: null, origem_cod_phd: 'CORP>ADM' }],
  });
  assert.deepEqual(r, []);
});

test('obra fora da lista ativa não gera mudança, e listas vazias não quebram', () => {
  assert.deepEqual(clientesAPreencher({
    obras: LISTA,
    projetos: [{ id: 1, nome: 'ENCE-CT99-FIM', cliente: null, origem_cod_phd: 'ENCE-CT99-FIM' }],
  }), []);
  assert.deepEqual(clientesAPreencher({}), []);
  assert.deepEqual(clientesAPreencher({ obras: [], projetos: [] }), []);
});

test('o resultado sai ordenado pelo nome do projeto', () => {
  const r = clientesAPreencher({
    obras: LISTA,
    projetos: [
      { id: 1, nome: 'GERD-CT14-PIND', cliente: null, origem_cod_phd: 'GERD-CT14-PIND' },
      { id: 2, nome: 'ADMB-CT16-PORT', cliente: null, origem_cod_phd: 'ADMB-CT16-PORT' },
      { id: 3, nome: 'APER-CT01-CONS', cliente: null, origem_cod_phd: 'APER-CT01-CONS' },
    ],
  });
  assert.deepEqual(r.map((m) => m.nome), ['ADMB-CT16-PORT', 'APER-CT01-CONS', 'GERD-CT14-PIND']);
});

test('agrupar junta os ids do mesmo cliente num UPDATE só', () => {
  const r = agruparPorCliente([
    { id: 1, nome: 'GERD-CT14-PIND', cliente: 'GERDAU' },
    { id: 2, nome: 'ADMB-CT16-PORT', cliente: 'ADM DO BRASIL' },
    { id: 3, nome: 'GERD-CT14-GERE', cliente: 'GERDAU' },
  ]);
  assert.deepEqual(r, [
    { cliente: 'GERDAU', ids: [1, 3] },
    { cliente: 'ADM DO BRASIL', ids: [2] },
  ]);
  assert.deepEqual(agruparPorCliente([]), []);
  assert.deepEqual(agruparPorCliente(null), []);
});
