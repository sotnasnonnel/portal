import { supabase } from './supabase';
import { NOTIF_EVENT } from './notificacoes';

// Mensagens de reconhecimento. Leitura e escrita por RPC
// (supabase/supabase_migration_mensagens.sql); a RLS da tabela só deixa as
// duas pontas lerem, e é ela que filtra o Realtime.

function checar(error) {
  if (error) throw new Error(error.message || 'Falha ao falar com o banco.');
}

/** Recebidas e enviadas: [{ id, recebida, pessoa_id, pessoa_nome, pessoa_funcao, tipo, texto, criado_em, lida_em, agradecida_em }]. */
export async function listarMensagens() {
  const { data, error } = await supabase.rpc('mensagens_listar');
  checar(error);
  return data || [];
}

let diretorio = null;
/** Para quem dá para mandar: [{ id, nome, funcao, email }]. Baixa uma vez por sessão. */
export function diretorioMensagens() {
  if (!diretorio) {
    diretorio = supabase.rpc('mensagens_diretorio').then(({ data, error }) => {
      checar(error);
      return data || [];
    }).catch((e) => { diretorio = null; throw e; });
  }
  return diretorio;
}

export async function enviarMensagem({ paraId, tipo, texto }) {
  const { data, error } = await supabase.rpc('mensagens_enviar', {
    p_para: paraId, p_tipo: tipo || null, p_texto: texto,
  });
  checar(error);
  return data;
}

export async function contarMensagensNaoLidas() {
  const { data, error } = await supabase.rpc('mensagens_nao_lidas');
  if (error) return 0;
  return data || 0;
}

/** Marca as recebidas como lidas (e o aviso de cada uma no sino). */
export async function marcarMensagensLidas(ids) {
  if (!ids?.length) return;
  const { error } = await supabase.rpc('mensagens_marcar_lidas', { p_ids: ids });
  checar(error);
  window.dispatchEvent(new Event(NOTIF_EVENT));
}

export async function agradecerMensagem(id) {
  const { error } = await supabase.rpc('mensagens_agradecer', { p_id: id });
  checar(error);
}

export async function apagarMensagem(id) {
  const { error } = await supabase.rpc('mensagens_apagar', { p_id: id });
  checar(error);
}

/**
 * Avisa quando uma mensagem minha muda (chegou, foi lida, foi agradecida).
 * Quem chama recarrega a lista. Devolve a função que desliga.
 */
export function ouvirMensagens(aoMudar) {
  const canal = supabase
    .channel(`mensagens:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mensagens_reconhecimento' }, aoMudar)
    .subscribe();
  return () => supabase.removeChannel(canal);
}
