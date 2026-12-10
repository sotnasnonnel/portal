import { useEffect, useMemo, useState } from 'react';
import { Download, History, ListChecks, Search, Wallet } from 'lucide-react';
import { Aviso, Carregando, Vazio, StatCard, Cabecalho } from '../components/ui';
import { formatarMoeda, rotuloMes } from '../../../../config/gestaoAjudaCusto';
import { listarHistorico } from '../../lib/dados';
import { COLUNAS_HISTORICO, filtrarHistorico, paraCsv, somaCampo } from '../../lib/historico';
import { baixar } from '../../../fechamentoPj/lib/arquivos';
import TableScroll from '../../../../components/UI/TableScroll';
import './historico.css';

const POR_PAGINA = 50;

// Planilhas de Ajuda de Custo de 01 a 11/2026, como vieram (ac_historico).
// Consulta: nada daqui vira lançamento nem pagamento.
export default function Historico() {
  const [linhas, setLinhas] = useState(null);
  const [erro, setErro] = useState('');
  const [mes, setMes] = useState('');
  const [busca, setBusca] = useState('');
  const [todasColunas, setTodasColunas] = useState(false);
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    listarHistorico().then(setLinhas, (e) => setErro(e.message));
  }, []);

  const meses = useMemo(() => [...new Set((linhas || []).map((h) => h.competencia))].sort().reverse(), [linhas]);
  const filtradas = useMemo(() => filtrarHistorico(linhas, { mes, busca }), [linhas, mes, busca]);
  const colunas = todasColunas ? COLUNAS_HISTORICO : COLUNAS_HISTORICO.filter((c) => c.principal);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas - 1);
  const visiveis = filtradas.slice(paginaAtual * POR_PAGINA, (paginaAtual + 1) * POR_PAGINA);

  const exportar = () => {
    const cols = [{ id: 'competencia', rotulo: 'Competência' }, { id: 'linha_origem', rotulo: 'Linha da planilha', numero: true }, ...COLUNAS_HISTORICO];
    baixar(paraCsv(filtradas, cols), `Historico_Ajuda_Custo_${mes || '2026'}.csv`, 'text/csv;charset=utf-8');
  };

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!linhas) return <Carregando />;

  return (
    <>
      <Cabecalho titulo="Histórico 2026" Icone={History}
        subtitulo="As planilhas mensais de Ajuda de Custo de 01 a 11/2026, como foram preenchidas. Só consulta.">
        <button type="button" className="btn btn-secondary" onClick={exportar} disabled={!filtradas.length}>
          <Download size={16} /> Exportar CSV
        </button>
      </Cabecalho>

      <Aviso>
        Os valores estão como na planilha, sem correção: erros como <code>#REF!</code> e textos em campos de valor foram
        mantidos (o valor fica em branco). Nada deste histórico entra em lote ou pagamento.
      </Aviso>

      <div className="pj-kpis ac-hist-kpis">
        <StatCard tom="secondary" icone={<ListChecks size={22} />} valor={filtradas.length} rotulo="Registros" />
        <StatCard tom="primary" icone={<Wallet size={22} />} valor={formatarMoeda(somaCampo(filtradas, 'a_pagar'))} rotulo="Total a pagar" />
        <StatCard tom="accent" icone={<Wallet size={22} />} valor={formatarMoeda(somaCampo(filtradas, 'total'))} rotulo="Total composição" />
      </div>

      <div className="table-container">
        <div className="table-header">
          <div className="pj-toolbar ac-hist-toolbar">
            <select className="form-select" value={mes} aria-label="Competência"
              onChange={(e) => { setMes(e.target.value); setPagina(0); }}>
              <option value="">Todos os meses</option>
              {meses.map((m) => <option key={m} value={m}>{rotuloMes(m)}</option>)}
            </select>
            <div className="table-search">
              <Search size={16} />
              <input type="text" placeholder="Buscar nome, formato, obra, gestor ou observação" value={busca}
                onChange={(e) => { setBusca(e.target.value); setPagina(0); }} />
            </div>
            <label className="ac-hist-check">
              <input type="checkbox" checked={todasColunas} onChange={(e) => setTodasColunas(e.target.checked)} />
              Todas as colunas
            </label>
          </div>
        </div>

        {!filtradas.length ? <Vazio>Nenhum registro com estes filtros.</Vazio> : (
          <TableScroll>
            <table className="data-table ac-hist-tabela">
              <thead>
                <tr>
                  {!mes && <th>Mês</th>}
                  {colunas.map((c) => <th key={c.id} className={c.moeda || c.numero ? 'ac-num' : ''}>{c.rotulo}</th>)}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((h) => (
                  <tr key={h.id}>
                    {!mes && <td className="ac-mini">{rotuloMes(h.competencia)}</td>}
                    {colunas.map((c) => (
                      <td key={c.id} className={c.moeda || c.numero ? 'ac-num' : ''} title={h[c.id] == null ? '' : String(h[c.id])}>
                        {h[c.id] == null || h[c.id] === '' ? '—' : c.moeda ? formatarMoeda(h[c.id]) : String(h[c.id])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}

        {filtradas.length > POR_PAGINA && (
          <div className="ac-hist-paginacao">
            <span className="pj-sub">
              {paginaAtual * POR_PAGINA + 1}–{Math.min(filtradas.length, (paginaAtual + 1) * POR_PAGINA)} de {filtradas.length}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={paginaAtual === 0}
              onClick={() => setPagina(paginaAtual - 1)}>Anterior</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={paginaAtual >= totalPaginas - 1}
              onClick={() => setPagina(paginaAtual + 1)}>Próxima</button>
          </div>
        )}
      </div>
    </>
  );
}
