-- Migration: apagar etapas também recalcula a cadeia (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Complemento de supabase_migration_requisicoes_cadeia_servidor.sql. Na
-- janela de abertura o solicitante ainda pode apagar etapas (é o desfazer da
-- tela quando a criação falha). Se ele apagar SÓ PARTE da cadeia (tirar um
-- aprovador), o banco recalcula e devolve a cadeia inteira. Se apagar tudo,
-- fica sem etapas: ninguém aprova nem executa uma requisição assim, e é o que
-- deixa a tela apagar a própria requisição em seguida.
-- ============================================================================

create or replace function app_private.rh_cadeia_apos_exclusao()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if app_private.rh_confiavel() then return null; end if;
  for r in select distinct v.solicitacao_id from velhas_cadeia v
            where exists (select 1 from public.solicitacoes_rh_etapas e where e.solicitacao_id = v.solicitacao_id) loop
    perform app_private.rh_aplicar_cadeia(r.solicitacao_id);
  end loop;
  return null;
end $$;

drop trigger if exists rh_cadeia_apos_exclusao on public.solicitacoes_rh_etapas;
create trigger rh_cadeia_apos_exclusao
  after delete on public.solicitacoes_rh_etapas
  referencing old table as velhas_cadeia
  for each statement execute function app_private.rh_cadeia_apos_exclusao();

revoke all on function app_private.rh_cadeia_apos_exclusao() from public, anon, authenticated;
