-- Migration: histórico 2026 da Gestão de Ajuda de Custo (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- Guarda as planilhas mensais de Ajuda de Custo de 01/2026 a 11/2026 (797
-- linhas) e a base de conferência/recarga de 11/2026, para consulta nas telas
-- Histórico e Fechamento mensal. É só referência: nada daqui vira lançamento
-- nem pagamento.
--
-- OS DADOS NÃO ESTÃO NESTE ARQUIVO: têm nome e valor de colaborador e o
-- repositório é público. Foram carregados uma vez direto no banco (CLI do
-- Supabase) a partir do protótipo do DP. Este arquivo só cria a estrutura.
--
-- Valores: a planilha tinha erros e textos em campos numéricos (#REF!, #N/A,
-- fórmulas). As colunas numéricas recebem o número quando houver; a linha
-- original inteira fica em `bruto`, sem correção.
--
-- Acesso: só o DP da gestão (app_private.ac_eh_dp()). Pré-requisito:
-- supabase_migration_gestao_ajuda_custo.sql.
-- ============================================================================

create table if not exists public.ac_historico (
  id            text primary key,          -- HIST-MM-linha
  competencia   text not null check (competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  linha_origem  int,
  status        text,
  nome          text,
  vinculo       text,
  obra          text,
  pagamento     text,
  gestor        text,
  phd           numeric(12,2),
  projeto       numeric(12,2),
  compl         numeric(12,2),
  proporcional  numeric(12,2),
  dias          int,
  a_pagar       numeric(12,2),
  alimentacao   numeric(12,2),
  transporte    numeric(12,2),
  moradia       numeric(12,2),
  compl2        numeric(12,2),
  transferencia numeric(12,2),
  retroativo    numeric(12,2),
  periodo       text,
  total         numeric(12,2),
  observacoes   text,
  duvidas       text,
  origem        text,
  bruto         jsonb not null,
  importado_em  timestamptz not null default now()
);
create index if not exists ac_historico_comp on public.ac_historico(competencia);

-- Conferência/recarga de 11/2026 (base auxiliar do DP).
create table if not exists public.ac_historico_conferencia (
  competencia text not null,
  nome        text not null,
  recarga     numeric(12,2),
  centro      text,
  codigo_rm   text,
  validacao   text,
  primary key (competencia, nome)
);

do $$
declare t text;
begin
  foreach t in array array['ac_historico', 'ac_historico_conferencia'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_dp', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.ac_eh_dp())',
                   t || '_dp', t);
  end loop;
end $$;
