-- ============================================================================
-- Projetos do Ano: cadastro aberto durante a votação.
--
-- A votação abriu em 05/12 com as inscrições já encerradas (04/12). Para
-- receber projeto novo sem perder os votos, quem avalia liga "Abrir cadastro"
-- em Projetos inscritos. Com a chave ligada (só na fase 'votacao'):
--   - qualquer pessoa cadastra, mesmo fora do prazo de awards_pode_inscrever();
--   - o projeto novo entra sozinho na votação (gatilho em programas_awards_projetos);
--   - editar e excluir seguem barrados: na votação os projetos não mudam
--     (trocar o vídeo continua por awards_trocar_video).
-- Qualquer mudança de fase desliga a chave.
--
-- PRÉ-REQUISITO: supabase_migration_programas_awards_cerimonia.sql e
-- supabase_migration_programas_awards_video.sql (versão viva de awards_mudar_fase).
-- Pode ir antes do front: com a chave desligada nada muda. Idempotente.
-- ============================================================================

alter table public.programas_awards_estado
  add column if not exists cadastro_aberto boolean not null default false;

-- Cadastro liberado pela chave: só vale na votação.
create or replace function app_private.awards_cadastro_na_votacao()
returns boolean language sql stable security definer set search_path = '' as $$
  select fase = 'votacao' and cadastro_aberto from public.programas_awards_estado where id = 1
$$;

create or replace function app_private.awards_pode_inscrever()
returns boolean language sql stable security definer set search_path = '' as $$
  select (timezone('America/Sao_Paulo', now()))::date between date '2026-11-16' and date '2026-12-04'
      or app_private.awards_avaliador()
      or app_private.is_programas_admin()
      or coalesce(app_private.awards_cadastro_na_votacao(), false)
$$;

drop policy if exists programas_awards_insert on public.programas_awards_projetos;
create policy programas_awards_insert on public.programas_awards_projetos
  for insert to authenticated
  with check (
    autor_id = app_private.my_colaborador_id()
    and app_private.awards_pode_inscrever()
    and (app_private.awards_fase() = 'validacao'
         or coalesce(app_private.awards_cadastro_na_votacao(), false))
    and video is not null
  );

-- Projeto cadastrado com a votação aberta entra direto nela.
create or replace function app_private.awards_projeto_na_votacao()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if app_private.awards_fase() = 'votacao' then
    insert into public.programas_awards_finalistas (projeto_id, marcado_por)
    values (new.id, new.autor_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists awards_projeto_na_votacao on public.programas_awards_projetos;
create trigger awards_projeto_na_votacao
  after insert on public.programas_awards_projetos
  for each row execute function app_private.awards_projeto_na_votacao();

create or replace function public.awards_abrir_cadastro(p_aberto boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.awards_avaliador() then
    raise exception 'Só quem avalia abre o cadastro.';
  end if;
  if p_aberto and app_private.awards_fase() <> 'votacao' then
    raise exception 'O cadastro só abre por aqui com a votação aberta.';
  end if;
  update public.programas_awards_estado set cadastro_aberto = coalesce(p_aberto, false) where id = 1;
end;
$$;

revoke all on function public.awards_abrir_cadastro(boolean) from public;
revoke execute on function public.awards_abrir_cadastro(boolean) from anon;
grant execute on function public.awards_abrir_cadastro(boolean) to authenticated;

-- Versão viva (supabase_migration_programas_awards_video.sql) + desliga a chave a cada mudança de fase.
create or replace function public.awards_mudar_fase(p_fase text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_atual text;
begin
  if not app_private.awards_avaliador() then
    raise exception 'Só quem avalia muda a fase do prêmio.';
  end if;
  select fase into v_atual from public.programas_awards_estado where id = 1 for update;

  -- "where true" nos deletes: o safeupdate das chamadas do app recusa DELETE sem WHERE.
  if (v_atual, p_fase) = ('validacao', 'votacao') then
    if not exists (select 1 from public.programas_awards_projetos) then
      raise exception 'Nenhum projeto inscrito: não há o que votar.';
    end if;
    delete from public.programas_awards_finalistas where true;
    insert into public.programas_awards_finalistas (projeto_id, marcado_por)
    select p.id, app_private.my_colaborador_id() from public.programas_awards_projetos p;
  elsif (v_atual, p_fase) = ('votacao', 'validacao') then
    if exists (select 1 from public.programas_awards_votos) then
      raise exception 'Já há votos: não dá para voltar às inscrições.';
    end if;
    delete from public.programas_awards_finalistas where true;
  elsif (v_atual, p_fase) = ('encerrada', 'votacao') then
    delete from public.programas_awards_podio where true;
  elsif (v_atual, p_fase) in (('votacao', 'encerrada'), ('revelada', 'encerrada')) then
    null;
  else
    raise exception 'Não dá para passar de % para %.', v_atual, p_fase;
  end if;

  update public.programas_awards_estado
  set fase = p_fase, mudou_em = now(), mudou_por = app_private.my_colaborador_id(), cadastro_aberto = false
  where id = 1;
end;
$$;

notify pgrst, 'reload schema';
