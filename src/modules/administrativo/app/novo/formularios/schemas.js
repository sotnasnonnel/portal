/**
 * Campos de cada serviço, transcritos de referencia/Exemplo.rev.xlsx.
 *
 * São DADOS, não componentes: um renderizador só desenha todos, então os 22
 * serviços saem iguais entre si e ninguém precisa lembrar de repetir estilo,
 * validação ou ordem. Mobilização e Saúde e segurança ficam de fora porque têm
 * lógica condicional (marcadores, campos que somem) que não cabe em tabela.
 *
 * Convenções, aplicadas a todos:
 * - A "Descrição" que aparece nas abas é a DESCRIÇÃO DO CHAMADO, que já é
 *   obrigatória no formulário. Não vira campo aqui — seria a mesma coisa duas
 *   vezes, escrita em dois lugares e lida em dois lugares.
 * - "Observação" é campo à parte, porque nas abas ela convive com a descrição.
 * - Anexo idem: é o do chamado.
 *
 * tipo: texto | texto_longo | numero | data | hora | datahora | selecao | selecao_multipla | sim_nao | pessoa | cep
 */

import { SCHEMA_PLANO_SAUDE, documentosDoPlano, motivoEscolhido } from './planoSaude.js';
import {
  LANCHE_OPCOES, LANCHE_OUTROS, LANCHE_DIAS_OUTROS, lanchePedeOutros, prazoDoPedido,
} from '../../../../../config/administrativo.js';
import { venceEmDiasUteis, paraIso } from '../../../../../utils/diasUteis.js';

const TIPOS_EQUIP_TI = ['Notebook', 'Desktop', 'Monitor', 'Teclado', 'Mouse', 'Headset'];

// A planilha escreve as opções separadas por hífen, como nos outros campos:
// "Quebra - infraestrutura (água-luz-infiltração)".
const TIPOS_MANUTENCAO = ['Quebra', 'Infraestrutura (água, luz, infiltração)'];

// Campos que se repetem literalmente em vários serviços.
const cc = (obrigatorio = true) => ({ chave: 'cc', rotulo: 'Centro de custo', tipo: 'texto', obrigatorio });
const observacao = () => ({ chave: 'observacao', rotulo: 'Observação', tipo: 'texto_longo', obrigatorio: false });
const placa = () => ({ chave: 'placa', rotulo: 'Placa', tipo: 'texto', obrigatorio: true });
const dataNecessidade = () => ({ chave: 'data_necessidade', rotulo: 'Data de necessidade', tipo: 'data', obrigatorio: true });

/**
 * Endereço de entrega do equipamento.
 *
 * Substituiu o campo "Localização" dos dois serviços de equipamento: um texto
 * livre ("obra do cliente", "escritório de BH") não entrega nada, e o Adm tinha
 * de perguntar o endereço por fora, chamado a chamado, com o equipamento
 * esperando a resposta. Pedir os dois seria pedir o mesmo duas vezes.
 *
 * Aqui o CEP puxa rua, bairro, cidade e estado do ViaCEP — então o que resta
 * digitar é justamente o que nenhuma consulta sabe: o número e o complemento.
 *
 * Os quatro campos do CEP ficam no esquema (e não escondidos no componente)
 * porque são DADO do pedido: a tela de detalhe os lê daqui para mostrar o
 * endereço a quem vai entregar.
 *
 * `grupo` faz o formulário desenhar o bloco junto, sob um subtítulo.
 */
const enderecoDaEntrega = () => [
  { chave: 'cep', rotulo: 'CEP', tipo: 'cep', obrigatorio: true, grupo: 'endereco' },
  { chave: 'logradouro', rotulo: 'Rua', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
  { chave: 'numero', rotulo: 'Número', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
  { chave: 'complemento', rotulo: 'Complemento', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
  { chave: 'bairro', rotulo: 'Bairro', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
  { chave: 'cidade', rotulo: 'Cidade', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
  { chave: 'uf', rotulo: 'Estado', tipo: 'texto', obrigatorio: true, grupo: 'endereco' },
];

// Uber e Correio pedem exatamente a mesma coisa: um deslocamento.
const deslocamento = () => [
  cc(),
  { chave: 'origem', rotulo: 'Origem', tipo: 'texto', obrigatorio: true },
  { chave: 'destino', rotulo: 'Destino', tipo: 'texto', obrigatorio: true },
  { chave: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
  { chave: 'horario', rotulo: 'Horário', tipo: 'hora', obrigatorio: true },
  { chave: 'justificativa', rotulo: 'Justificativa', tipo: 'texto_longo', obrigatorio: true },
];

/**
 * Documentos de quem vai dirigir.
 *
 * QUEM é o condutor já sai do seletor de pessoa acima — não se digita nome
 * aqui. O que falta é o que a locadora confere no balcão e o portal não guarda
 * de ninguém: CPF, CNH e a validade dela. Sem esses dados o Adm fechava a
 * reserva e voltava perguntando por fora, chamado a chamado.
 *
 * `grupo` faz o formulário desenhar os quatro juntos, sob um subtítulo.
 */
const documentosDoCondutor = () => [
  { chave: 'condutor_cpf', rotulo: 'CPF do condutor', tipo: 'texto', obrigatorio: true, grupo: 'condutor' },
  { chave: 'condutor_cnh', rotulo: 'Número da CNH', tipo: 'texto', obrigatorio: true, grupo: 'condutor' },
  // Validade é o que decide a retirada: CNH vencida, o carro não sai.
  { chave: 'condutor_cnh_validade', rotulo: 'Validade da CNH', tipo: 'data', obrigatorio: true, grupo: 'condutor' },
  { chave: 'condutor_telefone', rotulo: 'Telefone do condutor', tipo: 'texto', obrigatorio: true, grupo: 'condutor' },
];

/**
 * Dias entre a retirada e a devolução, ou null enquanto falta uma das duas.
 * As datas vêm do <input type="datetime-local"> sem fuso, e as duas são lidas
 * no mesmo fuso, então a diferença não escorrega.
 */
export function diasDaReserva(valores = {}) {
  const ini = new Date(valores.retirada_em);
  const fim = new Date(valores.devolucao_em);
  if (!valores.retirada_em || !valores.devolucao_em || Number.isNaN(ini.getTime()) || Number.isNaN(fim.getTime())) return null;
  return (fim - ini) / 86400000;
}

// Abaixo de 29 dias a locadora cobra diária com KM livre; a franquia mensal só
// existe no contrato mensal, e é aí que o Adm precisa saber qual pedir.
export const DIAS_LOCACAO_MENSAL = 29;
const reservaMensal = (valores) => (diasDaReserva(valores) ?? 0) >= DIAS_LOCACAO_MENSAL;

// Passagem e hospedagem repetem o bloco de identificação do viajante.
const viajante = (rotuloPessoa) => [
  { chave: 'pessoa_id', rotulo: rotuloPessoa, tipo: 'pessoa', obrigatorio: true },
  { chave: 'cpf', rotulo: 'CPF', tipo: 'texto', obrigatorio: true },
  { chave: 'rg', rotulo: 'RG', tipo: 'texto', obrigatorio: false },
  { chave: 'nascimento', rotulo: 'Data de nascimento', tipo: 'data', obrigatorio: false },
  { chave: 'contato', rotulo: 'Contato', tipo: 'texto', obrigatorio: true },
  { chave: 'email', rotulo: 'E-mail', tipo: 'texto', obrigatorio: false },
  cc(),
];

/**
 * A reunião cai antes do fim do prazo do pedido? O prazo conta de agora (o
 * lanche não passa por aprovação), em dias úteis. Compara só a data: pedir
 * hoje às 10h para amanhã às 10h está no limite, e não deve assustar ninguém.
 *
 * Avisa e não barra: o Atendimento às vezes dá conta, e quem pede em cima da
 * hora precisa saber que não é garantido, não ficar sem poder pedir.
 *
 * @param agora injetável para teste
 */
export function avisoDataDoLanche(valores = {}, agora = new Date()) {
  if (!valores.data) return '';
  const dias = prazoDoPedido('lanches', 'pedido-lanche', valores);
  const limite = paraIso(venceEmDiasUteis(agora, dias));
  if (!limite || valores.data >= limite) return '';
  const [ano, mes, dia] = limite.split('-');
  return `O prazo deste pedido é de ${dias} ${dias === 1 ? 'dia útil' : 'dias úteis'}: `
    + `ele fica garantido para reuniões a partir de ${dia}/${mes}/${ano}. `
    + 'Para antes disso, combine também direto com o Atendimento.';
}

export const SCHEMAS = {
  // ---------------- Compras ----------------
  'compra/solicitacao-compra': [
    cc(),
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: ['Produto', 'Serviço'] },
    { chave: 'valor_base', rotulo: 'Valor base', tipo: 'numero', formato: 'moeda', obrigatorio: true },
    dataNecessidade(),
    observacao(),
  ],

  // ---------------- Gestão de frota ----------------
  'frota/manutencao-veiculo-programada': [
    placa(),
    { chave: 'km_atual', rotulo: 'KM atual', tipo: 'numero', obrigatorio: true },
    { chave: 'data_manutencao', rotulo: 'Data da manutenção (prevista)', tipo: 'data', obrigatorio: true },
  ],
  'frota/manutencao-veiculo-corretiva': [
    placa(),
    { chave: 'km_atual', rotulo: 'KM atual', tipo: 'numero', obrigatorio: true },
    { chave: 'data_manutencao', rotulo: 'Data da manutenção (prevista)', tipo: 'data', obrigatorio: true },
    { chave: 'motivo', rotulo: 'Motivo', tipo: 'texto_longo', obrigatorio: true },
  ],
  'frota/recarga-ticket-log': [
    placa(),
    { chave: 'valor', rotulo: 'Valor', tipo: 'numero', formato: 'moeda', obrigatorio: true },
    { chave: 'motivo', rotulo: 'Motivo', tipo: 'texto_longo', obrigatorio: true },
    dataNecessidade(),
  ],
  // Quem vai dirigir é dado do contrato de locação, não detalhe: a locadora
  // emite o contrato no nome do condutor e a CNH tem de estar válida na
  // retirada. Sem esses campos o Adm abria o chamado e voltava perguntando.
  // `grupo` faz o formulário desenhar o bloco junto, com o atalho "Sou eu mesmo".
  'frota/reserva-veiculos': [
    cc(),
    // Quem vai dirigir. Sem isso o Adm não conseguia fechar a reserva com a
    // locadora e tinha que perguntar por fora, chamado a chamado.
    { chave: 'condutor_principal', rotulo: 'Condutor principal', tipo: 'pessoa', obrigatorio: true },
    { chave: 'condutor_adicional', rotulo: 'Condutor adicional (se houver)', tipo: 'pessoa' },
    { chave: 'local_retirada', rotulo: 'Local de retirada', tipo: 'texto', obrigatorio: true },
    { chave: 'retirada_em', rotulo: 'Data e horário de retirada', tipo: 'datahora', obrigatorio: true },
    { chave: 'local_devolucao', rotulo: 'Local da devolução', tipo: 'texto', obrigatorio: true },
    { chave: 'devolucao_em', rotulo: 'Data e horário da devolução', tipo: 'datahora', obrigatorio: true },
    // Só aparece (e só é exigido) na locação mensal: `aplica` esconde o campo
    // e o tira da validação enquanto a reserva tiver menos de 29 dias.
    {
      chave: 'km_mensal', rotulo: 'KM mensal', tipo: 'selecao', obrigatorio: true,
      opcoes: ['1.000 km/mês', '2.000 km/mês', '3.000 km/mês', '4.000 km/mês', '5.000 km/mês'],
      aplica: reservaMensal,
    },
    ...documentosDoCondutor(),
    observacao(),
  ],

  // ---------------- Uber e Correio ----------------
  'uber/viagem-uber': deslocamento(),
  'correio/correio': deslocamento(),

  // ---------------- Manutenção predial ----------------
  'manutencao-predial/manutencao-alojamento': [
    cc(),
    { chave: 'cidade', rotulo: 'Cidade', tipo: 'texto', obrigatorio: true },
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: TIPOS_MANUTENCAO },
    { chave: 'comodo', rotulo: 'Cômodo', tipo: 'texto', obrigatorio: true },
    dataNecessidade(),
  ],
  // Sede não pede CC nem data na planilha — não inventei os dois.
  'manutencao-predial/manutencao-sede': [
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: TIPOS_MANUTENCAO },
    { chave: 'comodo', rotulo: 'Cômodo', tipo: 'texto', obrigatorio: true },
  ],

  // ---------------- Manutenção & Instalação TI ----------------
  'ti/instalacao-software': [
    cc(),
    { chave: 'software', rotulo: 'Software', tipo: 'texto', obrigatorio: true },
    { chave: 'homologado', rotulo: 'Homologado', tipo: 'sim_nao', obrigatorio: true },
    dataNecessidade(),
    observacao(),
  ],
  // O Tipo aceita MAIS DE UM: pedir notebook, monitor e headset para a mesma
  // pessoa era um chamado por item, cada um com aprovação e prazo próprios —
  // três filas para uma entrega só.
  'ti/solicitacao-equipamentos': [
    cc(),
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao_multipla', obrigatorio: true, opcoes: TIPOS_EQUIP_TI },
    dataNecessidade(),
    ...enderecoDaEntrega(),
    observacao(),
  ],
  'ti/troca-equipamentos': [
    cc(),
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: TIPOS_EQUIP_TI },
    { chave: 'numero_serie', rotulo: 'Número de série', tipo: 'texto', obrigatorio: true },
    { chave: 'patrimonio', rotulo: 'Patrimônio', tipo: 'texto', obrigatorio: false },
    { chave: 'motivo', rotulo: 'Motivo', tipo: 'selecao', obrigatorio: true, opcoes: ['Upgrade', 'Quebra'] },
    dataNecessidade(),
    ...enderecoDaEntrega(),
    observacao(),
  ],
  'ti/liberacao-acessos': [
    { chave: 'tipo', rotulo: 'Tipo de acesso', tipo: 'selecao', obrigatorio: true, opcoes: ['Comum', 'VPN'] },
    { chave: 'pasta', rotulo: 'Qual pasta', tipo: 'texto', obrigatorio: false },
    { chave: 'nome_arquivo', rotulo: 'Nome do arquivo', tipo: 'texto', obrigatorio: false },
    observacao(),
  ],
  'ti/impressoras': [
    { chave: 'local_equipamento', rotulo: 'Local do equipamento', tipo: 'texto', obrigatorio: true },
    { chave: 'numero_serie', rotulo: 'Número de série da impressora', tipo: 'texto', obrigatorio: true },
    observacao(),
  ],
  'ti/manutencao-infraestrutura': [
    {
      chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true,
      opcoes: ['Internet', 'Infraestrutura', 'Backup', 'Acessórios'],
    },
    dataNecessidade(),
  ],
  'ti/verificacoes': [
    {
      chave: 'motivo', rotulo: 'Motivo', tipo: 'selecao', obrigatorio: true,
      opcoes: ['Reunião estratégica', 'Visitas'],
    },
    dataNecessidade(),
  ],

  // ---------------- Viagem e hospedagem ----------------
  'viagem-hospedagem/passagem': [
    ...viajante('Passageiro'),
    {
      chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true,
      opcoes: ['Aéreo', 'Rodoviário', 'Balsa', 'Trem', 'Outros'],
    },
    { chave: 'origem', rotulo: 'Origem', tipo: 'texto', obrigatorio: true },
    { chave: 'destino', rotulo: 'Destino', tipo: 'texto', obrigatorio: true },
    { chave: 'data_ida', rotulo: 'Data da ida', tipo: 'data', obrigatorio: true },
    { chave: 'data_volta', rotulo: 'Data da volta', tipo: 'data', obrigatorio: false },
    {
      chave: 'preferencia_horario', rotulo: 'Preferência de horário', tipo: 'selecao', obrigatorio: false,
      opcoes: ['Manhã', 'Tarde', 'Noite', 'Madrugada'],
    },
    observacao(),
  ],
  'viagem-hospedagem/hospedagem': [
    ...viajante('Hóspede'),
    { chave: 'local', rotulo: 'Local', tipo: 'texto', obrigatorio: true },
    { chave: 'check_in', rotulo: 'Data de check-in', tipo: 'data', obrigatorio: true },
    { chave: 'check_out', rotulo: 'Data de check-out', tipo: 'data', obrigatorio: true },
    observacao(),
  ],
  'viagem-hospedagem/vagas-alojamento-phd': [
    { chave: 'pessoa_id', rotulo: 'Profissional', tipo: 'pessoa', obrigatorio: true },
    cc(),
    { chave: 'entrada', rotulo: 'Entrada', tipo: 'data', obrigatorio: true },
    { chave: 'saida', rotulo: 'Saída', tipo: 'data', obrigatorio: false },
    { chave: 'local', rotulo: 'Local', tipo: 'texto', obrigatorio: true },
    observacao(),
  ],
  'viagem-hospedagem/locacao-imovel': [
    { chave: 'local', rotulo: 'Local', tipo: 'texto', obrigatorio: true },
    { chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: ['Apartamento', 'Casa'] },
    { chave: 'inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true },
    { chave: 'termino', rotulo: 'Término', tipo: 'data', obrigatorio: false },
    { chave: 'qtd_pessoas', rotulo: 'Quantidade de pessoas', tipo: 'numero', obrigatorio: true },
    {
      chave: 'publico', rotulo: 'Público', tipo: 'selecao', obrigatorio: false,
      opcoes: ['Masculino', 'Feminino', 'Misto'],
    },
    { chave: 'custo_previsto', rotulo: 'Custo previsto', tipo: 'numero', formato: 'moeda', obrigatorio: false },
    { chave: 'incluso_custo', rotulo: 'Incluso no custo', tipo: 'texto_longo', obrigatorio: false },
    observacao(),
  ],

  // ---------------- Lanches ----------------
  // A chave é `lanches`, e não `itens`: `itens` é o pedido de EPI, um array de
  // objetos que a tela do chamado esconde (CAMPOS_OCULTOS).
  'lanches/pedido-lanche': [
    {
      chave: 'lanches', rotulo: 'O que vai ser servido', tipo: 'selecao_multipla', obrigatorio: true,
      opcoes: LANCHE_OPCOES,
      avisoPor: (v) => (lanchePedeOutros(v)
        ? `Com "${LANCHE_OUTROS}" o prazo passa a ser de ${LANCHE_DIAS_OUTROS} dias úteis: são itens que precisam ser comprados.`
        : ''),
    },
    // Só aparece (e só é exigido) com "Outros" marcado.
    {
      chave: 'outros_itens', rotulo: 'O que mais precisa', tipo: 'texto_longo', obrigatorio: true,
      aplica: lanchePedeOutros,
    },
    { chave: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true, avisoPor: (v) => avisoDataDoLanche(v) },
    { chave: 'horario', rotulo: 'Horário', tipo: 'hora', obrigatorio: true },
    { chave: 'qtd_pessoas', rotulo: 'Quantidade de pessoas', tipo: 'numero', inteiro: true, minimo: 1, obrigatorio: true },
    { chave: 'sala', rotulo: 'Sala de reunião', tipo: 'texto', obrigatorio: true },
  ],

  // ---------------- Atendimento DP ----------------
  // Segue a planilha Estrutura_Chamados_DP_SLA_v3: Tipo → Plano → Motivo, e o
  // complemento que o motivo pede. Ver planoSaude.js.
  'dp/plano-saude': SCHEMA_PLANO_SAUDE,
  // Versão enxuta, para tirar os pedidos do e-mail já. O DP refina os campos
  // depois; o detalhe do pedido vai na descrição, e documento vai no anexo.
  'dp/ponto': [
    {
      chave: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true,
      opcoes: ['Ajuste de marcação', 'Abono', 'Banco de horas', 'Outros'],
    },
    { chave: 'data_referencia', rotulo: 'Data de referência', tipo: 'data', obrigatorio: true },
  ],
  'dp/beneficios': [
    {
      chave: 'beneficio', rotulo: 'Benefício', tipo: 'selecao', obrigatorio: true,
      opcoes: ['Vale-transporte', 'Vale-refeição / alimentação', 'Auxílio-creche', 'Outros'],
    },
  ],
  'dp/atualizacao-cadastral': [
    {
      chave: 'dados', rotulo: 'O que muda', tipo: 'selecao_multipla', obrigatorio: true,
      opcoes: ['Endereço', 'Dados bancários', 'Contato', 'Estado civil', 'Dependentes', 'Escolaridade', 'Outros'],
    },
  ],
};

export const schemaDoServico = (classe, servico) => SCHEMAS[`${classe}/${servico}`] || null;

/**
 * Descrição e anexo não são de todo serviço — a planilha só os pede em alguns,
 * e pedir "descreva a solicitação" depois de a pessoa já ter preenchido placa,
 * KM e data é ruído. Quem não estiver nas listas abaixo não mostra o campo.
 *
 * Os balcões gerais ("Outras demandas") aparecem nas duas: sem esquema próprio,
 * a descrição é o único lugar onde o pedido cabe.
 */
const COM_DESCRICAO = new Set([
  'mobilizacao/mobilizacao',
  'compra/solicitacao-compra',
  'manutencao-predial/manutencao-alojamento',
  'manutencao-predial/manutencao-sede',
  'ti/manutencao-infraestrutura',
  'ti/verificacoes',
  'saude-seguranca/epi',
  'saude-seguranca/uniforme',
  'saude-seguranca/outras-demandas',
  'frota/outras-demandas',
  'outras-demandas/outras-demandas',
  // DP: os campos só classificam o pedido; o que a pessoa quer vai aqui.
  'dp/plano-saude',
  'dp/ponto',
  'dp/beneficios',
  'dp/atualizacao-cadastral',
  'dp/outras-demandas',
]);

/**
 * Anexo é por EXCLUSÃO, e não por lista: todo serviço aceita arquivo, menos os
 * daqui. Assim um serviço novo já nasce podendo anexar — poder anexar e não
 * precisar é inofensivo; precisar e não poder trava o pedido.
 */
const SEM_ANEXO = new Set([
  'mobilizacao/mobilizacao',
]);

/**
 * Documentos que o serviço pede conforme o que foi preenchido, cada um com o
 * seu campo de anexo. Só o plano de saúde tem (aba "Documentos Obrigatórios"
 * da planilha do DP); nos demais fica o campo único de anexos, opcional.
 */
export function documentosDoServico(classe, servico, valores = {}) {
  if (`${classe}/${servico}` === 'dp/plano-saude') return documentosDoPlano(valores);
  return { documentos: [], aviso: '' };
}

/**
 * Rótulos dos campos dos formulários escritos em código. A tela de detalhe
 * mostra o que foi preenchido, e sem isto ela exibiria a chave crua
 * ("data_inicio_cliente") para quem só quer ler o pedido.
 */
const ROTULOS_CODIFICADOS = {
  movimento: 'Movimentação', profissional: 'Profissional', gestor: 'Gestor',
  cc: 'Centro de custo', projeto: 'Projeto', local_obra: 'Local da obra',
  data_inicio_cliente: 'Data de início no cliente', equipamentos: 'Equipamento e acessórios',
  softwares: 'Software', epis: 'EPI', uniforme: 'Uniforme',
  // contato_cliente fica pelos chamados de antes de 27/10/2026.
  contato_cliente: 'Contato do setor do cliente', devolucao: 'Há devolução',
  contato_nome: 'Nome do contato no cliente', contato_telefone: 'Telefone do contato',
  contato_email: 'E-mail do contato',
  desmob_data: 'Data da desmobilização',
  desmob_possui_cracha: 'Possui crachá', desmob_cracha_entregue: 'Crachá entregue ao cliente',
  possui_cracha: 'Possui crachá', cracha_entregue: 'Crachá entregue ao cliente',
  movimentacao_numero: 'Movimentação de origem', data_desmobilizacao: 'Data da desmobilização',
  devolucao_descricao: 'O que será devolvido', treinamentos: 'Treinamentos',
  tipo: 'Tipo', tipo_livre: 'Peças e tamanhos', motivo: 'Motivo',
  observacao: 'Observação',
  // Campos do plano de saúde antes da planilha do DP (até 27/11/2026).
  plano: 'Plano', beneficiario: 'Beneficiário',
  // `localizacao` saiu dos dois serviços de equipamento (virou o bloco de
  // endereço), mas NÃO pode sair daqui: continua sendo campo de Saúde e
  // segurança, a mobilização ainda o grava nos filhos que abre, e os chamados
  // antigos de TI o têm guardado. Sem a entrada, todos esses passariam a exibir
  // "localizacao" na tela de detalhe.
  localizacao: 'Localização',
  // Fica aqui como defesa: `itens` é renderizado por um bloco próprio na tela
  // do chamado (está em CAMPOS_OCULTOS), mas se um dia escapar para a lista
  // genérica é melhor sair "Itens solicitados" do que "itens".
  itens: 'Itens solicitados',
};

/** Rótulo de um campo gravado em chamados_adm.campos. */
export function rotuloDoCampo(classe, servico, chave) {
  const doSchema = (schemaDoServico(classe, servico) || []).find((c) => c.chave === chave);
  if (doSchema) return doSchema.rotulo;
  if (ROTULOS_CODIFICADOS[chave]) return ROTULOS_CODIFICADOS[chave];
  return chave.replace(/_/g, ' ');
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Data vinda de <input type="date"> é "2026-09-01" — texto, não instante.
 * Passar isso por `new Date()` interpreta como UTC e, no nosso fuso, exibe o
 * DIA ANTERIOR. Por isso a formatação é feita quebrando a string.
 */
const dataBr = (v) => {
  const [ano, mes, dia] = String(v).slice(0, 10).split('-');
  return (ano && mes && dia) ? `${dia}/${mes}/${ano}` : String(v);
};

/**
 * Formata o valor de um campo para leitura, usando o TIPO declarado no esquema
 * — não o formato do texto. Adivinhar pelo conteúdo erraria em campo de texto
 * que por acaso parece número (patrimônio, número de série).
 */
// Sim/não dos formulários escritos em código, gravados como 'sim'/'nao' (é o
// que o banco compara para ajustar as etapas de crachá). Sem esquema para
// declarar o tipo, a lista é explícita.
const SIM_NAO_CODIFICADOS = new Set([
  'desmob_possui_cracha', 'desmob_cracha_entregue', 'possui_cracha', 'cracha_entregue',
]);

export function formatarValorCampo(classe, servico, chave, valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (Array.isArray(valor)) return valor.join(', ');
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (SIM_NAO_CODIFICADOS.has(chave)) return valor === 'sim' ? 'Sim' : valor === 'nao' ? 'Não' : String(valor);
  if (chave === 'desmob_data') return dataBr(valor);

  const def = (schemaDoServico(classe, servico) || []).find((c) => c.chave === chave);

  if (def?.formato === 'moeda') {
    const n = Number(valor);
    return Number.isFinite(n) ? BRL.format(n) : String(valor);
  }
  if (def?.tipo === 'data') return dataBr(valor);
  if (def?.tipo === 'datahora') {
    const [d, h] = String(valor).split('T');
    return h ? `${dataBr(d)} ${h.slice(0, 5)}` : dataBr(d);
  }
  if (def?.tipo === 'hora') return String(valor).slice(0, 5);
  if (def?.tipo === 'sim_nao') return valor === 'sim' ? 'Sim' : 'Não';

  return String(valor);
}

/**
 * Campos internos que não fazem sentido exibir como dado do pedido.
 *
 * `itens` (o pedido de EPI/uniforme) entra aqui porque é um ARRAY DE OBJETOS e
 * formatarValorCampo faz `valor.join(', ')` em qualquer array — sairia
 * "[object Object]". A tela do chamado o renderiza numa tabela própria, com
 * quantidade e saldo.
 */
/** Chaves do serviço que guardam uma PESSOA — o valor é o id, não o nome. */
export function chavesDePessoa(classe, servico) {
  return (schemaDoServico(classe, servico) || [])
    .filter((c) => c.tipo === 'pessoa')
    .map((c) => c.chave);
}

/**
 * Campos que a tela de detalhe não desenha.
 *
 * `itens` é um array de objetos e sairia como "[object Object]" — tem bloco
 * próprio. `profissional_id` fica de fora porque a mobilização já grava o NOME
 * em `profissional`, e mostrar os dois seria a mesma informação duas vezes.
 * `projeto_id` sai pela mesma razão: é uuid (ou 'outro', quando a obra ainda
 * não está cadastrada) e o nome vai gravado em `projeto` ao lado.
 *
 * `pessoa_id` saiu daqui: agora `buscarChamado` resolve o nome, então o campo
 * mostra quem foi escolhido em vez de um UUID. Enquanto estava escondido, a
 * escolha do solicitante simplesmente sumia da tela, e as pessoas passaram a
 * repetir o nome na observação para contornar.
 */
export const CAMPOS_OCULTOS = new Set(['profissional_id', 'projeto_id', 'itens']);

export const usaDescricao = (classe, servico) => COM_DESCRICAO.has(`${classe}/${servico}`);

/**
 * Se a descrição e os anexos já podem aparecer. No plano de saúde, só depois
 * do motivo: antes dele a pessoa não sabe o que descrever nem o que anexar, e
 * a tela abria com tudo de uma vez. Nos demais serviços, sempre.
 */
export function detalhesLiberados(classe, servico, valores = {}) {
  if (`${classe}/${servico}` === 'dp/plano-saude') return !!motivoEscolhido(valores);
  return true;
}
export const usaAnexo = (classe, servico) => !SEM_ANEXO.has(`${classe}/${servico}`);

/** Campo de pessoa exige carregar a lista de colaboradores. */
export const schemaUsaPessoa = (schema) => (schema || []).some((c) => c.tipo === 'pessoa');

/** Estado inicial com todas as chaves presentes — evita input trocando de não-controlado para controlado. */
export const inicialDoSchema = (schema) => Object.fromEntries(
  (schema || []).map((c) => [c.chave, c.tipo === 'selecao_multipla' ? [] : '']),
);
