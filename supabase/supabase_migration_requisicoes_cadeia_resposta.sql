-- Migration: comparação completa da cadeia e recálculo na resposta à reprovação (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Complemento de supabase_migration_requisicoes_cadeia_servidor.sql:
--   1. A cadeia gravada só fica se for idêntica à calculada também na ordem e
--      no nome de cada etapa (ordens empatadas ou nome trocado = recalcula).
--   2. Responder a uma reprovação (requisição volta de 'reprovada' para
--      'pendente', pela RPC ou direto): o banco recalcula a cadeia com o
--      conteúdo novo. Se quem precisa aprovar mudou (ex.: a função virou
--      diretoria e entra o CEO), a aprovação RECOMEÇA do zero com a cadeia
--      nova; se não mudou, volta só para quem reprovou, como antes.
-- ============================================================================

create or replace function app_private.rh_aplicar_cadeia(p_sol uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_atual  text;
  v_nova   text;
  v_flag   text := coalesce(current_setting('app.rh_confiavel', true), '');
begin
  select st.status into v_status from public.solicitacoes_rh st where st.id = p_sol;
  if v_status is distinct from 'pendente'
     or exists (select 1 from public.solicitacoes_rh_etapas e
                 where e.solicitacao_id = p_sol and e.status in ('aprovada', 'reprovada', 'executada', 'cancelada')) then
    return;
  end if;

  select string_agg(e.ordem || '|' || e.aprovador_id || '|' || e.tipo_etapa || '|' || e.status || '|' || coalesce(e.papel, ''), ',' order by e.ordem, e.id)
    into v_atual from public.solicitacoes_rh_etapas e where e.solicitacao_id = p_sol;
  select string_agg(t.ordem || '|' || t.aprovador_id || '|' || t.tipo_etapa || '|' || t.status || '|' || t.papel, ',' order by t.ordem)
    into v_nova from app_private.rh_calcular_cadeia(p_sol) t;
  if v_atual is not distinct from v_nova then
    return;
  end if;

  perform set_config('app.rh_confiavel', 'on', true);
  delete from public.solicitacoes_rh_etapas where solicitacao_id = p_sol;
  insert into public.solicitacoes_rh_etapas (solicitacao_id, ordem, aprovador_id, papel, tipo_etapa, status, decidido_em, decidido_por)
  select p_sol, t.ordem, t.aprovador_id, t.papel, t.tipo_etapa, t.status,
         case when t.status = 'auto_aprovada' then now() end,
         case when t.status = 'auto_aprovada' then t.aprovador_id end
    from app_private.rh_calcular_cadeia(p_sol) t order by t.ordem;
  perform set_config('app.rh_confiavel', v_flag, true);
end $$;


create or replace function app_private.rh_cadeia_na_resposta()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_atual text; v_nova text; v_flag text := coalesce(current_setting('app.rh_confiavel', true), '');
begin
  if not (old.status = 'reprovada' and new.status = 'pendente') then return null; end if;

  select string_agg(e.aprovador_id || '|' || e.tipo_etapa, ',' order by e.ordem, e.id)
    into v_atual from public.solicitacoes_rh_etapas e where e.solicitacao_id = new.id;
  select string_agg(t.aprovador_id || '|' || t.tipo_etapa, ',' order by t.ordem)
    into v_nova from app_private.rh_calcular_cadeia(new.id) t;
  if v_atual is not distinct from v_nova then return null; end if;

  -- Quem aprova mudou: recomeça com a cadeia nova, tudo pendente.
  perform set_config('app.rh_confiavel', 'on', true);
  delete from public.solicitacoes_rh_etapas where solicitacao_id = new.id;
  insert into public.solicitacoes_rh_etapas (solicitacao_id, ordem, aprovador_id, papel, tipo_etapa, status, decidido_em, decidido_por)
  select new.id, t.ordem, t.aprovador_id, t.papel, t.tipo_etapa, t.status,
         case when t.status = 'auto_aprovada' then now() end,
         case when t.status = 'auto_aprovada' then t.aprovador_id end
    from app_private.rh_calcular_cadeia(new.id) t order by t.ordem;
  perform set_config('app.rh_confiavel', v_flag, true);
  return null;
end $$;

drop trigger if exists rh_cadeia_na_resposta on public.solicitacoes_rh;
create trigger rh_cadeia_na_resposta
  after update of status on public.solicitacoes_rh
  for each row execute function app_private.rh_cadeia_na_resposta();

revoke all on function app_private.rh_aplicar_cadeia(uuid) from public, anon, authenticated;
revoke all on function app_private.rh_cadeia_na_resposta() from public, anon, authenticated;
