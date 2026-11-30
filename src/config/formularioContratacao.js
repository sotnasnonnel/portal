/**
 * Schema único do Formulário de Contratação (Formalização de Admissão).
 * Dirige render, validação e payload. `mostrar(form)` controla campos condicionais.
 * tipos: 'date' | 'text' | 'number' | 'bool' (Sim/Não) | 'radio' | 'checkbox'
 */
export const MOTIVOS_AJUDA_CUSTO = [
  'Alimentação',
  'Alojamento',
  // Pedido da Ana Claudia (05/10/2026). Coluna própria:
  // supabase_migration_contratacao_ajuda_transporte.sql.
  'Transporte',
  'Complemento de Salário | Retirada',
];

// "Não haverá ajuda de custo" saiu da lista: estes campos só aparecem depois de
// a pergunta 12 ser respondida com Sim, então a opção se contradizia.
const temMotivo = (motivo) => (f) =>
  f.ajuda_custo === true && Array.isArray(f.motivos_ajuda_custo) && f.motivos_ajuda_custo.includes(motivo);

export const CAMPOS = [
  { id: 'data_preenchimento', n: 1, label: 'Data de preenchimento do formulário', tipo: 'date', obrigatorio: true },
  { id: 'nome_profissional', n: 2, label: 'Nome do profissional selecionado', tipo: 'text', maiusculas: true, obrigatorio: true },
  { id: 'telefone', n: 3, label: 'Telefone de contato do profissional', tipo: 'text', obrigatorio: true },
  { id: 'email', n: 4, label: 'E-mail de contato do profissional', tipo: 'text', obrigatorio: true },
  { id: 'cidade_estado', n: 5, label: 'Cidade e Estado em que o profissional irá atuar', tipo: 'text', obrigatorio: true },
  { id: 'gerente_area', n: 6, label: 'Gerente da área', tipo: 'text', obrigatorio: true },
  { id: 'gestor_responsavel', n: 7, label: 'Gestor responsável pela oportunidade', tipo: 'text', obrigatorio: true },
  // `obra`: lista do organograma com escape para digitar (components/UI/CampoObra.jsx).
  // Era texto livre, e chegava "ADMB-CT27", "AURA-CT07-ENBH", "Engenharia
  // Digital", "N/A" no mesmo campo — é o que obriga o agrupamento por projeto
  // em Aprovar/Acompanhar a adivinhar o cliente pela sigla (requisicoes/projetos.js).
  { id: 'codigo_proposta_projeto', n: 8, label: 'Código da(o) proposta/projeto', tipo: 'obra', obrigatorio: true },
  { id: 'codigo_vaga', n: 9, label: 'Código da Vaga (solicitar ao RH)', tipo: 'text', obrigatorio: true },
  { id: 'cargo_nivel', n: 10, label: 'Cargo e Nível', tipo: 'text', obrigatorio: true },
  { id: 'remuneracao', n: 11, label: 'Remuneração da Proposta Formal ao colaborador', tipo: 'text', obrigatorio: true },
  { id: 'ajuda_custo', n: 12, label: 'Ajuda de custo', tipo: 'bool', obrigatorio: true },
  {
    id: 'condicao_ajuda_custo', n: 13, label: 'Condição da Ajuda de Custo', tipo: 'radio', obrigatorio: true,
    mostrar: (f) => f.ajuda_custo === true,
    opcoes: ['Temporária (Oferecida pelo Cliente)', 'Temporária (Oferecida pela PHD)', 'Permanente (Oferecida pela PHD)', 'Não haverá ajuda de custo'],
  },
  {
    id: 'motivos_ajuda_custo', n: 14, label: 'Motivo da Ajuda de Custo (marque todos que se aplicam)',
    tipo: 'checkbox', obrigatorio: true,
    mostrar: (f) => f.ajuda_custo === true,
    opcoes: MOTIVOS_AJUDA_CUSTO,
  },
  // Um valor POR MOTIVO: antes existia um campo só, e quem precisava de
  // alimentação E alojamento tinha de escolher um dos dois. Cada valor só
  // aparece (e só é cobrado) quando o motivo dele está marcado — mesmo padrão
  // da requisição de Ajuda de Custo.
  { id: 'valor_ajuda_custo_alimentacao', n: 15, label: 'Alimentação — Valor da ajuda de custo (R$)', tipo: 'number', obrigatorio: true, mostrar: temMotivo('Alimentação') },
  { id: 'valor_ajuda_custo_alojamento', n: 16, label: 'Alojamento — Valor da ajuda de custo (R$)', tipo: 'number', obrigatorio: true, mostrar: temMotivo('Alojamento') },
  { id: 'valor_ajuda_custo_transporte', n: 17, label: 'Transporte — Valor da ajuda de custo (R$)', tipo: 'number', obrigatorio: true, mostrar: temMotivo('Transporte') },
  { id: 'valor_ajuda_custo_complemento', n: 18, label: 'Complemento de Salário | Retirada — Valor da ajuda de custo (R$)', tipo: 'number', obrigatorio: true, mostrar: temMotivo('Complemento de Salário | Retirada') },
  {
    id: 'formato_contratacao', n: 19, label: 'Formato de Contratação', tipo: 'radio', obrigatorio: true,
    opcoes: ['PHD Assessoria (Sócio Cotista)', 'PHD Engenharia (CLT)', 'PJ (Pessoa Jurídica)', 'PHD Assessoria (CLT)'],
  },
  { id: 'destinacao_profissional', n: 20, label: 'Destinação do profissional', tipo: 'radio', obrigatorio: true, opcoes: ['Obra', 'Sede'] },
  { id: 'passagem_deslocamento', n: 21, label: 'Passagem para deslocamento', tipo: 'bool', obrigatorio: true },
  { id: 'rota_viagem', n: 22, label: 'Rota de viagem para compra da passagem', tipo: 'text', obrigatorio: true, mostrar: (f) => f.passagem_deslocamento === true },
  { id: 'tipo_vaga', n: 23, label: 'Tipo de vaga', tipo: 'radio', obrigatorio: true, opcoes: ['Nova', 'Substituição'] },
  { id: 'nome_substituido', n: 24, label: 'Nome do profissional que será substituído', tipo: 'text', maiusculas: true, obrigatorio: true, mostrar: (f) => f.tipo_vaga === 'Substituição' },
  {
    id: 'softwares_extras', n: 25, label: 'Softwares Extras Necessários', tipo: 'checkbox', obrigatorio: false,
    opcoes: ['MS Project', 'Primavera P6', 'Acrobat Reader', 'Navisworks', 'DWG True View', 'Power BI', 'Pacote Office', '2° tela', 'Outra'],
  },
  {
    id: 'epis', n: 26, label: 'EPIs', tipo: 'checkbox', obrigatorio: false,
    opcoes: ['Camisa com faixa refletiva', 'Camisa polo', 'Agasalho', 'Jaleco', 'Botina com metatarso', 'Botina sem metatarso', 'Capacete', 'Protetor Auricular', 'Protetor Solar', 'Outra'],
  },
  {
    id: 'beneficios', n: 27, label: 'Benefícios', tipo: 'checkbox', obrigatorio: false,
    opcoes: ['Vale Alimentação (VA)', 'Vale Transporte (VT)', 'Alojamento', 'Passagem para mobilização', 'Passagem para desmobilização', 'Passagem para viagens periódicas', 'Passagem para folga de campo', 'Hospedagem em hotel', 'Outra'],
  },
  { id: 'data_disponibilidade', n: 28, label: 'Data de Disponibilidade do Profissional', tipo: 'date', obrigatorio: true },
];

export const camposVisiveis = (form) => CAMPOS.filter((c) => !c.mostrar || c.mostrar(form));

export function estadoInicial() {
  const s = {};
  for (const c of CAMPOS) {
    s[c.id] = c.tipo === 'checkbox' ? [] : c.tipo === 'bool' ? null : '';
  }
  // Data de preenchimento já vem preenchida com hoje (editável). en-CA => YYYY-MM-DD local.
  s.data_preenchimento = new Date().toLocaleDateString('en-CA');
  return s;
}

/** Retorna os campos obrigatórios visíveis que estão vazios. */
export function validar(form) {
  const faltando = [];
  for (const c of camposVisiveis(form)) {
    if (!c.obrigatorio) continue;
    const v = form[c.id];
    const vazio = c.tipo === 'bool'
      ? typeof v !== 'boolean'
      : c.tipo === 'checkbox'
        ? !(Array.isArray(v) && v.length)
        : v == null || String(v).trim() === '';
    if (vazio) faltando.push(c);
  }
  return faltando;
}

/** Monta o payload p/ formularios_contratacao; campos ocultos viram null/[]. */
export function montarPayload(form) {
  const out = {};
  for (const c of CAMPOS) {
    const vis = !c.mostrar || c.mostrar(form);
    if (!vis) { out[c.id] = c.tipo === 'checkbox' ? [] : null; continue; }
    const v = form[c.id];
    if (c.tipo === 'number') out[c.id] = v === '' || v == null ? null : Number(v);
    else if (c.tipo === 'checkbox') out[c.id] = Array.isArray(v) ? v : [];
    else if (c.tipo === 'bool') out[c.id] = typeof v === 'boolean' ? v : null;
    else out[c.id] = v === '' ? null : v;
  }
  return out;
}
