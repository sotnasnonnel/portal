-- Agendamento: aviso de AUSÊNCIA PROGRAMADA que começa em até 30 dias
-- (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Pedido do Maicon (30/11/2026). Todo dia às 08:00 de Brasília (11:00 UTC) o
-- banco chama a edge function notify-ausencia-inicio, que manda UM e-mail por
-- ausência aprovada com início entre amanhã e daqui a 30 dias, no modelo do RH
-- de 11/12 ("Lembrete: Início da licença de ..."): para o profissional, o
-- líder e o RH (colaboradores.ausencia_aviso_rh). O carimbo
-- ausencia_solicitacoes.alerta_inicio_em trava um envio por lançamento, então
-- chamar de novo no mesmo dia não duplica.
--
-- pg_cron e pg_net já estão ligados (supabase_cron_ti_termo_lembrete.sql).
--
-- ORDEM (aplicar POR ÚLTIMO):
--   1. supabase_migration_ausencia_editar_lancamento.sql (coluna alerta_inicio_em)
--   2. supabase_migration_ausencia_proximas.sql (coluna ausencia_aviso_rh)
--   3. deploy da edge function notify-ausencia-inicio (verify_jwt = false)
--   4. este arquivo.
--
-- ATENÇÃO NO PRIMEIRO DISPARO: tudo que já está aprovado e começa nos próximos
-- 30 dias sai de uma vez (17 lançamentos em 30/11 e em 11/12/2026). Daí em diante é
-- um por ausência que entra na janela. Para conferir antes:
--   select net.http_post(url := '.../notify-ausencia-inicio',
--     headers := '{"Content-Type": "application/json"}'::jsonb,
--     body := '{"dry_run": true}'::jsonb);
--
-- Para desligar: select cron.unschedule('ausencia-inicio-aviso');
-- Idempotente.
-- ============================================================================

select cron.unschedule(jobid) from cron.job where jobname = 'ausencia-inicio-aviso';

select cron.schedule(
  'ausencia-inicio-aviso',
  '5 11 * * *',
  $$
    select net.http_post(
      url := 'https://bogsuuhrgvopzgcceoqz.supabase.co/functions/v1/notify-ausencia-inicio',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $$
);
