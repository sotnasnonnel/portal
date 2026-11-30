// Nome de pessoa no pedido: sempre o COMPLETO.
//
// `reembolso_profiles` guarda os dois — `display_name` com dois nomes
// ("ADAILTON ANDRADE") e `full_name` com o nome inteiro. O que é gravado no
// pedido (solicitante, gestor, quem decidiu) e o que sai no PDF, na planilha e
// no e-mail é o completo; o abreviado só sobra se o perfil não tiver full_name.
// Para quem está logado, o nome vem do cadastro do DP (context/AuthContext.jsx).
export const nomeCompleto = (pessoa) => pessoa?.full_name || pessoa?.display_name || "";
