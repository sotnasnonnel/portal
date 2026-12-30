-- Migration: chat dentro do módulo Mensagens (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Traz o PHD Msg (projeto à parte, com entrada por CPF) para o portal. As
-- tabelas e funções msg_* já existem no banco desde 17/12/2026, com as
-- conversas; aqui entra só a porta para quem está logado no portal.
--
-- As funções msg_* recebem a pessoa em p_eu e por isso continuam fechadas para
-- todo mundo. As mensageiro_* tiram a pessoa da sessão e chamam aquelas.
--
-- Ao vivo: canal particular msg:<colaborador_id>, que só a própria pessoa ouve
-- (policy em realtime.messages). O Supabase guarda o que passou pelo canal por
-- alguns dias, inclusive o texto de uma mensagem apagada depois.
--
-- APLICAR ANTES DO FRONT. Idempotente e não apaga nada. O site antigo segue
-- funcionando; desligá-lo é supabase_migration_mensageiro_sem_cpf.sql.
-- ============================================================================
begin;
set local lock_timeout = '5s';

-- O caminho vai junto: agora é o navegador que pede o link do arquivo, e a
-- policy do storage confere se a pessoa participa da conversa.
create or replace function public.msg_json(m public.msg_mensagens) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'conversa_id', m.conversa_id, 'autor_id', m.autor_id,
    'tipo', m.tipo, 'texto', m.texto, 'criada_em', m.criada_em, 'apagada', m.apagada_em is not null,
    'anexo', m.anexo, 'resumo', public.msg_resumo(m),
    'resposta', (select jsonb_build_object('id', r.id, 'autor_id', r.autor_id, 'resumo', public.msg_resumo(r))
                   from public.msg_mensagens r where r.id = m.resposta_a))
$$;

create or replace function app_private.msg_avisar(p_para uuid[], p_evento text, p_dados jsonb)
returns void language sql security definer set search_path = '' as $$
  select realtime.send(p_dados, p_evento, 'msg:' || x::text, true) from unnest(p_para) x
$$;
revoke all on function app_private.msg_avisar(uuid[], text, jsonb) from public, anon, authenticated;

-- Texto, e não uuid: o valor vem do nome do arquivo, que pode ser qualquer coisa.
create or replace function app_private.msg_participa(p_conversa text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.msg_ativo(app_private.feed_eu()) and exists (
    select 1 from public.msg_participantes p
     where p.conversa_id::text = p_conversa and p.colaborador_id = app_private.feed_eu())
$$;
revoke all on function app_private.msg_participa(text) from public, anon;
grant execute on function app_private.msg_participa(text) to authenticated;

-- ---------------------------------------------------------------- leitura ----
create or replace function public.mensageiro_inicio() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.msg_inicio(app_private.feed_eu())
$$;

create or replace function public.mensageiro_conversas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.msg_minhas_conversas(app_private.feed_eu()) x
$$;

create or replace function public.mensageiro_ler(p_conversa uuid, p_antes bigint default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.msg_carregar(app_private.feed_eu(), p_conversa, p_antes)
$$;

-- ---------------------------------------------------------------- escrita ----
create or replace function public.mensageiro_pulso(p_saiu boolean default false) returns jsonb
language sql security definer set search_path = '' as $$
  select public.msg_pulso(app_private.feed_eu(), p_saiu)
$$;

create or replace function public.mensageiro_perfil(p_situacao text, p_frase text, p_cor text) returns jsonb
language sql security definer set search_path = '' as $$
  select public.msg_salvar_perfil(app_private.feed_eu(), p_situacao, p_frase, p_cor)
$$;

create or replace function public.mensageiro_direta(p_colega uuid) returns uuid
language sql security definer set search_path = '' as $$
  select public.msg_abrir_direta(app_private.feed_eu(), p_colega)
$$;

create or replace function public.mensageiro_grupo(p_nome text, p_membros uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.msg_criar_grupo(app_private.feed_eu(), p_nome, p_membros);
begin
  perform app_private.msg_avisar(array(select jsonb_array_elements_text(v -> 'para')::uuid), 'lista', '{}');
  return (v ->> 'id')::uuid;
end $$;

create or replace function public.mensageiro_enviar(p_conversa uuid, p_texto text default '', p_tipo text default 'texto',
  p_resposta bigint default null, p_caminho text default null, p_nome text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  -- O nome mostrado tem de ser do mesmo tipo do arquivo: um .zip não pode se passar por .pdf.
  if p_caminho is not null and lower(substring(p_nome from '\.([^.]+)$')) is distinct from substring(p_caminho from '\.([^.]+)$') then
    raise exception 'arquivo invalido' using errcode = '22023';
  end if;
  v := public.msg_enviar(app_private.feed_eu(), p_conversa, p_texto, p_tipo, p_resposta, p_caminho, p_nome);
  perform app_private.msg_avisar(array(select jsonb_array_elements_text(v -> 'para')::uuid), 'mensagem', v -> 'mensagem');
  return v -> 'mensagem';
end $$;

-- O arquivo, quem apaga é a tela, pelo storage: apagar a linha aqui deixaria o conteúdo guardado.
create or replace function public.mensageiro_apagar(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.msg_apagar(app_private.feed_eu(), p_id);
begin
  perform app_private.msg_avisar(array(select jsonb_array_elements_text(v -> 'para')::uuid), 'apagada',
    jsonb_build_object('conversa', v -> 'conversa', 'id', p_id));
end $$;

create or replace function public.mensageiro_lida(p_conversa uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := app_private.feed_eu();
  v jsonb := public.msg_marcar_lida(v_eu, p_conversa);
begin
  perform app_private.msg_avisar(array(select jsonb_array_elements_text(v -> 'para')::uuid), 'lida',
    jsonb_build_object('conversa', p_conversa, 'quem', v_eu, 'lida_em', v -> 'lida_em'));
end $$;

create or replace function public.mensageiro_digitando(p_conversa uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := app_private.feed_eu();
begin
  perform app_private.msg_avisar(public.msg_digitando(v_eu, p_conversa), 'digitando',
    jsonb_build_object('conversa', p_conversa, 'quem', v_eu));
end $$;

do $$
declare f regprocedure;
begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname like 'mensageiro\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- ao vivo ----
drop policy if exists msg_ouvir_o_proprio_canal on realtime.messages;
create policy msg_ouvir_o_proprio_canal on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'msg:' || (select app_private.feed_eu())::text);

-- --------------------------------------------------------------- arquivos ----
-- Caminho: <conversa>/<quem enviou>/<uuid>.<extensão>. As extensões e os tipos
-- são os de src/pages/Mensagens/chat/anexos.ts: mudou aqui, muda lá.
update storage.buckets set allowed_mime_types = array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/zip',
  'application/octet-stream', 'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
] where id = 'msg-anexos';

drop policy if exists msg_anexos_insert on storage.objects;
create policy msg_anexos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'msg-anexos'
    and name ~ '^[^/]+/[^/]+/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|pdf|txt|csv|zip|dwg|doc|xls|ppt|docx|xlsx|pptx)$'
    and split_part(name, '/', 2) = app_private.feed_eu()::text
    and app_private.msg_participa(split_part(name, '/', 1)));

-- Só arquivo de mensagem que ainda existe: apagar a mensagem corta o acesso na
-- hora, mesmo que a remoção do arquivo falhe. Quem enviou vê os próprios.
create or replace function app_private.msg_anexo_visivel(p_caminho text)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.msg_participa(split_part(p_caminho, '/', 1)) and exists (
    select 1 from public.msg_mensagens m
     where m.conversa_id::text = split_part(p_caminho, '/', 1)
       and m.apagada_em is null and m.anexo ->> 'caminho' = p_caminho)
$$;
revoke all on function app_private.msg_anexo_visivel(text) from public, anon;
grant execute on function app_private.msg_anexo_visivel(text) to authenticated;

drop policy if exists msg_anexos_select on storage.objects;
create policy msg_anexos_select on storage.objects for select to authenticated
  using (bucket_id = 'msg-anexos'
    and (split_part(name, '/', 2) = app_private.feed_eu()::text or app_private.msg_anexo_visivel(name)));

drop policy if exists msg_anexos_delete on storage.objects;
create policy msg_anexos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'msg-anexos' and split_part(name, '/', 2) = app_private.feed_eu()::text);

commit;

notify pgrst, 'reload schema';
