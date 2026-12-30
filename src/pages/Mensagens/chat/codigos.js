// Código → nome do desenho, na ordem do painel.
export const EMOTICONS = {
  ':)': 'sorriso', ':D': 'riso', ';)': 'piscada', ':P': 'lingua', ':O': 'espanto', ':(': 'triste', ":'(": 'choro',
  '(H)': 'oculos', '(Y)': 'joia', '(N)': 'negativo', '(L)': 'coracao', '(capacete)': 'capacete',
  '(festa)': 'festa', '(bolo)': 'bolo', '(cerveja)': 'cerveja', '(cafe)': 'cafe', '(musica)': 'musica', '(estrela)': 'estrela',
}
const porCodigo = new Map(Object.entries(EMOTICONS).map(([c, n]) => [c.toLowerCase(), n]))
const codigos = Object.keys(EMOTICONS).map((c) => c.replace(/[()]/g, '\\$&')).join('|')
// Só no fim da palavra, para "obs:Pedro" continuar como está; e "(n)" colado em palavra também é texto.
const padrao = new RegExp(`(?<![\\p{L}\\d](?=\\(.\\)))(?:${codigos})(?=(?:${codigos})*[.,!?]*(?:\\s|$))`, 'giu')

/** Parte o texto em trechos comuns e desenhos. @param {string} texto @returns {(string | { codigo: string; nome: string })[]} */
export function separar(texto) {
  const partes = []
  let fim = 0
  for (const m of texto.matchAll(padrao)) {
    if (m.index > fim) partes.push(texto.slice(fim, m.index))
    partes.push({ codigo: m[0], nome: porCodigo.get(m[0].toLowerCase()) })
    fim = m.index + m[0].length
  }
  if (fim < texto.length) partes.push(texto.slice(fim))
  return partes
}
