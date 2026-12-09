-- ============================================================================
-- Projetos do Ano: o super admin do portal também lê a soma dos votos.
--
-- A tela de votação ganhou a aba "Ranking", visível só para o super admin
-- (src/config/superAdmin.js). Ela lê awards_resultado(), que antes só quem
-- avalia podia chamar. A função continua devolvendo só a soma por projeto,
-- nunca quem votou em quem.
--
-- PRÉ-REQUISITO: supabase_migration_programas_awards_votacao.sql e
-- supabase_migration_portal_super_admin.sql.
-- Pode ir antes do front: a tela antiga não muda. Idempotente.
-- ============================================================================

create or replace function public.awards_resultado()
returns table (
  categoria text, projeto_id uuid, pontos integer,
  primeiro integer, segundo integer, terceiro integer, eleitores integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app_private.awards_avaliador() or app_private.is_portal_super_admin()) then
    raise exception 'Só quem avalia vê o resultado.';
  end if;
  return query
  select
    p.categoria,
    p.id,
    coalesce(sum(4 - v.posicao), 0)::integer,
    (count(*) filter (where v.posicao = 1))::integer,
    (count(*) filter (where v.posicao = 2))::integer,
    (count(*) filter (where v.posicao = 3))::integer,
    (select count(distinct v2.eleitor_id) from public.programas_awards_votos v2
      where v2.categoria = p.categoria)::integer
  from public.programas_awards_finalistas f
  join public.programas_awards_projetos p on p.id = f.projeto_id
  left join public.programas_awards_votos v on v.projeto_id = p.id
  group by p.categoria, p.id;
end;
$$;

revoke all on function public.awards_resultado() from public;
revoke execute on function public.awards_resultado() from anon;
grant execute on function public.awards_resultado() to authenticated;
