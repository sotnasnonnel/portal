-- Migration: RH edita um lançamento APROVADO + aviso de início em 30 dias
-- (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do Maicon (30/11/2026):
--   1. "Tem como colocar para eu editar o campo dos que foram aprovados a
--      acontecer? No caso do Daniel, ele não tirou dia 13/11, então vou ter
--      que editar e voltar os 7 dias para saldo."
--   2. "Alerta por e-mail para colaborador, gestor e todos do RH informando
--      que está próximo a data da ausência (1 mês de antecedência)."
--
-- 1) EDITAR LANÇAMENTO
-- Já existiam duas saídas, mas nenhuma servia ao caso:
--   * ausencia_cancelar — zera o lançamento (o RH já podia, mas só pelo
--     "Corrigir dias tirados", que só lista o que JÁ terminou);
--   * ausencia_corrigir_dias — encurta a partir do MESMO início. Não troca a
--     data: quem remarcou a ausência continuava com a data errada.
-- ausencia_editar_lancamento troca início e fim. O saldo se recalcula sozinho
-- (é derivado dos lançamentos), então "voltar os dias para o saldo" é
-- consequência: encurtar devolve a diferença, cancelar devolve tudo.
-- Mesmas travas do pedido normal: saldo do período, sobreposição com outro
-- lançamento da pessoa e a data inicial do período. A correção fica no próprio
-- lançamento (dias_antes_correcao, corrigido_em/por, motivo_correcao — colunas
-- de supabase_migration_ausencia_corrigir_tirados.sql) e o colaborador recebe
-- o aviso no sino.
--
-- 2) AVISO DE INÍCIO
-- `alerta_inicio_em` carimba o e-mail de "sua ausência começa em breve"
-- (edge function notify-ausencia-inicio, agendada por
-- supabase_cron_ausencia_inicio.sql). Um e-mail por lançamento; se o RH mudar
-- a data de início, o carimbo é limpo e o aviso sai de novo para a data nova.
--
-- ORDEM: este arquivo, depois o deploy do front (o botão chama a função nova)
-- e da edge function, e por último o agendamento. Aplicar este antes não
-- quebra nada: a função é nova e a coluna é opcional.
--
-- Para derrubar:
--     drop function if exists public.ausencia_editar_lancamento(uuid, date, date, text);
--     alter table public.ausencia_solicitacoes drop column alerta_inicio_em;
-- ============================================================================

alter table public.ausencia_solicitacoes
  add column if not exists alerta_inicio_em timestamptz;

comment on column public.ausencia_solicitacoes.alerta_inicio_em is
  'Quando saiu o e-mail de "a ausência começa em até 30 dias" (notify-ausencia-inicio). Limpo quando o RH muda a data de início.';

create or replace function public.ausencia_editar_lancamento(
  p_id uuid,
  p_inicio date,
  p_fim date,
  p_motivo text
)
returns void language plpgsql security definer set search_path = '' as $$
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

  -- Trava o período: a edição e um pedido novo da pessoa não gastam o mesmo
  -- saldo ao mesmo tempo.
  select * into v_per from public.ausencia_periodos p where p.id = v_sol.periodo_id for update;

  -- Só barra quando o início MUDOU: há lançamentos importados da planilha que
  -- começam antes da data inicial (saldo residual de quem mudou de
  -- modalidade), e encurtar um deles não pode virar erro.
  if p_inicio <> v_sol.data_inicio and p_inicio < v_per.data_inicial then
    raise exception 'Este período só pode ser usado a partir de %.', to_char(v_per.data_inicial, 'DD/MM/YYYY');
  end if;

  v_dias := p_fim - p_inicio + 1;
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
         -- Data de início nova = aviso novo de "começa em breve".
         alerta_inicio_em    = case when p_inicio = s.data_inicio then s.alerta_inicio_em end
   where s.id = p_id;

  -- O gatilho do sino só olha mudança de STATUS; a troca de data é avisada
  -- aqui, para o colaborador não descobrir pela tela.
  v_texto := format('Agora: %s a %s (%s dia(s)). Antes: %s a %s. Motivo: %s',
    to_char(p_inicio, 'DD/MM/YYYY'), to_char(p_fim, 'DD/MM/YYYY'), v_dias,
    to_char(v_sol.data_inicio, 'DD/MM/YYYY'), to_char(v_sol.data_fim, 'DD/MM/YYYY'), trim(p_motivo));
  perform app_private.notificar(v_sol.colaborador_id, 'dp', 'andamento',
    format('Ausência programada #%s alterada pelo RH', v_sol.numero), v_texto,
    '/ausencia-programada', v_sol.id);
end $$;
revoke all on function public.ausencia_editar_lancamento(uuid, date, date, text) from public;
revoke execute on function public.ausencia_editar_lancamento(uuid, date, date, text) from anon;
grant execute on function public.ausencia_editar_lancamento(uuid, date, date, text) to authenticated;

notify pgrst, 'reload schema';
