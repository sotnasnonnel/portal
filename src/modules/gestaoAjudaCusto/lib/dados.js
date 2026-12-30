import { supabase } from '../../../services/supabase';

// Acesso ao banco da Gestão de Ajuda de Custo. Leitura direto nas tabelas (a
// RLS filtra: DP vê tudo, gestor só o que é dele); TODA escrita passa por RPC
// (supabase/supabase_migration_gestao_ajuda_custo.sql), que confere quem chama.

function falhou(error, mensagem) {
  if (error) throw new Error(error.message || mensagem);
}

async function rpc(nome, args, mensagem) {
  const { data, error } = await supabase.rpc(nome, args);
  falhou(error, mensagem);
  return data;
}

export async function nomesColaboradores(ids = []) {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (!unicos.length) return new Map();
  const { data } = await supabase.rpc('nomes_colaboradores', { p_ids: unicos });
  return new Map((data || []).map((p) => [p.id, p.nome]));
}

// Completa colaborador_nome / gestor_nome numa lista.
async function comNomes(linhas) {
  const nomes = await nomesColaboradores(linhas.flatMap((l) => [l.colaborador_id, l.gestor_id]));
  return linhas.map((l) => ({
    ...l,
    colaborador_nome: nomes.get(l.colaborador_id) || '—',
    gestor_nome: l.gestor_id ? (nomes.get(l.gestor_id) || '—') : 'Sem gestor',
  }));
}

// ---------------------------------------------------------------------------
// Competências
// ---------------------------------------------------------------------------

export async function listarCompetencias() {
  const { data, error } = await supabase.from('ac_competencias').select('*').order('mes', { ascending: false });
  falhou(error, 'Falha ao carregar as competências.');
  return data || [];
}

export const abrirCompetencia = ({ mes, dataAbertura = null, dataLimite = null, alertas = [7, 3, 1] }) =>
  rpc('ac_abrir_competencia', {
    p_mes: mes, p_data_abertura: dataAbertura, p_data_limite: dataLimite, p_alertas: alertas,
  }, 'Falha ao abrir a competência.');

export const definirPrazo = ({ mes, dataAbertura, dataLimite, alertas, motivo }) =>
  rpc('ac_definir_prazo', {
    p_mes: mes, p_data_abertura: dataAbertura || null, p_data_limite: dataLimite || null,
    p_alertas: alertas, p_motivo: motivo || null,
  }, 'Falha ao salvar o prazo.');

export const fecharCompetencia = (mes, fechar, motivo = null) =>
  rpc('ac_fechar_competencia', { p_mes: mes, p_fechar: fechar, p_motivo: motivo }, 'Falha ao fechar/reabrir.');

// ---------------------------------------------------------------------------
// Concessões
// ---------------------------------------------------------------------------

// Colunas que o gestor também pode ler. CPF, código RM e centro de custo só o
// DP lê, pela RPC ac_concessoes_cadastro (supabase_migration_ajuda_custo_seguranca.sql).
const COLS_CONCESSAO = 'id, solicitacao_id, numero_requisicao, colaborador_id, gestor_id, empresa, obra, '
  + 'data_inicio, data_final, alimentacao, mobilidade, moradia, complemento, valor_mensal, valor_primeira, status, '
  + 'substituida_por, motivo_status, aprovada_em, criado_em, atualizado_em, origem';

/** Concessões com o cadastro de pagamento (só DP). */
export async function listarConcessoes() {
  const [{ data, error }, cadastro] = await Promise.all([
    supabase.from('ac_concessoes').select(COLS_CONCESSAO).order('criado_em', { ascending: false }),
    rpc('ac_concessoes_cadastro', {}, 'Falha ao carregar o cadastro das concessões.'),
  ]);
  falhou(error, 'Falha ao carregar as concessões.');
  const porId = new Map((cadastro || []).map((c) => [c.id, c]));
  const linhas = (data || []).map((c) => {
    const x = porId.get(c.id);
    return { ...c, cpf: x?.cpf ?? null, codigo_rm: x?.codigo_rm ?? null, centro_custo: x?.centro_custo ?? null };
  });
  return comNomes(linhas);
}

export const atualizarConcessao = ({ id, empresa, obra, cpf, codigoRm, centroCusto }) =>
  rpc('ac_atualizar_concessao', {
    p_id: id, p_empresa: empresa || '', p_obra: obra || '', p_cpf: cpf || '',
    p_codigo_rm: codigoRm || '', p_centro_custo: centroCusto || '',
  }, 'Falha ao salvar a concessão.');

/** Compl. salário / Adicional de 25% da concessão. Devolve quantos lançamentos com o DP foram corrigidos. */
export const definirComplemento = (id, valor) =>
  rpc('ac_definir_complemento', { p_id: id, p_valor: valor }, 'Falha ao salvar o complemento.');

export const cancelarConcessao = (id, motivo) =>
  rpc('ac_cancelar_concessao', { p_id: id, p_motivo: motivo }, 'Falha ao cancelar a concessão.');

export const excluirConcessao = (id, motivo) =>
  rpc('ac_excluir_concessao', { p_id: id, p_motivo: motivo }, 'Falha ao excluir a concessão.');

export const requisicoesAReceber = () =>
  rpc('ac_requisicoes_a_receber', {}, 'Falha ao listar as requisições a receber.').then((d) => d || []);

export const reprocessarRequisicao = (solicitacaoId) =>
  rpc('ac_reprocessar_solicitacao', { p_sol: solicitacaoId }, 'Falha ao receber a requisição.');

// ---------------------------------------------------------------------------
// Lançamentos
// ---------------------------------------------------------------------------

/** Lançamentos de uma competência, com nomes e os dados da concessão. */
export async function listarLancamentos(mes, { somenteMeus = false, gestorId = null } = {}) {
  let q = supabase
    .from('ac_lancamentos')
    .select('*, concessao:ac_concessoes(id, numero_requisicao, solicitacao_id, data_inicio, data_final, valor_mensal, valor_primeira)')
    .eq('competencia', mes)
    .order('criado_em');
  if (somenteMeus && gestorId) q = q.eq('gestor_id', gestorId);
  const { data, error } = await q;
  falhou(error, 'Falha ao carregar os lançamentos.');
  return comNomes(data || []);
}

export async function listarAjustes(lancamentoIds) {
  if (!lancamentoIds?.length) return [];
  const { data, error } = await supabase
    .from('ac_ajustes').select('*').in('lancamento_id', lancamentoIds).order('criado_em', { ascending: false });
  falhou(error, 'Falha ao carregar os ajustes.');
  const nomes = await nomesColaboradores((data || []).map((a) => a.usuario_id));
  return (data || []).map((a) => ({ ...a, usuario_nome: nomes.get(a.usuario_id) || '—' }));
}

export const ajustarValor = ({ id, valor, justificativa, documento }) =>
  rpc('ac_ajustar_valor', {
    p_lanc: id, p_valor: valor, p_justificativa: justificativa, p_documento: documento || null,
  }, 'Falha ao ajustar o valor.');

/** Edita os itens do lançamento; o banco soma o total. */
export const ajustarItens = ({ id, alimentacao, mobilidade, moradia, complemento, justificativa, documento }) =>
  rpc('ac_ajustar_itens', {
    p_lanc: id, p_alimentacao: alimentacao, p_mobilidade: mobilidade, p_moradia: moradia, p_complemento: complemento,
    p_justificativa: justificativa, p_documento: documento || null,
  }, 'Falha ao ajustar os valores.');

/** Avulso para qualquer pessoa do portal; a concessão é opcional. */
export const criarAvulso = ({ mes, colaboradorId, concessaoId, gestorId, empresa, obra, tipo, valor, justificativa }) =>
  rpc('ac_criar_avulso_pessoa', {
    p_mes: mes, p_colab: colaboradorId, p_concessao: concessaoId || null, p_gestor: gestorId,
    p_empresa: empresa, p_obra: obra || null, p_tipo: tipo, p_valor: valor, p_justificativa: justificativa,
  }, 'Falha ao criar o lançamento.');

/** Gestores do portal (perfil gestor, coordenador ou admin) que podem aprovar. */
export const buscarGestores = (termo) =>
  rpc('ac_buscar_gestores', { p_termo: termo }, 'Falha na busca.').then((d) => d || []);

/** Superior do cadastro da pessoa (ou null). */
export const superiorDe = (colaboradorId) =>
  rpc('ac_superior_de', { p_colab: colaboradorId }, 'Falha ao carregar o superior.').then((d) => d?.[0] || null);

/** Troca o superior no cadastro da pessoa e nos itens abertos dela. Devolve quantos lançamentos mudaram. */
export const trocarGestor = (colaboradorId, gestorId) =>
  rpc('ac_trocar_gestor', { p_colab: colaboradorId, p_gestor: gestorId }, 'Falha ao trocar o gestor.');

export const excluirLancamento = (id, motivo) =>
  rpc('ac_excluir_lancamento', { p_lanc: id, p_motivo: motivo }, 'Falha ao excluir o lançamento.');

/** Prévia da replicação: pessoas do mês de origem e a situação de cada uma na competência. */
export const previaReplicacao = (mes, origem) =>
  rpc('ac_replicar_previa', { p_mes: mes, p_origem: origem }, 'Falha ao montar a prévia.').then((d) => d || []);

export const replicarMes = ({ mes, origem, chaves, empresa }) =>
  rpc('ac_replicar', { p_mes: mes, p_origem: origem, p_chaves: chaves, p_empresa: empresa || null },
    'Falha ao replicar.');

export const validarEEncaminhar = ({ mes, gestorId, ids = null }) =>
  rpc('ac_validar_e_encaminhar', { p_mes: mes, p_gestor: gestorId, p_ids: ids }, 'Falha ao encaminhar ao gestor.');

export const decidirExcecao = ({ id, aprovar, motivo }) =>
  rpc('ac_decidir_excecao', { p_lanc: id, p_aprovar: aprovar, p_motivo: motivo }, 'Falha ao registrar a exceção.');

/** Gestor: aprova o que está com ele; os `divergentes` voltam ao DP. */
export const decidirGestor = ({ mes, divergentes = [], motivo = '' }) =>
  rpc('ac_decidir_gestor', { p_mes: mes, p_divergentes: divergentes, p_motivo: motivo || null },
    'Falha ao registrar a decisão.');

// ---------------------------------------------------------------------------
// Lotes
// ---------------------------------------------------------------------------

export async function listarLotes(mes = null) {
  let q = supabase.from('ac_lotes').select('*').order('gerado_em', { ascending: false });
  if (mes) q = q.eq('competencia', mes);
  const { data, error } = await q;
  falhou(error, 'Falha ao carregar os lotes.');
  return data || [];
}

export const criarLote = ({ mes, ids, destino, tipo, dataPrevista }) =>
  rpc('ac_criar_lote', {
    p_mes: mes, p_ids: ids, p_destino: destino, p_tipo: tipo, p_data_prevista: dataPrevista || null,
  }, 'Falha ao gerar o lote.');

export const registrarArquivo = (loteId, hash) =>
  rpc('ac_registrar_arquivo', { p_lote: loteId, p_hash: hash }, 'Falha ao registrar o arquivo.');

export const confirmarImportacao = (loteId, rejeitados = []) =>
  rpc('ac_confirmar_importacao', { p_lote: loteId, p_rejeitados: rejeitados }, 'Falha ao confirmar a importação.');

export const confirmarProvisionamento = (loteId, dataPrevista) =>
  rpc('ac_confirmar_provisionamento', { p_lote: loteId, p_data_prevista: dataPrevista },
    'Falha ao confirmar o provisionamento.');

export const cancelarLote = (loteId, motivo) =>
  rpc('ac_cancelar_lote', { p_lote: loteId, p_motivo: motivo }, 'Falha ao cancelar o lote.');

/** CPF e nascimento dos itens do lote: Map(lancamento_id -> { cpf, data_nascimento }). */
export async function dadosRecarga(loteId) {
  const d = await rpc('ac_dados_recarga', { p_lote: loteId }, 'Falha ao carregar CPF e nascimento.');
  return new Map((d || []).map((x) => [x.lancamento_id, x]));
}

export async function obterConfig() {
  const { data, error } = await supabase.from('ac_config').select('*').eq('id', 1).maybeSingle();
  falhou(error, 'Falha ao carregar os parâmetros.');
  return data || { rm: {}, ifood: {} };
}

export const salvarConfig = ({ rm, ifood }) =>
  rpc('ac_salvar_config', { p_rm: rm || null, p_ifood: ifood || null }, 'Falha ao salvar os parâmetros.');

// ---------------------------------------------------------------------------
// Comunicação (edge function notify-ajuda-custo)
// ---------------------------------------------------------------------------

/**
 * modo: 'provisionamento' (lote_id) | 'abertura' (mes). O alerta D-x sai pelo
 * cron (supabase/supabase_cron_ajuda_custo_alertas.sql), não pela tela.
 */
export async function enviarComunicacao(body) {
  const { data, error } = await supabase.functions.invoke('notify-ajuda-custo', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.error || msg; } catch { /* corpo não-JSON */ }
    throw new Error(msg || 'Falha ao enviar o e-mail.');
  }
  return data;
}

export const salvarAviso = ({ mes, assunto, texto }) =>
  rpc('ac_salvar_aviso', { p_mes: mes, p_assunto: assunto || '', p_texto: texto || '' }, 'Falha ao salvar o aviso.');

export const listarDestinatarios = () =>
  rpc('ac_destinatarios_aviso', {}, 'Falha ao carregar os destinatários.').then((d) => d || []);

/** incluir: true = recebe, false = não recebe, null = volta à regra (gestor/coordenador). */
export const definirDestinatario = (colaboradorId, incluir) =>
  rpc('ac_definir_destinatario', { p_colab: colaboradorId, p_incluir: incluir }, 'Falha ao salvar o destinatário.');

export const buscarColaboradores = (termo) =>
  rpc('ac_buscar_colaboradores', { p_termo: termo }, 'Falha na busca.').then((d) => d || []);

export async function listarComunicacoes(mes = null) {
  let q = supabase.from('ac_comunicacoes').select('*').order('criado_em', { ascending: false }).limit(300);
  if (mes) q = q.eq('competencia', mes);
  const { data, error } = await q;
  falhou(error, 'Falha ao carregar as comunicações.');
  return data || [];
}

// ---------------------------------------------------------------------------
// Auditoria
// ---------------------------------------------------------------------------

export async function listarEventos({ mes = null, limite = 300 } = {}) {
  let q = supabase.from('ac_eventos').select('*').order('criado_em', { ascending: false }).limit(limite);
  if (mes) q = q.or(`competencia.eq.${mes},competencia.is.null`);
  const { data, error } = await q;
  falhou(error, 'Falha ao carregar a auditoria.');
  const nomes = await nomesColaboradores((data || []).map((e) => e.usuario_id));
  return (data || []).map((e) => ({ ...e, usuario_nome: e.usuario_id ? (nomes.get(e.usuario_id) || '—') : 'Sistema' }));
}

export async function listarFalhasGatilho() {
  const { data, error } = await supabase
    .from('ac_gatilho_falhas').select('*').eq('resolvida', false).order('criado_em', { ascending: false });
  falhou(error, 'Falha ao carregar as falhas.');
  return data || [];
}

// ---------------------------------------------------------------------------
// Histórico 2026 (planilhas do DP; só leitura, só DP)
// ---------------------------------------------------------------------------

const COLS_HISTORICO = 'id, competencia, linha_origem, status, nome, vinculo, obra, pagamento, gestor, phd, projeto, compl, '
  + 'proporcional, dias, a_pagar, alimentacao, transporte, moradia, compl2, transferencia, retroativo, periodo, total, '
  + 'observacoes, duvidas';

/** Todas as linhas (são ~800): as telas filtram na memória. Lê em páginas de 1000. */
export async function listarHistorico() {
  const todas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from('ac_historico').select(COLS_HISTORICO)
      .order('competencia').order('linha_origem').range(de, de + 999);
    falhou(error, 'Falha ao carregar o histórico.');
    todas.push(...(data || []));
    if (!data || data.length < 1000) return todas;
  }
}

export async function listarConferenciaHistorica() {
  const { data, error } = await supabase.from('ac_historico_conferencia').select('*');
  falhou(error, 'Falha ao carregar a conferência da planilha.');
  return data || [];
}

/** Lançamentos de todos os meses, só o necessário para os totais por mês. */
export async function totaisLancamentos() {
  const { data, error } = await supabase.from('ac_lancamentos').select('competencia, valor, status');
  falhou(error, 'Falha ao carregar os totais.');
  return data || [];
}
