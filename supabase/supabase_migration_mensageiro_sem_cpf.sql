-- Migration: fim da entrada por CPF no chat (projeto bogsuuhrgvopzgcceoqz)
-- ============================================================================
-- APLICAR DEPOIS de publicar o front com o chat dentro do portal. Ninguém mais
-- entra no site antigo do PHD Msg. Quem já estava dentro continua até o cookie
-- vencer: para fechar de vez, tire o site antigo do ar na Vercel.
-- As conversas ficam: só saem as peças do login.
-- ============================================================================
drop function if exists public.msg_entrar(text);
drop function if exists public.msg_login_permitido(text, int, int);
drop table if exists public.msg_tentativas_login;
