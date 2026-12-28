-- Migration: gestor da Ajuda de Custo acompanha o cadastro (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 28/12/2026 (Conferência do mês): trocar o gestor em Gestão de
-- Pessoas não mudava o gestor na Conferência, porque ac_concessoes e
-- ac_lancamentos guardam uma cópia (gestor_id). Agora:
--   1) Mudou colaboradores.superior_id, por qualquer tela: as concessões e os
--      lançamentos abertos da pessoa vão para o novo gestor (gatilho).
--   2) ac_trocar_gestor: o DP troca pela Conferência. Grava o superior no
--      cadastro, então vale para o portal inteiro.
--   3) A replicação de mês usa o gestor da concessão (atualizado), não o que
--      ficou gravado no lançamento do mês de origem.
-- Não mudam: item aprovado, em lote, cancelado ou de competência fechada. Item
-- que estava com o gestor antigo volta ao DP para ser encaminhado ao novo.
-- Não corrige sozinha as trocas feitas ANTES dela.
--
-- Pré-requisito: supabase_migration_ajuda_custo_complemento.sql.
-- Aplicar ANTES do deploy do front (o botão "Trocar gestor" chama a RPC).
-- ============================================================================

create or replace function app_private.ac_pode_aprovar(p_gestor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.colaboradores
                  where id = p_gestor and ativo is not false and candidato is not true
                    and perfil in ('gestor', 'coordenador', 'admin'))
$$;

-- Leva concessões e lançamentos abertos da pessoa para o gestor. Devolve quantos lançamentos mudaram.
create or replace function app_private.ac_aplicar_gestor(p_colab uuid, p_gestor uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_conc int; v_lanc int;
begin
  update public.ac_concessoes
     set gestor_id = p_gestor, atualizado_em = now()
   where colaborador_id = p_colab and status in ('ativa', 'encerrada') and gestor_id is distinct from p_gestor;
  get diagnostics v_conc = row_count;

  update public.ac_lancamentos l
     set gestor_id = p_gestor,
         validado_dp_por = case when l.status = 'aguardando_gestor' then null else l.validado_dp_por end,
         validado_dp_em = case when l.status = 'aguardando_gestor' then null else l.validado_dp_em end,
         status = case when l.status = 'aguardando_gestor' then 'pendente_dp' else l.status end,
         atualizado_em = now()
   where l.colaborador_id = p_colab and l.gestor_id is distinct from p_gestor and l.lote_id is null
     and l.status in ('pendente_dp', 'divergencia', 'aguardando_gestor')
     and exists (select 1 from public.ac_competencias k where k.mes = l.competencia and k.status = 'aberta');
  get diagnostics v_lanc = row_count;

  if v_conc + v_lanc > 0 then
    perform app_private.ac_evento(null, 'gestor', p_gestor::text, 'gestor_atualizado',
      jsonb_build_object('colaborador_id', p_colab, 'concessoes', v_conc, 'lancamentos', v_lanc));
  end if;
  return v_lanc;
end $$;

create or replace function app_private.ac_gestor_do_cadastro()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Superior vazio, a própria pessoa ou sem perfil de aprovação: a Ajuda de Custo fica com o gestor atual.
  if new.superior_id <> new.id and app_private.ac_pode_aprovar(new.superior_id) then
    perform app_private.ac_aplicar_gestor(new.id, new.superior_id);
  end if;
  return null;
end $$;

drop trigger if exists colaboradores_ac_gestor on public.colaboradores;
create trigger colaboradores_ac_gestor
  after update of superior_id on public.colaboradores
  for each row when (new.superior_id is distinct from old.superior_id)
  execute function app_private.ac_gestor_do_cadastro();

create or replace function public.ac_trocar_gestor(p_colab uuid, p_gestor uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_antes uuid; v_n int;
begin
  perform app_private.ac_exigir_dp();
  select superior_id into v_antes from public.colaboradores where id = p_colab and candidato is not true for update;
  if not found then raise exception 'Beneficiário não encontrado no cadastro do portal.'; end if;
  if p_gestor is null then raise exception 'Escolha o gestor.'; end if;
  if p_gestor = p_colab then raise exception 'Uma pessoa não pode ser gestora dela mesma.'; end if;
  -- Separação de funções, como no lançamento avulso.
  if app_private.ac_meu_id() in (p_colab, p_gestor) then
    raise exception 'Você não pode trocar o próprio gestor nem se colocar como gestor: peça a outra pessoa do DP.';
  end if;
  if not app_private.ac_pode_aprovar(p_gestor) then
    raise exception 'O gestor precisa estar ativo no portal com perfil gestor, coordenador ou admin.';
  end if;
  -- Um ciclo no organograma trava a subida da alçada.
  if p_gestor in (select app_private.descendentes(p_colab)) then
    raise exception 'Este gestor está abaixo da pessoa no organograma: isso criaria um ciclo.';
  end if;

  -- Antes do cadastro, para contar aqui; também cobre quem já tem o superior certo e a cópia velha.
  v_n := app_private.ac_aplicar_gestor(p_colab, p_gestor);
  if v_antes is distinct from p_gestor then
    update public.colaboradores set superior_id = p_gestor where id = p_colab;
    perform app_private.ac_evento(null, 'gestor', p_gestor::text, 'superior_alterado',
      jsonb_build_object('colaborador_id', p_colab, 'de', v_antes, 'para', p_gestor));
  end if;
  return v_n;
end $$;

-- Mesma função de supabase_migration_ajuda_custo_complemento.sql; só o gestor da origem mudou.
create or replace function public.ac_replicar_previa(p_mes text, p_origem text)
returns table (chave text, nome text, valor numeric, alimentacao numeric, mobilidade numeric, moradia numeric,
               complemento numeric,
               obra text, empresa text, gestor_nome text, colaborador_id uuid, colaborador_nome text,
               gestor_id uuid, situacao text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_gestao boolean;
  v_ini date := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fim date := (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date;
begin
  perform app_private.ac_exigir_dp();
  if p_origem = p_mes then raise exception 'Escolha um mês de origem diferente da competência.'; end if;
  v_gestao := exists (select 1 from public.ac_competencias where mes = p_origem);

  return query
  with origem as (
    select app_private.ac_chave_nome(c.nome) as k, c.nome as n, l.valor as v, l.alimentacao as al,
           l.mobilidade as mo, l.moradia as mr, l.complemento as cp, l.obra as ob, l.empresa as em, g.nome as gn,
           l.colaborador_id as cid, coalesce(k.gestor_id, l.gestor_id) as gid
      from public.ac_lancamentos l
      join public.colaboradores c on c.id = l.colaborador_id
      left join public.ac_concessoes k on k.id = l.concessao_id
      left join public.colaboradores g on g.id = coalesce(k.gestor_id, l.gestor_id)
     where v_gestao and l.competencia = p_origem and l.tipo = 'regular' and l.status <> 'cancelado'
    union all
    select app_private.ac_chave_nome(h.nome), max(btrim(h.nome)), sum(h.a_pagar),
           nullif(sum(coalesce(h.alimentacao, 0)), 0), nullif(sum(coalesce(h.transporte, 0)), 0),
           nullif(sum(coalesce(h.moradia, 0)), 0), nullif(sum(coalesce(h.compl2, 0)), 0), max(h.obra), null::text, max(btrim(h.gestor)),
           null::uuid, null::uuid
      from public.ac_historico h
     where not v_gestao and h.competencia = p_origem and btrim(coalesce(h.nome, '')) <> ''
     group by 1
    having sum(coalesce(h.a_pagar, 0)) > 0
  ),
  achado as (
    select o.*,
           coalesce(o.cid, (select case when count(*) filter (where x.ativo is not false) = 1
                                          then (array_agg(x.id) filter (where x.ativo is not false))[1]
                                        when count(*) = 1 then (array_agg(x.id))[1] end
                              from public.colaboradores x
                             where x.candidato is not true and app_private.ac_chave_nome(x.nome) = o.k)) as colab,
           (select count(*) from public.colaboradores x
             where o.cid is null and x.candidato is not true and app_private.ac_chave_nome(x.nome) = o.k) as qtd
      from origem o
  ),
  completo as (
    select a.*, c.nome as cnome, c.ativo as cativo,
           coalesce(a.gid,
                    (select case when count(*) = 1 then (array_agg(x.id))[1] end
                       from public.colaboradores x
                      where a.gn is not null and x.ativo is not false and x.candidato is not true
                        and app_private.ac_chave_nome(x.nome) = app_private.ac_chave_nome(a.gn)),
                    c.superior_id) as gest
      from achado a
      left join public.colaboradores c on c.id = a.colab
  )
  select k.k, k.n, k.v, k.al, k.mo, k.mr, k.cp, k.ob, k.em, coalesce(k.gn, g.nome), k.colab, k.cnome, k.gest,
         case
           when k.colab is null and k.qtd > 1 then 'ambiguo'
           when k.colab is null then 'sem_cadastro'
           when exists (select 1 from public.ac_lancamentos l
                         where l.competencia = p_mes and l.colaborador_id = k.colab and l.status <> 'cancelado') then 'ja_no_mes'
           when exists (select 1 from public.ac_concessoes s
                         where s.colaborador_id = k.colab and s.status = 'ativa' and s.origem = 'requisicao'
                           and s.data_inicio <= v_fim and s.data_final >= v_ini) then 'tem_concessao'
           when k.cativo is false then 'inativo'
           else 'pronto'
         end
    from completo k
    left join public.colaboradores g on g.id = k.gest
   order by k.n;
end $$;

revoke all on function app_private.ac_pode_aprovar(uuid) from public, anon, authenticated;
revoke all on function app_private.ac_aplicar_gestor(uuid, uuid) from public, anon, authenticated;
revoke all on function app_private.ac_gestor_do_cadastro() from public, anon, authenticated;
revoke all on function public.ac_trocar_gestor(uuid, uuid) from public, anon;
grant execute on function public.ac_trocar_gestor(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
