-- Migration: programas_awards_trocar_video (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- PHD Awards: troca do vídeo de um projeto depois das inscrições (pedido do
-- usuário em 07/12, com a votação aberta: um inscrito pediu para trocar o
-- vídeo, e a trava de fase não deixa o autor editar mais nada).
--   - quem cadastrou troca o vídeo dos próprios projetos nas inscrições e na
--     votação (encerrada a votação, não troca mais);
--   - quem avalia troca o de qualquer projeto, em qualquer fase.
--
-- Como funciona (src/modules/programas/lib/awards.js, trocarVideo):
--   1. a tela sobe o vídeo novo na pasta de QUEM CADASTROU o projeto (assim
--      awards_arquivo_publico continua liberando o vídeo para todos na votação);
--   2. awards_trocar_video grava o vídeo novo no projeto e devolve o caminho do
--      antigo;
--   3. a tela apaga o arquivo antigo do bucket. Só dá para apagar arquivo que
--      nenhum projeto usa mais (awards_arquivo_em_uso): ninguém apaga, por
--      engano, o vídeo que está valendo.
--
-- Só o VÍDEO: as respostas e a apresentação continuam travadas na votação.
-- Os votos não mudam (o voto aponta para o projeto, não para o arquivo).
--
-- PRÉ-REQUISITO: supabase_migration_programas_awards_video.sql.
-- APLICAR ANTES DO FRONT (sem isto, o botão "Trocar vídeo" dá erro de permissão).
-- Idempotente: pode rodar de novo.
-- ============================================================================

-- O caminho é o vídeo ou a apresentação de algum projeto?
create or replace function app_private.awards_arquivo_em_uso(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.programas_awards_projetos p
    where p.video ->> 'path' = p_path or p.apresentacao ->> 'path' = p_path
  )
$$;
revoke all on function app_private.awards_arquivo_em_uso(text) from public;
revoke execute on function app_private.awards_arquivo_em_uso(text) from anon;
grant execute on function app_private.awards_arquivo_em_uso(text) to authenticated;

-- Storage: quem avalia sobe em qualquer pasta, em qualquer fase; quem cadastrou
-- sobe na própria pasta nas inscrições e na votação. Soma-se (OR) às policies
-- do cadastro, que continuam iguais.
drop policy if exists programas_awards_arquivo_insert_avaliador on storage.objects;
drop policy if exists programas_awards_arquivo_insert_troca on storage.objects;
create policy programas_awards_arquivo_insert_troca on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'programas-awards'
    and (
      app_private.awards_avaliador()
      or ((storage.foldername(name))[1] = (app_private.my_colaborador_id())::text
          and app_private.awards_fase() in ('validacao', 'votacao'))
    )
  );

-- ... e apagam, nas mesmas condições, só o que nenhum projeto usa (o vídeo
-- antigo, depois da troca).
drop policy if exists programas_awards_arquivo_delete_avaliador on storage.objects;
drop policy if exists programas_awards_arquivo_delete_troca on storage.objects;
create policy programas_awards_arquivo_delete_troca on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'programas-awards'
    and not app_private.awards_arquivo_em_uso(name)
    and (
      app_private.awards_avaliador()
      or ((storage.foldername(name))[1] = (app_private.my_colaborador_id())::text
          and app_private.awards_fase() in ('validacao', 'votacao'))
    )
  );

-- Grava o vídeo novo (já enviado ao bucket) e devolve o caminho do antigo.
create or replace function public.awards_trocar_video(p_projeto uuid, p_video jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_autor  uuid;
  v_antigo text;
  v_path   text := p_video ->> 'path';
begin
  if p_video is null or jsonb_typeof(p_video) <> 'object' or coalesce(v_path, '') = ''
     or coalesce(p_video ->> 'tipo', '') not like 'video/%' then
    raise exception 'Vídeo inválido.';
  end if;

  select autor_id, video ->> 'path' into v_autor, v_antigo
  from public.programas_awards_projetos where id = p_projeto for update;
  if not found then
    raise exception 'Projeto não encontrado.';
  end if;
  if not app_private.awards_avaliador() then
    if v_autor is distinct from app_private.my_colaborador_id() then
      raise exception 'Só quem cadastrou o projeto, ou quem avalia, troca o vídeo.';
    end if;
    if app_private.awards_fase() not in ('validacao', 'votacao') then
      raise exception 'A votação foi encerrada: o vídeo não pode mais ser trocado.';
    end if;
  end if;
  if split_part(v_path, '/', 1) <> v_autor::text then
    raise exception 'O vídeo precisa estar na pasta de quem cadastrou o projeto.';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'programas-awards' and o.name = v_path) then
    raise exception 'O vídeo novo não chegou ao armazenamento. Envie de novo.';
  end if;

  update public.programas_awards_projetos
  set video = jsonb_build_object(
    'path', v_path,
    'nome', p_video ->> 'nome',
    'tipo', p_video ->> 'tipo',
    'tamanho', (p_video ->> 'tamanho')::bigint,
    'enviado_em', now()
  )
  where id = p_projeto;

  return v_antigo;
end;
$$;

revoke all on function public.awards_trocar_video(uuid, jsonb) from public;
revoke execute on function public.awards_trocar_video(uuid, jsonb) from anon;
grant execute on function public.awards_trocar_video(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
