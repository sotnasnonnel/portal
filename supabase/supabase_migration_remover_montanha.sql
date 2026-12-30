-- Migration: remover a Montanha de Palavras (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- O módulo saiu do portal em 30/12/2026. APAGA DE VEZ as palavras enviadas.
-- Aplicar DEPOIS do deploy do front: o front antigo ainda usa estas tabelas.
-- Sem cascade de propósito: se algo mais depender delas, falha em vez de levar junto.
-- ============================================================================
begin;

drop function if exists public.montanha_enviar(text);
drop function if exists public.montanha_minhas();
drop function if exists public.montanha_retirar(text);
drop function if exists public.montanha_ocultar(text, boolean);
drop function if exists public.montanha_configurar(text, boolean, smallint);
drop function if exists public.montanha_zerar();
drop function if exists app_private.montanha_recontar(text);
drop function if exists app_private.montanha_tocar();

-- As tabelas saem sozinhas da publicação do realtime, e levam as policies.
drop table if exists public.montanha_envios;
drop table if exists public.montanha_palavras;
drop table if exists public.montanha_estado;

-- Depois das tabelas: as policies usam montanha_admin().
drop function if exists app_private.montanha_admin();
drop function if exists app_private.montanha_chave(text);

commit;

notify pgrst, 'reload schema';
