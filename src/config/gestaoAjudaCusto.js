import { isSuperAdmin } from './superAdmin';

/**
 * Gestão de Ajuda de Custo — área da Gestão de Pessoas (DRF v2.0 do DP).
 *
 * Origem: a requisição de Ajuda de Custo (Requisições, tipo ajuda_custo). Quando
 * o último aprovador aprova, o banco cria a concessão aqui sozinho
 * (supabase/supabase_migration_gestao_ajuda_custo.sql). Daí em diante:
 * competência -> conferência do DP -> aprovação mensal do gestor -> lote
 * (TXT Fluxus ou iFood) -> importação manual -> provisionamento e e-mail.
 *
 * QUEM ENTRA
 *   * DP: colaboradores.ajuda_custo_role = 'admin' (Gerenciar acessos) ou o
 *     super admin. Vê tudo e opera.
 *   * Gestor (perfil gestor/coordenador): só a tela de aprovação mensal, com os
 *     beneficiários dele. Quem não tem nada a aprovar vê a tela vazia.
 *
 * ESPELHO NO BANCO: app_private.ac_eh_dp() tem a mesma regra do DP. A RLS é a
 * proteção real; este arquivo só decide o que a tela mostra.
 */

export const ROTA_GESTAO_AJUDA_CUSTO = '/gestao-ajuda-custo';

export function ehDpAjudaCusto(user) {
  if (!user) return false;
  return user.ajudaCustoRole === 'admin' || isSuperAdmin(user);
}

/** Gestor que pode ter itens para aprovar (abre requisição de Ajuda de Custo). */
export function ehGestorAjudaCusto(user) {
  return ['gestor', 'coordenador', 'admin'].includes(user?.perfil);
}

export function podeAcessarGestaoAjudaCusto(user) {
  return ehDpAjudaCusto(user) || ehGestorAjudaCusto(user);
}

// ---------------------------------------------------------------------------
// Vocabulário
// ---------------------------------------------------------------------------

export const EMPRESAS = [
  { valor: 'PHD ENGENHARIA', rotulo: 'PHD Engenharia', curto: 'Engenharia' },
  { valor: 'PHD ASSESSORIA', rotulo: 'PHD Assessoria', curto: 'Assessoria' },
];
export const rotuloEmpresa = (v) => (v === 'AMBAS' ? 'As duas' : EMPRESAS.find((e) => e.valor === v)?.curto || 'Sem coligada');

export const STATUS_LANCAMENTO = {
  pendente_dp: { rotulo: 'Conferência do DP', tom: 'andamento' },
  aguardando_gestor: { rotulo: 'Com o gestor', tom: 'aberto' },
  divergencia: { rotulo: 'Divergência', tom: 'erro' },
  aprovado: { rotulo: 'Aprovado', tom: 'ok' },
  em_lote: { rotulo: 'Em lote', tom: 'aberto' },
  importado: { rotulo: 'Importado', tom: 'aberto' },
  provisionado: { rotulo: 'Provisionado', tom: 'ok' },
  cancelado: { rotulo: 'Cancelado', tom: 'neutro' },
};

export const STATUS_CONCESSAO = {
  ativa: { rotulo: 'Ativa', tom: 'ok' },
  encerrada: { rotulo: 'Encerrada', tom: 'neutro' },
  substituida: { rotulo: 'Substituída', tom: 'neutro' },
  cancelada: { rotulo: 'Cancelada', tom: 'erro' },
};

export const STATUS_LOTE = {
  gerado: { rotulo: 'Aguardando importação', tom: 'andamento' },
  importado: { rotulo: 'Importado no Fluxus', tom: 'aberto' },
  provisionado: { rotulo: 'Provisionado', tom: 'ok' },
  cancelado: { rotulo: 'Cancelado', tom: 'neutro' },
};

export const TIPOS_LOTE = [
  { valor: 'regular', rotulo: 'Regular' },
  { valor: 'complementar', rotulo: 'Complementar' },
  { valor: 'ajuste', rotulo: 'Ajuste' },
];

// Lote novo é sempre 'fluxus': gera o TXT de recarga do RM, a planilha de
// recarga do iFood e o CSV de validação. 'ifood' sobra dos lotes antigos.
export const DESTINOS = [
  { valor: 'fluxus', rotulo: 'TXT RM + recarga iFood' },
  { valor: 'ifood', rotulo: 'Arquivo iFood (antigo)' },
];

/** Opções de coligada do lote: uma ou as duas. */
export const COLIGADAS_LOTE = [...EMPRESAS.map((e) => ({ valor: e.valor, rotulo: e.rotulo })), { valor: 'AMBAS', rotulo: 'As duas coligadas' }];

// Mínimo de caracteres de toda justificativa (o banco exige o mesmo).
export const MIN_JUSTIFICATIVA = 8;

// ---------------------------------------------------------------------------
// Competência (mês 'AAAA-MM')
// ---------------------------------------------------------------------------

export const rotuloMes = (mes) => (mes ? `${mes.slice(5, 7)}/${mes.slice(0, 4)}` : '');

export function mesDe(data = new Date()) {
  const d = data instanceof Date ? data : new Date(`${data}T12:00:00`);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function mesSeguinte(mes) {
  const [a, m] = mes.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/** Dias que faltam até a data-limite (negativo: já passou). null sem prazo. */
export function diasAtePrazo(dataLimite, hoje = new Date()) {
  if (!dataLimite) return null;
  const alvo = new Date(`${dataLimite}T12:00:00`);
  const base = new Date(hoje);
  base.setHours(12, 0, 0, 0);
  return Math.round((alvo - base) / 86400000);
}

// ---------------------------------------------------------------------------
// Aviso de abertura aos gestores (e-mail). O DP pode trocar o texto por
// competência; {competencia} e {prazo} viram o mês e a data-limite em negrito.
// O MESMO texto padrão está na edge function notify-ajuda-custo.
// ---------------------------------------------------------------------------

export const AVISO_ASSUNTO_PADRAO = 'PHD | Prazo para solicitações de Ajuda de Custo — {competencia}';
export const AVISO_TEXTO_PADRAO = [
  'As solicitações de Ajuda de Custo da competência {competencia} estão abertas.',
  'Novas solicitações, alterações e cancelamentos para {competencia} devem ser registrados no Portal (Gestão de Pessoas → Requisições) até {prazo}.',
  'Concessões já ativas continuam valendo sem nova solicitação mensal.',
  'Solicitações recebidas depois do prazo seguem para análise excepcional.',
].join('\n\n');

/**
 * Parágrafos do aviso, cada um uma lista de pedaços { texto, destaque }.
 * Linha em branco separa parágrafos.
 */
export function montarAviso(texto, { competencia, prazo }) {
  const valores = { competencia, prazo };
  return String(texto || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => p
    .split(/(\{competencia\}|\{prazo\})/)
    .filter(Boolean)
    .map((pedaco) => {
      const chave = /^\{(competencia|prazo)\}$/.exec(pedaco)?.[1];
      return chave ? { texto: valores[chave], destaque: true } : { texto: pedaco, destaque: false };
    }));
}

export const assuntoAviso = (assunto, { competencia, prazo }) => String(assunto || AVISO_ASSUNTO_PADRAO)
  .replaceAll('{competencia}', competencia).replaceAll('{prazo}', prazo);

/** Datas em que os alertas saem, da maior antecedência para a menor. */
export function datasDosAlertas(dataLimite, dias = []) {
  if (!dataLimite) return [];
  return [...new Set(dias)].sort((a, b) => b - a).map((n) => {
    const d = new Date(`${dataLimite}T12:00:00`);
    d.setDate(d.getDate() - n);
    return { dias: n, data: d.toISOString().slice(0, 10) };
  });
}

// ---------------------------------------------------------------------------
// Regras de tela (o banco repete cada uma)
// ---------------------------------------------------------------------------

/** O DP ainda pode mexer no valor? */
export const podeAjustar = (l) => !l.lote_id && ['pendente_dp', 'aguardando_gestor', 'divergencia', 'aprovado'].includes(l.status);

/** O gestor do item ainda pode mudar? Aprovado e em lote ficam com quem decidiu (ac_aplicar_gestor). */
export const podeTrocarGestor = (l) => !l.lote_id && ['pendente_dp', 'aguardando_gestor', 'divergencia'].includes(l.status);

/** Pronto para entrar num lote? */
export function elegivelParaLote(l) {
  if (l.status !== 'aprovado' || l.lote_id) return false;
  if (l.fora_prazo && l.excecao_status !== 'aprovada') return false;
  return !!l.empresa;
}

/** Motivo de um item aprovado ainda não poder ir para lote (ou null). */
export function bloqueioDoLote(l) {
  if (l.lote_id) return 'Já está em lote';
  if (l.status !== 'aprovado') return 'Sem aprovação do gestor';
  if (l.fora_prazo && l.excecao_status !== 'aprovada') return 'Fora do prazo sem exceção aprovada';
  if (!l.empresa) return 'Sem coligada';
  return null;
}

export const somaValores = (itens, campo = 'valor') =>
  Math.round(itens.reduce((s, x) => s + (Number(x[campo]) || 0), 0) * 100) / 100;

export const formatarMoeda = (v) =>
  (typeof v === 'number' || (v !== null && v !== '' && !Number.isNaN(Number(v))))
    ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : '—';

/** Agrupa lançamentos por gestor, para a conferência do DP. */
export function agruparPorGestor(lancamentos) {
  const mapa = new Map();
  lancamentos.forEach((l) => {
    const k = l.gestor_id || 'sem-gestor';
    if (!mapa.has(k)) mapa.set(k, { gestorId: l.gestor_id, gestorNome: l.gestor_nome || 'Sem gestor', itens: [] });
    mapa.get(k).itens.push(l);
  });
  return [...mapa.values()]
    .map((g) => {
      const conta = (st) => g.itens.filter((i) => i.status === st).length;
      return {
        ...g,
        total: somaValores(g.itens.filter((i) => i.status !== 'cancelado')),
        pendentesDp: conta('pendente_dp') + conta('divergencia'),
        comGestor: conta('aguardando_gestor'),
        divergencias: conta('divergencia'),
        aprovados: g.itens.filter((i) => ['aprovado', 'em_lote', 'importado', 'provisionado'].includes(i.status)).length,
      };
    })
    .sort((a, b) => a.gestorNome.localeCompare(b.gestorNome, 'pt-BR'));
}
