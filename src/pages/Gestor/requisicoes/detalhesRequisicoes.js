import { supabase } from '../../../services/supabase';
import { supabaseBackoffice } from '../../../services/supabaseBackoffice';
import { criarResolvedorProjeto } from './projetos';

// Colunas de detalhe que a lista precisa (função, projeto, profissional).
// Não traz a linha inteira: isso continua no "Ver respostas".
const DETALHE_LISTA = {
  formulario_contratacao: { tabela: 'formularios_contratacao', colunas: 'solicitacao_id, codigo_proposta_projeto, cargo_nivel, nome_profissional' },
  nova_vaga: { tabela: 'vagas', colunas: 'solicitacao_id, funcao, codigo_cliente, nome_cliente' },
  mapeamento: { tabela: 'mapeamentos', colunas: 'solicitacao_id, funcao, codigo_proposta_cliente' },
};

// IDs vão na URL do PostgREST: em lotes para não estourar o tamanho dela.
const LOTE = 80;

/**
 * Detalhes por requisição: { [solicitacao_id]: { cargo_nivel, funcao, ... } }.
 * Best-effort: se uma tabela falhar, a lista só fica sem aquela informação.
 */
export async function carregarDetalhesLista(sols) {
  const porTipo = {};
  for (const s of sols) {
    if (!DETALHE_LISTA[s.tipo]) continue;
    (porTipo[s.tipo] ||= []).push(s.id);
  }
  const consultas = [];
  for (const [tipo, ids] of Object.entries(porTipo)) {
    const { tabela, colunas } = DETALHE_LISTA[tipo];
    for (let i = 0; i < ids.length; i += LOTE) {
      consultas.push(supabase.from(tabela).select(colunas).in('solicitacao_id', ids.slice(i, i + LOTE)));
    }
  }
  const mapa = {};
  for (const { data, error } of await Promise.all(consultas)) {
    if (error) { console.warn('Detalhe da requisição:', error.message); continue; }
    for (const r of data || []) mapa[r.solicitacao_id] = r;
  }
  return mapa;
}

/**
 * Resolvedor código -> { completo, cliente }.
 *
 * O cliente agora vem do ORGANOGRAMA (portal_organograma_contrato, que colou o
 * `contratos.cliente` em cada obra). Antes a única fonte de cliente era
 * horas_projetos, e para o código que não estava lá o resolvedor caía na
 * heurística de sigla de projetos.js — "ADMB-CT27" -> "ADMB" -> procura um
 * cliente que comece assim. A obra do organograma responde isso sem adivinhar.
 *
 * horas_projetos continua entrando, em segundo lugar: ele cobre o que NÃO é obra
 * do organograma (projeto criado à mão na Configuração da Área) e os códigos
 * antigos, de antes do campo virar lista.
 *
 * Sem chave estrangeira entre os bancos: o vínculo é pelo texto do código.
 * Falha de rede numa fonte não derruba a tela: ela só deixa de completar.
 */
export async function carregarResolvedorProjeto() {
  const [proj, obras] = await Promise.all([
    supabase.from('horas_projetos').select('nome, cliente, origem_cod_phd'),
    supabaseBackoffice.from('portal_organograma_contrato').select('cod_phd, cod_ct, cliente'),
  ].map((p) => Promise.resolve(p).catch((e) => ({ data: null, error: e }))));
  if (proj.error) console.warn('Projetos do portal:', proj.error.message);
  if (obras.error) console.warn('Obras do organograma:', obras.error.message);

  const doOrganograma = obras.data || [];
  return criarResolvedorProjeto({
    // `obras` completa "ADMB-CT27" em "ADMB-CT27-GERE" (casa por cod_ct).
    obras: doOrganograma,
    // `projetos` é quem dá o cliente. A obra do organograma entra DEPOIS das do
    // portal, de propósito: projetos.js monta o mapa com `.set()`, então o
    // último a chegar é o que vale — e entre o cliente digitado na Configuração
    // da Área e o do organograma, manda o organograma.
    projetos: [
      ...(proj.data || []),
      ...doOrganograma
        .filter((o) => o.cliente)
        .map((o) => ({ nome: o.cod_phd, cliente: o.cliente, origem_cod_phd: o.cod_phd })),
    ],
  });
}
