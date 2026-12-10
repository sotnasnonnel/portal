-- Migration: ajustes do DP na Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do DP em 10/12/2026:
--   1) Excluir lançamento (Conferência do mês) e excluir concessão (Concessões).
--   2) Fechamento mensal: replicar pessoas e valores de outro mês (planilha ou
--      gestão) para a competência aberta.
--   3) Prazos e avisos: texto do aviso de abertura editável por competência e
--      lista de quem recebe a abertura e os alertas (tirar gestor, pôr gente).
--   4) Lotes: coligada pode ser "as duas"; arquivos novos (TXT de recarga do
--      RM, planilha de recarga do iFood e CSV de validação) com os parâmetros
--      do arquivo real de 12/2026 em ac_config.rm.
--
-- Pré-requisito: supabase_migration_gestao_ajuda_custo.sql. Pode rodar antes do
-- deploy do front (só acrescenta). A edge function notify-ajuda-custo precisa
-- ser publicada de novo para respeitar a lista de destinatários e o texto.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Estrutura
-- ----------------------------------------------------------------------------

-- Concessão criada pela replicação (não veio de requisição). Guarda CPF e
-- cadastro de quem é pago pela planilha; a replicação do mês seguinte reusa.
alter table public.ac_concessoes add column if not exists origem text not null default 'requisicao';
alter table public.ac_concessoes drop constraint if exists ac_concessoes_origem_check;
alter table public.ac_concessoes add constraint ac_concessoes_origem_check
  check (origem in ('requisicao', 'replicacao'));

-- Texto do aviso de abertura (vazio = texto padrão). Aceita {competencia} e {prazo}.
alter table public.ac_competencias add column if not exists aviso_assunto text;
alter table public.ac_competencias add column if not exists aviso_texto text;

-- Lote com as duas coligadas.
alter table public.ac_lotes drop constraint if exists ac_lotes_empresa_check;
alter table public.ac_lotes add constraint ac_lotes_empresa_check
  check (empresa in ('PHD ENGENHARIA', 'PHD ASSESSORIA', 'AMBAS'));

-- Quem recebe abertura e alertas, além da regra (gestores e coordenadores
-- ativos): incluir = false tira um gestor; incluir = true põe outra pessoa.
create table if not exists public.ac_aviso_destinatarios (
  colaborador_id uuid primary key references public.colaboradores(id) on delete cascade,
  incluir        boolean not null,
  atualizado_por uuid references public.colaboradores(id),
  atualizado_em  timestamptz not null default now()
);
alter table public.ac_aviso_destinatarios enable row level security;
revoke all on public.ac_aviso_destinatarios from anon;
grant select on public.ac_aviso_destinatarios to authenticated;
drop policy if exists ac_aviso_destinatarios_dp on public.ac_aviso_destinatarios;
create policy ac_aviso_destinatarios_dp on public.ac_aviso_destinatarios
  for select to authenticated using (app_private.ac_eh_dp());

-- Parâmetros do TXT de recarga, gravados do arquivo real
-- AJUDA_CUSTO_12_2026_TOTVS_RECARGA.txt: título para o fornecedor 107 na
-- coligada 1, rateio 100% no centro 3.000.120100 da coligada 2, natureza
-- 02.02.01.03. O que o DP já tiver preenchido vence (menos natureza vazia).
update public.ac_config
   set rm = jsonb_build_object(
              'coligadaTitulo', '1', 'fornecedor', '107', 'coligadaRateio', '2',
              'centroCusto', '3.000.120100', 'diaVencimento', '2',
              'cnpjRecarga', '45.420.053/0001-08')
            || (rm - 'natureza')
            || jsonb_build_object('natureza', coalesce(nullif(rm->>'natureza', ''), '02.02.01.03'))
 where id = 1;

-- ----------------------------------------------------------------------------
-- 2) Utilitário: chave de nome (sem acento, minúscula, um espaço)
-- ----------------------------------------------------------------------------
create or replace function app_private.ac_chave_nome(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(btrim(translate(coalesce(p, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '\s+', ' ', 'g'))
$$;

-- ----------------------------------------------------------------------------
-- 3) Lançamento excluído não volta ao consolidar a competência de novo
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
    alimentacao, mobilidade, moradia, valor_original, valor, fora_prazo, excecao_status)
  values (
    p_mes, c.id, c.colaborador_id, c.gestor_id, c.empresa, c.obra, 'regular', v_primeira,
    case when v_primeira and c.valor_primeira is not null then null else c.alimentacao end,
    case when v_primeira and c.valor_primeira is not null then null else c.mobilidade end,
    case when v_primeira and c.valor_primeira is not null then null else c.moradia end,
    v_valor, v_valor, p_fora_prazo, case when p_fora_prazo then 'pendente' end)
  returning id into v_id;
  return v_id;
end $$;

-- ----------------------------------------------------------------------------
-- 4) Excluir lançamento e concessão
-- ----------------------------------------------------------------------------
create or replace function public.ac_excluir_lancamento(p_lanc uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.ac_lancamentos;
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Descreva o motivo (mínimo de 8 caracteres).';
  end if;
  select * into l from public.ac_lancamentos where id = p_lanc for update;
  if l.id is null then raise exception 'Lançamento não encontrado.'; end if;
  if l.lote_id is not null or l.status in ('em_lote', 'importado', 'provisionado') then
    raise exception 'Item já em lote não pode ser excluído: cancele o lote ou use um ajuste.';
  end if;
  if exists (select 1 from public.ac_competencias where mes = l.competencia and status = 'fechada') then
    raise exception 'A competência está fechada. Reabra antes de excluir.';
  end if;
  update public.ac_comunicacoes set lancamento_id = null where lancamento_id = p_lanc;
  delete from public.ac_lancamentos where id = p_lanc;  -- ac_ajustes sai junto (cascade)
  perform app_private.ac_evento(l.competencia, 'lancamento', p_lanc::text, 'excluido',
    jsonb_build_object('motivo', btrim(p_motivo), 'concessao_id', l.concessao_id, 'tipo', l.tipo,
                       'colaborador_id', l.colaborador_id, 'valor', l.valor, 'status', l.status));
end $$;

create or replace function public.ac_excluir_concessao(p_id uuid, p_motivo text)
returns int language plpgsql security definer set search_path = '' as $$
declare c public.ac_concessoes; v_n int;
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Descreva o motivo (mínimo de 8 caracteres).';
  end if;
  select * into c from public.ac_concessoes where id = p_id for update;
  if c.id is null then raise exception 'Concessão não encontrada.'; end if;
  if exists (select 1 from public.ac_lancamentos
              where concessao_id = p_id
                and (lote_id is not null or status in ('em_lote', 'importado', 'provisionado'))) then
    raise exception 'Esta concessão já tem lançamento em lote de pagamento: cancele a concessão em vez de excluir.';
  end if;
  update public.ac_comunicacoes set lancamento_id = null
   where lancamento_id in (select id from public.ac_lancamentos where concessao_id = p_id);
  delete from public.ac_lancamentos where concessao_id = p_id;
  get diagnostics v_n = row_count;
  update public.ac_concessoes set substituida_por = null where substituida_por = p_id;
  delete from public.ac_concessoes where id = p_id;
  perform app_private.ac_evento(null, 'concessao', p_id::text, 'excluida',
    jsonb_build_object('motivo', btrim(p_motivo), 'requisicao', c.numero_requisicao,
                       'colaborador_id', c.colaborador_id, 'valor_mensal', c.valor_mensal,
                       'lancamentos', v_n, 'origem', c.origem));
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- 5) Aviso de abertura: texto e destinatários
-- ----------------------------------------------------------------------------
create or replace function public.ac_salvar_aviso(p_mes text, p_assunto text, p_texto text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if length(coalesce(p_assunto, '')) > 200 then raise exception 'Assunto longo demais (máximo de 200 caracteres).'; end if;
  if length(coalesce(p_texto, '')) > 5000 then raise exception 'Texto longo demais (máximo de 5.000 caracteres).'; end if;
  update public.ac_competencias
     set aviso_assunto = nullif(btrim(coalesce(p_assunto, '')), ''),
         aviso_texto = nullif(btrim(coalesce(p_texto, '')), '')
   where mes = p_mes;
  if not found then raise exception 'Competência % não existe.', p_mes; end if;
  perform app_private.ac_evento(p_mes, 'prazo', p_mes, 'aviso_editado',
    jsonb_build_object('padrao', nullif(btrim(coalesce(p_texto, '')), '') is null));
end $$;

-- Lista completa: os da regra (gestor/coordenador ativo) e os adicionados.
create or replace function public.ac_destinatarios_aviso()
returns table (id uuid, nome text, email text, perfil text, origem text, recebe boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select c.id, c.nome, c.email, c.perfil,
         case when c.perfil in ('gestor', 'coordenador') and c.ativo is not false then 'regra' else 'adicionado' end,
         coalesce(r.incluir, true)
    from public.colaboradores c
    left join public.ac_aviso_destinatarios r on r.colaborador_id = c.id
   where (c.perfil in ('gestor', 'coordenador') and c.ativo is not false)
      or r.incluir is true
   order by c.nome;
end $$;

-- p_incluir: true = recebe (adicionado), false = não recebe, null = volta à regra.
create or replace function public.ac_definir_destinatario(p_colab uuid, p_incluir boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if p_incluir is null then
    delete from public.ac_aviso_destinatarios where colaborador_id = p_colab;
  else
    if not exists (select 1 from public.colaboradores where id = p_colab) then
      raise exception 'Colaborador não encontrado.';
    end if;
    insert into public.ac_aviso_destinatarios (colaborador_id, incluir, atualizado_por)
    values (p_colab, p_incluir, app_private.ac_meu_id())
    on conflict (colaborador_id) do update
      set incluir = excluded.incluir, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  end if;
  perform app_private.ac_evento(null, 'config', p_colab::text, 'destinatario_aviso',
    jsonb_build_object('incluir', p_incluir));
end $$;

create or replace function public.ac_buscar_colaboradores(p_termo text)
returns table (id uuid, nome text, email text, perfil text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_termo, ''))) < 2 then return; end if;
  return query
  select c.id, c.nome, c.email, c.perfil
    from public.colaboradores c
   where c.ativo is not false and c.candidato is not true
     and app_private.ac_chave_nome(c.nome || ' ' || coalesce(c.email, '')) like '%' || app_private.ac_chave_nome(p_termo) || '%'
   order by c.nome
   limit 20;
end $$;

-- ----------------------------------------------------------------------------
-- 6) Replicar pessoas e valores de outro mês
-- ----------------------------------------------------------------------------
-- Origem: competência da gestão (lançamentos regulares vivos) ou mês da
-- planilha (ac_historico, total a pagar > 0). O cadastro é achado pelo nome.
-- situacao: pronto | inativo (cadastro inativo, pode replicar) | ja_no_mes |
--           tem_concessao (entra ao consolidar) | sem_cadastro | ambiguo
create or replace function public.ac_replicar_previa(p_mes text, p_origem text)
returns table (chave text, nome text, valor numeric, alimentacao numeric, mobilidade numeric, moradia numeric,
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
           l.mobilidade as mo, l.moradia as mr, l.obra as ob, l.empresa as em, g.nome as gn,
           l.colaborador_id as cid, l.gestor_id as gid
      from public.ac_lancamentos l
      join public.colaboradores c on c.id = l.colaborador_id
      left join public.colaboradores g on g.id = l.gestor_id
     where v_gestao and l.competencia = p_origem and l.tipo = 'regular' and l.status <> 'cancelado'
    union all
    select app_private.ac_chave_nome(h.nome), max(btrim(h.nome)), sum(h.a_pagar),
           nullif(sum(coalesce(h.alimentacao, 0)), 0), nullif(sum(coalesce(h.transporte, 0)), 0),
           nullif(sum(coalesce(h.moradia, 0)), 0), max(h.obra), null::text, max(btrim(h.gestor)),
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
  select k.k, k.n, k.v, k.al, k.mo, k.mr, k.ob, k.em, coalesce(k.gn, g.nome), k.colab, k.cnome, k.gest,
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

-- Cria, na competência aberta, um lançamento (Conferência do DP) para cada
-- chave escolhida que esteja pronta/inativa. Cada pessoa ganha (ou reusa) uma
-- concessão de origem "replicacao" que vale só até o fim do mês: guarda CPF
-- e cadastro para os arquivos e não se repete sozinha no mês seguinte.
-- p_empresa: coligada dos itens ('' / null = a da origem, se houver).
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
             moradia = coalesce(r.moradia, 0), valor_mensal = r.valor, atualizado_em = now()
       where id = c.id;
      v_conc := c.id;
    else
      insert into public.ac_concessoes (
        colaborador_id, gestor_id, empresa, obra, data_inicio, data_final,
        alimentacao, mobilidade, moradia, valor_mensal, cpf, codigo_rm, centro_custo, origem, aprovada_em)
      values (
        r.colaborador_id, r.gestor_id, coalesce(v_emp, r.empresa), r.obra, v_ini, v_fim,
        coalesce(r.alimentacao, 0), coalesce(r.mobilidade, 0), coalesce(r.moradia, 0), r.valor,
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
      alimentacao, mobilidade, moradia, valor_original, valor, observacao)
    select p_mes, v_conc, r.colaborador_id, r.gestor_id, k.empresa, k.obra, 'regular',
           r.alimentacao, r.mobilidade, r.moradia, r.valor, r.valor, v_obs
      from public.ac_concessoes k where k.id = v_conc;
    v_n := v_n + 1;
  end loop;

  perform app_private.ac_evento(p_mes, 'competencia', p_mes, 'replicado',
    jsonb_build_object('origem', p_origem, 'itens', v_n, 'coligada', v_emp));
  return v_n;
end $$;

-- ----------------------------------------------------------------------------
-- 7) Lote: uma coligada ou as duas
-- ----------------------------------------------------------------------------
create or replace function public.ac_criar_lote(
  p_mes text, p_ids uuid[], p_destino text, p_tipo text, p_data_prevista date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_empresas text[];
  v_sem boolean;
  v_empresa text;
  v_bloq int;
  v_id uuid;
  v_seq int;
  v_codigo text;
  v_total numeric;
begin
  perform app_private.ac_exigir_dp();
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Selecione ao menos um item.'; end if;
  if p_destino not in ('fluxus', 'ifood') or p_tipo not in ('regular', 'complementar', 'ajuste') then
    raise exception 'Destino ou tipo inválido.';
  end if;
  perform 1 from public.ac_lancamentos where id = any(p_ids) for update;

  select count(*) into v_bloq from public.ac_lancamentos
   where id = any(p_ids)
     and (competencia <> p_mes or status <> 'aprovado' or lote_id is not null
          or (fora_prazo and excecao_status is distinct from 'aprovada'));
  if v_bloq > 0 then
    raise exception '% item(ns) não estão liberados (sem aprovação do gestor, já em lote, de outra competência ou fora do prazo sem exceção).', v_bloq;
  end if;
  if (select count(*) from public.ac_lancamentos where id = any(p_ids)) <> array_length(p_ids, 1) then
    raise exception 'Item não encontrado.';
  end if;
  select array_agg(distinct empresa) filter (where empresa is not null), bool_or(empresa is null)
    into v_empresas, v_sem
    from public.ac_lancamentos where id = any(p_ids);
  v_empresa := case when coalesce(array_length(v_empresas, 1), 0) = 1 and not v_sem then v_empresas[1] else 'AMBAS' end;

  select count(*) + 1 into v_seq from public.ac_lotes where competencia = p_mes and empresa = v_empresa;
  v_codigo := format('AC-%s-%s-%s-%s',
                     case v_empresa when 'PHD ENGENHARIA' then 'ENG' when 'PHD ASSESSORIA' then 'ASS' else 'AMB' end,
                     replace(p_mes, '-', ''), upper(left(p_tipo, 4)), lpad(v_seq::text, 3, '0'));
  select sum(valor) into v_total from public.ac_lancamentos where id = any(p_ids);

  insert into public.ac_lotes (codigo, competencia, empresa, destino, tipo, data_prevista, qtd_itens, total, gerado_por)
  values (v_codigo, p_mes, v_empresa, p_destino, p_tipo, p_data_prevista, array_length(p_ids, 1), v_total,
          app_private.ac_meu_id())
  returning id into v_id;
  update public.ac_lancamentos set lote_id = v_id, status = 'em_lote', atualizado_em = now() where id = any(p_ids);
  perform app_private.ac_evento(p_mes, 'lote', v_id::text, 'lote_gerado',
    jsonb_build_object('codigo', v_codigo, 'itens', array_length(p_ids, 1), 'total', v_total,
                       'destino', p_destino, 'empresa', v_empresa));
  return v_id;
end $$;

-- CPF e data de nascimento dos itens de um lote (planilha de recarga do iFood).
-- CPF: o da concessão; sem ele, o último CPF de outra concessão da pessoa.
create or replace function public.ac_dados_recarga(p_lote uuid)
returns table (lancamento_id uuid, cpf text, data_nascimento date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select l.id,
         coalesce(k.cpf, (select s.cpf from public.ac_concessoes s
                           where s.colaborador_id = l.colaborador_id and s.cpf is not null
                           order by s.atualizado_em desc limit 1)),
         c.data_nascimento
    from public.ac_lancamentos l
    left join public.ac_concessoes k on k.id = l.concessao_id
    left join public.colaboradores c on c.id = l.colaborador_id
   where l.lote_id = p_lote;
end $$;

-- ----------------------------------------------------------------------------
-- 8) Permissões
-- ----------------------------------------------------------------------------
revoke all on function app_private.ac_chave_nome(text) from public, anon, authenticated;
revoke all on function app_private.ac_lancar(uuid, text, boolean) from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'ac_excluir_lancamento(uuid, text)',
    'ac_excluir_concessao(uuid, text)',
    'ac_salvar_aviso(text, text, text)',
    'ac_destinatarios_aviso()',
    'ac_definir_destinatario(uuid, boolean)',
    'ac_buscar_colaboradores(text)',
    'ac_replicar_previa(text, text)',
    'ac_replicar(text, text, text[], text)',
    'ac_criar_lote(text, uuid[], text, text, date)',
    'ac_dados_recarga(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
