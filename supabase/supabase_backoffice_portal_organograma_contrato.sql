-- ============================================================================
-- ATENÇÃO: esta migração é do projeto BACKOFFICE (dvvqgoxqawyhycakppps), não do
-- portal_phd. Está versionada aqui porque quem depende dela é o Portal.
--
-- APLICADA EM 2026-11-30. Conferida: 132 obras / 113 ativas / 93 com cliente.
--
-- PRÉ-REQUISITO DE ORDEM: a view tem de existir ANTES do build do front que usa
-- src/services/obrasOrganograma.js. Sem ela a leitura volta 404 e todo campo de
-- obra cai no texto livre — que é o fallback, não um erro de tela, e por isso
-- passa despercebido: a faixa "Atualizar contratos" da Home simplesmente não
-- aparece, sem dizer por quê.
-- ============================================================================
-- O que ela resolve: até aqui o recorte que o backoffice abria ao Portal
-- (portal_organograma_obra) tinha o CÓDIGO da obra e nenhum nome de cliente.
-- Resultado: todo campo "Cliente" do Portal era texto livre, e a tela
-- Aprovar/Acompanhar tinha de ADIVINHAR o cliente pela sigla do código
-- (src/pages/Gestor/requisicoes/projetos.js) — heurística que erra sempre que o
-- projeto não está no cadastro de Horas.
--
-- O nome do cliente existe aqui em `contratos.cliente`, mas `contratos` carrega
-- valor_global, valor_mensal, modalidade e índice de reajuste — e a chave anon
-- do backoffice viaja no bundle do navegador do Portal. Por isso VIEW com o
-- recorte, e não grant na tabela: o padrão de portal_inovacao_* (ver
-- supabase_backoffice_portal_inovacao_views.sql), não o do grants do organograma
-- (que está marcado OBSOLETO justamente por abrir tabela inteira).
--
-- COBERTURA medida em 2026-11-30, sobre as 113 obras com status='ATIVO':
--   91 casam por cod_phd, 2 por cod_ct, 20 ficam sem cliente.
--   Das 20, dezoito são centros corporativos (CORP>ADM, CSPI>GBA, OPER>QUAL…),
--   que não têm cliente por natureza e continuam valendo como CC. Só duas obras
--   de verdade ficam sem nome: BPBI-CT01-BIOR e CIVM-CT03-DHPS.
-- Cliente vazio é esperado, então: a tela mostra o código sozinho.
--
-- O casamento é por TEXTO, não por chave: organograma_obra e contratos são duas
-- planilhas que viraram tabela, sem FK entre elas. Daí o upper(trim()).
-- ============================================================================

create or replace view public.portal_organograma_contrato as
with por_cod_phd as (
  select upper(trim(cod_phd)) as k, max(cliente) as cliente, max(titulo) as titulo
    from public.contratos
   where deleted_at is null and cod_phd is not null and cliente is not null
   group by 1
),
-- Fallback pelo cod_ct, e só quando ele aponta para UM cliente. SNCL-CT01
-- aparece com dois (ATKINSRÉALIS e SNC LAVALIN, a mesma empresa antes e depois
-- do rename): sem saber qual é o atual, melhor devolver vazio do que escolher.
-- Mesma disciplina do resolvedor por sigla em projetos.js.
por_cod_ct as (
  select upper(trim(cod_ct)) as k, max(cliente) as cliente, max(titulo) as titulo
    from public.contratos
   where deleted_at is null and cod_ct is not null and cliente is not null
   group by 1
  having count(distinct cliente) = 1
)
select o.id,
       o.cod_phd,
       o.cod_ct,
       o.cod_produto,
       o.produto,
       o.gerente,
       o.status,
       coalesce(p.cliente, t.cliente) as cliente,
       coalesce(p.titulo,  t.titulo)  as contrato_titulo
  from public.organograma_obra o
  left join por_cod_phd p on p.k = upper(trim(o.cod_phd))
  left join por_cod_ct  t on t.k = upper(trim(o.cod_ct));

comment on view public.portal_organograma_contrato is
  'Recorte publico (anon) das obras do organograma COM o nome do cliente, para o Portal. Mesmas colunas de portal_organograma_obra mais cliente e contrato_titulo, casados de public.contratos por cod_phd e, na falta, por cod_ct quando ele aponta para um cliente so. Nenhum valor financeiro sai daqui.';

grant select on public.portal_organograma_contrato to anon, authenticated;

notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- Conferência depois de aplicar (deve voltar 113 ativas / 93 com cliente):
--
--   select count(*) filter (where status = 'ATIVO')                              as ativas,
--          count(*) filter (where status = 'ATIVO' and cliente is not null)      as com_cliente
--     from public.portal_organograma_contrato;
--
-- E que o anon lê pela view sem ler a tabela de origem (conferido ao aplicar):
--
--   set local role anon;
--   select count(*) from public.portal_organograma_contrato;  -- 132
--   select count(*) from public.contratos;                    -- 0 (RLS, sem policy)
--
-- Reversível: drop view public.portal_organograma_contrato;
-- (portal_organograma_obra fica intacta — nada aqui a altera.)
-- ----------------------------------------------------------------------------
