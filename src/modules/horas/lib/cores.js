// Paleta da marca usada para colorir os projetos (o "pill" na tabela e o gráfico).
export const CORES = ['#C44A28', '#26405d', '#00a49a', '#b85236', '#F59E0B', '#9a3412', '#64748b', '#10B981'];

// Cor por produto do organograma, para a obra importada nascer com a cor do seu
// produto em vez de todas iguais. Mesmo de-para da carga inicial
// (supabase/supabase_migration_carga_projetos_organograma.sql), dentro da paleta
// acima. Produto desconhecido ou vazio (centros corporativos) cai no cinza.
const COR_POR_PRODUTO = {
  GERE: '#26405d',
  PLAN: '#00a49a',
  LPS: '#C44A28',
  EXCE: '#F59E0B',
  CONST: '#b85236',
  BIM: '#9a3412',
};

export const corDoProduto = (produto) => COR_POR_PRODUTO[String(produto || '').trim().toUpperCase()] || '#64748b';
