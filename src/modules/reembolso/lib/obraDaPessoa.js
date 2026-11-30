// Cliente / Obra sugerido no formulário: a obra em que o solicitante está
// alocado no organograma do mês.
//
// O organograma mora no outro banco (backoffice) e não tem chave estrangeira
// com o portal: o vínculo é pelo NOME, e lá ele é abreviado ("ADAILTON
// ANDRADE" para "ADAILTON LUCAS GALINDO DE ANDRADE"). Daí a comparação por
// palavras: casa quando todo nome do organograma cabe no nome do cadastro.
//
// Na dúvida não sugere nada. Duas pessoas que casam com o mesmo nome, ou
// rateio entre obras, é a pessoa quem resolve — um palpite errado aqui vira
// despesa lançada na obra do outro.

const PARTICULAS = new Set(['DE', 'DA', 'DAS', 'DO', 'DOS', 'E']);

const palavras = (nome) =>
  String(nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((p) => p && !PARTICULAS.has(p));

/** O nome do organograma cabe no nome do cadastro? (todas as palavras) */
export function mesmaPessoa(nomeOrganograma, nomeCadastro) {
  const alvo = palavras(nomeCadastro);
  const parte = palavras(nomeOrganograma);
  if (parte.length === 0 || alvo.length === 0) return false;
  return parte.every((p) => alvo.includes(p));
}

/**
 * Obra da pessoa no organograma do mês, ou "" quando não há o que sugerir.
 * `alocacoes`: o [{ nome, obra, percentual }] que listarAlocacoesDoMes() devolve.
 */
export function obraDaPessoa(alocacoes, nomeCadastro) {
  const minhas = (alocacoes || []).filter((a) => a.obra && mesmaPessoa(a.nome, nomeCadastro));
  if (minhas.length === 0) return '';
  // Homônimos no organograma: sem saber qual é, não sugere.
  const pessoas = new Set(minhas.map((a) => palavras(a.nome).join(' ')));
  if (pessoas.size > 1) return '';
  const obras = new Set(minhas.map((a) => a.obra));
  return obras.size === 1 ? [...obras][0] : '';
}
