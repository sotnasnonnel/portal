-- Migration: programas_awards_nome (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- PHD Awards: nome do projeto nas listas (pedido do usuário em 07/12, com a
-- votação já aberta).
--
-- O formulário só pergunta "Qual código ou setor do Projeto?", e dois projetos
-- responderam "Inovação": na escolha do voto, apareciam dois "Inovação" iguais.
-- Agora a tela mostra "Nome (código ou setor)" quando o projeto tem nome, e só
-- o código ou setor quando não tem (src/modules/programas/lib/awardsRegras.js,
-- nomeDoProjeto).
--
-- O formulário NÃO pergunta o nome: a coluna é preenchida aqui, à mão. Os nomes
-- abaixo são os que o próprio projeto escreveu na "Breve explicação" ("O Portal
-- PHD é...", "O HUB PHD é...", "O Projeto RH 4.0...", "O Radar Operacional
-- é..."). Os outros já têm o nome no código ou setor, ou não dizem o nome; para
-- dar nome a mais algum, acrescente um UPDATE igual.
--
-- Não mexe em voto nem em quem vê o quê: as policies leem a linha inteira.
-- Pode rodar ANTES ou DEPOIS do front (sem a coluna, a tela lê sem o nome).
-- Idempotente: pode rodar de novo.
-- ============================================================================

alter table public.programas_awards_projetos
  add column if not exists nome text check (nome is null or btrim(nome) <> '');

-- numero + codigo_setor: se a numeração não for a esperada, o UPDATE não pega nada.
update public.programas_awards_projetos set nome = 'Portal PHD'        where numero = 1  and codigo_setor = 'Inovação';
update public.programas_awards_projetos set nome = 'HUB PHD'           where numero = 2  and codigo_setor = 'Inovação';
update public.programas_awards_projetos set nome = 'RH 4.0'            where numero = 7  and codigo_setor = 'RH';
update public.programas_awards_projetos set nome = 'Radar Operacional' where numero = 13 and codigo_setor = 'IMCS-CT09-PLAN';

notify pgrst, 'reload schema';

-- Conferir: tem que listar os 4 nomes.
select numero, nome, codigo_setor from public.programas_awards_projetos where nome is not null order by numero;
