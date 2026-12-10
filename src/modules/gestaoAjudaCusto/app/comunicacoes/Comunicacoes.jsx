import { useCallback, useEffect, useMemo, useState } from 'react';
import { Mail, Send, AlertTriangle } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import {
  Cabecalho, SeletorMes, Aviso, Carregando, Vazio, StatCard,
} from '../components/ui';
import { listarComunicacoes } from '../../lib/dados';
import { rotuloMes } from '../../../../config/gestaoAjudaCusto';
import TableScroll from '../../../../components/UI/TableScroll';
import './comunicacoes.css';

const TIPOS = {
  abertura: 'Abertura do mês',
  alerta: 'Alerta de prazo',
  provisionamento: 'Provisionamento',
  provisionamento_atualizado: 'Previsão atualizada',
};
const rotuloTipo = (t) => TIPOS[t] || t || '—';

const quando = (ts) => (ts
  ? new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—');

/** Monitoramento dos e-mails e alertas enviados (DRF §7). */
export default function Comunicacoes() {
  const { competencias, mes, setMes, carregando: carregandoComp } = useAjudaCusto();
  const [escopo, setEscopo] = useState('mes'); // mes | todos
  const [linhas, setLinhas] = useState(null);
  const [erro, setErro] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');

  const alvo = escopo === 'mes' ? mes : null;

  const carregar = useCallback(() => listarComunicacoes(alvo).then(
    (dados) => { setLinhas(dados); setErro(''); },
    (e) => { setErro(e.message); setLinhas([]); },
  ), [alvo]);

  useEffect(() => { carregar(); }, [carregar]);

  const visiveis = useMemo(() => (linhas || []).filter((c) => (
    (!filtroTipo || c.tipo === filtroTipo) && (!filtroStatus || c.status === filtroStatus)
  )), [linhas, filtroTipo, filtroStatus]);

  const enviados = (linhas || []).filter((c) => c.status === 'enviado').length;
  const falhas = (linhas || []).filter((c) => c.status === 'falha').length;

  if (carregandoComp) return <Carregando />;

  const mesPrevia = rotuloMes(mes) || 'MM/AAAA';

  return (
    <>
      <Cabecalho titulo="Comunicações" Icone={Mail}
        subtitulo="E-mails e alertas da Ajuda de Custo: o que saiu, para quem e o que falhou.">
        <select className="form-select" value={escopo} onChange={(e) => setEscopo(e.target.value)} aria-label="Período">
          <option value="mes">Só a competência</option>
          <option value="todos">Todas as competências</option>
        </select>
        {escopo === 'mes' && <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />}
      </Cabecalho>

      <Aviso tipo="info">
        Os alertas de prazo (D-x) são enviados pelo sistema todos os dias, conforme a régua definida em Prazos.
        O e-mail de provisionamento sai quando o DP confirma o provisionamento de um lote.
      </Aviso>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {linhas === null ? <Carregando /> : (
        <>
          <div className="pj-kpis pj-kpis--3">
            <StatCard rotulo="Total" valor={linhas.length} icone={<Mail size={18} />}
              ativo={!filtroStatus} onClick={() => setFiltroStatus('')} />
            <StatCard rotulo="Enviados" valor={enviados} icone={<Send size={18} />} tom="success"
              ativo={filtroStatus === 'enviado'} onClick={() => setFiltroStatus(filtroStatus === 'enviado' ? '' : 'enviado')} />
            <StatCard rotulo="Falhas" valor={falhas} icone={<AlertTriangle size={18} />} tom="danger"
              ativo={filtroStatus === 'falha'} onClick={() => setFiltroStatus(filtroStatus === 'falha' ? '' : 'falha')} />
          </div>

          <div className="table-container">
            <div className="table-header">
              <div className="table-header-title">Envios ({visiveis.length}/{linhas.length})</div>
              <div className="accm-filtros">
                <select className="form-select" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Tipo">
                  <option value="">Todos os tipos</option>
                  {Object.entries(TIPOS).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                </select>
                <select className="form-select" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} aria-label="Situação">
                  <option value="">Todas as situações</option>
                  <option value="enviado">Enviado</option>
                  <option value="falha">Falha</option>
                </select>
              </div>
            </div>
            {visiveis.length === 0 ? (
              <Vazio>{linhas.length ? 'Nenhum envio com estes filtros.' : 'Nenhum e-mail registrado ainda.'}</Vazio>
            ) : (
              <TableScroll>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Quando</th>
                      <th>Tipo</th>
                      {escopo === 'todos' && <th>Competência</th>}
                      <th>Destinatário</th>
                      <th>Assunto</th>
                      <th>Situação</th>
                      <th className="pj-direita">Tentativas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((c) => (
                      <tr key={c.id}>
                        <td className="pj-num">{quando(c.criado_em)}</td>
                        <td>{rotuloTipo(c.tipo)}</td>
                        {escopo === 'todos' && <td>{rotuloMes(c.competencia) || '—'}</td>}
                        <td className="accm-email">{c.destinatario_email || '—'}</td>
                        <td>{c.assunto || '—'}</td>
                        <td>
                          <span className={`badge ${c.status === 'falha' ? 'reprovada' : 'aprovada'}`}>
                            {c.status === 'falha' ? 'Falha' : 'Enviado'}
                          </span>
                          {c.erro && <div className="accm-erro">{c.erro}</div>}
                        </td>
                        <td className="pj-direita">{c.tentativas ?? 1}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </>
      )}

      <div className="pj-cartao">
        <h3>Prévia do e-mail de provisionamento</h3>
        <p>Enviado ao beneficiário e ao gestor quando o DP confirma o provisionamento do lote.</p>
        <div className="accm-previa">
          <div className="accm-previa-assunto">PHD | Ajuda de Custo provisionada — {mesPrevia}</div>
          <p>Olá, <span className="accm-campo">nome</span>.</p>
          <p>A Ajuda de Custo abaixo foi provisionada para pagamento:</p>
          <ul>
            <li>Competência: <b>{mesPrevia}</b></li>
            <li>Valor: <span className="accm-campo">valor aprovado</span></li>
            <li>Previsão de pagamento: <span className="accm-campo">data prevista do lote</span></li>
          </ul>
          <p className="accm-destaque">
            Esta data é uma previsão de pagamento, não a confirmação do crédito na conta.
          </p>
          <p>Dúvidas: fale com o Departamento Pessoal.</p>
        </div>
      </div>
    </>
  );
}
