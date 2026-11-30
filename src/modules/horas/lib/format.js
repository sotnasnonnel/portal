// Utilidades de tempo/formatação do módulo de Gestão de Horas.
// Portadas do protótipo (referencia/controle-horas.html), sem dependências.

export function fmtDur(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return [h, m, x].map((n) => String(n).padStart(2, '0')).join(':');
}

// Duração legível e adaptativa: 10s · 45min · 1,5h
// (evita mostrar "0,0h" para registros curtos).
export function fmtHoras(ms) {
  if (!ms || ms <= 0) return '0h';
  const seg = Math.round(ms / 1000);
  if (seg < 60) return `${seg}s`;
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min}min`;
  return (ms / 3600000).toFixed(1).replace('.', ',') + 'h';
}

export function fmtData(ts) {
  const d = new Date(ts);
  return (
    d.toLocaleDateString('pt-BR') +
    ' ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
}

export function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfWeek(ts) {
  const d = new Date(ts);
  const dia = (d.getDay() + 6) % 7; // segunda como início
  d.setHours(0, 0, 0, 0);
  return d.getTime() - dia * 86400000;
}

export function startOfMonth(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(1);
  return d.getTime();
}

// value para <input type="datetime-local"> a partir de um Date/ts (hora local).
export function toDatetimeLocal(ts) {
  const d = new Date(ts);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

// yyyy-mm-dd (hora local) para <input type="date">.
export function toDateInput(ts) {
  const d = new Date(ts);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Intervalo padrão: últimos `dias` dias (limita o payload das consultas).
export function periodoPadrao(dias = 30, agora = Date.now()) {
  return { de: toDateInput(agora - (dias - 1) * 86400000), ate: toDateInput(agora) };
}

// Semanas úteis (segunda a sexta) para o filtro do Dashboard, da atual para
// trás, cobrindo o ano corrente e o anterior (em janeiro ainda se fecha dezembro).
// O número é o da semana ISO: a semana pertence ao ano da sua quinta-feira.
// value = 'yyyy-mm-dd|yyyy-mm-dd' (segunda|sexta), para casar com o {de, ate}.
export function semanasUteis(agora = Date.now()) {
  const seg = new Date(startOfWeek(agora));
  const anoMin = new Date(agora).getFullYear() - 1;
  const out = [];
  for (;;) {
    const s = semanaUtil(seg.getTime());
    if (s.ano < anoMin) break;
    out.push(s);
    seg.setDate(seg.getDate() - 7);
  }
  return out;
}

// A semana útil (mesmo formato de semanasUteis) que contém `ts`. Sábado e
// domingo caem na semana da segunda anterior.
export function semanaUtil(ts) {
  const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const seg = new Date(startOfWeek(ts));
  const qui = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 3);
  const ano = qui.getFullYear();
  const sex = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 4);
  const dias = Math.round((qui - new Date(ano, 0, 1)) / 86400000);
  const num = Math.floor(dias / 7) + 1;
  return {
    value: `${toDateInput(seg.getTime())}|${toDateInput(sex.getTime())}`,
    label: `Semana ${String(num).padStart(2, '0')} · ${fmt(seg)} a ${fmt(sex)}`,
    ano,
  };
}

// Meia-noite LOCAL de 'yyyy-mm-dd'. (new Date('2026-07-09') seria meia-noite UTC,
// o que no Brasil cortaria o dia às 21h.)
function meiaNoiteLocal(yyyyMmDd) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

// Converte {de, ate} (yyyy-mm-dd) em timestamps para consulta.
// ateTs é o INÍCIO do dia seguinte (limite exclusivo), cobrindo o dia inteiro.
export function intervaloTs({ de, ate }) {
  return {
    sinceTs: de ? meiaNoiteLocal(de) : null,
    ateTs: ate ? meiaNoiteLocal(ate) + 86400000 : null,
  };
}

// ---- Filtro por ano ------------------------------------------------------
// O range de datas sozinho não serve para olhar o histórico: com anos de
// apontamento, escolher "2024" na mão é mexer em dois campos de data e acertar
// 01/01 e 31/12. O seletor de ano faz isso num clique; o range continua ali para
// quem quer um pedaço do ano.

/**
 * O ano inteiro como {de, ate}. O ano CORRENTE para em hoje — "2026" deve
 * dizer o que existe até agora, não prometer dezembro.
 */
export function periodoDoAno(ano, agora = Date.now()) {
  const hoje = toDateInput(agora);
  const fim = `${ano}-12-31`;
  return { de: `${ano}-01-01`, ate: fim > hoje ? hoje : fim };
}

/** O ano quando o range é exatamente um ano inteiro (ver periodoDoAno); senão ''. */
export function anoDoPeriodo(range, agora = Date.now()) {
  const ano = String(range?.de || '').slice(0, 4);
  if (!/^\d{4}$/.test(ano)) return '';
  const esperado = periodoDoAno(ano, agora);
  return range.de === esperado.de && range.ate === esperado.ate ? ano : '';
}

/**
 * Anos oferecidos no seletor: o corrente e os quatro anteriores.
 *
 * Cinco e não "desde o primeiro apontamento" porque a tela busca os
 * apontamentos DO período escolhido — ela não sabe quais anos existem antes de
 * escolher um. Uma consulta só para montar o seletor custaria uma ida ao banco
 * em toda carga de tela, e quem precisa de algo mais antigo tem o range na mão.
 */
export function anosParaFiltro(agora = Date.now()) {
  const atual = new Date(agora).getFullYear();
  return Array.from({ length: 5 }, (_, i) => String(atual - i));
}

/**
 * Período com que Dashboard e Registros abrem: o ANO CORRENTE.
 *
 * Era `periodoPadrao(30)`. Com o histórico do Clockify importado (2022-2026),
 * abrir em 30 dias dava a impressão de que a equipe tinha três anos de nada —
 * o gráfico mostrava o mês, não o trabalho. O ano corrente é o recorte que
 * responde "como foi até aqui" sem a pessoa tocar no filtro.
 */
export const periodoInicial = (agora = Date.now()) =>
  periodoDoAno(new Date(agora).getFullYear(), agora);
