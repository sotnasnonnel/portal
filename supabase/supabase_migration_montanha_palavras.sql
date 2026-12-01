-- Migration: montanha_palavras (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Montanha de Palavras: todo colaborador ativo manda palavras para uma
-- pergunta ("Qual palavra define a PHD pra você?"), e a montanha mostra as
-- mais repetidas no alto. A tela grande (/montanha) é só do Lennon e do
-- Marcus; a de enviar (/montanha/enviar, aberta pelo QR) é de todo logado.
--
-- ANONIMATO: ninguém lê quem mandou o quê, nem quem modera. A tabela de envios
-- não tem policy de leitura; cada pessoa só recebe as PRÓPRIAS palavras, por
-- montanha_minhas(). O que é público é a contagem, em montanha_palavras.
--
-- Uma pessoa conta uma vez por palavra (a mesma palavra de novo não sobe
-- nada), e manda no máximo montanha_estado.max_por_pessoa palavras.
-- "Inovação", "inovacao" e "INOVAÇÃO" são a mesma palavra (chave sem acento,
-- minúscula); a grafia que aparece é a que mais gente usou.
--
-- Moderação: ocultar tira a palavra da montanha para todos (quem modera
-- continua vendo, riscada). Mandar de novo uma palavra oculta não a traz de
-- volta.
--
-- Ao vivo: montanha_palavras e montanha_estado entram na publicação do
-- realtime. Toda ação de quem modera também toca montanha_estado.mudou_em,
-- para as telas recarregarem (o realtime não avisa quem deixou de enxergar
-- a linha que ficou oculta).
--
-- Quem modera está em DUAS listas: app_private.montanha_admin() (aqui) e
-- MONTANHA_ADMINS (src/config/montanha.js). Mudou uma, muda a outra.
--
-- APLICAR ANTES DO FRONT. Idempotente: pode rodar de novo (não apaga dados).
-- Usa app_private.feed_eu() (supabase_migration_feed.sql), que já está no ar.
-- ============================================================================

-- ------------------------------------------------------------ quem modera ----
create or replace function app_private.montanha_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(coalesce((select auth.jwt() ->> 'email'), '')) in (
    'lennon.santos@phdengenharia.eng.br',
    'marcus.guimaraes@phdengenharia.eng.br'
  )
$$;
revoke all on function app_private.montanha_admin() from public, anon;
grant execute on function app_private.montanha_admin() to authenticated;

-- A mesma chave que a tela usa (src/config/montanha.js, chavePalavra).
create or replace function app_private.montanha_chave(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(translate(btrim(p),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'))
$$;

-- ----------------------------------------------------------------- estado ----
create table if not exists public.montanha_estado (
  id             smallint primary key default 1 check (id = 1),
  pergunta       text not null default 'Qual palavra define a PHD pra você?'
                 check (char_length(btrim(pergunta)) between 3 and 120),
  aberta         boolean not null default true,
  max_por_pessoa smallint not null default 3 check (max_por_pessoa between 1 and 20),
  mudou_em       timestamptz not null default now()
);
insert into public.montanha_estado (id) values (1) on conflict (id) do nothing;

alter table public.montanha_estado enable row level security;
revoke all on table public.montanha_estado from anon;
drop policy if exists montanha_estado_select on public.montanha_estado;
create policy montanha_estado_select on public.montanha_estado
  for select to authenticated using (true);

-- ----------------------------------------------------------------- envios ----
-- Um por pessoa por palavra. Sem policy: só as funções abaixo leem e gravam.
create table if not exists public.montanha_envios (
  id             bigint generated always as identity primary key,
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  chave          text not null,
  palavra        text not null,
  criado_em      timestamptz not null default now(),
  unique (colaborador_id, chave)
);
create index if not exists montanha_envios_chave_idx on public.montanha_envios (chave);

alter table public.montanha_envios enable row level security;
revoke all on table public.montanha_envios from anon, authenticated;

-- ------------------------------------------------------- contagem pública ----
create table if not exists public.montanha_palavras (
  chave      text primary key,
  palavra    text not null,
  total      integer not null default 0 check (total >= 0),
  oculta     boolean not null default false,
  primeiro_em timestamptz not null default now(),
  ultimo_em  timestamptz not null default now()
);

alter table public.montanha_palavras enable row level security;
revoke all on table public.montanha_palavras from anon;
revoke insert, update, delete on table public.montanha_palavras from authenticated;
drop policy if exists montanha_palavras_select on public.montanha_palavras;
create policy montanha_palavras_select on public.montanha_palavras
  for select to authenticated
  using (total > 0 and (not oculta or app_private.montanha_admin()));

-- Recalcula a contagem e a grafia de uma palavra. Trava a linha antes de
-- contar: com dois envios da mesma palavra ao mesmo tempo, o segundo espera o
-- primeiro e conta os dois.
create or replace function app_private.montanha_recontar(p_chave text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_total integer;
  v_grafia text;
begin
  insert into public.montanha_palavras (chave, palavra, total)
  values (p_chave, p_chave, 0)
  on conflict (chave) do nothing;
  perform 1 from public.montanha_palavras where chave = p_chave for update;

  select count(*) into v_total from public.montanha_envios where chave = p_chave;
  select e.palavra into v_grafia
    from public.montanha_envios e
   where e.chave = p_chave
   group by e.palavra
   order by count(*) desc, octet_length(e.palavra) desc, min(e.criado_em)
   limit 1;

  if v_total = 0 then
    -- Some de vez; a oculta fica, para continuar oculta se voltar.
    delete from public.montanha_palavras where chave = p_chave and not oculta;
    update public.montanha_palavras set total = 0 where chave = p_chave;
  else
    update public.montanha_palavras
       set total = v_total, palavra = v_grafia, ultimo_em = now()
     where chave = p_chave;
  end if;
end;
$$;
revoke all on function app_private.montanha_recontar(text) from public, anon, authenticated;

create or replace function app_private.montanha_tocar()
returns void language sql security definer set search_path = '' as $$
  update public.montanha_estado set mudou_em = now() where id = 1
$$;
revoke all on function app_private.montanha_tocar() from public, anon, authenticated;

-- ------------------------------------------------------------- quem envia ----
-- Devolve { palavra, chave, restantes }.
create or replace function public.montanha_enviar(p_palavra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.feed_eu();
  v_estado public.montanha_estado;
  v_palavra text := btrim(coalesce(p_palavra, ''));
  v_chave text;
  v_qtd integer;
begin
  if v_eu is null then
    raise exception 'Só colaboradores ativos mandam palavras.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_estado from public.montanha_estado where id = 1;
  if not v_estado.aberta then
    raise exception 'O envio de palavras está fechado.' using errcode = 'check_violation';
  end if;
  if char_length(v_palavra) < 2 or char_length(v_palavra) > 20 then
    raise exception 'A palavra precisa ter de 2 a 20 letras.' using errcode = 'check_violation';
  end if;
  if v_palavra !~ '^[A-Za-zÀ-ÖØ-öø-ÿ]+(-[A-Za-zÀ-ÖØ-öø-ÿ]+)*$' then
    raise exception 'Mande uma palavra só, com letras (hífen vale).' using errcode = 'check_violation';
  end if;
  v_chave := app_private.montanha_chave(v_palavra);

  if exists (select 1 from public.montanha_envios where colaborador_id = v_eu and chave = v_chave) then
    raise exception 'Você já mandou essa palavra.' using errcode = 'unique_violation';
  end if;
  select count(*) into v_qtd from public.montanha_envios where colaborador_id = v_eu;
  if v_qtd >= v_estado.max_por_pessoa then
    raise exception 'Você já mandou as suas % palavras.', v_estado.max_por_pessoa using errcode = 'check_violation';
  end if;

  insert into public.montanha_envios (colaborador_id, chave, palavra)
  values (v_eu, v_chave, v_palavra)
  on conflict (colaborador_id, chave) do nothing;
  perform app_private.montanha_recontar(v_chave);

  return jsonb_build_object('palavra', v_palavra, 'chave', v_chave,
                            'restantes', greatest(v_estado.max_por_pessoa - v_qtd - 1, 0));
end;
$$;

-- As palavras de quem está logado, para a tela de enviar mostrar e deixar tirar.
create or replace function public.montanha_minhas()
returns table (chave text, palavra text, criado_em timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.chave, e.palavra, e.criado_em
    from public.montanha_envios e
   where e.colaborador_id = app_private.feed_eu()
   order by e.criado_em
$$;

create or replace function public.montanha_retirar(p_chave text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.feed_eu();
begin
  if v_eu is null then
    raise exception 'Só colaboradores ativos mandam palavras.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.montanha_envios where colaborador_id = v_eu and chave = p_chave;
  if found then perform app_private.montanha_recontar(p_chave); end if;
end;
$$;

-- ------------------------------------------------------------- quem modera ----
create or replace function public.montanha_ocultar(p_chave text, p_oculta boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.montanha_admin() then
    raise exception 'Só quem modera a montanha.' using errcode = 'insufficient_privilege';
  end if;
  update public.montanha_palavras set oculta = coalesce(p_oculta, false) where chave = p_chave;
  perform app_private.montanha_tocar();
end;
$$;

create or replace function public.montanha_configurar(p_pergunta text, p_aberta boolean, p_max_por_pessoa smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.montanha_admin() then
    raise exception 'Só quem modera a montanha.' using errcode = 'insufficient_privilege';
  end if;
  update public.montanha_estado
     set pergunta = btrim(p_pergunta),
         aberta = p_aberta,
         max_por_pessoa = p_max_por_pessoa,
         mudou_em = now()
   where id = 1;
end;
$$;

-- Apaga TODAS as palavras (começar de novo). `where true`: o authenticator
-- deste projeto carrega o safeupdate, que recusa DELETE sem WHERE mesmo
-- dentro de função security definer.
create or replace function public.montanha_zerar()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.montanha_admin() then
    raise exception 'Só quem modera a montanha.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.montanha_envios where true;
  delete from public.montanha_palavras where true;
  perform app_private.montanha_tocar();
end;
$$;

revoke all on function public.montanha_enviar(text) from public, anon;
revoke all on function public.montanha_minhas() from public, anon;
revoke all on function public.montanha_retirar(text) from public, anon;
revoke all on function public.montanha_ocultar(text, boolean) from public, anon;
revoke all on function public.montanha_configurar(text, boolean, smallint) from public, anon;
revoke all on function public.montanha_zerar() from public, anon;
grant execute on function public.montanha_enviar(text) to authenticated;
grant execute on function public.montanha_minhas() to authenticated;
grant execute on function public.montanha_retirar(text) to authenticated;
grant execute on function public.montanha_ocultar(text, boolean) to authenticated;
grant execute on function public.montanha_configurar(text, boolean, smallint) to authenticated;
grant execute on function public.montanha_zerar() to authenticated;

-- ---------------------------------------------------------------- ao vivo ----
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'montanha_palavras') then
    alter publication supabase_realtime add table public.montanha_palavras;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'montanha_estado') then
    alter publication supabase_realtime add table public.montanha_estado;
  end if;
end $$;
