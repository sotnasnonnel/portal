-- Mensagens de reconhecimento ("PHD Engenharia, o resultado é você!")
-- ---------------------------------------------------------------------------
-- Pedido de 01/12/2026. Substitui uma página de outro sistema em que a pessoa
-- achava a sua mensagem por nome + CPF e escrevia o próprio nome à mão. No
-- portal todo mundo está logado, então:
--   - quem manda é sempre quem está logado (a mensagem é sempre assinada,
--     decisão do usuário: nada de anônimo);
--   - quem recebe lê na hora, na própria caixa, e ganha aviso no sino.
--
-- Privacidade: só quem mandou e quem recebeu leem a mensagem. Não existe
-- leitura "de todos", nem para o RH.
--
-- Escrita só por RPC (security definer). A tabela não tem policy de INSERT,
-- UPDATE nem DELETE: assim ninguém grava mensagem em nome de outro, nem marca
-- como lida a mensagem dos outros.
--
-- Pode ir ANTES do front (a tela nova só existe depois do deploy) e pode ser
-- rodado de novo: tudo é create if not exists / create or replace.
--
-- Piloto: a tela só aparece para Lennon e Marcus (src/config/mensagens.js).
-- O banco não repete essa trava; é lançamento controlado, não sigilo.

-- ---------------------------------------------------------------------------
-- 1. Tabela
-- ---------------------------------------------------------------------------
create table if not exists public.mensagens_reconhecimento (
  id             uuid primary key default gen_random_uuid(),
  de_id          uuid not null references public.colaboradores(id) on delete cascade,
  para_id        uuid not null references public.colaboradores(id) on delete cascade,
  -- Opcional. A mesma lista de TIPOS_MENSAGEM em src/config/mensagens.js.
  tipo           text check (tipo in ('agradecimento', 'reconhecimento', 'parabens', 'incentivo')),
  texto          text not null check (char_length(btrim(texto)) between 1 and 1000),
  criado_em      timestamptz not null default now(),
  lida_em        timestamptz,
  agradecida_em  timestamptz,
  constraint mensagens_nao_para_si check (de_id <> para_id)
);

create index if not exists mensagens_para_idx on public.mensagens_reconhecimento (para_id, criado_em desc);
create index if not exists mensagens_de_idx on public.mensagens_reconhecimento (de_id, criado_em desc);

alter table public.mensagens_reconhecimento enable row level security;

-- Leitura: só as duas pontas. É o que o Realtime usa para decidir quem recebe
-- o evento de mensagem nova.
drop policy if exists mensagens_select on public.mensagens_reconhecimento;
create policy mensagens_select on public.mensagens_reconhecimento
  for select to authenticated
  using (de_id = app_private.my_colaborador_id() or para_id = app_private.my_colaborador_id());

revoke all on public.mensagens_reconhecimento from anon;

-- ---------------------------------------------------------------------------
-- 2. RPCs
-- ---------------------------------------------------------------------------

/** Manda uma mensagem. Devolve o id. Avisa quem recebe no sino. */
create or replace function public.mensagens_enviar(p_para uuid, p_tipo text, p_texto text)
 returns uuid language plpgsql security definer set search_path to ''
as $$
declare
  v_eu    uuid := app_private.feed_eu();   -- colaborador ativo do login
  v_texto text := btrim(coalesce(p_texto, ''));
  v_tipo  text := nullif(btrim(coalesce(p_tipo, '')), '');
  v_nome  text;
  v_id    uuid;
begin
  if v_eu is null then
    raise exception 'Só colaboradores ativos mandam mensagens.' using errcode = 'insufficient_privilege';
  end if;
  if p_para is null then
    raise exception 'Escolha para quem vai a mensagem.';
  end if;
  if p_para = v_eu then
    raise exception 'A mensagem é para outra pessoa.';
  end if;
  if not exists (select 1 from public.colaboradores c
                  where c.id = p_para and c.ativo is distinct from false and c.auth_id is not null) then
    raise exception 'Essa pessoa não está ativa no portal.';
  end if;
  if v_tipo is not null and v_tipo not in ('agradecimento', 'reconhecimento', 'parabens', 'incentivo') then
    raise exception 'Tipo de mensagem inválido.';
  end if;
  if char_length(v_texto) = 0 then
    raise exception 'Escreva a mensagem.';
  end if;
  if char_length(v_texto) > 1000 then
    raise exception 'A mensagem passa de 1000 caracteres.';
  end if;
  -- Freio contra envio em massa por script: 60 mensagens por dia é muito mais
  -- do que alguém escreve à mão.
  if (select count(*) from public.mensagens_reconhecimento m
       where m.de_id = v_eu and m.criado_em > now() - interval '24 hours') >= 60 then
    raise exception 'Você mandou muitas mensagens hoje. Tente de novo amanhã.';
  end if;

  insert into public.mensagens_reconhecimento (de_id, para_id, tipo, texto)
  values (v_eu, p_para, v_tipo, v_texto)
  returning id into v_id;

  select split_part(initcap(lower(c.nome)), ' ', 1) into v_nome from public.colaboradores c where c.id = v_eu;
  perform app_private.notificar(p_para, 'mensagens', 'mensagem',
    coalesce(v_nome, 'Um colega') || ' mandou uma mensagem para você',
    left(v_texto, 140), '/mensagens?msg=' || v_id::text, v_id);
  return v_id;
end $$;

/**
 * As minhas mensagens (recebidas e enviadas), com o nome e a função da outra
 * ponta: a tela não lê colaboradores direto, a RLS de lá não deixa.
 */
create or replace function public.mensagens_listar()
 returns table (
   id uuid, recebida boolean,
   pessoa_id uuid, pessoa_nome text, pessoa_funcao text,
   tipo text, texto text, criado_em timestamptz, lida_em timestamptz, agradecida_em timestamptz
 )
 language plpgsql stable security definer set search_path to ''
as $$
declare v_eu uuid := app_private.my_colaborador_id();
begin
  if v_eu is null then return; end if;
  return query
  select m.id, m.para_id = v_eu,
         c.id, c.nome, c.funcao,
         m.tipo, m.texto, m.criado_em, m.lida_em, m.agradecida_em
    from public.mensagens_reconhecimento m
    join public.colaboradores c on c.id = case when m.para_id = v_eu then m.de_id else m.para_id end
   where m.para_id = v_eu or m.de_id = v_eu
   order by m.criado_em desc
   limit 500;
end $$;

/**
 * Para quem dá para mandar: colaboradores ativos com login. O e-mail vem
 * porque a tela usa para a trava do piloto (só manda para quem está nele).
 */
create or replace function public.mensagens_diretorio()
 returns table (id uuid, nome text, funcao text, email text)
 language plpgsql stable security definer set search_path to ''
as $$
begin
  if app_private.feed_eu() is null then
    raise exception 'Só colaboradores ativos usam as mensagens.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.id, c.nome, c.funcao, lower(c.email) from public.colaboradores c
   where c.ativo is distinct from false and c.auth_id is not null
   order by c.nome;
end $$;

/** Quantas recebidas ainda não lidas (contador do card da Home). */
create or replace function public.mensagens_nao_lidas()
 returns int language sql stable security definer set search_path to ''
as $$
  select count(*)::int from public.mensagens_reconhecimento m
   where m.para_id = app_private.my_colaborador_id() and m.lida_em is null
$$;

/**
 * Marca como lidas as recebidas (todas, ou só as dos ids). Dá baixa junto no
 * aviso do sino de cada uma: ler a mensagem na página já é ver o aviso.
 */
create or replace function public.mensagens_marcar_lidas(p_ids uuid[] default null)
 returns void language plpgsql security definer set search_path to ''
as $$
declare v_eu uuid := app_private.my_colaborador_id();
begin
  if v_eu is null then return; end if;
  with lidas as (
    update public.mensagens_reconhecimento m
       set lida_em = now()
     where m.para_id = v_eu and m.lida_em is null
       and (p_ids is null or m.id = any(p_ids))
    returning m.id
  )
  update public.notificacoes n
     set lida_em = now()
   where n.destinatario_id = v_eu and n.modulo = 'mensagens' and n.lida_em is null
     and n.referencia_id in (select l.id from lidas l);
end $$;

/** Quem recebeu agradece (uma vez). Avisa quem mandou. */
create or replace function public.mensagens_agradecer(p_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $$
declare
  v_eu   uuid := app_private.feed_eu();
  v_de   uuid;
  v_nome text;
begin
  if v_eu is null then
    raise exception 'Só colaboradores ativos usam as mensagens.' using errcode = 'insufficient_privilege';
  end if;
  update public.mensagens_reconhecimento m
     set agradecida_em = now(), lida_em = coalesce(m.lida_em, now())
   where m.id = p_id and m.para_id = v_eu and m.agradecida_em is null
  returning m.de_id into v_de;
  if v_de is null then return; end if;   -- já agradecida, ou não é minha

  select split_part(initcap(lower(c.nome)), ' ', 1) into v_nome from public.colaboradores c where c.id = v_eu;
  perform app_private.notificar(v_de, 'mensagens', 'agradeceu',
    coalesce(v_nome, 'Um colega') || ' agradeceu a sua mensagem',
    null, '/mensagens?aba=enviadas&msg=' || p_id::text, p_id);
end $$;

/**
 * Quem mandou apaga, mas só enquanto ninguém leu: serve para desfazer engano,
 * não para sumir com o que a outra pessoa já viu. Leva junto o aviso do sino.
 */
create or replace function public.mensagens_apagar(p_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $$
declare
  v_eu   uuid := app_private.my_colaborador_id();
  v_para uuid;
begin
  delete from public.mensagens_reconhecimento m
   where m.id = p_id and m.de_id = v_eu and m.lida_em is null
  returning m.para_id into v_para;
  if v_para is null then
    raise exception 'A mensagem já foi lida e não pode mais ser apagada.';
  end if;
  delete from public.notificacoes n
   where n.destinatario_id = v_para and n.modulo = 'mensagens' and n.referencia_id = p_id;
end $$;

revoke all on function
  public.mensagens_enviar(uuid, text, text), public.mensagens_listar(), public.mensagens_diretorio(), public.mensagens_nao_lidas(),
  public.mensagens_marcar_lidas(uuid[]), public.mensagens_agradecer(uuid), public.mensagens_apagar(uuid)
  from public, anon;
grant execute on function
  public.mensagens_enviar(uuid, text, text), public.mensagens_listar(), public.mensagens_diretorio(), public.mensagens_nao_lidas(),
  public.mensagens_marcar_lidas(uuid[]), public.mensagens_agradecer(uuid), public.mensagens_apagar(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Realtime: a caixa de entrada atualiza sozinha quando chega mensagem.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public'
                    and tablename = 'mensagens_reconhecimento') then
    alter publication supabase_realtime add table public.mensagens_reconhecimento;
  end if;
end $$;
