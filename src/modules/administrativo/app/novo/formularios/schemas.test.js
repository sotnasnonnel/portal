import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMAS, schemaDoServico, inicialDoSchema, schemaUsaPessoa, usaDescricao, usaAnexo,
  formatarValorCampo, diasDaReserva,
} from './schemas.js';
import { validarCamposExtras, campoAplica } from '../../../lib/camposExtras.js';
import { TODOS_SERVICOS } from '../../../../../config/administrativo.js';

// Serviços que NÃO usam esquema declarativo. Lista explícita para que um serviço
// novo no catálogo sem formulário apareça como falha, e não passe despercebido.
const COM_FORMULARIO_CODIFICADO = [
  'mobilizacao/mobilizacao',        // marcadores e campos que somem por movimento
  'saude-seguranca/epi',
  'saude-seguranca/uniforme',
  'saude-seguranca/outras-demandas',
];
// Balcão geral: descrição e anexo do chamado bastam, não há campo a pedir.
const SEM_CAMPOS_POR_DECISAO = [
  'frota/outras-demandas',
  'outras-demandas/outras-demandas',
  'dp/outras-demandas',
];

const TIPOS_VALIDOS = new Set([
  'texto', 'texto_longo', 'numero', 'data', 'hora', 'datahora', 'selecao', 'selecao_multipla',
  'sim_nao', 'pessoa', 'cep',
]);

const todosCampos = () => Object.entries(SCHEMAS).flatMap(([k, s]) => s.map((c) => [k, c]));

test('todo campo tem chave, rótulo e tipo conhecido', () => {
  for (const [servico, campo] of todosCampos()) {
    assert.ok(campo.chave, `${servico}: campo sem chave`);
    assert.ok(campo.rotulo, `${servico}: ${campo.chave} sem rótulo`);
    assert.ok(TIPOS_VALIDOS.has(campo.tipo), `${servico}: ${campo.chave} tem tipo "${campo.tipo}"`);
  }
});

// Chave repetida sobrescreveria silenciosamente o valor do outro campo no jsonb.
test('as chaves não se repetem dentro do mesmo serviço', () => {
  for (const [servico, schema] of Object.entries(SCHEMAS)) {
    const chaves = schema.map((c) => c.chave);
    assert.equal(new Set(chaves).size, chaves.length, `${servico} tem chave repetida`);
  }
});

test('campo de seleção sempre traz opções', () => {
  for (const [servico, campo] of todosCampos()) {
    if (campo.tipo === 'selecao' || campo.tipo === 'selecao_multipla') {
      assert.ok(campo.opcoes?.length, `${servico}: ${campo.chave} é seleção sem opções`);
    }
  }
});

// A descrição e os anexos são do chamado; repeti-los no serviço faria a pessoa
// escrever a mesma coisa duas vezes.
test('nenhum esquema recria a descrição ou os anexos do chamado', () => {
  for (const [servico, campo] of todosCampos()) {
    assert.notEqual(campo.chave, 'descricao', `${servico} duplica a descrição do chamado`);
    assert.notEqual(campo.chave, 'anexos', `${servico} duplica os anexos do chamado`);
  }
});

test('Uber e Correio pedem exatamente a mesma coisa', () => {
  assert.deepEqual(SCHEMAS['uber/viagem-uber'], SCHEMAS['correio/correio']);
});

// Os dois serviços que entregam equipamento na mão de alguém. Sem endereço
// completo o Adm voltava a perguntar por fora, chamado a chamado.
const ENTREGAM_EQUIPAMENTO = ['ti/solicitacao-equipamentos', 'ti/troca-equipamentos'];

test('quem entrega equipamento pede o endereço inteiro, e tudo obrigatório', () => {
  for (const servico of ENTREGAM_EQUIPAMENTO) {
    const porChave = Object.fromEntries(SCHEMAS[servico].map((c) => [c.chave, c]));
    for (const chave of ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf']) {
      assert.ok(porChave[chave], `${servico}: falta o campo ${chave}`);
      assert.equal(porChave[chave].obrigatorio, true, `${servico}: ${chave} deveria ser obrigatório`);
      assert.equal(porChave[chave].grupo, 'endereco', `${servico}: ${chave} fora do bloco do endereço`);
    }
    assert.equal(porChave.cep.tipo, 'cep', `${servico}: o CEP precisa do tipo que busca o endereço`);
  }
});

// O subtítulo do bloco é desenhado no PRIMEIRO campo do grupo (FormSchema olha o
// campo anterior), então o endereço quebrado em duas partes abriria dois
// cabeçalhos "Endereço da entrega" no mesmo formulário.
test('o bloco do endereço fica junto no esquema', () => {
  for (const servico of ENTREGAM_EQUIPAMENTO) {
    const marcas = SCHEMAS[servico].map((c) => (c.grupo === 'endereco' ? 'e' : '-')).join('');
    assert.equal(marcas.replace(/-/g, '').length, 7, `${servico}: o endereço não tem 7 campos`);
    assert.ok(/^-*e+-*$/.test(marcas), `${servico}: o bloco do endereço está partido (${marcas})`);
  }
});

// Só o CEP busca endereço; um segundo campo de CEP no mesmo serviço preencheria
// os mesmos campos irmãos e as duas consultas brigariam pelo resultado.
test('nenhum serviço tem dois campos de CEP', () => {
  for (const [servico, schema] of Object.entries(SCHEMAS)) {
    const ceps = schema.filter((c) => c.tipo === 'cep');
    assert.ok(ceps.length <= 1, `${servico} tem ${ceps.length} campos de CEP`);
  }
});

test('schemaUsaPessoa acha o seletor de pessoa', () => {
  assert.equal(schemaUsaPessoa(SCHEMAS['viagem-hospedagem/passagem']), true);
  assert.equal(schemaUsaPessoa(SCHEMAS['compra/solicitacao-compra']), false);
});

// Campo sem chave no estado inicial faria o React trocar o input de
// não-controlado para controlado no primeiro toque.
test('estado inicial cobre todas as chaves do esquema', () => {
  for (const [servico, schema] of Object.entries(SCHEMAS)) {
    const inicial = inicialDoSchema(schema);
    for (const campo of schema) {
      assert.ok(campo.chave in inicial, `${servico}: ${campo.chave} fora do estado inicial`);
    }
  }
});

// As duas pontas: nenhum serviço do catálogo fica sem formulário, e nenhum
// esquema aponta para um serviço que não existe mais (renomeado ou removido).
test('todo serviço do catálogo tem formulário ou decisão explícita de não ter', () => {
  const cobertos = new Set([...Object.keys(SCHEMAS), ...COM_FORMULARIO_CODIFICADO, ...SEM_CAMPOS_POR_DECISAO]);
  const descobertos = TODOS_SERVICOS
    .map((s) => `${s.classeSlug}/${s.slug}`)
    .filter((s) => !cobertos.has(s));
  assert.deepEqual(descobertos, [], 'serviço no catálogo sem formulário');
});

test('nenhum esquema aponta para serviço fora do catálogo', () => {
  const doCatalogo = new Set(TODOS_SERVICOS.map((s) => `${s.classeSlug}/${s.slug}`));
  const orfaos = Object.keys(SCHEMAS).filter((s) => !doCatalogo.has(s));
  assert.deepEqual(orfaos, [], 'esquema órfão');
});

// Serviço sem esquema e sem descrição não teria onde o pedido ser escrito.
test('todo serviço tem esquema ou descrição — nenhum fica sem nada para preencher', () => {
  for (const s of TODOS_SERVICOS) {
    const temAlgo = !!schemaDoServico(s.classeSlug, s.slug)
      || usaDescricao(s.classeSlug, s.slug)
      || COM_FORMULARIO_CODIFICADO.includes(`${s.classeSlug}/${s.slug}`);
    assert.ok(temAlgo, `${s.classeSlug}/${s.slug} abriria um formulário vazio`);
  }
});

test('descrição só onde a planilha pede', () => {
  assert.equal(usaDescricao('frota', 'manutencao-veiculo-programada'), false);
  assert.equal(usaDescricao('manutencao-predial', 'manutencao-sede'), true);
  // Balcão geral precisa dela: é onde o pedido inteiro é escrito.
  assert.equal(usaDescricao('outras-demandas', 'outras-demandas'), true);
});

// Anexo é por exclusão: só a mobilização fica de fora.
test('anexo em todos, menos na mobilização', () => {
  for (const s of TODOS_SERVICOS) {
    const esperado = !(s.classeSlug === 'mobilizacao' && s.slug === 'mobilizacao');
    assert.equal(usaAnexo(s.classeSlug, s.slug), esperado, `${s.classeSlug}/${s.slug}`);
  }
});

test('schemaDoServico devolve null para serviço sem esquema', () => {
  assert.equal(schemaDoServico('mobilizacao', 'mobilizacao'), null);
  assert.equal(schemaDoServico('nao', 'existe'), null);
  assert.ok(schemaDoServico('uber', 'viagem-uber'));
});

// ---- formatação para leitura ----
// Intl separa "R$" do número com espaço NÃO SEPARÁVEL (U+00A0). Comparar com
// espaço comum faria o teste falhar mostrando dois textos visualmente iguais.
const semNbsp = (s) => s.replace(/\u00A0/g, ' ');

test('dinheiro sai em reais', () => {
  assert.equal(semNbsp(formatarValorCampo('compra', 'solicitacao-compra', 'valor_base', 12400)), 'R$ 12.400,00');
  assert.equal(semNbsp(formatarValorCampo('compra', 'solicitacao-compra', 'valor_base', '1234.5')), 'R$ 1.234,50');
});

// new Date('2026-09-01') é interpretado como UTC e, no nosso fuso, exibiria 31/08.
test('data não escorrega um dia por causa de fuso', () => {
  assert.equal(formatarValorCampo('compra', 'solicitacao-compra', 'data_necessidade', '2026-09-01'), '01/09/2026');
  assert.equal(formatarValorCampo('frota', 'reserva-veiculos', 'retirada_em', '2026-09-01T14:30'), '01/09/2026 14:30');
  assert.equal(formatarValorCampo('uber', 'viagem-uber', 'horario', '08:05:00'), '08:05');
});

// Patrimônio e número de série parecem número, mas são texto: formatar pelo
// conteúdo transformaria "004512" em "4512" ou em moeda.
test('campo de texto que parece número continua texto', () => {
  assert.equal(formatarValorCampo('ti', 'troca-equipamentos', 'patrimonio', '004512'), '004512');
  assert.equal(formatarValorCampo('ti', 'troca-equipamentos', 'numero_serie', '8871'), '8871');
});

test('sim/não, listas e vazio', () => {
  assert.equal(formatarValorCampo('ti', 'instalacao-software', 'homologado', 'sim'), 'Sim');
  assert.equal(formatarValorCampo('mobilizacao', 'mobilizacao', 'epis', ['Capacete', 'Botina']), 'Capacete, Botina');
  assert.equal(formatarValorCampo('compra', 'solicitacao-compra', 'valor_base', ''), '');
  assert.equal(formatarValorCampo('compra', 'solicitacao-compra', 'valor_base', null), '');
});

// Estado inicial errado faz o campo trocar de não-controlado para controlado no
// primeiro clique — e `''.includes` daria falso positivo nas opções marcadas.
test('múltipla escolha começa como lista vazia', () => {
  const inicial = inicialDoSchema(SCHEMAS['ti/solicitacao-equipamentos']);
  assert.deepEqual(inicial.tipo, []);
  assert.equal(inicial.cep, '');
});

// Menos de 29 dias é KM livre: o campo some e não trava o envio.
test('KM mensal só vale na reserva de 29 dias ou mais', () => {
  const schema = schemaDoServico('frota', 'reserva-veiculos');
  const km = schema.find((c) => c.chave === 'km_mensal');
  const curta = { retirada_em: '2026-11-01T08:00', devolucao_em: '2026-11-20T08:00' };
  const mensal = { retirada_em: '2026-11-01T08:00', devolucao_em: '2026-11-30T08:00' };

  assert.equal(diasDaReserva(mensal), 29);
  assert.equal(diasDaReserva({ retirada_em: '2026-11-01T08:00' }), null);
  assert.equal(campoAplica(km, {}), false);
  assert.equal(campoAplica(km, curta), false);
  assert.equal(campoAplica(km, mensal), true);

  const preenchido = Object.fromEntries(schema.map((c) => [c.chave, c.tipo === 'pessoa' ? 'id' : 'x']));
  delete preenchido.km_mensal;
  assert.equal(validarCamposExtras(schema, { ...preenchido, ...curta }), '');
  assert.match(validarCamposExtras(schema, { ...preenchido, ...mensal }), /KM mensal/);
});

// ---------------- Pedido de lanche ----------------
const lancheOk = {
  lanches: ['Café', 'Água'], outros_itens: '', data: '2026-12-20', horario: '09:00', qtd_pessoas: '8', sala: 'Sala 2',
};

test('lanche: "O que mais precisa" só aparece e só é exigido com "Outros"', () => {
  const schema = schemaDoServico('lanches', 'pedido-lanche');
  const outros = schema.find((c) => c.chave === 'outros_itens');
  assert.equal(campoAplica(outros, lancheOk), false);
  assert.equal(validarCamposExtras(schema, lancheOk), '');

  const comOutros = { ...lancheOk, lanches: ['Café', 'Outros'] };
  assert.equal(campoAplica(outros, comOutros), true);
  assert.match(validarCamposExtras(schema, comOutros), /O que mais precisa/);
  assert.equal(validarCamposExtras(schema, { ...comOutros, outros_itens: 'Bolo de cenoura' }), '');
});

test('lanche: marcar ao menos um item e informar data, horário, pessoas e sala', () => {
  const schema = schemaDoServico('lanches', 'pedido-lanche');
  assert.match(validarCamposExtras(schema, { ...lancheOk, lanches: [] }), /O que vai ser servido/);
  for (const chave of ['data', 'horario', 'qtd_pessoas', 'sala']) {
    assert.ok(validarCamposExtras(schema, { ...lancheOk, [chave]: '' }), `${chave} deveria ser obrigatório`);
  }
});

test('lanche: quantidade de pessoas é inteira e ao menos 1', () => {
  const schema = schemaDoServico('lanches', 'pedido-lanche');
  assert.match(validarCamposExtras(schema, { ...lancheOk, qtd_pessoas: '0' }), /no mínimo 1/);
  assert.match(validarCamposExtras(schema, { ...lancheOk, qtd_pessoas: '2.5' }), /inteiro/);
  assert.equal(validarCamposExtras(schema, { ...lancheOk, qtd_pessoas: '12' }), '');
});

test('lanche: avisa quando a reunião cai antes do fim do prazo, sem barrar', async () => {
  const { avisoDataDoLanche } = await import('./schemas.js');
  // Quinta, 10/12/2026, 10h: simples vence sexta 11/12; com "Outros", terça 15/12.
  const quinta = new Date(2026, 11, 10, 10, 0, 0);
  assert.equal(avisoDataDoLanche({ data: '2026-12-11' }, quinta), '');
  assert.match(avisoDataDoLanche({ data: '2026-12-10' }, quinta), /1 dia útil.*11\/12\/2026/);
  const outros = { lanches: ['Outros'] };
  assert.match(avisoDataDoLanche({ ...outros, data: '2026-12-14' }, quinta), /3 dias úteis.*15\/12\/2026/);
  assert.equal(avisoDataDoLanche({ ...outros, data: '2026-12-15' }, quinta), '');
  assert.equal(avisoDataDoLanche({}, quinta), '');
});
