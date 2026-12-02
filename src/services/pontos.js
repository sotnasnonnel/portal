import { supabase } from './supabase';

// Personalização: tudo por RPC (supabase/supabase_migration_pontos*.sql).
// Cada item custa pontos (pontos_itens.custo), e quem dá e tira pontos é
// sempre o banco (_pontos_volta.sql).

function checar(error) {
  if (error) throw new Error(error.message || 'Falha ao falar com o banco.');
}

/** Pontos do login de hoje (e as boas-vindas). Idempotente no dia. */
export async function registrarAcesso() {
  const { data, error } = await supabase.rpc('pontos_registrar_acesso');
  checar(error);
  return data?.[0] ?? null;
}

/** { saldo, sequencia, perfil, compras } */
export async function meuResumo() {
  const { data, error } = await supabase.rpc('pontos_meu_resumo');
  checar(error);
  return data;
}

export async function catalogo() {
  const { data, error } = await supabase
    .from('pontos_itens')
    .select('id, categoria, nome, descricao, grupo, mes, custo')
    // No ambiente local, as fantasias de Natal aparecem mesmo desligadas,
    // para testar antes de ligar na loja (supabase_migration_pontos_fantasias.sql).
    .or(import.meta.env.DEV ? 'ativo.eq.true,id.like.f-%' : 'ativo.eq.true')
    .order('ordem');
  checar(error);
  return data || [];
}

export async function comprar(itemId, texto = null) {
  const { data, error } = await supabase.rpc('pontos_comprar', { p_item: itemId, p_texto: texto });
  checar(error);
  return data;
}

export async function usar(itemId, ligar) {
  const { error } = await supabase.rpc('pontos_usar', { p_item: itemId, p_ligar: ligar });
  checar(error);
}

/** O que outras pessoas usam: Map colaborador_id -> { moldura, titulo, titulo_texto, aniversario, mural }. */
export async function visuais(ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) return new Map();
  const { data, error } = await supabase.rpc('pontos_visuais', { p_ids: unicos });
  if (error) return new Map();
  return new Map((data || []).map((v) => [v.colaborador_id, v]));
}

export async function muralDe(colaboradorId) {
  const { data, error } = await supabase.rpc('parabens_mural', { p_para: colaboradorId });
  checar(error);
  return data || [];
}

export async function enviarParabens(colaboradorId, texto, icones = []) {
  const { data, error } = await supabase.rpc('parabens_enviar', { p_para: colaboradorId, p_texto: texto, p_icones: icones });
  checar(error);
  return data;
}

/** Últimos movimentos: { pontos, motivo, descricao, criado_em }. */
export async function extrato(limite = 30) {
  const { data, error } = await supabase.rpc('pontos_extrato', { p_limite: limite });
  checar(error);
  return data || [];
}

/** Apaga o meu recado no mural de quem está em cartaz (hoje ou o fim de semana). */
export async function excluirParabens(colaboradorId) {
  const { error } = await supabase.rpc('parabens_excluir', { p_para: colaboradorId });
  checar(error);
}

/**
 * Curtida do aniversariante num recado do próprio mural (liga e desliga).
 * O banco confere que o recado é para quem está chamando.
 */
export async function curtirParabens(recadoId, curtir) {
  const { error } = await supabase.rpc('parabens_curtir', { p_recado: recadoId, p_curtir: curtir });
  checar(error);
}

/** Resposta do aniversariante a um recado. Texto vazio apaga a resposta. */
export async function responderParabens(recadoId, texto) {
  const { error } = await supabase.rpc('parabens_responder', { p_recado: recadoId, p_texto: texto });
  checar(error);
}

/** Liga/desliga os sustos aleatórios do tema Halloween. */
export async function definirSustos(ligar) {
  const { error } = await supabase.rpc('pontos_definir_sustos', { p_ligar: ligar });
  checar(error);
}

// ---- Fantasias de Natal (supabase_migration_pontos_fantasias.sql) -----------

/** { parceiro_id, parceiro_nome, rosto, rosto_parceiro, no_colo_de: [{ id, nome }] } */
export async function fantasiaMinha() {
  const { data, error } = await supabase.rpc('pontos_fantasia_minha');
  checar(error);
  return data || {};
}

/** Salva o colega da dupla e os enquadramentos. Colega novo recebe aviso. */
export async function salvarFantasia({ parceiroId = null, rosto = null, rostoParceiro = null, mascote = null, invertido = false }) {
  const { error } = await supabase.rpc('pontos_fantasia_salvar', {
    p_parceiro: parceiroId, p_rosto: rosto, p_rosto_parceiro: rostoParceiro, p_mascote: mascote, p_invertido: invertido,
  });
  checar(error);
}

/** Sai do colo de alguém na dupla de elfos. */
export async function sairDaFantasia(deId) {
  const { error } = await supabase.rpc('pontos_fantasia_sair', { p_de: deId });
  checar(error);
}

/** Todo mundo fantasiado agora (tema de Natal em uso, em dezembro). */
export async function fantasiasDaGalera() {
  const { data, error } = await supabase.rpc('pontos_fantasias_galera');
  checar(error);
  return data || [];
}

/** { curtidas, eu_curti, quem_curtiu: [nome], comentarios: [{ id, de_id, nome, texto, criado_em, pode_apagar }] } */
export async function socialDaFantasia(donoId) {
  const { data, error } = await supabase.rpc('pontos_fantasia_social', { p_dono: donoId });
  checar(error);
  return data;
}

export async function curtirFantasia(donoId, curtir) {
  const { error } = await supabase.rpc('pontos_fantasia_curtir', { p_dono: donoId, p_curtir: curtir });
  checar(error);
}

export async function comentarFantasia(donoId, texto) {
  const { error } = await supabase.rpc('pontos_fantasia_comentar', { p_dono: donoId, p_texto: texto });
  checar(error);
}

export async function apagarComentarioFantasia(id) {
  const { error } = await supabase.rpc('pontos_fantasia_apagar_comentario', { p_id: id });
  checar(error);
}
