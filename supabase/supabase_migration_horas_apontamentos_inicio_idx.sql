-- ============================================================================
-- horas_apontamentos: índice por `inicio`.
-- APLICADA EM 2026-11-30.
-- ============================================================================
-- A tabela tinha cinco índices compostos — (colaborador_id, inicio DESC),
-- (projeto_id, …), (gerencia_id, …), (sigla, …), (etiqueta, …) — e nenhum por
-- `inicio` sozinho. Mas é exatamente assim que o Dashboard e os Registros
-- consultam: filtro por intervalo de datas + `order by inicio desc`, sem
-- amarrar colaborador nem gerência (o recorte de quem-vê-o-quê é da RLS).
--
-- Sem o índice o planner pegava o de gerência e ordenava depois. Com o
-- histórico do Clockify importado isso virou mensurável: o ano de 2025 (17.423
-- linhas) dava "Sort Method: external merge  Disk: 4048kB" — 4 MB escritos em
-- disco a cada troca de ano no filtro.
--
--   antes: Sort + Index Scan (gerencia_idx)   -> 38,8 ms
--   agora: Index Scan (inicio_idx), sem sort  ->  9,5 ms
--
-- DESC para casar com a ordenação das telas. O Postgres lê índice de trás para
-- frente sem custo, então ASC também serviria — DESC só deixa o plano óbvio.
-- ============================================================================

create index if not exists horas_apont_inicio_idx
  on public.horas_apontamentos (inicio desc);

-- ----------------------------------------------------------------------------
-- Conferência (não deve aparecer "Sort" no plano):
--   explain (analyze) select * from public.horas_apontamentos
--    where inicio >= '2025-01-01T00:00:00-03' and inicio < '2026-01-01T00:00:00-03'
--    order by inicio desc;
--
-- Reversível: drop index public.horas_apont_inicio_idx;
-- ----------------------------------------------------------------------------
