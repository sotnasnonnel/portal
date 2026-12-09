-- ============================================================================
-- TI: tela "Transições" (/ti/transicoes). Quem esteve com cada equipamento e
-- para quem ele passou, a partir de ti_movimentacoes.
--
-- Veem a tela: o time de TI (app_private.ti_time) e a Alessandra Sobral, que
-- NÃO é do time: ela só lê as transições, sem acesso de escrita e sem ler
-- ti_ativos inteiro. Por isso a leitura é por esta função, e não pela RLS.
-- O mesmo e-mail está em TI_VER_TRANSICOES (src/config/ti.js).
--
-- PRÉ-REQUISITO: supabase_migration_ti.sql e supabase_migration_ti_visibilidade.sql.
-- Pode ir antes do front. Idempotente.
-- ============================================================================

create or replace function app_private.ti_ve_transicoes()
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.ti_time()
      or lower(coalesce((select auth.jwt() ->> 'email'), '')) in (
        'alessandra.sobral@phdengenharia.eng.br'
      )
$$;
revoke all on function app_private.ti_ve_transicoes() from public;
revoke execute on function app_private.ti_ve_transicoes() from anon;
grant execute on function app_private.ti_ve_transicoes() to authenticated;

-- Uma linha por movimentação, com o equipamento e o nome de quem entregou e recebeu.
create or replace function public.ti_transicoes()
returns table (
  id uuid, data date, criado_em timestamptz,
  ativo_id uuid, numero_serie text, tipo text, modelo text, descricao text, fornecedor text,
  de_responsavel text, de_nome text, para_responsavel text, para_nome text,
  de_situacao text, para_situacao text, obs text, registrado_por text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.ti_ve_transicoes() then
    raise exception 'Sem acesso às transições de equipamentos.';
  end if;
  return query
  select
    m.id, m.data, m.criado_em,
    m.ativo_id, coalesce(a.numero_serie, m.numero_serie), a.tipo, a.modelo, a.descricao, a.fornecedor,
    lower(m.de_responsavel),
    (select c.nome from public.colaboradores c where lower(c.email) = lower(m.de_responsavel) limit 1),
    lower(m.para_responsavel),
    (select c.nome from public.colaboradores c where lower(c.email) = lower(m.para_responsavel) limit 1),
    m.de_situacao, m.para_situacao, m.obs, m.atualizado_por_nome
  from public.ti_movimentacoes m
  left join public.ti_ativos a on a.id = m.ativo_id
  order by m.data desc, m.criado_em desc;
end;
$$;
revoke all on function public.ti_transicoes() from public;
revoke execute on function public.ti_transicoes() from anon;
grant execute on function public.ti_transicoes() to authenticated;
