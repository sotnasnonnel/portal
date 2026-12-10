-- Migration: decisões das Requisições do DP só pelo aprovador (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Antes: a policy etapas_write deixava o SOLICITANTE gravar qualquer coisa nas
-- etapas da própria requisição (marcar 'aprovada', apagar aprovadores, trocar
-- a cadeia) e qualquer campo do envelope (status 'concluida', valores depois
-- de aprovados). Agora, para quem não é admin:
--
--   Etapas (solicitacoes_rh_etapas)
--   - Decidir (pendente -> aprovada/reprovada; execução -> executada/cancelada)
--     só o aprovador da etapa, e só a etapa da vez. O banco grava decidido_em e
--     decidido_por (coluna nova).
--   - Criar/apagar etapas só na abertura (requisição com menos de 10 min e sem
--     decisão), com status 'pendente' ou 'auto_aprovada' do próprio criador.
--   - Reabrir a etapa reprovada: o solicitante, só reprovada -> pendente (RPC
--     responder_requisicao_rh no front novo; direto na tabela no antigo).
--   - Editar em andamento: RPC reenviar_requisicao_rh, que agora ignora o
--     status mandado pela tela (tudo 'pendente', menos a auto-aprovação do
--     próprio solicitante).
--
--   Envelope (solicitacoes_rh)
--   - Na criação o status é sempre 'pendente'.
--   - Status só muda para 'reprovada' (quando há etapa reprovada); o resto é
--     do admin ou das RPCs.
--   - Conteúdo (justificativa, valores, função...) só pelo solicitante; ele e
--     o detalhe (ajudas_custo,
--     mapeamentos, vagas, formularios_contratacao) travam quando a requisição
--     já tem aprovação, a não ser na resposta a uma reprovação; e travam de vez
--     quando concluída ou cancelada.
--
-- Código interno passa: service role, admin (perfil), gatilhos aninhados e as
-- RPCs acima (marcam app.rh_confiavel só na transação delas).
--
-- Sem pré-requisito de deploy: o front antigo (reabre a etapa direto) e o novo
-- (RPC responder_requisicao_rh) funcionam.
-- Substitui a trava ajudas_custo_trava de supabase_migration_ajuda_custo_seguranca.sql.
-- ============================================================================

alter table public.solicitacoes_rh_etapas add column if not exists decidido_por uuid references public.colaboradores(id);

update public.solicitacoes_rh_etapas
   set decidido_por = aprovador_id
 where decidido_por is null and status in ('aprovada', 'reprovada', 'auto_aprovada');

-- ----------------------------------------------------------------------------
-- Quem passa direto pelas travas
-- ----------------------------------------------------------------------------
create or replace function app_private.rh_confiavel()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'role'), '') not in ('anon', 'authenticated')
      or pg_trigger_depth() > 1
      or coalesce(current_setting('app.rh_confiavel', true), '') = 'on'
      or app_private.is_admin()
$$;

create or replace function app_private.rh_tem_aprovacao(p_sol uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.solicitacoes_rh_etapas
                  where solicitacao_id = p_sol and tipo_etapa = 'aprovacao' and status = 'aprovada')
     and not exists (select 1 from public.solicitacoes_rh_etapas
                      where solicitacao_id = p_sol and status = 'reprovada')
$$;

-- ----------------------------------------------------------------------------
-- Etapas
-- ----------------------------------------------------------------------------
create or replace function app_private.rh_etapas_guarda()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_eu  uuid := app_private.my_colaborador_id();
  v_sol uuid := coalesce(new.solicitacao_id, old.solicitacao_id);
  s     public.solicitacoes_rh;
begin
  if app_private.rh_confiavel() then
    return coalesce(new, old);
  end if;

  select * into s from public.solicitacoes_rh where id = v_sol;

  if tg_op in ('INSERT', 'DELETE') then
    if s.id is null or s.gestor_id is distinct from v_eu
       or s.created_at < now() - interval '10 minutes'
       or exists (select 1 from public.solicitacoes_rh_etapas
                   where solicitacao_id = v_sol and status in ('aprovada', 'reprovada', 'executada', 'cancelada')) then
      raise exception 'A cadeia de aprovação só é montada na abertura da requisição.' using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.tipo_etapa not in ('aprovacao', 'execucao') then
      raise exception 'Tipo de etapa inválido.' using errcode = '22023';
    end if;
    if new.status = 'auto_aprovada' and new.tipo_etapa = 'aprovacao' and new.aprovador_id = v_eu then
      new.decidido_em := now();
      new.decidido_por := v_eu;
    elsif new.status = 'pendente' then
      new.decidido_em := null;
      new.decidido_por := null;
      new.justificativa := null;
    else
      raise exception 'Etapa nova nasce pendente.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE do solicitante: só reabrir a etapa reprovada (volta ao mesmo
  -- aprovador; não aprova nada). É o que o front antigo faz direto.
  if old.status = 'reprovada' and new.status = 'pendente' and s.gestor_id = v_eu
     and new.solicitacao_id = old.solicitacao_id and new.ordem = old.ordem
     and new.aprovador_id = old.aprovador_id and new.tipo_etapa = old.tipo_etapa
     and new.papel is not distinct from old.papel then
    new.justificativa := null;
    new.decidido_em := null;
    new.decidido_por := null;
    return new;
  end if;

  -- UPDATE: só a decisão do aprovador, na etapa da vez.
  if old.aprovador_id is distinct from v_eu or old.status <> 'pendente'
     or not ((old.tipo_etapa = 'aprovacao' and new.status in ('aprovada', 'reprovada'))
          or (old.tipo_etapa = 'execucao' and new.status in ('executada', 'cancelada'))) then
    raise exception 'Só o aprovador da etapa registra a decisão dela.' using errcode = '42501';
  end if;
  if new.solicitacao_id is distinct from old.solicitacao_id or new.ordem is distinct from old.ordem
     or new.aprovador_id is distinct from old.aprovador_id or new.tipo_etapa is distinct from old.tipo_etapa
     or new.papel is distinct from old.papel then
    raise exception 'A decisão não muda a etapa.' using errcode = '42501';
  end if;
  if s.status <> 'pendente'
     or exists (select 1 from public.solicitacoes_rh_etapas e
                 where e.solicitacao_id = v_sol and e.id <> old.id
                   and (e.status = 'reprovada' or (e.status = 'pendente' and e.ordem < old.ordem))) then
    raise exception 'Esta etapa não é a da vez.' using errcode = '42501';
  end if;
  new.decidido_em := now();
  new.decidido_por := v_eu;
  return new;
end $$;

drop trigger if exists rh_etapas_guarda on public.solicitacoes_rh_etapas;
create trigger rh_etapas_guarda
  before insert or update or delete on public.solicitacoes_rh_etapas
  for each row execute function app_private.rh_etapas_guarda();

-- ----------------------------------------------------------------------------
-- Envelope
-- ----------------------------------------------------------------------------
create or replace function app_private.rh_envelope_guarda()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app_private.rh_confiavel() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pendente';
    new.created_at := now();   -- a janela de abertura das etapas conta daqui
    new.concluida_em := null;
    new.reenvios := 0;
    new.cancelamento_motivo := null; new.cancelamento_por := null; new.cancelamento_em := null;
    new.edicao_motivo := null;       new.edicao_por := null;       new.edicao_em := null;
    new.devolucao_motivo := null;    new.devolucao_por := null;    new.devolucao_em := null;
    return new;
  end if;

  -- Status: o aprovador marca 'reprovada' (há etapa reprovada); o solicitante
  -- volta para 'pendente' depois de reabrir a etapa (não sobra reprovada).
  if new.status is distinct from old.status
     and not (new.status = 'reprovada' and old.status = 'pendente'
              and exists (select 1 from public.solicitacoes_rh_etapas
                           where solicitacao_id = old.id and status = 'reprovada'))
     and not (new.status = 'pendente' and old.status = 'reprovada'
              and old.gestor_id = app_private.my_colaborador_id()
              and not exists (select 1 from public.solicitacoes_rh_etapas
                               where solicitacao_id = old.id and status = 'reprovada')) then
    raise exception 'A situação da requisição muda pelo fluxo de aprovação.' using errcode = '42501';
  end if;

  if new.gestor_id is distinct from old.gestor_id or new.tipo is distinct from old.tipo
     or new.concluida_em is distinct from old.concluida_em
     or (new.reenvios is distinct from old.reenvios
         and not (old.status = 'reprovada' and new.status = 'pendente'
                  and new.reenvios = coalesce(old.reenvios, 0) + 1))
     or new.numero is distinct from old.numero or new.created_at is distinct from old.created_at
     or new.cancelamento_por is distinct from old.cancelamento_por or new.cancelamento_em is distinct from old.cancelamento_em
     or new.edicao_por is distinct from old.edicao_por or new.edicao_em is distinct from old.edicao_em
     or new.devolucao_por is distinct from old.devolucao_por or new.devolucao_em is distinct from old.devolucao_em then
    raise exception 'Campo controlado pelo fluxo de aprovação.' using errcode = '42501';
  end if;

  if (new.colaborador_id, new.justificativa, new.salario_proposto, new.iniciativa,
      new.funcao_proposta, new.cargo_proposto, new.origem_solicitacao_id)
     is distinct from
     (old.colaborador_id, old.justificativa, old.salario_proposto, old.iniciativa,
      old.funcao_proposta, old.cargo_proposto, old.origem_solicitacao_id)
     and (old.status in ('concluida', 'cancelada') or app_private.rh_tem_aprovacao(old.id)
          or old.gestor_id is distinct from app_private.my_colaborador_id()) then
    raise exception 'A requisição já tem aprovação: o conteúdo não pode mais ser alterado. Edite a requisição para recomeçar a aprovação.'
      using errcode = '42501';
  end if;

  return new;
end $$;

drop trigger if exists rh_envelope_guarda on public.solicitacoes_rh;
create trigger rh_envelope_guarda
  before insert or update on public.solicitacoes_rh
  for each row execute function app_private.rh_envelope_guarda();

-- ----------------------------------------------------------------------------
-- Detalhe (as quatro tabelas com solicitacao_id)
-- ----------------------------------------------------------------------------
create or replace function app_private.rh_detalhe_trava()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_sol uuid := coalesce(new.solicitacao_id, old.solicitacao_id);
begin
  if app_private.rh_confiavel() then
    return coalesce(new, old);
  end if;
  if app_private.rh_tem_aprovacao(v_sol)
     or exists (select 1 from public.solicitacoes_rh
                 where id = v_sol and status in ('concluida', 'cancelada')) then
    raise exception 'A requisição já tem aprovação: os dados não podem mais ser alterados. Edite a requisição para recomeçar a aprovação.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists ajudas_custo_trava on public.ajudas_custo;
drop function if exists app_private.ajudas_custo_trava();

do $$
declare t text;
begin
  foreach t in array array['ajudas_custo', 'mapeamentos', 'vagas', 'formularios_contratacao'] loop
    execute format('drop trigger if exists rh_detalhe_trava on public.%I', t);
    execute format('create trigger rh_detalhe_trava before insert or update or delete on public.%I
                    for each row execute function app_private.rh_detalhe_trava()', t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- RPCs do solicitante
-- ----------------------------------------------------------------------------
create or replace function public.responder_requisicao_rh(p_sol uuid, p_etapa uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.my_colaborador_id();
  s    public.solicitacoes_rh;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador vinculado.' using errcode = '42501';
  end if;
  select * into s from public.solicitacoes_rh where id = p_sol for update;
  if s.id is null then
    raise exception 'Requisição não encontrada.' using errcode = 'P0002';
  end if;
  if s.gestor_id is distinct from v_eu then
    raise exception 'Só o solicitante responde à reprovação.' using errcode = '42501';
  end if;

  perform set_config('app.rh_confiavel', 'on', true);
  update public.solicitacoes_rh_etapas
     set status = 'pendente', justificativa = null, decidido_em = null, decidido_por = null
   where id = p_etapa and solicitacao_id = p_sol and status = 'reprovada';
  if not found then
    perform set_config('app.rh_confiavel', '', true);
    raise exception 'Esta requisição já foi retomada. Atualize a página.' using errcode = '22023';
  end if;
  update public.solicitacoes_rh
     set status = 'pendente', reenvios = coalesce(reenvios, 0) + 1, updated_at = now()
   where id = p_sol;
  perform set_config('app.rh_confiavel', '', true);
end $$;

create or replace function public.reenviar_requisicao_rh(p_sol uuid, p_etapas jsonb, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_eu     uuid := app_private.my_colaborador_id();
  v_dono   uuid;
  v_status text;
  v_qtd    int;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador vinculado.' using errcode = '42501';
  end if;

  -- for update: segura a linha até o fim da transação, então um aprovador que
  -- decida no mesmo instante espera e a checagem de status abaixo vale.
  select gestor_id, status into v_dono, v_status
  from public.solicitacoes_rh where id = p_sol for update;

  if not found then
    raise exception 'Requisição não encontrada.' using errcode = 'P0002';
  end if;
  if v_dono is distinct from v_eu then
    raise exception 'Só o solicitante pode editar a própria requisição.' using errcode = '42501';
  end if;
  if v_status <> 'pendente' then
    raise exception 'Esta requisição não está mais em andamento (situação: %).', v_status
      using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_etapas, '[]'::jsonb)) e
              where coalesce(e ->> 'tipo_etapa', '') not in ('aprovacao', 'execucao')) then
    raise exception 'Tipo de etapa inválido.' using errcode = '22023';
  end if;

  perform set_config('app.rh_confiavel', 'on', true);
  delete from public.solicitacoes_rh_etapas where solicitacao_id = p_sol;

  -- O status vem do banco, não da tela: tudo nasce pendente, menos a etapa do
  -- próprio solicitante (auto-aprovação, como na abertura).
  insert into public.solicitacoes_rh_etapas
    (solicitacao_id, ordem, aprovador_id, papel, tipo_etapa, status, decidido_em, decidido_por)
  select p_sol,
         (e ->> 'ordem')::int,
         (e ->> 'aprovador_id')::uuid,
         e ->> 'papel',
         e ->> 'tipo_etapa',
         case when x.auto then 'auto_aprovada' else 'pendente' end,
         case when x.auto then now() end,
         case when x.auto then v_eu end
  from jsonb_array_elements(coalesce(p_etapas, '[]'::jsonb)) e
  cross join lateral (select (e ->> 'tipo_etapa') = 'aprovacao'
                             and (e ->> 'status') = 'auto_aprovada'
                             and (e ->> 'aprovador_id')::uuid = v_eu as auto) x;

  get diagnostics v_qtd = row_count;
  if v_qtd = 0 then
    raise exception 'A cadeia de aprovação veio vazia — nada foi alterado.' using errcode = '22023';
  end if;

  update public.solicitacoes_rh
     set status        = 'pendente',
         reenvios      = coalesce(reenvios, 0) + 1,
         edicao_motivo = p_motivo,
         edicao_por    = v_eu,
         edicao_em     = now(),
         updated_at    = now()
   where id = p_sol;
  perform set_config('app.rh_confiavel', '', true);
end;
$$;

-- Reprocessar (DP): a concessão fecha a etapa de execução e conclui a requisição.
create or replace function public.ac_reprocessar_solicitacao(p_sol uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app_private.ac_exigir_dp();
  perform set_config('app.rh_confiavel', 'on', true);
  v := app_private.ac_receber_solicitacao(p_sol);
  perform set_config('app.rh_confiavel', '', true);
  if v is not null then
    update public.ac_gatilho_falhas set resolvida = true where solicitacao_id = p_sol;
  end if;
  return v;
end $$;

revoke all on function app_private.rh_confiavel() from public, anon, authenticated;
revoke all on function app_private.rh_tem_aprovacao(uuid) from public, anon, authenticated;
revoke all on function app_private.rh_etapas_guarda() from public, anon, authenticated;
revoke all on function app_private.rh_envelope_guarda() from public, anon, authenticated;
revoke all on function app_private.rh_detalhe_trava() from public, anon, authenticated;
revoke all on function public.responder_requisicao_rh(uuid, uuid) from public, anon;
grant execute on function public.responder_requisicao_rh(uuid, uuid) to authenticated;
revoke all on function public.reenviar_requisicao_rh(uuid, jsonb, text) from public, anon;
grant execute on function public.reenviar_requisicao_rh(uuid, jsonb, text) to authenticated;
revoke all on function public.ac_reprocessar_solicitacao(uuid) from public, anon;
grant execute on function public.ac_reprocessar_solicitacao(uuid) to authenticated;
