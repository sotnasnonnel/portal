// Linhas da planilha "Ativos por gestor": uma por ativo, com o responsável e
// os gerentes dele. Lógica pura, para o teste rodar sem Supabase nem xlsx.
//
// Gerente PHD = o gerente da pessoa no ORGANOGRAMA (organograma_colaborador.
//   gerente, ex.: "Paulo Paiva"), mostrado com o nome completo do próprio
//   gerente no organograma. Pessoa <-> organograma é por nome: não há chave
//   entre os dois bancos. Fora do organograma: o 1º cargo de gerência acima da
//   pessoa no portal.
// Gerente executivo = um dos EXECUTIVOS abaixo (definição do Lennon,
//   04/12/2026): o próprio gerente PHD, se for um deles; senão o 1º deles
//   subindo a hierarquia do portal (superior_id) a partir do gerente PHD — ou
//   da própria pessoa, quando o gerente não se acha no portal. O organograma
//   não serve aqui: lá Paulo Paiva e Ivano são gerentes de si mesmos.
import { emailChave, norm } from './regras.js';
import { ehGerente } from '../../administrativo/lib/alcadaAdm.js';

/** Gerentes executivos da operação, por id do portal. Mudou alguém: mude aqui. */
export const EXECUTIVOS = new Set([
  '73eb06b9-f073-4843-a446-bbbd1b619c0f', // Leonardo Drumond
  'cc0a1e8e-64d4-463b-a970-ca2d81fe9ddc', // Bruno Azevedo
  '0d09456b-16f5-4b8c-a820-24f2de7708a7', // Eduardo Eller (cadastro: Gerente de Planejamento)
]);

export const COLUNAS_GESTORES = [
  'Nº de série', 'Equipamento', 'Responsável (nome completo)', 'E-mail do responsável',
  'Gerente executivo', 'Gerente PHD', 'Valor mensal (R$)',
];

const chaveNome = (s) => norm(s).replace(/\s+/g, ' ');

function indices(pessoas, organograma) {
  return {
    pessoaPorEmail: new Map(pessoas.filter((p) => p.email).map((p) => [emailChave(p.email), p])),
    pessoaPorNome: new Map(pessoas.filter((p) => p.nome).map((p) => [chaveNome(p.nome), p])),
    orgPorCompleto: new Map(organograma.filter((o) => o.nome_completo).map((o) => [chaveNome(o.nome_completo), o])),
    orgPorCurto: new Map(organograma.filter((o) => o.nome).map((o) => [chaveNome(o.nome), o])),
  };
}

/** Responsável, gerente do organograma e de quem a cadeia do portal deve ser lida. */
function resolver(ativo, idx) {
  const email = emailChave(ativo.responsavel);
  const pessoa = idx.pessoaPorEmail.get(email) || null;
  const curto = pessoa ? idx.orgPorCompleto.get(chaveNome(pessoa.nome))?.gerente : null;
  const gerenteOrg = curto ? (idx.orgPorCurto.get(chaveNome(curto))?.nome_completo || curto) : '';
  const gerentePessoa = gerenteOrg ? idx.pessoaPorNome.get(chaveNome(gerenteOrg)) || null : null;
  return {
    email, pessoa, gerenteOrg, gerentePessoa, base: gerentePessoa || pessoa,
  };
}

/** Ids cuja cadeia de superiores (chamados_adm_cadeia) a planilha precisa. */
export function idsParaCadeia(ativos, pessoas = [], organograma = []) {
  const idx = indices(pessoas, organograma);
  const ids = new Set();
  for (const a of ativos) {
    const r = resolver(a, idx);
    if (r.base && !EXECUTIVOS.has(r.base.id)) ids.add(r.base.id);
    if (r.pessoa && !r.gerenteOrg) ids.add(r.pessoa.id); // gerente PHD pelo portal
  }
  return [...ids];
}

/**
 * @param ativos      linhas de ti_ativos, na ordem da tela
 * @param pessoas     ti_pessoas(): [{ id, nome, email }]
 * @param organograma portal_organograma_colaborador: [{ nome, nome_completo, gerente }]
 * @param cadeias     Map id -> chamados_adm_cadeia(id): [{ nivel, id, nome, funcao }]
 */
export function linhasPorGestor(ativos, pessoas = [], organograma = [], cadeias = new Map()) {
  const idx = indices(pessoas, organograma);
  return ativos.map((a) => {
    const r = resolver(a, idx);
    let gerentePhd = r.gerenteOrg;
    if (!gerentePhd && r.pessoa) {
      gerentePhd = (cadeias.get(r.pessoa.id) || []).find((s) => ehGerente(s.funcao))?.nome || '';
    }
    let executivo = '';
    if (r.base) {
      executivo = EXECUTIVOS.has(r.base.id)
        ? r.base.nome
        : (cadeias.get(r.base.id) || []).find((s) => EXECUTIVOS.has(s.id))?.nome || '';
    }
    const valor = a.valor_mensal == null || a.valor_mensal === '' ? null : Number(a.valor_mensal);
    return [
      a.numero_serie || '',
      [a.tipo, a.modelo].filter(Boolean).join(' — '),
      r.pessoa?.nome || '',
      r.email,
      executivo,
      gerentePhd,
      Number.isFinite(valor) ? valor : null,
    ];
  });
}
