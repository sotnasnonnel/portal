// Mensagens de reconhecimento ("PHD Engenharia, o resultado é você!").
//
// Uma pessoa manda uma mensagem para um colega; quem recebe vê na hora, na
// própria caixa, e ganha aviso no sino. Substitui a página de outro sistema em
// que se achava a mensagem por nome + CPF e se escrevia o próprio nome à mão:
// aqui todo mundo está logado, então nada disso é pedido.
//
// Regras decididas pelo usuário em 01/12/2026:
//   - a mensagem é sempre assinada (nada de anônimo);
//   - leitura na hora, com aviso no sino (não há "revelação" num dia);
//   - só quem mandou e quem recebeu leem.
//
// O banco repete as regras que importam em
// supabase/supabase_migration_mensagens.sql. Sem dependências de React ou
// Supabase, para dar para testar com `node --test`.

export const ROTA_MENSAGENS = '/mensagens';

// ---- Piloto ---------------------------------------------------------------
// Enquanto é piloto, o card da Home, a rota e a lista de destinatários ficam
// só com quem está na lista. Para abrir a todos: EM_PILOTO = false.
//
// Trava de INTERFACE (mesmo padrão da Folga de Campo): as RPCs mensagens_*
// existem para qualquer autenticado. É lançamento controlado, não sigilo.
export const EM_PILOTO = true;

export const LIBERADOS = [
  'lennon.santos@phdengenharia.eng.br',
  'marcus.guimaraes@phdengenharia.eng.br',
];

const emailDe = (u) => String(u?.email || '').trim().toLowerCase();

export function podeAcessarMensagens(user) {
  if (!EM_PILOTO) return true;
  return LIBERADOS.includes(emailDe(user));
}

/**
 * Para quem dá para mandar. No piloto, só para quem também está no piloto:
 * mandar para os outros geraria um aviso no sino que leva a uma tela que a
 * pessoa ainda não abre.
 */
export function destinatariosPermitidos(diretorio = [], euId = null, { piloto = EM_PILOTO, liberados = LIBERADOS } = {}) {
  const lista = (diretorio || []).filter((p) => p && p.id && p.id !== euId);
  if (!piloto) return lista;
  return lista.filter((p) => liberados.includes(String(p.email || '').trim().toLowerCase()));
}

// ---- Conteúdo -------------------------------------------------------------
export const TEXTO_MAX = 1000;

// O tipo é opcional e só colore a mensagem. Substitui o "Tom da mensagem" do
// sistema antigo, que existia para a sugestão por IA (que saiu).
// A lista é a mesma do check da tabela no banco: mudou aqui, muda lá.
export const TIPOS_MENSAGEM = [
  { id: 'agradecimento', label: 'Agradecimento', tom: 'verde' },
  { id: 'reconhecimento', label: 'Reconhecimento', tom: 'laranja' },
  { id: 'parabens', label: 'Parabéns', tom: 'roxo' },
  { id: 'incentivo', label: 'Incentivo', tom: 'azul' },
];

export function tipoMensagem(id) {
  return TIPOS_MENSAGEM.find((t) => t.id === id) || null;
}

/** O que impede o envio, ou '' se pode ir. */
export function problemaDaMensagem({ paraId, texto, tipo } = {}) {
  if (!paraId) return 'Escolha para quem vai a mensagem.';
  const t = String(texto || '').trim();
  if (!t) return 'Escreva a mensagem.';
  if (t.length > TEXTO_MAX) return `A mensagem passa de ${TEXTO_MAX} caracteres.`;
  if (tipo && !tipoMensagem(tipo)) return 'Tipo de mensagem inválido.';
  return '';
}

// ---- Caixa ----------------------------------------------------------------

/** Separa a lista da RPC em recebidas e enviadas, mais novas primeiro. */
export function separarCaixas(lista = []) {
  const ordem = (a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || ''));
  const recebidas = [];
  const enviadas = [];
  (lista || []).forEach((m) => (m.recebida ? recebidas : enviadas).push(m));
  return { recebidas: recebidas.sort(ordem), enviadas: enviadas.sort(ordem) };
}

export function contarNaoLidas(lista = []) {
  return (lista || []).filter((m) => m.recebida && !m.lida_em).length;
}

/** Situação de uma enviada, do ponto de vista de quem mandou. */
export function situacaoEnviada(m) {
  if (m?.agradecida_em) return 'agradecida';
  if (m?.lida_em) return 'lida';
  return 'enviada';
}

/** "agora", "há 5 min", "ontem" — data cheia depois de uma semana. */
export function quandoFoi(iso, agora = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  const min = Math.floor((agora - d.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const dias = Math.floor(h / 24);
  if (dias === 1) return 'ontem';
  if (dias < 7) return `há ${dias} dias`;
  return d.toLocaleDateString('pt-BR');
}

/** Primeiro nome em caixa normal ("MARIA DA SILVA" -> "Maria"). */
export function primeiroNome(nome = '') {
  const p = String(nome || '').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}
