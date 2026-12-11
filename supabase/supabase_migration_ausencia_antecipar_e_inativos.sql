-- Migration: Ausência Programada — "Antecipar" pelo RH e inativos fora da lista
-- (bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do RH (11/12/2026), em duas partes:
--
-- 1) ANTECIPAR. O profissional não consegue pedir ausência antes da data
--    inicial do período, e há casos em que o gestor pede o adiantamento. O
--    usuário escolheu: o RH LIBERA parte dos dias antes da data original, e o
--    profissional pede pelo portal como sempre (o gestor aprova). O restante do
--    direito continua liberando na data inicial; nada se perde.
--
--    No período: antecipado_a_partir (desde quando) e dias_antecipados
--    (quantos), com motivo, quem e quando. A regra, em
--    app_private.ausencia_checar_inicio, vale para ausencia_salvar e
--    ausencia_editar_lancamento:
--      - início na data inicial ou depois: como sempre;
--      - antes dela: só se houver antecipação, o início for a partir de
--        antecipado_a_partir, e a soma dos pedidos pendentes/aprovados que
--        COMEÇAM antes da data inicial couber em dias_antecipados. Um pedido
--        que começa antes e termina depois conta inteiro na antecipação.
--    O saldo do período não muda: antecipar não dá dia a mais, só libera antes.
--
-- 2) INATIVOS. ausencia_periodos_listar não olhava colaboradores.ativo, e os
--    desligados apareciam nos saldos (6 deles em "Em aquisição"). A lista
--    passa a devolver `colaborador_ativo`; o painel tira os inativos da lista
--    ativa e os mostra só no filtro "Desligados" (arquivo para consulta). Os
--    registros não são apagados.
--
-- ORDEM: aplicar ANTES do deploy do front. O front antigo segue funcionando
-- com este banco (a lista só ganha colunas). O front novo sem ele: o painel
-- não sabe quem é inativo e o botão Antecipar dá erro.
--
-- Idempotente.
-- ============================================================================

-- ---- 1. Colunas da antecipação ---------------------------------------------
alter table public.ausencia_periodos
  add column if not exists antecipado_a_partir date,
  add column if not exists dias_antecipados   int,
  add column if not exists antecipacao_motivo text,
  add column if not exists antecipado_por     uuid references public.colaboradores(id),
  add column if not exists antecipado_em      timestamptz;

alter table public.ausencia_periodos drop constraint if exists ausencia_periodos_antecipacao_check;
alter table public.ausencia_periodos
  add constraint ausencia_periodos_antecipacao_check check (
    (antecipado_a_partir is null and dias_antecipados is null)
    or (antecipado_a_partir is not null and dias_antecipados >= 1)
  );

comment on column public.ausencia_periodos.antecipado_a_partir is
  'Antecipação pelo RH: a partir desta data o período pode ser usado antes da data_inicial, até dias_antecipados dias.';
comment on column public.ausencia_periodos.dias_antecipados is
  'Quantos dias do período ficam liberados antes da data_inicial (ver antecipado_a_partir).';

-- ---- 2. Regras -------------------------------------------------------------
-- Dias já pedidos/aprovados que começam antes da data inicial (os que usam a
-- antecipação). p_ignorar tira da conta o próprio lançamento em edição.
create or replace function app_private.ausencia_antecipados_usados(p_periodo uuid, p_ignorar uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.dias), 0)::int
    from public.ausencia_solicitacoes s
    join public.ausencia_periodos p on p.id = s.periodo_id
   where s.periodo_id = p_periodo
     and s.status in ('pendente', 'aprovada')
     and s.data_inicio < p.data_inicial
     and s.id is distinct from p_ignorar
$$;

-- O início do pedido pode ser usado neste período? Levanta o motivo se não.
create or replace function app_private.ausencia_checar_inicio(
  p_periodo uuid, p_inicio date, p_dias int, p_ignorar uuid default null
)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_per    public.ausencia_periodos;
  v_usados int;
begin
  select * into v_per from public.ausencia_periodos p where p.id = p_periodo;
  if p_inicio >= v_per.data_inicial then return; end if;

  if v_per.antecipado_a_partir is null or p_inicio < v_per.antecipado_a_partir then
    raise exception 'Este período só pode ser usado a partir de %.',
      to_char(least(coalesce(v_per.antecipado_a_partir, v_per.data_inicial), v_per.data_inicial), 'DD/MM/YYYY');
  end if;

  v_usados := app_private.ausencia_antecipados_usados(p_periodo, p_ignorar);
  if v_usados + p_dias > v_per.dias_antecipados then
    raise exception 'Antes de %, este período tem % dia(s) antecipado(s) pelo RH e % já estão em uso. O pedido usa %.',
      to_char(v_per.data_inicial, 'DD/MM/YYYY'), v_per.dias_antecipados, v_usados, p_dias;
  end if;
end $$;

-- ---- 3. Antecipar / desfazer (RH) ------------------------------------------
-- p_a_partir nulo desfaz a antecipação (só se ninguém a estiver usando).
create or replace function public.ausencia_antecipar(
  p_periodo uuid, p_a_partir date, p_dias int, p_motivo text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := app_private.my_colaborador_id();
  v_per    public.ausencia_periodos;
  v_usados int;
  v_total  int;
begin
  if not app_private.is_ausencia_rh() then
    raise exception 'Apenas o RH antecipa um período.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_per from public.ausencia_periodos p where p.id = p_periodo for update;
  if v_per.id is null then
    raise exception 'Período não encontrado.';
  end if;
  v_usados := app_private.ausencia_antecipados_usados(v_per.id);

  -- Desfazer.
  if p_a_partir is null then
    if v_per.antecipado_a_partir is null then return; end if;
    if v_usados > 0 then
      raise exception 'Há % dia(s) pedidos ou aprovados usando a antecipação. Cancele ou remarque esses pedidos antes de desfazê-la.', v_usados;
    end if;
    update public.ausencia_periodos p
       set antecipado_a_partir = null, dias_antecipados = null, antecipacao_motivo = null,
           antecipado_por = v_me, antecipado_em = now()
     where p.id = v_per.id;
    perform app_private.notificar(v_per.colaborador_id, 'dp', 'andamento',
      'Antecipação da ausência programada desfeita',
      format('O período %s a %s volta a liberar em %s.',
        to_char(v_per.inicio_periodo, 'DD/MM/YYYY'), to_char(v_per.fim_periodo, 'DD/MM/YYYY'),
        to_char(v_per.data_inicial, 'DD/MM/YYYY')),
      '/ausencia-programada', v_per.id);
    return;
  end if;

  if nullif(trim(p_motivo), '') is null then
    raise exception 'Informe o motivo da antecipação (por exemplo, quem pediu).';
  end if;
  if p_a_partir >= v_per.data_inicial then
    raise exception 'Essa data não antecipa nada: o período já libera em %.', to_char(v_per.data_inicial, 'DD/MM/YYYY');
  end if;
  if p_a_partir < v_per.inicio_periodo then
    raise exception 'A antecipação não pode começar antes do início do período (%).', to_char(v_per.inicio_periodo, 'DD/MM/YYYY');
  end if;
  if p_dias is null or p_dias < 1 then
    raise exception 'Informe quantos dias ficam liberados.';
  end if;
  v_total := v_per.dias_direito + v_per.dias_ajuste + app_private.ausencia_adicionais_do_periodo(v_per.id);
  if p_dias > v_total then
    raise exception 'O período tem % dia(s) de direito; não dá para antecipar %.', v_total, p_dias;
  end if;
  if p_dias < v_usados then
    raise exception 'Já há % dia(s) pedidos ou aprovados na antecipação; a quantidade não pode ser menor que isso.', v_usados;
  end if;

  update public.ausencia_periodos p
     set antecipado_a_partir = p_a_partir,
         dias_antecipados    = p_dias,
         antecipacao_motivo  = trim(p_motivo),
         antecipado_por      = v_me,
         antecipado_em       = now()
   where p.id = v_per.id;

  -- O profissional precisa saber que já pode pedir.
  perform app_private.notificar(v_per.colaborador_id, 'dp', 'andamento',
    'Ausência programada antecipada pelo RH',
    format('A partir de %s você pode pedir até %s dia(s) do período %s a %s, antes da data inicial (%s).',
      to_char(p_a_partir, 'DD/MM/YYYY'), p_dias,
      to_char(v_per.inicio_periodo, 'DD/MM/YYYY'), to_char(v_per.fim_periodo, 'DD/MM/YYYY'),
      to_char(v_per.data_inicial, 'DD/MM/YYYY')),
    '/ausencia-programada', v_per.id);
end $$;
revoke all on function public.ausencia_antecipar(uuid, date, int, text) from public;
revoke execute on function public.ausencia_antecipar(uuid, date, int, text) from anon;
grant execute on function public.ausencia_antecipar(uuid, date, int, text) to authenticated;

-- ---- 4. Pedido do colaborador: a checagem da data inicial passa pela regra --
-- Igual à versão em produção, trocando só o "if p_inicio < v_per.data_inicial".
create or replace function public.ausencia_salvar(
  p_id uuid, p_periodo uuid, p_inicio date, p_fim date,
  p_observacao text default null::text, p_enviar boolean default true
)
returns table(id uuid, numero bigint, fora_do_prazo boolean)
language plpgsql security definer set search_path to '' as $function$
#variable_conflict use_column
declare
  v_me     uuid := app_private.my_colaborador_id();
  v_per    public.ausencia_periodos;
  v_atual  public.ausencia_solicitacoes;
  v_dias   int;
  v_saldo  int;
  v_fora   boolean;
  v_id     uuid;
begin
  if v_me is null then
    raise exception 'Seu usuário não está vinculado a um colaborador.';
  end if;
  if p_inicio is null or p_fim is null then
    raise exception 'Informe a data de início e a data fim.';
  end if;
  if p_fim < p_inicio then
    raise exception 'A data fim não pode ser anterior à data de início.';
  end if;

  select * into v_per from public.ausencia_periodos p where p.id = p_periodo;
  if v_per.id is null or v_per.colaborador_id <> v_me then
    raise exception 'Período de referência inválido.';
  end if;

  if p_id is not null then
    select * into v_atual from public.ausencia_solicitacoes s where s.id = p_id for update;
    if v_atual.id is null or v_atual.colaborador_id <> v_me then
      raise exception 'Solicitação não encontrada.';
    end if;
    if v_atual.status <> 'rascunho' then
      raise exception 'Só é possível editar uma solicitação em rascunho.';
    end if;
  end if;

  v_dias := p_fim - p_inicio + 1;
  v_fora := p_fim > v_per.data_limite;

  if p_enviar then
    if p_inicio < current_date then
      raise exception 'A data de início não pode estar no passado.';
    end if;
    perform 1 from public.ausencia_periodos p where p.id = v_per.id for update;
    -- Data inicial, ou a antecipação liberada pelo RH.
    perform app_private.ausencia_checar_inicio(v_per.id, p_inicio, v_dias, p_id);
    v_saldo := app_private.ausencia_saldo(v_per.id, p_id);
    if v_dias > v_saldo then
      raise exception 'Saldo insuficiente: o período tem % dia(s) disponível(is) e o pedido usa %.', greatest(v_saldo, 0), v_dias;
    end if;
    if exists (
      select 1 from public.ausencia_solicitacoes s
      where s.colaborador_id = v_me
        and s.status in ('pendente', 'aprovada')
        and s.id is distinct from p_id
        and s.data_inicio <= p_fim and s.data_fim >= p_inicio
    ) then
      raise exception 'Já existe uma ausência pendente ou aprovada que se sobrepõe a essas datas.';
    end if;
  end if;

  if p_id is null then
    insert into public.ausencia_solicitacoes as s
      (colaborador_id, periodo_id, data_inicio, data_fim, observacao, status,
       fora_do_prazo, aprovador_id, enviado_em)
    values
      (v_me, v_per.id, p_inicio, p_fim, nullif(trim(p_observacao), ''),
       case when p_enviar then 'pendente' else 'rascunho' end,
       v_fora,
       case when p_enviar then app_private.ausencia_aprovador_de(v_me) end,
       case when p_enviar then now() end)
    returning s.id into v_id;
  else
    update public.ausencia_solicitacoes s
       set periodo_id    = v_per.id,
           data_inicio   = p_inicio,
           data_fim      = p_fim,
           observacao    = nullif(trim(p_observacao), ''),
           fora_do_prazo = v_fora,
           status        = case when p_enviar then 'pendente' else 'rascunho' end,
           aprovador_id  = case when p_enviar then app_private.ausencia_aprovador_de(v_me) end,
           enviado_em    = case when p_enviar then now() end
     where s.id = p_id;
    v_id := p_id;
  end if;

  return query
    select s.id, s.numero, s.fora_do_prazo from public.ausencia_solicitacoes s where s.id = v_id;
end $function$;

-- ---- 5. Edição de lançamento pelo RH: mesma regra ---------------------------
-- Igual à versão em produção (supabase_migration_ausencia_editar_lancamento.sql),
-- trocando só a checagem da data inicial.
create or replace function public.ausencia_editar_lancamento(p_id uuid, p_inicio date, p_fim date, p_motivo text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_me    uuid := app_private.my_colaborador_id();
  v_sol   public.ausencia_solicitacoes;
  v_per   public.ausencia_periodos;
  v_dias  int;
  v_saldo int;
  v_texto text;
begin
  if not app_private.is_ausencia_rh() then
    raise exception 'Apenas o RH edita um lançamento aprovado.'
      using errcode = 'insufficient_privilege';
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Informe o motivo da alteração.';
  end if;
  if p_inicio is null or p_fim is null then
    raise exception 'Informe a data de início e a data fim.';
  end if;
  if p_fim < p_inicio then
    raise exception 'A data fim não pode ser anterior à data de início.';
  end if;

  select * into v_sol from public.ausencia_solicitacoes s where s.id = p_id for update;
  if v_sol.id is null then
    raise exception 'Lançamento não encontrado.';
  end if;
  if v_sol.status <> 'aprovada' then
    raise exception 'Só um lançamento aprovado pode ser editado aqui.';
  end if;
  if p_inicio = v_sol.data_inicio and p_fim = v_sol.data_fim then
    return;
  end if;

  select * into v_per from public.ausencia_periodos p where p.id = v_sol.periodo_id for update;

  v_dias := p_fim - p_inicio + 1;

  -- Início mudou: vale a regra inteira (data inicial ou antecipação). Início
  -- igual: o lançamento antigo continua valendo como foi lançado, mas um que
  -- usa a antecipação não pode crescer além dela.
  if p_inicio <> v_sol.data_inicio
     or (p_inicio < v_per.data_inicial and v_per.antecipado_a_partir is not null and v_dias > v_sol.dias) then
    perform app_private.ausencia_checar_inicio(v_per.id, p_inicio, v_dias, v_sol.id);
  end if;

  if v_dias > v_sol.dias then
    v_saldo := app_private.ausencia_saldo(v_per.id, v_sol.id);
    if v_dias > v_saldo then
      raise exception 'Saldo insuficiente: o período tem % dia(s) disponível(is) e o lançamento passaria a usar %.',
        greatest(v_saldo, 0), v_dias;
    end if;
  end if;

  if exists (
    select 1 from public.ausencia_solicitacoes s
    where s.colaborador_id = v_sol.colaborador_id
      and s.status in ('pendente', 'aprovada')
      and s.id <> v_sol.id
      and s.data_inicio <= p_fim and s.data_fim >= p_inicio
  ) then
    raise exception 'Já existe outra ausência pendente ou aprovada desta pessoa nessas datas.';
  end if;

  update public.ausencia_solicitacoes s
     set data_inicio         = p_inicio,
         data_fim            = p_fim,
         fora_do_prazo       = p_fim > v_per.data_limite,
         dias_antes_correcao = coalesce(s.dias_antes_correcao, s.dias),
         corrigido_em        = now(),
         corrigido_por       = v_me,
         motivo_correcao     = trim(p_motivo),
         alerta_inicio_em    = case when p_inicio = s.data_inicio then s.alerta_inicio_em end
   where s.id = p_id;

  v_texto := format('Agora: %s a %s (%s dia(s)). Antes: %s a %s. Motivo: %s',
    to_char(p_inicio, 'DD/MM/YYYY'), to_char(p_fim, 'DD/MM/YYYY'), v_dias,
    to_char(v_sol.data_inicio, 'DD/MM/YYYY'), to_char(v_sol.data_fim, 'DD/MM/YYYY'), trim(p_motivo));
  perform app_private.notificar(v_sol.colaborador_id, 'dp', 'andamento',
    format('Ausência programada #%s alterada pelo RH', v_sol.numero), v_texto,
    '/ausencia-programada', v_sol.id);
end $function$;

-- ---- 6. Lista de períodos: ativo e antecipação ------------------------------
-- Ganha colunas no fim, então precisa de drop.
drop function if exists public.ausencia_periodos_listar(text);

create function public.ausencia_periodos_listar(p_escopo text default 'meus'::text)
returns table(
  id uuid, colaborador_id uuid, colaborador_nome text, colaborador_funcao text, colaborador_formato text,
  superior_nome text, inicio_periodo date, fim_periodo date, data_inicial date, data_limite date,
  dias_direito integer, dias_ajuste integer, ajuste_motivo text, observacao text, origem text,
  dias_tirados integer, dias_agendados integer, dias_pendentes integer, saldo integer, dias_adicionais integer,
  colaborador_ativo boolean, antecipado_a_partir date, dias_antecipados integer, antecipacao_motivo text,
  dias_antecipados_usados integer
)
language sql stable security definer set search_path to '' as $function$
  with me as (select app_private.my_colaborador_id() as id)
  select p.id, p.colaborador_id, c.nome, c.funcao, c.formato, sup.nome,
         p.inicio_periodo, p.fim_periodo, p.data_inicial, p.data_limite,
         p.dias_direito, p.dias_ajuste, p.ajuste_motivo, p.observacao, p.origem,
         coalesce(u.tirados, 0), coalesce(u.agendados, 0), coalesce(u.pendentes, 0),
         p.dias_direito + p.dias_ajuste + ad.dias
           - coalesce(u.tirados, 0) - coalesce(u.agendados, 0) - coalesce(u.pendentes, 0),
         ad.dias,
         c.ativo is distinct from false,
         p.antecipado_a_partir, p.dias_antecipados, p.antecipacao_motivo,
         case when p.antecipado_a_partir is not null
              then app_private.ausencia_antecipados_usados(p.id) else 0 end
  from public.ausencia_periodos p
  join public.colaboradores c on c.id = p.colaborador_id
  left join public.colaboradores sup on sup.id = c.superior_id
  left join lateral (
    select
      sum(s.dias) filter (where s.status = 'aprovada' and s.data_fim < current_date)::int  as tirados,
      sum(s.dias) filter (where s.status = 'aprovada' and s.data_fim >= current_date)::int as agendados,
      sum(s.dias) filter (where s.status = 'pendente')::int                                as pendentes
    from public.ausencia_solicitacoes s
    where s.periodo_id = p.id
  ) u on true
  cross join lateral (select app_private.ausencia_adicionais_do_periodo(p.id) as dias) ad
  cross join me
  where (p_escopo = 'meus' or c.ausencia_fora_do_controle is not true)
    and case p_escopo
          when 'meus'   then p.colaborador_id = me.id
          when 'equipe' then p.colaborador_id in (select app_private.descendentes(me.id))
          when 'todos'  then app_private.is_ausencia_leitor()
          else false
        end
  order by c.nome, p.inicio_periodo desc
$function$;
revoke all on function public.ausencia_periodos_listar(text) from public;
revoke execute on function public.ausencia_periodos_listar(text) from anon;
grant execute on function public.ausencia_periodos_listar(text) to authenticated;

notify pgrst, 'reload schema';

-- Conferência:
--   select colaborador_nome, colaborador_ativo from public.ausencia_periodos_listar('todos')
--    where not colaborador_ativo;                                   -- os desligados (como RH)
--   select proname from pg_proc where proname in ('ausencia_antecipar', 'ausencia_checar_inicio');
