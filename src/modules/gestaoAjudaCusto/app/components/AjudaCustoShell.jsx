import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../../contexts/AuthContext';
import { ehDpAjudaCusto } from '../../../../config/gestaoAjudaCusto';
import { listarCompetencias } from '../../lib/dados';
import { AjudaCustoContext } from './contexto';
import { Toast } from './ui';
import '../../../../components/UI/Components.css';
import '../../../../pages/Admin/Admin.css';
import '../../../fechamentoPj/fechamentoPj.css';
import '../../ajudaCusto.css';

const CHAVE_MES = 'gestaoAjudaCusto:mes';
const lerMesSalvo = () => {
  try { return localStorage.getItem(CHAVE_MES); } catch { return null; }
};

/**
 * Casca da Gestão de Ajuda de Custo (Gestão de Pessoas).
 *
 * Carrega as competências e guarda a que está em exibição (?mes=AAAA-MM na
 * URL vence: é o link que a notificação do gestor traz). As telas pedem
 * recarregar() depois de gravar.
 */
export default function AjudaCustoShell() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [competencias, setCompetencias] = useState(null);
  const [erro, setErro] = useState('');
  const [mesEscolhido, setMesEscolhido] = useState(() => params.get('mes') || lerMesSalvo());
  const [toast, setToast] = useState(null);

  const recarregar = useCallback(() => listarCompetencias().then(
    (c) => { setCompetencias(c); setErro(''); },
    (e) => setErro(e.message || 'Falha ao carregar a Gestão de Ajuda de Custo.'),
  ), []);

  useEffect(() => { recarregar(); }, [recarregar]);

  const setMes = useCallback((m) => {
    setMesEscolhido(m);
    try { localStorage.setItem(CHAVE_MES, m); } catch { /* sem storage */ }
  }, []);

  // Sem escolha válida: a aberta mais recente, senão a mais recente.
  const mes = useMemo(() => {
    const lista = competencias || [];
    if (lista.some((c) => c.mes === mesEscolhido)) return mesEscolhido;
    return (lista.find((c) => c.status === 'aberta') || lista[0])?.mes || null;
  }, [competencias, mesEscolhido]);

  const notificar = useCallback((mensagem, tipo = 'sucesso') => {
    setToast({ mensagem, tipo, id: Date.now() });
  }, []);

  const valor = useMemo(() => {
    const competenciaAtual = (competencias || []).find((c) => c.mes === mes) || null;
    return {
      user,
      ehDp: ehDpAjudaCusto(user),
      competencias: competencias || [],
      carregando: competencias === null && !erro,
      erro,
      mes,
      setMes,
      competenciaAtual,
      aberta: competenciaAtual?.status === 'aberta',
      recarregar,
      notificar,
    };
  }, [user, competencias, erro, mes, setMes, recarregar, notificar]);

  return (
    <AjudaCustoContext.Provider value={valor}>
      <div className="admin-page pj-root ac-root animate-fade-in-up">
        {erro && competencias === null ? <div className="pj-aviso pj-aviso--erro">{erro}</div> : <Outlet />}
      </div>
      {toast && <Toast key={toast.id} {...toast} onFim={() => setToast(null)} />}
    </AjudaCustoContext.Provider>
  );
}
