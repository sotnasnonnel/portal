-- ============================================================================
-- Projetos do Ano: o super admin vê quem votou em quem.
--
-- A aba "Ranking" (só do super admin, src/config/superAdmin.js) ganhou a
-- tabela "Quem votou": cada eleitor com o 1º, 2º e 3º lugar por categoria.
-- Só o super admin chama awards_votos_nominais(); a comissão continua vendo
-- só a soma (awards_resultado). A tabela de votos segue fechada pela RLS.
--
-- PRÉ-REQUISITO: supabase_migration_programas_awards_votacao.sql e
-- supabase_migration_portal_super_admin.sql.
-- Pode ir antes do front. Idempotente.
-- ============================================================================

create or replace function public.awards_votos_nominais()
returns table (
  eleitor_id uuid, eleitor_nome text, categoria text,
  posicao smallint, projeto_id uuid, votado_em timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_portal_super_admin() then
    raise exception 'Só o super admin vê quem votou em quem.';
  end if;
  return query
  select v.eleitor_id, c.nome::text, v.categoria, v.posicao, v.projeto_id, v.votado_em
  from public.programas_awards_votos v
  join public.colaboradores c on c.id = v.eleitor_id
  order by c.nome, v.categoria, v.posicao;
end;
$$;

revoke all on function public.awards_votos_nominais() from public;
revoke execute on function public.awards_votos_nominais() from anon;
grant execute on function public.awards_votos_nominais() to authenticated;
