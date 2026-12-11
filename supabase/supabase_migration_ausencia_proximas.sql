-- Migration: Ausência Programada — próximas 30 dias na Home + RH do lembrete
-- (bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do RH (11/12/2026), item 3:
--   "Na lateral direita da tela inicial, a lista de colaboradores com licença
--    prevista para daqui a 1 mês, com data inicial, data final e quantidade de
--    dias. Disponível para toda a equipe de RH e para os gestores (referente aos
--    seus liderados)." + modelo de e-mail de lembrete 30 dias antes.
--
-- 1) public.ausencia_proximas(p_dias): ausências APROVADAS que começam entre
--    hoje e hoje + p_dias (data de Brasília). Quem vê:
--      - quem lê o painel da empresa (app_private.is_ausencia_leitor: RH,
--        admin e ve_ausencia_humor) → todas;
--      - os demais → só a própria subárvore (app_private.descendentes), a
--        mesma regra da tela "Minha equipe". Sem liderados, a lista vem vazia
--        e a Home não mostra o quadro.
--    Ficam de fora os desligados (ativo = false) e quem está fora do controle.
--
-- 2) colaboradores.ausencia_aviso_rh: quem do RH recebe o lembrete de 30 dias
--    (edge function notify-ausencia-inicio). Antes o lembrete usaria o perfil
--    admin, que hoje inclui a TI e a caixa do sistema e deixava de fora parte
--    do RH. Os cinco abaixo são a mesma equipe do alerta do Humor.
--
-- ORDEM: aplicar ANTES do deploy do front e da edge function.
-- Idempotente.
-- ============================================================================

-- ---- 1. Quem do RH recebe o lembrete ---------------------------------------
alter table public.colaboradores
  add column if not exists ausencia_aviso_rh boolean not null default false;

comment on column public.colaboradores.ausencia_aviso_rh is
  'Recebe o lembrete por e-mail de ausência programada que começa em 30 dias (notify-ausencia-inicio).';

update public.colaboradores set ausencia_aviso_rh = true
 where lower(email) in (
   'lucas.ferraz@phdengenharia.eng.br',
   'tamiris.machado@phdengenharia.eng.br',
   'anaclaudia.costa@phdengenharia.eng.br',
   'maicon.morais@phdengenharia.eng.br',
   'washington.maciel@phdengenharia.eng.br'
 );

-- ---- 2. Próximas ausências (Home) ------------------------------------------
create or replace function public.ausencia_proximas(p_dias int default 30)
returns table(
  id uuid, numero bigint, colaborador_id uuid, colaborador_nome text, colaborador_funcao text,
  superior_nome text, data_inicio date, data_fim date, dias integer
)
language sql stable security definer set search_path = '' as $$
  with me as (select app_private.my_colaborador_id() as id),
       janela as (
         select app_private.hoje_brasil() as de,
                app_private.hoje_brasil() + least(greatest(coalesce(p_dias, 30), 1), 90) as ate
       )
  select s.id, s.numero, s.colaborador_id, c.nome, c.funcao, sup.nome,
         s.data_inicio, s.data_fim, s.dias
    from public.ausencia_solicitacoes s
    join public.colaboradores c on c.id = s.colaborador_id
    left join public.colaboradores sup on sup.id = c.superior_id
   cross join me
   cross join janela j
   where me.id is not null
     and s.status = 'aprovada'
     and s.data_inicio between j.de and j.ate
     and c.ativo is distinct from false
     and c.ausencia_fora_do_controle is not true
     and (app_private.is_ausencia_leitor()
          or s.colaborador_id in (select app_private.descendentes(me.id)))
   order by s.data_inicio, c.nome
$$;
revoke all on function public.ausencia_proximas(int) from public;
revoke execute on function public.ausencia_proximas(int) from anon;
grant execute on function public.ausencia_proximas(int) to authenticated;

notify pgrst, 'reload schema';

-- Conferência:
--   select nome from public.colaboradores where ausencia_aviso_rh order by nome;   -- 5 linhas
--   select * from public.ausencia_proximas(30);   -- logado: RH vê todas; gestor, a equipe
