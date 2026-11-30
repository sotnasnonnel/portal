import { useEffect, useState } from 'react';
import { Building2, Loader2, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isSuperAdmin } from '../../config/superAdmin';
import { contratosSemCliente, gravarClientesDosContratos } from '../../services/contratosPortal';
import './ContratosHome.css';

/**
 * Faixa de manutenção do cadastro de contratos, na Home e SÓ para o super admin
 * (config/superAdmin.js).
 *
 * O que ela resolve: horas_projetos tem o código da obra mas não sempre o nome
 * do cliente, porque é mantida à mão desde a carga de 2026-07-23. Isso aparece
 * em todo seletor de obra do portal, que mostra "AURA-CT03-BORB" pelado onde
 * poderia mostrar "AURA-CT03-BORB — AURA MINERALS". O organograma sabe o nome;
 * faltava alguém copiá-lo.
 *
 * APARECE SÓ QUANDO HÁ O QUE FAZER. Zerado, falhando ou ainda carregando, não
 * renderiza nada: a Home é a tela que todo mundo abre todo dia, e uma faixa de
 * manutenção parada ali vira moldura — a pessoa para de vê-la justamente quando
 * ela tiver algo a dizer.
 *
 * Preenche cliente VAZIO e nada mais: não cria obra, não arquiva, não corrige
 * grafia. A lista do que vai mudar abre antes de gravar, em "ver os N".
 */
export default function ContratosHome() {
  const { user } = useAuth();
  const souSuper = isSuperAdmin(user);

  const [mudancas, setMudancas] = useState(null);   // null = carregando/indisponível
  const [aberto, setAberto] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [gravadas, setGravadas] = useState(0);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!souSuper) return undefined;
    let vivo = true;
    contratosSemCliente()
      .then((m) => { if (vivo) setMudancas(m); })
      // Falha aqui não pode derrubar a Home nem virar aviso: a faixa só não
      // aparece. Ela é conveniência, não alerta.
      .catch(() => { if (vivo) setMudancas([]); });
    return () => { vivo = false; };
  }, [souSuper]);

  async function atualizar() {
    setGravando(true);
    setErro('');
    try {
      const n = await gravarClientesDosContratos(mudancas);
      setGravadas(n);
      setMudancas([]);
      setAberto(false);
    } catch (e) {
      setErro(e?.message || 'Não foi possível atualizar.');
    } finally {
      setGravando(false);
    }
  }

  if (!souSuper) return null;

  // Acabou de gravar: confirma o que foi feito e para aí. Some no próximo
  // carregamento da Home, porque não haverá mais nada pendente.
  if (gravadas > 0) {
    return (
      <div className="ctr-faixa is-ok" role="status">
        <Check size={15} aria-hidden="true" />
        <span>
          <strong>{gravadas}</strong>
          {gravadas === 1 ? ' contrato atualizado' : ' contratos atualizados'} com o cliente do organograma.
        </span>
      </div>
    );
  }

  if (!mudancas || mudancas.length === 0) return null;

  return (
    <div className="ctr-faixa">
      <div className="ctr-linha">
        <Building2 size={15} className="ctr-icone" aria-hidden="true" />
        <span className="ctr-texto">
          <strong>{mudancas.length}</strong>
          {mudancas.length === 1 ? ' contrato está' : ' contratos estão'} sem o nome do cliente, e o
          organograma sabe qual é.
        </span>
        <button
          type="button"
          className="ctr-ver"
          onClick={() => setAberto((a) => !a)}
          aria-expanded={aberto}
        >
          {aberto ? 'esconder' : `ver os ${mudancas.length}`}
          {aberto ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
        <button type="button" className="ctr-btn" onClick={atualizar} disabled={gravando}>
          {gravando ? <Loader2 size={14} className="ctr-spin" aria-hidden="true" /> : null}
          {gravando ? 'Atualizando…' : 'Atualizar contratos'}
        </button>
      </div>

      {erro ? <p className="ctr-erro" role="alert">{erro}</p> : null}

      {aberto ? (
        <ul className="ctr-lista">
          {mudancas.map((m) => (
            <li key={m.id}>
              <code>{m.nome}</code>
              <span aria-hidden="true">→</span>
              <span className="ctr-cliente">{m.cliente}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
