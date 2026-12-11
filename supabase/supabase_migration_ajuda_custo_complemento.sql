-- Migration: Compl. salário / Adicional de 25% na Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 11/12/2026: a Conferência do mês ganha a coluna
-- "Compl. salário / Adic. 25%" ao lado de Moradia. É a coluna "Compl. salário 2"
-- da planilha antiga e entra no valor do mês, como alimentação, mobilidade e
-- moradia.
--   * ac_concessoes.complemento: o DP informa na concessão (ac_definir_complemento).
--     A requisição não tem esse campo; concessão nova nasce com 0.
--   * ac_lancamentos.complemento: copiado da concessão ao consolidar o mês.
--   * Replicação: da planilha vem a coluna compl2; da gestão, o complemento do lançamento.
--
-- Pré-requisitos: supabase_migration_gestao_ajuda_custo.sql e
-- supabase_migration_ajuda_custo_ajustes_dp.sql. Pode rodar antes do deploy do
-- front (só acrescenta colunas; a prévia da replicação ganha uma coluna a mais).
-- ============================================================================

alter table public.ac_concessoes add column if not exists complemento numeric(12,2) not null default 0;
alter table public.ac_lancamentos add column if not exists complemento numeric(12,2);
-- ac_concessoes tem leitura liberada coluna a coluna (supabase_migration_ajuda_custo_seguranca.sql):
-- sem este grant, o select da tela dá "permission denied for table ac_concessoes".
grant select (complemento) on public.ac_concessoes to authenticated;

-- ----------------------------------------------------------------------------
-- Consolidar o mês: o lançamento leva o complemento da concessão
-- ----------------------------------------------------------------------------
-- ----------------------------------------------------------------------------
create or replace function app_private.ac_lancar(p_conc uuid, p_mes text, p_fora_prazo boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  c public.ac_concessoes;
  v_inicio date := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fim date := (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date;
  v_primeira boolean;
  v_valor numeric;
  v_id uuid;
begin
  select * into c from public.ac_concessoes where id = p_conc;
  if c.id is null or c.status <> 'ativa' then return null; end if;
  if c.data_inicio > v_fim or c.data_final < v_inicio then return null; end if;
  if exists (select 1 from public.ac_competencias where mes = p_mes and status = 'fechada') then return null; end if;
  if exists (select 1 from public.ac_lancamentos
              where competencia = p_mes and concessao_id = p_conc and tipo = 'regular' and status <> 'cancelado') then
    return null;
  end if;
  -- O DP excluiu o lançamento regular deste mês: fica excluído.
  if exists (select 1 from public.ac_eventos
              where competencia = p_mes and entidade = 'lancamento' and acao = 'excluido'
                and detalhe->>'concessao_id' = p_conc::text and detalhe->>'tipo' = 'regular') then
    return null;
  end if;

  v_primeira := app_private.ac_mes(c.data_inicio) = p_mes;
  v_valor := case when v_primeira and c.valor_primeira is not null then c.valor_primeira else c.valor_mensal end;

  insert into public.ac_lancamentos (
    competencia, concessao_id, colaborador_id, gestor_id, empresa, obra, tipo, primeira,
    alimentacao, mobilidade, moradia, complemento, valor_original, valor, fora_prazo, excecao_status)
  values (
    p_mes, c.id, c.colaborador_id, c.gestor_id, c.empresa, c.obra, 'regular', v_primeira,
    case when v_primeira and c.valor_primeira is not null then null else c.alimentacao end,
    case when v_primeira and c.valor_primeira is not null then null else c.mobilidade end,
    case when v_primeira and c.valor_primeira is not null then null else c.moradia end,
    case when v_primeira and c.valor_primeira is not null then null else nullif(c.complemento, 0) end,
    v_valor, v_valor, p_fora_prazo, case when p_fora_prazo then 'pendente' end)
  returning id into v_id;
  return v_id;
end $$;

-- ----------------------------------------------------------------------------
-- DP define o complemento da concessão. Soma ao valor mensal e corrige os
-- lançamentos regulares que ainda estão com o DP (pendente ou divergência,
-- fora de lote, que não são a 1ª competência proporcional). Os que já foram ao
-- gestor não mudam sozinhos: o DP ajusta o valor deles na Conferência.
-- Devolve quantos lançamentos foram corrigidos.
-- ----------------------------------------------------------------------------
create or replace function public.ac_definir_complemento(p_id uuid, p_valor numeric)
returns int language plpgsql security definer set search_path = '' as $$
declare
  antes public.ac_concessoes;
  v_delta numeric;
  v_n int;
begin
  perform app_private.ac_exigir_dp();
  if p_valor is null or p_valor < 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Complemento inválido: informe zero ou um valor positivo.';
  end if;
  select * into antes from public.ac_concessoes where id = p_id for update;
  if antes.id is null then raise exception 'Concessão não encontrada.'; end if;
  v_delta := p_valor - antes.complemento;
  if v_delta = 0 then return 0; end if;

  update public.ac_concessoes
     set complemento = p_valor, valor_mensal = valor_mensal + v_delta, atualizado_em = now()
   where id = p_id;
  update public.ac_lancamentos
     set complemento = nullif(p_valor, 0), valor = valor + v_delta, valor_original = valor_original + v_delta,
         atualizado_em = now()
   where concessao_id = p_id and tipo = 'regular' and lote_id is null and not primeira
     and status in ('pendente_dp', 'divergencia');
  get diagnostics v_n = row_count;

  perform app_private.ac_evento(null, 'concessao', p_id::text, 'complemento_definido',
    jsonb_build_object('de', antes.complemento, 'para', p_valor, 'lancamentos_corrigidos', v_n));
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- Replicação: a prévia ganha a coluna complemento (muda o retorno: drop antes)
-- ----------------------------------------------------------------------------
drop function if exists public.ac_replicar_previa(text, text);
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
           l.colaborador_id as cid, l.gestor_id as gid
      from public.ac_lancamentos l
      join public.colaboradores c on c.id = l.colaborador_id
      left join public.colaboradores g on g.id = l.gestor_id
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


create or replace function public.ac_replicar(p_mes text, p_origem text, p_chaves text[], p_empresa text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  r record;
  c public.ac_concessoes;
  v_ini date := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fim date := (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date;
  v_emp text := nullif(btrim(coalesce(p_empresa, '')), '');
  v_conc uuid;
  v_n int := 0;
  v_obs text := format('Replicado de %s', to_char(to_date(p_origem || '-01', 'YYYY-MM-DD'), 'MM/YYYY'));
begin
  perform app_private.ac_exigir_dp();
  if v_emp is not null and v_emp not in ('PHD ENGENHARIA', 'PHD ASSESSORIA') then raise exception 'Coligada inválida.'; end if;
  if not exists (select 1 from public.ac_competencias where mes = p_mes and status = 'aberta') then
    raise exception 'A competência % não está aberta.', p_mes;
  end if;
  if coalesce(array_length(p_chaves, 1), 0) = 0 then raise exception 'Escolha ao menos uma pessoa.'; end if;

  for r in select * from public.ac_replicar_previa(p_mes, p_origem) p
            where p.chave = any(p_chaves) and p.situacao in ('pronto', 'inativo') loop
    select * into c from public.ac_concessoes
     where colaborador_id = r.colaborador_id and origem = 'replicacao'
     order by criado_em desc limit 1;
    if c.id is not null then
      update public.ac_concessoes
         set status = 'ativa', motivo_status = null, gestor_id = r.gestor_id,
             empresa = coalesce(v_emp, r.empresa, empresa), obra = coalesce(r.obra, obra),
             data_inicio = least(data_inicio, v_ini), data_final = greatest(data_final, v_fim),
             alimentacao = coalesce(r.alimentacao, 0), mobilidade = coalesce(r.mobilidade, 0),
             moradia = coalesce(r.moradia, 0), complemento = coalesce(r.complemento, 0), valor_mensal = r.valor, atualizado_em = now()
       where id = c.id;
      v_conc := c.id;
    else
      insert into public.ac_concessoes (
        colaborador_id, gestor_id, empresa, obra, data_inicio, data_final,
        alimentacao, mobilidade, moradia, complemento, valor_mensal, cpf, codigo_rm, centro_custo, origem, aprovada_em)
      values (
        r.colaborador_id, r.gestor_id, coalesce(v_emp, r.empresa), r.obra, v_ini, v_fim,
        coalesce(r.alimentacao, 0), coalesce(r.mobilidade, 0), coalesce(r.moradia, 0), coalesce(r.complemento, 0), r.valor,
        (select s.cpf from public.ac_concessoes s where s.colaborador_id = r.colaborador_id and s.cpf is not null
          order by s.atualizado_em desc limit 1),
        (select s.codigo_rm from public.ac_concessoes s where s.colaborador_id = r.colaborador_id and s.codigo_rm is not null
          order by s.atualizado_em desc limit 1),
        (select s.centro_custo from public.ac_concessoes s where s.colaborador_id = r.colaborador_id and s.centro_custo is not null
          order by s.atualizado_em desc limit 1),
        'replicacao', now())
      returning id into v_conc;
    end if;

    insert into public.ac_lancamentos (
      competencia, concessao_id, colaborador_id, gestor_id, empresa, obra, tipo,
      alimentacao, mobilidade, moradia, complemento, valor_original, valor, observacao)
    select p_mes, v_conc, r.colaborador_id, r.gestor_id, k.empresa, k.obra, 'regular',
           r.alimentacao, r.mobilidade, r.moradia, r.complemento, r.valor, r.valor, v_obs
      from public.ac_concessoes k where k.id = v_conc;
    v_n := v_n + 1;
  end loop;

  perform app_private.ac_evento(p_mes, 'competencia', p_mes, 'replicado',
    jsonb_build_object('origem', p_origem, 'itens', v_n, 'coligada', v_emp));
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- Permissões
-- ----------------------------------------------------------------------------
revoke all on function app_private.ac_lancar(uuid, text, boolean) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'ac_definir_complemento(uuid, numeric)',
    'ac_replicar_previa(text, text)',
    'ac_replicar(text, text, text[], text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
