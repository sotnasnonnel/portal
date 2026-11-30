import { supabaseBackoffice } from './supabaseBackoffice';
import { mapearObra, ordenarObras } from '../utils/obras';

// A lista de obras do Portal. UMA, para todas as telas que pedem cliente,
// contrato, centro de custo ou código de projeto.
//
// Fonte: a view portal_organograma_contrato do backoffice_phd — as obras do
// organograma com o nome do cliente colado de `contratos`
// (supabase/supabase_backoffice_portal_organograma_contrato.sql). Read-only,
// papel anon, outro projeto Supabase: não existe FK com o portal.
//
// POR QUE AS OBRAS ATIVAS, e não as alocações do mês (que era o que o Cartão
// Virtual, o Reembolso e a Inovação usavam): em 2026-11 o organograma tinha 113
// obras ATIVO e só 53 com alguém alocado. Mais da metade das obras não aparecia
// na lista — e justamente as que mais importam num formulário de contratação,
// porque uma obra ainda sem ninguém alocado é exatamente aquela para a qual se
// contrata.
//
// Status != 'ATIVO' fica fora: mobilizar, contratar ou lançar despesa em obra
// encerrada é engano, não escolha. Quem edita um registro antigo com obra já
// encerrada continua vendo o valor gravado — ver CampoObra.
//
// As funções de nome e de casamento de código moram em src/utils/obras.js, sem
// Supabase, para rodarem no `node --test`.

// Cache de MÓDULO: oito telas pedem a mesma lista, e ela muda no ritmo do
// organograma (uma carga por mês), não no da navegação. Guarda a promessa, não
// o resultado, para duas telas que montam juntas não dispararem duas consultas.
// Promessa rejeitada é descartada — senão uma falha de rede no primeiro acesso
// condenaria a sessão inteira ao texto livre.
let cache = null;

/**
 * Obras ATIVO do organograma, ordenadas pelo código (pt-BR):
 * `[{ codPhd, codCt, cliente, produto, gerente, corporativo, rotulo }]`.
 *
 * LANÇA em erro de rede/consulta, de propósito: quem chama precisa distinguir
 * "não consegui ler" de "leu e está vazio". Os dois casos caem no texto livre,
 * mas só o primeiro é um problema a avisar.
 */
export function listarObrasOrganograma({ recarregar = false } = {}) {
  if (recarregar) cache = null;
  if (cache) return cache;

  cache = supabaseBackoffice
    .from('portal_organograma_contrato')
    .select('cod_phd, cod_ct, produto, gerente, cliente')
    .eq('status', 'ATIVO')
    .then(({ data, error }) => {
      if (error) throw error;
      const obras = (data || [])
        .filter((l) => String(l.cod_phd || '').trim())
        .map(mapearObra);
      return ordenarObras(obras);
    })
    .catch((e) => { cache = null; throw e; });

  return cache;
}

/** Esquece a lista em memória. */
export function invalidarObrasOrganograma() {
  cache = null;
}
