/**
 * Campos extras dos chamados — a 2ª aba do Milldesk.
 *
 * A definição NÃO vive no código: é cadastrada por serviço pelo time do Adm e
 * guardada em chamados_adm_config.campos_extras. Este arquivo é só o contrato
 * entre quem cadastra (tela de configuração) e quem preenche (formulário).
 *
 * Cada campo: { chave, rotulo, tipo, obrigatorio, opcoes[] }
 * O preenchimento é opcional por padrão — só é exigido quando quem cadastrou
 * marcou `obrigatorio`.
 */

import { cepValido } from '../../../services/cep.js';

export const TIPOS_CAMPO = [
  { valor: 'texto', label: 'Texto' },
  { valor: 'texto_longo', label: 'Texto longo' },
  { valor: 'numero', label: 'Número' },
  { valor: 'data', label: 'Data' },
  { valor: 'selecao', label: 'Lista de opções' },
  { valor: 'sim_nao', label: 'Sim / Não' },
];

export const rotuloTipo = (tipo) => TIPOS_CAMPO.find((t) => t.valor === tipo)?.label || tipo;

/**
 * Chave de armazenamento derivada do rótulo. É o nome da propriedade dentro de
 * `chamados_adm.campos`, então precisa ser estável: renomear o rótulo depois
 * NÃO muda a chave (a tela só gera a chave na criação do campo), senão os
 * chamados antigos perderiam o valor.
 */
export const chaveDoRotulo = (rotulo) => (rotulo || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '')
  .slice(0, 40);

/** Garante chave única dentro do serviço (dois campos podem ter rótulo parecido). */
export function chaveUnica(rotulo, existentes = []) {
  const base = chaveDoRotulo(rotulo) || 'campo';
  if (!existentes.includes(base)) return base;
  let i = 2;
  while (existentes.includes(`${base}_${i}`)) i += 1;
  return `${base}_${i}`;
}

// Campo de múltipla escolha guarda uma LISTA: sem o caso do array, marcar
// nada passaria pela exigência de preenchimento (`[]` não é vazio em JS).
const vazio = (v) => v === undefined || v === null
  || (typeof v === 'string' && !v.trim())
  || (Array.isArray(v) && v.length === 0);

/**
 * Campo com `aplica(valores)` só vale quando a função diz que sim (ex.: o KM
 * mensal da reserva, que só existe a partir de 29 dias). Fora disso ele não
 * aparece, não é exigido e não é gravado.
 */
export const campoAplica = (campo, valores = {}) => !campo.aplica || campo.aplica(valores);

/**
 * Opções de uma seleção que dependem de outros campos (o motivo do plano de
 * saúde muda com o plano e o tipo): `opcoesPor(valores)` manda; sem ele, a
 * lista fixa `opcoes`.
 */
export const opcoesDoCampo = (campo, valores = {}) => (
  campo.opcoesPor ? campo.opcoesPor(valores) : (campo.opcoes || [])
);

/**
 * Valida o preenchimento contra a definição cadastrada.
 * Devolve '' quando está tudo certo, ou a mensagem do primeiro problema.
 */
export function validarCamposExtras(definicao = [], valores = {}) {
  for (const campo of definicao) {
    if (!campoAplica(campo, valores)) continue;
    const v = valores[campo.chave];
    if (campo.obrigatorio && vazio(v)) {
      return `Preencha o campo "${campo.rotulo}".`;
    }
    // Opção que deixou de existir (trocou o plano depois de escolher o motivo).
    if (!vazio(v) && campo.opcoesPor && !opcoesDoCampo(campo, valores).includes(v)) {
      return `Escolha de novo o campo "${campo.rotulo}".`;
    }
    if (!vazio(v) && campo.tipo === 'numero' && Number.isNaN(Number(v))) {
      return `O campo "${campo.rotulo}" deve ser um número.`;
    }
    // Contagem (pessoas, unidades): "2,5 pessoas" ou "0 pessoas" passariam
    // como número válido e chegariam ao Atendimento sem sentido.
    if (!vazio(v) && campo.tipo === 'numero' && campo.inteiro && !Number.isInteger(Number(v))) {
      return `O campo "${campo.rotulo}" deve ser um número inteiro.`;
    }
    if (!vazio(v) && campo.tipo === 'numero' && campo.minimo !== undefined && Number(v) < campo.minimo) {
      return `O campo "${campo.rotulo}" deve ser no mínimo ${campo.minimo}.`;
    }
    // CEP pela metade não é campo vazio, e passaria batido só com `obrigatorio`
    // — e é justamente o CEP incompleto que não busca endereço nenhum.
    if (!vazio(v) && campo.tipo === 'cep' && !cepValido(v)) {
      return `Informe o "${campo.rotulo}" completo, com oito dígitos.`;
    }
  }
  return '';
}

/**
 * Descarta os campos não preenchidos antes de gravar: guardar chave com string
 * vazia só polui o jsonb e atrapalha quem for consultar depois.
 */
export function limparValores(definicao = [], valores = {}) {
  const saida = {};
  for (const campo of definicao) {
    const v = valores[campo.chave];
    if (vazio(v) || !campoAplica(campo, valores)) continue;
    saida[campo.chave] = campo.tipo === 'numero' ? Number(v) : v;
  }
  return saida;
}

/**
 * Junta o que o formulário do serviço preencheu com os campos extras
 * cadastrados — os dois convivem no mesmo objeto `campos`.
 *
 * Não dá para usar só `limparValores`: ele devolve apenas as chaves da
 * definição e apagaria os campos do serviço. Nem só espalhar por cima: as
 * chaves extras vazias sobreviveriam como string vazia no jsonb. Por isso as
 * chaves da definição são removidas antes e reinseridas já limpas.
 */
export function mesclarComExtras(valores = {}, definicao = []) {
  const saida = { ...valores };
  for (const campo of definicao) delete saida[campo.chave];
  return { ...saida, ...limparValores(definicao, valores) };
}
