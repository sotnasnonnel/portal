import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ClipboardCheck, Users, Wallet, AlertTriangle, Send, CheckCircle2, Clock, Search, X, ChevronDown, ChevronRight,
  Pencil, History, Gavel, PlusCircle, Trash2, UserCog,
} from 'lucide-react';
import {
  ROTA_GESTAO_AJUDA_CUSTO, STATUS_LANCAMENTO, EMPRESAS, MIN_JUSTIFICATIVA,
  rotuloMes, rotuloEmpresa, formatarMoeda, agruparPorGestor, podeAjustar, podeTrocarGestor, somaValores,
} from '../../../../config/gestaoAjudaCusto';
import {
  listarLancamentos, listarAjustes, ajustarValor, ajustarItens, criarAvulso, validarEEncaminhar, decidirExcecao, listarConcessoes,
  excluirLancamento, buscarColaboradores, buscarGestores, superiorDe, trocarGestor,
} from '../../lib/dados';
import { useAjudaCusto } from '../components/contexto';
import {
  Modal, Aviso, Carregando, Vazio, Campo, StatCard, Situacao, SeletorMes, Cabecalho,
} from '../components/ui';
import TableScroll from '../../../../components/UI/TableScroll';
import './conferencia.css';

// Conferência mensal do DP: itens da competência agrupados por gestor. O DP
// ajusta valores, decide exceções de fora do prazo, cria avulsos e encaminha
// cada grupo ao gestor. Toda regra é repetida no banco (RPCs ac_*).

const STATUS_CONFERIR = ['pendente_dp', 'divergencia'];
const STATUS_JA_ENVIADO = ['aguardando_gestor', 'aprovado'];

const TIPOS_AVULSO = [
  { valor: 'complementar', rotulo: 'Complementar', dica: 'Valor pontual a pagar a mais (retroativo, diferença). Não se repete nos meses seguintes.' },
  { valor: 'ajuste', rotulo: 'Ajuste', dica: 'Corrige um item que já foi para lote. Pode ser negativo (desconto).' },
];

/** Lê valor em reais digitado em pt-BR ("1.234,56", "R$ 80", "-50,00"). NaN se inválido. */
function lerMoeda(texto) {
  let t = String(texto ?? '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  const n = Number(t);
  // Mais de duas casas o banco recusa: melhor avisar aqui.
  return Math.round(n * 100) / 100 === n ? n : NaN;
}

const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const chaveGrupo = (g) => g.gestorId || 'sem-gestor';
const numReq = (l) => l.concessao?.numero_requisicao;
/** 1ª competência proporcional e avulso não têm a quebra por item. */
const semQuebraPorItem = (l) => l.alimentacao == null && l.mobilidade == null && l.moradia == null && l.complemento == null;
const ITENS = [
  { campo: 'alimentacao', rotulo: 'Alimentação' },
  { campo: 'mobilidade', rotulo: 'Mobilidade' },
  { campo: 'moradia', rotulo: 'Moradia' },
];
const paraCampo = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
/** Item que ainda não foi para lote pode ser excluído (o banco confere de novo). */
const podeExcluir = (l) => !l.lote_id && !['em_lote', 'importado', 'provisionado'].includes(l.status);

export default function Conferencia() {
  const { competencias, mes, setMes, aberta, carregando: carregandoBase, notificar, recarregar } = useAjudaCusto();

  const [estado, setEstado] = useState({ mes: null, lista: [], erro: '' });
  const [filtroStatus, setFiltroStatus] = useState('todos');
  const [filtroColigada, setFiltroColigada] = useState('todas');
  const [busca, setBusca] = useState('');
  const [soForaPrazo, setSoForaPrazo] = useState(false);
  const [recolhidos, setRecolhidos] = useState(() => new Set());
  // Link do Painel (?gestor=id): abre só o grupo dele até o DP mexer nos grupos.
  const [params] = useSearchParams();
  const [foco, setFoco] = useState(() => params.get('gestor'));
  const estaRecolhido = (k) => (foco ? k !== foco : recolhidos.has(k));
  const [dialogo, setDialogo] = useState(null); // { tipo, item?, grupo? }
  const pedido = useRef(0);

  // Só a resposta do último pedido vale (troca rápida de competência).
  const recarregarLista = useCallback(async () => {
    if (!mes) return;
    const n = ++pedido.current;
    try {
      const lista = await listarLancamentos(mes);
      if (n === pedido.current) setEstado({ mes, lista, erro: '' });
    } catch (e) {
      if (n === pedido.current) setEstado({ mes, lista: [], erro: e.message });
    }
  }, [mes]);

  useEffect(() => {
    if (!mes) return;
    const n = ++pedido.current;
    listarLancamentos(mes).then(
      (lista) => { if (n === pedido.current) setEstado({ mes, lista, erro: '' }); },
      (e) => { if (n === pedido.current) setEstado({ mes, lista: [], erro: e.message }); },
    );
  }, [mes]);

  const carregandoLista = Boolean(mes) && estado.mes !== mes;
  const lista = useMemo(() => (estado.mes === mes ? estado.lista : []), [estado, mes]);
  const vivos = useMemo(() => lista.filter((l) => l.status !== 'cancelado'), [lista]);

  const kpis = useMemo(() => ({
    beneficiarios: new Set(vivos.map((l) => l.colaborador_id)).size,
    total: somaValores(vivos),
    conferir: vivos.filter((l) => STATUS_CONFERIR.includes(l.status)).length,
    comGestor: vivos.filter((l) => l.status === 'aguardando_gestor').length,
    aprovados: vivos.filter((l) => ['aprovado', 'em_lote', 'importado', 'provisionado'].includes(l.status)).length,
    excecoes: vivos.filter((l) => l.fora_prazo && l.excecao_status === 'pendente').length,
  }), [vivos]);

  const passaFiltro = useCallback((l) => {
    if (filtroStatus === 'conferir') {
      if (!STATUS_CONFERIR.includes(l.status)) return false;
    } else if (filtroStatus !== 'todos' && l.status !== filtroStatus) return false;
    if (filtroColigada === 'sem' ? l.empresa : (filtroColigada !== 'todas' && l.empresa !== filtroColigada)) return false;
    if (soForaPrazo && !l.fora_prazo) return false;
    const q = normalizar(busca.trim());
    if (q && !normalizar(`${l.colaborador_nome} ${l.obra || ''} ${numReq(l) || ''}`).includes(q)) return false;
    return true;
  }, [filtroStatus, filtroColigada, soForaPrazo, busca]);

  // Números do grupo vêm do mês inteiro (o encaminhar age sobre tudo do
  // gestor); a tabela mostra só o que passa no filtro.
  const grupos = useMemo(() => agruparPorGestor(lista)
    .map((g) => ({
      ...g,
      visiveis: g.itens.filter(passaFiltro),
      semColigada: g.itens.filter((i) => STATUS_CONFERIR.includes(i.status) && !i.empresa).length,
      excecoesPendentes: g.itens.filter((i) => i.fora_prazo && i.excecao_status === 'pendente' && i.status !== 'cancelado').length,
    }))
    .filter((g) => g.visiveis.length), [lista, passaFiltro]);

  const filtrando = filtroStatus !== 'todos' || filtroColigada !== 'todas' || soForaPrazo || busca.trim();
  const limparFiltros = () => { setFiltroStatus('todos'); setFiltroColigada('todas'); setSoForaPrazo(false); setBusca(''); };

  const alternarGrupo = (k) => {
    if (foco) {
      // Sai do modo foco mantendo o que estava na tela, e alterna o clicado.
      const atuais = new Set(grupos.map(chaveGrupo).filter((x) => x !== foco));
      if (atuais.has(k)) atuais.delete(k); else atuais.add(k);
      setRecolhidos(atuais);
      setFoco(null);
      return;
    }
    alternarGrupoLivre(k);
  };
  const alternarGrupoLivre = (k) => setRecolhidos((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  // Depois de gravar: recarrega a lista e as competências (contadores do Painel).
  const aposGravar = async (mensagem) => {
    setDialogo(null);
    notificar(mensagem);
    await Promise.all([recarregarLista(), recarregar()]);
  };

  if (carregandoBase) return <Carregando />;

  const cabecalho = (
    <Cabecalho titulo="Conferência do mês" Icone={ClipboardCheck}
      subtitulo="O DP confere os valores de cada beneficiário e encaminha ao gestor para a aprovação mensal.">
      <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
      {aberta && (
        <button type="button" className="btn btn-outline" onClick={() => setDialogo({ tipo: 'avulso' })} disabled={carregandoLista}>
          <PlusCircle size={16} /> Lançamento avulso
        </button>
      )}
    </Cabecalho>
  );

  if (!mes) {
    return (
      <div>
        {cabecalho}
        <Aviso tipo="info" acao={<Link className="btn btn-sm btn-primary" to={ROTA_GESTAO_AJUDA_CUSTO}>Ir para o Painel</Link>}>
          Nenhuma competência aberta ainda. Abra a competência do mês no Painel para gerar os lançamentos.
        </Aviso>
      </div>
    );
  }

  return (
    <div>
      {cabecalho}

      {!aberta && (
        <Aviso tipo="info">
          A competência {rotuloMes(mes)} está fechada: só consulta. Para mexer em valores, reabra a competência no Painel.
        </Aviso>
      )}
      {estado.erro && <Aviso tipo="erro">{estado.erro}</Aviso>}

      <div className="pj-kpis">
        <StatCard tom="secondary" icone={<Users size={20} />} valor={kpis.beneficiarios} rotulo="Beneficiários"
          ativo={filtroStatus === 'todos'} onClick={() => setFiltroStatus('todos')} />
        <StatCard tom="primary" icone={<Wallet size={20} />} valor={formatarMoeda(kpis.total)} rotulo="Total do mês" />
        <StatCard tom="warning" icone={<ClipboardCheck size={20} />} valor={kpis.conferir} rotulo="Para o DP conferir"
          ativo={filtroStatus === 'conferir'} onClick={() => setFiltroStatus('conferir')} />
        <StatCard tom="accent" icone={<Send size={20} />} valor={kpis.comGestor} rotulo="Com o gestor"
          ativo={filtroStatus === 'aguardando_gestor'} onClick={() => setFiltroStatus('aguardando_gestor')} />
        <StatCard tom="success" icone={<CheckCircle2 size={20} />} valor={kpis.aprovados} rotulo="Aprovados"
          ativo={filtroStatus === 'aprovado'} onClick={() => setFiltroStatus('aprovado')} />
        <StatCard tom="danger" icone={<Clock size={20} />} valor={kpis.excecoes} rotulo="Exceções a decidir"
          ativo={soForaPrazo} onClick={() => setSoForaPrazo((v) => !v)} />
      </div>

      <div className="ac-conf-filtros">
        <div className="table-search">
          <Search size={16} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Beneficiário, obra ou nº da requisição" />
          {busca && <button type="button" className="btn-icon" onClick={() => setBusca('')} title="Limpar busca"><X size={14} /></button>}
        </div>
        <select className="form-select" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} aria-label="Situação">
          <option value="todos">Todas as situações</option>
          <option value="conferir">Para o DP conferir</option>
          {Object.entries(STATUS_LANCAMENTO).map(([v, s]) => <option key={v} value={v}>{s.rotulo}</option>)}
        </select>
        <select className="form-select" value={filtroColigada} onChange={(e) => setFiltroColigada(e.target.value)} aria-label="Coligada">
          <option value="todas">Todas as coligadas</option>
          {EMPRESAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
          <option value="sem">Sem coligada</option>
        </select>
        <label className="pj-check">
          <input type="checkbox" checked={soForaPrazo} onChange={(e) => setSoForaPrazo(e.target.checked)} /> Só fora do prazo
        </label>
        {filtrando && <button type="button" className="btn btn-sm btn-ghost" onClick={limparFiltros}>Limpar filtros</button>}
      </div>

      {carregandoLista && <Carregando texto="Carregando lançamentos…" />}
      {!carregandoLista && !estado.erro && !lista.length && (
        <Vazio>Nenhum lançamento em {rotuloMes(mes)}. Os itens aparecem quando a competência é consolidada no Painel ou quando uma requisição é aprovada.</Vazio>
      )}
      {!carregandoLista && lista.length > 0 && !grupos.length && <Vazio>Nenhum lançamento com estes filtros.</Vazio>}

      {!carregandoLista && grupos.map((g) => (
        <GrupoGestor key={chaveGrupo(g)} grupo={g} aberta={aberta} recolhido={estaRecolhido(chaveGrupo(g))}
          onAlternar={() => alternarGrupo(chaveGrupo(g))}
          onEncaminhar={() => setDialogo({ tipo: 'encaminhar', grupo: g })}
          onAjustar={(item) => setDialogo({ tipo: 'ajustar', item })}
          onHistorico={(item) => setDialogo({ tipo: 'historico', item })}
          onExcecao={(item) => setDialogo({ tipo: 'excecao', item })}
          onTrocarGestor={(item) => setDialogo({ tipo: 'gestor', item })}
          onExcluir={(item) => setDialogo({ tipo: 'excluir', item })} />
      ))}

      {dialogo?.tipo === 'encaminhar' && (
        <DialogoEncaminhar mes={mes} grupo={dialogo.grupo} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
      {dialogo?.tipo === 'ajustar' && (
        <DialogoAjustar item={dialogo.item} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
      {dialogo?.tipo === 'historico' && <DialogoHistorico item={dialogo.item} onFechar={() => setDialogo(null)} />}
      {dialogo?.tipo === 'excecao' && (
        <DialogoExcecao item={dialogo.item} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
      {dialogo?.tipo === 'gestor' && (
        <DialogoGestor item={dialogo.item} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
      {dialogo?.tipo === 'excluir' && (
        <DialogoExcluir item={dialogo.item} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
      {dialogo?.tipo === 'avulso' && (
        <DialogoAvulso mes={mes} onFechar={() => setDialogo(null)} onFeito={aposGravar} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grupo por gestor
// ---------------------------------------------------------------------------

function GrupoGestor({
  grupo: g, aberta, recolhido, onAlternar, onEncaminhar, onAjustar, onHistorico, onExcecao, onTrocarGestor, onExcluir,
}) {
  const podeEncaminhar = aberta && g.pendentesDp > 0 && g.semColigada === 0 && Boolean(g.gestorId);
  let motivoBloqueio;
  if (!aberta) motivoBloqueio = 'Competência fechada.';
  else if (!g.pendentesDp) motivoBloqueio = 'Nada para encaminhar: nenhum item em conferência ou divergência.';
  else if (!g.gestorId) motivoBloqueio = 'Itens sem gestor: não há a quem encaminhar.';
  else if (g.semColigada) motivoBloqueio = 'Há itens sem coligada.';

  const meta = [
    `${g.itens.length} item(ns)`,
    g.pendentesDp ? `${g.pendentesDp} para conferir` : null,
    g.divergencias ? `${g.divergencias} com divergência` : null,
    g.comGestor ? `${g.comGestor} com o gestor` : null,
    g.aprovados ? `${g.aprovados} aprovado(s)` : null,
  ].filter(Boolean).join(' · ');

  return (
    <section className="ac-grupo">
      <div className="ac-grupo-cab">
        <button type="button" className="ac-grupo-alternar" onClick={onAlternar} aria-expanded={!recolhido}>
          {recolhido ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
          <div>
            <div className="ac-grupo-nome">{g.gestorNome}</div>
            <div className="ac-grupo-meta">{meta}</div>
          </div>
        </button>
        <span className="ac-grupo-total">{formatarMoeda(g.total)}</span>
        <button type="button" className="btn btn-sm btn-primary" disabled={!podeEncaminhar} title={motivoBloqueio}
          onClick={onEncaminhar}>
          <Send size={14} /> Validar e encaminhar ao gestor
        </button>
      </div>

      {!recolhido && (
        <div className="ac-grupo-corpo">
          {g.semColigada > 0 && (
            <Aviso tipo="alerta">
              {g.semColigada} item(ns) em conferência sem coligada. Complete a coligada na concessão (tela Concessões) antes de encaminhar: o sistema não deixa seguir sem ela.
            </Aviso>
          )}
          {!g.gestorId && g.pendentesDp > 0 && (
            <Aviso tipo="alerta">Estes itens não têm gestor, então não há quem aprove. Use “Trocar gestor” na linha de cada pessoa.</Aviso>
          )}
          {g.excecoesPendentes > 0 && (
            <Aviso tipo="info">{g.excecoesPendentes} pedido(s) fora do prazo aguardando a decisão de exceção do DP.</Aviso>
          )}
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Beneficiário</th>
                  <th>Coligada</th>
                  <th>Obra</th>
                  <th className="pj-direita">Alimentação</th>
                  <th className="pj-direita">Mobilidade</th>
                  <th className="pj-direita">Moradia</th>
                  <th className="pj-direita" title="Compl. salário / Adicional de 25%">Compl. salário / Adic. 25%</th>
                  <th className="pj-direita">Valor</th>
                  <th>Situação</th>
                  <th className="pj-direita">Ações</th>
                </tr>
              </thead>
              <tbody>
                {g.visiveis.map((l) => (
                  <LinhaLancamento key={l.id} l={l} aberta={aberta}
                    onAjustar={() => onAjustar(l)} onHistorico={() => onHistorico(l)} onExcecao={() => onExcecao(l)}
                    onTrocarGestor={() => onTrocarGestor(l)} onExcluir={() => onExcluir(l)} />
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </section>
  );
}

function LinhaLancamento({ l, aberta, onAjustar, onHistorico, onExcecao, onTrocarGestor, onExcluir }) {
  const alterado = Number(l.valor) !== Number(l.valor_original);
  const excecaoPendente = l.fora_prazo && l.excecao_status === 'pendente' && l.status !== 'cancelado';
  const semQuebra = semQuebraPorItem(l);

  return (
    <tr className={l.status === 'divergencia' ? 'pj-linha-divergente' : ''}>
      <td>
        <b>{l.colaborador_nome}</b>
        <div className="pj-sub">{numReq(l) ? `Requisição nº ${numReq(l)}` : 'Sem requisição'}</div>
        <div className="ac-tags">
          {l.primeira && <span className="ac-tag ac-tag--info">1ª competência</span>}
          {l.tipo !== 'regular' && <span className="ac-tag ac-tag--alerta">{l.tipo === 'ajuste' ? 'Ajuste' : 'Complementar'}</span>}
        </div>
      </td>
      <td>{l.empresa ? rotuloEmpresa(l.empresa) : <span className="ac-tag ac-tag--erro">Sem coligada</span>}</td>
      <td>{l.obra || '—'}</td>
      {semQuebra ? (
        <td colSpan={4} className="pj-direita ac-mini">{l.tipo === 'regular' ? 'Valor proporcional (1ª competência)' : 'Lançamento avulso'}</td>
      ) : (
        <>
          <td className="ac-num">{formatarMoeda(l.alimentacao)}</td>
          <td className="ac-num">{formatarMoeda(l.mobilidade)}</td>
          <td className="ac-num">{formatarMoeda(l.moradia)}</td>
          <td className="ac-num">{formatarMoeda(l.complemento)}</td>
        </>
      )}
      <td className="ac-num">
        <b>{formatarMoeda(l.valor)}</b>
        {alterado && <div className="ac-alterado">Alterado · original {formatarMoeda(l.valor_original)}</div>}
        {l.valor_aprovado != null && <div className="ac-mini">Aprovado: {formatarMoeda(l.valor_aprovado)}</div>}
      </td>
      <td>
        <Situacao tipo="lancamento" valor={l.status} />
        {l.status === 'divergencia' && (
          <div className="ac-divergencia"><b>Gestor apontou:</b> {l.divergencia_motivo || 'sem motivo registrado'}</div>
        )}
        {l.fora_prazo && (
          <div className="ac-tags">
            <span className="ac-tag ac-tag--alerta">Fora do prazo</span>
            {l.excecao_status === 'pendente' && <span className="ac-tag">Exceção a decidir</span>}
            {l.excecao_status === 'aprovada' && <span className="ac-tag ac-tag--ok">Exceção aprovada</span>}
            {l.excecao_status === 'recusada' && <span className="ac-tag ac-tag--erro">Exceção recusada</span>}
          </div>
        )}
        {l.observacao && l.status === 'cancelado' && <div className="pj-sub">{l.observacao}</div>}
      </td>
      <td>
        <div className="pj-acoes-linha">
          {aberta && podeAjustar(l) && (
            <button type="button" className="btn-icon" title="Editar valores" onClick={onAjustar}><Pencil size={16} /></button>
          )}
          {aberta && podeTrocarGestor(l) && (
            <button type="button" className="btn-icon" title="Trocar gestor" aria-label="Trocar gestor" onClick={onTrocarGestor}>
              <UserCog size={16} />
            </button>
          )}
          {aberta && excecaoPendente && (
            <button type="button" className="btn-icon" title="Decidir exceção" onClick={onExcecao}><Gavel size={16} /></button>
          )}
          <button type="button" className="btn-icon" title="Ver histórico" onClick={onHistorico}><History size={16} /></button>
          {aberta && podeExcluir(l) && (
            <button type="button" className="btn-icon" title="Excluir lançamento" aria-label="Excluir lançamento" onClick={onExcluir}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Diálogos
// ---------------------------------------------------------------------------

function useEnvio(onFeito) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async (fn, mensagem) => {
    setOcupado(true);
    setErro('');
    try {
      const r = await fn();
      await onFeito(typeof mensagem === 'function' ? mensagem(r) : mensagem);
    } catch (e) {
      setErro(e.message || 'Não foi possível gravar.');
      setOcupado(false);
    }
  };
  return { ocupado, erro, enviar };
}

function DialogoEncaminhar({ mes, grupo, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const aEnviar = grupo.itens.filter((i) => STATUS_CONFERIR.includes(i.status));
  const total = somaValores(aEnviar);
  const foraPendentes = aEnviar.filter((i) => i.fora_prazo && i.excecao_status === 'pendente').length;

  return (
    <Modal titulo="Validar e encaminhar ao gestor" subtitulo={`${grupo.gestorNome} · ${rotuloMes(mes)}`}
      onFechar={onFechar} bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={ocupado}
            onClick={() => enviar(() => validarEEncaminhar({ mes, gestorId: grupo.gestorId }),
              (n) => `${n ?? aEnviar.length} item(ns) encaminhado(s) a ${grupo.gestorNome}.`)}>
            <Send size={16} /> {ocupado ? 'Encaminhando…' : 'Encaminhar'}
          </button>
        </>
      )}>
      <p>
        {aEnviar.length} item(ns), somando <b>{formatarMoeda(total)}</b>, vão para a aprovação mensal de {grupo.gestorNome}.
        O gestor recebe um aviso no Portal.
      </p>
      {grupo.divergencias > 0 && (
        <Aviso tipo="info">{grupo.divergencias} item(ns) com divergência voltam ao gestor. Confira se o que ele apontou foi resolvido.</Aviso>
      )}
      {foraPendentes > 0 && (
        <Aviso tipo="alerta">
          {foraPendentes} item(ns) fora do prazo ainda sem decisão de exceção. Eles ficam com o DP e só seguem para o gestor depois que a exceção for decidida.
        </Aviso>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}

function DialogoAjustar({ item, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const porItem = !semQuebraPorItem(item);
  const [valorTxt, setValorTxt] = useState('');
  const [itensTxt, setItensTxt] = useState(() => Object.fromEntries(ITENS.map(({ campo }) => [campo, paraCampo(item[campo])])));
  const [justificativa, setJustificativa] = useState('');
  const [documento, setDocumento] = useState('');
  const [tentou, setTentou] = useState(false);

  const itens = Object.fromEntries(ITENS.map(({ campo }) => [campo, lerMoeda(itensTxt[campo])]));
  const erroItem = (campo) => (itens[campo] >= 0 ? '' : 'Informe zero ou um valor positivo, como 1.234,56.');
  const itensInvalidos = ITENS.some(({ campo }) => erroItem(campo));
  const itensIguais = ITENS.every(({ campo }) => itens[campo] === Number(item[campo] || 0));

  const valor = porItem
    ? Math.round((itens.alimentacao + itens.mobilidade + itens.moradia + Number(item.complemento || 0)) * 100) / 100
    : lerMoeda(valorTxt);
  const erroValor = porItem ? '' : Number.isNaN(valor) ? 'Informe um valor válido, como 1.234,56.'
    : valor < 0 ? 'O valor não pode ser negativo. Para descontar, use um lançamento avulso de ajuste.'
      : valor === Number(item.valor) ? 'O valor é igual ao atual.' : '';
  const erroJust = justificativa.trim().length < MIN_JUSTIFICATIVA ? `Mínimo de ${MIN_JUSTIFICATIVA} caracteres.` : '';
  const invalida = STATUS_JA_ENVIADO.includes(item.status);

  const salvar = () => {
    setTentou(true);
    if (erroValor || erroJust || (porItem && (itensInvalidos || itensIguais))) return;
    const comum = { id: item.id, justificativa: justificativa.trim(), documento: documento.trim() };
    enviar(() => (porItem ? ajustarItens({ ...comum, ...itens }) : ajustarValor({ ...comum, valor })),
      `Valor de ${item.colaborador_nome} ajustado para ${formatarMoeda(valor)}.`);
  };

  return (
    <Modal titulo="Editar valores" subtitulo={item.colaborador_nome} onFechar={onFechar} bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={ocupado}>
            {ocupado ? 'Salvando…' : 'Salvar ajuste'}
          </button>
        </>
      )}>
      <div className="pj-pares">
        <div className="pj-par"><small>Valor atual</small><b>{formatarMoeda(item.valor)}</b></div>
        <div className="pj-par"><small>Valor original</small><b>{formatarMoeda(item.valor_original)}</b></div>
        <div className="pj-par"><small>Situação</small><Situacao tipo="lancamento" valor={item.status} /></div>
      </div>
      {invalida && (
        <Aviso tipo="alerta">
          {item.status === 'aprovado' ? 'Este item já foi aprovado pelo gestor.' : 'Este item já está com o gestor.'} Ao salvar, a
          aprovação é desfeita e o item volta para a conferência do DP. Será preciso encaminhar de novo ao gestor.
        </Aviso>
      )}
      {item.status === 'divergencia' && item.divergencia_motivo && (
        <Aviso tipo="info"><b>O gestor apontou:</b> {item.divergencia_motivo}</Aviso>
      )}
      <div className="pj-form-grid">
        {porItem ? ITENS.map(({ campo, rotulo }) => (
          <Campo key={campo} rotulo={`${rotulo} (R$)`} obrigatorio erro={erroItem(campo)}>
            <input className="form-input" inputMode="decimal" value={itensTxt[campo]} autoFocus={campo === 'alimentacao'}
              onChange={(e) => setItensTxt((t) => ({ ...t, [campo]: e.target.value }))} placeholder="0,00" />
          </Campo>
        )) : (
          <Campo rotulo="Novo valor (R$)" obrigatorio erro={tentou || valorTxt ? erroValor : ''} dica="Ex.: 1.234,56">
            <input className="form-input" inputMode="decimal" value={valorTxt} autoFocus
              onChange={(e) => setValorTxt(e.target.value)} placeholder="0,00" />
          </Campo>
        )}
        <Campo rotulo="Documento ou requisição de suporte" dica="Opcional. Ex.: nº da requisição, nome do arquivo.">
          <input className="form-input" value={documento} onChange={(e) => setDocumento(e.target.value)} />
        </Campo>
      </div>
      {porItem && (
        <p>
          Novo total: <b>{itensInvalidos ? '—' : formatarMoeda(valor)}</b>
          {Number(item.complemento) > 0 && ` (com ${formatarMoeda(item.complemento)} de compl. salário / adic. 25%)`}.
          {' '}Vale só para {rotuloMes(item.competencia)}: a concessão não muda.
        </p>
      )}
      {porItem && tentou && itensIguais && <Aviso tipo="erro">Nenhum valor foi alterado.</Aviso>}
      <Campo rotulo="Justificativa" obrigatorio erro={tentou ? erroJust : ''} largura="largo"
        dica="Fica registrada no histórico do item e na auditoria.">
        <textarea className="form-input" rows={3} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}

function DialogoHistorico({ item, onFechar }) {
  const [estado, setEstado] = useState({ carregando: true, lista: [], erro: '' });

  useEffect(() => {
    let vivo = true;
    listarAjustes([item.id]).then(
      (lista) => { if (vivo) setEstado({ carregando: false, lista, erro: '' }); },
      (e) => { if (vivo) setEstado({ carregando: false, lista: [], erro: e.message }); },
    );
    return () => { vivo = false; };
  }, [item.id]);

  return (
    <Modal titulo="Histórico do item" subtitulo={`${item.colaborador_nome} · ${rotuloMes(item.competencia)}`} onFechar={onFechar}
      rodape={<button type="button" className="btn btn-ghost" onClick={onFechar}>Fechar</button>}>
      <div className="pj-pares">
        <div className="pj-par"><small>Valor original</small><b>{formatarMoeda(item.valor_original)}</b></div>
        <div className="pj-par"><small>Valor atual</small><b>{formatarMoeda(item.valor)}</b></div>
        <div className="pj-par"><small>Validado pelo DP</small><b>{dataHora(item.validado_dp_em)}</b></div>
        <div className="pj-par"><small>Decisão do gestor</small><b>{dataHora(item.decidido_gestor_em)}</b></div>
      </div>
      {item.divergencia_motivo && <Aviso tipo="alerta"><b>Divergência:</b> {item.divergencia_motivo}</Aviso>}
      {item.excecao_motivo && <Aviso tipo="info"><b>Exceção ({item.excecao_status}):</b> {item.excecao_motivo}</Aviso>}
      {item.observacao && <Aviso tipo="info"><b>Observação:</b> {item.observacao}</Aviso>}

      <div className="pj-secao-titulo">Ajustes de valor</div>
      {estado.carregando && <Carregando texto="Carregando ajustes…" />}
      {estado.erro && <Aviso tipo="erro">{estado.erro}</Aviso>}
      {!estado.carregando && !estado.erro && !estado.lista.length && <Vazio>Nenhum ajuste de valor neste item.</Vazio>}
      {estado.lista.length > 0 && (
        <ul className="ac-historico">
          {estado.lista.map((a) => (
            <li key={a.id}>
              <div className="ac-historico-topo">
                <b>{ITENS.find((i) => i.campo === a.campo)?.rotulo || 'Total'}: {formatarMoeda(a.valor_anterior)} → {formatarMoeda(a.valor_novo)}</b>
                <span className="ac-mini">{dataHora(a.criado_em)} · {a.usuario_nome} · versão {a.versao}</span>
              </div>
              <div>{a.justificativa}</div>
              {a.documento && <div className="ac-mini">Suporte: {a.documento}</div>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function DialogoExcecao({ item, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const [aprovar, setAprovar] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const erroMotivo = motivo.trim().length < MIN_JUSTIFICATIVA ? `Mínimo de ${MIN_JUSTIFICATIVA} caracteres.` : '';

  const salvar = () => {
    setTentou(true);
    if (aprovar === null || erroMotivo) return;
    enviar(() => decidirExcecao({ id: item.id, aprovar, motivo: motivo.trim() }),
      aprovar ? 'Exceção aprovada.' : 'Exceção recusada: o lançamento foi cancelado.');
  };

  return (
    <Modal titulo="Decidir exceção" subtitulo={`${item.colaborador_nome} · ${formatarMoeda(item.valor)}`} onFechar={onFechar}
      bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Cancelar</button>
          <button type="button" className={`btn ${aprovar === false ? 'btn-danger' : 'btn-primary'}`} onClick={salvar} disabled={ocupado}>
            {ocupado ? 'Salvando…' : 'Registrar decisão'}
          </button>
        </>
      )}>
      <p>O pedido entrou depois da data-limite da competência. Decida se ele vale para este mês.</p>
      <div className="ac-escolha" role="radiogroup">
        <label><input type="radio" name="excecao" checked={aprovar === true} onChange={() => setAprovar(true)} /> Aprovar a exceção</label>
        <label><input type="radio" name="excecao" checked={aprovar === false} onChange={() => setAprovar(false)} /> Recusar</label>
      </div>
      {tentou && aprovar === null && <Aviso tipo="erro">Escolha aprovar ou recusar.</Aviso>}
      {aprovar === false && (
        <Aviso tipo="alerta">Recusar cancela o lançamento deste mês. A concessão continua e entra normalmente na próxima competência.</Aviso>
      )}
      {aprovar === true && (
        <Aviso tipo="info">Com a exceção aprovada, o item segue o fluxo normal e pode entrar em lote depois da aprovação do gestor.</Aviso>
      )}
      <Campo rotulo="Motivo da decisão" obrigatorio erro={tentou ? erroMotivo : ''} largura="largo">
        <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}

function DialogoExcluir({ item, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const erroMotivo = motivo.trim().length < MIN_JUSTIFICATIVA ? `Mínimo de ${MIN_JUSTIFICATIVA} caracteres.` : '';
  const regular = item.tipo === 'regular' && item.concessao_id;

  const salvar = () => {
    setTentou(true);
    if (erroMotivo) return;
    enviar(() => excluirLancamento(item.id, motivo.trim()), `Lançamento de ${item.colaborador_nome} excluído.`);
  };

  return (
    <Modal titulo="Excluir lançamento" subtitulo={`${item.colaborador_nome} · ${formatarMoeda(item.valor)} · ${rotuloMes(item.competencia)}`}
      onFechar={onFechar} bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Voltar</button>
          <button type="button" className="btn btn-danger" onClick={salvar} disabled={ocupado}>
            <Trash2 size={16} /> {ocupado ? 'Excluindo…' : 'Excluir'}
          </button>
        </>
      )}>
      <p>O lançamento sai da competência {rotuloMes(item.competencia)} e não entra em lote. A exclusão fica registrada na auditoria.</p>
      {regular && (
        <Aviso tipo="info">
          A concessão continua: este mês fica sem o lançamento, mesmo que a competência seja consolidada de novo, e os
          próximos meses entram normalmente. Para parar de vez, exclua ou cancele a concessão em Concessões.
        </Aviso>
      )}
      {['aguardando_gestor', 'aprovado'].includes(item.status) && (
        <Aviso tipo="alerta">Este item já está com o gestor ou aprovado por ele. Ele some da aprovação do gestor.</Aviso>
      )}
      <Campo rotulo="Motivo" obrigatorio erro={tentou ? erroMotivo : ''} largura="largo">
        <textarea className="form-input" rows={3} value={motivo} autoFocus onChange={(e) => setMotivo(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}


const ROTULO_PERFIL = { admin: 'Admin', gestor: 'Gestor', coordenador: 'Coordenador', usuario: 'Colaborador' };

/** Busca de pessoa no cadastro do portal (a partir de 2 letras). Escolhida, mostra o nome e "Trocar". */
function BuscaPessoa({ buscar, valor, onEscolher, placeholder, desabilitado }) {
  const [termo, setTermo] = useState('');
  const [res, setRes] = useState({ termo: '', lista: [], erro: '' });

  useEffect(() => {
    const t = termo.trim();
    if (t.length < 2) return undefined;
    let vivo = true;
    const timer = setTimeout(() => {
      buscar(t).then(
        (l) => { if (vivo) setRes({ termo: t, lista: l, erro: '' }); },
        (e) => { if (vivo) setRes({ termo: t, lista: [], erro: e.message }); },
      );
    }, 250);
    return () => { vivo = false; clearTimeout(timer); };
  }, [termo, buscar]);

  if (valor) {
    return (
      <div className="ac-pessoa-escolhida">
        <span>
          <b>{valor.nome}</b>
          {(valor.perfil || valor.email) && (
            <span className="pj-sub"> {[ROTULO_PERFIL[valor.perfil], valor.email].filter(Boolean).join(' · ')}</span>
          )}
        </span>
        <button type="button" className="btn btn-sm btn-ghost" disabled={desabilitado}
          onClick={() => { setTermo(''); onEscolher(null); }}>Trocar</button>
      </div>
    );
  }

  const t = termo.trim();
  const pronto = t.length >= 2 && res.termo === t;
  return (
    <div className="ac-pessoa-busca">
      <input className="form-input" value={termo} onChange={(e) => setTermo(e.target.value)}
        placeholder={placeholder} disabled={desabilitado} />
      {pronto && res.erro && <div className="ac-mini">{res.erro}</div>}
      {pronto && !res.erro && res.lista.length === 0 && <div className="ac-mini">Ninguém encontrado no portal.</div>}
      {pronto && res.lista.length > 0 && (
        <ul className="ac-pessoa-sugestoes">
          {res.lista.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onEscolher(p)}>
                <b>{p.nome}</b>
                <span className="pj-sub"> {[ROTULO_PERFIL[p.perfil], p.email].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DialogoGestor({ item, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const [superior, setSuperior] = useState(null);
  const [gestor, setGestor] = useState(null);
  const [tentou, setTentou] = useState(false);

  // O cadastro pode já ter o gestor certo e só o item estar com o antigo: sugere o do cadastro.
  useEffect(() => {
    let vivo = true;
    superiorDe(item.colaborador_id).then((s) => {
      if (!vivo || !s) return;
      setSuperior(s);
      if (s.id !== item.gestor_id && ['gestor', 'coordenador', 'admin'].includes(s.perfil)) setGestor((g) => g ?? s);
    }, () => { /* sem sugestão: o DP busca o gestor */ });
    return () => { vivo = false; };
  }, [item.colaborador_id, item.gestor_id]);

  let erroGestor = '';
  if (!gestor) erroGestor = 'Escolha o gestor.';
  else if (gestor.id === item.gestor_id && gestor.id === superior?.id) erroGestor = 'Esta pessoa já é a gestora atual.';

  const salvar = () => {
    setTentou(true);
    if (erroGestor) return;
    enviar(() => trocarGestor(item.colaborador_id, gestor.id), `Gestor de ${item.colaborador_nome} trocado para ${gestor.nome}.`);
  };

  return (
    <Modal titulo="Trocar gestor" subtitulo={item.colaborador_nome} onFechar={onFechar} bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={ocupado}>
            {ocupado ? 'Salvando…' : 'Trocar gestor'}
          </button>
        </>
      )}>
      <div className="pj-pares">
        <div className="pj-par"><small>Gestor nesta conferência</small><b>{item.gestor_nome}</b></div>
        <div className="pj-par"><small>Gestor no cadastro</small><b>{superior?.nome || '—'}</b></div>
      </div>
      <Aviso tipo="info">
        É a mesma troca de Gestão de Pessoas: muda o cadastro e vale para todo o portal, inclusive as próximas aprovações.
        Aqui, muda os itens abertos desta pessoa; os aprovados e os que já estão em lote ficam como estão.
      </Aviso>
      {item.status === 'aguardando_gestor' && (
        <Aviso tipo="alerta">Este item já está com o gestor atual. Ele volta para a conferência do DP, para você encaminhar ao novo gestor.</Aviso>
      )}
      <Campo rotulo="Novo gestor" obrigatorio largura="largo" erro={tentou ? erroGestor : ''}
        dica={gestor ? '' : 'Gestores, coordenadores e admins com cadastro no portal.'}>
        <BuscaPessoa buscar={buscarGestores} valor={gestor} onEscolher={setGestor} desabilitado={ocupado}
          placeholder="Digite o nome ou e-mail do gestor" />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}

function DialogoAvulso({ mes, onFechar, onFeito }) {
  const { ocupado, erro, enviar } = useEnvio(onFeito);
  const [concessoes, setConcessoes] = useState({ carregando: true, lista: [], erro: '' });
  const [pessoa, setPessoa] = useState(null);
  const [superior, setSuperior] = useState(null);
  const [concessaoId, setConcessaoId] = useState('');
  const [gestor, setGestor] = useState(null);
  const [empresa, setEmpresa] = useState('');
  const [obra, setObra] = useState('');
  const [tipo, setTipo] = useState('complementar');
  const [valorTxt, setValorTxt] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    let vivo = true;
    listarConcessoes().then(
      (l) => { if (vivo) setConcessoes({ carregando: false, lista: l, erro: '' }); },
      (e) => { if (vivo) setConcessoes({ carregando: false, lista: [], erro: e.message }); },
    );
    return () => { vivo = false; };
  }, []);

  // Concessões da pessoa (menos as canceladas), ativas primeiro.
  const daPessoa = useMemo(() => (pessoa
    ? concessoes.lista
      .filter((c) => c.colaborador_id === pessoa.id && c.status !== 'cancelada')
      .sort((a, b) => (a.status === 'ativa' ? 0 : 1) - (b.status === 'ativa' ? 0 : 1))
    : []), [pessoa, concessoes.lista]);

  // Padrões: os da concessão; sem concessão, o superior do cadastro.
  function aplicarPadroes(conc, sup) {
    if (conc) {
      setGestor(conc.gestor_id ? { id: conc.gestor_id, nome: conc.gestor_nome } : null);
      setEmpresa(conc.empresa || '');
      setObra(conc.obra || '');
    } else {
      setGestor(sup && ['gestor', 'coordenador', 'admin'].includes(sup.perfil) ? sup : null);
      setEmpresa('');
      setObra('');
    }
  }

  async function escolherPessoa(p) {
    setPessoa(p);
    setSuperior(null);
    setConcessaoId('');
    aplicarPadroes(null, null);
    if (!p) return;
    const conc = concessoes.lista
      .filter((c) => c.colaborador_id === p.id && c.status !== 'cancelada')
      .sort((a, b) => (a.status === 'ativa' ? 0 : 1) - (b.status === 'ativa' ? 0 : 1))[0];
    let sup = null;
    try { sup = await superiorDe(p.id); } catch { /* sem superior: o DP escolhe o gestor */ }
    setSuperior(sup);
    if (conc) { setConcessaoId(conc.id); aplicarPadroes(conc, sup); } else aplicarPadroes(null, sup);
  }

  function escolherConcessao(id) {
    setConcessaoId(id);
    aplicarPadroes(daPessoa.find((c) => c.id === id) || null, superior);
  }

  const valor = lerMoeda(valorTxt);
  let erroValor = '';
  if (Number.isNaN(valor)) erroValor = 'Informe um valor válido, como 1.234,56.';
  else if (valor === 0) erroValor = 'O valor não pode ser zero.';
  else if (tipo === 'complementar' && valor < 0) erroValor = 'Complementar é sempre positivo. Para descontar, use Ajuste.';
  const erroJust = justificativa.trim().length < MIN_JUSTIFICATIVA ? `Mínimo de ${MIN_JUSTIFICATIVA} caracteres.` : '';
  const dicaTipo = TIPOS_AVULSO.find((t) => t.valor === tipo)?.dica;

  const salvar = () => {
    setTentou(true);
    if (!pessoa || !gestor || !empresa || erroValor || erroJust) return;
    enviar(() => criarAvulso({
      mes, colaboradorId: pessoa.id, concessaoId, gestorId: gestor.id, empresa, obra: obra.trim(),
      tipo, valor, justificativa: justificativa.trim(),
    }), `Lançamento ${tipo === 'ajuste' ? 'de ajuste' : 'complementar'} criado. Ele entra na conferência do DP.`);
  };

  return (
    <Modal titulo="Lançamento avulso" subtitulo={`Competência ${rotuloMes(mes)}`} onFechar={onFechar} bloqueado={ocupado}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={ocupado}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={salvar} disabled={ocupado}>
            {ocupado ? 'Criando…' : 'Criar lançamento'}
          </button>
        </>
      )}>
      <p>Um valor pontual, só nesta competência. Ele passa pela conferência do DP e pela aprovação do gestor como os demais.</p>
      {concessoes.erro && <Aviso tipo="alerta">Não foi possível carregar as concessões: {concessoes.erro}</Aviso>}
      <Campo rotulo="Beneficiário" obrigatorio largura="largo" erro={tentou && !pessoa ? 'Escolha o beneficiário.' : ''}
        dica={pessoa ? '' : 'Qualquer pessoa com cadastro no portal, com ou sem concessão.'}>
        <BuscaPessoa buscar={buscarColaboradores} valor={pessoa} onEscolher={escolherPessoa} desabilitado={ocupado}
          placeholder="Digite o nome ou e-mail" />
      </Campo>
      {pessoa && (
        <Campo rotulo="Concessão (opcional)" largura="largo"
          dica={daPessoa.length ? 'Escolher uma preenche gestor, coligada e obra.' : 'Esta pessoa não tem concessão: o lançamento fica sem requisição.'}>
          <select className="form-select" value={concessaoId} onChange={(e) => escolherConcessao(e.target.value)}
            disabled={!daPessoa.length}>
            <option value="">{concessoes.carregando ? 'Carregando…' : 'Sem concessão'}</option>
            {daPessoa.map((c) => (
              <option key={c.id} value={c.id}>
                {c.numero_requisicao ? `Requisição nº ${c.numero_requisicao}` : 'Sem requisição'}
                {c.obra ? ` · ${c.obra}` : ''}{c.status !== 'ativa' ? ` · ${c.status}` : ''}
              </option>
            ))}
          </select>
        </Campo>
      )}
      <Campo rotulo="Gestor que aprova" obrigatorio largura="largo" erro={tentou && !gestor ? 'Escolha o gestor.' : ''}
        dica={gestor ? '' : 'Gestores, coordenadores e admins com cadastro no portal.'}>
        <BuscaPessoa buscar={buscarGestores} valor={gestor} onEscolher={setGestor} desabilitado={ocupado}
          placeholder="Digite o nome ou e-mail do gestor" />
      </Campo>
      <div className="pj-form-grid">
        <Campo rotulo="Coligada" obrigatorio erro={tentou && !empresa ? 'Escolha a coligada.' : ''}>
          <select className="form-select" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            <option value="">Escolha…</option>
            {EMPRESAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Obra">
          <input className="form-input" value={obra} onChange={(e) => setObra(e.target.value)} />
        </Campo>
        <Campo rotulo="Tipo" obrigatorio dica={dicaTipo}>
          <select className="form-select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_AVULSO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Valor (R$)" obrigatorio erro={tentou || valorTxt ? erroValor : ''}
          dica={tipo === 'ajuste' ? 'Use sinal de menos para desconto. Ex.: -150,00' : 'Ex.: 1.234,56'}>
          <input className="form-input" inputMode="decimal" value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} placeholder="0,00" />
        </Campo>
      </div>
      <Campo rotulo="Justificativa" obrigatorio erro={tentou ? erroJust : ''} largura="largo">
        <textarea className="form-input" rows={3} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Modal>
  );
}
