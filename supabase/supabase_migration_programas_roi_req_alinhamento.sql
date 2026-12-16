-- ============================================================================
-- Programas · ficha de ROI: requisito "Alinhamento Estratégico" (4 pontos)
--
-- (Aplicada no portal_phd em 2026-12-16.)
-- APLICAR ANTES DO DEPLOY DO FRONT: o Ranking e a ficha passam a ler
-- req_alinhamento, e um select com coluna inexistente derruba as duas telas.
-- Pré-requisito: supabase_migration_programas_roi_admin_edita.sql.
--
-- Fichas já validadas ficam NULL (vale 0) até o admin abrir o parecer e marcar.
-- A trava é recriada para que só o admin do módulo escreva a coluna nova.
-- ============================================================================

alter table public.programas_roi
  add column if not exists req_alinhamento boolean;

create or replace function app_private.programas_roi_protege()
returns trigger language plpgsql security definer set search_path to '' as $fn$
declare
  sou_admin boolean := coalesce(app_private.is_programas_admin(), false);
  sou_autor boolean;
  mudou_conteudo boolean;
begin
  if tg_op = 'INSERT' then
    -- Ficha nasce aguardando validação, seja quem for que a crie.
    new.validacao := 'pendente';
    new.parecer := null;
    new.validado_por := null;
    new.validado_em := null;
    new.req_continuidade := null;
    new.req_qtd_obras := null;
    new.req_semelhantes := null;
    new.req_resolve_obra := null;
    new.req_alinhamento := null;
    return new;
  end if;

  sou_autor := coalesce(old.autor_id = app_private.my_colaborador_id(), false);

  if new.ideia_id is distinct from old.ideia_id
     or new.autor_id is distinct from old.autor_id
     or new.criado_em is distinct from old.criado_em then
    raise exception 'Registro, autor e data de criacao da ficha nao podem ser alterados.';
  end if;

  mudou_conteudo := (
       new.workshop is distinct from old.workshop
    or new.workshop_qual is distinct from old.workshop_qual
    or new.problema is distinct from old.problema
    or new.medicao_inicio is distinct from old.medicao_inicio
    or new.medicao_fim is distinct from old.medicao_fim
    or new.tempo_antes is distinct from old.tempo_antes
    or new.tempo_depois is distinct from old.tempo_depois
    or new.tempo_unidade is distinct from old.tempo_unidade
    or new.tempo_execucoes is distinct from old.tempo_execucoes
    or new.detalhe_tempo is distinct from old.detalhe_tempo
    or new.gasto_descricao is distinct from old.gasto_descricao
    or new.gasto_antes is distinct from old.gasto_antes
    or new.gasto_atual is distinct from old.gasto_atual
    or new.custo_solucao is distinct from old.custo_solucao
    or new.detalhe_financeiro is distinct from old.detalhe_financeiro
    or new.fac_desenvolver is distinct from old.fac_desenvolver
    or new.fac_implantar is distinct from old.fac_implantar
    or new.fac_treinamento is distinct from old.fac_treinamento
    or new.fac_autonomia is distinct from old.fac_autonomia
  );

  if mudou_conteudo and not (sou_autor or sou_admin) then
    raise exception 'So quem registrou a solucao (ou a equipe de Inovacao) pode alterar a ficha de ROI.';
  end if;

  if not sou_admin and (
       new.validacao is distinct from old.validacao
    or new.parecer is distinct from old.parecer
    or new.validado_por is distinct from old.validado_por
    or new.validado_em is distinct from old.validado_em
    or new.req_continuidade is distinct from old.req_continuidade
    or new.req_qtd_obras is distinct from old.req_qtd_obras
    or new.req_semelhantes is distinct from old.req_semelhantes
    or new.req_resolve_obra is distinct from old.req_resolve_obra
    or new.req_alinhamento is distinct from old.req_alinhamento
  ) then
    raise exception 'So a equipe de Inovacao (admin do modulo) valida a ficha de ROI.';
  end if;

  -- Só a edição de quem não valida devolve a ficha para a fila.
  if mudou_conteudo and not sou_admin then
    new.validacao := 'pendente';
    new.validado_por := null;
    new.validado_em := null;
  end if;

  new.updated_at := now();
  return new;
end
$fn$;
