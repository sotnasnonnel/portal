import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock, Mail, Save, BellRing, Send, Pencil, RotateCcw, Users, UserPlus, Search, Trash2,
} from 'lucide-react';
import {
  ROTA_GESTAO_AJUDA_CUSTO, MIN_JUSTIFICATIVA, rotuloMes, diasAtePrazo, datasDosAlertas,
  AVISO_ASSUNTO_PADRAO, AVISO_TEXTO_PADRAO, montarAviso, assuntoAviso,
} from '../../../../config/gestaoAjudaCusto';
import {
  definirPrazo, enviarComunicacao, listarComunicacoes, nomesColaboradores, salvarAviso,
  listarDestinatarios, definirDestinatario, buscarColaboradores,
} from '../../lib/dados';
import { useAjudaCusto } from '../components/contexto';
import {
  Modal, Aviso, Carregando, Vazio, Campo, SeletorMes, Cabecalho,
} from '../components/ui';
import TableScroll from '../../../../components/UI/TableScroll';
import './prazos.css';

// Prazos da competência: abertura, data-limite e dias de alerta. Pedido que
// chega depois da data-limite entra como "fora do prazo" (decidido no banco,
// ac_receber_solicitacao). Os alertas D-x saem pelo cron, não por esta tela.

const dataBr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const TIPOS_ENVIO = { abertura: 'Abertura', alerta: 'Alerta' };
const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "7, 3, 1" -> { dias: [7,3,1] } ou { erro }. */
function lerAlertas(texto) {
  const partes = String(texto || '').split(/[,;\s]+/).filter(Boolean);
  if (partes.some((p) => !/^\d+$/.test(p))) return { erro: 'Use só números inteiros separados por vírgula. Ex.: 7, 3, 1' };
  const dias = [...new Set(partes.map(Number))];
  if (dias.some((d) => d > 60)) return { erro: 'Cada alerta vai de 0 a 60 dias antes do prazo.' };
  return { dias: dias.sort((a, b) => b - a) };
}

function situacaoDoPrazo(dataLimite) {
  const n = diasAtePrazo(dataLimite);
  if (n === null) return { tipo: 'info', texto: 'Prazo não definido. Sem data-limite, nenhum pedido é marcado como fora do prazo.' };
  if (n > 1) return { tipo: 'info', texto: `Faltam ${n} dias para a data-limite (${dataBr(dataLimite)}).` };
  if (n === 1) return { tipo: 'alerta', texto: `Falta 1 dia: a data-limite é amanhã (${dataBr(dataLimite)}).` };
  if (n === 0) return { tipo: 'alerta', texto: 'Hoje é o último dia para registrar solicitações nesta competência.' };
  const d = -n;
  return {
    tipo: 'erro',
    texto: `Prazo encerrado há ${d} dia${d > 1 ? 's' : ''}: novas solicitações entram como fora do prazo.`,
  };
}

export default function Prazos() {
  const { competencias, mes, setMes, competenciaAtual, aberta, carregando, recarregar, notificar } = useAjudaCusto();

  if (carregando) return <Carregando />;

  const cabecalho = (
    <Cabecalho titulo="Prazos e avisos" Icone={CalendarClock}
      subtitulo="Data-limite para os gestores registrarem solicitações da competência e os alertas antes dela.">
      <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
    </Cabecalho>
  );

  if (!competenciaAtual) {
    return (
      <div>
        {cabecalho}
        <Aviso tipo="info" acao={<Link className="btn btn-sm btn-primary" to={ROTA_GESTAO_AJUDA_CUSTO}>Ir para o Painel</Link>}>
          Nenhuma competência aberta ainda. Abra a competência no Painel para definir o prazo.
        </Aviso>
      </div>
    );
  }

  const c = competenciaAtual;
  // A chave remonta o formulário quando a competência ou o que está salvo muda.
  const chave = `${c.mes}|${c.data_abertura}|${c.data_limite}|${(c.alertas_dias || []).join(',')}`;

  return (
    <div className="ac-prazos">
      {cabecalho}
      {!aberta && <Aviso tipo="info">A competência {rotuloMes(mes)} está fechada: os prazos ficam só para consulta.</Aviso>}
      <FormPrazo key={chave} competencia={c} aberta={aberta} recarregar={recarregar} notificar={notificar} />
      <Comunicados competencia={c} aberta={aberta} notificar={notificar} recarregar={recarregar} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Formulário do prazo
// ---------------------------------------------------------------------------

function FormPrazo({ competencia: c, aberta, recarregar, notificar }) {
  const [dataAbertura, setDataAbertura] = useState(c.data_abertura || '');
  const [dataLimite, setDataLimite] = useState(c.data_limite || '');
  const [alertasTxt, setAlertasTxt] = useState((c.alertas_dias || []).join(', '));
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const alertas = lerAlertas(alertasTxt);
  const mudouLimite = Boolean(c.data_limite) && c.data_limite !== (dataLimite || null);
  const erros = {
    limite: dataAbertura && dataLimite && dataLimite < dataAbertura ? 'A data-limite não pode ser antes da abertura.' : '',
    alertas: alertas.erro || '',
    motivo: mudouLimite && motivo.trim().length < MIN_JUSTIFICATIVA
      ? `Mudar um prazo já definido exige motivo (mínimo de ${MIN_JUSTIFICATIVA} caracteres).` : '',
  };
  const invalido = Object.values(erros).some(Boolean);
  const situacao = situacaoDoPrazo(c.data_limite);
  const previa = datasDosAlertas(dataLimite || null, alertas.dias || []);
  const agora = new Date();
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;

  const salvar = async () => {
    setTentou(true);
    if (invalido) return;
    setSalvando(true);
    setErro('');
    try {
      await definirPrazo({
        mes: c.mes, dataAbertura, dataLimite, alertas: alertas.dias, motivo: motivo.trim(),
      });
      notificar(`Prazo de ${rotuloMes(c.mes)} salvo.`);
      await recarregar();
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };

  return (
    <div className="ac-prazos-grade">
      <section className="pj-cartao">
        <h3>Prazo da competência {rotuloMes(c.mes)}</h3>
        <Aviso tipo={situacao.tipo}>{situacao.texto}</Aviso>
        <div className="pj-form-grid">
          <Campo rotulo="Data de abertura" dica="Quando os gestores podem começar a registrar.">
            <input type="date" className="form-input" value={dataAbertura} disabled={!aberta}
              onChange={(e) => setDataAbertura(e.target.value)} />
          </Campo>
          <Campo rotulo="Data-limite" erro={tentou || dataLimite ? erros.limite : ''}
            dica="Último dia para novas solicitações, alterações e cancelamentos.">
            <input type="date" className="form-input" value={dataLimite} disabled={!aberta}
              onChange={(e) => setDataLimite(e.target.value)} />
          </Campo>
          <Campo rotulo="Alertas (dias antes do prazo)" erro={erros.alertas} dica="Separados por vírgula, de 0 a 60. 0 = no próprio dia.">
            <input className="form-input" value={alertasTxt} disabled={!aberta} placeholder="7, 3, 1"
              onChange={(e) => setAlertasTxt(e.target.value)} />
          </Campo>
        </div>
        {mudouLimite && (
          <Campo rotulo="Motivo da mudança do prazo" obrigatorio erro={tentou ? erros.motivo : ''} largura="largo"
            dica={`O prazo era ${dataBr(c.data_limite)}. A mudança fica registrada na auditoria.`}>
            <textarea className="form-input" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {aberta && (
          <div className="ac-prazos-acoes">
            <button type="button" className="btn btn-primary" onClick={salvar} disabled={salvando}>
              <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar prazo'}
            </button>
          </div>
        )}
      </section>

      <section className="pj-cartao">
        <h3><BellRing size={16} /> Quando os alertas saem</h3>
        <p>
          O sistema manda os alertas automaticamente nas datas abaixo, a quem está marcado em “Quem recebe os avisos”.
          Não é preciso apertar nada.
        </p>
        {!dataLimite && <Vazio>Defina a data-limite para ver as datas dos alertas.</Vazio>}
        {dataLimite && !previa.length && <Vazio>Nenhum dia de alerta configurado.</Vazio>}
        {previa.length > 0 && (
          <ul className="ac-prazos-alertas">
            {previa.map((a) => (
              <li key={a.dias} className={a.data < hoje ? 'passou' : ''}>
                <b>{dataBr(a.data)}</b>
                <span className="ac-mini">
                  {a.dias === 0 ? 'no dia do prazo' : `${a.dias} dia${a.dias > 1 ? 's' : ''} antes`}
                  {a.data < hoje ? ' · já passou' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aviso de abertura (texto editável), destinatários e histórico de envios
// ---------------------------------------------------------------------------

function Comunicados({ competencia: c, aberta, notificar, recarregar }) {
  const [estado, setEstado] = useState({ mes: null, lista: [], erro: '' });
  const [nomes, setNomes] = useState(new Map());
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState('');
  const [versao, setVersao] = useState(0);
  const [editando, setEditando] = useState(false);
  const [qtdDestinatarios, setQtdDestinatarios] = useState(null);

  useEffect(() => {
    let vivo = true;
    listarComunicacoes(c.mes).then(
      async (todas) => {
        const lista = todas.filter((x) => x.tipo === 'abertura' || x.tipo === 'alerta');
        if (!vivo) return;
        setEstado({ mes: c.mes, lista, erro: '' });
        const m = await nomesColaboradores(lista.map((x) => x.destinatario_id)).catch(() => new Map());
        if (vivo) setNomes(m);
      },
      (e) => { if (vivo) setEstado({ mes: c.mes, lista: [], erro: e.message }); },
    );
    return () => { vivo = false; };
  }, [c.mes, versao]);

  const carregandoLista = estado.mes !== c.mes;
  const dataLimite = dataBr(c.data_limite);
  const valores = { competencia: rotuloMes(c.mes), prazo: c.data_limite ? dataLimite : 'a data a definir pelo DP' };
  const personalizado = Boolean(c.aviso_texto || c.aviso_assunto);
  const assunto = assuntoAviso(c.aviso_assunto, valores);
  const paragrafos = montarAviso(c.aviso_texto || AVISO_TEXTO_PADRAO, valores);

  const enviar = useCallback(async () => {
    setEnviando(true);
    setErroEnvio('');
    try {
      const r = await enviarComunicacao({ modo: 'abertura', mes: c.mes });
      // Resposta da edge function: { enviados, falhas, ignorados }. Quem já
      // recebeu a abertura do mês é ignorado (não recebe de novo).
      const partes = [`${r?.enviados ?? 0} enviado(s)`];
      if (r?.ignorados) partes.push(`${r.ignorados} já avisado(s) antes`);
      if (r?.falhas) partes.push(`${r.falhas} com falha`);
      notificar(`Aviso de abertura: ${partes.join(', ')}.`, r?.falhas ? 'alerta' : 'sucesso');
      setConfirmar(false);
      setVersao((v) => v + 1);
    } catch (e) {
      setErroEnvio(e.message || 'Não foi possível enviar o e-mail.');
    } finally {
      setEnviando(false);
    }
  }, [c.mes, notificar]);

  const ultimas = useMemo(() => estado.lista.slice(0, 50), [estado.lista]);

  return (
    <>
      <section className="pj-cartao">
        <div className="ac-prazos-topo">
          <h3><Mail size={16} /> Aviso de abertura aos gestores</h3>
          {aberta && (
            <div className="ac-prazos-botoes">
              {!editando && (
                <button type="button" className="btn btn-outline" onClick={() => setEditando(true)}>
                  <Pencil size={16} /> Editar texto
                </button>
              )}
              <button type="button" className="btn btn-primary" disabled={!c.data_limite || editando}
                title={c.data_limite ? undefined : 'Defina e salve a data-limite antes de avisar.'}
                onClick={() => { setErroEnvio(''); setConfirmar(true); }}>
                <Send size={16} /> Avisar da abertura
              </button>
            </div>
          )}
        </div>
        {editando ? (
          <EditorAviso competencia={c} onCancelar={() => setEditando(false)}
            onSalvo={async (msg) => { setEditando(false); notificar(msg); await recarregar(); }} />
        ) : (
          <>
            <p>
              Prévia do e-mail que vai a quem está marcado em “Quem recebe os avisos”. Cada um recebe a abertura do mês
              uma vez só. {personalizado ? 'Texto editado para esta competência.' : 'Texto padrão.'} Os alertas antes do
              prazo saem sozinhos, com o texto padrão.
            </p>
            <PreviaEmail assunto={assunto} paragrafos={paragrafos} />
          </>
        )}
        {!c.data_limite && <Aviso tipo="alerta">Sem data-limite definida, o e-mail não tem prazo para informar.</Aviso>}
      </section>

      <Destinatarios aberta={aberta} notificar={notificar} onContagem={setQtdDestinatarios} />

      <section className="table-container">
        <div className="table-header">
          <div className="table-header-title">Envios de {rotuloMes(c.mes)} <span className="pj-sub">abertura e alertas</span></div>
        </div>
        {estado.erro && <Aviso tipo="erro">{estado.erro}</Aviso>}
        {carregandoLista && <Carregando texto="Carregando envios…" />}
        {!carregandoLista && !estado.erro && !ultimas.length && <Vazio>Nenhum aviso enviado nesta competência.</Vazio>}
        {!carregandoLista && ultimas.length > 0 && (
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr><th>Tipo</th><th>Destinatário</th><th>Quando</th><th>Situação</th><th>Erro</th></tr>
              </thead>
              <tbody>
                {ultimas.map((x) => (
                  <tr key={x.id}>
                    <td>{TIPOS_ENVIO[x.tipo] || x.tipo}</td>
                    <td>
                      {nomes.get(x.destinatario_id) || x.destinatario_email || '—'}
                      {nomes.get(x.destinatario_id) && x.destinatario_email && <div className="pj-sub">{x.destinatario_email}</div>}
                    </td>
                    <td>{dataHora(x.criado_em)}{x.tentativas > 1 && <div className="pj-sub">{x.tentativas} tentativas</div>}</td>
                    <td>
                      <span className={`badge ${x.status === 'enviado' ? 'aprovada' : 'reprovada'}`}>
                        {x.status === 'enviado' ? 'Enviado' : 'Falha'}
                      </span>
                    </td>
                    <td className="ac-mini">{x.erro || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>

      {confirmar && (
        <Modal titulo="Avisar da abertura" subtitulo={`Competência ${rotuloMes(c.mes)}`}
          onFechar={() => setConfirmar(false)} bloqueado={enviando}
          rodape={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmar(false)} disabled={enviando}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={enviar} disabled={enviando}>
                <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar e-mail'}
              </button>
            </>
          )}>
          <p>
            {qtdDestinatarios === null ? 'Os destinatários marcados' : `${qtdDestinatarios} pessoa(s)`} recebem por e-mail o
            aviso de {rotuloMes(c.mes)}, com o prazo até <b>{dataLimite}</b>. Use uma vez, na abertura: quem já recebeu não
            recebe de novo.
          </p>
          {erroEnvio && (
            <Aviso tipo="erro">
              Não foi possível enviar: {erroEnvio}
              {/não encontrad|not found|failed to send|404/i.test(erroEnvio) && (
                <div className="ac-mini">O serviço de e-mail pode ainda não estar publicado. Avise o responsável pelo Portal.</div>
              )}
            </Aviso>
          )}
        </Modal>
      )}
    </>
  );
}

function PreviaEmail({ assunto, paragrafos }) {
  return (
    <div className="ac-email">
      <div className="ac-email-assunto"><span className="ac-mini">Assunto</span> {assunto}</div>
      <div className="ac-email-corpo">
        <p>Prezado(a) <b>[nome]</b>,</p>
        {paragrafos.map((p, i) => (
          <p key={i}>{p.map((x, j) => (x.destaque ? <b key={j}>{x.texto}</b> : <span key={j}>{x.texto}</span>))}</p>
        ))}
      </div>
    </div>
  );
}

function EditorAviso({ competencia: c, onCancelar, onSalvo }) {
  const [assunto, setAssunto] = useState(c.aviso_assunto || AVISO_ASSUNTO_PADRAO);
  const [texto, setTexto] = useState(c.aviso_texto || AVISO_TEXTO_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const valores = { competencia: rotuloMes(c.mes), prazo: c.data_limite ? dataBr(c.data_limite) : 'a data a definir pelo DP' };

  async function salvar(padrao = false) {
    setSalvando(true);
    setErro('');
    try {
      // Igual ao padrão = grava vazio (continua acompanhando o texto padrão).
      const a = padrao || assunto.trim() === AVISO_ASSUNTO_PADRAO ? '' : assunto.trim();
      const t = padrao || texto.trim() === AVISO_TEXTO_PADRAO ? '' : texto.trim();
      await salvarAviso({ mes: c.mes, assunto: a, texto: t });
      await onSalvo(padrao ? 'Aviso voltou ao texto padrão.' : 'Texto do aviso salvo.');
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <div className="ac-aviso-editor">
      <Campo rotulo="Assunto" largura="largo">
        <input className="form-input" value={assunto} maxLength={200} onChange={(e) => setAssunto(e.target.value)} disabled={salvando} />
      </Campo>
      <Campo rotulo="Texto" largura="largo"
        dica="Linha em branco separa parágrafos. {competencia} e {prazo} viram o mês e a data-limite, em negrito. A saudação e a assinatura entram sozinhas.">
        <textarea className="form-input" rows={9} value={texto} maxLength={5000} onChange={(e) => setTexto(e.target.value)} disabled={salvando} />
      </Campo>
      <div className="ac-mini">Prévia</div>
      <PreviaEmail assunto={assuntoAviso(assunto, valores)} paragrafos={montarAviso(texto, valores)} />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="ac-prazos-acoes">
        <button type="button" className="btn btn-ghost" onClick={onCancelar} disabled={salvando}>Cancelar</button>
        <button type="button" className="btn btn-outline" onClick={() => salvar(true)} disabled={salvando}>
          <RotateCcw size={16} /> Voltar ao padrão
        </button>
        <button type="button" className="btn btn-primary" onClick={() => salvar(false)} disabled={salvando || !texto.trim()}>
          <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar texto'}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quem recebe a abertura e os alertas (vale para todas as competências)
// ---------------------------------------------------------------------------

function Destinatarios({ aberta, notificar, onContagem }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(null);
  const [busca, setBusca] = useState('');
  const [resultado, setResultado] = useState({ termo: '', lista: [] });
  const [filtro, setFiltro] = useState('');

  const carregar = useCallback(() => listarDestinatarios().then(
    (l) => { setLista(l); setErro(''); onContagem(l.filter((x) => x.recebe).length); },
    (e) => { setLista((a) => a || []); setErro(e.message); },
  ), [onContagem]);

  useEffect(() => { carregar(); }, [carregar]);

  // Busca para adicionar (a partir de 2 letras).
  useEffect(() => {
    const termo = busca.trim();
    if (termo.length < 2) return undefined;
    let vivo = true;
    const t = setTimeout(() => {
      buscarColaboradores(termo).then(
        (l) => { if (vivo) setResultado({ termo, lista: l }); },
        () => { if (vivo) setResultado({ termo, lista: [] }); },
      );
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca]);

  async function definir(p, incluir, mensagem) {
    setOcupado(p.id);
    try {
      await definirDestinatario(p.id, incluir);
      notificar(mensagem);
      await carregar();
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setOcupado(null);
    }
  }

  const naLista = new Set((lista || []).map((p) => p.id));
  const termoBusca = busca.trim();
  const sugestoes = termoBusca.length >= 2 && resultado.termo === termoBusca
    ? resultado.lista.filter((p) => !naLista.has(p.id) || (lista || []).some((x) => x.id === p.id && !x.recebe))
    : [];
  const recebem = (lista || []).filter((p) => p.recebe).length;
  const termoFiltro = normalizar(filtro);
  const visiveis = (lista || []).filter((p) => !termoFiltro || normalizar(`${p.nome} ${p.email || ''}`).includes(termoFiltro));

  return (
    <section className="table-container">
      <div className="table-header">
        <div className="table-header-title">
          <Users size={16} /> Quem recebe os avisos
          <span className="pj-sub"> {lista ? `${recebem} de ${lista.length} recebem abertura e alertas` : ''}</span>
        </div>
        <div className="table-search">
          <Search size={16} />
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar a lista" />
        </div>
      </div>
      <p className="pj-sub ac-dest-nota">
        Por regra, recebem os gestores e coordenadores ativos. Desmarque quem não deve receber; adicione outras pessoas
        pela busca. Vale para todas as competências.
      </p>
      {aberta && (
        <div className="ac-dest-busca">
          <div className="table-search">
            <UserPlus size={16} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Adicionar pessoa: digite o nome ou e-mail" />
          </div>
          {sugestoes.length > 0 && (
            <ul className="ac-dest-sugestoes">
              {sugestoes.map((p) => (
                <li key={p.id}>
                  <span><b>{p.nome}</b> <span className="pj-sub">{p.email || 'sem e-mail'}</span></span>
                  <button type="button" className="btn btn-sm btn-primary" disabled={ocupado !== null || !p.email}
                    title={p.email ? undefined : 'Sem e-mail no cadastro'}
                    onClick={() => definir(p, true, `${p.nome} vai receber os avisos.`).then(() => setBusca(''))}>
                    Adicionar
                  </button>
                </li>
              ))}
            </ul>
          )}
          {termoBusca.length >= 2 && resultado.termo === termoBusca && !sugestoes.length && (
            <div className="pj-sub">Ninguém novo com esse nome.</div>
          )}
        </div>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {lista === null ? <Carregando texto="Carregando destinatários…" /> : (
        <TableScroll>
          <table className="data-table">
            <thead>
              <tr><th className="pj-centro">Recebe</th><th>Pessoa</th><th>E-mail</th><th>Por quê</th><th aria-label="Ações" /></tr>
            </thead>
            <tbody>
              {visiveis.map((p) => (
                <tr key={p.id} className={p.recebe ? '' : 'aclt-bloqueada'}>
                  <td className="pj-centro">
                    <input type="checkbox" checked={p.recebe} disabled={!aberta || ocupado !== null}
                      aria-label={`${p.nome} recebe os avisos`}
                      onChange={() => definir(p, p.recebe ? (p.origem === 'adicionado' ? null : false) : null,
                        p.recebe ? `${p.nome} não recebe mais os avisos.` : `${p.nome} volta a receber os avisos.`)} />
                  </td>
                  <td>{p.nome}</td>
                  <td>{p.email || <span className="ac-alterado">Sem e-mail</span>}</td>
                  <td className="ac-mini">{p.origem === 'adicionado' ? 'Adicionado pelo DP' : (p.perfil === 'coordenador' ? 'Coordenador' : 'Gestor')}</td>
                  <td className="pj-direita">
                    {aberta && p.origem === 'adicionado' && (
                      <button type="button" className="btn-icon" title="Tirar da lista" aria-label={`Tirar ${p.nome} da lista`}
                        disabled={ocupado !== null} onClick={() => definir(p, null, `${p.nome} saiu da lista.`)}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visiveis.length && <Vazio>Ninguém na lista com esse filtro.</Vazio>}
        </TableScroll>
      )}
    </section>
  );
}
