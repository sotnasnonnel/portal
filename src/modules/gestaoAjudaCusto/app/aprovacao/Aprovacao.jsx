import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { useAjudaCusto } from '../components/contexto';
import {
  Cabecalho, SeletorMes, Situacao, Modal, Aviso, Carregando, Vazio, Campo,
} from '../components/ui';
import { listarLancamentos, decidirGestor } from '../../lib/dados';
import {
  ROTA_GESTAO_AJUDA_CUSTO, MIN_JUSTIFICATIVA, formatarMoeda, rotuloMes, rotuloEmpresa, somaValores,
} from '../../../../config/gestaoAjudaCusto';
import TableScroll from '../../../../components/UI/TableScroll';
import './aprovacao.css';

// Composição do valor (alimentação, mobilidade, moradia, complemento), quando informada.
function Quebra({ l }) {
  const partes = [
    ['Alimentação', l.alimentacao], ['Mobilidade', l.mobilidade], ['Moradia', l.moradia], ['Compl. salário / Adic. 25%', l.complemento],
  ].filter(([, v]) => Number(v) > 0);
  if (!partes.length) return null;
  return <div className="acap-quebra">{partes.map(([r, v]) => `${r} ${formatarMoeda(v)}`).join(' · ')}</div>;
}

function Valor({ l }) {
  const ajustado = Number(l.valor) !== Number(l.valor_original);
  return (
    <>
      <span className="ac-num"><b>{formatarMoeda(l.valor)}</b></span>
      {ajustado && (
        <div>
          <span className="acap-ajustado" title={`Valor calculado: ${formatarMoeda(l.valor_original)}`}>
            Ajustado pelo DP (era {formatarMoeda(l.valor_original)})
          </span>
        </div>
      )}
      {l.primeira && <div className="ac-mini">1º mês (proporcional)</div>}
    </>
  );
}

/**
 * Aprovação mensal do gestor: confere os valores da sua equipe e aprova ou
 * devolve ao DP o que estiver errado. A RPC aprova de uma vez tudo o que não
 * foi marcado como divergência.
 */
export default function Aprovacao() {
  const { user, ehDp, competencias, mes, setMes, carregando: carregandoComp, notificar } = useAjudaCusto();
  const [itens, setItens] = useState(null);
  const [erro, setErro] = useState('');
  const [marcados, setMarcados] = useState(() => new Set());
  const [confirmar, setConfirmar] = useState(null); // 'aprovar' | 'devolver'
  const [motivo, setMotivo] = useState('');
  const [gravando, setGravando] = useState(false);

  const carregar = useCallback(async () => {
    if (!mes || !user?.id) { setItens([]); return; }
    setItens(null);
    setErro('');
    try {
      setItens(await listarLancamentos(mes, { somenteMeus: true, gestorId: user.id }));
    } catch (e) {
      setErro(e.message);
      setItens([]);
    }
  }, [mes, user?.id]);

  useEffect(() => { carregar(); setMarcados(new Set()); }, [carregar]);

  const aDecidir = useMemo(() => (itens || []).filter((l) => l.status === 'aguardando_gestor'), [itens]);
  const historico = useMemo(() => (itens || []).filter((l) => l.status !== 'aguardando_gestor'), [itens]);
  const totalADecidir = somaValores(aDecidir);
  const qtdMarcados = aDecidir.filter((l) => marcados.has(l.id)).length;
  const motivoOk = motivo.trim().length >= MIN_JUSTIFICATIVA;

  function alternar(id) {
    setMarcados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function decidir() {
    const divergentes = confirmar === 'devolver' ? aDecidir.filter((l) => marcados.has(l.id)).map((l) => l.id) : [];
    setGravando(true);
    try {
      const r = await decidirGestor({ mes, divergentes, motivo: divergentes.length ? motivo.trim() : '' });
      const ok = r?.aprovados ?? (aDecidir.length - divergentes.length);
      const div = r?.divergencias ?? divergentes.length;
      notificar(div
        ? `${ok} aprovado(s) e ${div} devolvido(s) ao DP.`
        : `${ok} valor(es) aprovado(s). Obrigado!`);
      setConfirmar(null);
      setMotivo('');
      setMarcados(new Set());
      await carregar();
    } catch (e) {
      notificar(e.message, 'erro');
    } finally {
      setGravando(false);
    }
  }

  if (carregandoComp) return <Carregando />;

  return (
    <>
      <Cabecalho
        titulo="Aprovação da Ajuda de Custo"
        subtitulo="Confira os valores da sua equipe neste mês e aprove, ou avise o DP se algo estiver errado."
        Icone={ClipboardCheck}
      >
        <SeletorMes competencias={competencias} valor={mes} onTrocar={setMes} />
      </Cabecalho>

      {ehDp && (
        <Aviso tipo="info">
          Esta tela mostra só os itens em que você é o gestor. Para conferir e encaminhar os valores de
          todos os gestores, use a{' '}
          <Link className="pj-link" to={`${ROTA_GESTAO_AJUDA_CUSTO}/conferencia`}>Conferência</Link>.
        </Aviso>
      )}

      {!mes && <Vazio>Ainda não há nenhum mês aberto para a Ajuda de Custo.</Vazio>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {mes && itens === null && <Carregando />}

      {mes && itens !== null && !erro && (
        <>
          {aDecidir.length === 0 ? (
            <div className="pj-cartao">
              <div className="acap-vazio-titulo">
                {historico.length ? 'Nada aguardando a sua aprovação' : 'A aprovação abre depois que o DP valida'}
              </div>
              <p>
                {historico.length
                  ? `Você não tem valores pendentes em ${rotuloMes(mes)}. A situação de cada pessoa está no histórico abaixo.`
                  : `Primeiro o DP confere os valores de ${rotuloMes(mes)}. Quando terminar, a lista da sua equipe aparece aqui e você recebe um aviso.`}
              </p>
            </div>
          ) : (
            <div className="table-container">
              <div className="table-header">
                <div className="table-header-title">Para aprovar em {rotuloMes(mes)}</div>
                <div className="acap-resumo">
                  <span><Clock size={14} /> {aDecidir.length} pessoa(s)</span>
                  <span>Total <b className="ac-num">{formatarMoeda(totalADecidir)}</b></span>
                </div>
              </div>
              <TableScroll>
                <table className="data-table acap-tabela">
                  <thead>
                    <tr>
                      <th>Beneficiário</th>
                      <th>Obra</th>
                      <th>Coligada</th>
                      <th className="pj-direita">Valor do mês</th>
                      <th className="acap-check">Apontar divergência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aDecidir.map((l) => (
                      <tr key={l.id} className={marcados.has(l.id) ? 'acap-marcado' : ''}>
                        <td data-rotulo="Beneficiário">
                          <b>{l.colaborador_nome}</b>
                          {l.tipo !== 'regular' && <div className="ac-mini">Lançamento {l.tipo}</div>}
                        </td>
                        <td data-rotulo="Obra">{l.obra || '—'}</td>
                        <td data-rotulo="Coligada">{rotuloEmpresa(l.empresa)}</td>
                        <td data-rotulo="Valor do mês" className="pj-direita">
                          <Valor l={l} />
                          <Quebra l={l} />
                        </td>
                        <td className="acap-check">
                          <label className="pj-check">
                            <input type="checkbox" checked={marcados.has(l.id)} onChange={() => alternar(l.id)}
                              disabled={gravando} />
                            <span>Está errado</span>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
              <div className="acap-decisao">
                {qtdMarcados > 0 ? (
                  <Aviso tipo="alerta">
                    Você marcou {qtdMarcados} item(ns) como errado(s). Eles voltam para o DP corrigir; os demais
                    serão aprovados junto.
                  </Aviso>
                ) : (
                  <span className="ac-mini">
                    Tudo certo? Aprove o mês. Se algum valor estiver errado, marque “Está errado” na linha.
                  </span>
                )}
                <div className="acap-decisao-botoes">
                  <button type="button" className="btn btn-success" disabled={gravando || qtdMarcados > 0}
                    onClick={() => setConfirmar('aprovar')}>
                    <CheckCircle2 size={16} /> Aprovar valores do mês
                  </button>
                  <button type="button" className="btn btn-outline" disabled={gravando || qtdMarcados === 0}
                    onClick={() => setConfirmar('devolver')}>
                    <AlertTriangle size={16} /> Devolver divergências ao DP
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="table-container">
            <div className="table-header">
              <div className="table-header-title">Histórico do mês</div>
            </div>
            {historico.length === 0 ? (
              <Vazio>Nenhum outro item da sua equipe em {rotuloMes(mes)}.</Vazio>
            ) : (
              <TableScroll>
                <table className="data-table acap-tabela">
                  <thead>
                    <tr>
                      <th>Beneficiário</th>
                      <th>Obra</th>
                      <th>Coligada</th>
                      <th className="pj-direita">Valor</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historico.map((l) => (
                      <tr key={l.id}>
                        <td data-rotulo="Beneficiário"><b>{l.colaborador_nome}</b></td>
                        <td data-rotulo="Obra">{l.obra || '—'}</td>
                        <td data-rotulo="Coligada">{rotuloEmpresa(l.empresa)}</td>
                        <td data-rotulo="Valor" className="pj-direita"><Valor l={l} /></td>
                        <td data-rotulo="Situação">
                          <Situacao tipo="lancamento" valor={l.status} />
                          {l.status === 'divergencia' && l.divergencia_motivo && (
                            <div className="ac-mini">Seu apontamento: {l.divergencia_motivo}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </>
      )}

      {confirmar === 'aprovar' && (
        <Modal titulo="Aprovar valores do mês" subtitulo={rotuloMes(mes)} bloqueado={gravando}
          onFechar={() => setConfirmar(null)}
          rodape={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmar(null)} disabled={gravando}>Voltar</button>
              <button type="button" className="btn btn-success" onClick={decidir} disabled={gravando}>
                {gravando ? 'Aprovando…' : 'Aprovar'}
              </button>
            </>
          )}>
          <p>
            Você vai aprovar <b>{aDecidir.length}</b> valor(es), somando <b>{formatarMoeda(totalADecidir)}</b>.
            Depois disso o DP prepara o pagamento.
          </p>
        </Modal>
      )}

      {confirmar === 'devolver' && (
        <Modal titulo="Devolver divergências ao DP" subtitulo={rotuloMes(mes)} bloqueado={gravando}
          onFechar={() => setConfirmar(null)}
          rodape={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmar(null)} disabled={gravando}>Voltar</button>
              <button type="button" className="btn btn-primary" onClick={decidir} disabled={gravando || !motivoOk}>
                {gravando ? 'Enviando…' : 'Devolver e aprovar os demais'}
              </button>
            </>
          )}>
          <p>
            <b>{qtdMarcados}</b> item(ns) voltam para o DP corrigir.
            {aDecidir.length - qtdMarcados > 0
              ? <> Os demais <b>{aDecidir.length - qtdMarcados}</b> serão aprovados agora.</>
              : ' Não há outros itens para aprovar.'}
          </p>
          <Campo rotulo="O que está errado?" obrigatorio
            dica={`Explique para o DP (mínimo de ${MIN_JUSTIFICATIVA} caracteres).`}>
            <textarea className="form-input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
              disabled={gravando} placeholder="Ex.: o valor de moradia mudou a partir deste mês" />
          </Campo>
        </Modal>
      )}
    </>
  );
}
