-- Migration: Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Módulo novo dentro da Gestão de Pessoas. Especificação: DRF v2.0 de
-- 13/11/2026 e fluxograma v2.0 do DP (resumidos em /duvidas, guia "Ajuda de
-- Custo").
--
-- O QUE FAZ
--   1. O gestor abre a requisição de Ajuda de Custo (Requisições, tipo
--      ajuda_custo) e ela percorre as aprovações que já existem.
--   2. Quando o ÚLTIMO aprovador aprova, um gatilho cria (ou substitui) a
--      CONCESSÃO aqui, sem redigitação, e conclui sozinho a etapa de execução
--      do DP — a "execução" passou a ser esta gestão.
--   3. O DP abre a COMPETÊNCIA (mês). O sistema gera um LANÇAMENTO por
--      concessão vigente: valor da 1ª competência (proporcional, informado pelo
--      gestor) no mês de início e valor integral nos demais.
--   4. O DP confere, ajusta com justificativa (trilha em ac_ajustes) e
--      encaminha ao gestor; o gestor aprova ou devolve itens com divergência.
--   5. Só itens aprovados (e, fora do prazo, com exceção aprovada) entram em
--      LOTE, um por coligada e destino (TXT Fluxus ou iFood).
--   6. O DP marca a importação no Fluxus (manual) e confirma o provisionamento
--      com a data prevista; aí sai o e-mail ao gestor e ao beneficiário
--      (edge function notify-ajuda-custo).
--
-- ACESSO
--   * DP da gestão: colaboradores.ajuda_custo_role = 'admin' (Gerenciar
--     acessos) ou super admin. Espelho em src/config/gestaoAjudaCusto.js.
--   * Gestor: vê e aprova só os lançamentos em que é o gestor (gestor_id).
--   * Toda escrita passa pelas RPCs abaixo (security definer, cada uma checa
--     quem chama). As tabelas só têm policy de leitura.
--
-- PRÉ-REQUISITO DE DEPLOY: o front novo (formulário com coligada, obra e
-- valor da 1ª competência) pode ir antes ou depois: as colunas novas de
-- ajudas_custo são opcionais. O gatilho, porém, só deve ser ligado quando o DP
-- estiver pronto para operar a gestão — a partir dele a etapa "executar" das
-- requisições de Ajuda de Custo é concluída sozinha. Para desligar:
--
--     drop trigger if exists ac_receber_da_etapa on public.solicitacoes_rh_etapas;
--     drop trigger if exists ac_receber_do_detalhe on public.ajudas_custo;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Papel e campos novos da requisição
-- ----------------------------------------------------------------------------
alter table public.colaboradores add column if not exists ajuda_custo_role text;
alter table public.colaboradores drop constraint if exists colaboradores_ajuda_custo_role_check;
alter table public.colaboradores add constraint colaboradores_ajuda_custo_role_check
  check (ajuda_custo_role is null or ajuda_custo_role in ('admin'));

-- Coligada, obra e o valor proporcional da 1ª competência (DRF §3: "o gestor
-- informará separadamente o valor da primeira competência e o valor integral
-- recorrente"). Opcionais para não quebrar requisições antigas.
alter table public.ajudas_custo add column if not exists empresa text;
alter table public.ajudas_custo drop constraint if exists ajudas_custo_empresa_check;
alter table public.ajudas_custo add constraint ajudas_custo_empresa_check
  check (empresa is null or empresa in ('PHD ENGENHARIA', 'PHD ASSESSORIA'));
alter table public.ajudas_custo add column if not exists obra text;
alter table public.ajudas_custo add column if not exists valor_primeira_competencia numeric(12,2);

-- ----------------------------------------------------------------------------
-- 1) Quem é quem
-- ----------------------------------------------------------------------------
create or replace function app_private.ac_meu_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.colaboradores where auth_id = (select auth.uid()) limit 1
$$;

create or replace function app_private.ac_eh_dp()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select ajuda_custo_role = 'admin' from public.colaboradores where auth_id = (select auth.uid()) limit 1),
    false
  ) or coalesce(app_private.is_portal_super_admin(), false)
$$;

create or replace function app_private.ac_exigir_dp()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.ac_eh_dp() then
    raise exception 'Sem acesso à Gestão de Ajuda de Custo.' using errcode = '42501';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2) Tabelas
-- ----------------------------------------------------------------------------

-- Concessão: o que foi aprovado na requisição. Uma por requisição
-- (solicitacao_id único = idempotência do gatilho).
create table if not exists public.ac_concessoes (
  id               uuid primary key default gen_random_uuid(),
  solicitacao_id   uuid unique references public.solicitacoes_rh(id) on delete set null,
  numero_requisicao bigint,
  colaborador_id   uuid not null references public.colaboradores(id),
  gestor_id        uuid references public.colaboradores(id),
  empresa          text check (empresa is null or empresa in ('PHD ENGENHARIA', 'PHD ASSESSORIA')),
  obra             text,
  data_inicio      date not null,
  data_final       date not null,
  alimentacao      numeric(12,2) not null default 0,
  mobilidade       numeric(12,2) not null default 0,
  moradia          numeric(12,2) not null default 0,
  valor_mensal     numeric(12,2) not null default 0,
  valor_primeira   numeric(12,2),
  -- Para os arquivos de pagamento; o DP completa na gestão.
  cpf              text,
  codigo_rm        text,
  centro_custo     text,
  status           text not null default 'ativa'
                   check (status in ('ativa', 'encerrada', 'substituida', 'cancelada')),
  substituida_por  uuid references public.ac_concessoes(id),
  motivo_status    text,
  aprovada_em      timestamptz,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create index if not exists ac_concessoes_colab on public.ac_concessoes(colaborador_id);
create index if not exists ac_concessoes_gestor on public.ac_concessoes(gestor_id);

-- Competência (mês). Prazo e réguas de alerta configuráveis por mês.
create table if not exists public.ac_competencias (
  mes            text primary key check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status         text not null default 'aberta' check (status in ('aberta', 'fechada')),
  data_abertura  date,
  data_limite    date,
  alertas_dias   int[] not null default '{7,3,1}',
  aberta_por     uuid references public.colaboradores(id),
  aberta_em      timestamptz not null default now(),
  fechada_por    uuid references public.colaboradores(id),
  fechada_em     timestamptz
);

-- Lote de pagamento (um arquivo).
create table if not exists public.ac_lotes (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null unique,
  competencia      text not null references public.ac_competencias(mes),
  empresa          text not null check (empresa in ('PHD ENGENHARIA', 'PHD ASSESSORIA')),
  destino          text not null check (destino in ('fluxus', 'ifood')),
  tipo             text not null check (tipo in ('regular', 'complementar', 'ajuste')),
  data_prevista    date,
  status           text not null default 'gerado'
                   check (status in ('gerado', 'importado', 'provisionado', 'cancelado')),
  qtd_itens        int not null default 0,
  total            numeric(14,2) not null default 0,
  arquivo_hash     text,
  arquivo_versao   int not null default 0,
  gerado_por       uuid references public.colaboradores(id),
  gerado_em        timestamptz not null default now(),
  importado_por    uuid references public.colaboradores(id),
  importado_em     timestamptz,
  provisionado_por uuid references public.colaboradores(id),
  provisionado_em  timestamptz,
  cancelado_motivo text
);

-- Lançamento: o valor de uma concessão numa competência (ou um avulso).
create table if not exists public.ac_lancamentos (
  id               uuid primary key default gen_random_uuid(),
  competencia      text not null references public.ac_competencias(mes),
  concessao_id     uuid references public.ac_concessoes(id),
  colaborador_id   uuid not null references public.colaboradores(id),
  gestor_id        uuid references public.colaboradores(id),
  empresa          text check (empresa is null or empresa in ('PHD ENGENHARIA', 'PHD ASSESSORIA')),
  obra             text,
  tipo             text not null default 'regular' check (tipo in ('regular', 'complementar', 'ajuste')),
  primeira         boolean not null default false,  -- 1ª competência (valor proporcional)
  alimentacao      numeric(12,2),
  mobilidade       numeric(12,2),
  moradia          numeric(12,2),
  valor_original   numeric(12,2) not null,           -- como saiu da consolidação
  valor            numeric(12,2) not null,           -- valor vigente (após ajustes do DP)
  status           text not null default 'pendente_dp'
                   check (status in ('pendente_dp', 'aguardando_gestor', 'divergencia', 'aprovado',
                                     'em_lote', 'importado', 'provisionado', 'cancelado')),
  versao           int not null default 1,
  fora_prazo       boolean not null default false,
  excecao_status   text check (excecao_status is null or excecao_status in ('pendente', 'aprovada', 'recusada')),
  excecao_motivo   text,
  divergencia_motivo text,
  observacao       text,
  lote_id          uuid references public.ac_lotes(id),
  validado_dp_por  uuid references public.colaboradores(id),
  validado_dp_em   timestamptz,
  decidido_gestor_por uuid references public.colaboradores(id),
  decidido_gestor_em timestamptz,
  valor_aprovado   numeric(12,2),                    -- valor exato que o gestor aprovou
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
-- Uma linha regular por concessão e mês: abrir de novo não duplica.
create unique index if not exists ac_lancamentos_regular_unico
  on public.ac_lancamentos(competencia, concessao_id) where tipo = 'regular' and status <> 'cancelado';
create index if not exists ac_lancamentos_comp on public.ac_lancamentos(competencia);
create index if not exists ac_lancamentos_gestor on public.ac_lancamentos(gestor_id);
create index if not exists ac_lancamentos_lote on public.ac_lancamentos(lote_id);

-- Trilha de ajustes de valor (DRF §5).
create table if not exists public.ac_ajustes (
  id             uuid primary key default gen_random_uuid(),
  lancamento_id  uuid not null references public.ac_lancamentos(id) on delete cascade,
  competencia    text not null,
  campo          text not null default 'valor',
  valor_anterior numeric(12,2),
  valor_novo     numeric(12,2),
  justificativa  text not null,
  documento      text,
  versao         int not null,
  usuario_id     uuid references public.colaboradores(id),
  criado_em      timestamptz not null default now()
);
create index if not exists ac_ajustes_lanc on public.ac_ajustes(lancamento_id);

-- Linha do tempo geral (quem fez o quê).
create table if not exists public.ac_eventos (
  id          bigserial primary key,
  competencia text,
  entidade    text not null,   -- concessao | lancamento | gestor | competencia | lote | prazo | config
  entidade_id text,
  acao        text not null,
  detalhe     jsonb,
  usuario_id  uuid references public.colaboradores(id),
  criado_em   timestamptz not null default now()
);
create index if not exists ac_eventos_comp on public.ac_eventos(competencia, criado_em desc);

-- E-mails e alertas: envio, tentativas e falhas (DRF §7 "Monitoramento DP").
create table if not exists public.ac_comunicacoes (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null,   -- abertura | alerta | provisionamento | provisionamento_atualizado
  competencia  text,
  lote_id      uuid references public.ac_lotes(id),
  lancamento_id uuid references public.ac_lancamentos(id),
  destinatario_id uuid references public.colaboradores(id),
  destinatario_email text,
  assunto      text,
  chave        text unique,     -- evita mandar o mesmo alerta duas vezes
  status       text not null default 'enviado' check (status in ('enviando', 'enviado', 'falha')),
  erro         text,
  tentativas   int not null default 1,
  criado_em    timestamptz not null default now()
);
create index if not exists ac_comunicacoes_comp on public.ac_comunicacoes(competencia, criado_em desc);

-- Requisição que não virou concessão (o gatilho nunca derruba a aprovação).
create table if not exists public.ac_gatilho_falhas (
  id             bigserial primary key,
  solicitacao_id uuid,
  erro           text,
  resolvida      boolean not null default false,
  criado_em      timestamptz not null default now()
);

-- Parâmetros do TXT do RM e do arquivo iFood (o DP edita na tela de Lotes).
-- Começa com os do Fechamento PJ; natureza e demais códigos da Ajuda de Custo
-- precisam ser confirmados pelo Financeiro antes do primeiro lote real.
create table if not exists public.ac_config (
  id          int primary key default 1 check (id = 1),
  rm          jsonb not null default jsonb_build_object(
                'coligadaEngenharia', '1', 'coligadaAssessoria', '2', 'tipoDocumento', '29',
                'serie', '@@@', 'natureza', '', 'contaCaixa', '001', 'dadosBancarios', '2',
                'homologado', false),
  ifood       jsonb not null default jsonb_build_object('homologado', false),
  atualizado_por uuid references public.colaboradores(id),
  atualizado_em  timestamptz not null default now()
);
insert into public.ac_config (id) values (1) on conflict do nothing;

create or replace function public.ac_salvar_config(p_rm jsonb, p_ifood jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  update public.ac_config
     set rm = coalesce(p_rm, rm), ifood = coalesce(p_ifood, ifood),
         atualizado_por = app_private.ac_meu_id(), atualizado_em = now()
   where id = 1;
  perform app_private.ac_evento(null, 'config', '1', 'parametros_arquivos', jsonb_build_object('rm', p_rm, 'ifood', p_ifood));
end $$;

-- ----------------------------------------------------------------------------
-- 3) RLS: leitura para o DP; o gestor vê o que é dele. Escrita só por RPC.
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['ac_concessoes','ac_competencias','ac_lotes','ac_lancamentos',
                           'ac_ajustes','ac_eventos','ac_comunicacoes','ac_gatilho_falhas','ac_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_dp', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.ac_eh_dp())',
                   t || '_dp', t);
  end loop;
end $$;

drop policy if exists ac_concessoes_gestor on public.ac_concessoes;
create policy ac_concessoes_gestor on public.ac_concessoes for select to authenticated
  using (gestor_id = app_private.ac_meu_id());
drop policy if exists ac_lancamentos_gestor on public.ac_lancamentos;
create policy ac_lancamentos_gestor on public.ac_lancamentos for select to authenticated
  using (gestor_id = app_private.ac_meu_id());
drop policy if exists ac_competencias_todos on public.ac_competencias;
create policy ac_competencias_todos on public.ac_competencias for select to authenticated using (true);
drop policy if exists ac_ajustes_gestor on public.ac_ajustes;
create policy ac_ajustes_gestor on public.ac_ajustes for select to authenticated
  using (exists (select 1 from public.ac_lancamentos l
                  where l.id = lancamento_id and l.gestor_id = app_private.ac_meu_id()));

-- ----------------------------------------------------------------------------
-- 4) Utilitários
-- ----------------------------------------------------------------------------
create or replace function app_private.ac_evento(
  p_comp text, p_entidade text, p_id text, p_acao text, p_detalhe jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.ac_eventos (competencia, entidade, entidade_id, acao, detalhe, usuario_id)
  values (p_comp, p_entidade, p_id, p_acao, p_detalhe, app_private.ac_meu_id())
$$;

create or replace function app_private.ac_mes(p_data date)
returns text language sql immutable set search_path = '' as $$
  select to_char(p_data, 'YYYY-MM')
$$;

-- Lança uma concessão numa competência aberta, se a vigência cobre o mês e
-- ainda não houver lançamento regular. Devolve o id (ou null).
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
-- 5) Requisição aprovada -> concessão
-- ----------------------------------------------------------------------------
create or replace function app_private.ac_receber_solicitacao(p_sol uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.solicitacoes_rh;
  d public.ajudas_custo;
  v_conc uuid;
  v_mensal numeric;
  v_mes text;
  v_comp public.ac_competencias;
  v_antiga record;
begin
  select * into s from public.solicitacoes_rh where id = p_sol;
  if s.id is null or s.tipo <> 'ajuda_custo' then return null; end if;
  if s.status in ('reprovada', 'cancelada', 'devolvida') then return null; end if;
  -- Aprovação final é prova POSITIVA: existe ao menos uma etapa de aprovação
  -- e todas foram aprovadas. Só "não ter pendente" deixaria passar requisição
  -- sem etapa nenhuma (ou com o detalhe gravado antes das etapas).
  if not exists (select 1 from public.solicitacoes_rh_etapas
                  where solicitacao_id = p_sol and tipo_etapa = 'aprovacao')
     or exists (select 1 from public.solicitacoes_rh_etapas
                 where solicitacao_id = p_sol and tipo_etapa = 'aprovacao'
                   and status not in ('aprovada', 'auto_aprovada')) then
    return null;
  end if;
  -- Idempotente: a mesma requisição nunca gera duas concessões.
  select id into v_conc from public.ac_concessoes where solicitacao_id = p_sol;
  if v_conc is not null then return v_conc; end if;

  select * into d from public.ajudas_custo where solicitacao_id = p_sol;
  if d.id is null then return null; end if;  -- o detalhe ainda não foi gravado

  v_mensal := coalesce(d.alimentacao_valor, 0) + coalesce(d.mobilidade_valor, 0) + coalesce(d.moradia_valor, 0);

  insert into public.ac_concessoes (
    solicitacao_id, numero_requisicao, colaborador_id, gestor_id, empresa, obra,
    data_inicio, data_final, alimentacao, mobilidade, moradia, valor_mensal, valor_primeira, aprovada_em)
  values (
    s.id, s.numero, s.colaborador_id, s.gestor_id, d.empresa, d.obra,
    d.data_inicio, d.data_final,
    coalesce(d.alimentacao_valor, 0), coalesce(d.mobilidade_valor, 0), coalesce(d.moradia_valor, 0),
    v_mensal, d.valor_primeira_competencia, now())
  returning id into v_conc;

  -- Nova requisição para quem já tem concessão ativa = alteração: a antiga
  -- termina na véspera da nova e os lançamentos dela que ainda não andaram,
  -- dali em diante, saem (as versões ficam: nada é apagado).
  for v_antiga in
    select id from public.ac_concessoes
     where colaborador_id = s.colaborador_id and status = 'ativa' and id <> v_conc
       and data_final >= d.data_inicio
  loop
    update public.ac_concessoes
       set status = 'substituida', substituida_por = v_conc,
           data_final = greatest(data_inicio, d.data_inicio - 1),
           motivo_status = format('Substituída pela requisição nº %s', s.numero),
           atualizado_em = now()
     where id = v_antiga.id;
    update public.ac_lancamentos
       set status = 'cancelado', observacao = 'Concessão substituída por nova requisição', atualizado_em = now()
     where concessao_id = v_antiga.id and lote_id is null
       and status in ('pendente_dp', 'aguardando_gestor', 'divergencia', 'aprovado')
       and competencia >= app_private.ac_mes(d.data_inicio);
    perform app_private.ac_evento(null, 'concessao', v_antiga.id::text, 'substituida',
      jsonb_build_object('nova', v_conc, 'requisicao', s.numero));
  end loop;

  perform app_private.ac_evento(null, 'concessao', v_conc::text, 'recebida_da_requisicao',
    jsonb_build_object('requisicao', s.numero, 'valor_mensal', v_mensal,
                       'valor_primeira', d.valor_primeira_competencia));

  -- Competências já abertas recebem o lançamento na hora. Chegou depois do
  -- prazo do mês: entra marcado como fora do prazo, à espera de exceção.
  for v_comp in select * from public.ac_competencias where status = 'aberta' loop
    perform app_private.ac_lancar(v_conc, v_comp.mes,
      v_comp.data_limite is not null and s.created_at::date > v_comp.data_limite);
  end loop;

  -- A etapa de execução do DP passa a ser esta gestão: conclui sozinha.
  update public.solicitacoes_rh_etapas
     set status = 'executada', decidido_em = now(),
         justificativa = 'Recebida na Gestão de Ajuda de Custo'
   where solicitacao_id = p_sol and tipo_etapa = 'execucao' and status = 'pendente';
  update public.solicitacoes_rh
     set status = 'concluida', concluida_em = now(), updated_at = now()
   where id = p_sol and status = 'pendente';

  return v_conc;
end $$;

create or replace function public.ac_gatilho_receber()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform app_private.ac_receber_solicitacao(new.solicitacao_id);
  exception when others then
    insert into public.ac_gatilho_falhas (solicitacao_id, erro) values (new.solicitacao_id, sqlerrm);
  end;
  return null;
end $$;
revoke all on function public.ac_gatilho_receber() from public, anon, authenticated;

-- Último aprovador aprovou.
drop trigger if exists ac_receber_da_etapa on public.solicitacoes_rh_etapas;
create trigger ac_receber_da_etapa
  after update of status on public.solicitacoes_rh_etapas
  for each row
  when (new.tipo_etapa = 'aprovacao' and new.status in ('aprovada', 'auto_aprovada')
        and old.status is distinct from new.status)
  execute function public.ac_gatilho_receber();

-- Sem aprovador pendente desde o início (todas auto-aprovadas): o detalhe é a
-- última coisa gravada na abertura, então é ele quem dispara.
drop trigger if exists ac_receber_do_detalhe on public.ajudas_custo;
create trigger ac_receber_do_detalhe
  after insert on public.ajudas_custo
  for each row execute function public.ac_gatilho_receber();

-- Reprocessar uma falha (botão na tela).
create or replace function public.ac_reprocessar_solicitacao(p_sol uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform app_private.ac_exigir_dp();
  v := app_private.ac_receber_solicitacao(p_sol);
  if v is not null then
    update public.ac_gatilho_falhas set resolvida = true where solicitacao_id = p_sol;
  end if;
  return v;
end $$;

-- Requisições de Ajuda de Custo já sem aprovador pendente que ainda não
-- viraram concessão (aprovadas antes do gatilho, ou cujo gatilho falhou).
create or replace function public.ac_requisicoes_a_receber()
returns table (solicitacao_id uuid, numero bigint, colaborador_nome text, gestor_nome text,
               criada_em timestamptz, status text, erro text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  return query
  select s.id, s.numero::bigint, c.nome, g.nome, s.created_at, s.status,
         (select f.erro from public.ac_gatilho_falhas f
           where f.solicitacao_id = s.id and not f.resolvida order by f.id desc limit 1)
    from public.solicitacoes_rh s
    join public.ajudas_custo d on d.solicitacao_id = s.id
    left join public.colaboradores c on c.id = s.colaborador_id
    left join public.colaboradores g on g.id = s.gestor_id
   where s.tipo = 'ajuda_custo'
     and s.status in ('pendente', 'concluida')
     -- Só o que ainda vale (vigência até o mês passado em diante).
     and d.data_final >= (date_trunc('month', current_date) - interval '1 month')::date
     and not exists (select 1 from public.ac_concessoes k where k.solicitacao_id = s.id)
     and exists (select 1 from public.solicitacoes_rh_etapas e
                  where e.solicitacao_id = s.id and e.tipo_etapa = 'aprovacao')
     and not exists (select 1 from public.solicitacoes_rh_etapas e
                      where e.solicitacao_id = s.id and e.tipo_etapa = 'aprovacao'
                        and e.status not in ('aprovada', 'auto_aprovada'))
   order by s.created_at desc;
end $$;

-- ----------------------------------------------------------------------------
-- 6) Concessões (DP)
-- ----------------------------------------------------------------------------
create or replace function public.ac_atualizar_concessao(
  p_id uuid, p_empresa text, p_obra text, p_cpf text, p_codigo_rm text, p_centro_custo text)
returns void language plpgsql security definer set search_path = '' as $$
declare antes public.ac_concessoes;
begin
  perform app_private.ac_exigir_dp();
  select * into antes from public.ac_concessoes where id = p_id;
  if antes.id is null then raise exception 'Concessão não encontrada.'; end if;
  update public.ac_concessoes
     set empresa = nullif(p_empresa, ''), obra = nullif(btrim(p_obra), ''),
         cpf = nullif(regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g'), ''),
         codigo_rm = nullif(btrim(p_codigo_rm), ''), centro_custo = nullif(btrim(p_centro_custo), ''),
         atualizado_em = now()
   where id = p_id;
  -- Coligada/obra seguem para os lançamentos que ainda não foram para lote.
  update public.ac_lancamentos
     set empresa = nullif(p_empresa, ''), obra = nullif(btrim(p_obra), ''), atualizado_em = now()
   where concessao_id = p_id and lote_id is null and status <> 'cancelado';
  -- Antes e depois de cada campo: CPF, código RM e centro de custo mudam o
  -- arquivo de pagamento, então também ficam na trilha.
  perform app_private.ac_evento(null, 'concessao', p_id::text, 'cadastro_atualizado',
    (select jsonb_build_object(
       'antes', jsonb_build_object('empresa', antes.empresa, 'obra', antes.obra, 'cpf', antes.cpf,
                                   'codigo_rm', antes.codigo_rm, 'centro_custo', antes.centro_custo),
       'depois', jsonb_build_object('empresa', c.empresa, 'obra', c.obra, 'cpf', c.cpf,
                                    'codigo_rm', c.codigo_rm, 'centro_custo', c.centro_custo))
       from public.ac_concessoes c where c.id = p_id));
end $$;

create or replace function public.ac_cancelar_concessao(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Descreva o motivo (mínimo de 8 caracteres).';
  end if;
  update public.ac_concessoes
     set status = 'cancelada', motivo_status = btrim(p_motivo), atualizado_em = now()
   where id = p_id and status = 'ativa';
  if not found then raise exception 'Só uma concessão ativa pode ser cancelada.'; end if;
  update public.ac_lancamentos
     set status = 'cancelado', observacao = 'Concessão cancelada: ' || btrim(p_motivo), atualizado_em = now()
   where concessao_id = p_id and lote_id is null and status in ('pendente_dp', 'aguardando_gestor', 'divergencia', 'aprovado');
  perform app_private.ac_evento(null, 'concessao', p_id::text, 'cancelada', jsonb_build_object('motivo', p_motivo));
end $$;

-- ----------------------------------------------------------------------------
-- 7) Competência e prazos
-- ----------------------------------------------------------------------------
create or replace function public.ac_abrir_competencia(
  p_mes text, p_data_abertura date default null, p_data_limite date default null, p_alertas int[] default '{7,3,1}')
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_c record;
  v_n int := 0;
begin
  perform app_private.ac_exigir_dp();
  insert into public.ac_competencias (mes, data_abertura, data_limite, alertas_dias, aberta_por)
  values (p_mes, coalesce(p_data_abertura, current_date), p_data_limite, coalesce(p_alertas, '{7,3,1}'),
          app_private.ac_meu_id())
  on conflict (mes) do nothing;
  if exists (select 1 from public.ac_competencias where mes = p_mes and status = 'fechada') then
    raise exception 'A competência % está fechada. Reabra antes de consolidar.', p_mes;
  end if;
  -- Vigência terminou antes deste mês: a concessão se encerra sozinha.
  update public.ac_concessoes
     set status = 'encerrada', motivo_status = 'Fim da vigência', atualizado_em = now()
   where status = 'ativa' and data_final < to_date(p_mes || '-01', 'YYYY-MM-DD');
  for v_c in select id from public.ac_concessoes where status = 'ativa' loop
    if app_private.ac_lancar(v_c.id, p_mes) is not null then v_n := v_n + 1; end if;
  end loop;
  perform app_private.ac_evento(p_mes, 'competencia', p_mes, 'consolidada', jsonb_build_object('novos', v_n));
  return v_n;
end $$;

create or replace function public.ac_definir_prazo(
  p_mes text, p_data_abertura date, p_data_limite date, p_alertas int[], p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.ac_competencias;
begin
  perform app_private.ac_exigir_dp();
  select * into a from public.ac_competencias where mes = p_mes;
  if a.mes is null then raise exception 'Competência % não aberta.', p_mes; end if;
  if a.data_limite is not null and a.data_limite is distinct from p_data_limite
     and length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Mudar um prazo já definido exige motivo (mínimo de 8 caracteres).';
  end if;
  if exists (select 1 from unnest(p_alertas) x where x < 0 or x > 60) then
    raise exception 'Os dias de alerta vão de 0 a 60.';
  end if;
  update public.ac_competencias
     set data_abertura = p_data_abertura, data_limite = p_data_limite,
         alertas_dias = (select coalesce(array_agg(distinct x order by x desc), '{}') from unnest(p_alertas) x)
   where mes = p_mes;
  perform app_private.ac_evento(p_mes, 'prazo', p_mes, 'prazo_definido',
    jsonb_build_object('de', a.data_limite, 'para', p_data_limite, 'alertas', p_alertas, 'motivo', p_motivo));
end $$;

create or replace function public.ac_fechar_competencia(p_mes text, p_fechar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.ac_exigir_dp();
  if not exists (select 1 from public.ac_competencias where mes = p_mes) then
    raise exception 'Competência % não existe.', p_mes;
  end if;
  if not p_fechar and length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Reabrir exige motivo (mínimo de 8 caracteres).';
  end if;
  if p_fechar and exists (select 1 from public.ac_lancamentos
                           where competencia = p_mes
                             and status in ('pendente_dp', 'aguardando_gestor', 'divergencia')) then
    raise exception 'Ainda há itens em conferência ou com o gestor. Conclua ou cancele antes de fechar.';
  end if;
  update public.ac_competencias
     set status = case when p_fechar then 'fechada' else 'aberta' end,
         fechada_por = case when p_fechar then app_private.ac_meu_id() end,
         fechada_em = case when p_fechar then now() end
   where mes = p_mes;
  perform app_private.ac_evento(p_mes, 'competencia', p_mes, case when p_fechar then 'fechada' else 'reaberta' end,
    jsonb_build_object('motivo', p_motivo));
end $$;

-- ----------------------------------------------------------------------------
-- 8) Conferência do DP
-- ----------------------------------------------------------------------------
create or replace function public.ac_ajustar_valor(
  p_lanc uuid, p_valor numeric, p_justificativa text, p_documento text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.ac_lancamentos;
begin
  perform app_private.ac_exigir_dp();
  select * into l from public.ac_lancamentos where id = p_lanc for update;
  if l.id is null then raise exception 'Lançamento não encontrado.'; end if;
  if l.lote_id is not null or l.status in ('em_lote', 'importado', 'provisionado', 'cancelado') then
    raise exception 'Item já em lote: use um ajuste complementar.';
  end if;
  if exists (select 1 from public.ac_competencias where mes = l.competencia and status = 'fechada') then
    raise exception 'Competência fechada.';
  end if;
  if p_valor is null or p_valor < 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido (maior ou igual a zero, até duas casas).';
  end if;
  if length(btrim(coalesce(p_justificativa, ''))) < 8 then
    raise exception 'A justificativa é obrigatória (mínimo de 8 caracteres).';
  end if;
  if p_valor = l.valor then raise exception 'O valor não mudou.'; end if;

  insert into public.ac_ajustes (lancamento_id, competencia, valor_anterior, valor_novo, justificativa, documento, versao, usuario_id)
  values (l.id, l.competencia, l.valor, p_valor, btrim(p_justificativa), nullif(btrim(p_documento), ''), l.versao + 1,
          app_private.ac_meu_id());

  -- Ajuste depois de encaminhado/aprovado invalida a aprovação: volta ao DP.
  update public.ac_lancamentos
     set valor = p_valor, versao = versao + 1, status = 'pendente_dp',
         validado_dp_por = null, validado_dp_em = null,
         decidido_gestor_por = null, decidido_gestor_em = null, valor_aprovado = null,
         atualizado_em = now()
   where id = l.id;
  perform app_private.ac_evento(l.competencia, 'lancamento', l.id::text, 'valor_ajustado',
    jsonb_build_object('de', l.valor, 'para', p_valor, 'justificativa', p_justificativa,
                       'invalidou_aprovacao', l.status in ('aguardando_gestor', 'aprovado')));
end $$;

-- Lançamento avulso: complementar (retroativo, valor pontual) ou ajuste de um
-- item que já está em lote. Não se repete nos meses seguintes.
create or replace function public.ac_criar_avulso(
  p_mes text, p_concessao uuid, p_tipo text, p_valor numeric, p_justificativa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.ac_concessoes; v uuid;
begin
  perform app_private.ac_exigir_dp();
  if p_tipo not in ('complementar', 'ajuste') then raise exception 'Tipo inválido.'; end if;
  if length(btrim(coalesce(p_justificativa, ''))) < 8 then
    raise exception 'A justificativa é obrigatória (mínimo de 8 caracteres).';
  end if;
  if p_valor is null or round(p_valor, 2) <> p_valor then raise exception 'Valor inválido.'; end if;
  if not exists (select 1 from public.ac_competencias where mes = p_mes and status = 'aberta') then
    raise exception 'Competência % não está aberta.', p_mes;
  end if;
  select * into c from public.ac_concessoes where id = p_concessao;
  if c.id is null then raise exception 'Concessão não encontrada.'; end if;
  insert into public.ac_lancamentos (competencia, concessao_id, colaborador_id, gestor_id, empresa, obra, tipo,
                                     valor_original, valor, observacao)
  values (p_mes, c.id, c.colaborador_id, c.gestor_id, c.empresa, c.obra, p_tipo, p_valor, p_valor, btrim(p_justificativa))
  returning id into v;
  perform app_private.ac_evento(p_mes, 'lancamento', v::text, 'avulso_criado',
    jsonb_build_object('tipo', p_tipo, 'valor', p_valor, 'justificativa', p_justificativa));
  return v;
end $$;

-- DP valida e encaminha ao gestor (todos os itens pendentes dele no mês, ou
-- só os informados).
create or replace function public.ac_validar_e_encaminhar(p_mes text, p_gestor uuid, p_ids uuid[] default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int; v_sem_coligada int;
begin
  perform app_private.ac_exigir_dp();
  if p_gestor is null then
    raise exception 'Itens sem gestor não podem ser encaminhados: confira o superior do beneficiário no cadastro.';
  end if;
  select count(*) into v_sem_coligada from public.ac_lancamentos
   where competencia = p_mes and gestor_id is not distinct from p_gestor
     and status in ('pendente_dp', 'divergencia') and empresa is null
     and (p_ids is null or id = any(p_ids));
  if v_sem_coligada > 0 then
    raise exception '% item(ns) sem coligada. Complete a concessão antes de encaminhar.', v_sem_coligada;
  end if;
  update public.ac_lancamentos
     set status = 'aguardando_gestor', validado_dp_por = app_private.ac_meu_id(), validado_dp_em = now(),
         divergencia_motivo = null, atualizado_em = now()
   where competencia = p_mes and gestor_id is not distinct from p_gestor
     and status in ('pendente_dp', 'divergencia')
     -- Fora do prazo só segue depois que o DP decide a exceção.
     and not (fora_prazo and coalesce(excecao_status, 'pendente') = 'pendente')
     and (p_ids is null or id = any(p_ids));
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform app_private.ac_evento(p_mes, 'gestor', p_gestor::text, 'encaminhado_ao_gestor', jsonb_build_object('itens', v_n));
    begin
      perform app_private.notificar(p_gestor, 'dp', 'ajuda_custo_conferencia',
        'Ajuda de Custo para conferir',
        format('O DP encaminhou %s lançamento(s) da competência %s para a sua aprovação.', v_n,
               to_char(to_date(p_mes || '-01', 'YYYY-MM-DD'), 'MM/YYYY')),
        '/gestao-ajuda-custo/aprovacao?mes=' || p_mes);
    exception when others then null;  -- notificação nunca derruba a operação
    end;
  end if;
  return v_n;
end $$;

-- Exceção de pedido fora do prazo.
create or replace function public.ac_decidir_excecao(p_lanc uuid, p_aprovar boolean, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.ac_lancamentos;
begin
  perform app_private.ac_exigir_dp();
  if length(btrim(coalesce(p_motivo, ''))) < 8 then raise exception 'Registre a decisão (mínimo de 8 caracteres).'; end if;
  select * into l from public.ac_lancamentos where id = p_lanc;
  if l.id is null or not l.fora_prazo then raise exception 'O item não está fora do prazo.'; end if;
  update public.ac_lancamentos
     set excecao_status = case when p_aprovar then 'aprovada' else 'recusada' end,
         excecao_motivo = btrim(p_motivo),
         status = case when p_aprovar then status else 'cancelado' end,
         atualizado_em = now()
   where id = p_lanc;
  perform app_private.ac_evento(l.competencia, 'lancamento', p_lanc::text,
    case when p_aprovar then 'excecao_aprovada' else 'excecao_recusada' end, jsonb_build_object('motivo', p_motivo));
end $$;

-- ----------------------------------------------------------------------------
-- 9) Aprovação mensal do gestor
-- ----------------------------------------------------------------------------
create or replace function public.ac_decidir_gestor(p_mes text, p_divergentes uuid[], p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.ac_meu_id();
  v_ok int; v_div int;
begin
  if v_eu is null then raise exception 'Usuário sem cadastro.'; end if;
  if coalesce(array_length(p_divergentes, 1), 0) > 0 and length(btrim(coalesce(p_motivo, ''))) < 8 then
    raise exception 'Descreva a divergência (mínimo de 8 caracteres).';
  end if;
  update public.ac_lancamentos
     set status = 'divergencia', divergencia_motivo = btrim(p_motivo),
         decidido_gestor_por = v_eu, decidido_gestor_em = now(), atualizado_em = now()
   where competencia = p_mes and gestor_id = v_eu and status = 'aguardando_gestor'
     and id = any(coalesce(p_divergentes, '{}'));
  get diagnostics v_div = row_count;
  update public.ac_lancamentos
     set status = 'aprovado', valor_aprovado = valor,
         decidido_gestor_por = v_eu, decidido_gestor_em = now(), atualizado_em = now()
   where competencia = p_mes and gestor_id = v_eu and status = 'aguardando_gestor';
  get diagnostics v_ok = row_count;
  perform app_private.ac_evento(p_mes, 'gestor', v_eu::text, 'decisao_gestor',
    jsonb_build_object('aprovados', v_ok, 'divergencias', v_div, 'motivo', p_motivo));
  return jsonb_build_object('aprovados', v_ok, 'divergencias', v_div);
end $$;

-- ----------------------------------------------------------------------------
-- 10) Lotes
-- ----------------------------------------------------------------------------
create or replace function public.ac_criar_lote(
  p_mes text, p_ids uuid[], p_destino text, p_tipo text, p_data_prevista date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_empresas text[];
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
  -- Trava os itens: dois lotes ao mesmo tempo não pegam o mesmo lançamento.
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
  select array_agg(distinct coalesce(empresa, '?')) into v_empresas from public.ac_lancamentos where id = any(p_ids);
  if array_length(v_empresas, 1) > 1 or v_empresas[1] = '?' then
    raise exception 'Um lote é de uma coligada só.';
  end if;

  select count(*) + 1 into v_seq from public.ac_lotes where competencia = p_mes and empresa = v_empresas[1];
  v_codigo := format('AC-%s-%s-%s-%s', case v_empresas[1] when 'PHD ENGENHARIA' then 'ENG' else 'ASS' end,
                     replace(p_mes, '-', ''), upper(left(p_tipo, 4)), lpad(v_seq::text, 3, '0'));
  select sum(valor) into v_total from public.ac_lancamentos where id = any(p_ids);

  insert into public.ac_lotes (codigo, competencia, empresa, destino, tipo, data_prevista, qtd_itens, total, gerado_por)
  values (v_codigo, p_mes, v_empresas[1], p_destino, p_tipo, p_data_prevista, array_length(p_ids, 1), v_total,
          app_private.ac_meu_id())
  returning id into v_id;
  update public.ac_lancamentos set lote_id = v_id, status = 'em_lote', atualizado_em = now() where id = any(p_ids);
  perform app_private.ac_evento(p_mes, 'lote', v_id::text, 'lote_gerado',
    jsonb_build_object('codigo', v_codigo, 'itens', array_length(p_ids, 1), 'total', v_total, 'destino', p_destino));
  return v_id;
end $$;

-- O arquivo foi baixado: guarda o hash e a versão (para conferir o que subiu).
create or replace function public.ac_registrar_arquivo(p_lote uuid, p_hash text)
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform app_private.ac_exigir_dp();
  update public.ac_lotes set arquivo_hash = p_hash, arquivo_versao = arquivo_versao + 1
   where id = p_lote and status <> 'cancelado' returning arquivo_versao into v;
  perform app_private.ac_evento((select competencia from public.ac_lotes where id = p_lote), 'lote', p_lote::text,
    'arquivo_baixado', jsonb_build_object('hash', p_hash, 'versao', v));
  return v;
end $$;

-- Importação no Fluxus é manual: o DP confirma aqui. Itens rejeitados voltam
-- para a fila (só eles serão reprocessados).
create or replace function public.ac_confirmar_importacao(p_lote uuid, p_rejeitados uuid[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare o public.ac_lotes;
begin
  perform app_private.ac_exigir_dp();
  select * into o from public.ac_lotes where id = p_lote for update;
  if o.status <> 'gerado' then raise exception 'Lote não está aguardando importação.'; end if;
  update public.ac_lancamentos set lote_id = null, status = 'aprovado', observacao = 'Rejeitado na importação do lote ' || o.codigo,
         atualizado_em = now()
   where lote_id = p_lote and id = any(coalesce(p_rejeitados, '{}'));
  update public.ac_lancamentos set status = 'importado', atualizado_em = now() where lote_id = p_lote;
  update public.ac_lotes
     set status = 'importado', importado_por = app_private.ac_meu_id(), importado_em = now(),
         qtd_itens = (select count(*) from public.ac_lancamentos where lote_id = p_lote),
         total = coalesce((select sum(valor) from public.ac_lancamentos where lote_id = p_lote), 0)
   where id = p_lote;
  perform app_private.ac_evento(o.competencia, 'lote', p_lote::text, 'importacao_confirmada',
    jsonb_build_object('rejeitados', coalesce(array_length(p_rejeitados, 1), 0)));
end $$;

-- Provisionamento: data prevista confirmada. O e-mail sai pela edge function
-- notify-ajuda-custo, chamada pela tela logo depois.
create or replace function public.ac_confirmar_provisionamento(p_lote uuid, p_data_prevista date)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.ac_lotes;
begin
  perform app_private.ac_exigir_dp();
  select * into o from public.ac_lotes where id = p_lote for update;
  if o.status not in ('importado', 'provisionado') then
    raise exception 'Confirme a importação no Fluxus antes do provisionamento.';
  end if;
  if p_data_prevista is null then raise exception 'Informe a data prevista de pagamento.'; end if;
  update public.ac_lotes
     set status = 'provisionado', data_prevista = p_data_prevista,
         provisionado_por = app_private.ac_meu_id(), provisionado_em = now()
   where id = p_lote;
  update public.ac_lancamentos set status = 'provisionado', atualizado_em = now() where lote_id = p_lote;
  perform app_private.ac_evento(o.competencia, 'lote', p_lote::text,
    case when o.status = 'provisionado' then 'data_prevista_alterada' else 'provisionado' end,
    jsonb_build_object('de', o.data_prevista, 'para', p_data_prevista));
end $$;

create or replace function public.ac_cancelar_lote(p_lote uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.ac_lotes;
begin
  perform app_private.ac_exigir_dp();
  select * into o from public.ac_lotes where id = p_lote for update;
  if o.status <> 'gerado' then
    raise exception 'Só um lote ainda não importado pode ser cancelado. Depois disso, use ajuste complementar.';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 8 then raise exception 'Motivo obrigatório (mínimo de 8 caracteres).'; end if;
  update public.ac_lancamentos set lote_id = null, status = 'aprovado', atualizado_em = now() where lote_id = p_lote;
  update public.ac_lotes set status = 'cancelado', cancelado_motivo = btrim(p_motivo) where id = p_lote;
  perform app_private.ac_evento(o.competencia, 'lote', p_lote::text, 'lote_cancelado', jsonb_build_object('motivo', p_motivo));
end $$;

-- ----------------------------------------------------------------------------
-- 11) Permissões das funções
-- ----------------------------------------------------------------------------
revoke all on function app_private.ac_receber_solicitacao(uuid) from public, anon, authenticated;
revoke all on function app_private.ac_lancar(uuid, text, boolean) from public, anon, authenticated;
grant execute on function app_private.ac_eh_dp() to authenticated;
grant execute on function app_private.ac_meu_id() to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'ac_reprocessar_solicitacao(uuid)',
    'ac_requisicoes_a_receber()',
    'ac_atualizar_concessao(uuid, text, text, text, text, text)',
    'ac_cancelar_concessao(uuid, text)',
    'ac_abrir_competencia(text, date, date, int[])',
    'ac_definir_prazo(text, date, date, int[], text)',
    'ac_fechar_competencia(text, boolean, text)',
    'ac_ajustar_valor(uuid, numeric, text, text)',
    'ac_criar_avulso(text, uuid, text, numeric, text)',
    'ac_validar_e_encaminhar(text, uuid, uuid[])',
    'ac_decidir_excecao(uuid, boolean, text)',
    'ac_decidir_gestor(text, uuid[], text)',
    'ac_criar_lote(text, uuid[], text, text, date)',
    'ac_registrar_arquivo(uuid, text)',
    'ac_confirmar_importacao(uuid, uuid[])',
    'ac_confirmar_provisionamento(uuid, date)',
    'ac_cancelar_lote(uuid, text)',
    'ac_salvar_config(jsonb, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 12) Requisições aprovadas antes do gatilho
--     Não há carga automática: requisição de Ajuda de Custo que já estava
--     aprovada (aguardando "executar") entra pelo botão "Reprocessar" da tela
--     de Concessões, uma a uma, depois de o DP conferir. Assim nada antigo
--     vira lançamento sem querer. O histórico das planilhas de 2026 também NÃO
--     entra por aqui (tem dados pessoais e o repositório é público).
-- ----------------------------------------------------------------------------
