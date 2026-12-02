import test from 'node:test';
import assert from 'node:assert/strict';
import { montarLayout, larguraEm, tamanhoPara, faixaPara, medirEstimado, GEO } from './layoutMontanha.js';
import {
  problemaDaPalavra, chavePalavra, palavraExibida, resumoMontanha, ordenarPalavras, somarPalavra,
  sortearExemplo, EXEMPLOS_SIMULACAO, moderaMontanha, separarPalavras,
} from '../../config/montanha.js';

const p = (palavra, total, i = 0) => ({
  chave: chavePalavra(palavra), palavra, total, oculta: false, primeiro_em: `2026-12-01T10:00:${String(i).padStart(2, '0')}Z`,
});

test('validação da palavra segue a regra do banco', () => {
  assert.equal(problemaDaPalavra('Inovação'), '');
  assert.equal(problemaDaPalavra('bem-estar'), '');
  assert.equal(problemaDaPalavra(''), 'Escreva uma palavra.');
  assert.equal(problemaDaPalavra('duas palavras'), 'Uma palavra só, sem espaço.');
  assert.equal(problemaDaPalavra('a'), 'Pelo menos 2 letras.');
  assert.equal(problemaDaPalavra('x'.repeat(21)), 'No máximo 20 letras.');
  assert.equal(problemaDaPalavra('top10'), 'Só letras (hífen vale).');
  assert.equal(problemaDaPalavra('-bem'), 'Só letras (hífen vale).');
});

test('chave junta grafias; a exibição normaliza maiúsculas e mantém sigla', () => {
  assert.equal(chavePalavra(' INOVAÇÃO '), 'inovacao');
  assert.equal(chavePalavra('inovacao'), 'inovacao');
  assert.equal(palavraExibida('inovação'), 'Inovação');
  assert.equal(palavraExibida('PESSOAS'), 'Pessoas');
  assert.equal(palavraExibida('PHD'), 'PHD');
});

test('resumo ignora oculta e conta repetição', () => {
  const lista = [p('Pessoas', 5), p('Obra', 2), { ...p('Feio', 3), oculta: true }];
  assert.deepEqual(resumoMontanha(lista), { enviadas: 7, diferentes: 2 });
});

test('ordem: mais repetida primeiro, empate pela que chegou antes', () => {
  const lista = [p('Obra', 2, 3), p('Pessoas', 5, 9), p('Campo', 2, 1)];
  assert.deepEqual(ordenarPalavras(lista).map((x) => x.palavra), ['Pessoas', 'Campo', 'Obra']);
});

test('somarPalavra (simulação) soma na mesma chave', () => {
  let l = somarPalavra([], 'Inovação');
  l = somarPalavra(l, 'inovacao');
  l = somarPalavra(l, 'Obra');
  assert.equal(l.length, 2);
  assert.equal(l.find((x) => x.chave === 'inovacao').total, 2);
});

test('sorteio de exemplo respeita os limites do rand', () => {
  assert.equal(sortearExemplo(() => 0), EXEMPLOS_SIMULACAO[0][0]);
  assert.equal(sortearExemplo(() => 0.999999), EXEMPLOS_SIMULACAO.at(-1)[0]);
});

test('só Lennon e Marcus moderam', () => {
  assert.equal(moderaMontanha({ email: 'Lennon.Santos@phdengenharia.eng.br' }), true);
  assert.equal(moderaMontanha({ email: 'marcus.guimaraes@phdengenharia.eng.br' }), true);
  assert.equal(moderaMontanha({ email: 'fulano@phdengenharia.eng.br' }), false);
  assert.equal(moderaMontanha(null), false);
});

test('tamanho e faixa crescem com o total', () => {
  assert.ok(tamanhoPara(10, 10) > tamanhoPara(5, 10));
  assert.ok(tamanhoPara(5, 10) > tamanhoPara(1, 10));
  assert.equal(faixaPara(10, 10), 'topo');
  assert.equal(faixaPara(1, 10), 'base');
  assert.equal(faixaPara(1, 1), 'meio');
});

// Cada palavra tem que ficar inteira dentro da encosta e acima do chão.
function dentroDaMontanha(itens) {
  itens.forEach((it) => {
    const w = medirEstimado(it.texto, it.tam);
    const topo = it.y - it.tam * 0.8;
    assert.ok(topo >= GEO.inicioY - 0.01, `${it.texto} acima da neve`);
    assert.ok(it.y <= GEO.fimY, `${it.texto} abaixo do chão`);
    assert.ok(w <= larguraEm(topo, GEO) + 0.01, `${it.texto} mais larga que a encosta`);
    assert.ok(Math.abs(it.x - GEO.picoX) + w / 2 <= larguraEm(topo, GEO) / 2 + 0.5, `${it.texto} fora da encosta`);
  });
}

test('layout: a mais repetida fica no alto e tudo cabe na montanha', () => {
  const lista = EXEMPLOS_SIMULACAO.map(([w, n], i) => p(w, n, i));
  const { itens, escondidas } = montarLayout(lista);
  assert.equal(escondidas, 0);
  assert.equal(itens.length, lista.length);
  assert.equal(itens[0].texto, 'Pessoas');
  const yPessoas = itens[0].y;
  assert.ok(itens.every((it) => it.y >= yPessoas));
  dentroDaMontanha(itens);
});

test('layout: com palavras demais, encolhe e por fim corta as menos repetidas', () => {
  const lista = Array.from({ length: 400 }, (_, i) => p(`Palavra${'x'.repeat(i % 9)}${String.fromCharCode(97 + (i % 26))}`, 1 + (i % 7), i))
    .map((x, i) => ({ ...x, chave: `k${i}` }));
  const { itens, escondidas } = montarLayout(lista);
  assert.ok(itens.length > 20);
  assert.equal(itens.length + escondidas, 400);
  dentroDaMontanha(itens);
});

test('layout vazio', () => {
  assert.deepEqual(montarLayout([]), { itens: [], escondidas: 0 });
});

test('separarPalavras: espaço e vírgula separam, hífen junta, repetidas saem', () => {
  assert.deepEqual(separarPalavras('Pessoas, Inovação'), ['Pessoas', 'Inovação']);
  assert.deepEqual(separarPalavras('  pessoas   PESSOAS; bem-estar / Garra. '), ['pessoas', 'bem-estar', 'Garra']);
  assert.deepEqual(separarPalavras(''), []);
});

test('layout: palavras da mesma linha não se encostam (com muitas palavras)', () => {
  const nomes = EXEMPLOS_SIMULACAO.map(([w]) => w);
  const lista = Array.from({ length: 190 }, (_, i) => ({
    ...p(`${nomes[i % nomes.length]}${'a'.repeat(Math.floor(i / nomes.length))}`, i < 3 ? 20 - i * 4 : 1 + (i % 3), i),
    chave: `k${i}`,
  }));
  const { itens } = montarLayout(lista);
  const porLinha = new Map();
  itens.forEach((it) => porLinha.set(it.y, [...(porLinha.get(it.y) || []), it]));
  porLinha.forEach((linha) => {
    linha.sort((a, b) => a.x - b.x);
    for (let i = 1; i < linha.length; i += 1) {
      const a = linha[i - 1]; const b = linha[i];
      const vao = (b.x - medirEstimado(b.texto, b.tam) / 2) - (a.x + medirEstimado(a.texto, a.tam) / 2);
      assert.ok(vao >= 6, `${a.texto} e ${b.texto} encostadas (${vao.toFixed(1)})`);
    }
  });
  // E linhas vizinhas não se sobrepõem na vertical.
  const ys = [...porLinha.keys()].sort((x, y) => x - y);
  for (let i = 1; i < ys.length; i += 1) {
    const alturaDeBaixo = Math.max(...porLinha.get(ys[i]).map((it) => it.tam));
    assert.ok(ys[i] - alturaDeBaixo * 0.8 >= ys[i - 1] + 2, 'linhas sobrepostas');
  }
});
