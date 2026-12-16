/**
 * Filtro de período de Indicadores e Satisfação. Lógica pura, sem React.
 *
 * O período é um texto só: 'AAAA-MM' (um mês), 'AAAA' (o ano todo) ou '' (tudo).
 */

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** 'AAAA-MM' do valor, no dia local, ou '' sem data. */
function mesDe(valor) {
  if (!valor) return '';
  // Data pura ('AAAA-MM-DD') não passa pelo Date: ele a lê em UTC, e no fuso do
  // Brasil o dia 1º cairia no mês anterior.
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.slice(0, 7);
  const d = new Date(valor);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const mesAtual = () => mesDe(new Date());

/** 'AAAA-MM' -> 'Dezembro de 2026'. */
export const rotuloMes = (mes) => `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;

/** Itens cuja data em `campo` cai no período. Sem data, só entra sem filtro. */
export const filtrarPorPeriodo = (itens, periodo, campo) => (
  periodo ? itens.filter((i) => mesDe(i[campo]).startsWith(periodo)) : itens
);

/**
 * Anos e meses que têm dado, do mais recente para o mais antigo. O mês atual
 * entra sempre: é o padrão da tela, e no dia 1º ainda não tem nada.
 */
export function opcoesDePeriodo(itens, campo, atual = mesAtual()) {
  const meses = [...new Set([atual, ...itens.map((i) => mesDe(i[campo]))])].filter(Boolean).sort().reverse();
  return [...new Set(meses.map((m) => m.slice(0, 4)))]
    .map((ano) => ({ ano, meses: meses.filter((m) => m.startsWith(ano)) }));
}
