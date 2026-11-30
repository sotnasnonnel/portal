import { supabase } from './supabase';
import { listarObrasOrganograma } from './obrasOrganograma';
import { agruparPorCliente, clientesAPreencher } from '../utils/obras';

// Manutenção do cadastro de contratos do portal (horas_projetos) contra o
// organograma. É o que a faixa "Atualizar contratos" da Home usa.
//
// POR QUE EXISTE: horas_projetos não pode virar uma leitura do organograma —
// os apontamentos apontam para o `id` dela, e o organograma mora em outro banco,
// sem FK possível. Ela nasceu de um snapshot (2026-07-23) e é mantida à mão, o
// que deixa duas defasagens: obra nova que ninguém cadastrou, e projeto
// cadastrado sem o nome do cliente. Esta é a segunda, que é a barata de fechar:
// o código já está lá, só falta o nome.
//
// Escopo estreito de propósito — só PREENCHE cliente vazio. Não cria obra, não
// arquiva, não corrige grafia. Ver clientesAPreencher() em utils/obras.js.
//
// RLS: quem escreve em horas_projetos de qualquer área é `is_horas_admin()`, que
// inclui `is_portal_super_admin()`. Não precisou de migration — o super admin do
// portal já tinha essa permissão no banco.

/**
 * O que o botão vai gravar: `[{ id, nome, cliente }]`, vazio quando não há nada
 * a fazer. Lança em erro de rede/consulta.
 */
export async function contratosSemCliente() {
  const [obras, { data, error }] = await Promise.all([
    // Sem `recarregar`: o cache é da sessão, e forçar a releitura aqui tiraria
    // da frente a lista que as outras telas acabaram de buscar. Organograma que
    // mudou no meio da sessão aparece no próximo F5 — e o botão é idempotente.
    listarObrasOrganograma(),
    supabase.from('horas_projetos').select('id, nome, cliente, origem_cod_phd'),
  ]);
  if (error) throw error;
  return clientesAPreencher({ obras, projetos: data || [] });
}

/**
 * Grava os clientes. Um UPDATE por cliente distinto (seis obras da AURA saem num
 * só), e para em erro em vez de seguir: metade gravada e metade não é mais fácil
 * de entender do que uma lista de falhas parciais — o botão pode ser clicado de
 * novo, que ele só vê o que ainda falta.
 *
 * Devolve quantas linhas foram atualizadas.
 */
export async function gravarClientesDosContratos(mudancas) {
  const grupos = agruparPorCliente(mudancas);
  let gravadas = 0;
  for (const { cliente, ids } of grupos) {
    const { error } = await supabase.from('horas_projetos').update({ cliente }).in('id', ids);
    if (error) throw new Error(`Falhou em ${cliente}: ${error.message}`);
    gravadas += ids.length;
  }
  return gravadas;
}
