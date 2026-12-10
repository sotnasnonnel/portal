import { createContext, useContext } from 'react';

// Estado comum da Gestão de Ajuda de Custo (ver AjudaCustoShell):
// { user, ehDp, competencias, mes, setMes, competenciaAtual, aberta,
//   recarregar, notificar(mensagem, tipo), carregando, erro }
export const AjudaCustoContext = createContext(null);

export function useAjudaCusto() {
  const ctx = useContext(AjudaCustoContext);
  if (!ctx) throw new Error('useAjudaCusto fora do AjudaCustoShell');
  return ctx;
}
