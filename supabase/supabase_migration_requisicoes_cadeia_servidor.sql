-- Migration: cadeia de aprovação das Requisições do DP calculada no banco (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Antes: a tela calculava quem aprova (fluxo do gestor + alçada de Gente &
-- Cultura) e gravava as etapas; o banco aceitava qualquer cadeia vinda dela.
-- Agora o banco recalcula a cadeia a partir de fontes que o solicitante não
-- edita e SUBSTITUI a que a tela gravou, sempre que:
--   - etapas são inseridas (abertura da requisição);
--   - o detalhe (ajudas_custo, mapeamentos, vagas, formularios_contratacao) é
--     gravado, porque a função da vaga/contratação muda a alçada;
--   - o conteúdo do envelope que pesa na alçada muda (colaborador, função);
--   - a requisição é editada em andamento (reenviar_requisicao_rh ignora as
--     etapas mandadas pela tela).
-- Só enquanto ninguém decidiu: com aprovação, reprovação ou execução gravada,
-- a cadeia não muda mais.
--
-- Regras (cópia de src/config/aprovacao.js + src/config/alcadas.js +
-- src/services/alcadas.js; mudou lá, muda aqui):
--   1. Fluxo do gestor em solicitacoes_rh_fluxos (só o admin edita): slot do
--      tipo; sem ele, Mapeamento -> Lucas Ferraz e os outros tipos -> slot
--      geral (aumento_salario). Sem nenhum: erro "SEM_FLUXO".
--   2. Alçada §5 (Gente & Cultura), acrescentada sem repetir pessoa:
--      contratação dentro do headcount -> GERENTE, RH; nova vaga -> DIRETOR_AREA,
--      FINANCEIRO; liderança -> CEO (backoffice) ou COO (operação); alta
--      liderança põe o CEO por último. Papel de grupo vira a 1ª pessoa dele.
--      Alessandra Sobral nunca entra (EXCLUIDOS_DP).
--   3. Auto-aprovação na etapa do próprio solicitante; execução no Sistema PHD (DP).
--
-- Também: responder_requisicao_rh e a reabertura direta exigem a requisição
-- 'reprovada' (não revivem requisição cancelada).
--
-- Sem pré-requisito de deploy: a tela continua calculando (para avisos e
-- erros); o banco só garante o resultado.
-- ============================================================================

create or replace function app_private.rh_nivel_lideranca(p_funcao text)
returns text language sql immutable set search_path = '' as $$
  select case
    when f = '' then 'nenhuma'
    when f like '%CEO%' or f like '%DIRETOR%' or f like '%GERENTE EXECUTIVO%' then 'alta_lideranca'
    when f like '%GERENTE%' or f like '%HEAD%' or f like '%COORDENADOR%' then 'lideranca'
    else 'nenhuma' end
  from (select upper(btrim(translate(coalesce(p_funcao, ''),
          'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
          'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'))) as f) x
$$;

-- Cadeia calculada: (ordem, aprovador_id, papel, tipo_etapa, status).
create or replace function app_private.rh_calcular_cadeia(p_sol uuid)
returns table (ordem int, aprovador_id uuid, papel text, tipo_etapa text, status text)
language plpgsql stable security definer set search_path = '' as $$
declare
  s          public.solicitacoes_rh;
  c_admin    constant uuid := '99f54a6a-34f7-45f4-9cb8-6e10980ed637';   -- Sistema PHD (DP)
  c_mapeam   constant uuid := '554ec9c1-c4fb-4b5a-b4a6-040c835acca5';   -- Lucas Ferraz
  c_excluido constant uuid := '67baf407-547d-4a94-8c30-9de37cd719e5';   -- Alessandra Sobral
  c_rotulo   constant jsonb := '{"GERENTE":"Gerente (superior direto)","GERENTE_EXECUTIVO":"Gerente Executivo",
    "DIRETOR_AREA":"Diretor da área","CEO":"CEO","COO":"COO (Diretor de Operações)",
    "DIRETOR_COMERCIAL":"Diretor Comercial","GERENTE_FINANCEIRO":"Gerente Financeiro",
    "FINANCEIRO":"Financeiro","RH":"Gente & Cultura","JURIDICO":"Jurídico","CONSELHO":"Conselho / Sócios"}';
  v_fluxo    jsonb;
  v_achou    boolean := false;
  v_ids      uuid[] := '{}';
  v_nomes    text[] := '{}';
  v_txt      text;
  v_id       uuid;
  v_nome     text;
  v_funcao   text;
  v_atual    text;
  v_nivel    text;
  v_caso     text;
  v_area     text;
  v_papeis   text[] := '{}';
  v_lacunas  text[] := '{}';
  v_seq      int;
  r          record;
  i          int;
begin
  select * into s from public.solicitacoes_rh where id = p_sol;
  if s.id is null then
    raise exception 'Requisição não encontrada.' using errcode = 'P0002';
  end if;

  -- 1) fluxo configurado
  select f.aprovadores into v_fluxo from public.solicitacoes_rh_fluxos f
   where f.solicitante_id = s.gestor_id and f.tipo = s.tipo and f.iniciativa = '';
  v_achou := found;
  if not v_achou then
    if s.tipo = 'mapeamento' then
      v_fluxo := jsonb_build_array(c_mapeam::text); v_achou := true;
    elsif s.tipo <> 'aumento_salario' then
      select f.aprovadores into v_fluxo from public.solicitacoes_rh_fluxos f
       where f.solicitante_id = s.gestor_id and f.tipo = 'aumento_salario' and f.iniciativa = '';
      v_achou := found;
    end if;
  end if;
  if not v_achou then
    raise exception 'SEM_FLUXO' using errcode = '22023',
      hint = 'O administrador ainda não configurou o fluxo de aprovação deste solicitante.';
  end if;

  for v_txt in select x from jsonb_array_elements_text(
                 case when jsonb_typeof(v_fluxo) = 'array' then v_fluxo else '[]'::jsonb end) x loop
    v_txt := lower(btrim(v_txt));
    continue when v_txt = '';
    v_id := v_txt::uuid;
    select c.nome into v_nome from public.colaboradores c where c.id = v_id;
    if v_nome is null then
      raise exception 'Aprovador sem nome resolvido (id %). Peça ao DP para revisar o fluxo.', v_id using errcode = '22023';
    end if;
    v_ids := v_ids || v_id;
    v_nomes := v_nomes || v_nome;
  end loop;

  -- 2) alçada de Gente & Cultura
  select c.funcao into v_atual from public.colaboradores c where c.id = s.colaborador_id;
  v_funcao := case s.tipo
    when 'aumento_salario' then
      case when (case app_private.rh_nivel_lideranca(s.funcao_proposta) when 'alta_lideranca' then 2 when 'lideranca' then 1 else 0 end)
              > (case app_private.rh_nivel_lideranca(v_atual) when 'alta_lideranca' then 2 when 'lideranca' then 1 else 0 end)
           then s.funcao_proposta else v_atual end
    when 'desligamento' then v_atual
    when 'nova_vaga' then (select v.funcao from public.vagas v where v.solicitacao_id = p_sol limit 1)
    when 'formulario_contratacao' then (select fc.cargo_nivel from public.formularios_contratacao fc where fc.solicitacao_id = p_sol limit 1)
    else v_atual end;
  v_nivel := app_private.rh_nivel_lideranca(v_funcao);

  v_caso := case s.tipo
    when 'desligamento' then case when v_nivel <> 'nenhuma' then 'desligamento_lideranca' end
    when 'aumento_salario' then case when v_nivel <> 'nenhuma' then 'lideranca' end
    when 'formulario_contratacao' then case when v_nivel <> 'nenhuma' then 'lideranca' else 'contratacao_dentro_headcount' end
    when 'nova_vaga' then 'vaga_nova_fora_quadro'
    end;

  if v_caso is not null then
    if v_caso in ('lideranca', 'desligamento_lideranca') then
      begin
        v_area := public.alcadas_area_colaborador(coalesce(s.colaborador_id, s.gestor_id));
      exception when others then v_area := null;
      end;
    end if;
    v_papeis := case v_caso
      when 'contratacao_dentro_headcount' then array['GERENTE', 'RH']
      when 'vaga_nova_fora_quadro' then array['DIRETOR_AREA', 'FINANCEIRO']
      else case v_area when 'backoffice' then array['CEO'] when 'operacao' then array['COO'] else '{}'::text[] end
      end;
    if v_nivel = 'alta_lideranca' and v_caso <> 'contratacao_dentro_headcount' then
      v_papeis := array_remove(v_papeis, 'CEO') || 'CEO'::text;   -- Trava Headcount: CEO por último
    end if;

    v_seq := null;
    for r in
      select t.seq, t.papel as cod, t.colaborador_id as cid, t.nome as cnome,
             count(t.colaborador_id) over (partition by t.seq) as qtd,
             row_number() over (partition by t.seq order by t.ord) as pos
        from public.alcadas_resolver_papeis(s.gestor_id, v_papeis)
             with ordinality as t(seq, papel, colaborador_id, nome, email, origem, ord)
       order by t.seq, t.ord
    loop
      if r.qtd = 0 then
        if r.pos = 1 then v_lacunas := v_lacunas || r.cod; end if;
        continue;
      end if;
      -- só a 1ª pessoa de cada papel (papel de grupo colapsa nela)
      continue when r.cid is null or v_seq is not distinct from r.seq;
      v_seq := r.seq;
      continue when r.cid = c_excluido or r.cid = any(v_ids);
      v_ids := v_ids || r.cid;
      v_nomes := v_nomes || case when r.qtd = 1 then r.cnome
                                 else r.cnome || ' — ' || coalesce(c_rotulo ->> r.cod, r.cod) end;
    end loop;

    if array_length(v_lacunas, 1) > 0 then
      raise exception 'Esta solicitação exige aprovação de %, mas não há ninguém atribuído. Peça ao Financeiro para configurar em Alçadas → Papéis antes de enviar.',
        (select string_agg(coalesce(c_rotulo ->> l, l), ', ') from unnest(v_lacunas) l) using errcode = '22023';
    end if;
  end if;

  -- 3) etapas
  for i in 1 .. coalesce(array_length(v_ids, 1), 0) loop
    ordem := i; aprovador_id := v_ids[i]; papel := v_nomes[i]; tipo_etapa := 'aprovacao';
    status := case when v_ids[i] = s.gestor_id then 'auto_aprovada' else 'pendente' end;
    return next;
  end loop;
  ordem := coalesce(array_length(v_ids, 1), 0) + 1; aprovador_id := c_admin;
  papel := 'Admin (execução)'; tipo_etapa := 'execucao'; status := 'pendente';
  return next;
end $$;

-- Troca a cadeia gravada pela calculada (enquanto ninguém decidiu).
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

  select string_agg(e.aprovador_id || '|' || e.tipo_etapa || '|' || e.status, ',' order by e.ordem)
    into v_atual from public.solicitacoes_rh_etapas e where e.solicitacao_id = p_sol;
  select string_agg(t.aprovador_id || '|' || t.tipo_etapa || '|' || t.status, ',' order by t.ordem)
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

-- ----------------------------------------------------------------------------
-- Gatilhos que chamam o cálculo
-- ----------------------------------------------------------------------------
create or replace function app_private.rh_cadeia_das_etapas()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if app_private.rh_confiavel() then return null; end if;
  for r in select distinct solicitacao_id from novas_cadeia loop
    perform app_private.rh_aplicar_cadeia(r.solicitacao_id);
  end loop;
  return null;
end $$;

drop trigger if exists rh_cadeia_das_etapas on public.solicitacoes_rh_etapas;
create trigger rh_cadeia_das_etapas
  after insert on public.solicitacoes_rh_etapas
  referencing new table as novas_cadeia
  for each statement execute function app_private.rh_cadeia_das_etapas();

create or replace function app_private.rh_cadeia_do_conteudo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app_private.rh_confiavel() then return null; end if;
  if tg_table_name = 'solicitacoes_rh' then
    if (new.colaborador_id, new.funcao_proposta, new.tipo) is not distinct from (old.colaborador_id, old.funcao_proposta, old.tipo) then
      return null;
    end if;
    perform app_private.rh_aplicar_cadeia(new.id);
  else
    perform app_private.rh_aplicar_cadeia(new.solicitacao_id);
  end if;
  return null;
end $$;

drop trigger if exists rh_cadeia_do_envelope on public.solicitacoes_rh;
create trigger rh_cadeia_do_envelope
  after update on public.solicitacoes_rh
  for each row execute function app_private.rh_cadeia_do_conteudo();

-- "aa_": roda antes de ac_receber_do_detalhe (ordem alfabética), então a
-- concessão da Ajuda de Custo só olha a cadeia já recalculada.
do $$
declare t text;
begin
  foreach t in array array['ajudas_custo', 'mapeamentos', 'vagas', 'formularios_contratacao'] loop
    execute format('drop trigger if exists aa_rh_cadeia_do_detalhe on public.%I', t);
    execute format('create trigger aa_rh_cadeia_do_detalhe after insert or update on public.%I
                    for each row execute function app_private.rh_cadeia_do_conteudo()', t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- Editar em andamento: cadeia do banco, etapas da tela ignoradas
-- ----------------------------------------------------------------------------
create or replace function public.reenviar_requisicao_rh(p_sol uuid, p_etapas jsonb default null, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_eu     uuid := app_private.my_colaborador_id();
  v_dono   uuid;
  v_status text;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador vinculado.' using errcode = '42501';
  end if;

  -- for update: um aprovador que decida no mesmo instante espera.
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

  perform set_config('app.rh_confiavel', 'on', true);
  delete from public.solicitacoes_rh_etapas where solicitacao_id = p_sol;
  perform app_private.rh_aplicar_cadeia(p_sol);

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

-- ----------------------------------------------------------------------------
-- Responder à reprovação: só requisição reprovada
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
  if s.status <> 'reprovada' then
    raise exception 'Esta requisição não está reprovada (situação: %). Atualize a página.', s.status using errcode = '22023';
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
   where id = p_sol and status = 'reprovada';
  perform set_config('app.rh_confiavel', '', true);
end $$;

-- ----------------------------------------------------------------------------
-- Guarda das etapas: reabrir direto também só com a requisição reprovada
-- (cópia de supabase_migration_requisicoes_etapas_seguranca.sql + essa condição)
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
  if old.status = 'reprovada' and new.status = 'pendente' and s.gestor_id = v_eu and s.status = 'reprovada'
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

revoke all on function app_private.rh_nivel_lideranca(text) from public, anon, authenticated;
revoke all on function app_private.rh_calcular_cadeia(uuid) from public, anon, authenticated;
revoke all on function app_private.rh_aplicar_cadeia(uuid) from public, anon, authenticated;
revoke all on function app_private.rh_cadeia_das_etapas() from public, anon, authenticated;
revoke all on function app_private.rh_cadeia_do_conteudo() from public, anon, authenticated;
revoke all on function public.reenviar_requisicao_rh(uuid, jsonb, text) from public, anon;
grant execute on function public.reenviar_requisicao_rh(uuid, jsonb, text) to authenticated;
revoke all on function public.responder_requisicao_rh(uuid, uuid) from public, anon;
grant execute on function public.responder_requisicao_rh(uuid, uuid) to authenticated;
