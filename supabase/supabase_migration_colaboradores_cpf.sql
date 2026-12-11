-- Migration: CPF no cadastro de colaboradores (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do dono em 11/12/2026: campo CPF na listagem de colaboradores do DP
-- (/admin/listagem), preenchido a partir da planilha "Dados PHD 1.xlsx"; a
-- Gestão de Ajuda de Custo passa a usar o CPF e a data de nascimento do
-- cadastro de colaboradores.
--
-- Por que tabela à parte: public.colaboradores é lida inteira por qualquer
-- usuário logado. O CPF fica em public.colaboradores_cpf, sem acesso direto
-- (RLS ligada, sem política, sem grant): só pelas RPCs abaixo, para admin,
-- RH/DP, DP da Ajuda de Custo ou o super admin.
--
-- OS CPFs NÃO ESTÃO NESTE ARQUIVO (repositório público): a carga da planilha
-- foi feita uma vez direto no banco.
--
-- CPF da Ajuda de Custo: o do cadastro tem prioridade; sem ele, o da
-- concessão (como antes). Salvar CPF na concessão também grava no cadastro.
--
-- Pré-requisito: supabase_migration_gestao_ajuda_custo.sql e
-- supabase_migration_ajuda_custo_seguranca.sql. Pode rodar antes do deploy do
-- front.
-- ============================================================================

create table if not exists public.colaboradores_cpf (
  colaborador_id uuid primary key references public.colaboradores(id) on delete cascade,
  cpf            text not null check (cpf ~ '^\d{11}$'),
  origem         text,
  atualizado_por uuid references public.colaboradores(id),
  atualizado_em  timestamptz not null default now()
);
alter table public.colaboradores_cpf enable row level security;
revoke all on public.colaboradores_cpf from public, anon, authenticated;

-- CPF com dígitos verificadores válidos (só dígitos, 11, não repetidos).
create or replace function app_private.cpf_valido(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  for k in 9..10 loop
    s := 0;
    for i in 1..k loop
      s := s + substr(d, i, 1)::int * (k + 2 - i);
    end loop;
    r := (s * 10) % 11;
    if r = 10 then r := 0; end if;
    if r <> substr(d, k + 1, 1)::int then return false; end if;
  end loop;
  return true;
end $$;

create or replace function app_private.pode_ver_cpf()
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.is_admin() or app_private.is_rh_dp() or app_private.is_portal_super_admin()
      or app_private.ac_eh_dp()
$$;

-- Lista de CPFs (para a listagem do DP).
create or replace function public.cpfs_colaboradores()
returns table (colaborador_id uuid, cpf text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.pode_ver_cpf() then
    raise exception 'Sem acesso ao CPF dos colaboradores.' using errcode = '42501';
  end if;
  return query select c.colaborador_id, c.cpf from public.colaboradores_cpf c;
end $$;

-- Grava (ou apaga, com vazio) o CPF de um colaborador.
create or replace function public.definir_cpf_colaborador(p_colab uuid, p_cpf text)
returns void language plpgsql security definer set search_path = '' as $$
declare v text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
begin
  if not app_private.pode_ver_cpf() then
    raise exception 'Sem acesso ao CPF dos colaboradores.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.colaboradores where id = p_colab) then
    raise exception 'Colaborador não encontrado.';
  end if;
  if v = '' then
    delete from public.colaboradores_cpf where colaborador_id = p_colab;
    return;
  end if;
  if not app_private.cpf_valido(v) then raise exception 'CPF inválido: confira os dígitos.'; end if;
  insert into public.colaboradores_cpf (colaborador_id, cpf, origem, atualizado_por)
  values (p_colab, v, 'cadastro', app_private.my_colaborador_id())
  on conflict (colaborador_id) do update
    set cpf = excluded.cpf, origem = excluded.origem, atualizado_por = excluded.atualizado_por, atualizado_em = now();
end $$;

-- ----------------------------------------------------------------------------
-- Ajuda de Custo: CPF do cadastro primeiro; data de nascimento do cadastro
-- ----------------------------------------------------------------------------
create or replace function public.ac_concessoes_cadastro()
returns table (id uuid, cpf text, codigo_rm text, centro_custo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select c.id, coalesce(p.cpf, c.cpf), c.codigo_rm, c.centro_custo
    from public.ac_concessoes c
    left join public.colaboradores_cpf p on p.colaborador_id = c.colaborador_id;
end $$;

create or replace function public.ac_dados_recarga(p_lote uuid)
returns table (lancamento_id uuid, cpf text, data_nascimento date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select l.id,
         coalesce(p.cpf, k.cpf, (select s.cpf from public.ac_concessoes s
                                  where s.colaborador_id = l.colaborador_id and s.cpf is not null
                                  order by s.atualizado_em desc limit 1)),
         c.data_nascimento
    from public.ac_lancamentos l
    left join public.ac_concessoes k on k.id = l.concessao_id
    left join public.colaboradores c on c.id = l.colaborador_id
    left join public.colaboradores_cpf p on p.colaborador_id = l.colaborador_id
   where l.lote_id = p_lote;
end $$;

-- Editar a concessão com CPF válido também grava o CPF no cadastro.
create or replace function public.ac_atualizar_concessao(
  p_id uuid, p_empresa text, p_obra text, p_cpf text, p_codigo_rm text, p_centro_custo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes public.ac_concessoes;
  v_cpf text := nullif(regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g'), '');
begin
  perform app_private.ac_exigir_dp();
  select * into antes from public.ac_concessoes where id = p_id;
  if antes.id is null then raise exception 'Concessão não encontrada.'; end if;
  update public.ac_concessoes
     set empresa = nullif(p_empresa, ''), obra = nullif(btrim(p_obra), ''),
         cpf = v_cpf,
         codigo_rm = nullif(btrim(p_codigo_rm), ''), centro_custo = nullif(btrim(p_centro_custo), ''),
         atualizado_em = now()
   where id = p_id;
  if v_cpf is not null and app_private.cpf_valido(v_cpf) then
    insert into public.colaboradores_cpf (colaborador_id, cpf, origem, atualizado_por)
    values (antes.colaborador_id, v_cpf, 'concessao', app_private.ac_meu_id())
    on conflict (colaborador_id) do update
      set cpf = excluded.cpf, origem = excluded.origem, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  end if;
  -- Coligada/obra seguem para os lançamentos que ainda não foram para lote.
  update public.ac_lancamentos
     set empresa = nullif(p_empresa, ''), obra = nullif(btrim(p_obra), ''), atualizado_em = now()
   where concessao_id = p_id and lote_id is null and status <> 'cancelado';
  perform app_private.ac_evento(null, 'concessao', p_id::text, 'cadastro_atualizado',
    (select jsonb_build_object(
       'antes', jsonb_build_object('empresa', antes.empresa, 'obra', antes.obra, 'cpf', antes.cpf,
                                   'codigo_rm', antes.codigo_rm, 'centro_custo', antes.centro_custo),
       'depois', jsonb_build_object('empresa', c.empresa, 'obra', c.obra, 'cpf', c.cpf,
                                    'codigo_rm', c.codigo_rm, 'centro_custo', c.centro_custo))
       from public.ac_concessoes c where c.id = p_id));
end $$;

revoke all on function app_private.cpf_valido(text) from public, anon, authenticated;
revoke all on function app_private.pode_ver_cpf() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'cpfs_colaboradores()',
    'definir_cpf_colaborador(uuid, text)',
    'ac_concessoes_cadastro()',
    'ac_dados_recarga(uuid)',
    'ac_atualizar_concessao(uuid, text, text, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
