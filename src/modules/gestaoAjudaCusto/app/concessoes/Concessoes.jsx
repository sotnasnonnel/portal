import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Search, Pencil, Ban, Inbox, RefreshCw, Trash2 } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import { Modal, Aviso, Carregando, Vazio, Campo, Situacao, Cabecalho } from '../components/ui';
import {
  EMPRESAS, STATUS_CONCESSAO, MIN_JUSTIFICATIVA, rotuloEmpresa, formatarMoeda,
} from '../../../../config/gestaoAjudaCusto';
import {
  listarConcessoes, atualizarConcessao, definirComplemento, cancelarConcessao, excluirConcessao, requisicoesAReceber, reprocessarRequisicao,
} from '../../lib/dados';
import { dataBr, dataHoraBr, normalizar, digitos } from '../../../fechamentoPj/lib/formato';
import TableScroll from '../../../../components/UI/TableScroll';
import './concessoes.css';

/** O que falta no cadastro de uma concessão ativa e o que isso trava. */
function pendencias(c) {
  if (c.status !== 'ativa') return [];
  const lista = [];
  if (!c.empresa) lista.push('Sem coligada: não pode ser encaminhada ao gestor');
  if (!c.cpf) lista.push('Sem CPF: fica incompleta na planilha de recarga do iFood');
  return lista;
}

const chaveBusca = (c) => normalizar([c.colaborador_nome, c.gestor_nome, c.obra, c.numero_requisicao].join(' '));

export default function Concessoes() {
  const { notificar } = useAjudaCusto();
  const [concessoes, setConcessoes] = useState(null);
  const [aReceber, setAReceber] = useState(null);
  const [erro, setErro] = useState('');
  const [erroReceber, setErroReceber] = useState('');
  const [status, setStatus] = useState('ativa');
  const [coligada, setColigada] = useState('');
  const [busca, setBusca] = useState('');
  const [editando, setEditando] = useState(null);
  const [cancelando, setCancelando] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [recebendo, setRecebendo] = useState(null);

  const carregarConcessoes = useCallback(() => listarConcessoes().then(
    (d) => { setConcessoes(d); setErro(''); },
    (e) => { setConcessoes((antes) => antes || []); setErro(e.message); },
  ), []);

  const carregarAReceber = useCallback(() => requisicoesAReceber().then(
    (d) => { setAReceber(d); setErroReceber(''); },
    (e) => { setAReceber((antes) => antes || []); setErroReceber(e.message); },
  ), []);

  useEffect(() => {
    carregarConcessoes();
    carregarAReceber();
  }, [carregarConcessoes, carregarAReceber]);

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    return (concessoes || []).filter((c) => {
      if (status && c.status !== status) return false;
      if (coligada === 'sem' && c.empresa) return false;
      if (coligada && coligada !== 'sem' && c.empresa !== coligada) return false;
      return !termo || chaveBusca(c).includes(termo);
    });
  }, [concessoes, status, coligada, busca]);

  const comPendencia = useMemo(
    () => (concessoes || []).filter((c) => pendencias(c).length > 0).length,
    [concessoes],
  );

  async function receber(r) {
    setRecebendo(r.solicitacao_id);
    try {
      const id = await reprocessarRequisicao(r.solicitacao_id);
      if (id) notificar(`Requisição nº ${r.numero} recebida.`);
      else notificar(`A requisição nº ${r.numero} ainda não pôde ser recebida (sem detalhe ou com aprovação pendente).`, 'alerta');
      await Promise.all([carregarConcessoes(), carregarAReceber()]);
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setRecebendo(null);
    }
  }

  if (concessoes === null) return <Carregando />;

  return (
    <>
      <Cabecalho
        titulo="Concessões"
        subtitulo="Chegam sozinhas de Requisições quando o último aprovador aprova a Ajuda de Custo. Aqui o DP completa o cadastro para os arquivos de pagamento."
        Icone={FileText}
      />

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {comPendencia > 0 && (
        <Aviso tipo="alerta">
          {comPendencia} concessão(ões) ativa(s) com cadastro incompleto. Sem coligada o item não segue ao gestor;
          sem CPF a linha da planilha de recarga do iFood fica incompleta.
        </Aviso>
      )}

      <div className="table-container">
        <div className="table-header">
          <div className="pj-toolbar ac-conc-toolbar">
            <div className="table-search">
              <Search size={16} />
              <input type="text" placeholder="Buscar por nome, gestor, obra ou nº da requisição"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação">
              {Object.entries(STATUS_CONCESSAO).map(([v, s]) => <option key={v} value={v}>{s.rotulo}</option>)}
              <option value="">Todas as situações</option>
            </select>
            <select className="form-select" value={coligada} onChange={(e) => setColigada(e.target.value)} aria-label="Coligada">
              <option value="">Todas as coligadas</option>
              {EMPRESAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
              <option value="sem">Sem coligada</option>
            </select>
            <span className="pj-toolbar-direita pj-sub">{filtradas.length} de {concessoes.length}</span>
          </div>
        </div>
        <TableScroll>
          <table className="data-table">
            <thead>
              <tr>
                <th>Beneficiário</th>
                <th>Gestor</th>
                <th>Coligada</th>
                <th>Obra</th>
                <th>Vigência</th>
                <th className="pj-direita">1ª competência</th>
                <th className="pj-direita">Valor mensal</th>
                <th>Requisição</th>
                <th>Situação</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {filtradas.map((c) => {
                const faltas = pendencias(c);
                return (
                  <tr key={c.id} className={faltas.length ? 'ac-conc-pendente' : ''}>
                    <td>
                      <strong>{c.colaborador_nome}</strong>
                      {c.cpf && <div className="pj-sub">CPF {c.cpf}</div>}
                    </td>
                    <td>{c.gestor_nome}</td>
                    <td>{c.empresa ? rotuloEmpresa(c.empresa) : <span className="ac-alterado">Sem coligada</span>}</td>
                    <td>{c.obra || '—'}</td>
                    <td className="pj-num">{dataBr(c.data_inicio)} a {dataBr(c.data_final)}</td>
                    <td className="pj-direita pj-num">{c.valor_primeira == null ? '—' : formatarMoeda(c.valor_primeira)}</td>
                    <td className="pj-direita">
                      <span className="pj-num pj-num--forte">{formatarMoeda(c.valor_mensal)}</span>
                      <div className="pj-sub pj-num">
                        Alim. {formatarMoeda(c.alimentacao)} · Mob. {formatarMoeda(c.mobilidade)} · Mor. {formatarMoeda(c.moradia)}
                        {Number(c.complemento) > 0 && <> · Compl. {formatarMoeda(c.complemento)}</>}
                      </div>
                    </td>
                    <td>
                      {c.numero_requisicao
                        ? <Link className="pj-link" to="/admin/solicitacoes">Nº {c.numero_requisicao}</Link>
                        : c.origem === 'replicacao' ? <span className="pj-sub">Replicada no Fechamento</span> : '—'}
                    </td>
                    <td>
                      <Situacao tipo="concessao" valor={c.status} />
                      {c.motivo_status && c.status !== 'ativa' && <div className="pj-sub">{c.motivo_status}</div>}
                      {faltas.map((f) => <div key={f} className="ac-alterado">{f}</div>)}
                    </td>
                    <td>
                      <div className="pj-acoes-linha">
                        <button type="button" className="btn-icon" title="Editar cadastro" aria-label="Editar cadastro"
                          onClick={() => setEditando(c)}>
                          <Pencil size={16} />
                        </button>
                        {c.status === 'ativa' && (
                          <button type="button" className="btn-icon" title="Cancelar concessão" aria-label="Cancelar concessão"
                            onClick={() => setCancelando(c)}>
                            <Ban size={16} />
                          </button>
                        )}
                        <button type="button" className="btn-icon" title="Excluir concessão" aria-label="Excluir concessão"
                          onClick={() => setExcluindo(c)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtradas.length && (
            <Vazio>{concessoes.length ? 'Nenhuma concessão com esses filtros.' : 'Nenhuma concessão recebida ainda.'}</Vazio>
          )}
        </TableScroll>
      </div>

      <div className="table-container">
        <div className="table-header">
          <div className="table-header-title"><Inbox size={16} /> Requisições aprovadas a receber</div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={carregarAReceber}>
            <RefreshCw size={14} /> Atualizar
          </button>
        </div>
        <p className="pj-sub ac-conc-nota">
          Requisições de Ajuda de Custo já aprovadas que não viraram concessão: aprovadas antes desta gestão existir,
          ou cujo recebimento automático falhou. &quot;Receber&quot; cria a concessão e lança nas competências abertas.
        </p>
        {erroReceber && <Aviso tipo="erro">{erroReceber}</Aviso>}
        {aReceber === null ? <Carregando /> : (
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Requisição</th>
                  <th>Beneficiário</th>
                  <th>Gestor</th>
                  <th>Aberta em</th>
                  <th>Falha</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {aReceber.map((r) => (
                  <tr key={r.solicitacao_id}>
                    <td><strong>Nº {r.numero}</strong></td>
                    <td>{r.colaborador_nome || '—'}</td>
                    <td>{r.gestor_nome || '—'}</td>
                    <td className="pj-num">{dataHoraBr(r.criada_em)}</td>
                    <td>{r.erro ? <span className="ac-alterado">{r.erro}</span> : '—'}</td>
                    <td className="pj-direita">
                      <button type="button" className="btn btn-primary btn-sm" disabled={recebendo !== null}
                        onClick={() => receber(r)}>
                        {recebendo === r.solicitacao_id ? 'Recebendo…' : 'Receber'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!aReceber.length && <Vazio>Nada a receber: toda requisição aprovada já é concessão.</Vazio>}
          </TableScroll>
        )}
      </div>

      {editando && (
        <ModalEditar
          concessao={editando}
          onFechar={() => setEditando(null)}
          onSalvo={async () => {
            setEditando(null);
            notificar('Cadastro atualizado.');
            await carregarConcessoes();
          }}
        />
      )}
      {excluindo && (
        <ModalExcluir
          concessao={excluindo}
          onFechar={() => setExcluindo(null)}
          onExcluida={async (n) => {
            setExcluindo(null);
            notificar(n ? `Concessão excluída com ${n} lançamento(s).` : 'Concessão excluída.');
            await Promise.all([carregarConcessoes(), carregarAReceber()]);
          }}
        />
      )}
      {cancelando && (
        <ModalCancelar
          concessao={cancelando}
          onFechar={() => setCancelando(null)}
          onCancelada={async () => {
            setCancelando(null);
            notificar('Concessão cancelada.');
            await carregarConcessoes();
          }}
        />
      )}
    </>
  );
}

/** Valor em reais digitado em pt-BR, zero ou positivo ("1.234,56"). Vazio = 0; NaN se inválido. */
function lerValor(texto) {
  let t = String(texto ?? '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Number(t);
}

function ModalEditar({ concessao: c, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    empresa: c.empresa || '', obra: c.obra || '', cpf: c.cpf || '', codigoRm: c.codigo_rm || '', centroCusto: c.centro_custo || '',
    complemento: Number(c.complemento) ? String(c.complemento).replace('.', ',') : '',
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const cpfInvalido = form.cpf && digitos(form.cpf).length !== 11;
  const complemento = lerValor(form.complemento);
  const complementoInvalido = Number.isNaN(complemento);

  async function salvar() {
    setSalvando(true);
    setErro('');
    try {
      await atualizarConcessao({ id: c.id, ...form });
      if (complemento !== Number(c.complemento || 0)) await definirComplemento(c.id, complemento);
      await onSalvo();
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo="Editar cadastro"
      subtitulo={`${c.colaborador_nome}${c.numero_requisicao ? ` · requisição nº ${c.numero_requisicao}` : ''}`}
      onFechar={onFechar}
      bloqueado={salvando}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={salvando || cpfInvalido || complementoInvalido}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </>
      )}
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <p className="pj-sub ac-conc-nota">
        Coligada e obra também seguem para os lançamentos que ainda não entraram em lote. O complemento entra no
        valor mensal e corrige os lançamentos que ainda estão com o DP; os que já foram ao gestor, ajuste na Conferência.
      </p>
      <div className="pj-form-grid">
        <Campo rotulo="Coligada" dica="Sem coligada o item não pode ser encaminhado ao gestor.">
          <select className="form-select" value={form.empresa} onChange={set('empresa')}>
            <option value="">Sem coligada</option>
            {EMPRESAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Obra">
          <input type="text" className="form-input" value={form.obra} onChange={set('obra')} />
        </Campo>
        <Campo rotulo="Compl. salário / Adic. 25% (R$)" dica="Mensal, somado ao valor. Vazio = sem complemento."
          erro={complementoInvalido ? 'Informe um valor válido, como 1.234,56.' : null}>
          <input type="text" className="form-input" inputMode="decimal" value={form.complemento}
            onChange={set('complemento')} placeholder="0,00" />
        </Campo>
        <Campo rotulo="CPF" dica="Necessário para a planilha de recarga do iFood." erro={cpfInvalido ? 'O CPF tem 11 dígitos.' : null}>
          <input type="text" className="form-input" inputMode="numeric" value={form.cpf} onChange={set('cpf')} />
        </Campo>
        <Campo rotulo="Código RM (fornecedor)" dica="Opcional: o TXT de recarga usa o fornecedor da recarga.">
          <input type="text" className="form-input" value={form.codigoRm} onChange={set('codigoRm')} />
        </Campo>
        <Campo rotulo="Centro de custo" dica="Opcional: o TXT de recarga usa o centro de custo dos parâmetros.">
          <input type="text" className="form-input" value={form.centroCusto} onChange={set('centroCusto')} />
        </Campo>
      </div>
    </Modal>
  );
}

function ModalCancelar({ concessao: c, onFechar, onCancelada }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const ok = motivo.trim().length >= MIN_JUSTIFICATIVA;

  async function salvar() {
    setSalvando(true);
    setErro('');
    try {
      await cancelarConcessao(c.id, motivo.trim());
      await onCancelada();
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo="Cancelar concessão"
      subtitulo={c.colaborador_nome}
      onFechar={onFechar}
      bloqueado={salvando}
      largura="sm"
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Voltar</button>
          <button type="button" className="btn btn-danger" onClick={salvar} disabled={!ok || salvando}>
            {salvando ? 'Cancelando…' : 'Cancelar concessão'}
          </button>
        </>
      )}
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Aviso tipo="alerta">
        Os lançamentos desta concessão que ainda não entraram em lote serão cancelados. Não dá para desfazer.
      </Aviso>
      <Campo rotulo="Motivo" obrigatorio dica={`Mínimo de ${MIN_JUSTIFICATIVA} caracteres.`}>
        <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </Modal>
  );
}

function ModalExcluir({ concessao: c, onFechar, onExcluida }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const ok = motivo.trim().length >= MIN_JUSTIFICATIVA;

  async function salvar() {
    setSalvando(true);
    setErro('');
    try {
      const n = await excluirConcessao(c.id, motivo.trim());
      await onExcluida(n);
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo="Excluir concessão"
      subtitulo={c.colaborador_nome}
      onFechar={onFechar}
      bloqueado={salvando}
      largura="sm"
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Voltar</button>
          <button type="button" className="btn btn-danger" onClick={salvar} disabled={!ok || salvando}>
            <Trash2 size={16} /> {salvando ? 'Excluindo…' : 'Excluir concessão'}
          </button>
        </>
      )}
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Aviso tipo="alerta">
        A concessão e todos os lançamentos dela saem da gestão. Não dá para desfazer. Se algum lançamento já foi para
        lote de pagamento, o sistema não deixa excluir: cancele a concessão.
      </Aviso>
      {c.numero_requisicao && (
        <p className="pj-sub">
          A requisição nº {c.numero_requisicao} volta para &quot;Requisições aprovadas a receber&quot; e pode ser recebida de novo.
        </p>
      )}
      <Campo rotulo="Motivo" obrigatorio dica={`Mínimo de ${MIN_JUSTIFICATIVA} caracteres. Fica na auditoria.`}>
        <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </Modal>
  );
}
