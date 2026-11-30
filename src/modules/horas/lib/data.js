import { supabase } from './supabase';
import { camposDoApontamento, normalizarCampo, paraBanco } from './camposEquipe';
import { corDoProduto } from './cores';

// ============================================================================
// Camada de dados da Gestão de Horas.
// Pessoas vêm de `colaboradores`. O papel do módulo (horas_role) e a gerência
// (horas_gerencia_id) vivem lá e são editados em /portal-admin e /horas/equipe.
// Cada GERÊNCIA (equipe) tem os seus projetos E os seus CAMPOS de apontamento
// (horas_campos_apontamento: rótulo, tipo, opções e obrigatoriedade), montados
// em /horas/config/apontamento. O apontamento guarda a gerência (snapshot), o
// projeto e o que foi preenchido nesses campos — em jsonb, com o rótulo junto
// (ver lib/camposEquipe.js).
// `duracao_ms` é calculada no banco e o cronômetro vive em `horas_timer_ativo`.
// ============================================================================

// ---- Gerências ------------------------------------------------------------
export async function fetchGerencias() {
  const { data, error } = await supabase.from('horas_gerencias').select('*').order('nome');
  if (error) throw error;
  return data || [];
}

export async function createGerencia(nome) {
  const { data, error } = await supabase.from('horas_gerencias').insert({ nome }).select().single();
  if (error) throw error;
  return data;
}

export async function deleteGerencia(id) {
  const { error } = await supabase.from('horas_gerencias').delete().eq('id', id);
  if (error) throw error;
}

// ---- Projetos (por gerência) ----------------------------------------------
export async function fetchProjetos({ gerenciaId, incluirArquivados = false } = {}) {
  let q = supabase.from('horas_projetos').select('*').order('nome');
  if (gerenciaId) q = q.eq('gerencia_id', gerenciaId);
  if (!incluirArquivados) q = q.eq('arquivado', false);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

// Projetos visíveis ao usuário AO APONTAR. A RPC (SECURITY DEFINER) devolve os
// IDS já resolvidos, aplicando as duas regras de uma vez: a herança por área (os
// projetos da sua equipe + os das equipes dos gestores acima na árvore) e as
// exceções por pessoa de /horas/config/projetos, que podem tirar um projeto da
// área ou conceder um de fora dela. A leitura de horas_projetos continua livre
// (RLS `using(true)`) porque Registros/Dashboard precisam resolver o NOME de
// qualquer projeto do histórico — por isso o recorte vem da RPC, não da tabela.
export async function fetchProjetosVisiveis({ incluirArquivados = false } = {}) {
  const { data: vis, error: visErr } = await supabase.rpc('horas_projetos_visiveis');
  if (visErr) throw visErr;
  const ids = (vis || []).map((r) => (typeof r === 'string' ? r : r?.horas_projetos_visiveis)).filter(Boolean);
  if (!ids.length) return [];
  let q = supabase.from('horas_projetos').select('*').in('id', ids).order('nome');
  if (!incluirArquivados) q = q.eq('arquivado', false);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function createProjeto({ gerenciaId, nome, cliente, cor }) {
  const { data, error } = await supabase
    .from('horas_projetos')
    .insert({ gerencia_id: gerenciaId, nome, cliente: cliente || null, cor: cor || '#C44A28' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Obras do organograma que ainda não estão em horas_projetos, para a
 * Configuração da Área oferecer a importação.
 *
 * Por que isto existe: a carga de 2026-07-23 trouxe as 84 obras daquele dia e
 * declarou a manutenção manual daí em diante
 * (supabase_migration_carga_projetos_organograma.sql). O resultado é que obra
 * nova do organograma nunca aparecia em Apontar horas, em Horas Extras, no
 * campo "Projeto" da Mobilização nem no Adicional de Ausência — todos leem esta
 * tabela. Esta função é o que fecha essa distância sem mexer no histórico: os
 * apontamentos apontam para horas_projetos.id, então a tabela continua sendo a
 * tabela, e o organograma só diz o que falta nela.
 *
 * A comparação é por TEXTO do código, contra `origem_cod_phd` E `nome`: a carga
 * gravou os dois, e projeto criado à mão depois tem só o nome.
 *
 * Olha horas_projetos INTEIRA, não só a área selecionada (a leitura é livre,
 * RLS `using(true)`): obra que já existe na área de outro gestor não deve ser
 * oferecida de novo — duas linhas para a mesma obra dividem o apontamento dela
 * em duas.
 */
export async function obrasNaoCadastradas(obras) {
  const { data, error } = await supabase.from('horas_projetos').select('nome, origem_cod_phd');
  if (error) throw error;
  const jaTem = new Set();
  for (const p of data || []) {
    for (const k of [p.origem_cod_phd, p.nome]) {
      const c = String(k || '').trim().toUpperCase();
      if (c) jaTem.add(c);
    }
  }
  return (obras || []).filter((o) => !jaTem.has(o.codPhd.toUpperCase()));
}

/**
 * Cria em lote as obras escolhidas na área informada. `origem_cod_phd` marca a
 * procedência, que é o que permite a esta tela saber depois o que já veio do
 * organograma e o que foi criado à mão.
 */
export async function importarObras({ gerenciaId, obras }) {
  if (!gerenciaId || !obras?.length) return [];
  const { data, error } = await supabase
    .from('horas_projetos')
    .insert(obras.map((o) => ({
      gerencia_id: gerenciaId,
      nome: o.codPhd,
      cliente: o.cliente || null,
      cor: corDoProduto(o.produto),
      origem_cod_phd: o.codPhd,
    })))
    .select();
  if (error) throw error;
  return data || [];
}

export async function updateProjeto(id, patch) {
  const { error } = await supabase.from('horas_projetos').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteProjeto(id) {
  const { error } = await supabase.from('horas_projetos').delete().eq('id', id);
  if (error) throw error;
}

// ---- Campos do apontamento (por equipe) -----------------------------------
// Leitura livre (a pessoa precisa dos campos da PRÓPRIA equipe para apontar);
// a escrita é da liderança daquela área — quem garante é a RLS
// (app_private.pode_gerir_gerencia), igual aos projetos.
export async function fetchCamposEquipe(gerenciaId) {
  if (!gerenciaId) return [];
  const { data, error } = await supabase
    .from('horas_campos_apontamento')
    .select('*')
    .eq('gerencia_id', gerenciaId)
    .order('ordem')
    .order('criado_em');
  if (error) throw error;
  return (data || []).map(normalizarCampo);
}

export async function createCampoEquipe(gerenciaId, campo) {
  const { data, error } = await supabase
    .from('horas_campos_apontamento')
    .insert(paraBanco(campo, gerenciaId))
    .select()
    .single();
  if (error) throw error;
  return normalizarCampo(data);
}

export async function updateCampoEquipe(id, campo) {
  const { data, error } = await supabase
    .from('horas_campos_apontamento')
    .update(paraBanco(campo))
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return normalizarCampo(data);
}

export async function deleteCampoEquipe(id) {
  const { error } = await supabase.from('horas_campos_apontamento').delete().eq('id', id);
  if (error) throw error;
}

// Reordenar é só reescrever a coluna `ordem` dos campos que mudaram de lugar.
export async function reordenarCamposEquipe(campos) {
  for (const [i, c] of campos.entries()) {
    if (c.ordem === i) continue;
    const { error } = await supabase
      .from('horas_campos_apontamento')
      .update({ ordem: i })
      .eq('id', c.id);
    if (error) throw error;
  }
}

// Cria os campos de um modelo (ex.: MODELO_PADRAO) de uma vez, na ordem dada.
export async function criarCamposEmLote(gerenciaId, modelo) {
  const { data, error } = await supabase
    .from('horas_campos_apontamento')
    .insert(modelo.map((c, ordem) => paraBanco({ ...c, ordem }, gerenciaId)))
    .select();
  if (error) throw error;
  return (data || []).map(normalizarCampo);
}

// ---- Acesso a projetos (quem vê cada projeto no seletor do apontamento) ----
// Fonte da tela: a RPC devolve TODA pessoa ativa com a situação dela naquele
// projeto — `porArea` é o padrão herdado, `override` a exceção (null = não há) e
// `efetivo` o que vale hoje. Só a lista nominal de podeConfigurarHoras recebe
// linhas (a RPC é SECURITY DEFINER e expõe a empresa inteira).
export async function fetchAcessoProjeto(projetoId) {
  const { data, error } = await supabase.rpc('horas_acesso_projeto', { p_projeto: projetoId });
  if (error) throw error;
  return (data || []).map((r) => ({
    colaboradorId: r.colaborador_id,
    nome: r.nome || '',
    funcao: r.funcao || '',
    equipe: r.equipe || '',
    porArea: !!r.por_area,
    override: r.override === null || r.override === undefined ? null : !!r.override,
    efetivo: !!r.efetivo,
  }));
}

// Grava a exceção. Voltar ao padrão da área é APAGAR a linha (ver
// limparAcessoProjeto), não gravar o valor que a área já daria.
export async function setAcessoProjeto({ projetoId, colaboradorId, permitido, definidoPor }) {
  const { error } = await supabase.from('horas_projeto_acesso').upsert({
    projeto_id: projetoId,
    colaborador_id: colaboradorId,
    permitido,
    definido_por: definidoPor || null,
    definido_em: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function limparAcessoProjeto(projetoId, colaboradorId) {
  const { error } = await supabase
    .from('horas_projeto_acesso')
    .delete()
    .eq('projeto_id', projetoId)
    .eq('colaborador_id', colaboradorId);
  if (error) throw error;
}

// Marcar/desmarcar várias pessoas de uma vez ("Marcar todos"). Mesma regra da
// caixa individual: quem, com o alvo, volta ao que a área já daria tem a
// exceção APAGADA; o resto recebe a exceção. Uma ida ao banco para cada lado,
// e não uma por pessoa — 90 pessoas eram 90 requisições.
// Lotes de 200 ids: o delete vai com `in (...)` na URL, e a URL tem limite.
export async function definirAcessoEmMassa({ projetoId, pessoas, permitido, definidoPor }) {
  const apagar = pessoas.filter((p) => p.porArea === permitido).map((p) => p.colaboradorId);
  const gravar = pessoas.filter((p) => p.porArea !== permitido).map((p) => p.colaboradorId);
  const agora = new Date().toISOString();

  for (let i = 0; i < apagar.length; i += 200) {
    const { error } = await supabase
      .from('horas_projeto_acesso')
      .delete()
      .eq('projeto_id', projetoId)
      .in('colaborador_id', apagar.slice(i, i + 200));
    if (error) throw error;
  }
  if (gravar.length) {
    const { error } = await supabase.from('horas_projeto_acesso').upsert(
      gravar.map((colaboradorId) => ({
        projeto_id: projetoId,
        colaborador_id: colaboradorId,
        permitido,
        definido_por: definidoPor || null,
        definido_em: agora,
      }))
    );
    if (error) throw error;
  }
}

// ---- Apontamentos ---------------------------------------------------------
// Escopo agora segue a HIERARQUIA da Gestão de Pessoas (via RLS):
//   usuario                -> os próprios;
//   coordenador | gestor   -> o próprio + toda a subárvore abaixo (a RLS filtra);
//   admin/super            -> tudo (a RLS libera).
// Só o 'usuario' precisa do filtro explícito por colaborador; para a gestão
// deixamos a RLS devolver a subárvore. Filtro por intervalo limita o payload.
// Colunas que normalizeApont realmente usa. Era `select('*')`, e as três que
// sobravam custavam caro na escala do histórico importado: `criado_em` e
// `origem` nenhuma tela lê, e `ativ` é o legado mais antigo das atividades
// controladas — ZERO linhas das 44.576 têm algo nele, mas por ser NOT NULL
// default '{}' ele viajava como `"ativ":[]` em toda linha.
// Medido em 2025 (17.423 linhas): 9.249 kB de JSON com `*`, 6.869 kB assim.
const COLUNAS_LISTA = [
  'id', 'colaborador_id', 'gerencia_id', 'projeto_id', 'descricao',
  'inicio', 'fim', 'duracao_ms',
  // o catálogo fixo legado, que camposDoApontamento lê quando `campos` é vazio
  'sigla', 'tarefa', 'etiqueta', 'tarefa2', 'campos',
].join(', ');

// Paginado: o Supabase devolve no máximo 1000 linhas por consulta, e a equipe
// inteira passa disso em um mês (o dashboard chegou a mostrar "1000" cravado).
// A consulta é montada de novo a cada página porque .range() acumula no mesmo
// objeto; o id desempata o `inicio` para nenhuma linha pular entre páginas.
const PAGINA_APONT = 1000;

export async function fetchApontamentos({ role, colaboradorId, sinceTs, ateTs } = {}) {
  const montar = () => {
    let q = supabase
      .from('horas_apontamentos')
      .select(COLUNAS_LISTA)
      .order('inicio', { ascending: false })
      .order('id', { ascending: true });
    if (role !== 'coordenador' && role !== 'gestor') {
      q = q.eq('colaborador_id', colaboradorId ?? '00000000-0000-0000-0000-000000000000');
    }
    if (sinceTs != null) q = q.gte('inicio', new Date(sinceTs).toISOString());
    if (ateTs != null) q = q.lt('inicio', new Date(ateTs).toISOString()); // ateTs = início do dia seguinte
    return q;
  };
  const todos = [];
  for (let de = 0; ; de += PAGINA_APONT) {
    const { data, error } = await montar().range(de, de + PAGINA_APONT - 1);
    if (error) throw error;
    todos.push(...(data || []));
    if (!data || data.length < PAGINA_APONT) break;
  }
  return todos.map(normalizeApont);
}

// duracao_ms NÃO é enviada: o banco calcula (coluna gerada de fim - inicio).
export async function createApontamento({
  colaboradorId,
  gerenciaId,
  projetoId,
  campos,
  descricao,
  inicioTs,
  fimTs,
}) {
  const { data, error } = await supabase
    .from('horas_apontamentos')
    .insert({
      colaborador_id: colaboradorId,
      gerencia_id: gerenciaId || null,
      projeto_id: projetoId || null,
      campos: campos || [],
      descricao: descricao || null,
      inicio: new Date(inicioTs).toISOString(),
      fim: new Date(fimTs).toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeApont(data);
}

// Editar um apontamento já gravado. `duracao_ms` não é enviada: continua sendo
// coluna gerada (fim - inicio), então corrigir o horário recalcula sozinho.
// A RLS de update é a mesma da exclusão (o próprio, ou a subárvore da gestão).
export async function updateApontamento(id, { projetoId, gerenciaId, campos, descricao, inicioTs, fimTs }) {
  const { data, error } = await supabase
    .from('horas_apontamentos')
    .update({
      projeto_id: projetoId || null,
      gerencia_id: gerenciaId || null,
      campos: campos || [],
      descricao: descricao || null,
      inicio: new Date(inicioTs).toISOString(),
      fim: new Date(fimTs).toISOString(),
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return normalizeApont(data);
}

export async function deleteApontamento(id) {
  const { error } = await supabase.from('horas_apontamentos').delete().eq('id', id);
  if (error) throw error;
}

// ---- Colaboradores --------------------------------------------------------
// RPC devolve SÓ id/nome/função/papel/gerência (nunca salário/senha) e apenas
// para gerente (sua equipe + quem não tem gerência) e diretoria (todos).
export async function fetchColaboradores() {
  const { data, error } = await supabase.rpc('horas_colaboradores');
  if (error) throw error;
  return (data || []).map((c) => ({
    id: c.id,
    nome: c.nome,
    funcao: c.funcao,
    role: c.horas_role || 'usuario',
    gerenciaId: c.gerencia_id,
  }));
}

// Vincula/desvincula alguém de uma gerência. O PAPEL é editado em /portal-admin.
export async function setGerenciaColaborador(colaboradorId, gerenciaId) {
  const { error } = await supabase.rpc('horas_set_gerencia', {
    p_colaborador: colaboradorId,
    p_gerencia: gerenciaId || null,
  });
  if (error) throw error;
}

function normalizeApont(row) {
  return {
    id: row.id,
    colaboradorId: row.colaborador_id,
    gerenciaId: row.gerencia_id,
    projetoId: row.projeto_id,
    // [{ id, label, valor }] — já resolvendo os dois legados (o catálogo fixo em
    // sigla/tarefa/etiqueta/tarefa2 e as atividades controladas em `ativ`), para
    // as telas lidarem com um formato só.
    campos: camposDoApontamento(row),
    descricao: row.descricao || '',
    inicio: new Date(row.inicio).getTime(),
    fim: new Date(row.fim).getTime(),
    duracao: Number(row.duracao_ms) || 0,
  };
}

// ---------------------------------------------------------------------------
// Cronômetro em andamento — persistido no banco (horas_timer_ativo), 1 por
// colaborador. Segue em qualquer dispositivo. Persistimos o APONTAMENTO só ao
// encerrar (o timer vira uma linha em horas_apontamentos).
// ---------------------------------------------------------------------------
function normalizeTimer(row) {
  if (!row) return null;
  return {
    projetoId: row.projeto_id,
    campos: camposDoApontamento(row),
    descricao: row.descricao || '',
    inicio: new Date(row.inicio).getTime(),
  };
}

export async function fetchTimer(colaboradorId) {
  const { data, error } = await supabase
    .from('horas_timer_ativo')
    .select('*')
    .eq('colaborador_id', colaboradorId)
    .maybeSingle();
  if (error) throw error;
  return normalizeTimer(data);
}

export async function startTimer(colaboradorId, { projetoId, campos, descricao }) {
  const { data, error } = await supabase
    .from('horas_timer_ativo')
    .upsert({
      colaborador_id: colaboradorId,
      projeto_id: projetoId || null,
      campos: campos || [],
      descricao: descricao || null,
      inicio: new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw error;
  return normalizeTimer(data);
}

// Corrige o que está em andamento. `inicio` NÃO é tocado: o cronômetro segue
// contando de onde começou — quem está errado é a seleção, não a hora.
export async function updateTimer(colaboradorId, { projetoId, campos, descricao }) {
  const { data, error } = await supabase
    .from('horas_timer_ativo')
    .update({
      projeto_id: projetoId || null,
      campos: campos || [],
      descricao: descricao || null,
      atualizado_em: new Date().toISOString(),
    })
    .eq('colaborador_id', colaboradorId)
    .select()
    .single();
  if (error) throw error;
  return normalizeTimer(data);
}

// Encerra: lê o timer, remove a linha e devolve o registro para virar apontamento.
export async function stopTimer(colaboradorId) {
  const { data, error } = await supabase
    .from('horas_timer_ativo')
    .select('*')
    .eq('colaborador_id', colaboradorId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { error: delErr } = await supabase
    .from('horas_timer_ativo')
    .delete()
    .eq('colaborador_id', colaboradorId);
  if (delErr) throw delErr;
  return normalizeTimer(data);
}
