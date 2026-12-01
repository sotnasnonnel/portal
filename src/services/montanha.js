import { supabase } from './supabase';

// Montanha de Palavras. Leitura direta das tabelas públicas (contagem e
// estado); escrita só por RPC (supabase/supabase_migration_montanha_palavras.sql).
// Ninguém lê quem mandou cada palavra: o banco não entrega.

function checar(error) {
  if (error) throw new Error(error.message || 'Falha ao falar com o banco.');
}

/** { pergunta, aberta, max_por_pessoa, mudou_em } */
export async function estadoMontanha() {
  const { data, error } = await supabase
    .from('montanha_estado').select('pergunta, aberta, max_por_pessoa, mudou_em').eq('id', 1).maybeSingle();
  checar(error);
  return data;
}

/** [{ chave, palavra, total, oculta, primeiro_em, ultimo_em }] — a oculta só vem para quem modera. */
export async function palavrasMontanha() {
  const { data, error } = await supabase
    .from('montanha_palavras').select('chave, palavra, total, oculta, primeiro_em, ultimo_em')
    .order('total', { ascending: false }).limit(1000);
  checar(error);
  return data || [];
}

/** Manda uma palavra. Devolve { palavra, chave, restantes }. */
export async function enviarPalavra(palavra) {
  const { data, error } = await supabase.rpc('montanha_enviar', { p_palavra: palavra });
  checar(error);
  return data;
}

/** As palavras que eu mandei: [{ chave, palavra, criado_em }]. */
export async function minhasPalavras() {
  const { data, error } = await supabase.rpc('montanha_minhas');
  checar(error);
  return data || [];
}

export async function retirarPalavra(chave) {
  const { error } = await supabase.rpc('montanha_retirar', { p_chave: chave });
  checar(error);
}

export async function ocultarPalavra(chave, oculta) {
  const { error } = await supabase.rpc('montanha_ocultar', { p_chave: chave, p_oculta: oculta });
  checar(error);
}

export async function configurarMontanha({ pergunta, aberta, maxPorPessoa }) {
  const { error } = await supabase.rpc('montanha_configurar', {
    p_pergunta: pergunta, p_aberta: aberta, p_max_por_pessoa: maxPorPessoa,
  });
  checar(error);
}

export async function zerarMontanha() {
  const { error } = await supabase.rpc('montanha_zerar');
  checar(error);
}

/**
 * Avisa quando algo mudou (palavra nova, contagem, moderação, pergunta). Quem
 * chama recarrega tudo: a lista é pequena e assim a ordem nunca desanda.
 * Devolve a função que desliga. `aoStatus` recebe 'SUBSCRIBED', 'CLOSED' etc.
 */
export function ouvirMontanha(aoMudar, aoStatus) {
  const canal = supabase
    .channel(`montanha:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'montanha_palavras' }, aoMudar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'montanha_estado' }, aoMudar)
    .subscribe((status) => aoStatus?.(status));
  return () => supabase.removeChannel(canal);
}
