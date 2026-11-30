-- Reembolso: nome do solicitante sempre COMPLETO (30/11/2026).
--
-- `reembolso_profiles` guarda dois nomes: `display_name`, com dois nomes
-- ("ADAILTON ANDRADE"), e `full_name`. O portal preferia o display_name, então
-- o pedido nascia com o nome abreviado — e dele ia para a lista, o PDF, a
-- planilha e o e-mail. O front agora usa o full_name (lib/nomes.js) e, para
-- quem está logado, o nome do cadastro do DP (colaboradores.nome).
--
-- Aqui o banco acompanha:
--   1) full_name passa a vir de colaboradores.nome (fonte da verdade do DP) e
--      segue junto quando o DP corrige o nome;
--   2) o primeiro login grava o nome do cadastro, não o do Azure;
--   3) o gatilho da segunda alçada para de abreviar o nome do aprovador;
--   4) os pedidos já gravados recebem o nome completo.
--
-- Sem pré-requisito de deploy: pode aplicar antes ou depois do front.
-- O passo 4 é o único que mexe em pedido existente — se preferir deixar o
-- histórico como está, aplique só os passos 1 a 3.

-- 1) full_name = nome do cadastro do DP ------------------------------------

update public.reembolso_profiles p
   set full_name = c.nome
  from public.colaboradores c
 where c.auth_id = p.id
   and c.nome is not null
   and coalesce(p.full_name, '') <> c.nome;

-- Nome corrigido na Gestão de Pessoas chega ao reembolso sem passo manual.
create or replace function public.reembolso_sincroniza_nome()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.auth_id is not null and new.nome is not null then
    update public.reembolso_profiles
       set full_name = new.nome
     where id = new.auth_id
       and coalesce(full_name, '') <> new.nome;
  end if;
  return new;
end $$;

drop trigger if exists colaboradores_sincroniza_nome_reembolso on public.colaboradores;
create trigger colaboradores_sincroniza_nome_reembolso
  after insert or update of nome, auth_id on public.colaboradores
  for each row execute function public.reembolso_sincroniza_nome();

-- 2) Primeiro login: nome do cadastro do DP, não o do Azure ----------------
-- O Azure devolve o nome como a pessoa aparece no Teams ("Bruno Souza"); o
-- cadastro do DP tem o nome inteiro. O e-mail do Azure é o mesmo do cadastro.

create or replace function reembolso_private.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into reembolso_profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(
      (select c.nome from colaboradores c
        where lower(c.email) = lower(new.email) and c.nome is not null
        order by c.ativo desc nulls last limit 1),
      new.raw_user_meta_data->>'full_name',
      split_part(new.email, '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- 3) Segunda alçada: nome completo do aprovador ----------------------------
-- Mesma função de supabase_migration_reembolso_rascunho.sql; muda só o
-- coalesce que escolhia o display_name.

create or replace function reembolso_private.segunda_alcada()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  quem_aprovou uuid;
  sup uuid;
  sup_nome text;
begin
  if tg_op = 'UPDATE' and new.status::text = 'em_analise' and old.status::text <> 'em_analise' then
    new.first_manager_id := null;
    new.first_decided_by_name := null;
    new.first_decided_at := null;
    new.first_approved_amount := null;
    return new;
  end if;

  if new.status::text <> 'aprovado' then return new; end if;
  if tg_op = 'UPDATE' and (old.status::text <> 'em_analise' or old.first_manager_id is not null) then
    return new;
  end if;
  if tg_op = 'INSERT' and new.first_manager_id is not null then return new; end if;

  quem_aprovou := coalesce(
    case when tg_op = 'UPDATE' then old.manager_id else new.manager_id end,
    new.requester_id);

  select s.aprovador_id, coalesce(p.full_name, p.display_name)
    into sup, sup_nome
    from reembolso_segunda_alcada s
    join reembolso_profiles p on p.id = s.aprovador_id
   where s.gestor_id = quem_aprovou;
  if sup is null or sup = new.requester_id then return new; end if;

  new.first_manager_id := quem_aprovou;
  new.first_decided_by_name := new.decided_by_name;
  new.first_decided_at := coalesce(new.decided_at, now());
  new.first_approved_amount := new.approved_amount;

  new.status := 'em_analise';
  new.manager_id := sup;
  new.manager_name := sup_nome;
  new.decided_by_id := null;
  new.decided_by_name := null;
  new.decided_at := null;
  new.approved_amount := null;
  if coalesce(new.kind::text, 'reembolso') = 'reembolso' then new.payment_date := null; end if;
  new.accountability_status := null;

  if tg_op = 'UPDATE' then
    perform app_private.notificar(
      app_private.colab_por_auth(sup), 'reembolso', 'sua_vez',
      format('%s de %s aguarda sua aprovação (já aprovado por %s)',
             case when new.kind = 'adiantamento' then 'Adiantamento' else 'Reembolso' end,
             coalesce(new.requester_name, 'colaborador'),
             coalesce(new.first_decided_by_name, 'gestor')),
      new.code,
      case when new.kind = 'adiantamento' then '/adiantamentos/' else '/reembolsos/' end || new.id,
      new.id);
  end if;
  return new;
end $$;

-- 4) Pedidos já gravados ---------------------------------------------------
-- É a mesma pessoa, com o nome inteiro: nada de valor, data ou decisão muda.

update public.reembolso_reimbursements r
   set requester_name = p.full_name
  from public.reembolso_profiles p
 where p.id = r.requester_id
   and p.full_name is not null
   and coalesce(r.requester_name, '') <> p.full_name;

update public.reembolso_reimbursements r
   set manager_name = p.full_name
  from public.reembolso_profiles p
 where p.id = r.manager_id
   and p.full_name is not null
   and coalesce(r.manager_name, '') <> p.full_name;

update public.reembolso_reimbursements r
   set decided_by_name = p.full_name
  from public.reembolso_profiles p
 where p.id = r.decided_by_id
   and p.full_name is not null
   and coalesce(r.decided_by_name, '') <> p.full_name;

-- Quem aprovou na primeira alçada: o nome foi copiado de decided_by_name, e
-- first_manager_id diz de quem é.
update public.reembolso_reimbursements r
   set first_decided_by_name = p.full_name
  from public.reembolso_profiles p
 where p.id = r.first_manager_id
   and r.first_decided_by_name is not null
   and p.full_name is not null
   and r.first_decided_by_name <> p.full_name;
