import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard, Users, Wallet, ClipboardCheck, UserCheck, BadgeCheck, AlertTriangle,
  CalendarPlus, RefreshCw, Lock, LockOpen, Inbox,
} from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import { Modal, Aviso, Carregando, Vazio, Campo, StatCard, SeletorMes, Cabecalho } from '../components/ui';
import {
  ROTA_GESTAO_AJUDA_CUSTO, MIN_JUSTIFICATIVA, rotuloMes, mesDe, formatarMoeda, agruparPorGestor, somaValores,
} from '../../../../config/gestaoAjudaCusto';
import {
  listarLancamentos, requisicoesAReceber, listarFalhasGatilho, abrirCompetencia, fecharCompetencia,
} from '../../lib/dados';
import { dataBr } from '../../../fechamentoPj/lib/formato';
import TableScroll from '../../../../components/UI/TableScroll';
import GraficoMensal from './GraficoMensal';
import './painel.css';

const R = ROTA_GESTAO_AJUDA_CUSTO;
const APROVADOS = ['aprovado', 'em_lote', 'importado', 'provisionado'];

function hojeIso() {
  const d = new Date();
  return `${mesDe(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "7, 3, 1" -> [7, 3, 1]; null se algum número não for um dia válido (0 a 60). */
function lerAlertas(texto) {
  const partes = String(texto || '').split(/[\s,;]+/).filter(Boolean);
  const nums = partes.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 60)) return null;
  return [...new Set(nums)].sort((a, b) => b - a);
}

/**
 * Trilha do processo do mês. Cada etapa está "feita" quando nenhum item ativo
 * ficou para trás dela; a primeira não feita é a atual.
 */
function montarTrilha(competencia, ativos) {
  const tem = ativos.length > 0;
  const todos = (sts) => tem && ativos.every((l) => sts.includes(l.status));
  const passos = [
    { rotulo: 'Requisição aprovada', feito: tem },
    { rotulo: 'Competência aberta', feito: !!competencia },
    { rotulo: 'Conferência DP', feito: tem && !ativos.some((l) => ['pendente_dp', 'divergencia'].includes(l.status)) },
    { rotulo: 'Aprovação gestor', feito: todos(APROVADOS) },
    { rotulo: 'Lote', feito: todos(['em_lote', 'importado', 'provisionado']) },
    { rotulo: 'Importação', feito: todos(['importado', 'provisionado']) },
    { rotulo: 'Provisionamento', feito: todos(['provisionado']) },
  ];
  const atual = passos.findIndex((p) => !p.feito);
  return passos.map((p, i) => ({ ...p, atual: i === atual }));
}

export default function Painel() {
  const ctx = useAjudaCusto();
  const { competencias, mes, setMes, competenciaAtual, aberta, recarregar, notificar, carregando } = ctx;

  const [lancamentos, setLancamentos] = useState(null);
  const [aReceber, setAReceber] = useState([]);
  const [falhas, setFalhas] = useState([]);
  const [erros, setErros] = useState([]);
  const [modal, setModal] = useState(null); // 'abrir' | 'fechar' | 'reabrir'
  const [consolidando, setConsolidando] = useState(false);

  const carregar = useCallback(async () => {
    // Cada fonte falha sozinha: a lista de requisições não pode esconder o mês.
    const [l, r, f] = await Promise.allSettled([
      mes ? listarLancamentos(mes) : Promise.resolve([]),
      requisicoesAReceber(),
      listarFalhasGatilho(),
    ]);
    const novosErros = [l, r, f].filter((x) => x.status === 'rejected').map((x) => x.reason?.message || String(x.reason));
    return {
      lancamentos: l.status === 'fulfilled' ? l.value : [],
      aReceber: r.status === 'fulfilled' ? r.value : [],
      falhas: f.status === 'fulfilled' ? f.value : [],
      erros: novosErros,
    };
  }, [mes]);

  const aplicar = useCallback((d) => {
    setLancamentos(d.lancamentos);
    setAReceber(d.aReceber);
    setFalhas(d.falhas);
    setErros(d.erros);
  }, []);

  useEffect(() => {
    if (carregando) return undefined;
    let cancelado = false;
    setLancamentos(null);
    carregar().then((d) => { if (!cancelado) aplicar(d); });
    return () => { cancelado = true; };
  }, [carregar, aplicar, carregando]);

  const atualizarTudo = useCallback(async () => {
    await recarregar();
    aplicar(await carregar());
  }, [recarregar, carregar, aplicar]);

  const ativos = useMemo(() => (lancamentos || []).filter((l) => l.status !== 'cancelado'), [lancamentos]);

  const kpis = useMemo(() => {
    const conta = (sts) => ativos.filter((l) => sts.includes(l.status)).length;
    return {
      beneficiarios: new Set(ativos.map((l) => l.colaborador_id)).size,
      total: somaValores(ativos),
      conferencia: conta(['pendente_dp', 'divergencia']),
      comGestor: conta(['aguardando_gestor']),
      aprovados: conta(APROVADOS),
      foraPrazo: ativos.filter((l) => l.fora_prazo && l.excecao_status === 'pendente').length,
    };
  }, [ativos]);

  const grupos = useMemo(() => agruparPorGestor(lancamentos || []), [lancamentos]);
  const trilha = useMemo(() => montarTrilha(competenciaAtual, ativos), [competenciaAtual, ativos]);

  const mesAtual = mesDe();
  const faltaMesAtual = !competencias.some((c) => c.mes === mesAtual);

  async function consolidar() {
    setConsolidando(true);
    try {
      const n = await abrirCompetencia({ mes });
      notificar(n ? `${n} lançamento(s) novo(s) em ${rotuloMes(mes)}.` : 'Nada novo para lançar: o mês já estava completo.');
      await atualizarTudo();
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setConsolidando(false);
    }
  }

  if (carregando) return <Carregando />;

  return (
    <>
      <Cabecalho
        titulo="Gestão de Ajuda de Custo"
        subtitulo="Acompanhe o mês: conferência do DP, aprovação dos gestores, lotes e provisionamento."
        Icone={LayoutDashboard}
      >
        <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
        <button type="button" className="btn btn-secondary" onClick={() => setModal('abrir')}>
          <CalendarPlus size={16} /> Abrir competência
        </button>
      </Cabecalho>

      {!competencias.length ? (
        <div className="pj-cartao ac-painel-cta">
          <h3>Nenhuma competência aberta ainda</h3>
          <p>
            Abra a competência do mês para lançar as concessões ativas. Depois disso, o DP confere e
            encaminha cada grupo ao gestor.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setModal('abrir')}>
            <CalendarPlus size={16} /> Abrir competência de {rotuloMes(mesAtual)}
          </button>
        </div>
      ) : faltaMesAtual && (
        <Aviso
          tipo="alerta"
          acao={(
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('abrir')}>
              Abrir {rotuloMes(mesAtual)}
            </button>
          )}
        >
          A competência de {rotuloMes(mesAtual)} ainda não foi aberta.
        </Aviso>
      )}

      {erros.map((e) => <Aviso key={e} tipo="erro">{e}</Aviso>)}

      {competenciaAtual && (
        <div className={`pj-faixa ${aberta ? '' : 'pj-faixa--fechada'}`}>
          <strong>Competência {rotuloMes(mes)}</strong>
          <span className="pj-faixa-meta">
            {aberta ? 'Aberta' : `Fechada em ${dataBr(competenciaAtual.fechada_em)}`}
            {' · '}abertura {dataBr(competenciaAtual.data_abertura)}
            {' · '}prazo {competenciaAtual.data_limite ? dataBr(competenciaAtual.data_limite) : 'não definido'}
          </span>
          <div className="pj-faixa-acoes">
            {aberta && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={consolidar} disabled={consolidando}
                title="Lança as concessões ativas que ainda não estão no mês. Não duplica nada.">
                <RefreshCw size={14} className={consolidando ? 'pj-girando' : ''} /> Consolidar de novo
              </button>
            )}
            {aberta ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal('fechar')}>
                <Lock size={14} /> Fechar competência
              </button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal('reabrir')}>
                <LockOpen size={14} /> Reabrir
              </button>
            )}
          </div>
        </div>
      )}

      <GraficoMensal atualizarEm={competencias.length} />

      {mes && lancamentos === null && <Carregando texto="Carregando o mês…" />}

      {mes && lancamentos !== null && (
        <>
          <div className="pj-kpis">
            <StatCard tom="secondary" icone={<Users size={22} />} valor={kpis.beneficiarios} rotulo="Beneficiários" />
            <StatCard tom="primary" icone={<Wallet size={22} />} valor={formatarMoeda(kpis.total)} rotulo="Total do mês" />
            <StatCard tom="warning" icone={<ClipboardCheck size={22} />} valor={kpis.conferencia} rotulo="Aguardando conferência do DP" />
            <StatCard tom="accent" icone={<UserCheck size={22} />} valor={kpis.comGestor} rotulo="Com o gestor" />
            <StatCard tom="success" icone={<BadgeCheck size={22} />} valor={kpis.aprovados} rotulo="Aprovados" />
            <StatCard tom="danger" icone={<AlertTriangle size={22} />} valor={kpis.foraPrazo} rotulo="Fora do prazo sem decisão" />
          </div>

          <div className="pj-cartao">
            <div className="pj-secao-titulo">Andamento do mês</div>
            <div className="ac-trilha">
              {trilha.map((p) => (
                <span key={p.rotulo} className={`ac-trilha-passo ${p.feito ? 'feito' : ''} ${p.atual ? 'atual' : ''}`}>
                  {p.rotulo}
                </span>
              ))}
            </div>
          </div>

          <div className="table-container">
            <div className="table-header">
              <div className="table-header-title">Por gestor ({grupos.length})</div>
              <Link className="pj-link" to={`${R}/conferencia`}>Abrir a conferência do mês</Link>
            </div>
            <TableScroll>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Gestor</th>
                    <th className="pj-direita">Itens</th>
                    <th className="pj-direita">Total</th>
                    <th className="pj-direita">Conferência DP</th>
                    <th className="pj-direita">Com o gestor</th>
                    <th className="pj-direita">Divergências</th>
                    <th className="pj-direita">Aprovados</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {grupos.map((g) => (
                    <tr key={g.gestorId || 'sem-gestor'}>
                      <td><strong>{g.gestorNome}</strong></td>
                      <td className="pj-direita pj-num">{g.itens.filter((i) => i.status !== 'cancelado').length}</td>
                      <td className="pj-direita pj-num">{formatarMoeda(g.total)}</td>
                      <td className="pj-direita pj-num">{g.pendentesDp}</td>
                      <td className="pj-direita pj-num">{g.comGestor}</td>
                      <td className="pj-direita pj-num">{g.divergencias}</td>
                      <td className="pj-direita pj-num">{g.aprovados}</td>
                      <td className="pj-direita">
                        <Link className="pj-link" to={`${R}/conferencia${g.gestorId ? `?gestor=${g.gestorId}` : ''}`}>
                          Conferir
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!grupos.length && <Vazio>Nenhum lançamento em {rotuloMes(mes)}.</Vazio>}
            </TableScroll>
          </div>
        </>
      )}

      <div className="pj-cartao">
        <div className="ac-painel-receber">
          <Inbox size={20} />
          <div className="ac-painel-receber-texto">
            <strong>
              {aReceber.length
                ? `${aReceber.length} requisição(ões) aprovada(s) ainda não recebida(s)`
                : 'Todas as requisições aprovadas já viraram concessão'}
            </strong>
            {falhas.length > 0 && (
              <div className="ac-mini">{falhas.length} recebimento(s) automático(s) com falha, à espera de nova tentativa.</div>
            )}
            {aReceber.slice(0, 5).map((r) => (
              <div key={r.solicitacao_id} className="ac-mini">
                Nº {r.numero} · {r.colaborador_nome || '—'} · gestor {r.gestor_nome || '—'}
              </div>
            ))}
            {aReceber.length > 5 && <div className="ac-mini">e mais {aReceber.length - 5}.</div>}
          </div>
          {(aReceber.length > 0 || falhas.length > 0) && (
            <Link className="btn btn-secondary btn-sm" to={`${R}/concessoes`}>Ver em Concessões</Link>
          )}
        </div>
      </div>

      {modal === 'abrir' && (
        <ModalAbrir
          onFechar={() => setModal(null)}
          onAberta={async (m, n) => {
            setModal(null);
            setMes(m);
            notificar(`Competência ${rotuloMes(m)} aberta: ${n} lançamento(s) novo(s).`);
            await atualizarTudo();
          }}
        />
      )}
      {(modal === 'fechar' || modal === 'reabrir') && (
        <ModalFechar
          mes={mes}
          fechar={modal === 'fechar'}
          onFechar={() => setModal(null)}
          onFeito={async (fechou) => {
            setModal(null);
            notificar(fechou ? `Competência ${rotuloMes(mes)} fechada.` : `Competência ${rotuloMes(mes)} reaberta.`);
            await atualizarTudo();
          }}
        />
      )}
    </>
  );
}

function ModalAbrir({ onFechar, onAberta }) {
  const [mes, setMes] = useState(mesDe());
  const [dataAbertura, setDataAbertura] = useState(hojeIso());
  const [dataLimite, setDataLimite] = useState('');
  const [alertas, setAlertas] = useState('7, 3, 1');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const alertasLidos = lerAlertas(alertas);
  const mesValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
  const prazoAntes = dataLimite && dataAbertura && dataLimite < dataAbertura;
  const podeSalvar = mesValido && alertasLidos && !prazoAntes && !salvando;

  async function salvar() {
    setSalvando(true);
    setErro('');
    try {
      const n = await abrirCompetencia({
        mes, dataAbertura: dataAbertura || null, dataLimite: dataLimite || null, alertas: alertasLidos,
      });
      await onAberta(mes, n || 0);
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo="Abrir competência"
      subtitulo="Lança no mês todas as concessões ativas cuja vigência cobre o período."
      onFechar={onFechar}
      bloqueado={salvando}
      largura="sm"
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={!podeSalvar}>
            {salvando ? 'Abrindo…' : 'Abrir competência'}
          </button>
        </>
      )}
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="pj-form-grid">
        <Campo rotulo="Mês" obrigatorio erro={mesValido ? null : 'Informe o mês.'}>
          <input type="month" className="form-input" value={mes} onChange={(e) => setMes(e.target.value)} />
        </Campo>
        <Campo rotulo="Data de abertura">
          <input type="date" className="form-input" value={dataAbertura} onChange={(e) => setDataAbertura(e.target.value)} />
        </Campo>
        <Campo rotulo="Data-limite" dica="Opcional. Pode ser definida depois em Prazos e alertas."
          erro={prazoAntes ? 'A data-limite vem depois da abertura.' : null}>
          <input type="date" className="form-input" value={dataLimite} onChange={(e) => setDataLimite(e.target.value)} />
        </Campo>
        <Campo rotulo="Alertas (dias antes do prazo)" dica="Separe por vírgula. Ex.: 7, 3, 1"
          erro={alertasLidos ? null : 'Use números inteiros de 0 a 60.'}>
          <input type="text" className="form-input" value={alertas} onChange={(e) => setAlertas(e.target.value)} />
        </Campo>
      </div>
    </Modal>
  );
}

function ModalFechar({ mes, fechar, onFechar, onFeito }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const motivoOk = fechar || motivo.trim().length >= MIN_JUSTIFICATIVA;

  async function salvar() {
    setSalvando(true);
    setErro('');
    try {
      await fecharCompetencia(mes, fechar, fechar ? (motivo.trim() || null) : motivo.trim());
      await onFeito(fechar);
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <Modal
      titulo={fechar ? `Fechar a competência ${rotuloMes(mes)}` : `Reabrir a competência ${rotuloMes(mes)}`}
      onFechar={onFechar}
      bloqueado={salvando}
      largura="sm"
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={!motivoOk || salvando}>
            {salvando ? 'Salvando…' : fechar ? 'Fechar competência' : 'Reabrir'}
          </button>
        </>
      )}
    >
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <p className="ac-painel-texto">
        {fechar
          ? 'Com o mês fechado, nenhuma concessão nova entra nele. Dá para reabrir depois, com motivo.'
          : 'Reabrir permite lançar e consolidar de novo neste mês. O motivo fica na auditoria.'}
      </p>
      <Campo rotulo="Motivo" obrigatorio={!fechar}
        dica={fechar ? 'Opcional.' : `Mínimo de ${MIN_JUSTIFICATIVA} caracteres.`}>
        <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
    </Modal>
  );
}
