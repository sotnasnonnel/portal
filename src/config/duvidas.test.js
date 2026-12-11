import { describe, expect, it } from 'vitest';
import {
  GUIAS_DUVIDAS, respostasDaBusca, secaoCasa, textoDaSecao, trechosDestacados,
} from './duvidas';

const [experience, ajudaCusto] = GUIAS_DUVIDAS;
const ids = (guia, busca) => guia.secoes.filter((s) => secaoCasa(s, busca)).map((s) => s.id);

describe('Dúvidas: busca nas seções', () => {
  it('sem busca, mostra tudo', () => {
    expect(ids(experience, '   ')).toHaveLength(experience.secoes.length);
  });

  it('ignora acento e caixa', () => {
    expect(ids(experience, 'VESTING')).toEqual(['previdencia']);
    expect(ids(experience, 'ferias')).toContain('dp');
  });

  it('exige todas as palavras, em qualquer lugar da seção', () => {
    expect(ids(ajudaCusto, 'prazo lote complementar')).toContain('prazos');
    expect(ids(experience, 'vesting holerite')).toEqual([]);
  });

  it('procura também dentro de tabelas e perguntas', () => {
    expect(ids(experience, '4004-2700')).toEqual(['canais']);
    expect(ids(experience, 'carteirinha')).toContain('faq');
  });

  it('toda seção tem id único e algum conteúdo', () => {
    GUIAS_DUVIDAS.forEach((g) => {
      const vistos = new Set(g.secoes.map((s) => s.id));
      expect(vistos.size).toBe(g.secoes.length);
      g.secoes.forEach((s) => expect(textoDaSecao(s).length).toBeGreaterThan(s.titulo.length));
    });
  });
});

describe('Dúvidas: busca em linguagem natural', () => {
  it('ignora palavras de ligação e acha pela raiz da palavra', () => {
    expect(ids(experience, 'como incluo dependente?')).toContain('saude');
    expect(ids(experience, 'quando cai o salário')).toContain('faq');
  });

  it('usa sinônimos do dia a dia', () => {
    expect(ids(experience, 'contracheque')).toContain('holerite');
    expect(ids(experience, 'dentista')).toContain('dental');
  });

  it('devolve as respostas soltas, com a pergunta do FAQ primeiro', () => {
    const r = respostasDaBusca(experience, 'quando cai o salário');
    expect(r[0].titulo).toBe('Quando cai o salário?');
    expect(r[0].secao.id).toBe('faq');
    expect(respostasDaBusca(experience, '')).toEqual([]);
  });

  it('marca o termo no texto original, com acento', () => {
    const t = trechosDestacados('Férias e mais férias', 'ferias');
    expect(t.filter((x) => x.m).map((x) => x.t)).toEqual(['Féria', 'féria']);
    expect(t.map((x) => x.t).join('')).toBe('Férias e mais férias');
  });
});
