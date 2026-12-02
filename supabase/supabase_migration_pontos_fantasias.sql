-- ============================================================================
-- Fantasias de Natal (Personalização)
--
-- Seis molduras "de corpo inteiro": a foto da pessoa entra no buraco do rosto
-- de um elfo, da elfa, do Grinch, do Noel, do Noel forte ou da dupla de elfos
-- (um carregando o outro, com um colega no colo). São da categoria moldura
-- (ids f-*), grátis, e só valem para quem está com o tema de Natal em uso, em
-- dezembro. Tirou o tema ou acabou o mês, a fantasia some sozinha.
--
-- O que cada um ajustou fica em pontos_fantasia: o colega da dupla e o
-- enquadramento do rosto (o do próprio e o do colega), achado sozinho pelo
-- navegador e corrigido à mão se a pessoa quiser.
--
-- Ordem: este arquivo pode ir antes do deploy, porque cria as fantasias
-- DESLIGADAS (ativo = false): o front antigo as mostraria na loja como
-- moldura sem desenho. Depois do deploy do front, rode o passo 7 (no fim).
-- ============================================================================

-- 1) Itens ---------------------------------------------------------------------
-- preco é a coluna antiga (> 0, ninguém lê mais); o que vale é custo.
insert into public.pontos_itens (id, categoria, nome, descricao, preco, custo, mes, ordem, ativo)
values
  ('f-elfo',       'moldura', 'Elfo',          'Fantasia de elfo com joinha. Só com o tema de Natal.',          1, 0, 12, 110, false),
  ('f-elfa',       'moldura', 'Elfa',          'Fantasia de elfa correndo. Só com o tema de Natal.',             1, 0, 12, 111, false),
  ('f-noel',       'moldura', 'Papai Noel',    'Roupa e gorro do Noel, com o saco de presentes. Só com o tema de Natal.', 1, 0, 12, 112, false),
  ('f-noel-forte', 'moldura', 'Noel marombeiro', 'O Noel levantando peso. Só com o tema de Natal.',             1, 0, 12, 113, false),
  ('f-grinch',     'moldura', 'Grinch',        'Gorro, cabelo verde e a pança. Só com o tema de Natal.',         1, 0, 12, 114, false),
  ('f-amigos',     'moldura', 'Dupla de elfos', 'Você carrega um colega no colo: escolha quem. Só com o tema de Natal.', 1, 0, 12, 115, false)
on conflict (id) do update
  set categoria = excluded.categoria, nome = excluded.nome, descricao = excluded.descricao,
      custo = excluded.custo, mes = excluded.mes, ordem = excluded.ordem;

-- 2) Ajustes da fantasia --------------------------------------------------------
create table if not exists public.pontos_fantasia (
  colaborador_id  uuid primary key references public.colaboradores(id) on delete cascade,
  -- Colega carregado na dupla de elfos (f-amigos).
  parceiro_id     uuid references public.colaboradores(id) on delete set null,
  -- Enquadramento do rosto na foto: { fx, fy, fw, giro } = centro do rosto e
  -- largura dele em fração da foto, giro da cabeça em graus (config/fantasias.js).
  rosto           jsonb,
  rosto_parceiro  jsonb,
  atualizado_em   timestamptz not null default now(),
  check (parceiro_id is distinct from colaborador_id)
);
-- No colo, no lugar de um colega: o logo da PHD ou de uma IA.
alter table public.pontos_fantasia add column if not exists mascote text
  check (mascote in ('phd', 'claude', 'chatgpt', 'gemini'));
-- Dupla de elfos ao contrário: o outro (colega ou mascote) carrega a pessoa.
alter table public.pontos_fantasia add column if not exists invertido boolean not null default false;
alter table public.pontos_fantasia enable row level security;
-- Sem policies: tudo passa pelas funções abaixo.
revoke all on public.pontos_fantasia from anon, authenticated;

-- 3) A regra: fantasia só com o tema de Natal em uso, em dezembro --------------
create or replace function app_private.pontos_fantasia_vale(p_colab uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select extract(month from app_private.hoje_brasil())::int = 12
     and exists (select 1 from public.pontos_perfil p where p.colaborador_id = p_colab and p.tema = 'th-natal');
$$;
revoke all on function app_private.pontos_fantasia_vale(uuid) from public, anon, authenticated;

-- Comprar (é grátis, mas é a compra que libera o item): exige o tema.
create or replace function public.pontos_comprar(p_item text, p_texto text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_item public.pontos_itens;
  v_mes int := extract(month from app_private.hoje_brasil())::int;
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  perform pg_advisory_xact_lock(hashtext('pontos:' || v_me::text));
  select * into v_item from public.pontos_itens where id = p_item and ativo;
  if not found then raise exception 'Item não encontrado.'; end if;
  if v_item.mes is not null and v_item.mes <> v_mes then
    raise exception 'Este item só fica disponível no mês dele.';
  end if;
  if p_item like 'f-%' and not app_private.pontos_fantasia_vale(v_me) then
    raise exception 'As fantasias são do tema de Natal: coloque o tema em uso primeiro.';
  end if;
  if exists (select 1 from public.pontos_compras where colaborador_id = v_me and item_id = p_item and status = 'ok') then
    raise exception 'Você já tem este item.';
  end if;
  if v_item.custo > 0 and app_private.pontos_saldo(v_me) < v_item.custo then
    raise exception 'Faltam % pontos.', v_item.custo - app_private.pontos_saldo(v_me);
  end if;

  insert into public.pontos_compras (colaborador_id, item_id, status)
  values (v_me, p_item, 'ok')
  on conflict (colaborador_id, item_id) do update set status = 'ok', criado_em = now();
  if v_item.custo > 0 then
    insert into public.pontos_movimentos (colaborador_id, pontos, motivo, ref, descricao)
    values (v_me, -v_item.custo, 'compra', p_item || ':' || extract(epoch from now())::bigint, 'Trocou por ' || v_item.nome);
  end if;
  perform public.pontos_usar(p_item, true);
  return jsonb_build_object('status', 'ok', 'saldo', app_private.pontos_saldo(v_me));
end $$;
revoke all on function public.pontos_comprar(text, text) from public, anon;
grant execute on function public.pontos_comprar(text, text) to authenticated;

-- Usar: ligar uma fantasia exige o tema; tirar o tema de Natal tira junto a
-- fantasia que estiver em uso.
create or replace function public.pontos_usar(p_item text, p_ligar boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_item public.pontos_itens;
  v_perfil public.pontos_perfil;
  v_lista text[];
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  select * into v_item from public.pontos_itens where id = p_item;
  if not found then raise exception 'Item não encontrado.'; end if;
  if not exists (select 1 from public.pontos_compras where colaborador_id = v_me and item_id = p_item and status = 'ok') then
    raise exception 'Este item ainda não é seu.';
  end if;
  if p_ligar and p_item like 'f-%' and not app_private.pontos_fantasia_vale(v_me) then
    raise exception 'As fantasias são do tema de Natal: coloque o tema em uso primeiro.';
  end if;
  v_perfil := app_private.pontos_perfil_de(v_me);

  if v_item.categoria in ('moldura', 'titulo', 'tema') then
    update public.pontos_perfil set
      moldura = case when v_item.categoria = 'moldura' then (case when p_ligar then p_item end)
                     -- saiu do tema de Natal: a fantasia vai junto
                     when v_item.categoria = 'tema' and not (p_ligar and p_item = 'th-natal') and moldura like 'f-%' then null
                     else moldura end,
      titulo  = case when v_item.categoria = 'titulo'  then (case when p_ligar then p_item end) else titulo end,
      tema    = case when v_item.categoria = 'tema'    then (case when p_ligar then p_item end) else tema end,
      atualizado_em = now()
    where colaborador_id = v_me;
  elsif v_item.categoria in ('aniversario', 'mural') then
    v_lista := case v_item.categoria when 'aniversario' then v_perfil.aniversario else v_perfil.mural end;
    v_lista := array_remove(v_lista, p_item);
    if p_ligar then
      if v_item.grupo is not null then
        select coalesce(array_agg(x), '{}') into v_lista from unnest(v_lista) x
         where not exists (select 1 from public.pontos_itens i where i.id = x and i.grupo = v_item.grupo);
      end if;
      v_lista := v_lista || p_item;
    end if;
    update public.pontos_perfil set
      aniversario = case when v_item.categoria = 'aniversario' then v_lista else aniversario end,
      mural       = case when v_item.categoria = 'mural' then v_lista else mural end,
      atualizado_em = now()
    where colaborador_id = v_me;
  end if;
end $$;
revoke all on function public.pontos_usar(text, boolean) from public, anon;
grant execute on function public.pontos_usar(text, boolean) to authenticated;

-- O que os outros veem: fantasia fora do tema (ou fora de dezembro) não aparece.
create or replace function public.pontos_visuais(p_ids uuid[])
returns table (colaborador_id uuid, moldura text, titulo text, titulo_texto text, aniversario text[], mural text[])
language sql stable security definer set search_path = '' as $$
  select p.colaborador_id,
         case when p.moldura like 'f-%' and not app_private.pontos_fantasia_vale(p.colaborador_id) then null else p.moldura end,
         p.titulo,
         (select c.texto from public.pontos_compras c where c.colaborador_id = p.colaborador_id and c.item_id = 't-livre' and c.status = 'ok'),
         p.aniversario, p.mural
    from public.pontos_perfil p
   where p.colaborador_id = any(p_ids[1:300])
$$;
revoke all on function public.pontos_visuais(uuid[]) from public, anon;
grant execute on function public.pontos_visuais(uuid[]) to authenticated;

-- 4) Ajustes: ler, salvar, sair da fantasia de alguém ---------------------------

-- A minha: colega, enquadramentos e em que fantasias eu apareço no colo.
create or replace function public.pontos_fantasia_minha()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_f public.pontos_fantasia;
begin
  if v_me is null then return null; end if;
  select * into v_f from public.pontos_fantasia where colaborador_id = v_me;
  return jsonb_build_object(
    'parceiro_id', v_f.parceiro_id,
    'mascote', v_f.mascote,
    'invertido', coalesce(v_f.invertido, false),
    'parceiro_nome', (select c.nome from public.colaboradores c where c.id = v_f.parceiro_id),
    'rosto', v_f.rosto,
    'rosto_parceiro', v_f.rosto_parceiro,
    'no_colo_de', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.nome)
        from public.pontos_fantasia f
        join public.colaboradores c on c.id = f.colaborador_id
        join public.pontos_perfil p on p.colaborador_id = f.colaborador_id
       where f.parceiro_id = v_me and p.moldura = 'f-amigos'), '[]'::jsonb)
  );
end $$;
revoke all on function public.pontos_fantasia_minha() from public, anon;
grant execute on function public.pontos_fantasia_minha() to authenticated;

-- Salva o enquadramento e quem vai no colo (um colega ou um mascote). Colega
-- novo recebe aviso no sino.
drop function if exists public.pontos_fantasia_salvar(uuid, jsonb, jsonb);
drop function if exists public.pontos_fantasia_salvar(uuid, jsonb, jsonb, text);
create or replace function public.pontos_fantasia_salvar(p_parceiro uuid, p_rosto jsonb, p_rosto_parceiro jsonb, p_mascote text default null, p_invertido boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_antes uuid;
  v_nome text;
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  if p_parceiro = v_me then raise exception 'Escolha outra pessoa para carregar.'; end if;
  if p_parceiro is not null and not exists (
    select 1 from public.colaboradores c where c.id = p_parceiro and c.ativo is distinct from false and c.auth_id is not null) then
    raise exception 'Colega não encontrado.';
  end if;
  if p_mascote is not null then p_parceiro := null; end if;
  if p_mascote is not null and p_mascote not in ('phd', 'claude', 'chatgpt', 'gemini') then
    raise exception 'Mascote inválido.';
  end if;
  if pg_column_size(p_rosto) > 400 or pg_column_size(p_rosto_parceiro) > 400 then
    raise exception 'Ajuste inválido.';
  end if;

  select parceiro_id into v_antes from public.pontos_fantasia where colaborador_id = v_me;
  insert into public.pontos_fantasia (colaborador_id, parceiro_id, mascote, invertido, rosto, rosto_parceiro, atualizado_em)
  values (v_me, p_parceiro, p_mascote, coalesce(p_invertido, false), p_rosto, p_rosto_parceiro, now())
  on conflict (colaborador_id) do update
    set parceiro_id = excluded.parceiro_id, mascote = excluded.mascote, invertido = excluded.invertido, rosto = excluded.rosto,
        rosto_parceiro = excluded.rosto_parceiro, atualizado_em = now();

  if p_parceiro is not null and p_parceiro is distinct from v_antes then
    select nome into v_nome from public.colaboradores where id = v_me;
    perform app_private.notificar(
      p_parceiro, 'pontos', 'fantasia',
      coalesce(split_part(v_nome, ' ', 1), 'Um colega') || ' te colocou na fantasia de Natal',
      'Você aparece com ' || coalesce(split_part(v_nome, ' ', 1), 'um colega') || ' na dupla de elfos. Se não quiser, dá para sair na Personalização.',
      '/personalizacao', v_me);
  end if;
end $$;
revoke all on function public.pontos_fantasia_salvar(uuid, jsonb, jsonb, text, boolean) from public, anon;
grant execute on function public.pontos_fantasia_salvar(uuid, jsonb, jsonb, text, boolean) to authenticated;

-- Quem foi colocado no colo pode sair.
create or replace function public.pontos_fantasia_sair(p_de uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app_private.my_colaborador_id();
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  update public.pontos_fantasia
     set parceiro_id = null, rosto_parceiro = null, atualizado_em = now()
   where colaborador_id = p_de and parceiro_id = v_me;
end $$;
revoke all on function public.pontos_fantasia_sair(uuid) from public, anon;
grant execute on function public.pontos_fantasia_sair(uuid) to authenticated;

-- 5) Todo mundo vê a fantasia de todo mundo ---------------------------------
-- Só de quem está fantasiado agora (tema de Natal em uso, em dezembro): vestir
-- a fantasia é escolher aparecer. Na dupla de elfos vai junto quem está no
-- colo (foi avisado no sino e pode sair).

-- A galera fantasiada, para a galeria e para abrir a fantasia de alguém.
create or replace function public.pontos_fantasias_galera()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.colaborador_id,
           'nome', c.nome,
           'moldura', p.moldura,
           'rosto', f.rosto,
           'invertido', coalesce(f.invertido, false),
           'mascote', case when p.moldura = 'f-amigos' then f.mascote end,
           'parceiro_id', case when p.moldura = 'f-amigos' then f.parceiro_id end,
           'parceiro_nome', case when p.moldura = 'f-amigos' then pc.nome end,
           'rosto_parceiro', case when p.moldura = 'f-amigos' then f.rosto_parceiro end
         ) order by p.atualizado_em desc), '[]'::jsonb)
    from public.pontos_perfil p
    join public.colaboradores c on c.id = p.colaborador_id and c.ativo is distinct from false
    left join public.pontos_fantasia f on f.colaborador_id = p.colaborador_id
    left join public.colaboradores pc on pc.id = f.parceiro_id
   where app_private.my_colaborador_id() is not null
     and p.moldura like 'f-%'
     and app_private.pontos_fantasia_vale(p.colaborador_id)
$$;
revoke all on function public.pontos_fantasias_galera() from public, anon;
grant execute on function public.pontos_fantasias_galera() to authenticated;

-- Dos ids pedidos, de quem a foto pode ir para uma fantasia: quem está
-- fantasiado e quem está no colo de alguém fantasiado. Usada pela Edge
-- Function fotos-aniversariantes ({ fantasias: [ids] }).
create or replace function public.pontos_fantasia_rostos(p_ids uuid[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.colaborador_id
    from public.pontos_perfil p
   where app_private.my_colaborador_id() is not null
     and p.colaborador_id = any(p_ids[1:60])
     and p.moldura like 'f-%'
     and app_private.pontos_fantasia_vale(p.colaborador_id)
  union
  select f.parceiro_id
    from public.pontos_fantasia f
    join public.pontos_perfil p on p.colaborador_id = f.colaborador_id
   where app_private.my_colaborador_id() is not null
     and f.parceiro_id = any(p_ids[1:60])
     and p.moldura = 'f-amigos'
     and app_private.pontos_fantasia_vale(f.colaborador_id)
$$;
revoke all on function public.pontos_fantasia_rostos(uuid[]) from public, anon;
grant execute on function public.pontos_fantasia_rostos(uuid[]) to authenticated;

-- 6) Curtir e comentar a fantasia de alguém ----------------------------------
-- Vale enquanto a pessoa está fantasiada. Curtida e comentário avisam o dono no
-- sino (a curtida só na primeira vez: descurtir e curtir de novo não repete).
create table if not exists public.pontos_fantasia_curtidas (
  dono_id    uuid not null references public.colaboradores(id) on delete cascade,
  de_id      uuid not null references public.colaboradores(id) on delete cascade,
  ativa      boolean not null default true,
  avisado    boolean not null default false,
  criado_em  timestamptz not null default now(),
  primary key (dono_id, de_id)
);
create table if not exists public.pontos_fantasia_comentarios (
  id         uuid primary key default gen_random_uuid(),
  dono_id    uuid not null references public.colaboradores(id) on delete cascade,
  de_id      uuid not null references public.colaboradores(id) on delete cascade,
  texto      text not null check (char_length(texto) between 1 and 280),
  criado_em  timestamptz not null default now()
);
create index if not exists pontos_fantasia_comentarios_dono on public.pontos_fantasia_comentarios (dono_id, criado_em);
alter table public.pontos_fantasia_curtidas enable row level security;
alter table public.pontos_fantasia_comentarios enable row level security;
-- Sem policies: tudo passa pelas funções abaixo.
revoke all on public.pontos_fantasia_curtidas from anon, authenticated;
revoke all on public.pontos_fantasia_comentarios from anon, authenticated;

-- A pessoa está fantasiada agora (tema de Natal em uso, em dezembro)?
create or replace function app_private.pontos_fantasia_aberta(p_dono uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pontos_perfil p
     where p.colaborador_id = p_dono and p.moldura like 'f-%'
       and app_private.pontos_fantasia_vale(p.colaborador_id))
$$;

-- Curtidas e comentários de uma fantasia.
create or replace function public.pontos_fantasia_social(p_dono uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := app_private.my_colaborador_id();
begin
  if v_me is null or not app_private.pontos_fantasia_aberta(p_dono) then
    return jsonb_build_object('curtidas', 0, 'eu_curti', false, 'quem_curtiu', '[]'::jsonb, 'comentarios', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'curtidas', (select count(*) from public.pontos_fantasia_curtidas where dono_id = p_dono and ativa),
    'eu_curti', exists (select 1 from public.pontos_fantasia_curtidas where dono_id = p_dono and de_id = v_me and ativa),
    'quem_curtiu', coalesce((
      select jsonb_agg(c.nome order by k.criado_em desc)
        from public.pontos_fantasia_curtidas k join public.colaboradores c on c.id = k.de_id
       where k.dono_id = p_dono and k.ativa), '[]'::jsonb),
    'comentarios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'de_id', m.de_id, 'nome', c.nome, 'texto', m.texto, 'criado_em', m.criado_em,
               'pode_apagar', m.de_id = v_me or m.dono_id = v_me) order by m.criado_em)
        from public.pontos_fantasia_comentarios m join public.colaboradores c on c.id = m.de_id
       where m.dono_id = p_dono), '[]'::jsonb));
end $$;
revoke all on function public.pontos_fantasia_social(uuid) from public, anon;
grant execute on function public.pontos_fantasia_social(uuid) to authenticated;

create or replace function public.pontos_fantasia_curtir(p_dono uuid, p_curtir boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_avisar boolean;
  v_nome text;
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  if not app_private.pontos_fantasia_aberta(p_dono) then raise exception 'Essa pessoa não está mais fantasiada.'; end if;
  insert into public.pontos_fantasia_curtidas (dono_id, de_id, ativa)
  values (p_dono, v_me, coalesce(p_curtir, true))
  on conflict (dono_id, de_id) do update set ativa = excluded.ativa;

  if coalesce(p_curtir, true) and p_dono <> v_me then
    update public.pontos_fantasia_curtidas set avisado = true
     where dono_id = p_dono and de_id = v_me and not avisado
    returning true into v_avisar;
    if v_avisar then
      select nome into v_nome from public.colaboradores where id = v_me;
      perform app_private.notificar(
        p_dono, 'pontos', 'fantasia_curtida',
        initcap(lower(coalesce(split_part(v_nome, ' ', 1), 'Um colega'))) || ' curtiu a sua fantasia de Natal',
        'Veja quem curtiu e os comentários.',
        '/home?fantasia=' || p_dono, v_me);
    end if;
  end if;
end $$;
revoke all on function public.pontos_fantasia_curtir(uuid, boolean) from public, anon;
grant execute on function public.pontos_fantasia_curtir(uuid, boolean) to authenticated;

create or replace function public.pontos_fantasia_comentar(p_dono uuid, p_texto text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app_private.my_colaborador_id();
  v_texto text := btrim(coalesce(p_texto, ''));
  v_nome text;
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  if not app_private.pontos_fantasia_aberta(p_dono) then raise exception 'Essa pessoa não está mais fantasiada.'; end if;
  if v_texto = '' then raise exception 'Escreva o comentário.'; end if;
  if char_length(v_texto) > 280 then raise exception 'O comentário pode ter até 280 caracteres.'; end if;
  if (select count(*) from public.pontos_fantasia_comentarios
       where de_id = v_me and criado_em > now() - interval '1 minute') >= 5 then
    raise exception 'Espere um minuto antes de comentar de novo.';
  end if;
  insert into public.pontos_fantasia_comentarios (dono_id, de_id, texto) values (p_dono, v_me, v_texto);

  if p_dono <> v_me then
    select nome into v_nome from public.colaboradores where id = v_me;
    perform app_private.notificar(
      p_dono, 'pontos', 'fantasia_comentario',
      initcap(lower(coalesce(split_part(v_nome, ' ', 1), 'Um colega'))) || ' comentou na sua fantasia de Natal',
      left(v_texto, 140),
      '/home?fantasia=' || p_dono, v_me);
  end if;
end $$;
revoke all on function public.pontos_fantasia_comentar(uuid, text) from public, anon;
grant execute on function public.pontos_fantasia_comentar(uuid, text) to authenticated;

-- Apaga quem escreveu ou o dono da fantasia.
create or replace function public.pontos_fantasia_apagar_comentario(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := app_private.my_colaborador_id();
begin
  if v_me is null then raise exception 'Seu usuário não está vinculado a um colaborador.'; end if;
  delete from public.pontos_fantasia_comentarios where id = p_id and (de_id = v_me or dono_id = v_me);
end $$;
revoke all on function public.pontos_fantasia_apagar_comentario(uuid) from public, anon;
grant execute on function public.pontos_fantasia_apagar_comentario(uuid) to authenticated;

-- A galeria passa a trazer as contagens (substitui a do passo 5).
create or replace function public.pontos_fantasias_galera()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.colaborador_id,
           'nome', c.nome,
           'moldura', p.moldura,
           'rosto', f.rosto,
           'invertido', coalesce(f.invertido, false),
           'mascote', case when p.moldura = 'f-amigos' then f.mascote end,
           'parceiro_id', case when p.moldura = 'f-amigos' then f.parceiro_id end,
           'parceiro_nome', case when p.moldura = 'f-amigos' then pc.nome end,
           'rosto_parceiro', case when p.moldura = 'f-amigos' then f.rosto_parceiro end,
           'curtidas', (select count(*) from public.pontos_fantasia_curtidas k where k.dono_id = p.colaborador_id and k.ativa),
           'comentarios', (select count(*) from public.pontos_fantasia_comentarios m where m.dono_id = p.colaborador_id)
         ) order by p.atualizado_em desc), '[]'::jsonb)
    from public.pontos_perfil p
    join public.colaboradores c on c.id = p.colaborador_id and c.ativo is distinct from false
    left join public.pontos_fantasia f on f.colaborador_id = p.colaborador_id
    left join public.colaboradores pc on pc.id = f.parceiro_id
   where app_private.my_colaborador_id() is not null
     and p.moldura like 'f-%'
     and app_private.pontos_fantasia_vale(p.colaborador_id)
$$;
revoke all on function public.pontos_fantasias_galera() from public, anon;
grant execute on function public.pontos_fantasias_galera() to authenticated;

-- 7) DEPOIS do deploy do front: liga as fantasias na loja ---------------------
-- update public.pontos_itens set ativo = true where id like 'f-%';
