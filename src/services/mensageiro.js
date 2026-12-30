import { supabase } from './supabase';

// Chat entre colegas (pages/Mensagens/chat). Tudo por RPC
// (supabase/supabase_migration_mensageiro.sql): o banco tira quem é a pessoa
// da sessão do portal, nunca do que a tela manda.

const BALDE = 'msg-anexos';

const RPCS = {
  inicio: 'mensageiro_inicio',
  conversas: 'mensageiro_conversas',
  pulso: 'mensageiro_pulso',
  perfil: 'mensageiro_perfil',
  ler: 'mensageiro_ler',
  lida: 'mensageiro_lida',
  digitando: 'mensageiro_digitando',
  enviar: 'mensageiro_enviar',
  apagar: 'mensageiro_apagar',
  direta: 'mensageiro_direta',
  grupo: 'mensageiro_grupo',
};

/** Devolve { ok: resposta }, ou null se falhar. */
export async function pedir(acao, dados = {}) {
  const parametros = Object.fromEntries(
    Object.entries(dados).filter(([, v]) => v !== undefined).map(([k, v]) => [`p_${k}`, v]),
  );
  const { data, error } = await supabase.rpc(RPCS[acao], parametros);
  if (error) {
    console.error(`[mensageiro ${acao}]`, error.code, error.message);
    return null;
  }
  return { ok: data };
}

/** Total de não lidas, para o card da Home. */
export async function contarNaoLidas() {
  const r = await pedir('conversas');
  return (r?.ok ?? []).reduce((soma, c) => soma + c.nao_lidas, 0);
}

// O token fica à mão porque, com a página fechando, não dá tempo de pedi-lo.
let token = null;
supabase.auth.onAuthStateChange((_evento, sessao) => { token = sessao?.access_token ?? null; });

/** Avisa que a pessoa saiu. `keepalive` deixa o pedido terminar com a página já fechada. */
export function avisarSaida() {
  if (!token) return;
  const chave = import.meta.env.VITE_SUPABASE_ANON_KEY;
  fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/mensageiro_pulso`, {
    method: 'POST',
    keepalive: true,
    headers: { apikey: chave, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_saiu: true }),
  }).catch(() => {}); // sem o aviso, a pessoa some do online sozinha em 90 s
}

/** Canal particular da pessoa: a policy de realtime.messages só deixa ela ouvir. */
export function canalDe(colaboradorId) {
  return supabase.channel(`msg:${colaboradorId}`, { config: { private: true } });
}
export const fecharCanal = (canal) => supabase.removeChannel(canal);

/** Guarda o arquivo na pasta da pessoa dentro da conversa e devolve o caminho. */
export async function guardarArquivo({ conversa, eu, arquivo, extensao, tipo }) {
  const caminho = `${conversa}/${eu}/${crypto.randomUUID()}.${extensao}`;
  const { error } = await supabase.storage.from(BALDE).upload(caminho, arquivo, { contentType: tipo });
  if (error) throw new Error('O arquivo não foi enviado. Tente de novo.');
  return caminho;
}

export async function removerArquivo(caminho) {
  const { error } = await supabase.storage.from(BALDE).remove([caminho]);
  if (error) console.error('[mensageiro apagar arquivo]', error.message);
}

/** Link que vale uma hora, ou null. `baixarComo` força o download com esse nome. */
export async function linkDoArquivo(caminho, baixarComo) {
  const { data, error } = await supabase.storage.from(BALDE)
    .createSignedUrl(caminho, 3600, baixarComo ? { download: baixarComo } : {});
  return error ? null : data.signedUrl;
}
