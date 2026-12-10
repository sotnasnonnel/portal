import { rotuloMes, STATUS_LANCAMENTO, STATUS_CONCESSAO, STATUS_LOTE } from '../../../../config/gestaoAjudaCusto';

// Peças de tela da Gestão de Ajuda de Custo. As genéricas (modal, aviso,
// toast, campo, cartão de número) são as do Fechamento PJ: as duas áreas
// vivem na Gestão de Pessoas e devem parecer a mesma coisa.
export { Modal, Aviso, Carregando, Vazio, Toast, Abas, Campo, StatCard } from '../../../fechamentoPj/app/components/ui';

const TABELAS = { lancamento: STATUS_LANCAMENTO, concessao: STATUS_CONCESSAO, lote: STATUS_LOTE };

// Tom do vocabulário (config) -> classe de badge do design system.
const CLASSE_TOM = { ok: 'aprovada', andamento: 'pendente', aberto: 'ac-badge-aberto', erro: 'reprovada', neutro: 'pj-neutro' };

export function Situacao({ tipo, valor }) {
  const s = TABELAS[tipo]?.[valor];
  return <span className={`badge ${CLASSE_TOM[s?.tom] || 'pj-neutro'}`}>{s?.rotulo || valor || '—'}</span>;
}

// Competência em exibição (topo das telas mensais).
export function SeletorMes({ competencias, valor, onTrocar }) {
  if (!competencias.length) return null;
  return (
    <label className="pj-seletor-comp">
      <span>Competência</span>
      <select className="form-select" value={valor || ''} onChange={(e) => onTrocar(e.target.value)}>
        {competencias.map((c) => (
          <option key={c.mes} value={c.mes}>
            {rotuloMes(c.mes)} · {c.status === 'aberta' ? 'aberta' : 'fechada'}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Cabeçalho padrão das telas: título, subtítulo e ações à direita. */
export function Cabecalho({ titulo, subtitulo, Icone, children }) {
  return (
    <div className="ac-cab">
      <div>
        <h1 className="page-title">{Icone && <Icone size={26} />} {titulo}</h1>
        {subtitulo && <p className="page-subtitle">{subtitulo}</p>}
      </div>
      {children && <div className="ac-cab-acoes">{children}</div>}
    </div>
  );
}
