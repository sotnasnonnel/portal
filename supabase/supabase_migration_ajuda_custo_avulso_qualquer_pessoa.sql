-- Migration: lançamento avulso para qualquer pessoa do portal (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 11/12/2026 (Conferência do mês, Gestão de Ajuda de Custo):
--   1) O beneficiário do lançamento avulso pode ser qualquer pessoa com
--      cadastro no portal, mesmo sem concessão. A concessão fica opcional.
--   2) O gestor que aprova o avulso é buscado no portal (perfil gestor,
--      coordenador ou admin: são os que abrem a tela de aprovação). O padrão é
--      o gestor da concessão, ou o superior do cadastro.
--   3) Coligada e obra vêm do formulário: sem coligada o item não pode ser
--      encaminhado ao gestor (ac_validar_e_encaminhar).
--
-- Pré-requisitos: supabase_migration_gestao_ajuda_custo.sql e
-- supabase_migration_ajuda_custo_ajustes_dp.sql. Pode rodar antes do deploy do
-- front (só acrescenta; ac_criar_avulso continua no ar para o front antigo).
-- ============================================================================

-- Gestores que podem aprovar (perfil que abre /gestao-ajuda-custo/aprovacao).
create or replace function public.ac_buscar_gestores(p_termo text)
returns table (id uuid, nome text, email text, perfil text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_termo, ''))) < 2 then return; end if;
  return query
  select c.id, c.nome, c.email, c.perfil
    from public.colaboradores c
   where c.ativo is not false and c.candidato is not true
     and c.perfil in ('gestor', 'coordenador', 'admin')
     and app_private.ac_chave_nome(c.nome || ' ' || coalesce(c.email, '')) like '%' || app_private.ac_chave_nome(p_termo) || '%'
   order by c.nome
   limit 20;
end $$;

-- Superior do cadastro de uma pessoa: o gestor padrão do avulso sem concessão.
create or replace function public.ac_superior_de(p_colab uuid)
returns table (id uuid, nome text, email text, perfil text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select s.id, s.nome, s.email, s.perfil
    from public.colaboradores c
    join public.colaboradores s on s.id = c.superior_id
   where c.id = p_colab;
end $$;

-- Lançamento avulso (complementar ou ajuste) para qualquer pessoa do portal.
-- p_concessao é opcional; se vier, tem de ser da mesma pessoa.
create or replace function public.ac_criar_avulso_pessoa(
  p_mes text, p_colab uuid, p_concessao uuid, p_gestor uuid, p_empresa text, p_obra text,
  p_tipo text, p_valor numeric, p_justificativa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app_private.ac_exigir_dp();
  if p_tipo not in ('complementar', 'ajuste') then raise exception 'Tipo inválido.'; end if;
  if length(btrim(coalesce(p_justificativa, ''))) < 8 then
    raise exception 'A justificativa é obrigatória (mínimo de 8 caracteres).';
  end if;
  if p_valor is null or p_valor = 0 or round(p_valor, 2) <> p_valor then raise exception 'Valor inválido.'; end if;
  if p_tipo = 'complementar' and p_valor < 0 then
    raise exception 'Complementar é sempre positivo. Para descontar, use Ajuste.';
  end if;
  if not exists (select 1 from public.ac_competencias where mes = p_mes and status = 'aberta') then
    raise exception 'Competência % não está aberta.', p_mes;
  end if;
  if not exists (select 1 from public.colaboradores where id = p_colab and candidato is not true) then
    raise exception 'Beneficiário não encontrado no cadastro do portal.';
  end if;
  if p_concessao is not null
     and not exists (select 1 from public.ac_concessoes where id = p_concessao and colaborador_id = p_colab) then
    raise exception 'A concessão escolhida não é do beneficiário.';
  end if;
  if p_gestor is null then raise exception 'Escolha o gestor que vai aprovar.'; end if;
  if not exists (select 1 from public.colaboradores
                  where id = p_gestor and ativo is not false and candidato is not true
                    and perfil in ('gestor', 'coordenador', 'admin')) then
    raise exception 'O gestor precisa estar ativo no portal com perfil gestor, coordenador ou admin.';
  end if;
  if p_empresa is null or p_empresa not in ('PHD ENGENHARIA', 'PHD ASSESSORIA') then
    raise exception 'Escolha a coligada.';
  end if;

  insert into public.ac_lancamentos (competencia, concessao_id, colaborador_id, gestor_id, empresa, obra, tipo,
                                     valor_original, valor, observacao)
  values (p_mes, p_concessao, p_colab, p_gestor, p_empresa, nullif(btrim(coalesce(p_obra, '')), ''), p_tipo,
          p_valor, p_valor, btrim(p_justificativa))
  returning id into v;
  perform app_private.ac_evento(p_mes, 'lancamento', v::text, 'avulso_criado',
    jsonb_build_object('tipo', p_tipo, 'valor', p_valor, 'justificativa', p_justificativa,
                       'colaborador_id', p_colab, 'concessao_id', p_concessao, 'gestor_id', p_gestor,
                       'empresa', p_empresa));
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'ac_buscar_gestores(text)',
    'ac_superior_de(uuid)',
    'ac_criar_avulso_pessoa(text, uuid, uuid, uuid, text, text, text, numeric, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
