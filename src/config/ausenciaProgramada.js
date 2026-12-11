// Regras e rótulos da AUSÊNCIA PROGRAMADA (card da Gestão de Pessoas).
// Briefing: referencia/alinhamento_ausencia_programada.txt.
//
// Nomenclatura obrigatória na interface: ausência programada, ausência, saldo,
// data limite, período. Nunca "férias".
//
// O banco repete as regras que importam (saldo, data inicial, sobreposição) nas
// RPCs de supabase_migration_ausencia_programada.sql. Aqui elas existem para a
// tela avisar antes do envio. Sem dependências de React/Supabase, para poder
// ser testado com `node --test`.
import { isSuperAdmin } from './superAdmin.js';
import { diaISO, diffDias, fmtDataBr, somarDias } from './horasExtras.js';

export { diaISO, fmtDataBr };

export const ROTA_AUSENCIA = '/ausencia-programada';

// Direito médio por período. O RH ajusta caso a caso no período.
export const DIAS_DIREITO_PADRAO = 21;

// A partir de quantos meses antes da data limite o saldo é "vencendo".
export const MESES_ALERTA = 3;

export const STATUS_LABEL = {
  rascunho: 'Rascunho',
  pendente: 'Pendente de aprovação',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  cancelada: 'Cancelada',
  concluida: 'Concluída',
};

export const SITUACAO_LABEL = {
  em_aquisicao: 'Em aquisição',
  disponivel: 'Disponível',
  vencendo: 'Data limite próxima',
  vencido: 'Data limite passou',
  sem_saldo: 'Sem saldo',
};

// RH da ausência programada. Espelha app_private.is_ausencia_rh() — quem
// protege de verdade é o banco. `rh` é o perfil efetivo de quem tem rh_dp.
export function isAusenciaRh(user) {
  if (!user) return false;
  return user.rhDp === true || user.perfil === 'rh' || user.perfil === 'admin' || isSuperAdmin(user);
}

// Quem vê a empresa toda (painel e humor), sem poder mexer: o RH e quem tem
// colaboradores.ve_ausencia_humor. Espelha app_private.is_ausencia_leitor().
export function veAusenciaTodos(user) {
  return isAusenciaRh(user) || user?.veAusenciaHumor === true;
}

// Quem enxerga a fila de aprovação e a equipe no menu. A fila em si é
// filtrada pelo banco (aprovador_id), então mostrar a mais não abre dado.
export function veAprovacoes(user) {
  return ['gestor', 'coordenador', 'admin'].includes(user?.perfil) || isAusenciaRh(user);
}

// ---- Dias -----------------------------------------------------------------
// Dias corridos, contando o início e o fim (21/09 a 21/09 = 1 dia).
export function diasCorridos(inicio, fim) {
  if (!inicio || !fim || fim < inicio) return 0;
  return diffDias(inicio, fim) + 1;
}

// Data fim para uma quantidade de dias corridos.
export function fimPorDias(inicio, dias) {
  const n = Math.floor(Number(dias));
  if (!inicio || !Number.isFinite(n) || n < 1) return '';
  return somarDias(inicio, n - 1);
}

// Data limite menos MESES_ALERTA meses (mesmo dia do mês, ajustado ao fim do mês).
export function inicioAlerta(dataLimite, meses = MESES_ALERTA) {
  if (!dataLimite) return '';
  const [y, m, d] = String(dataLimite).slice(0, 10).split('-').map(Number);
  const alvo = new Date(y, m - 1 - meses, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(d, ultimo));
  return diaISO(alvo);
}

// ---- Períodos -------------------------------------------------------------
export function rotuloPeriodo(p) {
  return p ? `${fmtDataBr(p.inicio_periodo)} a ${fmtDataBr(p.fim_periodo)}` : '—';
}

// Desligado (colaboradores.ativo = false) sai das listas ativas do painel e
// fica só no arquivo "Desligados". Sem a coluna (banco antigo), conta como ativo.
export function colaboradorAtivo(periodo) {
  return periodo?.colaborador_ativo !== false;
}

// `periodo` é a linha de ausencia_periodos_listar (já com saldo calculado).
export function situacaoPeriodo(periodo, hoje = diaISO()) {
  if (!periodo) return null;
  if (hoje < periodo.data_inicial) return 'em_aquisicao';
  if (hoje > periodo.data_limite) return periodo.saldo > 0 ? 'vencido' : 'sem_saldo';
  if (periodo.saldo <= 0) return 'sem_saldo';
  if (hoje >= inicioAlerta(periodo.data_limite)) return 'vencendo';
  return 'disponivel';
}

// ---- Antecipação pelo RH ----------------------------------------------------
// O RH pode liberar parte do período antes da data inicial: a partir de
// `antecipado_a_partir`, até `dias_antecipados` dias. Espelha
// app_private.ausencia_checar_inicio. Um pedido que começa antes da data
// inicial conta inteiro na antecipação, mesmo que termine depois dela.

// Há antecipação que ainda faz diferença (a data inicial não chegou)?
export function temAntecipacao(periodo, hoje = diaISO()) {
  return Boolean(periodo?.antecipado_a_partir) && hoje < periodo.data_inicial;
}

// Primeiro dia em que o período pode ser usado.
export function liberadoDesde(periodo) {
  if (!periodo) return '';
  const a = periodo.antecipado_a_partir;
  return a && a < periodo.data_inicial ? a : periodo.data_inicial;
}

// Dias da antecipação ainda livres (descontados os pedidos que já a usam).
export function antecipacaoLivre(periodo) {
  if (!periodo?.antecipado_a_partir) return 0;
  return Math.max(0, (periodo.dias_antecipados || 0) - (periodo.dias_antecipados_usados || 0));
}

// Quantos dias do período dá para pedir começando em `inicio`.
export function diasLiberadosEm(periodo, inicio) {
  if (!periodo || !inicio) return 0;
  const saldo = Math.max(0, periodo.saldo || 0);
  if (inicio >= periodo.data_inicial) return saldo;
  if (!periodo.antecipado_a_partir || inicio < periodo.antecipado_a_partir) return 0;
  return Math.min(saldo, antecipacaoLivre(periodo));
}

// "5 dia(s) liberados desde 01/12/2026 (2 em uso)".
export function textoAntecipacao(periodo) {
  if (!periodo?.antecipado_a_partir) return '';
  const usados = periodo.dias_antecipados_usados || 0;
  return `${periodo.dias_antecipados} dia(s) liberados desde ${fmtDataBr(periodo.antecipado_a_partir)}`
    + (usados ? ` (${usados} em uso)` : '');
}

// Validação do formulário "Antecipar" do RH. O banco repete tudo
// (public.ausencia_antecipar).
export function validarAntecipacao({ periodo, aPartir, dias, motivo } = {}) {
  const erros = [];
  if (!periodo) return { ok: false, erros: ['Período não encontrado.'] };
  const n = Number(dias);
  const usados = periodo.dias_antecipados_usados || 0;
  const total = (periodo.dias_direito || 0) + (periodo.dias_ajuste || 0) + (periodo.dias_adicionais || 0);
  if (!aPartir) erros.push('Informe a nova data de início.');
  else if (aPartir >= periodo.data_inicial) {
    erros.push(`Essa data não antecipa nada: o período já libera em ${fmtDataBr(periodo.data_inicial)}.`);
  } else if (aPartir < periodo.inicio_periodo) {
    erros.push(`A antecipação não pode começar antes do início do período (${fmtDataBr(periodo.inicio_periodo)}).`);
  }
  if (!Number.isInteger(n) || n < 1) erros.push('Informe quantos dias ficam liberados.');
  else if (n > total) erros.push(`O período tem ${total} dia(s) de direito; não dá para antecipar ${n}.`);
  else if (n < usados) erros.push(`Já há ${usados} dia(s) pedidos ou aprovados na antecipação; a quantidade não pode ser menor que isso.`);
  if (!String(motivo || '').trim()) erros.push('Informe o motivo da antecipação (por exemplo, quem pediu).');
  return { ok: erros.length === 0, erros };
}

// ---- Próximas ausências (quadro da Home) -----------------------------------
// Janela do quadro e do lembrete por e-mail (notify-ausencia-inicio).
export const DIAS_PROXIMAS = 30;

// "hoje", "amanhã", "em 12 dias".
export function quandoComeca(dataInicio, hoje = diaISO()) {
  const n = diffDias(hoje, dataInicio);
  if (n <= 0) return 'hoje';
  if (n === 1) return 'amanhã';
  return `em ${n} dias`;
}

// Dias até a data limite (negativo quando já passou).
export function diasAteLimite(periodo, hoje = diaISO()) {
  return periodo?.data_limite ? diffDias(hoje, periodo.data_limite) : null;
}

// Resumo do topo da tela do colaborador: soma só o que ainda vale (períodos
// liberados e dentro da data limite). "Data inicial" e "data limite" vêm do
// período mais antigo com saldo — é o que deve ser usado primeiro. Um período
// antecipado pelo RH entra com os dias antecipados, até chegar a data inicial.
export function resumoSaldo(periodos = [], hoje = diaISO()) {
  const usaveis = periodos.filter((p) => p.saldo > 0 && liberadoDesde(p) <= hoje && p.data_limite >= hoje);
  const proximo = [...periodos]
    .filter((p) => p.saldo > 0 && p.data_limite >= hoje)
    .sort((a, b) => (a.data_limite < b.data_limite ? -1 : a.data_limite > b.data_limite ? 1 : 0))[0] || null;
  return {
    saldo: usaveis.reduce((t, p) => t + diasLiberadosEm(p, hoje), 0),
    tirados: periodos.reduce((t, p) => t + (p.dias_tirados || 0), 0),
    agendados: periodos.reduce((t, p) => t + (p.dias_agendados || 0), 0),
    pendentes: periodos.reduce((t, p) => t + (p.dias_pendentes || 0), 0),
    dataInicial: proximo?.data_inicial || null,
    dataLimite: proximo?.data_limite || null,
    vencendo: periodos.filter((p) => situacaoPeriodo(p, hoje) === 'vencendo'),
    bloqueado: periodos.length > 0 && periodos.every((p) => liberadoDesde(p) > hoje),
    // Quando o bloqueio acaba: a data inicial ou a antecipação, a que vier antes.
    liberaEm: periodos.map(liberadoDesde).filter((d) => d > hoje).sort()[0] || null,
    // Períodos com antecipação do RH ainda antes da data inicial (aviso na tela).
    antecipados: periodos.filter((p) => temAntecipacao(p, hoje)),
  };
}

// Período sugerido para um pedido: o de data limite mais próxima que já está
// liberado na data de início (ou antecipado pelo RH) e ainda tem saldo.
export function periodoSugerido(periodos = [], inicio = diaISO()) {
  return [...periodos]
    .filter((p) => diasLiberadosEm(p, inicio) > 0 && p.data_limite >= diaISO())
    .sort((a, b) => (a.data_limite < b.data_limite ? -1 : a.data_limite > b.data_limite ? 1 : 0))[0] || null;
}

// ---- Pedido ---------------------------------------------------------------
// Validação da tela. `erros` impedem o envio; `avisos` não (o gestor decide).
// `periodo.saldo` já vale para um rascunho em edição: rascunho não reserva saldo.
// `outras` são as solicitações do colaborador, para checar sobreposição.
export function validarPedido({
  periodo, inicio, fim, idAtual = null, outras = [], hoje = diaISO(),
} = {}) {
  const erros = [];
  const avisos = [];
  if (!periodo) erros.push('Escolha o período de referência.');
  if (!inicio) erros.push('Informe a data de início.');
  if (!fim) erros.push('Informe a data fim ou a quantidade de dias.');
  if (erros.length) return { ok: false, erros, avisos, dias: 0 };

  const dias = diasCorridos(inicio, fim);
  if (fim < inicio) erros.push('A data fim não pode ser anterior à data de início.');
  if (inicio < hoje) erros.push('A data de início não pode estar no passado.');
  if (inicio < periodo.data_inicial) {
    const desde = liberadoDesde(periodo);
    if (inicio < desde) {
      erros.push(`Este período só pode ser usado a partir de ${fmtDataBr(desde)}.`);
    } else if (dias > antecipacaoLivre(periodo)) {
      erros.push(`Antes de ${fmtDataBr(periodo.data_inicial)}, este período tem ${antecipacaoLivre(periodo)} dia(s) antecipado(s) pelo RH livre(s) e o pedido usa ${dias}.`);
    }
  }
  if (dias > Math.max(0, periodo.saldo)) {
    erros.push(`Saldo insuficiente: o período tem ${Math.max(0, periodo.saldo)} dia(s) e o pedido usa ${dias}.`);
  }
  const conflito = outras.find((s) => s.id !== idAtual
    && ['pendente', 'aprovada'].includes(s.status)
    && s.data_inicio <= fim && s.data_fim >= inicio);
  if (conflito) {
    erros.push(`As datas se sobrepõem à ausência #${conflito.numero} (${fmtDataBr(conflito.data_inicio)} a ${fmtDataBr(conflito.data_fim)}).`);
  }
  if (fim > periodo.data_limite) {
    avisos.push(`Fora do prazo: a data limite deste período é ${fmtDataBr(periodo.data_limite)}. Você pode enviar mesmo assim; o gestor decide.`);
  }
  return { ok: erros.length === 0, erros, avisos, dias };
}

// ---- Status ---------------------------------------------------------------
// "Concluída" não é gravada: é a aprovada cujo fim já passou.
export function statusExibido(s, hoje = diaISO()) {
  if (!s) return null;
  if (s.status === 'aprovada' && s.data_fim < hoje) return 'concluida';
  return s.status;
}

export function statusLabel(s, hoje = diaISO()) {
  const st = statusExibido(s, hoje);
  return STATUS_LABEL[st] || st || '—';
}

// Classe de badge (o DP só tem cinco tons em components/UI/Components.css).
export function badgeClasse(s, hoje = diaISO()) {
  const st = statusExibido(s, hoje);
  if (st === 'aprovada' || st === 'concluida') return 'aprovada';
  if (st === 'reprovada') return 'reprovada';
  if (st === 'cancelada' || st === 'rascunho') return 'inativo';
  return 'pendente';
}

// Espelham public.ausencia_cancelar / ausencia_decidir.
export function podeCancelar(s, { userId, ehAprovador = false, ehRh = false } = {}, hoje = diaISO()) {
  if (!s || !['pendente', 'aprovada'].includes(s.status)) return false;
  if (ehAprovador || ehRh) return true;
  if (s.colaborador_id !== userId) return false;
  return s.status === 'pendente' || s.data_inicio > hoje;
}

export function podeDecidir(s, { userId, ehRh = false } = {}) {
  if (!s || s.status !== 'pendente' || s.colaborador_id === userId) return false;
  return s.aprovador_id === userId || ehRh;
}

// ---- Exportação -----------------------------------------------------------
export function csv(linhas) {
  return linhas
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`).join(';'))
    .join('\n');
}
