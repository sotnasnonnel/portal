import { describe, expect, it } from 'vitest';
import { comparativo, filtrarHistorico, mesReferencia, paraCsv, serieMensal } from './historico';

// Dados fictícios.
const hist = [
  { competencia: '2026-10', nome: 'ANA LIMA', gestor: 'G1', a_pagar: 1000 },
  { competencia: '2026-11', nome: 'ANA LIMA', gestor: 'G1', a_pagar: 1200, obra: 'X' },
  { competencia: '2026-11', nome: 'BRUNO  SOUZA', gestor: 'G1', a_pagar: 500 },
  { competencia: '2026-11', nome: 'CAIO DIAS', gestor: 'G2', a_pagar: 300 },
];
const lanc = [
  { competencia: '2026-12', colaborador_nome: 'Ana Lima', valor: 1200, status: 'aprovado' },
  { competencia: '2026-12', colaborador_nome: 'Bruno Souza', valor: 650, status: 'pendente_dp' },
  { competencia: '2026-12', colaborador_nome: 'Davi Reis', valor: 400, status: 'pendente_dp' },
  { competencia: '2026-12', colaborador_nome: 'Caio Dias', valor: 300, status: 'cancelado' },
];

describe('Histórico e Fechamento mensal', () => {
  it('filtra por mês e busca sem acento nem caixa', () => {
    expect(filtrarHistorico(hist, { mes: '2026-11', busca: 'bruno souza' })).toHaveLength(1);
    expect(filtrarHistorico(hist, { busca: 'ana' })).toHaveLength(2);
  });

  it('série mensal: planilha até novembro, gestão depois, sem cancelados', () => {
    expect(serieMensal(hist, lanc).map((x) => [x.mes, x.total, x.origem])).toEqual([
      ['2026-10', 1000, 'planilha'], ['2026-11', 2000, 'planilha'], ['2026-12', 2250, 'gestao'],
    ]);
  });

  it('dezembro compara com a última planilha (novembro)', () => {
    expect(mesReferencia(hist, '2026-12')).toBe('2026-11');
    const { referencia, linhas } = comparativo({ mes: '2026-12', historico: hist, lancamentos: lanc });
    expect(referencia).toBe('2026-11');
    const s = Object.fromEntries(linhas.map((l) => [l.chave, [l.situacao, l.diferenca]]));
    expect(s['ANA LIMA']).toEqual(['igual', 0]);
    expect(s['BRUNO SOUZA']).toEqual(['diferente', 150]);
    expect(s['DAVI REIS']).toEqual(['so_gestao', null]);
    expect(s['CAIO DIAS']).toEqual(['so_planilha', null]);
  });

  it('CSV com ponto e vírgula e vírgula decimal', () => {
    const csv = paraCsv([{ nome: 'A; B', v: 10.5 }], [{ id: 'nome', rotulo: 'Nome' }, { id: 'v', rotulo: 'Valor', moeda: true }]);
    expect(csv.slice(1).split('\r\n')).toEqual(['Nome;Valor', '"A; B";10,5', '']);
  });
});
