import { useEffect, useMemo, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import { Aviso, Carregando, Vazio, SeletorMes, Cabecalho } from '../components/ui';
import { rotuloMes, formatarMoeda, rotuloEmpresa } from '../../../../config/gestaoAjudaCusto';
import { listarEventos, listarLancamentos, listarAjustes } from '../../lib/dados';
import { dataBr, dataHoraBr, normalizar } from '../../../fechamentoPj/lib/formato';
import TableScroll from '../../../../components/UI/TableScroll';
import './auditoria.css';

// Ações gravadas por app_private.ac_evento (supabase_migration_gestao_ajuda_custo.sql).
const ACOES = {
  recebida_da_requisicao: 'Concessão recebida da requisição',
  substituida: 'Concessão substituída por nova requisição',
  cadastro_atualizado: 'Cadastro da concessão atualizado',
  cancelada: 'Concessão cancelada',
  consolidada: 'Competência aberta / consolidada',
  prazo_definido: 'Prazo definido',
  fechada: 'Competência fechada',
  reaberta: 'Competência reaberta',
  valor_ajustado: 'Valor ajustado pelo DP',
  gestor_atualizado: 'Gestor atualizado nos itens abertos',
  superior_alterado: 'Gestor trocado no cadastro pelo DP',
  avulso_criado: 'Lançamento avulso criado',
  encaminhado_ao_gestor: 'Encaminhado ao gestor',
  excecao_aprovada: 'Exceção de prazo aprovada',
  excecao_recusada: 'Exceção de prazo recusada',
  decisao_gestor: 'Decisão do gestor',
  lote_gerado: 'Lote gerado',
  arquivo_baixado: 'Arquivo do lote baixado',
  importacao_confirmada: 'Importação confirmada',
  provisionado: 'Provisionamento confirmado',
  data_prevista_alterada: 'Data prevista de pagamento alterada',
  lote_cancelado: 'Lote cancelado',
  parametros_arquivos: 'Parâmetros dos arquivos alterados',
};

const ENTIDADES = {
  concessao: 'Concessão',
  competencia: 'Competência',
  prazo: 'Prazo',
  lancamento: 'Lançamento',
  lote: 'Lote',
  config: 'Parâmetros',
};

const CHAVES = {
  de: 'De', para: 'Para', valor: 'Valor', total: 'Total', valor_mensal: 'Valor mensal', valor_primeira: '1ª competência',
  requisicao: 'Requisição nº', nova: 'Nova concessão', empresa: 'Coligada', obra: 'Obra', motivo: 'Motivo',
  novos: 'Lançamentos novos', alertas: 'Alertas (dias)', justificativa: 'Justificativa',
  invalidou_aprovacao: 'Desfez a aprovação do gestor', tipo: 'Tipo', itens: 'Itens', aprovados: 'Aprovados',
  divergencias: 'Divergências', codigo: 'Código', destino: 'Destino', hash: 'Arquivo (hash)', versao: 'Versão',
  rejeitados: 'Rejeitados', rm: 'Parâmetros RM', ifood: 'Parâmetros iFood',
};

const CHAVES_MOEDA = new Set(['de', 'para', 'valor', 'total', 'valor_mensal', 'valor_primeira']);
const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Valor do jsonb em texto. "de"/"para" são dinheiro num ajuste e data num prazo: decide pelo tipo. */
function formatarValor(chave, v) {
  if (chave === 'empresa') return rotuloEmpresa(v || null);
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (typeof v === 'number' && CHAVES_MOEDA.has(chave)) return formatarMoeda(v);
  if (typeof v === 'string' && RE_DATA.test(v)) return dataBr(v);
  if (chave === 'hash' && typeof v === 'string') return `${v.slice(0, 12)}…`;
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—';
  if (typeof v === 'object') {
    return Object.entries(v).map(([k, x]) => `${k}: ${typeof x === 'object' ? JSON.stringify(x) : String(x)}`).join(' · ');
  }
  return String(v);
}

function Detalhe({ detalhe }) {
  const pares = Object.entries(detalhe || {}).filter(([k, v]) => k === 'empresa' || (v !== null && v !== undefined && v !== ''));
  if (!pares.length) return null;
  return (
    <dl className="ac-aud-detalhe">
      {pares.map(([k, v]) => (
        <div key={k}>
          <dt>{CHAVES[k] || k}</dt>
          <dd>{formatarValor(k, v)}</dd>
        </div>
      ))}
    </dl>
  );
}

const textoEvento = (e) => normalizar([
  ACOES[e.acao] || e.acao, ENTIDADES[e.entidade] || e.entidade, e.usuario_nome, e.competencia,
  JSON.stringify(e.detalhe || {}),
].join(' '));

export default function Auditoria() {
  const { competencias, mes, setMes, carregando } = useAjudaCusto();
  const [escopo, setEscopo] = useState('mes'); // 'mes' | 'tudo'
  const [entidade, setEntidade] = useState('');
  const [busca, setBusca] = useState('');
  // Resultado guardado com a chave da consulta: enquanto a chave não bate, a
  // tela mostra "carregando" sem precisar zerar o estado dentro do efeito.
  const [ev, setEv] = useState({ chave: undefined, lista: [], erro: '' });
  const [aj, setAj] = useState({ chave: undefined, lista: [], erro: '' });

  const mesFiltro = escopo === 'mes' ? mes : null;
  const eventos = ev.chave === mesFiltro ? ev.lista : null;
  const erro = ev.chave === mesFiltro ? ev.erro : '';
  const ajustes = aj.chave === mes ? aj.lista : null;
  const erroAjustes = aj.chave === mes ? aj.erro : '';

  useEffect(() => {
    if (carregando) return undefined;
    let cancelado = false;
    listarEventos({ mes: mesFiltro, limite: 500 }).then(
      (d) => { if (!cancelado) setEv({ chave: mesFiltro, lista: d, erro: '' }); },
      (e) => { if (!cancelado) setEv({ chave: mesFiltro, lista: [], erro: e.message }); },
    );
    return () => { cancelado = true; };
  }, [mesFiltro, carregando]);

  // Ajustes de valor do mês: pelos lançamentos da competência, para ter o nome.
  useEffect(() => {
    if (carregando || !mes) return undefined;
    let cancelado = false;
    (async () => {
      try {
        const lancs = await listarLancamentos(mes);
        const nomes = new Map(lancs.map((l) => [l.id, l.colaborador_nome]));
        const lista = await listarAjustes(lancs.map((l) => l.id));
        if (!cancelado) {
          setAj({ chave: mes, lista: lista.map((a) => ({ ...a, beneficiario: nomes.get(a.lancamento_id) || '—' })), erro: '' });
        }
      } catch (e) {
        if (!cancelado) setAj({ chave: mes, lista: [], erro: e.message });
      }
    })();
    return () => { cancelado = true; };
  }, [mes, carregando]);

  const filtrados = useMemo(() => {
    const termo = normalizar(busca);
    return (eventos || []).filter((e) => (!entidade || e.entidade === entidade) && (!termo || textoEvento(e).includes(termo)));
  }, [eventos, entidade, busca]);

  if (carregando) return <Carregando />;

  return (
    <>
      <Cabecalho titulo="Auditoria" subtitulo="Quem fez o quê na Gestão de Ajuda de Custo, e cada ajuste de valor com justificativa." Icone={ScrollText}>
        <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
      </Cabecalho>

      <div className="table-container">
        <div className="table-header">
          <div className="pj-toolbar ac-aud-toolbar">
            <div className="table-search">
              <Search size={16} />
              <input type="text" placeholder="Buscar por ação, pessoa ou detalhe" value={busca}
                onChange={(e) => setBusca(e.target.value)} />
            </div>
            <select className="form-select" value={escopo} onChange={(e) => setEscopo(e.target.value)} aria-label="Período">
              <option value="mes" disabled={!mes}>{mes ? `Competência ${rotuloMes(mes)}` : 'Esta competência'}</option>
              <option value="tudo">Tudo</option>
            </select>
            <select className="form-select" value={entidade} onChange={(e) => setEntidade(e.target.value)} aria-label="Assunto">
              <option value="">Todos os assuntos</option>
              {Object.entries(ENTIDADES).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
            <span className="pj-toolbar-direita pj-sub">{filtrados.length} evento(s)</span>
          </div>
        </div>
        {escopo === 'mes' && mes && (
          <p className="pj-sub ac-aud-nota">
            Inclui os eventos sem competência (concessões recebidas, cadastros, parâmetros), que valem para todos os meses.
          </p>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {eventos === null ? <Carregando /> : (
          <ol className="ac-aud-linha">
            {filtrados.map((e) => (
              <li key={e.id} className={`ac-aud-item ac-aud-item--${e.entidade}`}>
                <div className="ac-aud-quando pj-num">{dataHoraBr(e.criado_em)}</div>
                <div className="ac-aud-corpo">
                  <div className="ac-aud-titulo">
                    <strong>{ACOES[e.acao] || e.acao}</strong>
                    <span className="badge pj-neutro">{ENTIDADES[e.entidade] || e.entidade}</span>
                    {e.competencia && <span className="ac-mini">{rotuloMes(e.competencia)}</span>}
                  </div>
                  <div className="ac-mini">por {e.usuario_nome}</div>
                  <Detalhe detalhe={e.detalhe} />
                </div>
              </li>
            ))}
          </ol>
        )}
        {eventos !== null && !filtrados.length && (
          <Vazio>{eventos.length ? 'Nenhum evento com esses filtros.' : 'Nenhum evento registrado.'}</Vazio>
        )}
      </div>

      <div className="table-container">
        <div className="table-header">
          <div className="table-header-title">
            Ajustes de valor {mes ? `· ${rotuloMes(mes)}` : ''}{ajustes ? ` (${ajustes.length})` : ''}
          </div>
        </div>
        {erroAjustes && <Aviso tipo="erro">{erroAjustes}</Aviso>}
        {!mes ? <Vazio>Nenhuma competência aberta ainda.</Vazio> : ajustes === null ? <Carregando /> : (
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Beneficiário</th>
                  <th className="pj-direita">Anterior</th>
                  <th className="pj-direita">Novo</th>
                  <th>Justificativa</th>
                  <th>Quem</th>
                  <th>Quando</th>
                  <th className="pj-direita">Versão</th>
                </tr>
              </thead>
              <tbody>
                {ajustes.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.beneficiario}</strong></td>
                    <td className="pj-direita pj-num">{formatarMoeda(a.valor_anterior)}</td>
                    <td className="pj-direita pj-num pj-num--forte">{formatarMoeda(a.valor_novo)}</td>
                    <td>
                      {a.justificativa}
                      {a.documento && <div className="pj-sub">Documento: {a.documento}</div>}
                    </td>
                    <td>{a.usuario_nome}</td>
                    <td className="pj-num">{dataHoraBr(a.criado_em)}</td>
                    <td className="pj-direita pj-num">{a.versao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!ajustes.length && <Vazio>Nenhum ajuste de valor em {rotuloMes(mes)}.</Vazio>}
          </TableScroll>
        )}
      </div>
    </>
  );
}
