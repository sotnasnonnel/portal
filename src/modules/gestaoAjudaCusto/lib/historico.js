// Histórico 2026 (planilhas do DP) e Fechamento mensal. Funções puras: a
// leitura do banco fica em dados.js. Tabelas: ac_historico e
// ac_historico_conferencia (supabase_migration_ajuda_custo_historico.sql).

import { normalizar } from '../../fechamentoPj/lib/formato';

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const vivo = (l) => l.status !== 'cancelado';

/** Chave de comparação de nomes: a planilha vem em maiúsculas e às vezes com espaço sobrando. */
export const chaveNome = (nome) => normalizar(nome).replace(/\s+/g, ' ').trim();

/** Colunas do histórico, na ordem da planilha. `principal` = visão resumida. */
export const COLUNAS_HISTORICO = [
  { id: 'nome', rotulo: 'Colaborador', principal: true },
  { id: 'status', rotulo: 'Status' },
  { id: 'vinculo', rotulo: 'Formato', principal: true },
  { id: 'obra', rotulo: 'Obra', principal: true },
  { id: 'gestor', rotulo: 'Gestor', principal: true },
  { id: 'pagamento', rotulo: 'Pagamento' },
  { id: 'phd', rotulo: 'Ajuda PHD', moeda: true },
  { id: 'projeto', rotulo: 'Ajuda projeto', moeda: true },
  { id: 'compl', rotulo: 'Compl. salário', moeda: true },
  { id: 'proporcional', rotulo: 'Proporcional', moeda: true },
  { id: 'dias', rotulo: 'Dias', numero: true },
  { id: 'a_pagar', rotulo: 'Total a pagar', moeda: true, principal: true },
  { id: 'alimentacao', rotulo: 'Alimentação', moeda: true },
  { id: 'transporte', rotulo: 'Transporte', moeda: true },
  { id: 'moradia', rotulo: 'Moradia', moeda: true },
  { id: 'compl2', rotulo: 'Compl. salário 2', moeda: true },
  { id: 'transferencia', rotulo: 'Transf. projeto', moeda: true },
  { id: 'retroativo', rotulo: 'Retroativo', moeda: true },
  { id: 'periodo', rotulo: 'Período' },
  { id: 'total', rotulo: 'Total composição', moeda: true, principal: true },
  { id: 'observacoes', rotulo: 'Observações' },
  { id: 'duvidas', rotulo: 'Dúvidas' },
];

/** Filtro do Histórico: mês ('' = todos) e busca em nome, formato, obra, gestor e observações. */
export function filtrarHistorico(linhas, { mes = '', busca = '' } = {}) {
  const termo = chaveNome(busca);
  return (linhas || []).filter((h) => (!mes || h.competencia === mes)
    && (!termo || [h.nome, h.vinculo, h.obra, h.gestor, h.observacoes].some((x) => chaveNome(x).includes(termo))));
}

export const somaCampo = (linhas, campo) => r2((linhas || []).reduce((s, x) => s + (Number(x?.[campo]) || 0), 0));

/**
 * Total por mês para o gráfico do Painel: a planilha até onde ela existe e a
 * gestão nos meses dela. Mês com as duas fontes usa a gestão (é o que vale
 * dali em diante).
 */
export function serieMensal(historico, lancamentos) {
  const porMes = new Map();
  for (const h of historico || []) {
    const atual = porMes.get(h.competencia) || { mes: h.competencia, total: 0, origem: 'planilha', qtd: 0 };
    atual.total += Number(h.a_pagar) || 0; atual.qtd += 1;
    porMes.set(h.competencia, atual);
  }
  const gestao = new Map();
  for (const l of (lancamentos || []).filter(vivo)) {
    const g = gestao.get(l.competencia) || { mes: l.competencia, total: 0, origem: 'gestao', qtd: 0 };
    g.total += Number(l.valor) || 0; g.qtd += 1;
    gestao.set(l.competencia, g);
  }
  for (const [mes, g] of gestao) porMes.set(mes, g);
  return [...porMes.values()].map((x) => ({ ...x, total: r2(x.total) })).sort((a, b) => a.mes.localeCompare(b.mes));
}

/** Último mês da planilha até `mes` (inclusive): a referência do fechamento. */
export function mesReferencia(historico, mes) {
  const meses = [...new Set((historico || []).map((h) => h.competencia))].filter((m) => m <= mes).sort();
  return meses[meses.length - 1] || null;
}

/**
 * Comparativo do Fechamento mensal, uma linha por pessoa: o que a gestão tem
 * no mês contra a planilha de referência (a do próprio mês, ou a última antes
 * dele). Situação:
 *   igual | diferente | so_gestao (entrou agora) | so_planilha (sem lançamento na gestão)
 */
export function comparativo({ mes, historico, lancamentos, conferencia = [] }) {
  const ref = mesReferencia(historico, mes);
  const linhas = new Map();
  const pegar = (nome) => {
    const k = chaveNome(nome);
    if (!linhas.has(k)) linhas.set(k, { chave: k, nome, gestor: null, obra: null, planilha: null, gestao: null, statusGestao: [], itens: 0, conferencia: null });
    return linhas.get(k);
  };
  for (const h of (historico || []).filter((x) => x.competencia === ref && x.nome)) {
    const p = pegar(h.nome);
    p.planilha = r2((p.planilha || 0) + (Number(h.a_pagar) || 0));
    p.gestor ||= h.gestor; p.obra ||= h.obra;
  }
  for (const l of (lancamentos || []).filter((x) => x.competencia === mes && vivo(x))) {
    const p = pegar(l.colaborador_nome);
    p.nome = l.colaborador_nome || p.nome;
    p.gestao = r2((p.gestao || 0) + (Number(l.valor) || 0));
    p.itens += 1;
    p.statusGestao.push(l.status);
    p.gestor = l.gestor_nome || p.gestor; p.obra = l.obra || p.obra;
  }
  const conf = new Map((conferencia || []).filter((c) => c.competencia === ref).map((c) => [chaveNome(c.nome), c]));
  const out = [...linhas.values()].map((p) => {
    const situacao = p.gestao === null ? 'so_planilha' : p.planilha === null ? 'so_gestao'
      : Math.abs(p.gestao - p.planilha) < 0.005 ? 'igual' : 'diferente';
    return { ...p, conferencia: conf.get(p.chave) || null, diferenca: p.gestao !== null && p.planilha !== null ? r2(p.gestao - p.planilha) : null, situacao };
  });
  out.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  return { referencia: ref, linhas: out };
}

/** CSV para o Excel brasileiro: ";" e vírgula decimal, com BOM. */
export function paraCsv(linhas, colunas) {
  const cel = (v, c) => {
    if (v == null) return '';
    const s = (c.moeda || c.numero) && typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const corpo = [colunas.map((c) => c.rotulo).join(';'), ...linhas.map((l) => colunas.map((c) => cel(l[c.id], c)).join(';'))];
  return `${String.fromCharCode(0xfeff)}${corpo.join('\r\n')}\r\n`;
}
