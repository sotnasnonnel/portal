-- ============================================================================
-- Atendimento: pedido de lanche (classe 'lanches', serviço 'pedido-lanche')
--
-- Pedido da Daniela Sebrian (11/12/2026): uma "aba" nos chamados para pedir
-- lanche de reunião — Água, Café, Pão de queijo e Outros (descrevendo o que
-- falta), com data, horário, quantidade de pessoas e sala.
--
-- O prazo DEPENDE DO PEDIDO: 1 dia útil para o lanche simples e 3 quando
-- "Outros" é marcado. Até aqui o prazo era só da configuração do serviço
-- (chamados_adm_config.sla_dias_uteis), um número por serviço. Por isso:
--
--   1) chamados_adm.sla_dias_uteis — os dias que o PRÓPRIO chamado recebeu.
--      Nula em todos os outros serviços, que continuam na configuração.
--   2) o gatilho de ausência passa a preferir esse número. Ele recalcula o
--      vencimento quando o atendente está de férias/folga; sem isto, um lanche
--      com "Outros" voltaria para 1 dia útil justamente nesse caso.
--   3) a configuração do serviço: atendente Daniela Sebrian, prazo base 1 dia
--      útil, SEM aprovação (um café com aprovação do gerente chegaria depois
--      da reunião). O admin do Atendimento muda atendente e aprovação na tela
--      /administrativo/config, como em qualquer serviço.
--
-- ORDEM: aplicar ANTES do deploy do front. O front novo grava a coluna
-- sla_dias_uteis ao abrir um lanche; sem ela, o pedido de lanche falha
-- (os demais serviços não mandam a coluna e seguem funcionando).
--
-- Idempotente: pode rodar de novo sem efeito colateral.
-- ============================================================================

-- 1) Prazo gravado no chamado ------------------------------------------------
alter table public.chamados_adm
  add column if not exists sla_dias_uteis int;

alter table public.chamados_adm
  drop constraint if exists chamados_adm_sla_dias_uteis_check;
alter table public.chamados_adm
  add constraint chamados_adm_sla_dias_uteis_check
  check (sla_dias_uteis is null or sla_dias_uteis between 1 and 60);

comment on column public.chamados_adm.sla_dias_uteis is
  'Dias úteis de prazo definidos pelo próprio pedido (hoje só o lanche: 1, ou 3 com "Outros"). '
  'Nula = vale chamados_adm_config.sla_dias_uteis do serviço.';

-- 2) Gatilho do SLA: o prazo do chamado vem antes do da configuração --------
-- Igual à versão de supabase_migration_administrativo_colaborador_ausente.sql,
-- trocando só a origem de v_dias.
create or replace function app_private.adm_sla_da_ausencia()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_volta date;
  v_dias  int;
  v_inicio timestamptz;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.sla_vence_em is null then return new; end if;
  if tg_op = 'UPDATE' and old.sla_vence_em is not null then return new; end if;

  new.sla_inicio_em := coalesce(new.sla_inicio_em, now());

  v_volta := greatest(
    app_private.ausente_ate(new.atendente_id, v_hoje),
    app_private.ausente_ate(new.colaborador_id, v_hoje)
  );
  if v_volta is null then return new; end if;

  v_dias := new.sla_dias_uteis;
  if v_dias is null then
    select cfg.sla_dias_uteis into v_dias
      from public.chamados_adm_config cfg
     where cfg.classe = new.classe and cfg.servico = new.servico;
  end if;
  if coalesce(v_dias, 0) <= 0 then return new; end if;

  -- Volta no dia seguinte ao último de ausência, na hora em que o chamado
  -- entrou; a conta de dias úteis empurra para segunda se cair no fim de semana.
  v_inicio := ((v_volta + 1)::timestamp + (now() at time zone 'America/Sao_Paulo')::time)
              at time zone 'America/Sao_Paulo';

  new.sla_inicio_em := v_inicio;
  new.sla_vence_em  := app_private.adm_vence_em_dias_uteis(v_inicio, v_dias);
  return new;
end $$;

-- 3) Configuração do serviço -------------------------------------------------
-- on conflict do nothing: se alguém já configurou pela tela, vale o que está lá.
insert into public.chamados_adm_config (classe, servico, atendente_id, sla_dias_uteis, exige_aprovacao)
select 'lanches', 'pedido-lanche',
       (select c.id from public.colaboradores c
         where lower(c.email) = 'daniela.sebrian@phdengenharia.eng.br' limit 1),
       1, false
on conflict (classe, servico) do nothing;

notify pgrst, 'reload schema';

-- Conferência (rodar depois):
--   select column_name from information_schema.columns
--    where table_name = 'chamados_adm' and column_name = 'sla_dias_uteis';
--   select c.classe, c.servico, c.sla_dias_uteis, c.exige_aprovacao, p.nome
--     from public.chamados_adm_config c left join public.colaboradores p on p.id = c.atendente_id
--    where c.classe = 'lanches';
