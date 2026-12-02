-- ===========================================================================
-- Programas · ficha de ROI: leitura só do autor e do admin
-- ---------------------------------------------------------------------------
-- O Ranking deixou de ser aberto: só a equipe de Inovação (admin do módulo)
-- vê as fichas de todo mundo. Quem participa vê só a própria ficha, no Campo
-- de Ideias e em /programas/ideias/:id/roi.
--
-- Antes: programas_roi_select using (true) — qualquer logado lia todas as
-- fichas pela API, mesmo sem o item no menu.
--
-- Pode aplicar antes ou depois do deploy do front: a tela do autor só lê a
-- própria ficha, e o Ranking só abre para o admin.
-- ===========================================================================

drop policy if exists programas_roi_select on public.programas_roi;
create policy programas_roi_select on public.programas_roi
  for select to authenticated
  using (autor_id = app_private.my_colaborador_id() or app_private.is_programas_admin());
