-- Migration: Humor do dia — alerta ao RH e "Comentário RH" (bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do RH (11/12/2026), em duas partes:
--
--   1) ALERTA POR E-MAIL quando alguém marca "Muito mal" (1) ou "Triste" (2),
--      para Lucas Ferraz, Tamiris, Ana Claudia, Maicon e Washington.
--   2) "COMENTÁRIO RH" ao lado do comentário da pessoa, para registrar a
--      tratativa — e que só o RH veja.
--
-- POR QUE TABELAS NOVAS, E NÃO COLUNAS EM humor_registros
--   A policy `humor_proprio` deixa cada pessoa ler a PRÓPRIA linha de
--   humor_registros. Uma coluna comentario_rh ali seria lida pelo próprio
--   colaborador com um select direto — o contrário do pedido. Por isso a
--   tratativa e o controle do alerta moram em tabelas com RLS ligada e SEM
--   policy nenhuma: ninguém as lê direto, só pelas funções abaixo.
--
-- QUEM É "O RH" AQUI
--   - Recebe o alerta: quem tem colaboradores.humor_alerta_rh = true (os cinco
--     do pedido, marcados no fim deste arquivo). Flag própria porque o grupo que
--     vê o humor (is_ausencia_leitor) inclui admins do portal que não pediram
--     e-mail nenhum.
--   - Lê e escreve o Comentário RH: o MESMO grupo que já vê a resposta de cada
--     pessoa (app_private.is_ausencia_leitor: RH/DP, admin do DP, super admin e
--     a flag ve_ausencia_humor). Lucas e Tamiris entram pela flag, que até aqui
--     era só de leitura; escrever a tratativa passa a valer para ela também.
--
-- O ALERTA
--   Só para resposta IDENTIFICADA (a pessoa leu que o RH vê). No máximo dois
--   e-mails por pessoa por dia: o alerta, no primeiro "Muito mal"/"Triste" do
--   dia, e — se ele saiu sem comentário e a pessoa escreve o motivo depois — um
--   segundo só com o comentário. A Home grava a carinha no clique e o
--   comentário num segundo envio; sem o segundo e-mail o motivo, que é o que o
--   RH mais precisa, quase nunca chegaria.
--   A reserva (humor_alerta_reservar) é gravada ANTES do envio: duas chamadas
--   juntas não mandam o mesmo e-mail duas vezes. Se o envio falha, a Edge
--   Function desfaz a reserva (humor_alerta_desfazer) e a próxima gravação da
--   pessoa tenta de novo. As duas funções são só da service role.
--
-- ORDEM:
--   1. este arquivo;
--   2. deploy da Edge Function: supabase functions deploy notify-humor-rh
--   3. deploy do front.
--   O front antigo continua funcionando com este banco (humor_respostas só
--   ganha colunas). O front novo sem este banco: o painel do RH quebra.
--
-- Idempotente.
-- ============================================================================

-- ---- Quem recebe o alerta -----------------------------------------------------
alter table public.colaboradores
  add column if not exists humor_alerta_rh boolean not null default false;

comment on column public.colaboradores.humor_alerta_rh is
  'Recebe por e-mail o alerta de humor "Muito mal"/"Triste" (Edge Function notify-humor-rh).';

-- ---- Comentário RH (tratativa) ------------------------------------------------
create table if not exists public.humor_tratativas (
  registro_id   uuid primary key references public.humor_registros(id) on delete cascade,
  texto         text not null check (char_length(texto) between 1 and 1000),
  autor_id      uuid references public.colaboradores(id),
  atualizado_em timestamptz not null default now()
);

comment on table public.humor_tratativas is
  'Comentário RH: a tratativa dada a uma resposta do humor. Sem policy: só pelas RPCs humor_respostas e humor_salvar_comentario_rh.';

alter table public.humor_tratativas enable row level security;
revoke all on public.humor_tratativas from anon, authenticated;

-- ---- Controle do alerta -------------------------------------------------------
create table if not exists public.humor_alertas_rh (
  registro_id    uuid primary key references public.humor_registros(id) on delete cascade,
  enviado_em     timestamptz not null default now(),
  -- O alerta (ou o e-mail de complemento) já levou um comentário?
  com_comentario boolean not null default false
);

comment on table public.humor_alertas_rh is
  'Alertas de humor já enviados ao RH, um por resposta do dia. Sem policy: só a service role mexe.';

alter table public.humor_alertas_rh enable row level security;
revoke all on public.humor_alertas_rh from anon, authenticated;

-- ---- Respostas por pessoa, agora com o Comentário RH -------------------------
-- Ganha colunas, então precisa de drop: create or replace não muda o retorno.
drop function if exists public.humor_respostas(date, date);

create function public.humor_respostas(p_de date, p_ate date)
returns table (
  dia date, colaborador_id uuid, nome text, funcao text, humor smallint, comentario text,
  registro_id uuid, comentario_rh text, comentario_rh_autor text, comentario_rh_em timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_ausencia_leitor() then
    raise exception 'Apenas o RH vê as respostas por pessoa.' using errcode = 'insufficient_privilege';
  end if;
  if p_ate - p_de > 366 then
    raise exception 'Período longo demais (máximo de um ano).';
  end if;
  return query
  select h.dia, c.id, c.nome, c.funcao, h.humor, h.comentario,
         h.id, t.texto, a.nome, t.atualizado_em
    from public.humor_registros h
    join public.colaboradores c on c.id = h.colaborador_id
    left join public.humor_tratativas t on t.registro_id = h.id
    left join public.colaboradores a on a.id = t.autor_id
   where h.identificado
     and h.dia between p_de and p_ate
   order by h.dia desc, c.nome;
end $$;
revoke all on function public.humor_respostas(date, date) from public;
revoke execute on function public.humor_respostas(date, date) from anon;
grant execute on function public.humor_respostas(date, date) to authenticated;

-- Grava (ou apaga, com texto vazio) o Comentário RH de uma resposta.
-- Só resposta identificada: a anônima nem aparece para o RH.
create or replace function public.humor_salvar_comentario_rh(p_registro uuid, p_texto text)
returns table (comentario_rh text, comentario_rh_autor text, comentario_rh_em timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := app_private.my_colaborador_id();
  v_texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  if not app_private.is_ausencia_leitor() then
    raise exception 'Apenas o RH registra a tratativa.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_texto) > 1000 then
    raise exception 'Comentário longo demais (máximo de 1000 caracteres).';
  end if;
  if not exists (select 1 from public.humor_registros h where h.id = p_registro and h.identificado) then
    raise exception 'Resposta não encontrada.';
  end if;

  if v_texto is null then
    delete from public.humor_tratativas t where t.registro_id = p_registro;
    return;
  end if;

  insert into public.humor_tratativas as t (registro_id, texto, autor_id, atualizado_em)
  values (p_registro, v_texto, v_me, now())
  on conflict (registro_id)
  do update set texto = excluded.texto, autor_id = excluded.autor_id, atualizado_em = now();

  return query
  select t.texto, a.nome, t.atualizado_em
    from public.humor_tratativas t
    left join public.colaboradores a on a.id = t.autor_id
   where t.registro_id = p_registro;
end $$;
revoke all on function public.humor_salvar_comentario_rh(uuid, text) from public;
revoke execute on function public.humor_salvar_comentario_rh(uuid, text) from anon;
grant execute on function public.humor_salvar_comentario_rh(uuid, text) to authenticated;

-- ---- Alerta: reserva e desfazer (só service role) ----------------------------
-- Devolve o que mandar, ou nenhuma linha. tipo: 'novo' | 'comentario'.
create or replace function public.humor_alerta_reservar(p_colaborador uuid)
returns table (
  tipo text, registro_id uuid, dia date, humor smallint, comentario text, nome text, funcao text
)
language plpgsql security definer set search_path = '' as $$
declare
  r      record;
  v_tipo text;
  v_ok   uuid;
begin
  select h.id, h.dia, h.humor, h.comentario, c.nome, c.funcao into r
    from public.humor_registros h
    join public.colaboradores c on c.id = h.colaborador_id
   where h.colaborador_id = p_colaborador
     and h.dia = app_private.hoje_brasil()
     and h.identificado
     and h.humor <= 2;
  if not found then return; end if;

  -- Pelo nome da constraint, e não "(registro_id)": a coluna de saída desta
  -- função tem o mesmo nome e deixaria a inferência ambígua.
  insert into public.humor_alertas_rh as a (registro_id, com_comentario)
  values (r.id, r.comentario is not null)
  on conflict on constraint humor_alertas_rh_pkey do nothing
  returning a.registro_id into v_ok;

  if v_ok is not null then
    v_tipo := 'novo';
  elsif r.comentario is not null then
    update public.humor_alertas_rh a
       set com_comentario = true
     where a.registro_id = r.id and not a.com_comentario
    returning a.registro_id into v_ok;
    if v_ok is not null then v_tipo := 'comentario'; end if;
  end if;

  if v_tipo is null then return; end if;
  return query select v_tipo, r.id, r.dia, r.humor, r.comentario, r.nome, r.funcao;
end $$;
revoke all on function public.humor_alerta_reservar(uuid) from public, anon, authenticated;
grant execute on function public.humor_alerta_reservar(uuid) to service_role;

-- O envio falhou: devolve a reserva para a próxima gravação tentar de novo.
create or replace function public.humor_alerta_desfazer(p_registro uuid, p_tipo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_tipo = 'novo' then
    delete from public.humor_alertas_rh a where a.registro_id = p_registro;
  elsif p_tipo = 'comentario' then
    update public.humor_alertas_rh a set com_comentario = false where a.registro_id = p_registro;
  end if;
end $$;
revoke all on function public.humor_alerta_desfazer(uuid, text) from public, anon, authenticated;
grant execute on function public.humor_alerta_desfazer(uuid, text) to service_role;

-- ---- Os cinco do pedido --------------------------------------------------------
update public.colaboradores set humor_alerta_rh = true
 where lower(email) in (
   'lucas.ferraz@phdengenharia.eng.br',
   'tamiris.machado@phdengenharia.eng.br',
   'anaclaudia.costa@phdengenharia.eng.br',
   'maicon.morais@phdengenharia.eng.br',
   'washington.maciel@phdengenharia.eng.br'
 );

notify pgrst, 'reload schema';

-- Conferência:
--   select nome, email from public.colaboradores where humor_alerta_rh order by nome;  -- 5 linhas
--   select * from public.humor_respostas(current_date - 7, current_date);             -- como RH
