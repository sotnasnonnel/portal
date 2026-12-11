import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Package, Download, CheckCheck, CalendarCheck, XCircle } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import {
  Cabecalho, SeletorMes, Situacao, Aviso, Carregando, Vazio,
} from '../components/ui';
import { listarLancamentos, listarLotes, obterConfig, criarLote } from '../../lib/dados';
import { pendenciasTxt } from '../../lib/arquivos';
import {
  COLIGADAS_LOTE, DESTINOS, TIPOS_LOTE, bloqueioDoLote, somaValores, formatarMoeda, rotuloMes, rotuloEmpresa,
} from '../../../../config/gestaoAjudaCusto';
import TableScroll from '../../../../components/UI/TableScroll';
import {
  DialogoBaixar, DialogoImportacao, DialogoProvisionamento, DialogoCancelar,
} from './DialogosLote';
import ParametrosArquivos from './ParametrosArquivos';
import './lotes.css';

const rotuloDestino = (d) => DESTINOS.find((x) => x.valor === d)?.rotulo || d;
const rotuloTipo = (t) => (t === 'misto' ? 'Misto' : TIPOS_LOTE.find((x) => x.valor === t)?.rotulo || t);
const TODOS = 'todos';
const dataBr = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

/**
 * Lotes de pagamento (DP): monta o lote com os itens aprovados (de uma
 * coligada ou das duas), baixa os arquivos (TXT de recarga do RM, planilha de
 * recarga do iFood e CSV de validação) e acompanha importação e provisionamento.
 */
export default function Lotes() {
  const { competencias, mes, setMes, carregando: carregandoComp, notificar } = useAjudaCusto();
  const [dados, setDados] = useState(null); // { itens, lotes, config }
  const [erro, setErro] = useState('');

  // Filtros e seleção da montagem.
  const [coligada, setColigada] = useState('');
  const [tipoEscolhido, setTipoEscolhido] = useState(null);
  const [selecao, setSelecao] = useState(() => new Set());
  const [dataPrevista, setDataPrevista] = useState('');
  const [gerando, setGerando] = useState(false);

  const [dialogo, setDialogo] = useState(null); // { tipo, lote }

  const carregar = useCallback(async () => {
    if (!mes) { setDados({ itens: [], lotes: [], config: null }); return; }
    setErro('');
    try {
      const [itens, lotes, config] = await Promise.all([listarLancamentos(mes), listarLotes(mes), obterConfig()]);
      setDados({ itens, lotes, config });
    } catch (e) {
      setErro(e.message);
      setDados((d) => d || { itens: [], lotes: [], config: null });
    }
  }, [mes]);

  useEffect(() => { carregar(); }, [carregar]);

  // Troca de mês: zera a montagem.
  const [mesDaMontagem, setMesDaMontagem] = useState(mes);
  if (mesDaMontagem !== mes) {
    setMesDaMontagem(mes);
    setSelecao(new Set());
    setTipoEscolhido(null);
    setDados(null);
  }

  const liberados = useMemo(
    () => (dados?.itens || []).filter((l) => l.status === 'aprovado' && !l.lote_id),
    [dados],
  );
  // Filtro de tipo: o escolhido, senão Todos.
  const tipo = tipoEscolhido || TODOS;

  const visiveis = useMemo(
    () => liberados.filter((l) => (!coligada || coligada === 'AMBAS' || l.empresa === coligada) && (tipo === TODOS || l.tipo === tipo)),
    [liberados, coligada, tipo],
  );
  const selecionaveis = useMemo(
    () => (coligada ? visiveis.filter((l) => !bloqueioDoLote(l)) : []),
    [visiveis, coligada],
  );
  const selecionados = useMemo(() => selecionaveis.filter((l) => selecao.has(l.id)), [selecionaveis, selecao]);
  const totalSelecionado = somaValores(selecionados);
  const todosMarcados = selecionaveis.length > 0 && selecionados.length === selecionaveis.length;
  // Caixa do cabeçalho fica "parcial" quando só parte está marcada.
  const marcarTodosRef = useRef(null);
  useEffect(() => {
    if (marcarTodosRef.current) {
      marcarTodosRef.current.indeterminate = selecionados.length > 0 && !todosMarcados;
    }
  });
  const comPendencia = selecionados.filter((l) => pendenciasTxt(l).length).length;
  // Tipo gravado no lote: o dos itens marcados; tipos diferentes juntos = 'misto'.
  const tiposMarcados = [...new Set(selecionados.map((l) => l.tipo))];
  const tipoDoLote = tiposMarcados.length === 1 ? tiposMarcados[0] : (tiposMarcados.length ? 'misto' : (tipo === TODOS ? null : tipo));

  const contagemPorTipo = useMemo(() => {
    const m = {};
    liberados.forEach((l) => { m[l.tipo] = (m[l.tipo] || 0) + 1; });
    return m;
  }, [liberados]);

  function alternar(id) {
    setSelecao((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function gerarLote() {
    setGerando(true);
    try {
      await criarLote({
        mes, ids: selecionados.map((l) => l.id), destino: 'fluxus', tipo: tipoDoLote, dataPrevista: dataPrevista || null,
      });
      notificar(`Lote gerado com ${selecionados.length} item(ns).`);
      setSelecao(new Set());
      await carregar();
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setGerando(false);
    }
  }

  const itensDoLote = (lote) => (dados?.itens || []).filter((l) => l.lote_id === lote.id);
  const fecharDialogo = () => setDialogo(null);
  const concluirDialogo = () => { setDialogo(null); carregar(); };

  if (carregandoComp) return <Carregando />;

  const config = dados?.config;

  return (
    <>
      <Cabecalho titulo="Lotes de pagamento" Icone={Package}
        subtitulo="Monte o lote com os itens aprovados, baixe o arquivo e acompanhe a importação e o provisionamento.">
        <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
      </Cabecalho>

      <Aviso tipo="alerta">
        Cada lote gera três arquivos: o <b>TXT de recarga</b> para o Fluxus, a <b>planilha de recarga</b> do iFood e
        o <b>CSV de validação</b> dos valores. Nada é importado automaticamente: o DP importa no Fluxus e no iFood e
        depois confirma nesta tela.
      </Aviso>

      {!mes && <Vazio>Nenhuma competência aberta ainda.</Vazio>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {mes && dados === null && <Carregando />}

      {mes && dados !== null && (
        <>
          <div className="aclt-montagem">
            <div className="table-container">
              <div className="table-header">
                <div className="table-header-title">Itens liberados ({liberados.length})</div>
                <div className="aclt-filtros">
                  <label className="aclt-filtro">
                    Coligada
                    <select className="form-select" value={coligada}
                      onChange={(e) => { setColigada(e.target.value); setSelecao(new Set()); }}>
                      <option value="">Escolha a coligada</option>
                      {COLIGADAS_LOTE.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
                    </select>
                  </label>
                  <label className="aclt-filtro">
                    Tipo
                    <select className="form-select" value={tipo}
                      onChange={(e) => { setTipoEscolhido(e.target.value); setSelecao(new Set()); }}>
                      <option value={TODOS}>Todos ({liberados.length})</option>
                      {TIPOS_LOTE.map((t) => (
                        <option key={t.valor} value={t.valor}>
                          {t.rotulo}{contagemPorTipo[t.valor] ? ` (${contagemPorTipo[t.valor]})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {coligada && selecionaveis.length > 0 && (
                <div className="pj-selecao">
                  <span>{selecionados.length} de {selecionaveis.length} selecionado(s)</span>
                  <button type="button" className="btn btn-sm btn-ghost"
                    onClick={() => setSelecao(new Set(selecionaveis.map((l) => l.id)))}
                    disabled={todosMarcados}>Marcar todos</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelecao(new Set())}
                    disabled={!selecionados.length}>Limpar</button>
                </div>
              )}

              {visiveis.length === 0 ? (
                <Vazio>
                  {liberados.length
                    ? 'Nenhum item liberado com estes filtros.'
                    : 'Nenhum item aprovado aguardando lote neste mês.'}
                </Vazio>
              ) : (
                <TableScroll>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="pj-centro">
                          <input type="checkbox" ref={marcarTodosRef} checked={todosMarcados}
                            disabled={!selecionaveis.length}
                            onChange={() => setSelecao(todosMarcados ? new Set() : new Set(selecionaveis.map((l) => l.id)))}
                            title={!coligada ? 'Escolha a coligada para montar o lote' : 'Marcar ou desmarcar todos'}
                            aria-label="Marcar todos" />
                        </th>
                        <th>Beneficiário</th>
                        <th>Coligada</th>
                        <th>Obra</th>
                        <th className="pj-direita">Valor</th>
                        <th>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiveis.map((l) => {
                        const bloqueio = bloqueioDoLote(l);
                        const faltas = pendenciasTxt(l);
                        const podeMarcar = !!coligada && !bloqueio;
                        return (
                          <tr key={l.id} className={bloqueio ? 'aclt-bloqueada' : (selecao.has(l.id) ? 'pj-linha-selecionada' : '')}>
                            <td className="pj-centro">
                              <input type="checkbox" checked={podeMarcar && selecao.has(l.id)} disabled={!podeMarcar}
                                onChange={() => alternar(l.id)}
                                title={!coligada ? 'Escolha a coligada para montar o lote' : (bloqueio || '')}
                                aria-label={`Selecionar ${l.colaborador_nome}`} />
                            </td>
                            <td>
                              <b>{l.colaborador_nome}</b>
                              <div className="pj-sub">Gestor: {l.gestor_nome}</div>
                            </td>
                            <td>{rotuloEmpresa(l.empresa)}</td>
                            <td>{l.obra || '—'}</td>
                            <td className="pj-direita"><span className="ac-num">{formatarMoeda(l.valor)}</span></td>
                            <td>
                              {bloqueio
                                ? <span className="aclt-bloqueio">{bloqueio}</span>
                                : <span className="ac-mini">Liberado</span>}
                              {!bloqueio && faltas.length > 0 && (
                                <div className="aclt-pendencia">Falta para o arquivo: {faltas.join(', ')}</div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TableScroll>
              )}
            </div>

            <aside className="pj-cartao aclt-painel">
              <h3>Novo lote</h3>
              <div className="pj-pares">
                <div className="pj-par"><small>Coligada</small><b>{coligada ? rotuloEmpresa(coligada) : '—'}</b></div>
                <div className="pj-par"><small>Arquivos</small><b>TXT + recarga + validação</b></div>
                <div className="pj-par"><small>Tipo</small><b>{tipoDoLote ? rotuloTipo(tipoDoLote) : '—'}</b></div>
                <div className="pj-par"><small>Itens</small><b>{selecionados.length}</b></div>
              </div>
              <div>
                <div className="ac-mini">Total</div>
                <div className="aclt-total">{formatarMoeda(totalSelecionado)}</div>
              </div>
              <label className="form-group pj-campo">
                <span className="form-label">Data prevista de pagamento</span>
                <input type="date" className="form-input" value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} />
                <span className="form-hint">Pode ser confirmada depois, no provisionamento.</span>
              </label>
              {!coligada && <span className="ac-mini">Escolha a coligada no filtro: uma delas ou as duas.</span>}
              {comPendencia > 0 && (
                <Aviso tipo="alerta">
                  {comPendencia} item(ns) com valor zerado. O lote pode ser gerado, mas o download do TXT fica
                  travado até corrigir o valor.
                </Aviso>
              )}
              <button type="button" className="btn btn-primary" onClick={gerarLote}
                disabled={gerando || !coligada || !selecionados.length}>
                <Package size={16} /> {gerando ? 'Gerando…' : 'Gerar lote'}
              </button>
            </aside>
          </div>

          <div className="table-container">
            <div className="table-header">
              <div className="table-header-title">Lotes de {rotuloMes(mes)} ({dados.lotes.length})</div>
            </div>
            {dados.lotes.length === 0 ? (
              <Vazio>Nenhum lote gerado neste mês.</Vazio>
            ) : (
              <TableScroll>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Coligada</th>
                      <th>Destino</th>
                      <th>Tipo</th>
                      <th className="pj-direita">Itens</th>
                      <th className="pj-direita">Total</th>
                      <th>Data prevista</th>
                      <th>Situação</th>
                      <th className="pj-direita">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.lotes.map((lote) => (
                      <tr key={lote.id}>
                        <td>
                          <b>{lote.codigo}</b>
                          {lote.arquivo_versao > 0 && <div className="pj-sub">Arquivo baixado (v{lote.arquivo_versao})</div>}
                          {lote.status === 'cancelado' && lote.cancelado_motivo && (
                            <div className="pj-sub">{lote.cancelado_motivo}</div>
                          )}
                        </td>
                        <td>{rotuloEmpresa(lote.empresa)}</td>
                        <td>{rotuloDestino(lote.destino)}</td>
                        <td>{rotuloTipo(lote.tipo)}</td>
                        <td className="pj-direita">{lote.qtd_itens}</td>
                        <td className="pj-direita"><span className="ac-num">{formatarMoeda(lote.total)}</span></td>
                        <td>{dataBr(lote.data_prevista)}</td>
                        <td><Situacao tipo="lote" valor={lote.status} /></td>
                        <td>
                          <div className="aclt-acoes">
                            {lote.status !== 'cancelado' && (
                              <button type="button" className="btn btn-sm btn-outline"
                                onClick={() => setDialogo({ tipo: 'baixar', lote })}>
                                <Download size={14} /> Baixar arquivos
                              </button>
                            )}
                            {lote.status === 'gerado' && (
                              <button type="button" className="btn btn-sm btn-primary"
                                onClick={() => setDialogo({ tipo: 'importacao', lote })}>
                                <CheckCheck size={14} /> Confirmar importação
                              </button>
                            )}
                            {(lote.status === 'importado' || lote.status === 'provisionado') && (
                              <button type="button" className={`btn btn-sm ${lote.status === 'importado' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setDialogo({ tipo: 'provisionamento', lote })}>
                                <CalendarCheck size={14} />
                                {lote.status === 'importado' ? ' Confirmar provisionamento' : ' Alterar data'}
                              </button>
                            )}
                            {lote.status === 'gerado' && (
                              <button type="button" className="btn btn-sm btn-ghost"
                                onClick={() => setDialogo({ tipo: 'cancelar', lote })}>
                                <XCircle size={14} /> Cancelar lote
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>

          {config && (
            <ParametrosArquivos key={config.atualizado_em || 'cfg'} config={config} onSalvo={carregar} notificar={notificar} />
          )}
        </>
      )}

      {dialogo?.tipo === 'baixar' && (
        <DialogoBaixar lote={dialogo.lote} itens={itensDoLote(dialogo.lote)} config={config}
          onFechar={fecharDialogo} onFeito={concluirDialogo} notificar={notificar} />
      )}
      {dialogo?.tipo === 'importacao' && (
        <DialogoImportacao lote={dialogo.lote} itens={itensDoLote(dialogo.lote)}
          onFechar={fecharDialogo} onFeito={concluirDialogo} notificar={notificar} />
      )}
      {dialogo?.tipo === 'provisionamento' && (
        <DialogoProvisionamento lote={dialogo.lote} onFechar={fecharDialogo} onFeito={concluirDialogo} notificar={notificar} />
      )}
      {dialogo?.tipo === 'cancelar' && (
        <DialogoCancelar lote={dialogo.lote} onFechar={fecharDialogo} onFeito={concluirDialogo} notificar={notificar} />
      )}
    </>
  );
}
