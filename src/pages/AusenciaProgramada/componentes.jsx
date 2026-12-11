import { useEffect, useMemo, useState } from 'react';
import { X, AlertTriangle, Info } from 'lucide-react';
import {
  SITUACAO_LABEL, badgeClasse, diasCorridos, fimPorDias, fmtDataBr, periodoSugerido,
  rotuloPeriodo, situacaoPeriodo, statusLabel, validarPedido, diaISO,
  antecipacaoLivre, temAntecipacao, textoAntecipacao, validarAntecipacao,
} from '../../config/ausenciaProgramada';

// Mesma lista da tela de Cadastro (AdminCadastro/AdminListagem). Repetida e não
// importada porque aquelas telas são do módulo de colaboradores; quando isso
// virar config compartilhada, os três pontos passam a ler do mesmo lugar.
const FORMATO_OPCOES = ['CLT', 'PJ', 'Sócio Cotista', 'Diretoria'];

// `icone` chega como elemento pronto (<CalendarDays size={22} />): o projeto não
// usa eslint-plugin-react, e um componente recebido por prop seria acusado de
// variável não usada.
export function StatCard({ tom, icone, valor, rotulo, data = false, ativo = false, onClick }) {
  return (
    <div className={`stat-card ${tom} ${ativo ? 'is-active' : ''}`} onClick={onClick}>
      <div className="stat-card-header">
        <div className="stat-card-icon">{icone}</div>
      </div>
      <div className={`stat-card-value ${data ? 'ap-stat-data' : ''}`}>{valor}</div>
      <div className="stat-card-label">{rotulo}</div>
    </div>
  );
}

export function StatusBadge({ s }) {
  return (
    <>
      <span className={`badge ${badgeClasse(s)}`}>{statusLabel(s)}</span>
      {s.fora_do_prazo && s.status !== 'cancelada' && <span className="ap-tag-prazo">Fora do prazo</span>}
    </>
  );
}

export function SituacaoPeriodo({ periodo }) {
  const sit = situacaoPeriodo(periodo);
  if (!sit) return null;
  return (
    <>
      <span className={`ap-situacao ap-situacao--${sit}`}>{SITUACAO_LABEL[sit]}</span>
      {temAntecipacao(periodo) && (
        <div className="ap-sub" title={periodo.antecipacao_motivo || ''}>
          Antecipado: {textoAntecipacao(periodo)}
        </div>
      )}
    </>
  );
}

export function Alerta({ tipo = 'info', children }) {
  const Icone = tipo === 'info' || tipo === 'ok' ? Info : AlertTriangle;
  return (
    <div className={`ap-alerta ap-alerta--${tipo}`}>
      <Icone size={16} />
      <div>{children}</div>
    </div>
  );
}

function Modal({ titulo, onClose, bloqueado = false, children, rodape }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !bloqueado) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, bloqueado]);

  return (
    <div className="modal-overlay" onClick={() => !bloqueado && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">{titulo}</span>
          <button className="modal-close" onClick={onClose} disabled={bloqueado} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {rodape && <div className="modal-footer">{rodape}</div>}
      </div>
    </div>
  );
}

// Motivo obrigatório (reprovação, cancelamento pelo gestor/RH) ou opcional.
export function ModalMotivo({
  titulo, descricao, rotulo, confirmar, obrigatorio = true, perigo = true, onClose, onConfirm,
}) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function enviar() {
    if (obrigatorio && !motivo.trim()) return setErro('Informe o motivo.');
    setErro('');
    setSalvando(true);
    try {
      await onConfirm(motivo.trim());
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo={titulo}
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Voltar</button>
          <button className={`btn ${perigo ? 'btn-danger' : 'btn-primary'}`} onClick={enviar} disabled={salvando}>
            {salvando ? 'Salvando...' : confirmar}
          </button>
        </>
      )}
    >
      {descricao && <p className="ap-modal-sub">{descricao}</p>}
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      <div className="form-group">
        <label className="form-label">{rotulo}{obrigatorio ? '' : ' (opcional)'}</label>
        <textarea className="form-input" rows={3} value={motivo}
          onChange={(e) => setMotivo(e.target.value)} autoFocus />
      </div>
    </Modal>
  );
}

// Novo pedido ou edição de rascunho. `mod` é o descritor do módulo (ausência
// programada ou folga de campo); `periodos` são os MEUS períodos (com saldo
// calculado); `minhas` são as minhas solicitações, para a sobreposição.
export function ModalPedido({ mod, periodos, minhas, rascunho = null, aprovador, onClose, onSalvar }) {
  const hoje = diaISO();
  const [inicio, setInicio] = useState(rascunho?.data_inicio || '');
  const [modo, setModo] = useState('dias');
  const [qtd, setQtd] = useState(rascunho ? String(rascunho.dias) : '');
  const [fimManual, setFimManual] = useState(rascunho?.data_fim || '');
  const [periodoId, setPeriodoId] = useState(rascunho?.periodo_id || '');
  const [observacao, setObservacao] = useState(rascunho?.observacao || '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const fim = modo === 'dias' ? fimPorDias(inicio, qtd) : fimManual;

  // Sugere o período de data limite mais próxima assim que a data de início
  // é escolhida — a pessoa ainda pode trocar.
  const sugerido = useMemo(() => (inicio ? periodoSugerido(periodos, inicio) : null), [periodos, inicio]);
  const periodoEscolhido = periodos.find((p) => p.id === periodoId) || null;
  const periodoAtivo = periodoEscolhido || sugerido;

  // Na edição de um rascunho, o saldo do período não conta o próprio rascunho
  // (rascunho não reserva saldo), então o saldo da lista já está certo.
  const validacao = validarPedido({
    periodo: periodoAtivo, inicio, fim, idAtual: rascunho?.id, outras: minhas, hoje,
  });

  // Períodos que ainda fazem sentido escolher: com saldo e dentro da data limite
  // (o fora do prazo continua possível — o aviso aparece).
  const opcoes = periodos.filter((p) => p.saldo > 0 || p.id === periodoId);

  async function salvar(enviar) {
    if (enviar && !validacao.ok) return setErro('Corrija os pontos acima antes de enviar.');
    if (!enviar && (!inicio || !fim || !periodoAtivo)) {
      return setErro('Para guardar o rascunho, informe o período, a data de início e o fim.');
    }
    setErro('');
    setSalvando(true);
    try {
      await onSalvar({
        id: rascunho?.id || null,
        periodoId: periodoAtivo.id,
        inicio,
        fim,
        observacao: observacao.trim(),
        enviar,
      });
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  const mostrarValidacao = Boolean(inicio && fim);

  return (
    <Modal
      titulo={rascunho ? `Rascunho #${rascunho.numero}` : `Nova ${mod.nomeMinusculo}`}
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Fechar</button>
          <button className="btn btn-secondary" onClick={() => salvar(false)} disabled={salvando}>
            Guardar rascunho
          </button>
          <button className="btn btn-primary" onClick={() => salvar(true)}
            disabled={salvando || (mostrarValidacao && !validacao.ok)}>
            {salvando ? 'Enviando...' : 'Enviar para aprovação'}
          </button>
        </>
      )}
    >
      <p className="ap-modal-sub">
        {aprovador
          ? <>O pedido vai para <strong>{aprovador.nome}</strong>, seu gestor direto.</>
          : 'Não encontramos seu gestor direto no cadastro: o pedido será decidido pelo RH.'}
      </p>

      <div className="ap-form-linha">
        <div className="form-group">
          <label className="form-label">Data de início</label>
          <input className="form-input" type="date" min={hoje} value={inicio}
            onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div className="form-group">
          <div className="ap-modo" role="tablist">
            <button type="button" className={`filter-chip ${modo === 'dias' ? 'active' : ''}`}
              onClick={() => setModo('dias')}>Quantidade de dias</button>
            <button type="button" className={`filter-chip ${modo === 'fim' ? 'active' : ''}`}
              onClick={() => { setModo('fim'); if (!fimManual && fim) setFimManual(fim); }}>Data fim</button>
          </div>
          {modo === 'dias' ? (
            <input className="form-input" type="number" min={1} step={1} value={qtd}
              placeholder="Ex.: 14" onChange={(e) => setQtd(e.target.value)} />
          ) : (
            <input className="form-input" type="date" min={inicio || hoje} value={fimManual}
              onChange={(e) => { setFimManual(e.target.value); setQtd(String(diasCorridos(inicio, e.target.value) || '')); }} />
          )}
        </div>
      </div>

      <div className="form-group">
        <label className="form-label">Período de referência</label>
        <select className="form-select" value={periodoAtivo?.id || ''} onChange={(e) => setPeriodoId(e.target.value)}>
          <option value="" disabled>Escolha o período</option>
          {opcoes.map((p) => (
            <option key={p.id} value={p.id}>
              {rotuloPeriodo(p)} · saldo {p.saldo} dia(s) · data limite {fmtDataBr(p.data_limite)}
              {temAntecipacao(p, hoje) && ` · ${antecipacaoLivre(p)} dia(s) antecipados desde ${fmtDataBr(p.antecipado_a_partir)}`}
            </option>
          ))}
        </select>
        <div className="form-hint">
          Dias corridos. Dá para dividir o saldo em mais de um pedido (ex.: 14 + 7).
        </div>
      </div>

      {mostrarValidacao && (
        <div className="ap-resumo-pedido">
          <span>De <strong>{fmtDataBr(inicio)}</strong> a <strong>{fmtDataBr(fim)}</strong></span>
          <span><strong>{validacao.dias}</strong> dia(s)</span>
          {periodoAtivo && (
            <span>Saldo depois do pedido: <strong>{Math.max(0, periodoAtivo.saldo - validacao.dias)}</strong></span>
          )}
        </div>
      )}

      {mostrarValidacao && validacao.erros.length > 0 && (
        <Alerta tipo="erro">
          <ul>{validacao.erros.map((m) => <li key={m}>{m}</li>)}</ul>
        </Alerta>
      )}
      {mostrarValidacao && validacao.avisos.map((m) => <Alerta key={m} tipo="aviso">{m}</Alerta>)}

      <div className="form-group">
        <label className="form-label">Observação (opcional)</label>
        <textarea className="form-input" rows={2} value={observacao}
          onChange={(e) => setObservacao(e.target.value)} />
      </div>

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </Modal>
  );
}

/**
 * RH edita um lançamento APROVADO (pedido do Maicon, 30/11/2026: "editar os
 * aprovados a acontecer; o Daniel não tirou, então volto os 7 dias para o
 * saldo").
 *
 * Duas saídas, as mesmas da vida real:
 *  - a ausência mudou de data ou ficou menor → troca início e fim
 *    (ausencia_editar_lancamento); a diferença volta para o saldo;
 *  - a ausência não vai acontecer → cancela o lançamento (ausencia_cancelar);
 *    todos os dias voltam.
 * O saldo não é editado à mão em nenhum dos casos: ele é a conta dos
 * lançamentos, e as datas valem para outras telas (o SLA dos chamados pausa
 * na ausência).
 */
export function ModalLancamento({ lancamento: l, onClose, onSalvar, onCancelarLancamento }) {
  const [inicio, setInicio] = useState(l.data_inicio);
  const [fim, setFim] = useState(l.data_fim);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false);

  const dias = diasCorridos(inicio, fim);
  const mudou = inicio !== l.data_inicio || fim !== l.data_fim;
  // saldo_periodo já desconta este lançamento; devolve os dias dele e tira os novos.
  const saldoDepois = (l.saldo_periodo ?? 0) + l.dias - dias;

  async function executar(acao) {
    if (!motivo.trim()) return setErro('Informe o motivo.');
    setErro('');
    setSalvando(true);
    try {
      await acao();
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  function salvar() {
    if (!inicio || !fim) return setErro('Informe a data de início e a data fim.');
    if (fim < inicio) return setErro('A data fim não pode ser anterior à data de início.');
    if (!mudou) return setErro('As datas não mudaram.');
    if (saldoDepois < 0) return setErro(`O período não tem saldo para ${dias} dia(s).`);
    return executar(() => onSalvar({ inicio, fim, motivo: motivo.trim() }));
  }

  function cancelar() {
    if (!confirmandoCancelamento) {
      if (!motivo.trim()) return setErro('Informe o motivo.');
      setErro('');
      return setConfirmandoCancelamento(true);
    }
    return executar(() => onCancelarLancamento(motivo.trim()));
  }

  return (
    <Modal
      titulo={`Editar lançamento #${l.numero}`}
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Voltar</button>
          <button className="btn btn-danger" onClick={cancelar} disabled={salvando}>
            {confirmandoCancelamento ? `Confirmar: devolver ${l.dias} dia(s)` : 'Não vai acontecer'}
          </button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando || !mudou}>
            {salvando ? 'Salvando...' : 'Salvar datas'}
          </button>
        </>
      )}
    >
      <p className="ap-modal-sub">
        {l.colaborador_nome} · período {rotuloPeriodo(l)} · hoje {fmtDataBr(l.data_inicio)} a {fmtDataBr(l.data_fim)} ({l.dias} dia(s))
        {l.origem === 'importacao' ? ' · importado da planilha' : ''}
      </p>
      <Alerta tipo="info">
        Ausência remarcada ou menor: troque as datas, e a diferença volta para o saldo.
        Se ela não vai acontecer, use <strong>Não vai acontecer</strong>: os {l.dias} dia(s) voltam
        para o saldo e o lançamento fica no histórico como cancelado.
      </Alerta>

      <div className="ap-form-linha">
        <div className="form-group">
          <label className="form-label">Data de início</label>
          <input className="form-input" type="date" value={inicio}
            onChange={(e) => { setInicio(e.target.value); setConfirmandoCancelamento(false); }} />
        </div>
        <div className="form-group">
          <label className="form-label">Data fim</label>
          <input className="form-input" type="date" min={inicio} value={fim}
            onChange={(e) => { setFim(e.target.value); setConfirmandoCancelamento(false); }} />
        </div>
      </div>

      {mudou && dias > 0 && (
        <div className="ap-resumo-pedido">
          <span>De <strong>{fmtDataBr(inicio)}</strong> a <strong>{fmtDataBr(fim)}</strong></span>
          <span><strong>{dias}</strong> dia(s)</span>
          <span>Saldo do período depois: <strong>{saldoDepois}</strong></span>
        </div>
      )}
      {mudou && fim > l.data_limite && (
        <Alerta tipo="aviso">O fim passa da data limite do período ({fmtDataBr(l.data_limite)}).</Alerta>
      )}

      <div className="form-group">
        <label className="form-label">Motivo</label>
        <input className="form-input" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex.: a pessoa não saiu em 13/11; remarcado para janeiro" />
        <div className="form-hint">Fica registrado no lançamento e vai no aviso ao colaborador.</div>
      </div>

      {confirmandoCancelamento && (
        <Alerta tipo="erro">
          Confirme no botão vermelho: o lançamento #{l.numero} será cancelado e {l.dias} dia(s)
          voltam para o saldo.
        </Alerta>
      )}
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </Modal>
  );
}

// RH: corrige um período ou cadastra um novo (`periodo` null + `colaborador`).
/**
 * Corrigir/cadastrar período — e, junto, os dois campos do CADASTRO que o RH
 * mais precisa corrigir enquanto confere saldo: modalidade e gestor (pedido do
 * Maicon, 29/09/2026).
 *
 * `pessoas` vazio some com essa parte: a Folga de Campo usa o mesmo modal e não
 * tem essa edição.
 */
/**
 * RH corrige os dias TIRADOS de um período.
 *
 * "Tirados" não é um número gravado: é a soma dos lançamentos aprovados que já
 * terminaram. Por isso a correção é feita em cada lançamento — as datas dele
 * dizem quando a pessoa esteve fora, e isso vale para outras telas também.
 * 0 cancela o lançamento; um número menor encurta a partir do mesmo início.
 */
export function ModalTirados({ periodo, lancamentos, onClose, onSalvar }) {
  const [dias, setDias] = useState(() => Object.fromEntries(
    lancamentos.map((l) => [l.id, String(l.dias)]),
  ));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const valido = (l) => {
    const n = Number(dias[l.id]);
    return dias[l.id] !== '' && Number.isInteger(n) && n >= 0;
  };
  const alteracoes = lancamentos
    .filter((l) => valido(l) && Number(dias[l.id]) !== l.dias)
    .map((l) => ({ lancamento: l, dias: Number(dias[l.id]) }));
  const total = lancamentos.reduce((s, l) => s + (valido(l) ? Number(dias[l.id]) : l.dias), 0);

  async function salvar() {
    const invalido = lancamentos.find((l) => !valido(l));
    if (invalido) return setErro(`Dias inválidos no lançamento #${invalido.numero}.`);
    if (!alteracoes.length) return setErro('Nenhum lançamento foi alterado.');
    if (!motivo.trim()) return setErro('Informe o motivo da correção.');
    setErro('');
    setSalvando(true);
    try {
      await onSalvar(alteracoes, motivo.trim());
    } catch (e) {
      setErro(e?.message || 'Falha ao corrigir.');
      setSalvando(false);
    }
  }

  const ficaComo = (l) => {
    if (!valido(l)) return '—';
    const n = Number(dias[l.id]);
    if (n === 0) return 'Cancelado';
    if (n === l.dias) return 'Sem mudança';
    return `${fmtDataBr(l.data_inicio)} a ${fmtDataBr(fimPorDias(l.data_inicio, n))}`;
  };

  return (
    <Modal
      titulo="Corrigir dias tirados"
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Voltar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </>
      )}
    >
      <p className="ap-modal-sub">
        {periodo.colaborador_nome} · período {rotuloPeriodo(periodo)} · tirados hoje {periodo.dias_tirados} dia(s)
      </p>
      <Alerta tipo="info">
        Informe quantos dias a pessoa de fato tirou em cada lançamento. <strong>0</strong> cancela o
        lançamento; um número menor encurta a ausência a partir do mesmo início. Os dias voltam
        para o saldo.
      </Alerta>

      <table className="data-table">
        <thead>
          <tr><th>Lançamento</th><th>Datas</th><th className="ap-num">Dias tirados</th><th>Fica</th></tr>
        </thead>
        <tbody>
          {lancamentos.map((l) => (
            <tr key={l.id}>
              <td>
                #{l.numero}
                <div className="ap-sub">{l.origem === 'importacao' ? 'Importado da planilha' : 'Pedido no portal'}</div>
              </td>
              <td>{fmtDataBr(l.data_inicio)} a {fmtDataBr(l.data_fim)}</td>
              <td className="ap-num">
                <input className="form-input" type="number" min={0} step={1} style={{ maxWidth: 90 }}
                  aria-label={`Dias tirados no lançamento ${l.numero}`}
                  value={dias[l.id]} onChange={(e) => setDias((d) => ({ ...d, [l.id]: e.target.value }))} />
              </td>
              <td>{ficaComo(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ap-sub">Total tirado depois da correção: <strong>{total}</strong> dia(s).</p>

      <div className="form-group">
        <label className="form-label">Motivo da correção</label>
        <input className="form-input" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex.: lançamento da planilha, a pessoa não chegou a sair" />
      </div>

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </Modal>
  );
}

export function ModalPeriodo({
  periodo = null, colaborador = null, pessoas = [], onClose, onSalvar, onSalvarCadastro,
}) {
  const novo = !periodo;
  const alvoId = periodo?.colaborador_id || colaborador?.id || null;
  const pessoa = pessoas.find((p) => p.id === alvoId) || null;
  // Só o que foi MEXIDO fica no estado; o resto se lê da pessoa. Guardar uma
  // cópia do cadastro exigiria um efeito para recarregá-la quando a lista de
  // pessoas chegasse — e o campo ficaria em branco até lá.
  const [cad, setCad] = useState({});
  const formatoAtual = cad.formato ?? (pessoa?.formato || '');
  const superiorAtual = cad.superior ?? (pessoa?.superior_id || '');
  const [f, setF] = useState(() => ({
    inicio_periodo: periodo?.inicio_periodo || colaborador?.data_admissao || '',
    fim_periodo: periodo?.fim_periodo || '',
    data_inicial: periodo?.data_inicial || '',
    data_limite: periodo?.data_limite || '',
    dias_direito: String(periodo?.dias_direito ?? 21),
    dias_ajuste: String(periodo?.dias_ajuste ?? 0),
    ajuste_motivo: periodo?.ajuste_motivo || '',
    observacao: periodo?.observacao || '',
  }));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  // No cadastro, a janela segue a regra padrão a partir do início do período.
  function preencherPadrao() {
    if (!f.inicio_periodo) return;
    const [y, m, d] = f.inicio_periodo.split('-');
    const mais = (n) => `${Number(y) + n}-${m}-${d}`;
    setF((x) => ({ ...x, fim_periodo: mais(1), data_inicial: mais(1), data_limite: mais(2) }));
  }

  async function salvar() {
    const direito = Number(f.dias_direito);
    const ajuste = Number(f.dias_ajuste || 0);
    if (!f.inicio_periodo || !f.fim_periodo || !f.data_inicial || !f.data_limite) {
      return setErro('Preencha as quatro datas.');
    }
    if (f.fim_periodo <= f.inicio_periodo) return setErro('O fim do período deve ser depois do início.');
    if (f.data_limite < f.data_inicial) return setErro('A data limite não pode ser anterior à data inicial.');
    if (!Number.isInteger(direito) || direito < 0) return setErro('Dias de direito inválidos.');
    if (!Number.isInteger(ajuste)) return setErro('O ajuste deve ser um número inteiro (pode ser negativo).');
    if (ajuste !== 0 && !f.ajuste_motivo.trim()) return setErro('Informe o motivo do ajuste.');
    setErro('');
    setSalvando(true);
    try {
      // O cadastro vai primeiro: se ele falhar (um ciclo no organograma, por
      // exemplo), o período não fica salvo pela metade.
      if (onSalvarCadastro && pessoa && (
        formatoAtual !== (pessoa.formato || '') || superiorAtual !== (pessoa.superior_id || '')
      )) {
        await onSalvarCadastro(pessoa.id, {
          formato: formatoAtual || null,
          superiorId: superiorAtual || null,
          limparSuperior: !superiorAtual && !!pessoa.superior_id,
        });
      }
      await onSalvar({
        ...(novo ? { colaborador_id: colaborador.id } : {}),
        inicio_periodo: f.inicio_periodo,
        fim_periodo: f.fim_periodo,
        data_inicial: f.data_inicial,
        data_limite: f.data_limite,
        dias_direito: direito,
        dias_ajuste: ajuste,
        ajuste_motivo: ajuste !== 0 ? f.ajuste_motivo.trim() : null,
        observacao: f.observacao.trim() || null,
      });
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  const nome = periodo?.colaborador_nome || colaborador?.nome;

  return (
    <Modal
      titulo={novo ? 'Cadastrar período' : 'Corrigir período'}
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Voltar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </>
      )}
    >
      <p className="ap-modal-sub">
        {nome}
        {periodo && <> · saldo atual {periodo.saldo} dia(s)</>}
      </p>

      <div className="ap-form-linha">
        <div className="form-group">
          <label className="form-label">Início do período</label>
          <input className="form-input" type="date" value={f.inicio_periodo}
            onChange={set('inicio_periodo')} onBlur={() => novo && !f.fim_periodo && preencherPadrao()} />
        </div>
        <div className="form-group">
          <label className="form-label">Fim do período</label>
          <input className="form-input" type="date" value={f.fim_periodo} onChange={set('fim_periodo')} />
        </div>
        <div className="form-group">
          <label className="form-label">Data inicial (pode usar a partir de)</label>
          <input className="form-input" type="date" value={f.data_inicial} onChange={set('data_inicial')} />
        </div>
        <div className="form-group">
          <label className="form-label">Data limite</label>
          <input className="form-input" type="date" value={f.data_limite} onChange={set('data_limite')} />
        </div>
        <div className="form-group">
          <label className="form-label">Dias de direito</label>
          <input className="form-input" type="number" min={0} step={1} value={f.dias_direito} onChange={set('dias_direito')} />
        </div>
        <div className="form-group">
          <label className="form-label">Ajuste de saldo (+/−)</label>
          <input className="form-input" type="number" step={1} value={f.dias_ajuste} onChange={set('dias_ajuste')} />
        </div>
      </div>

      {Number(f.dias_ajuste || 0) !== 0 && (
        <div className="form-group">
          <label className="form-label">Motivo do ajuste</label>
          <input className="form-input" value={f.ajuste_motivo} onChange={set('ajuste_motivo')}
            placeholder="Ex.: saldo do período anterior levado para este" />
        </div>
      )}

      <div className="form-group">
        <label className="form-label">Observação (opcional)</label>
        <textarea className="form-input" rows={2} value={f.observacao} onChange={set('observacao')} />
      </div>

      {/* Cadastro do colaborador — separado do período de propósito: o que se
          edita aqui NÃO é do controle de ausência, vale para o portal inteiro. */}
      {onSalvarCadastro && pessoa && (
        <>
          <p className="ap-modal-sub" style={{ marginTop: 'var(--space-md)' }}>Cadastro do colaborador</p>
          <div className="ap-form-linha">
            <div className="form-group">
              <label className="form-label">Modalidade</label>
              <select className="form-select" value={formatoAtual}
                onChange={(e) => setCad((c) => ({ ...c, formato: e.target.value }))}>
                <option value="">Sem modalidade</option>
                {FORMATO_OPCOES.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Gestor</label>
              <select className="form-select" value={superiorAtual}
                onChange={(e) => setCad((c) => ({ ...c, superior: e.target.value }))}>
                <option value="">Sem gestor</option>
                {pessoas.filter((x) => x.id !== pessoa.id)
                  .map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </div>
          </div>
          <Alerta tipo="info">
            Modalidade e gestor são do cadastro, não deste controle: o gestor vale para o portal
            inteiro — aprovação de chamados, requisições e visibilidade de horas.
          </Alerta>
        </>
      )}

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </Modal>
  );
}

/**
 * RH antecipa um período ainda em aquisição (pedido do RH, 11/12/2026: "há
 * situações em que o gestor solicita o adiantamento desses dias").
 *
 * Não lança ausência: só LIBERA dias antes da data inicial. O profissional pede
 * pelo portal como sempre e o gestor aprova; o restante do direito libera na
 * data inicial. `onSalvar({ aPartir, dias, motivo })`; aPartir nulo desfaz.
 */
export function ModalAntecipar({ periodo: p, onClose, onSalvar }) {
  const jaTem = Boolean(p.antecipado_a_partir);
  const [aPartir, setAPartir] = useState(p.antecipado_a_partir || diaISO());
  const [dias, setDias] = useState(String(p.dias_antecipados ?? ''));
  const [motivo, setMotivo] = useState(p.antecipacao_motivo || '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const usados = p.dias_antecipados_usados || 0;
  const direito = (p.dias_direito || 0) + (p.dias_ajuste || 0) + (p.dias_adicionais || 0);

  async function executar(payload) {
    setErro('');
    setSalvando(true);
    try {
      await onSalvar(payload);
    } catch (e) {
      setErro(e?.message || 'Falha ao salvar.');
      setSalvando(false);
    }
  }

  function salvar() {
    const v = validarAntecipacao({ periodo: p, aPartir, dias, motivo });
    if (!v.ok) return setErro(v.erros.join(' '));
    return executar({ aPartir, dias: Number(dias), motivo: motivo.trim() });
  }

  return (
    <Modal
      titulo={jaTem ? 'Alterar antecipação' : 'Antecipar período'}
      onClose={onClose}
      bloqueado={salvando}
      rodape={(
        <>
          {jaTem && (
            <button className="btn btn-outline" onClick={() => executar({ aPartir: null })}
              disabled={salvando || usados > 0}
              title={usados > 0 ? 'Há pedidos usando a antecipação: cancele ou remarque-os antes.' : ''}>
              Desfazer antecipação
            </button>
          )}
          <button className="btn btn-outline" onClick={onClose} disabled={salvando}>Voltar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Antecipar'}
          </button>
        </>
      )}
    >
      <p className="ap-modal-sub">
        {p.colaborador_nome} · período {rotuloPeriodo(p)} · libera normalmente em {fmtDataBr(p.data_inicial)}
      </p>

      <div className="ap-form-linha">
        <div className="form-group">
          <label className="form-label" htmlFor="ap-ant-data">Nova data de início</label>
          <input id="ap-ant-data" className="form-input" type="date" value={aPartir}
            min={p.inicio_periodo} max={p.data_inicial} onChange={(e) => setAPartir(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="ap-ant-dias">Quantidade de dias</label>
          <input id="ap-ant-dias" className="form-input" type="number" min={Math.max(1, usados)} max={direito}
            step={1} value={dias} placeholder={`Até ${direito}`} onChange={(e) => setDias(e.target.value)} autoFocus />
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="ap-ant-motivo">Motivo</label>
        <input id="ap-ant-motivo" className="form-input" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex.: pedido do gestor para a parada de fim de ano" />
      </div>

      <Alerta tipo="info">
        A partir dessa data, o profissional pode pedir até essa
        quantidade de dias pelo portal, e o gestor aprova como sempre. O restante do direito libera
        em {fmtDataBr(p.data_inicial)}; nada se perde. O profissional é avisado no sino.
        {usados > 0 && <> Já há {usados} dia(s) pedidos ou aprovados usando a antecipação.</>}
      </Alerta>

      {erro && <Alerta tipo="erro">{erro}</Alerta>}
    </Modal>
  );
}
