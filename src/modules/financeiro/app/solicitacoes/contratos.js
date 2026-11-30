import { supabaseBackoffice } from '../../../../services/supabaseBackoffice';
import { distinctMonths, resolveDefaultMonth } from '../../../../pages/Gestor/organograma/organogramaData';

// Os "contratos" (CC) do formulário de Cartão Virtual vêm do ORGANOGRAMA, que
// mora no projeto backoffice_phd (banco separado, cliente read-only próprio).
// Contrato = organograma_alocacao.obra_cod_phd. A lista é ABERTA (todos os
// contratos do mês), não filtrada por usuário.

/**
 * Alocações do mês vigente do organograma:
 * `{ obras: ['APER-CT01-CONS', …], alocacoes: [{ nome, obra, percentual }] }`.
 * Mês: corrente se existir, senão o mais recente com dados (mesma regra da
 * Consulta Organograma). As obras vêm ordenadas (pt-BR).
 *
 * `alocacoes` traz o nome da pessoa para quem precisa saber a obra DELA (o
 * reembolso sugere a obra do solicitante). O nome é o do organograma, que é
 * abreviado e não tem chave estrangeira com o portal — quem compara resolve.
 * Lança em erro de rede/consulta — o chamador distingue "erro" de "vazio".
 */
export async function listarAlocacoesDoMes() {
  const { data: mesesRows, error: eMeses } = await supabaseBackoffice
    .from('portal_organograma_meses').select('mes');
  if (eMeses) throw eMeses;
  const mes = resolveDefaultMonth(distinctMonths(mesesRows), new Date());
  if (!mes) return { obras: [], alocacoes: [] };

  const { data, error } = await supabaseBackoffice
    .from('portal_organograma_alocacao')
    .select('obra_cod_phd, percentual, colaborador:portal_organograma_colaborador(nome)')
    .eq('mes', mes);
  if (error) throw error;

  const contratos = new Set();
  const alocacoes = [];
  for (const r of data || []) {
    if (!r.obra_cod_phd) continue;
    contratos.add(r.obra_cod_phd);
    alocacoes.push({
      nome: r.colaborador?.nome ?? '',
      obra: r.obra_cod_phd,
      percentual: Number(r.percentual ?? 0),
    });
  }
  return {
    obras: [...contratos].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    alocacoes,
  };
}

/** Só a lista de contratos (CC) do mês, para quem não precisa de quem está onde. */
export async function listarTodosContratos() {
  const { obras } = await listarAlocacoesDoMes();
  return obras;
}
