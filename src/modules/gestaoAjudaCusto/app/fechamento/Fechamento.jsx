import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Copy, Download, Search, UserMinus, UserPlus, Wallet } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import { Aviso, Carregando, Vazio, StatCard, Cabecalho, Situacao } from '../components/ui';
import { formatarMoeda, rotuloMes, ROTA_GESTAO_AJUDA_CUSTO } from '../../../../config/gestaoAjudaCusto';
import { listarConferenciaHistorica, listarHistorico, listarLancamentos } from '../../lib/dados';
import { chaveNome, comparativo, paraCsv, somaCampo } from '../../lib/historico';
import { baixar } from '../../../fechamentoPj/lib/arquivos';
import TableScroll from '../../../../components/UI/TableScroll';
import DialogoReplicar from './DialogoReplicar';
import '../historico/historico.css';

const SITUACOES = {
  diferente: 'Valor mudou',
  so_gestao: 'Novo na gestão',
  so_planilha: 'Sem lançamento na gestão',
  igual: 'Igual à planilha',
};

// Visão do mês antes do pagamento: o que a gestão tem, pessoa a pessoa, contra
// a planilha do DP (a do mês, ou a última antes dele). Meses só da planilha
// (01 a 12/2026) aparecem como consulta. Na competência aberta, o DP pode
// replicar pessoas e valores de outro mês (DialogoReplicar).
export default function Fechamento() {
  const { competencias, mes: mesCtx, recarregar, notificar } = useAjudaCusto();
  const [historico, setHistorico] = useState(null);
  const [conferencia, setConferencia] = useState([]);
  const [erro, setErro] = useState('');
  const [escolhido, setEscolhido] = useState(null);
  const [lanc, setLanc] = useState({ mes: null, lista: [] });
  const [filtro, setFiltro] = useState('');
  const [busca, setBusca] = useState('');
  const [replicando, setReplicando] = useState(false);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    Promise.all([listarHistorico(), listarConferenciaHistorica()]).then(
      ([h, c]) => { setHistorico(h); setConferencia(c); },
      (e) => setErro(e.message),
    );
  }, []);

  const meses = useMemo(() => {
    const todos = new Set([...(historico || []).map((h) => h.competencia), ...competencias.map((c) => c.mes)]);
    return [...todos].sort().reverse();
  }, [historico, competencias]);
  const mes = escolhido || mesCtx || meses[0] || null;
  const naGestao = competencias.some((c) => c.mes === mes);
  const aberta = competencias.some((c) => c.mes === mes && c.status === 'aberta');

  useEffect(() => {
    if (!mes || !naGestao) return undefined;
    let cancelado = false;
    listarLancamentos(mes).then(
      (lista) => { if (!cancelado) setLanc({ mes, lista }); },
      (e) => { if (!cancelado) setErro(e.message); },
    );
    return () => { cancelado = true; };
  }, [mes, naGestao, versao]);

  const lancamentos = useMemo(() => (naGestao && lanc.mes === mes ? lanc.lista : []), [naGestao, lanc, mes]);
  const carregandoLanc = naGestao && lanc.mes !== mes;

  const aposReplicar = async (mensagem) => {
    setReplicando(false);
    notificar(mensagem);
    setLanc({ mes: null, lista: [] });
    setVersao((v) => v + 1);
    await recarregar();
  };
  const comp = useMemo(
    () => (historico && mes ? comparativo({ mes, historico, lancamentos, conferencia }) : { referencia: null, linhas: [] }),
    [mes, historico, lancamentos, conferencia],
  );

  const contagem = useMemo(() => {
    const c = { diferente: 0, so_gestao: 0, so_planilha: 0, igual: 0 };
    for (const l of comp.linhas) c[l.situacao] += 1;
    return c;
  }, [comp]);
  const linhas = useMemo(() => {
    const termo = chaveNome(busca);
    return comp.linhas.filter((l) => (!filtro || l.situacao === filtro)
      && (!termo || [l.nome, l.gestor, l.obra].some((x) => chaveNome(x).includes(termo))));
  }, [comp, filtro, busca]);

  const refPropria = comp.referencia === mes;
  const temConferencia = comp.linhas.some((l) => l.conferencia);
  const totalGestao = somaCampo(comp.linhas, 'gestao');
  const totalPlanilha = somaCampo(comp.linhas, 'planilha');

  const exportar = () => {
    const cols = [
      { id: 'nome', rotulo: 'Colaborador' }, { id: 'gestor', rotulo: 'Gestor' }, { id: 'obra', rotulo: 'Obra' },
      { id: 'planilha', rotulo: `Planilha ${rotuloMes(comp.referencia)}`, moeda: true },
      { id: 'gestao', rotulo: `Gestão ${rotuloMes(mes)}`, moeda: true },
      { id: 'diferenca', rotulo: 'Diferença', moeda: true }, { id: 'situacaoTxt', rotulo: 'Situação' },
    ];
    baixar(paraCsv(linhas.map((l) => ({ ...l, situacaoTxt: SITUACOES[l.situacao] })), cols),
      `Fechamento_Ajuda_Custo_${mes}.csv`, 'text/csv;charset=utf-8');
  };

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!historico) return <Carregando />;

  return (
    <>
      <Cabecalho titulo="Fechamento mensal" Icone={CalendarCheck}
        subtitulo="O mês pessoa a pessoa, antes do pagamento, comparado com a planilha do DP.">
        <label className="pj-seletor-comp">
          <span>Competência</span>
          <select className="form-select" value={mes || ''} onChange={(e) => { setEscolhido(e.target.value); setFiltro(''); }}>
            {meses.map((m) => (
              <option key={m} value={m}>
                {rotuloMes(m)} · {competencias.some((c) => c.mes === m) ? 'gestão' : 'só planilha'}
              </option>
            ))}
          </select>
        </label>
        {aberta && (
          <button type="button" className="btn btn-primary" onClick={() => setReplicando(true)} disabled={meses.length < 2}>
            <Copy size={16} /> Replicar de outro mês
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={exportar} disabled={!linhas.length}>
          <Download size={16} /> Exportar CSV
        </button>
      </Cabecalho>

      {replicando && (
        <DialogoReplicar mes={mes} meses={meses} naGestao={(m) => competencias.some((c) => c.mes === m)}
          onFechar={() => setReplicando(false)} onFeito={aposReplicar} />
      )}

      {!naGestao ? (
        <Aviso>
          {rotuloMes(mes)} é anterior à gestão: aqui só existe a planilha. O detalhe linha a linha está no{' '}
          <Link to={`${ROTA_GESTAO_AJUDA_CUSTO}/historico`}>Histórico 2026</Link>.
        </Aviso>
      ) : !comp.referencia ? (
        <Aviso>Não há planilha anterior a {rotuloMes(mes)} para comparar.</Aviso>
      ) : (
        <Aviso>
          Comparando a gestão de <strong>{rotuloMes(mes)}</strong> com a planilha de <strong>{rotuloMes(comp.referencia)}</strong>
          {refPropria ? '.' : ' (a última antes deste mês): diferença aqui é mudança de um mês para o outro, não erro.'}
          {' '}A comparação é pelo nome; nomes escritos de outro jeito aparecem como duas pessoas.
        </Aviso>
      )}

      <div className="pj-kpis ac-hist-kpis">
        <StatCard tom="primary" icone={<Wallet size={22} />} valor={formatarMoeda(totalGestao)}
          rotulo={`Gestão ${rotuloMes(mes)}`} detalhe={naGestao ? `${comp.linhas.filter((l) => l.gestao !== null).length} pessoa(s)` : 'sem gestão'} />
        <StatCard tom="secondary" icone={<Wallet size={22} />} valor={formatarMoeda(totalPlanilha)}
          rotulo={`Planilha ${rotuloMes(comp.referencia)}`} detalhe={`${comp.linhas.filter((l) => l.planilha !== null).length} pessoa(s)`} />
        {naGestao && (
          <>
            <StatCard tom="success" icone={<UserPlus size={22} />} valor={contagem.so_gestao} rotulo="Novos na gestão"
              ativo={filtro === 'so_gestao'} onClick={() => setFiltro(filtro === 'so_gestao' ? '' : 'so_gestao')} />
            <StatCard tom="warning" icone={<UserMinus size={22} />} valor={contagem.so_planilha} rotulo="Sem lançamento na gestão"
              ativo={filtro === 'so_planilha'} onClick={() => setFiltro(filtro === 'so_planilha' ? '' : 'so_planilha')} />
          </>
        )}
      </div>

      <div className="table-container">
        <div className="table-header">
          <div className="pj-toolbar ac-hist-toolbar">
            {naGestao && (
              <div className="ac-fech-filtros" role="group" aria-label="Situação">
                {[['', `Todos (${comp.linhas.length})`], ...Object.entries(SITUACOES).map(([k, r]) => [k, `${r} (${contagem[k]})`])].map(([k, r]) => (
                  <button key={k || 'todos'} type="button" className={`ac-fech-filtro ${filtro === k ? 'ativo' : ''}`}
                    aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{r}</button>
                ))}
              </div>
            )}
            <div className="table-search">
              <Search size={16} />
              <input type="text" placeholder="Buscar nome, gestor ou obra" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
        </div>

        {carregandoLanc ? <Carregando /> : !linhas.length ? <Vazio>Nada a mostrar com estes filtros.</Vazio> : (
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Gestor</th>
                  <th>Obra</th>
                  <th className="ac-num">Planilha {rotuloMes(comp.referencia)}</th>
                  {naGestao && <th className="ac-num">Gestão {rotuloMes(mes)}</th>}
                  {naGestao && <th className="ac-num">Diferença</th>}
                  {naGestao && <th>Situação</th>}
                  {temConferencia && <th>Conferência da planilha</th>}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.chave}>
                    <td>{l.nome}</td>
                    <td>{l.gestor || '—'}</td>
                    <td>{l.obra || '—'}</td>
                    <td className="ac-num">{l.planilha === null ? '—' : formatarMoeda(l.planilha)}</td>
                    {naGestao && (
                      <td className="ac-num">
                        {l.gestao === null ? '—' : formatarMoeda(l.gestao)}
                        {l.itens > 1 && <div className="ac-mini">{l.itens} lançamentos</div>}
                      </td>
                    )}
                    {naGestao && (
                      <td className={`ac-num ${l.diferenca > 0 ? 'ac-fech-dif--mais' : l.diferenca < 0 ? 'ac-fech-dif--menos' : ''}`}>
                        {l.diferenca === null || l.diferenca === 0 ? '—' : `${l.diferenca > 0 ? '+' : ''}${formatarMoeda(l.diferenca)}`}
                      </td>
                    )}
                    {naGestao && (
                      <td>
                        <div className="ac-mini">{SITUACOES[l.situacao]}</div>
                        {[...new Set(l.statusGestao)].map((s) => <Situacao key={s} tipo="lancamento" valor={s} />)}
                      </td>
                    )}
                    {temConferencia && (
                      <td className="ac-mini">
                        {l.conferencia
                          ? <>{l.conferencia.validacao || '—'}{l.conferencia.recarga != null && <> · recarga {formatarMoeda(l.conferencia.recarga)}</>}{l.conferencia.centro && <> · {l.conferencia.centro}</>}</>
                          : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </div>
    </>
  );
}
