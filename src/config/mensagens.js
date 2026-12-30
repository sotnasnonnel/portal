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

// Telas: o chat (/mensagens) e as mensagens de reconhecimento: Recebidas
// (/mensagens/recebidas), Enviar (/mensagens/enviar) e a conversa com uma
// pessoa (/mensagens/<colaborador_id>).
export const ROTA_MENSAGENS = '/mensagens';
export const ROTA_ENVIAR_MENSAGEM = `${ROTA_MENSAGENS}/enviar`;
export const ROTA_RECEBIDAS = `${ROTA_MENSAGENS}/recebidas`;
export const rotaConversa = (pessoaId) => `${ROTA_MENSAGENS}/${pessoaId}`;

/**
 * Os avisos do sino apontam para /mensagens?msg=<id> (o link fica gravado na
 * notificação, no banco). Devolve a conversa onde a mensagem está, ou null.
 * ?para=<colaborador_id> abre direto a conversa com a pessoa.
 */
export function destinoDoLink(params, lista = []) {
  const para = params?.get?.('para');
  if (para) return rotaConversa(para);
  const msg = params?.get?.('msg');
  if (!msg) return null;
  const m = (lista || []).find((x) => String(x.id) === msg);
  return m ? `${rotaConversa(m.pessoa_id)}?msg=${msg}` : null;
}

// ---- Piloto ---------------------------------------------------------------
// Aberto a todos em 30/12/2026, junto com o chat. Com EM_PILOTO = true, o card
// da Home, a rota e a lista de destinatários ficam só com quem está na lista.
//
// Trava de INTERFACE (mesmo padrão da Folga de Campo): as RPCs mensagens_*
// existem para qualquer autenticado. É lançamento controlado, não sigilo.
export const EM_PILOTO = false;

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

// ---- Conversas -------------------------------------------------------------
// A tela imita um aplicativo de mensagens: Recebidas e Enviar são listas de
// pessoas, e tocar numa abre a conversa com ela (balões dos dois lados).

const porData = (a, b) => String(a.criado_em || '').localeCompare(String(b.criado_em || ''));

function agruparPorPessoa(msgs) {
  const mapa = new Map();
  for (const m of msgs) {
    const c = mapa.get(m.pessoa_id) || {
      pessoa_id: m.pessoa_id, pessoa_nome: m.pessoa_nome, pessoa_funcao: m.pessoa_funcao,
      ultima: null, naoLidas: 0, total: 0,
    };
    c.total += 1;
    if (m.recebida && !m.lida_em) c.naoLidas += 1;
    if (!c.ultima || porData(c.ultima, m) < 0) c.ultima = m;
    mapa.set(m.pessoa_id, c);
  }
  return [...mapa.values()].sort((a, b) => porData(b.ultima, a.ultima));
}

/** Quem me mandou mensagem: uma linha por pessoa, a conversa mais recente em cima. */
export function conversasRecebidas(lista = []) {
  return agruparPorPessoa((lista || []).filter((m) => m.recebida));
}

/** Para quem eu mandei: uma linha por pessoa, a mais recente em cima. */
export function conversasEnviadas(lista = []) {
  return agruparPorPessoa((lista || []).filter((m) => !m.recebida));
}

/** A conversa com uma pessoa, nas duas direções, da mais antiga para a mais nova. */
export function conversaCom(lista = [], pessoaId) {
  return (lista || []).filter((m) => m.pessoa_id === pessoaId).sort(porData);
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

// ---- Datas (no fuso do aparelho) ------------------------------------------

const diaLocal = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const diasEntre = (d, agora) => Math.round((diaLocal(new Date(agora)) - diaLocal(d)) / 86400000);
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dois = (n) => String(n).padStart(2, '0');

/** "14:05" */
export function horaCurta(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Na lista de conversas: hora se foi hoje, "Ontem", dia da semana, ou a data. */
export function quandoCurto(iso, agora = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  const dias = diasEntre(d, agora);
  if (dias <= 0) return horaCurta(iso);
  if (dias === 1) return 'Ontem';
  if (dias < 7) return SEMANA[d.getDay()].replace(/^./, (c) => c.toUpperCase());
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`;
}

/** Separador de dia dentro da conversa: "Hoje", "Ontem", "Segunda", "01/12/2026". */
export function rotuloDia(iso, agora = Date.now()) {
  const d = new Date(iso);
  const dias = diasEntre(d, agora);
  if (dias <= 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  if (dias < 7) return SEMANA[d.getDay()].replace(/^./, (c) => c.toUpperCase());
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** A conversa em blocos por dia: [{ dia, itens }]. */
export function agruparPorDia(msgs = [], agora = Date.now()) {
  const blocos = [];
  for (const m of msgs) {
    const dia = rotuloDia(m.criado_em, agora);
    const ultimo = blocos[blocos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.itens.push(m);
    else blocos.push({ dia, itens: [m] });
  }
  return blocos;
}

/** Primeiro nome em caixa normal ("MARIA DA SILVA" -> "Maria"). */
export function primeiroNome(nome = '') {
  const p = String(nome || '').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}
