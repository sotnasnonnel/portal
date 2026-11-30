import { supabaseBackoffice } from '../../../../services/supabaseBackoffice';
import { distinctMonths, resolveDefaultMonth } from '../../../../pages/Gestor/organograma/organogramaData';

// Quem está alocado em qual obra, no organograma do mês vigente.
//
// A LISTA de obras para escolher no formulário NÃO está mais aqui: é a do portal
// inteiro, em src/services/obrasOrganograma.js (as obras com status ATIVO). Até
// 2026-11 o Cartão Virtual montava o seletor de CC com as obras ALOCADAS no mês,
// e isso escondia metade dos contratos — 53 obras alocadas contra 113 ativas.
// Um cartão se pede justamente para a obra que está começando, a que ainda não
// tem ninguém no organograma do mês.
//
// O que sobrou é a alocação em si, que só o Reembolso usa: para sugerir a obra
// do próprio solicitante.

/**
 * Alocações do mês vigente: `[{ nome, obra, percentual }]`.
 * Mês: corrente se existir, senão o mais recente com dados (mesma regra da
 * Consulta Organograma).
 *
 * `nome` é o do organograma, que é abreviado ("ADAILTON ANDRADE") e não tem
 * chave estrangeira com o portal — quem compara resolve (ver
 * reembolso/lib/obraDaPessoa.js).
 * Lança em erro de rede/consulta — o chamador distingue "erro" de "vazio".
 */
export async function listarAlocacoesDoMes() {
  const { data: mesesRows, error: eMeses } = await supabaseBackoffice
    .from('portal_organograma_meses').select('mes');
  if (eMeses) throw eMeses;
  const mes = resolveDefaultMonth(distinctMonths(mesesRows), new Date());
  if (!mes) return [];

  const { data, error } = await supabaseBackoffice
    .from('portal_organograma_alocacao')
    .select('obra_cod_phd, percentual, colaborador:portal_organograma_colaborador(nome)')
    .eq('mes', mes);
  if (error) throw error;

  return (data || [])
    .filter((r) => r.obra_cod_phd)
    .map((r) => ({
      nome: r.colaborador?.nome ?? '',
      obra: r.obra_cod_phd,
      percentual: Number(r.percentual ?? 0),
    }));
}
