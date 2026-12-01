-- Migration: Campo de Ideias encerrado (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- O Programa de Inovação 2026 recebeu cadastro até 30/11/2026. A partir de
-- 01/12/2026 ninguém registra ideia ou iniciativa, nem transforma ideia em
-- iniciativa (essa é a outra porta para entrar na disputa: só iniciativa
-- concorre, ver montarRanking em src/modules/programas/lib/roi.js).
--
-- Continua permitido: ler tudo, o autor editar o texto e a situação do que já
-- registrou, excluir (autor ou admin) e preencher a ficha de ROI.
--
-- A tela já esconde os botões (CAMPO_IDEIAS_ENCERRADO em src/config/programas.js).
-- SEM PRÉ-REQUISITO DE DEPLOY: com o front velho no ar, o botão aparece mas o
-- envio volta com erro de permissão. Aplicar já fecha a porta de verdade.
--
-- Para REABRIR:
--     drop trigger if exists programas_ideias_trava_conversao on public.programas_ideias;
--     create policy programas_ideias_insert on public.programas_ideias
--       for insert to authenticated
--       with check (autor_id = app_private.my_colaborador_id());
--   e CAMPO_IDEIAS_ENCERRADO = false no front.
--
-- Idempotente: pode rodar de novo.
-- ============================================================================

-- Sem policy de INSERT, a RLS recusa todo insert de usuário logado.
drop policy if exists programas_ideias_insert on public.programas_ideias;

-- Ideia -> iniciativa é um UPDATE, e policy não enxerga o valor antigo: a
-- trava é um trigger.
create or replace function app_private.programas_ideias_trava_conversao()
returns trigger language plpgsql set search_path to '' as $fn$
begin
  if old.tipo = 'ideia' and new.tipo = 'iniciativa' then
    raise exception 'O cadastro do Programa de Inovação 2026 foi encerrado em 30/11/2026: não é mais possível transformar ideia em iniciativa.';
  end if;
  return new;
end
$fn$;

drop trigger if exists programas_ideias_trava_conversao on public.programas_ideias;
create trigger programas_ideias_trava_conversao
  before update on public.programas_ideias
  for each row execute function app_private.programas_ideias_trava_conversao();
