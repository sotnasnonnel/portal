// Montanha de Palavras (pages/Montanha): cada pessoa manda palavras para uma
// pergunta, e as mais repetidas sobem para o alto da montanha.
//
// A tela grande (/montanha), com QR, moderação e simulação, e o card da Home
// são só de quem modera. A de enviar (/montanha/enviar) é de todo logado: é
// para lá que o QR leva.
//
// Quem modera está em DUAS listas: esta e app_private.montanha_admin()
// (supabase/supabase_migration_montanha_palavras.sql). Mudou uma, muda a outra;
// mexer só aqui dá uma tela que abre e não consegue moderar.
export const MONTANHA_ADMINS = [
  'lennon.santos@phdengenharia.eng.br',
  'marcus.guimaraes@phdengenharia.eng.br',
];

export function moderaMontanha(user) {
  return MONTANHA_ADMINS.includes((user?.email || '').toLowerCase());
}

export const ROTA_MONTANHA = '/montanha';
export const ROTA_ENVIAR_PALAVRA = '/montanha/enviar';

/** Link absoluto da tela de enviar (o que vai no QR). O portal usa HashRouter. */
export function linkEnviarPalavra(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return `#${ROTA_ENVIAR_PALAVRA}`;
  return `${loc.origin}${loc.pathname}#${ROTA_ENVIAR_PALAVRA}`;
}

export const PALAVRA_MIN = 2;
export const PALAVRA_MAX = 20;
// Igual à regra do banco (montanha_enviar): letras, com ou sem acento, e hífen
// entre partes ("bem-estar").
const RE_PALAVRA = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(-[A-Za-zÀ-ÖØ-öø-ÿ]+)*$/;

/** Mensagem do que está errado, ou '' se a palavra pode ir. */
export function problemaDaPalavra(texto) {
  const p = String(texto || '').trim();
  if (!p) return 'Escreva uma palavra.';
  if (/\s/.test(p)) return 'Uma palavra só, sem espaço.';
  if (p.length < PALAVRA_MIN) return `Pelo menos ${PALAVRA_MIN} letras.`;
  if (p.length > PALAVRA_MAX) return `No máximo ${PALAVRA_MAX} letras.`;
  if (!RE_PALAVRA.test(p)) return 'Só letras (hífen vale).';
  return '';
}

/**
 * Quebra o que a pessoa digitou em palavras: espaço, vírgula, ponto e vírgula,
 * barra ou quebra de linha separam ("Pessoas, Inovação" vira duas). Hífen
 * junta ("bem-estar" é uma). Tira repetidas (pela chave) e vazias.
 */
export function separarPalavras(texto) {
  const vistas = new Set();
  const out = [];
  String(texto || '').split(/[\s,;/|]+/).forEach((parte) => {
    const p = parte.replace(/^[.!?:'"()]+|[.!?:'"()]+$/g, '').trim();
    if (!p) return;
    const k = chavePalavra(p);
    if (vistas.has(k)) return;
    vistas.add(k);
    out.push(p);
  });
  return out;
}

const COM_ACENTO ='ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ';
const SEM_ACENTO = 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn';

/** A mesma chave do banco (app_private.montanha_chave): sem acento, minúscula. */
export function chavePalavra(texto) {
  let s = '';
  for (const c of String(texto || '').trim()) {
    const i = COM_ACENTO.indexOf(c);
    s += i >= 0 ? SEM_ACENTO[i] : c;
  }
  return s.toLowerCase();
}

/**
 * Como a palavra aparece: primeira letra maiúscula, o resto minúsculo. Sigla
 * curta toda em maiúscula (PHD, TI, SST) fica como está.
 */
export function palavraExibida(texto) {
  const p = String(texto || '').trim();
  if (!p) return '';
  if (p.length <= 4 && p === p.toUpperCase() && p !== p.toLowerCase()) return p;
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

/** Totais para o cabeçalho: palavras enviadas (com repetição) e diferentes. */
export function resumoMontanha(palavras) {
  let enviadas = 0;
  let diferentes = 0;
  (palavras || []).forEach((p) => {
    if (p.oculta || !(p.total > 0)) return;
    enviadas += p.total;
    diferentes += 1;
  });
  return { enviadas, diferentes };
}

/**
 * Ordem da montanha: mais repetida primeiro; no empate, a que chegou antes
 * (assim uma palavra nova não empurra as antigas do mesmo tamanho para baixo).
 */
export function ordenarPalavras(palavras) {
  return [...(palavras || [])]
    .filter((p) => p.total > 0 && !p.oculta)
    .sort((a, b) => (b.total - a.total)
      || String(a.primeiro_em || '').localeCompare(String(b.primeiro_em || ''))
      || a.chave.localeCompare(b.chave));
}

/** Soma uma palavra numa lista local (simulação): mesmo formato do banco. */
export function somarPalavra(palavras, texto, agora = new Date().toISOString()) {
  const chave = chavePalavra(texto);
  const lista = [...(palavras || [])];
  const i = lista.findIndex((p) => p.chave === chave);
  if (i >= 0) lista[i] = { ...lista[i], total: lista[i].total + 1, ultimo_em: agora };
  else lista.push({ chave, palavra: String(texto).trim(), total: 1, oculta: false, primeiro_em: agora, ultimo_em: agora });
  return lista;
}

// Palavras de exemplo da simulação, com peso (quantas vezes tendem a sair).
export const EXEMPLOS_SIMULACAO = [
  ['Pessoas', 9], ['Inovação', 7], ['Humildade', 5], ['Equipe', 5], ['Segurança', 4],
  ['Confiança', 4], ['Compromisso', 3], ['Resultado', 3], ['Campo', 3], ['Respeito', 3],
  ['Família', 2], ['Parceria', 2], ['Obra', 2], ['Futuro', 2], ['Transformação', 2],
  ['Qualidade', 2], ['Garra', 1], ['Ética', 1], ['Engenharia', 1], ['Crescimento', 1],
  ['Coragem', 1], ['Excelência', 1], ['Orgulho', 1], ['Superação', 1], ['Energia', 1],
];

/** Sorteia uma palavra de exemplo respeitando o peso. `rand` é injetável para teste. */
export function sortearExemplo(rand = Math.random) {
  const total = EXEMPLOS_SIMULACAO.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [p, w] of EXEMPLOS_SIMULACAO) {
    r -= w;
    if (r < 0) return p;
  }
  return EXEMPLOS_SIMULACAO[0][0];
}
