-- Migration: ti_planilha (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Planilha "Ativos por gestor" (TI > Resumo > Baixar planilha) com TODOS os
-- equipamentos para quem não é do time de TI.
--
-- Pedido de 04/12/2026: uma analista do Administrativo baixa a planilha da
-- empresa inteira, mas sem o checkbox "TI" (que também deixa cadastrar, editar e
-- movimentar). Pela RLS ela só lê os equipamentos dela.
--
--   * colaboradores.ti_planilha: libera SÓ esta planilha. Não muda o que as
--     telas mostram nem o que a pessoa pode gravar.
--   * ti_planilha_gestores(): as colunas da planilha (série, tipo, modelo,
--     responsável, valor) de todos os ativos, com id e nome do responsável no
--     cadastro. Devolve vazio para quem não tem ti_acesso nem ti_planilha — o
--     front então cai na leitura normal (o recorte da RLS).
--
-- Só administradores gravam em colaboradores (policy colaboradores_admin_write),
-- então ninguém se dá a marcação sozinho.
--
-- Pode ir antes do front: o front antigo não chama a função.

alter table public.colaboradores
  add column if not exists ti_planilha boolean not null default false;

comment on column public.colaboradores.ti_planilha is
  'TI: baixa a planilha "Ativos por gestor" com todos os equipamentos (só leitura, só a planilha).';

create or replace function public.ti_planilha_gestores()
returns table (
  numero_serie text, tipo text, modelo text, responsavel text, valor_mensal numeric,
  responsavel_id uuid, responsavel_nome text
)
language sql stable security definer set search_path = '' as $$
  select a.numero_serie, a.tipo, a.modelo, lower(a.responsavel), a.valor_mensal, c.id, c.nome
    from public.ti_ativos a
    left join lateral (
      select c.id, c.nome
        from public.colaboradores c
       where lower(c.email) = lower(a.responsavel)
       order by coalesce(c.ativo, true) desc
       limit 1
    ) c on true
   where app_private.ti_time()
      or exists (
        select 1 from public.colaboradores e
         where e.auth_id = (select auth.uid()) and e.ti_planilha and coalesce(e.ativo, true)
      )
$$;
revoke all on function public.ti_planilha_gestores() from public;
revoke execute on function public.ti_planilha_gestores() from anon;
grant execute on function public.ti_planilha_gestores() to authenticated;

-- A pessoa do pedido (aplicado em 04/12/2026).
update public.colaboradores set ti_planilha = true
 where id = '67baf407-547d-4a94-8c30-9de37cd719e5';
