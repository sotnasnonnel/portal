import { supabase } from '../../../services/supabase';
// Reaproveita o upload das Requisições DP: ele carrega o tratamento de arquivo
// "só na nuvem" (OneDrive) e o retry de rede, que custaram caro para acertar.
// Duplicar aqui seria perder isso silenciosamente.
import { enviarArquivo } from '../../../pages/Gestor/requisicoes/uploadAnexo';
import { resolverPapeis, PapelNaoAtribuidoError } from '../../../services/alcadas';
import { avaliarAlcada, PAPEL_LABEL } from '../../../config/alcadas';
import {
  decidirAprovacao, cadeiaDoFluxo, juntarCadeias, papeisForaDaCadeia, escadaDoOrganograma,
  equipeDoOrganograma,
} from './alcadaAdm';
import { proximoStatusAoResponder, STATUS_ENCERRADOS } from './statusChamado';
import { venceEmISO } from './prazo';
import { contarNaoLidas } from './painel';
import { temAvaliacao } from './satisfacao';
import { desdobrarMobilizacao } from './desdobramento';
import {
  getClasse, getServico, prazoDoPedido, diasDoPrazo,
} from '../../../config/administrativo';
import { chavesDePessoa } from '../app/novo/formularios/schemas';
import { precisaDesmob, desmobDaMovimentacao } from '../app/novo/formularios/mobilizacao';
import { notificarChamadoAdm } from '../../../services/notificarChamadoAdm';
// Baixa de estoque no fechamento. A dependência é de mão única — o
// Atendimento importa do Estoque, nunca o contrário.
import { baixarChamado } from '../../estoque/lib/estoque';
import { movimentosDaBaixa } from './estoqueDoChamado';

export const BUCKET_ADM = 'chamados-adm-anexos';

/** Rótulo do serviço no catálogo — o assunto do chamado, como no resto do módulo. */
const rotuloDoServico = (classe, servico) => getServico(classe, servico)?.label || servico;

/**
 * Configuração do par (classe, serviço): atendente padrão, SLA e alçada.
 * Serviço ainda não cadastrado cai no padrão neutro — o chamado abre sem
 * técnico e sem prazo em vez de dar erro na cara do solicitante.
 */
export async function buscarConfigServico(classe, servico) {
  const { data, error } = await supabase
    .from('chamados_adm_config')
    .select('atendente_id, sla_dias_uteis, exige_aprovacao, aprovadores, campos_extras')
    .eq('classe', classe)
    .eq('servico', servico)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível ler a configuração do serviço: ${error.message}`);
  return data || {
    atendente_id: null, sla_dias_uteis: null, exige_aprovacao: false, aprovadores: [], campos_extras: [],
  };
}

/** Todas as configurações de uma vez — a tela de cadastro lista serviço a serviço. */
export async function listarConfigs() {
  const { data, error } = await supabase
    .from('chamados_adm_config')
    .select('classe, servico, atendente_id, sla_dias_uteis, exige_aprovacao, aprovadores, campos_extras');
  if (error) throw new Error(`Não foi possível carregar as configurações: ${error.message}`);
  return data || [];
}

/**
 * Pessoas para escolher nos campos do Atendimento. Vem por RPC porque a policy
 * de colaboradores não deixaria o admin do Adm listar a empresa inteira.
 *
 * `comCandidatos`: a RPC também devolve quem está em contratação (tela
 * Candidatos, pedido do André em 30/09/2026) — mas só a ABERTURA de chamado os
 * quer. Atendente de serviço e cadeia de aprovação usam o padrão, sem eles:
 * candidato não atende nem aprova nada. `rotulo` marca o candidato na lista;
 * `nome` continua limpo, porque é ele que vai gravado no chamado.
 */
export async function listarPessoas({ comCandidatos = false } = {}) {
  const { data, error } = await supabase.rpc('chamados_adm_pessoas');
  if (error) throw new Error(`Não foi possível carregar as pessoas: ${error.message}`);
  return (data || [])
    .filter((p) => comCandidatos || !p.candidato)
    .map((p) => ({ ...p, rotulo: p.candidato ? `${p.nome} (candidato)` : p.nome }));
}

/**
 * Projetos/obras do portal — a mesma tabela que o módulo Horas usa para
 * apontar. A leitura de horas_projetos é livre (RLS `using(true)`), então o
 * solicitante enxerga a lista inteira: aqui ele diz para ONDE o profissional
 * vai, e não é obrigado a apontar horas naquele projeto.
 *
 * Os arquivados ficam de fora: mobilizar alguém para obra encerrada é engano,
 * não escolha.
 */
export async function listarProjetos() {
  const { data, error } = await supabase
    .from('horas_projetos')
    .select('id, nome, cliente')
    .eq('arquivado', false)
    .order('nome');
  if (error) throw new Error(`Não foi possível carregar os projetos: ${error.message}`);
  return data || [];
}

/**
 * Local e clientes da última mobilização daquele CT, para o formulário se
 * preencher ao escolher o projeto. null quando o CT nunca teve mobilização.
 * Falha de rede não pode travar o chamado: devolve null e a pessoa digita.
 */
export async function dadosDaUltimaMobilizacao(codCt) {
  if (!codCt) return null;
  const { data, error } = await supabase.rpc('mobilizacao_dados_do_ct', { p_cod_ct: codCt });
  if (error) return null;
  return data?.[0] ?? null;
}

/**
 * Onde o profissional está hoje: cliente, obra, Código CT e contato da última
 * mobilização FINALIZADA dele, para a movimentação mostrar de onde ele sai.
 * Mesma regra da herança da desmobilização no banco. null quando não há
 * mobilização finalizada, ou se a consulta falhar — é informação de apoio e
 * não pode travar o chamado.
 */
export async function ondeEstaHoje(profissionalId) {
  if (!profissionalId) return null;
  const { data, error } = await supabase.rpc('mobilizacao_onde_esta', { p_profissional: profissionalId });
  if (error) return null;
  return data?.[0] ?? null;
}

/**
 * Time do Adm — os únicos que podem ser responsáveis por um chamado.
 *
 * Separado de `listarPessoas`, que devolve a empresa inteira: aquilo serve
 * para escolher aprovador, mas atribuir o chamado a alguém de fora do time o
 * tiraria da fila, e ele só reapareceria para essa pessoa.
 */
export async function listarTimeAdm() {
  const { data, error } = await supabase.rpc('chamados_adm_time');
  if (error) throw new Error(`Não foi possível carregar o time do Atendimento: ${error.message}`);
  return data || [];
}

/** Grava (ou cria) a configuração do serviço. Só admin do Adm passa pela RLS. */
export async function salvarConfigServico(classe, servico, dados) {
  const { error } = await supabase
    .from('chamados_adm_config')
    .upsert({ classe, servico, ...dados, updated_at: new Date().toISOString() },
      { onConflict: 'classe,servico' });
  if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
}

/** Nome da gerência de horas, que é como o centro de custo se chama aqui. */
async function nomeDaGerencia(gerenciaId) {
  if (!gerenciaId) return '';
  const { data, error } = await supabase
    .from('horas_gerencias')
    .select('nome')
    .eq('id', gerenciaId)
    .maybeSingle();
  if (error) return '';
  return data?.nome || '';
}

/**
 * Centro de custo do APROVADOR — o que vai gravado no chamado.
 *
 * Vem do organograma (colaboradores.horas_gerencia_id), não do teclado: a
 * pessoa digitava o CC à mão em quase todo formulário e cada um escrevia de um
 * jeito, o que inviabiliza qualquer relatório por centro de custo depois.
 *
 * É o do aprovador, e não o de quem pede: o gasto corre por conta de quem
 * avaliza. Quem aprova é a mesma `cabecaDaCadeia` da criação do chamado —
 * exceção cadastrada no Adm ou, na falta dela, a escada do organograma.
 *
 * A gerência dele só é legível pela RPC: a RLS de colaboradores libera a
 * própria linha e a subárvore abaixo, nunca o superior.
 *
 * Cai na gerência da própria pessoa quando não há a quem subir (topo da
 * hierarquia) ou quando a consulta falha, e devolve '' quando nem isso existe
 * — aí o campo volta a ser editável, em vez de travar num valor vazio.
 */
export async function buscarCentroDeCusto({ solicitanteId, classe, gerenciaPropriaId } = {}) {
  // Sem exceção cadastrada, o CC sai do organograma: a equipe do gerente da
  // escada. A gerência do Gestão de Horas é cadastrada à parte e desgarra.
  const doOrganograma = await equipePeloOrganograma(solicitanteId, classe);
  if (doOrganograma) return doOrganograma;

  const aprovador = await primeiroAprovador(solicitanteId, classe);
  if (aprovador) {
    const { data, error } = await supabase.rpc('chamados_adm_centro_custo', { p_pessoa: aprovador });
    if (!error && data) return data;
  }
  return nomeDaGerencia(gerenciaPropriaId);
}

/**
 * Equipe pelo organograma, tolerante a falha (só preenche um campo). Quando há
 * exceção cadastrada no Adm, o aprovador não é o da escada — devolve '' e o CC
 * segue o caminho antigo.
 */
async function equipePeloOrganograma(solicitanteId, classe) {
  if (!solicitanteId) return '';
  try {
    if (cadeiaDoFluxo(await buscarFluxos(solicitanteId), classe).length) return '';
    const [{ data: cadeia, error }, { data: equipes }] = await Promise.all([
      supabase.rpc('chamados_adm_cadeia', { p_solicitante: solicitanteId }),
      supabase.from('horas_gerencias').select('nome'),
    ]);
    if (error) return '';
    return equipeDoOrganograma(cadeia || [], (equipes || []).map((g) => g.nome));
  } catch {
    return '';
  }
}

/** Cabeça da cadeia, tolerante a falha: aqui ela só preenche um campo. */
async function primeiroAprovador(solicitanteId, classe) {
  if (!solicitanteId) return '';
  try {
    const { ids } = await cabecaDaCadeia(solicitanteId, classe);
    return ids[0] || '';
  } catch {
    return '';
  }
}

/**
 * Centros de custo disponíveis — são as gerências do organograma.
 *
 * Lista fechada de propósito: é o meio-termo entre travar o campo (que impede
 * destinar o gasto a outra área) e voltar ao texto livre (que foi o que
 * inviabilizou qualquer relatório por CC).
 */
export async function listarCentrosDeCusto() {
  const { data, error } = await supabase
    .from('horas_gerencias')
    .select('nome')
    .order('nome');
  if (error) throw new Error(`Não foi possível carregar os centros de custo: ${error.message}`);
  return (data || []).map((g) => g.nome).filter(Boolean);
}

/** Cadeias cadastradas do solicitante (a geral e as por classe). */
export async function buscarFluxos(solicitanteId) {
  const { data, error } = await supabase
    .from('chamados_adm_fluxos')
    .select('classe, aprovadores')
    .eq('solicitante_id', solicitanteId);
  if (error) throw new Error(`Não foi possível ler o fluxo de aprovação: ${error.message}`);
  return data || [];
}

/**
 * Erro de cadeia vazia. Tipado para a tela poder tratar diferente de uma falha
 * de rede: aqui não adianta tentar de novo, alguém precisa cadastrar.
 */
export class SemAprovadorError extends Error {
  constructor() {
    super('Este serviço exige aprovação, mas não há aprovador definido para você. '
      + 'Peça ao Atendimento para cadastrar seu fluxo ou seu gestor no organograma.');
    this.name = 'SemAprovadorError';
  }
}

/**
 * A faixa exige um papel que não existe acima do solicitante no organograma.
 *
 * Diferente de "papel sem ninguém": aqui existe gente com o cargo, só não na
 * cadeia desta pessoa. Cair nela seria mandar a compra para um gestor de outra
 * área — por isso bloqueia, e a mensagem diz que o conserto é no organograma.
 */
export class PapelForaDaCadeiaError extends Error {
  constructor(papeis = []) {
    const nomes = papeis.map((p) => PAPEL_LABEL[p] || p).join(', ');
    super(`Este pedido precisa da aprovação de ${nomes}, mas não há ninguém com essa `
      + 'função acima de você no organograma. Peça ao Atendimento para ajustar '
      + 'o organograma antes de reenviar.');
    this.name = 'PapelForaDaCadeiaError';
  }
}

/**
 * A escada do organograma: coordenador da pessoa e o gerente acima dele.
 *
 * Lê a cadeia crua pela RPC (a policy de colaboradores não deixa ninguém ver o
 * superior do próprio superior) e aplica a regra em `escadaDoOrganograma`.
 * Acompanha troca de gestor sozinho — cadastro pessoa a pessoa ficaria
 * desatualizado no primeiro remanejamento.
 */
async function escadaDoSolicitante(solicitanteId) {
  const { data, error } = await supabase.rpc('chamados_adm_cadeia', { p_solicitante: solicitanteId });
  if (error) throw new Error(`Não foi possível ler o organograma: ${error.message}`);
  return escadaDoOrganograma(data || []);
}

/**
 * Quem aprova ANTES de qualquer papel de alçada, em dois degraus:
 *
 *   1. cadeia própria do Adm, quando alguém cadastrou uma exceção;
 *   2. a escada do organograma — COORDENADOR da pessoa e, acima dele, o
 *      GERENTE. É o mesmo caminho do Gestão de Pessoas, agora deduzido do
 *      organograma em vez de cadastrado pessoa a pessoa.
 *
 * A cadeia do Gestão de Pessoas (`solicitacoes_rh_fluxos`) NÃO é mais somada:
 * ela carrega conferentes do DP, que não têm o que dizer sobre compra, frota ou
 * viagem — e só 23 das 134 pessoas tinham uma, o que fazia duas pessoas do
 * mesmo time passarem por cadeias de tamanhos diferentes.
 *
 * Devolve também as pessoas com nome e papel, para a tela de fluxos desenhar a
 * escada sem uma segunda ida ao banco.
 */
async function cabecaDaCadeia(solicitanteId, classe) {
  // Exceção cadastrada no próprio Adm manda em tudo: alguém a criou de
  // propósito para esta pessoa.
  const doAdm = cadeiaDoFluxo(await buscarFluxos(solicitanteId), classe);
  if (doAdm.length) return { ids: doAdm, origem: 'adm', pessoas: [] };

  const escada = await escadaDoSolicitante(solicitanteId);
  return { ids: escada.map((p) => p.id), origem: 'organograma', pessoas: escada };
}

/**
 * Quem está no topo da hierarquia não tem superior — e não é uma lacuna de
 * cadastro, é o fim da linha. Exigir aprovador dele travaria o CEO com um
 * "peça para cadastrar seu gestor" que ninguém pode atender.
 *
 * Checado pelo papel na tabela de alçadas, não por nome ou e-mail: quando a
 * cadeira trocar de ocupante, isto acompanha sozinho.
 */
async function ehTopoDaHierarquia(solicitanteId) {
  const { etapas } = await resolverPapeis(solicitanteId, ['CEO']);
  return etapas.some((e) => e.aprovadorId === solicitanteId
    || e.candidatos?.some((c) => c.id === solicitanteId));
}

/**
 * Cadeia efetiva do solicitante, COM NOMES — para a tela de fluxos mostrar o
 * que valeria hoje, e não uma promessa que o motor não cumpre.
 *
 * Usa exatamente a mesma `cabecaDaCadeia` da criação do chamado: se as duas
 * lógicas divergissem, a tela viraria documentação errada de si mesma.
 */
export async function previewCadeiaEfetiva(solicitanteId, classe) {
  const { ids, origem, pessoas } = await cabecaDaCadeia(solicitanteId, classe);
  if (!ids.length) return { origem, pessoas: [] };
  // A escada já vem nomeada da RPC do organograma; só a exceção cadastrada
  // chega como ids soltos e precisa de uma segunda consulta.
  if (pessoas.length) return { origem, pessoas };

  const { data } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
  const nomes = new Map((data || []).map((p) => [p.id, p.nome]));
  return { origem, pessoas: ids.map((id) => ({ id, nome: nomes.get(id) || '—' })) };
}

/**
 * Resolve QUEM aprova. A escada do organograma (coordenador → gerente) vale nos
 * dois casos; no serviço com gasto ela vem PRIMEIRO e a faixa de valor entra
 * depois, somando.
 *
 * Devolve a lista ordenada de ids. Lança com mensagem pronta quando a alçada
 * exige um papel que não tem ninguém atrás — deixar passar seria pior do que
 * bloquear, porque o chamado seguiria sem a aprovação que a regra exige.
 */
export async function resolverAprovadores({ classe, servico, campos, exigeAprovacao, solicitanteId }) {
  const decisao = decidirAprovacao({ classe, servico, campos, exigeAprovacao });
  if (decisao.modo === 'nenhum') return { aprovadores: [], decisao };
  if (decisao.erro) throw new Error(decisao.erro);

  if (decisao.modo === 'fluxo') {
    const { ids: aprovadores, origem } = await cabecaDaCadeia(solicitanteId, classe);

    if (!aprovadores.length) {
      // Topo da hierarquia decide sozinho; qualquer outro sem cadeia é lacuna
      // de cadastro e o chamado NÃO abre. Deixar seguir transformaria "exige
      // aprovação" em letra morta, que é justamente o furo que isto corrige.
      if (await ehTopoDaHierarquia(solicitanteId)) {
        return { aprovadores: [], decisao: { ...decisao, origem: 'topo' } };
      }
      throw new SemAprovadorError();
    }
    return { aprovadores, decisao: { ...decisao, origem } };
  }

  // Alçada: o motor devolve PAPÉIS; a RPC traduz papel → pessoa subindo a cadeia.
  const avaliacao = avaliarAlcada({ tabela: decisao.tabela, valor: decisao.valor });
  const { etapas, lacunas } = await resolverPapeis(solicitanteId, avaliacao.papeis);
  if (lacunas.length) throw new PapelNaoAtribuidoError(lacunas);

  // Papel de cadeia resolvido fora dela é pior do que papel não resolvido: o
  // chamado seguiria para alguém de outra área, com aparência de normalidade.
  const foraDaCadeia = papeisForaDaCadeia(etapas);
  if (foraDaCadeia.length) throw new PapelForaDaCadeiaError(foraDaCadeia);

  // Papel de GRUPO volta com aprovadorId nulo (qualquer um do grupo agiria).
  // Aqui ele colapsa na primeira pessoa, como o DP faz hoje — a tabela de
  // etapas do Adm exige um aprovador nomeado.
  const daAlcada = etapas.map((e) => e.aprovadorId || e.candidatos?.[0]?.id).filter(Boolean);

  // A escada da pessoa decide ANTES da faixa: coordenador e gerente avalizam o
  // pedido, e só então ele sobe para quem responde pelo valor. Abaixo de
  // R$ 20.000 a faixa não pede ninguém, então a cadeia é só a escada.
  //
  // Ausência de cabeça NÃO bloqueia aqui — diferente do fluxo comum: acima de
  // R$ 20.000 a faixa já garante aprovador, e exigir gestor travaria justamente
  // quem está no topo da hierarquia.
  const cabeca = await cabecaDaCadeia(solicitanteId, classe);
  const aprovadores = juntarCadeias(cabeca.ids, daAlcada);

  if (!aprovadores.length && !(await ehTopoDaHierarquia(solicitanteId))) {
    throw new SemAprovadorError();
  }
  return {
    aprovadores,
    decisao: { ...decisao, papeis: avaliacao.papeis, rotulo: avaliacao.rotulo, origem: cabeca.origem },
  };
}

/**
 * A trava do POP 9.1 chega como violação de RLS, que é ilegível para o usuário.
 * Mas a policy tem DUAS condições — a avaliação pendente e o solicitante ser
 * você mesmo — e antes qualquer violação virava "avalie o chamado anterior",
 * mandando a pessoa procurar uma avaliação que podia não existir.
 *
 * Por isso a pendência é confirmada antes de acusá-la, e o número entra na
 * mensagem: sem ele, não dá para saber qual chamado avaliar.
 */
async function traduzirErroInsert(msg, solicitanteId) {
  if (!/row-level security/i.test(msg || '')) {
    return `Não foi possível abrir o chamado: ${msg}`;
  }
  const pendente = await buscarAvaliacaoPendente(solicitanteId);
  if (pendente) {
    return `O chamado #${pendente.numero} foi fechado e ainda espera sua avaliação. `
      + 'Avalie-o em Meus chamados para poder abrir um novo.';
  }
  return 'Não foi possível abrir o chamado: seu usuário não tem permissão para '
    + 'abrir chamados em nome de outra pessoa. Se o erro persistir, avise o Atendimento.';
}

/**
 * Abre o chamado: sobe os anexos, grava o envelope e monta a cadeia de
 * aprovação quando o serviço tem alçada.
 *
 * O SLA segue o POP (passo 10): serviço COM alçada nasce 'aguardando_aprovacao'
 * e o relógio só começa na decisão do gerente; sem alçada, o chamado já nasce
 * 'aberto' e o vencimento conta da criação.
 *
 * Devolve { chamado, atendenteNome } — o nome alimenta o aviso do passo 5.
 */
export async function criarChamado({
  classe, servico, assunto, natureza, descricao, campos = {}, arquivos = [], solicitanteId,
  config = null, origemChamadoId = null, colaboradorId = null,
}) {
  // O formulário já carregou a config para desenhar os campos extras; reusar
  // evita uma segunda ida ao banco no momento do envio.
  const cfg = config || await buscarConfigServico(classe, servico);

  // Cadeia de aprovação: a escada do organograma (coordenador → gerente) e,
  // nos serviços de gasto, a faixa de valor somada a ela. Serviço que exige
  // aprovação e não tem ninguém atrás lança — a lista só chega aqui vazia
  // quando o serviço realmente dispensa aprovação.
  //
  // Resolvido ANTES do upload de propósito: barrar depois de subir os arquivos
  // deixaria anexo órfão no bucket e teria feito quem está em link de obra
  // esperar o upload inteiro para só então ouvir que o chamado não abre.
  const { aprovadores } = await resolverAprovadores({
    classe, servico, campos, exigeAprovacao: cfg.exige_aprovacao === true, solicitanteId,
  });
  const exigeAprovacao = aprovadores.length > 0;

  const anexos = [];
  for (const item of arquivos) {
    // Item é um File, ou { arquivo, documento } quando o serviço pede documento
    // a documento (plano de saúde): o rótulo vai junto, e a tela do chamado
    // mostra "CPF — arquivo.pdf" para o DP não abrir um por um.
    const file = item instanceof Blob ? item : item.arquivo;
    const documento = item instanceof Blob ? '' : item.documento;
    // Sequencial de propósito: o upload já tem retry próprio e subir tudo de uma
    // vez atrapalha quem está em VPN/link fraco de obra.
    const enviado = await enviarArquivo(BUCKET_ADM, file);
    anexos.push(documento ? { ...enviado, documento } : enviado);
  }

  // Prazo do pedido (lanche: 1 ou 3 dias conforme o que foi marcado) ou o da
  // configuração. O do pedido vai gravado no chamado: aprovar, liberar e o
  // gatilho de ausência do banco recalculam o vencimento, e precisam do mesmo
  // número que o solicitante viu na tela.
  const doPedido = prazoDoPedido(classe, servico, campos);
  const dias = doPedido ?? cfg.sla_dias_uteis;
  const agora = new Date();
  const vence = exigeAprovacao ? null : venceEmISO(agora, dias);

  const { data: chamado, error } = await supabase
    .from('chamados_adm')
    .insert({
      classe,
      servico,
      assunto,
      natureza,
      descricao: descricao.trim(),
      campos,
      anexos,
      solicitante_id: solicitanteId,
      atendente_id: cfg.atendente_id,
      exige_aprovacao: exigeAprovacao,
      status: exigeAprovacao ? 'aguardando_aprovacao' : 'aberto',
      sla_vence_em: vence,
      // Só no serviço que define o prazo pelo pedido; nos demais a coluna fica
      // nula e vale a configuração, como sempre valeu.
      ...(doPedido ? { sla_dias_uteis: doPedido } : {}),
      // Só vai no insert quando existe: chamado avulso não tem origem, e mandar
      // a coluna com null em todo insert acoplaria o fluxo comum a esta feature.
      ...(origemChamadoId ? { origem_chamado_id: origemChamadoId } : {}),
      // Para quem é o chamado (ver paraQuem.js). O gatilho do SLA lê esta
      // coluna no insert: se a pessoa estiver ausente, o prazo vai para a volta.
      ...(colaboradorId ? { colaborador_id: colaboradorId } : {}),
    })
    .select('id, numero, status, atendente_id')
    .single();
  if (error) throw new Error(await traduzirErroInsert(error.message, solicitanteId));

  // A cadeia inteira, na ordem: quem vem primeiro decide primeiro, e o chamado
  // só é liberado quando não sobrar etapa pendente.
  if (exigeAprovacao) {
    const { error: erroEtapas } = await supabase.from('chamados_adm_etapas').insert(
      aprovadores.map((aprovadorId, i) => ({
        chamado_id: chamado.id,
        ordem: i + 1,
        aprovador_id: aprovadorId,
      })),
    );
    // O chamado já existe e não há transação entre as duas gravações: falhar
    // aqui deixava um chamado "aguardando aprovação" SEM ninguém para aprovar —
    // estado sem saída, que ninguém aprova e ninguém fecha. Aconteceu uma vez
    // (chamado #41, 31/08/2026) e só apareceu 25 dias depois, quando o Adm
    // tentou fechá-lo.
    //
    // Por isso a compensação: o chamado volta para 'aberto', com o prazo
    // normal, e segue para o atendimento sem a aprovação. É melhor do que a
    // alternativa — um pedido que fica parado para sempre —, e o aviso diz o
    // que aconteceu, para quem recebeu poder cobrar a liberação por fora.
    if (erroEtapas) {
      await supabase
        .from('chamados_adm')
        .update({
          status: 'aberto',
          exige_aprovacao: false,
          analise_em: new Date().toISOString(),
          sla_vence_em: venceEmISO(new Date(), dias),
        })
        .eq('id', chamado.id);
      throw new Error(
        `O chamado #${chamado.numero} foi aberto, mas a cadeia de aprovação não foi criada `
        + `(${erroEtapas.message}). Ele seguiu direto para o atendimento, sem aprovação — `
        + 'avise o time do Atendimento.',
      );
    }
  }

  // Pela RPC, não por select direto: a policy colaboradores_select só libera a
  // própria linha e a equipe, então o solicitante comum não leria o nome do
  // técnico — e o aviso do passo 5 sairia sem o nome, calado.
  //
  // Técnico e cadeia de aprovação vão na MESMA chamada: são a mesma pergunta
  // ("como se chamam estas pessoas?") e separá-las custaria uma ida a mais.
  const paraNomear = [chamado.atendente_id, ...aprovadores].filter(Boolean);
  const nomes = new Map();
  if (paraNomear.length) {
    const { data } = await supabase.rpc('nomes_colaboradores', { p_ids: paraNomear });
    (data || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  const atendenteNome = nomes.get(chamado.atendente_id) || '';
  // Na ordem em que vão decidir — quem abriu precisa saber por quem o pedido
  // passa, e em que sequência. Sem isso, dois pedidos parecidos com valores
  // diferentes caem em aprovadores diferentes e parece defeito do sistema.
  const aprovadoresNomes = aprovadores.map((id) => nomes.get(id)).filter(Boolean);

  // Aviso ao aprovador da vez: sem e-mail, ele só descobriria se abrisse a tela.
  // Sem aprovação o chamado já nasce na fila, e quem precisa saber é o técnico —
  // o solicitante não tem nada a fazer e não é avisado de nada aqui.
  if (exigeAprovacao) notificarChamadoAdm(chamado.id, 'aprovacao');
  else notificarChamadoAdm(chamado.id, 'atendimento');

  return { chamado, atendenteNome, aprovadoresNomes };
}

/**
 * Abre a mobilização e, junto, os chamados dos adicionais escolhidos.
 *
 * A mobilização continua inteira, como foi preenchida. Os adicionais viram
 * pedidos próprios no serviço de TI ou de Saúde e segurança, para que quem
 * aprova equipamento não precise abrir mobilizações de pessoa para achar o que
 * lhe cabe.
 *
 * TUDO é validado antes de qualquer gravação. Não há transação entre inserts
 * pelo cliente, então a única defesa contra "mobilização gravada e filhos pela
 * metade" é descobrir cedo que um deles não passaria — tipicamente por falta de
 * aprovador. Se algo escapar mesmo assim, o pai já existe e o erro diz quais
 * filhos ficaram de fora, com o número do pai para não perdê-lo de vista.
 *
 * @returns {{chamado, atendenteNome, filhos: Array<{numero, classe, servico}>}}
 */
export async function criarMobilizacaoComAdicionais({
  assunto, natureza, descricao, campos = {}, solicitanteId, config = null, colaboradorId = null,
}) {
  const filhos = desdobrarMobilizacao(campos);

  // Movimentação com saída: a Desmobilização é um chamado PRÓPRIO, e não filho
  // — o gatilho só abre processo para chamado sem origem, e a saída precisa do
  // processo dela. O aprovador é o do serviço de mobilização, conferido aqui
  // pelo mesmo motivo dos adicionais: antes de gravar qualquer coisa.
  const comDesmob = precisaDesmob(campos);
  let configDesmob = null;
  if (comDesmob) {
    configDesmob = config || await buscarConfigServico('mobilizacao', 'mobilizacao');
    await resolverAprovadores({
      classe: 'mobilizacao',
      servico: 'mobilizacao',
      campos: desmobDaMovimentacao(campos),
      exigeAprovacao: configDesmob.exige_aprovacao === true,
      solicitanteId,
    });
  }

  // Configuração de cada filho, buscada uma vez só e reaproveitada no insert.
  const preparados = [];
  for (const filho of filhos) {
    const cfg = await buscarConfigServico(filho.classe, filho.servico);
    // Lança quando falta aprovador — de propósito, ANTES de gravar o pai.
    await resolverAprovadores({
      classe: filho.classe,
      servico: filho.servico,
      campos: filho.campos,
      exigeAprovacao: cfg.exige_aprovacao === true,
      solicitanteId,
    });
    preparados.push({ ...filho, config: cfg });
  }

  const pai = await criarChamado({
    classe: 'mobilizacao',
    servico: 'mobilizacao',
    assunto,
    natureza,
    descricao,
    campos,
    arquivos: [],          // mobilização não tem anexo
    solicitanteId,
    config,
    colaboradorId,
  });

  const criados = [];
  const falhas = [];
  for (const filho of preparados) {
    try {
      const { chamado } = await criarChamado({
        classe: filho.classe,
        servico: filho.servico,
        assunto: rotuloDoServico(filho.classe, filho.servico),
        natureza,
        descricao: filho.descricao,
        campos: filho.campos,
        arquivos: [],
        solicitanteId,
        config: filho.config,
        origemChamadoId: pai.chamado.id,
        // Os adicionais são do mesmo profissional: a folga dele também adia
        // o notebook e o EPI, não só a mobilização.
        colaboradorId,
      });
      criados.push({ numero: chamado.numero, classe: filho.classe, servico: filho.servico });
    } catch (e) {
      falhas.push(`${rotuloDoServico(filho.classe, filho.servico)} (${e.message})`);
    }
  }

  if (comDesmob) {
    try {
      const { chamado } = await criarChamado({
        classe: 'mobilizacao',
        servico: 'mobilizacao',
        assunto: 'Desmobilização',
        natureza,
        descricao: `Saída da obra atual, pela movimentação #${pai.chamado.numero}.`,
        campos: desmobDaMovimentacao(campos, pai.chamado.numero),
        arquivos: [],
        solicitanteId,
        config: configDesmob,
        colaboradorId,
      });
      criados.push({ numero: chamado.numero, classe: 'mobilizacao', servico: 'mobilizacao', rotulo: 'Desmobilização' });
    } catch (e) {
      falhas.push(`Desmobilização (${e.message})`);
    }
  }

  if (falhas.length) {
    throw new Error(
      `A mobilização foi aberta com o número #${pai.chamado.numero}, mas estes pedidos `
      + `não puderam ser abertos junto: ${falhas.join('; ')}. `
      + 'Abra-os pelo catálogo ou avise o time do Atendimento.',
    );
  }

  return { ...pai, filhos: criados };
}

/**
 * Chamados do solicitante. `fechados` separa as duas listas do POP
 * (passos 6 e 7), que têm colunas diferentes.
 */
export async function listarMeusChamados(solicitanteId, { fechados = false } = {}) {
  const query = supabase
    .from('chamados_adm')
    .select('id, numero, classe, servico, assunto, status, criado_em, analise_em, sla_vence_em, fechado_em, atendente_id')
    .eq('solicitante_id', solicitanteId);

  // Reprovado conta como encerrado: ordenar por `fechado_em` o jogaria para o
  // fim, porque reprovação grava `analise_em` e deixa `fechado_em` nulo.
  const { data, error } = fechados
    ? await query.in('status', STATUS_ENCERRADOS).order('updated_at', { ascending: false })
    : await query.not('status', 'in', `(${STATUS_ENCERRADOS.join(',')})`)
      .order('criado_em', { ascending: false });
  if (error) throw new Error(`Não foi possível carregar seus chamados: ${error.message}`);

  // Nome do técnico (coluna "Técnico" nas duas listas). Tem que sair pela RPC
  // nomes_colaboradores: o atendente não é subordinado do solicitante, então a
  // policy colaboradores_select devolveria nada e a coluna ficaria vazia.
  const ids = [...new Set((data || []).map((c) => c.atendente_id).filter(Boolean))];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  const naoLidas = await contarNaoLidasPorChamado(
    (data || []).map((c) => c.id), { meuId: solicitanteId, souSolicitante: true },
  );
  return (data || []).map((c) => ({
    ...c, atendenteNome: nomes.get(c.atendente_id) || '', naoLidas: naoLidas[c.id] || 0,
  }));
}

/**
 * Libera para atendimento um chamado que ficou preso sem cadeia de aprovação.
 *
 * A saída de emergência do estado impossível descrito em `abrirChamado`: se a
 * compensação de lá também falhar (o navegador fechou no meio, por exemplo), o
 * chamado fica travado e só o banco resolveria. Com isto, o time do Atendimento
 * resolve pela própria tela.
 *
 * Não decide nada em nome de ninguém: só vale quando NÃO HÁ etapa alguma, e é
 * por isso que a condição vai também no `.eq('status', ...)` — se a cadeia
 * existir, o caminho é aprovar, não liberar.
 */
export async function liberarSemAprovacao(chamadoId) {
  const { data: chamado } = await supabase
    .from('chamados_adm')
    .select('classe, servico, numero, campos')
    .eq('id', chamadoId)
    .maybeSingle();
  const cfg = chamado ? await buscarConfigServico(chamado.classe, chamado.servico) : null;
  const dias = chamado ? diasDoPrazo(chamado.classe, chamado.servico, chamado.campos, cfg?.sla_dias_uteis) : null;

  const { data, error } = await supabase
    .from('chamados_adm')
    .update({
      status: 'aberto',
      exige_aprovacao: false,
      analise_em: new Date().toISOString(),
      sla_vence_em: venceEmISO(new Date(), dias),
      updated_at: new Date().toISOString(),
    })
    .eq('id', chamadoId)
    .eq('status', 'aguardando_aprovacao')
    .select('id');
  if (error) throw new Error(`Não foi possível liberar o chamado: ${error.message}`);
  if (!data?.length) throw new Error('O chamado não pôde ser liberado — recarregue a tela.');
}

/**
 * Chamados esperando a MINHA aprovação (POP, passo 10).
 *
 * Duas consultas em vez de um join: a lista sai das etapas (onde está o meu
 * nome), e o envelope vem depois por id. Buscar direto em chamados_adm com
 * status 'aguardando_aprovacao' traria também os meus próprios pedidos — a RLS
 * me deixa ver o que eu abri.
 */
export async function listarAprovacoesPendentes(colaboradorId) {
  const { data: minhas, error } = await supabase
    .from('chamados_adm_etapas')
    .select('id, ordem, chamado_id')
    .eq('aprovador_id', colaboradorId)
    .eq('status', 'pendente');
  if (error) throw new Error(`Não foi possível carregar as aprovações: ${error.message}`);
  if (!minhas?.length) return [];

  // Numa cadeia, só é a minha vez se não houver etapa pendente ANTES da minha —
  // senão o segundo aprovador veria o chamado antes de o primeiro decidir.
  const { data: pendentes } = await supabase
    .from('chamados_adm_etapas')
    .select('chamado_id, ordem')
    .in('chamado_id', minhas.map((e) => e.chamado_id))
    .eq('status', 'pendente');
  const menorPendente = new Map();
  (pendentes || []).forEach((e) => {
    const atual = menorPendente.get(e.chamado_id);
    if (atual === undefined || e.ordem < atual) menorPendente.set(e.chamado_id, e.ordem);
  });
  const etapas = minhas.filter((e) => menorPendente.get(e.chamado_id) === e.ordem);
  if (!etapas.length) return [];

  const { data: chamados, error: erroChamados } = await supabase
    .from('chamados_adm')
    .select('id, numero, classe, servico, assunto, descricao, campos, anexos, criado_em, solicitante_id, status')
    .in('id', etapas.map((e) => e.chamado_id))
    .eq('status', 'aguardando_aprovacao')
    .order('criado_em', { ascending: true });
  if (erroChamados) throw new Error(`Não foi possível carregar os chamados: ${erroChamados.message}`);

  const ids = [...new Set((chamados || []).map((c) => c.solicitante_id))];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }

  const etapaPorChamado = new Map(etapas.map((e) => [e.chamado_id, e]));
  return (chamados || []).map((c) => ({
    ...c,
    etapaId: etapaPorChamado.get(c.id)?.id,
    solicitanteNome: nomes.get(c.solicitante_id) || '',
  }));
}

/**
 * Decide a etapa e move o chamado. É aqui que o relógio do SLA começa: o POP é
 * explícito em que o prazo conta a partir da aprovação, não da abertura.
 *
 * UPDATE barrado pela RLS não dá erro no Postgres — dá zero linhas. Por isso
 * todo update abaixo usa .select() e trata lista vazia como falha; sem isso o
 * aprovador veria "aprovado" com o chamado intacto.
 */
export async function decidirChamado({ chamadoId, etapaId, aprovar, justificativa = '' }) {
  const agora = new Date();
  const { data: etapaOk, error: erroEtapa } = await supabase
    .from('chamados_adm_etapas')
    .update({
      status: aprovar ? 'aprovada' : 'reprovada',
      justificativa: justificativa.trim() || null,
      decidido_em: agora.toISOString(),
    })
    .eq('id', etapaId)
    .select('id');
  if (erroEtapa) throw new Error(`Não foi possível registrar a decisão: ${erroEtapa.message}`);
  if (!etapaOk?.length) throw new Error('A decisão não foi registrada — você não é o aprovador desta etapa.');

  // Reprovou: encerra o chamado, sem prazo a contar.
  if (!aprovar) {
    const { data, error } = await supabase
      .from('chamados_adm')
      .update({ status: 'reprovado', analise_em: agora.toISOString(), updated_at: agora.toISOString() })
      .eq('id', chamadoId)
      .select('id');
    if (error) throw new Error(`Não foi possível reprovar o chamado: ${error.message}`);
    if (!data?.length) throw new Error('A reprovação não foi gravada no chamado.');
    notificarChamadoAdm(chamadoId, 'decidido');
    return { status: 'reprovado' };
  }

  // Cadeia com mais de uma etapa: só libera quando não sobrar pendente.
  const { data: pendentes } = await supabase
    .from('chamados_adm_etapas')
    .select('id')
    .eq('chamado_id', chamadoId)
    .eq('status', 'pendente');
  // Ainda há etapa adiante: avisa o PRÓXIMO aprovador, não o solicitante.
  if (pendentes?.length) {
    notificarChamadoAdm(chamadoId, 'aprovacao');
    return { status: 'aguardando_aprovacao' };
  }

  const { data: chamado } = await supabase
    .from('chamados_adm').select('classe, servico, campos').eq('id', chamadoId).maybeSingle();
  const cfg = chamado ? await buscarConfigServico(chamado.classe, chamado.servico) : null;
  const vence = venceEmISO(agora, chamado
    ? diasDoPrazo(chamado.classe, chamado.servico, chamado.campos, cfg?.sla_dias_uteis)
    : null);

  const { data, error } = await supabase
    .from('chamados_adm')
    .update({
      status: 'aberto',
      analise_em: agora.toISOString(),
      sla_vence_em: vence,
      updated_at: agora.toISOString(),
    })
    .eq('id', chamadoId)
    .select('id');
  if (error) throw new Error(`Não foi possível liberar o chamado: ${error.message}`);
  if (!data?.length) throw new Error('A aprovação não foi gravada no chamado.');
  // Dois avisos, para dois lados: o solicitante soube que o pedido passou, e o
  // técnico soube que tem trabalho. Só o primeiro existia, e por isso o chamado
  // chegava calado na fila de quem ia executar.
  notificarChamadoAdm(chamadoId, 'decidido');
  notificarChamadoAdm(chamadoId, 'atendimento');
  return { status: 'aberto' };
}

/** Um chamado com tudo que a tela de detalhe mostra. */
export async function buscarChamado(id) {
  const { data, error } = await supabase
    .from('chamados_adm')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível abrir o chamado: ${error.message}`);
  if (!data) return null;

  // Campo do tipo 'pessoa' guarda só o id. Sem resolver o nome aqui, o detalhe
  // mostraria um UUID — foi por isso que esses campos acabaram escondidos, e o
  // efeito era a escolha do solicitante sumir da tela. Vai na MESMA consulta
  // dos nomes do solicitante e do responsável.
  const idsDePessoa = chavesDePessoa(data.classe, data.servico)
    .map((chave) => data.campos?.[chave])
    .filter(Boolean);

  const ids = [...new Set(
    [data.solicitante_id, data.atendente_id, data.colaborador_id, ...idsDePessoa].filter(Boolean),
  )];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  const { data: avaliacao } = await supabase
    .from('chamados_adm_avaliacoes').select('*').eq('chamado_id', id).maybeSingle();
  const ausencias = await buscarAusenciasDosChamados([id]);

  return {
    ...data,
    solicitanteNome: nomes.get(data.solicitante_id) || '',
    atendenteNome: nomes.get(data.atendente_id) || '',
    colaboradorNome: nomes.get(data.colaborador_id) || '',
    ausencias: ausencias[id] || [],
    // id -> nome, para a tela trocar o UUID pelo nome de quem foi escolhido.
    nomesDosCampos: Object.fromEntries(nomes),
    avaliacao: avaliacao || null,
  };
}

/**
 * Folga de Campo e Ausência Programada do colaborador de cada chamado, entre a
 * abertura e o fechamento: { [chamadoId]: [{ tipo, data_inicio, data_fim }] }.
 *
 * Silenciosa de propósito: é informação de apoio, e uma falha aqui não pode
 * derrubar a fila nem o detalhe do chamado.
 */
export async function buscarAusenciasDosChamados(chamadoIds) {
  if (!chamadoIds?.length) return {};
  const { data, error } = await supabase.rpc('chamados_adm_ausencias', { p_chamados: chamadoIds });
  if (error) return {};
  const porChamado = {};
  (data || []).forEach(({ chamado_id: id, ...a }) => { (porChamado[id] ||= []).push(a); });
  return porChamado;
}

/**
 * Base dos indicadores: tudo que eu enxergo, sem filtro de status.
 *
 * O recorte é da RLS, não daqui — o time do Adm recebe a empresa inteira e
 * quem só abre chamado recebe os próprios. Por isso a tela precisa dizer de
 * quem são os números que está mostrando.
 */
export async function listarParaIndicadores() {
  const { data, error } = await supabase
    .from('chamados_adm')
    // id/numero/assunto vêm junto para o painel poder ABRIR a lista por trás
    // de um indicador — "3 vencidos" sem dizer quais não leva ninguém a agir.
    .select('id, numero, assunto, classe, servico, status, criado_em, analise_em, sla_vence_em, fechado_em');
  if (error) throw new Error(`Não foi possível carregar os indicadores: ${error.message}`);
  return (data || []).map((c) => ({
    ...c,
    classeLabel: getClasse(c.classe)?.label || c.classe,
    servicoLabel: rotuloDoServico(c.classe, c.servico),
  }));
}

/**
 * Fila do time do Adm. `apenasMeus` filtra pelos que estão no meu nome; sem
 * isso, mostra tudo que ainda não fechou — inclusive o que não tem atendente,
 * que é justamente o que ninguém está olhando.
 *
 * `incluirEncerrados` traz também fechado, reprovado e cancelado. Fica DE FORA
 * por padrão de propósito — a fila é a lista de trabalho do dia —, mas
 * precisava existir: o chamado encerrado continua recebendo mensagem (e o
 * e-mail correspondente), e quem recebia o aviso não achava o chamado em tela
 * nenhuma do módulo.
 */
export async function listarFila(colaboradorId, { apenasMeus = false, incluirEncerrados = false } = {}) {
  let q = supabase
    .from('chamados_adm')
    .select('id, numero, classe, servico, assunto, status, criado_em, sla_vence_em, solicitante_id, atendente_id')
    .order('criado_em', { ascending: true });
  if (!incluirEncerrados) q = q.not('status', 'in', `(${STATUS_ENCERRADOS.join(',')})`);
  if (apenasMeus) q = q.eq('atendente_id', colaboradorId);

  const { data, error } = await q;
  if (error) throw new Error(`Não foi possível carregar a fila: ${error.message}`);

  const ids = [...new Set((data || []).flatMap((c) => [c.solicitante_id, c.atendente_id]).filter(Boolean))];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  const chamadoIds = (data || []).map((c) => c.id);
  const [naoLidas, ausencias] = await Promise.all([
    contarNaoLidasPorChamado(chamadoIds, { meuId: colaboradorId, souSolicitante: false }),
    buscarAusenciasDosChamados(chamadoIds),
  ]);
  return (data || []).map((c) => ({
    ...c,
    solicitanteNome: nomes.get(c.solicitante_id) || '',
    atendenteNome: nomes.get(c.atendente_id) || '',
    naoLidas: naoLidas[c.id] || 0,
    ausencias: ausencias[c.id] || [],
  }));
}

/**
 * Quantas mensagens de cada chamado ainda não foram lidas por mim.
 *
 * Uma consulta só para a lista inteira: uma por chamado transformaria a fila
 * em dezenas de idas ao banco. A RLS já esconde a nota interna de quem é
 * solicitante, então o número sai certo para os dois lados.
 */
export async function contarNaoLidasPorChamado(chamadoIds, { meuId, souSolicitante }) {
  if (!chamadoIds?.length) return {};
  const { data, error } = await supabase
    .from('chamados_adm_interacoes')
    .select('chamado_id, autor_id, lida_solicitante_em, lida_atendente_em')
    .in('chamado_id', chamadoIds);
  if (error) return {};   // contador é enfeite: não vale derrubar a lista por ele

  const porChamado = {};
  for (const id of chamadoIds) {
    porChamado[id] = contarNaoLidas(
      (data || []).filter((i) => i.chamado_id === id),
      { meuId, souSolicitante },
    );
  }
  return porChamado;
}

/**
 * Chamados do quadro. Diferente da fila, traz também os encerrados — a coluna
 * "Concluído" existe para mostrar o que saiu, mas limitada aos recentes, senão
 * ela cresce para sempre e domina a tela.
 */
export async function listarQuadro(colaboradorId, { apenasMeus = false, souTime = false, diasConcluidos = 15 } = {}) {
  const corte = new Date(Date.now() - diasConcluidos * 24 * 3600 * 1000).toISOString();
  let q = supabase
    .from('chamados_adm')
    // `campos` vem junto por causa do CC, que mora dentro dele (chave 'cc').
    .select('id, numero, classe, servico, assunto, status, criado_em, sla_vence_em, fechado_em, solicitante_id, atendente_id, campos')
    .or(`status.not.in.(fechado,reprovado,cancelado),updated_at.gte.${corte}`)
    .order('criado_em', { ascending: true });
  if (apenasMeus) q = q.eq('atendente_id', colaboradorId);

  const { data, error } = await q;
  if (error) throw new Error(`Não foi possível carregar o quadro: ${error.message}`);

  const ids = [...new Set((data || []).flatMap((c) => [c.atendente_id, c.solicitante_id]).filter(Boolean))];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  // Quem não é do time do Adm está olhando o quadro como SOLICITANTE: a coluna
  // de leitura a consultar é a outra.
  const naoLidas = await contarNaoLidasPorChamado(
    (data || []).map((c) => c.id), { meuId: colaboradorId, souSolicitante: !souTime },
  );
  return (data || []).map((c) => ({
    ...c,
    atendenteNome: nomes.get(c.atendente_id) || '',
    solicitanteNome: nomes.get(c.solicitante_id) || '',
    cc: c.campos?.cc || '',
    naoLidas: naoLidas[c.id] || 0,
  }));
}

/**
 * Cadeia de aprovação do chamado, com os nomes resolvidos. A RLS já libera a
 * cadeia inteira para quem participa dela — solicitante, aprovadores e time do Adm.
 */
export async function listarEtapas(chamadoId) {
  const { data, error } = await supabase
    .from('chamados_adm_etapas')
    .select('id, ordem, aprovador_id, status, justificativa, decidido_em')
    .eq('chamado_id', chamadoId)
    .order('ordem', { ascending: true });
  if (error) throw new Error(`Não foi possível carregar o fluxo de aprovação: ${error.message}`);

  const ids = [...new Set((data || []).map((e) => e.aprovador_id).filter(Boolean))];
  const nomes = {};
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => { nomes[p.id] = p.nome; });
  }
  return { etapas: data || [], nomes };
}

/** Conversa do chamado. A RLS já esconde a nota interna de quem é solicitante. */
export async function listarInteracoes(chamadoId) {
  const { data, error } = await supabase
    .from('chamados_adm_interacoes')
    .select('*')
    .eq('chamado_id', chamadoId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Não foi possível carregar as mensagens: ${error.message}`);

  const ids = [...new Set((data || []).map((i) => i.autor_id))];
  const nomes = new Map();
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => nomes.set(p.id, p.nome));
  }
  return (data || []).map((i) => ({ ...i, autorNome: nomes.get(i.autor_id) || '' }));
}

/**
 * Eventos do chamado (gravados por trigger). Resolve os nomes num lote só:
 * o autor de cada evento e, na atribuição, o técnico que entrou.
 */
export async function listarEventos(chamadoId) {
  const { data, error } = await supabase
    .from('chamados_adm_eventos')
    .select('*')
    .eq('chamado_id', chamadoId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Não foi possível carregar o histórico: ${error.message}`);

  const ehUuid = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
  const ids = [...new Set((data || []).flatMap((e) => [
    e.autor_id,
    // Em 'atribuido' o de/para guardam ids; nos demais eventos são status.
    e.tipo === 'atribuido' ? e.para : null,
    e.tipo === 'atribuido' ? e.de : null,
  ]).filter(ehUuid))];

  const nomes = {};
  if (ids.length) {
    const { data: pessoas } = await supabase.rpc('nomes_colaboradores', { p_ids: ids });
    (pessoas || []).forEach((p) => { nomes[p.id] = p.nome; });
  }
  return { eventos: data || [], nomes };
}

export async function enviarInteracao({ chamadoId, autorId, mensagem, interna = false, arquivos = [] }) {
  const anexos = [];
  for (const file of arquivos) anexos.push(await enviarArquivo(BUCKET_ADM, file));

  const { data, error } = await supabase
    .from('chamados_adm_interacoes')
    .insert({ chamado_id: chamadoId, autor_id: autorId, mensagem: mensagem.trim(), interna, anexos })
    .select('id')
    .single();
  if (error) throw new Error(`Não foi possível enviar a mensagem: ${error.message}`);
  return data;
}

/**
 * Envia a mensagem e move o chamado de estado: responder passa a bola.
 *
 * A mudança de estado é secundária — se ela falhar, a mensagem já foi enviada e
 * não faz sentido derrubar a ação inteira por causa do status.
 */
export async function responder({ chamado, autorId, mensagem, interna = false, arquivos = [], souSolicitante }) {
  await enviarInteracao({ chamadoId: chamado.id, autorId, mensagem, interna, arquivos });

  if (!interna) notificarChamadoAdm(chamado.id, 'mensagem');

  const novo = proximoStatusAoResponder({ statusAtual: chamado.status, souSolicitante, interna });
  if (!novo) return { status: chamado.status };

  const { data } = await supabase
    .from('chamados_adm')
    .update({ status: novo, updated_at: new Date().toISOString() })
    .eq('id', chamado.id)
    .select('id');
  return { status: data?.length ? novo : chamado.status };
}

/** Marca como lidas as mensagens do outro lado. Silencioso: é conveniência. */
export async function marcarLidas(chamadoId, { souSolicitante }) {
  const campo = souSolicitante ? 'lida_solicitante_em' : 'lida_atendente_em';
  await supabase
    .from('chamados_adm_interacoes')
    .update({ [campo]: new Date().toISOString() })
    .eq('chamado_id', chamadoId)
    .is(campo, null);
}

// UPDATE barrado pela RLS não dá erro, dá zero linhas — por isso todo update
// abaixo confere o retorno em vez de confiar na ausência de erro.
const exigirLinha = (data, erro, mensagem) => {
  if (erro) throw new Error(`${mensagem}: ${erro.message}`);
  if (!data?.length) throw new Error(`${mensagem}: você não tem permissão para esta ação.`);
};

/** O atendente puxa o chamado para si (ou o admin reatribui). */
export async function assumirChamado(chamadoId, atendenteId) {
  return definirResponsavel(chamadoId, atendenteId, 'Não foi possível assumir o chamado');
}

/**
 * Troca o responsável pelo atendimento. `atendenteId` nulo devolve o chamado à
 * fila sem dono.
 *
 * Mesma gravação de `assumirChamado` — o que muda é a mensagem quando a RLS
 * recusa: "não foi possível assumir" seria enganoso para quem está colocando o
 * chamado no nome de outra pessoa. O histórico registra a troca sozinho, por
 * gatilho no banco.
 */
export async function definirResponsavel(chamadoId, atendenteId, msg = 'Não foi possível trocar o responsável') {
  const { data, error } = await supabase
    .from('chamados_adm')
    .update({ atendente_id: atendenteId || null, updated_at: new Date().toISOString() })
    .eq('id', chamadoId)
    .select('id');
  exigirLinha(data, error, msg);
}

/** Fechamento com a "Resolução da solicitação" do passo 9 do POP. */
export async function fecharChamado(chamadoId, resolucao) {
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('chamados_adm')
    .update({ status: 'fechado', fechado_em: agora, resolucao: resolucao.trim(), updated_at: agora })
    .eq('id', chamadoId)
    .select('id');
  exigirLinha(data, error, 'Não foi possível fechar o chamado');
  notificarChamadoAdm(chamadoId, 'fechado');
}

/**
 * Cancela o chamado — o pedido não vai ser atendido, e não porque foi resolvido.
 *
 * O status `cancelado` já existia no vocabulário e já contava como encerrado em
 * toda parte, mas nada no sistema o gravava: quem pedia cancelamento escrevia
 * na conversa e o chamado ficava aberto para sempre, ou era fechado como se
 * tivesse sido atendido — o que suja o indicador de SLA.
 *
 * O motivo é obrigatório: é o que o solicitante lê para saber que o pedido dele
 * morreu e por quê. Vai no mesmo campo da resolução, e a tela troca o rótulo.
 *
 * Grava `fechado_em` porque é quando o chamado terminou. Não contamina o SLA:
 * `fechouNoPrazo` só julga status 'fechado'. E não trava a abertura de novos
 * chamados, porque a exigência de avaliação também olha só 'fechado'.
 */
export async function cancelarChamado(chamadoId, motivo) {
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('chamados_adm')
    .update({
      status: 'cancelado', fechado_em: agora, resolucao: motivo.trim(), updated_at: agora,
    })
    .eq('id', chamadoId)
    .select('id');
  exigirLinha(data, error, 'Não foi possível cancelar o chamado');
  notificarChamadoAdm(chamadoId, 'fechado');
}

/**
 * Fechamento de chamado de EPI/uniforme COM baixa no estoque, na mesma
 * transação (RPC estoque_baixa_chamado). Ou os dois acontecem, ou nenhum:
 * fechar sem baixar deixa o saldo mentindo, e baixar sem fechar entrega o
 * material num chamado que continua aberto.
 *
 * ATENÇÃO: aqui NÃO se usa `exigirLinha`. Ele existe porque UPDATE barrado por
 * RLS devolve zero linhas sem erro; a RPC usa `raise exception` e devolve erro
 * de verdade, já com a mensagem escrita para o usuário (ela nomeia o item que
 * faltou). Embrulhar a mensagem aqui só a pioraria.
 *
 * `linhas` vem de lib/estoqueDoChamado.js; sem nenhum item para baixar, use
 * `fecharChamado` — é o caminho de todos os outros serviços.
 */
export async function fecharChamadoComBaixa(chamadoId, resolucao, linhas) {
  const movs = movimentosDaBaixa(linhas);
  // Quem avisa o solicitante é a própria baixarChamado — a tela de Saída do
  // Estoque fecha chamado pelo mesmo caminho, e notificar aqui mandaria e-mail
  // em dobro por um lado e nenhum pelo outro.
  return baixarChamado(chamadoId, resolucao, movs);
}

/** Reabertura pelo solicitante. O prazo de 3 dias é garantido por trigger. */
export async function reabrirChamado(chamadoId, reaberturas = 0) {
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('chamados_adm')
    .update({
      status: 'aberto', fechado_em: null, reaberto_em: agora,
      reaberturas: reaberturas + 1, updated_at: agora,
    })
    .eq('id', chamadoId)
    .select('id');
  if (error && /3 dias/i.test(error.message)) {
    throw new Error('O prazo de 3 dias para reabrir este chamado já passou.');
  }
  exigirLinha(data, error, 'Não foi possível reabrir o chamado');
}

/** Pesquisa de satisfação (POP 9). Nota ruim exige comentário — o banco confere. */
export async function avaliarChamado(chamadoId, nota, comentario = '') {
  const { error } = await supabase
    .from('chamados_adm_avaliacoes')
    .insert({ chamado_id: chamadoId, nota, comentario: comentario.trim() || null });
  if (error) {
    if (/comentario_obrigatorio/i.test(error.message)) {
      throw new Error('Para esta nota é obrigatório escrever um comentário.');
    }
    throw new Error(`Não foi possível registrar a avaliação: ${error.message}`);
  }
}

/** Bucket é privado: o download sai por URL assinada, não por link público. */
export async function urlDoAnexo(path, segundos = 120) {
  const { data, error } = await supabase.storage.from(BUCKET_ADM).createSignedUrl(path, segundos);
  if (error) throw new Error(`Não foi possível abrir o anexo: ${error.message}`);
  return data.signedUrl;
}

/**
 * Todas as avaliações, com a classe e o serviço do chamado — a RLS já limita ao
 * time do Adm e aos envolvidos, e a tela que consome isto é só de admin.
 */
export async function listarAvaliacoes() {
  const { data, error } = await supabase
    .from('chamados_adm_avaliacoes')
    .select('nota, comentario, avaliado_em, chamados_adm(id, numero, assunto, classe, servico)')
    .order('avaliado_em', { ascending: false });
  if (error) throw new Error(`Não foi possível carregar as avaliações: ${error.message}`);
  return (data || []).map((a) => ({
    nota: a.nota,
    comentario: a.comentario,
    avaliado_em: a.avaliado_em,
    // O chamado vem junto para a lista de observações abrir o caso: ler "não
    // resolveram nada" sem poder ir ao chamado não ajuda quem vai atuar.
    chamadoId: a.chamados_adm?.id || null,
    numero: a.chamados_adm?.numero ?? null,
    assunto: a.chamados_adm?.assunto || '',
    classe: a.chamados_adm?.classe || '',
    servico: a.chamados_adm?.servico || '',
  }));
}

/** Chamado fechado e ainda não avaliado trava a abertura de novos (POP 9.1). */
export async function buscarAvaliacaoPendente(solicitanteId) {
  const { data, error } = await supabase
    .from('chamados_adm')
    .select('id, numero, assunto, fechado_em, chamados_adm_avaliacoes(id)')
    .eq('solicitante_id', solicitanteId)
    .eq('status', 'fechado')
    .order('fechado_em', { ascending: true });
  if (error) return null;
  return (data || []).find((c) => !temAvaliacao(c.chamados_adm_avaliacoes)) || null;
}
