-- Migration: correções de segurança da Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Três pontos da revisão de segurança de 10/12/2026:
--
--   1) [SUBSTITUÍDA por supabase_migration_requisicoes_etapas_seguranca.sql,
--      que apaga ajudas_custo_trava; não reaplique este arquivo depois dela.]
--      Valores da requisição depois da aprovação. O detalhe (ajudas_custo) só
--      muda enquanto nenhum aprovador aprovou, ou na resposta a uma reprovação
--      (existe etapa 'reprovada'), ou pelo admin. A edição em andamento do
--      solicitante recomeça a cadeia ANTES de gravar o detalhe (front:
--      useRequisicaoForm.editarRequisicao), então continua funcionando.
--      'auto_aprovada' não conta como decisão: nasce na criação.
--   2) ajuda_custo_role (acesso de DP da gestão) só muda pelo super admin,
--      como o plr_role.
--   3) O gestor lê a concessão da equipe, mas não CPF, código RM e centro de
--      custo: SELECT por coluna. O DP lê esses três pela RPC
--      ac_concessoes_cadastro().
--
-- PRÉ-REQUISITO DE DEPLOY: o front que lista colunas de ac_concessoes (em vez
-- de '*') e chama ac_concessoes_cadastro() precisa estar no ar, senão as
-- telas da Ajuda de Custo dão erro de permissão. O front atual ainda não está
-- publicado, então pode aplicar já.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Trava do detalhe da Ajuda de Custo
-- ----------------------------------------------------------------------------
create or replace function app_private.ajudas_custo_trava()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_sol uuid := coalesce(new.solicitacao_id, old.solicitacao_id);
begin
  -- Service role / funções internas e o admin passam.
  if coalesce((select auth.jwt() ->> 'role'), '') not in ('anon', 'authenticated') or app_private.is_admin() then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.solicitacoes_rh_etapas e
              where e.solicitacao_id = v_sol and e.tipo_etapa = 'aprovacao' and e.status = 'aprovada')
     and not exists (select 1 from public.solicitacoes_rh_etapas e
                      where e.solicitacao_id = v_sol and e.status = 'reprovada') then
    raise exception 'A requisição já tem aprovação: os valores não podem mais ser alterados. Edite a requisição para recomeçar a aprovação.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists ajudas_custo_trava on public.ajudas_custo;
create trigger ajudas_custo_trava
  before insert or update or delete on public.ajudas_custo
  for each row execute function app_private.ajudas_custo_trava();

-- ----------------------------------------------------------------------------
-- 2) ajuda_custo_role só pelo super admin
-- ----------------------------------------------------------------------------
create or replace function app_private.ajuda_custo_role_so_super_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select auth.jwt() ->> 'role'), '') not in ('anon', 'authenticated')
     or app_private.is_portal_super_admin() then
    return new;
  end if;
  if new.ajuda_custo_role is distinct from (case when tg_op = 'UPDATE' then old.ajuda_custo_role end) then
    raise exception 'Só o super admin muda o acesso à Gestão de Ajuda de Custo.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists colaboradores_ajuda_custo_role_guard on public.colaboradores;
create trigger colaboradores_ajuda_custo_role_guard
  before insert or update on public.colaboradores
  for each row execute function app_private.ajuda_custo_role_so_super_admin();

-- ----------------------------------------------------------------------------
-- 3) CPF, código RM e centro de custo fora do alcance do gestor
-- ----------------------------------------------------------------------------
revoke select on public.ac_concessoes from authenticated;
grant select (id, solicitacao_id, numero_requisicao, colaborador_id, gestor_id, empresa, obra,
              data_inicio, data_final, alimentacao, mobilidade, moradia, valor_mensal, valor_primeira,
              status, substituida_por, motivo_status, aprovada_em, criado_em, atualizado_em, origem)
  on public.ac_concessoes to authenticated;

create or replace function public.ac_concessoes_cadastro()
returns table (id uuid, cpf text, codigo_rm text, centro_custo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query select c.id, c.cpf, c.codigo_rm, c.centro_custo from public.ac_concessoes c;
end $$;

revoke all on function app_private.ajudas_custo_trava() from public, anon, authenticated;
revoke all on function app_private.ajuda_custo_role_so_super_admin() from public, anon, authenticated;
revoke all on function public.ac_concessoes_cadastro() from public, anon;
grant execute on function public.ac_concessoes_cadastro() to authenticated;
