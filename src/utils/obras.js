// Como o portal nomeia e reencontra uma obra do organograma.
//
// Funções puras (sem Supabase) para rodar no `node --test`. A busca dos dados
// fica em src/services/obrasOrganograma.js.

/** Centro corporativo (CORP>ADM, CSPI>GBA, OPER>QUAL) em vez de obra de cliente. */
export const eCorporativo = (codPhd) => String(codPhd || '').includes('>');

/** Comparável: maiúsculo, sem espaço sobrando. '' quando não há código. */
export const normalizarCodigoObra = (txt) =>
  String(txt ?? '').trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * Como a obra é escrita em TODA tela do portal:
 * "ADMB-CT16-PORT — ADM DO BRASIL".
 *
 * Sem cliente (os centros corporativos e as obras sem contrato casado) fica só
 * o código — inventar um nome ali seria pior que a ausência dele.
 */
export function rotuloObra(o) {
  if (!o) return '';
  return o.cliente ? `${o.codPhd} — ${o.cliente}` : o.codPhd;
}

/** Linha da view portal_organograma_contrato -> a obra como o portal a usa. */
export function mapearObra(linha) {
  const codPhd = String(linha?.cod_phd || '').trim();
  const o = {
    codPhd,
    codCt: String(linha?.cod_ct || '').trim() || null,
    cliente: String(linha?.cliente || '').trim() || null,
    produto: String(linha?.produto || '').trim() || null,
    gerente: String(linha?.gerente || '').trim() || null,
    corporativo: eCorporativo(codPhd),
  };
  return { ...o, rotulo: rotuloObra(o) };
}

/**
 * A obra de um código, aceitando cod_phd ou cod_ct.
 *
 * O cod_ct existe aqui porque o portal gravou os dois ao longo do tempo: um
 * registro antigo com "ADMB-CT16" tem de reencontrar "ADMB-CT16-PORT". Mas só
 * resolve quando o cod_ct aponta para UMA obra — dois produtos no mesmo contrato
 * ("ADMB-CT16-PORT" e "ADMB-CT16-GERE") são obras diferentes, com apontamento e
 * rateio separados, e escolher uma delas no palpite joga a despesa na errada.
 *
 * null quando não achou: obra encerrada, código digitado à mão, texto que não é
 * código.
 */
export function acharObra(obras, codigo) {
  const c = normalizarCodigoObra(codigo);
  if (!c) return null;
  const exata = (obras || []).find((o) => normalizarCodigoObra(o.codPhd) === c);
  if (exata) return exata;
  const porCt = (obras || []).filter((o) => o.codCt && normalizarCodigoObra(o.codCt) === c);
  return porCt.length === 1 ? porCt[0] : null;
}

/** Ordena pelo código, em pt-BR. */
export const ordenarObras = (obras) =>
  [...(obras || [])].sort((a, b) => a.codPhd.localeCompare(b.codPhd, 'pt-BR'));

/**
 * Projetos de horas_projetos que estão SEM cliente e cuja obra tem um no
 * organograma. É o que o botão "Atualizar contratos" da Home preenche.
 *
 * Só preenche VAZIO. Nunca sobrescreve um cliente já gravado, mesmo quando
 * difere do organograma: alguém pode ter escrito "ADM do Brasil" de propósito, e
 * um botão que corrige grafia por conta própria apaga essa escolha sem avisar.
 *
 * Fora da conta, de propósito:
 *  - os painéis `PBI-*`, que não são obra (o prefixo é o tipo de entrega do PMO);
 *  - os projetos internos sem obra no organograma ("MANUTENÇÃO PREVENTIVA",
 *    "INTERNO / ADMINISTRATIVO"): não ter cliente ali é o certo, não uma falta;
 *  - as obras do organograma que não existem no portal — isso é CRIAR projeto,
 *    outra decisão, e quem a toma é o gestor da área em Configuração da Área.
 *
 * `projetos`: `[{ id, nome, cliente, origem_cod_phd }]` como vêm do banco.
 * Devolve `[{ id, nome, cliente }]` com o cliente A GRAVAR, ordenado pelo nome.
 */
export function clientesAPreencher({ obras = [], projetos = [] } = {}) {
  const porCodigo = new Map();
  for (const o of obras) {
    if (o?.cliente && o.codPhd) porCodigo.set(normalizarCodigoObra(o.codPhd), o.cliente);
  }

  const saida = [];
  for (const p of projetos) {
    if (String(p?.cliente || '').trim()) continue;              // já tem cliente
    const nome = String(p?.nome || '').trim();
    if (!nome || nome.toUpperCase().startsWith('PBI-')) continue; // painel, não obra
    // origem_cod_phd é o vínculo explícito; o nome é o que sobra para projeto
    // criado à mão, que por convenção é o próprio código.
    const cliente = porCodigo.get(normalizarCodigoObra(p.origem_cod_phd))
      || porCodigo.get(normalizarCodigoObra(nome));
    if (cliente) saida.push({ id: p.id, nome, cliente });
  }
  return saida.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Agrupa as mudanças por cliente: `[{ cliente, ids }]`.
 * São 38 linhas e ~15 clientes distintos (seis obras da AURA, duas da M.ROSCOE…),
 * então um UPDATE por cliente com `in(ids)` resolve em um terço das idas ao banco.
 */
export function agruparPorCliente(mudancas) {
  const porCliente = new Map();
  for (const m of mudancas || []) {
    if (!porCliente.has(m.cliente)) porCliente.set(m.cliente, []);
    porCliente.get(m.cliente).push(m.id);
  }
  return [...porCliente.entries()].map(([cliente, ids]) => ({ cliente, ids }));
}
