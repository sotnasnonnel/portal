-- Agendamento: alertas de prazo da Gestão de Ajuda de Custo
-- (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Todo dia às 08:00 de Brasília (11:00 UTC) o banco chama a edge function
-- notify-ajuda-custo com { "modo": "alertas" }. Para cada competência aberta
-- com prazo (ac_competencias.data_limite), se faltam N dias e N está em
-- alertas_dias, ela avisa gestores e coordenadores. Cada aviso tem chave única
-- em ac_comunicacoes (alerta:mes:N:pessoa), então chamar de novo no mesmo dia
-- não duplica.
--
-- SEGURANÇA: a função sobe sem verificação de JWT (o cron não tem login) e o
-- modo 'alertas' só roda com o cabeçalho x-cron-secret igual ao segredo
-- 'ac_cron_secret' do Vault. O segredo nasce no próprio banco (abaixo) e a
-- função confere pela RPC ac_conferir_segredo_cron, que só a service role
-- executa: o valor nunca sai do banco nem fica neste arquivo (repo público).
--
-- ORDEM (aplicar POR ÚLTIMO):
--   1. supabase_migration_gestao_ajuda_custo.sql
--   2. deploy da edge function:
--        supabase functions deploy notify-ajuda-custo --no-verify-jwt --project-ref bogsuuhrgvopzgcceoqz
--   3. este arquivo. Para disparar na hora, rode o select do final à mão.
--
-- Para desligar: select cron.unschedule('ajuda-custo-alertas');
-- Idempotente.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Segredo do agendamento: gerado aqui, guardado no Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'ac_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ac_cron_secret',
      'Segredo do agendamento de alertas da Gestão de Ajuda de Custo');
  end if;
end $$;

create or replace function public.ac_conferir_segredo_cron(p_segredo text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_segredo, '') <> ''
     and p_segredo = (select decrypted_secret from vault.decrypted_secrets where name = 'ac_cron_secret' limit 1)
$$;
revoke all on function public.ac_conferir_segredo_cron(text) from public, anon, authenticated;
grant execute on function public.ac_conferir_segredo_cron(text) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'ajuda-custo-alertas';

select cron.schedule(
  'ajuda-custo-alertas',
  '0 11 * * *',
  $$
    select net.http_post(
      url := 'https://bogsuuhrgvopzgcceoqz.supabase.co/functions/v1/notify-ajuda-custo',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ac_cron_secret' limit 1)
      ),
      body := '{"modo": "alertas"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $$
);

-- Disparo manual (mesma chamada do agendamento):
-- select net.http_post(
--   url := 'https://bogsuuhrgvopzgcceoqz.supabase.co/functions/v1/notify-ajuda-custo',
--   headers := jsonb_build_object(
--     'Content-Type', 'application/json',
--     'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ac_cron_secret' limit 1)
--   ),
--   body := '{"modo": "alertas"}'::jsonb,
--   timeout_milliseconds := 120000
-- );
-- Resposta: select status_code, content from net._http_response order by id desc limit 1;
