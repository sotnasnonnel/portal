import { ClipboardList, UserPlus, FileText, Wallet, TrendingUp, UserMinus } from 'lucide-react';

/**
 * Fonte única das requisições do gestor.
 * - slug: usado na URL /gestor/solicitacoes/nova/:slug
 * - desc: subtítulo opcional exibido no card
 * - status: 'pronto' (tem formulário) | 'em_breve' (abre placeholder)
 * - tipoDb: valor da coluna `tipo` em solicitacoes_rh (só p/ requisições prontas)
 * - abertaATodos: qualquer colaborador logado abre (as demais são do gestor,
 *   coordenador e RH). A Ajuda de Custo abriu para todos em 23/12/2026; a
 *   aprovação dela vai para o superior direto de quem pede
 *   (supabase_migration_ajuda_custo_para_todos.sql).
 */
export const REQUISICOES = [
  { slug: 'mapeamento', label: 'Mapeamento', desc: 'Avaliação de Candidatos / Projetos', icon: ClipboardList, status: 'pronto', tipoDb: 'mapeamento' },
  { slug: 'nova-vaga', label: 'Nova Vaga', icon: UserPlus, status: 'pronto', tipoDb: 'nova_vaga' },
  { slug: 'formulario-contratacao', label: 'Formulário de Contratação', icon: FileText, status: 'pronto', tipoDb: 'formulario_contratacao' },
  { slug: 'ajuda-custo', label: 'Ajuda de Custo', icon: Wallet, status: 'pronto', tipoDb: 'ajuda_custo', abertaATodos: true },
  { slug: 'alteracao', label: 'Alteração de Cargo / Função', icon: TrendingUp, status: 'pronto', tipoDb: 'aumento_salario' },
  { slug: 'desligamento', label: 'Desligamento', icon: UserMinus, status: 'pronto', tipoDb: 'desligamento' },
];

export const getRequisicao = (slug) => REQUISICOES.find((r) => r.slug === slug);

// Perfis que abrem qualquer requisição. Os outros (usuário, admin, sem perfil)
// só abrem as marcadas com `abertaATodos`.
export const PERFIS_REQUISICAO_COMPLETA = ['gestor', 'coordenador', 'rh'];

export const requisicoesDoUsuario = (perfil) => (
  PERFIS_REQUISICAO_COMPLETA.includes(perfil)
    ? REQUISICOES
    : REQUISICOES.filter((r) => r.abertaATodos)
);

// Slug inexistente devolve true: a tela de requisição já manda de volta ao hub.
export const podeAbrirRequisicao = (perfil, slug) => {
  const req = getRequisicao(slug);
  if (!req) return true;
  return requisicoesDoUsuario(perfil).includes(req);
};
