import { describe, expect, it } from 'vitest';
import {
  gerarTxtRecarga, gerarValidacao, linhasRecarga, lerTxtRecarga, nomesArquivos, datasLote,
} from './arquivos';

// Nomes fictícios: o repositório é público.
const lote = { competencia: '2026-12', data_prevista: null };
const item = (o = {}) => ({ id: 'a', colaborador_nome: 'Fulano de Tál', valor: 2500, concessao: { cpf: '12345678901' }, ...o });

describe('TXT de recarga (layout do arquivo real de 12/2026)', () => {
  const r = gerarTxtRecarga({ lote, lancamentos: [item()] });
  const [L, U] = r.conteudo.split('\r\n');

  it('L: coligada 1 + fornecedor 107, datas DDMMAA, valor com 4 casas', () => {
    expect(L).toHaveLength(1963);
    expect(L.slice(4, 15)).toBe('00010000107');
    expect(L.slice(283, 289)).toBe('021226'); // vencimento: dia 2
    expect(L.slice(289, 295)).toBe('011226'); // emissão: dia 1
    expect(L.slice(301, 307)).toBe('021226');
    expect(L.slice(468, 486)).toBe('000000000025000000');
    expect(L.slice(1566, 1572)).toBe('011226');
    expect(L[1576]).toBe('0');
    expect(L.slice(43, 83).trim()).toBe(''); // sem nº de documento
    expect(L.slice(1914, 1918)).toBe('0000'); // sem dados bancários
    expect(L.slice(1589, 1844).trim()).toBe('AJUDA DE CUSTO FULANO DE TAL');
  });

  it('U: coligada 2 + centro 3.000.120100, natureza 02.02.01.03, valor com 2 casas', () => {
    expect(U).toHaveLength(349);
    expect(U.slice(1, 17)).toBe('00023.000.120100');
    expect(U.slice(30, 48)).toBe('000000000000250000');
    expect(U.slice(303, 315)).toBe('002.02.01.03');
  });

  it('data prevista do lote vira o vencimento', () => {
    expect(datasLote({ competencia: '2027-01', data_prevista: '2027-01-05' })).toEqual({ emissao: '2027-01-01', vencimento: '2027-01-05' });
  });

  it('ordena por nome e deixa de fora valor zero', () => {
    const g = gerarTxtRecarga({ lote, lancamentos: [item({ id: 'b', colaborador_nome: 'Zeca' }), item({ id: 'c', colaborador_nome: 'Ana', valor: 0 }), item()] });
    expect(g.prontos).toBe(2);
    expect(g.pendentes).toEqual([{ nome: 'Ana', faltas: ['valor maior que zero'] }]);
    expect([...lerTxtRecarga(g.conteudo).keys()]).toEqual(['FULANO DE TAL', 'ZECA']);
  });
});

describe('validação e planilha de recarga', () => {
  it('CSV confere recarga x L x U', () => {
    const lancamentos = [item(), item({ id: 'b', colaborador_nome: 'Zeca', valor: 1275.5 })];
    const txt = gerarTxtRecarga({ lote, lancamentos }).conteudo;
    const v = gerarValidacao({ lancamentos, txt });
    expect(v.divergentes).toBe(0);
    expect(v.conteudo.split('\n')[2]).toBe('ZECA;1275,50;1275,50;1275,50;OK');
    // TXT sem uma pessoa: divergente.
    expect(gerarValidacao({ lancamentos, txt: gerarTxtRecarga({ lote, lancamentos: [item()] }).conteudo }).divergentes).toBe(1);
  });

  it('planilha: CNPJ, nome, CPF formatado, nascimento e valor na coluna Livre', () => {
    const dados = new Map([['a', { cpf: '12345678901', data_nascimento: '1990-05-04' }]]);
    const r = linhasRecarga({ lancamentos: [item(), item({ id: 'z', colaborador_nome: 'Sem Dados' })], dados });
    expect(r.linhas[0].slice(0, 3)).toEqual(['45.420.053/0001-08', 'FULANO DE TAL', '123.456.789-01']);
    expect(r.linhas[0][13]).toBe(2500);
    expect(r.pendentes).toEqual([{ nome: 'Sem Dados', faltas: ['CPF', 'data de nascimento'] }]);
  });

  it('nomes dos arquivos', () => {
    expect(nomesArquivos('2026-12')).toEqual({
      txt: 'AJUDA_CUSTO_12_2026_TOTVS_RECARGA.txt',
      recarga: 'Recarga 12.2026.xlsx',
      validacao: 'VALIDACAO_VALORES_TXT_12_2026.csv',
    });
  });
});
