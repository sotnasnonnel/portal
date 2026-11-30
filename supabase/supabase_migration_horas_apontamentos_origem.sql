-- ============================================================================
-- horas_apontamentos.origem — procedência da linha.
-- APLICADA EM 2026-11-30.
-- ============================================================================
-- Para que serve: separar hora APONTADA por uma pessoa no portal de hora
-- IMPORTADA de um sistema anterior. Nasceu da carga do histórico do Clockify da
-- equipe do Bruno Azevedo (43.182 apontamentos de 2022 a 2026, ver
-- scripts/importar-clockify.mjs), e serve a duas coisas:
--
--  1. REVERSIBILIDADE. Uma carga de 43 mil linhas numa tabela que já tinha
--     1.400 apontamentos reais não pode ser irreversível. Com a marca, desfazer
--     é uma linha:
--       delete from public.horas_apontamentos where origem = 'clockify-2022-2026';
--
--  2. HONESTIDADE DO RELATÓRIO. "Horas por projeto" de 2024 é hora importada,
--     não hora que alguém cronometrou no portal. Quem for montar indicador
--     sobre isso precisa poder distinguir as duas.
--
-- NULL é o caso normal (apontado por gente). O índice é parcial por isso: só as
-- linhas de carga entram nele, e hoje elas são a minoria que se consulta.
--
-- Mesmo desenho do horas_projetos.origem_cod_phd, que marca o projeto vindo do
-- organograma.
-- ============================================================================

alter table public.horas_apontamentos
  add column if not exists origem text;

comment on column public.horas_apontamentos.origem is
  'Identificador da carga que trouxe esta linha (ex.: clockify-2022-2026). NULL quando foi apontado por uma pessoa no portal.';

create index if not exists horas_apontamentos_origem_idx
  on public.horas_apontamentos (origem) where origem is not null;

-- ----------------------------------------------------------------------------
-- Conferência:
--   select coalesce(origem, '(apontado no portal)') as origem, count(*)
--     from public.horas_apontamentos group by 1 order by 2 desc;
--
-- Reversível: alter table public.horas_apontamentos drop column origem;
-- (apaga a marca, não os apontamentos — desfaça a CARGA antes, se for o caso.)
-- ----------------------------------------------------------------------------
