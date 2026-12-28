import { describe, expect, it } from 'vitest';
import {
  agruparPorGestor, bloqueioDoLote, datasDosAlertas, diasAtePrazo, elegivelParaLote, mesSeguinte,
  podeAcessarGestaoAjudaCusto, ehDpAjudaCusto, podeAjustar, podeTrocarGestor, rotuloMes,
} from './gestaoAjudaCusto';

const aprovado = { status: 'aprovado', lote_id: null, fora_prazo: false, empresa: 'PHD ENGENHARIA' };

describe('Gestão de Ajuda de Custo: acesso', () => {
  it('DP pelo papel do Gerenciar acessos; gestor só pela hierarquia', () => {
    expect(ehDpAjudaCusto({ ajudaCustoRole: 'admin', perfil: 'usuario' })).toBe(true);
    expect(podeAcessarGestaoAjudaCusto({ perfil: 'gestor' })).toBe(true);
    expect(ehDpAjudaCusto({ perfil: 'gestor' })).toBe(false);
    expect(podeAcessarGestaoAjudaCusto({ perfil: 'usuario' })).toBe(false);
  });
});

describe('Gestão de Ajuda de Custo: regras do lote', () => {
  it('só entra item aprovado, sem lote, com coligada e exceção quando fora do prazo', () => {
    expect(elegivelParaLote(aprovado)).toBe(true);
    expect(elegivelParaLote({ ...aprovado, status: 'aguardando_gestor' })).toBe(false);
    expect(elegivelParaLote({ ...aprovado, lote_id: 'x' })).toBe(false);
    expect(elegivelParaLote({ ...aprovado, empresa: null })).toBe(false);
    expect(elegivelParaLote({ ...aprovado, fora_prazo: true, excecao_status: 'pendente' })).toBe(false);
    expect(elegivelParaLote({ ...aprovado, fora_prazo: true, excecao_status: 'aprovada' })).toBe(true);
    expect(bloqueioDoLote({ ...aprovado, fora_prazo: true, excecao_status: 'pendente' })).toMatch(/prazo/);
  });

  it('DP não ajusta item que já está em lote', () => {
    expect(podeAjustar({ status: 'aprovado', lote_id: null })).toBe(true);
    expect(podeAjustar({ status: 'em_lote', lote_id: 'x' })).toBe(false);
    expect(podeTrocarGestor({ status: 'aguardando_gestor', lote_id: null })).toBe(true);
    expect(podeTrocarGestor({ status: 'aprovado', lote_id: null })).toBe(false);
  });
});

describe('Gestão de Ajuda de Custo: competência e prazos', () => {
  it('formata e avança o mês', () => {
    expect(rotuloMes('2026-12')).toBe('12/2026');
    expect(mesSeguinte('2026-12')).toBe('2027-01');
  });

  it('conta os dias até o prazo e as datas dos alertas', () => {
    const hoje = new Date('2026-12-04T09:00:00');
    expect(diasAtePrazo('2026-12-11', hoje)).toBe(7);
    expect(diasAtePrazo('2026-12-04', hoje)).toBe(0);
    expect(diasAtePrazo(null, hoje)).toBeNull();
    expect(datasDosAlertas('2026-12-11', [1, 7, 3]).map((a) => a.data))
      .toEqual(['2026-12-04', '2026-12-08', '2026-12-10']);
  });

  it('agrupa por gestor, sem somar cancelados', () => {
    const g = agruparPorGestor([
      { gestor_id: 'a', gestor_nome: 'Ana', status: 'pendente_dp', valor: 100 },
      { gestor_id: 'a', gestor_nome: 'Ana', status: 'cancelado', valor: 50 },
      { gestor_id: 'b', gestor_nome: 'Bia', status: 'aprovado', valor: 10 },
    ]);
    expect(g.map((x) => [x.gestorNome, x.total, x.pendentesDp, x.aprovados])).toEqual([
      ['Ana', 100, 1, 0], ['Bia', 10, 0, 1],
    ]);
  });
});

describe('Gestão de Ajuda de Custo: aviso de abertura', () => {
  it('troca {competencia} e {prazo} e separa parágrafos', async () => {
    const { montarAviso, assuntoAviso } = await import('./gestaoAjudaCusto');
    const p = montarAviso('Abertas em {competencia}.\n\nAté {prazo}, ok', { competencia: '01/2027', prazo: '22/12/2026' });
    expect(p).toEqual([
      [{ texto: 'Abertas em ', destaque: false }, { texto: '01/2027', destaque: true }, { texto: '.', destaque: false }],
      [{ texto: 'Até ', destaque: false }, { texto: '22/12/2026', destaque: true }, { texto: ', ok', destaque: false }],
    ]);
    expect(assuntoAviso('', { competencia: '01/2027', prazo: 'x' })).toBe('PHD | Prazo para solicitações de Ajuda de Custo — 01/2027');
  });
});
