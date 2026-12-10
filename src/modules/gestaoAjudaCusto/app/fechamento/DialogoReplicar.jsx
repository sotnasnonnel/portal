import { useEffect, useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { Modal, Aviso, Carregando, Vazio, Campo } from '../components/ui';
import { EMPRESAS, formatarMoeda, rotuloMes } from '../../../../config/gestaoAjudaCusto';
import { previaReplicacao, replicarMes } from '../../lib/dados';
import TableScroll from '../../../../components/UI/TableScroll';

// Situação de cada pessoa do mês de origem (ac_replicar_previa).
const SITUACAO = {
  pronto: { rotulo: 'Vai ser replicado', marca: true },
  inativo: { rotulo: 'Cadastro inativo', marca: true },
  ja_no_mes: { rotulo: 'Já está na competência' },
  tem_concessao: { rotulo: 'Tem concessão ativa: entra ao consolidar' },
  sem_cadastro: { rotulo: 'Nome não achado no cadastro' },
  ambiguo: { rotulo: 'Mais de um cadastro com esse nome' },
};
const podeMarcar = (p) => Boolean(SITUACAO[p.situacao]?.marca);

/**
 * Copia pessoas e valores de outro mês (planilha ou gestão) para a competência
 * aberta. Cada pessoa vira um lançamento em "Conferência do DP", que segue o
 * fluxo normal (gestor, lote). Quem não é achado no cadastro pelo nome fica de
 * fora, na lista.
 */
export default function DialogoReplicar({ mes, meses, naGestao, onFechar, onFeito }) {
  const opcoes = useMemo(() => meses.filter((m) => m !== mes), [meses, mes]);
  const [origem, setOrigem] = useState(() => opcoes.find((m) => m < mes) || opcoes[0] || '');
  const [empresa, setEmpresa] = useState('');
  const [previa, setPrevia] = useState({ origem: null, lista: [], erro: '' });
  const [marcados, setMarcados] = useState(() => new Set());
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!origem) return undefined;
    let vivo = true;
    previaReplicacao(mes, origem).then(
      (lista) => {
        if (!vivo) return;
        setPrevia({ origem, lista, erro: '' });
        setMarcados(new Set(lista.filter((p) => p.situacao === 'pronto').map((p) => p.chave)));
      },
      (e) => { if (vivo) setPrevia({ origem, lista: [], erro: e.message }); },
    );
    return () => { vivo = false; };
  }, [mes, origem]);

  const carregando = Boolean(origem) && previa.origem !== origem;
  const lista = useMemo(() => (carregando ? [] : previa.lista), [carregando, previa.lista]);
  const contagem = useMemo(() => {
    const c = {};
    lista.forEach((p) => { c[p.situacao] = (c[p.situacao] || 0) + 1; });
    return c;
  }, [lista]);
  const escolhidos = lista.filter((p) => podeMarcar(p) && marcados.has(p.chave));
  const total = escolhidos.reduce((s, p) => s + Number(p.valor || 0), 0);
  const origemNaGestao = naGestao(origem);
  const semColigada = escolhidos.filter((p) => !(empresa || p.empresa)).length;

  const alternar = (chave) => setMarcados((s) => {
    const n = new Set(s);
    if (n.has(chave)) n.delete(chave); else n.add(chave);
    return n;
  });

  async function replicar() {
    setGravando(true);
    setErro('');
    try {
      const n = await replicarMes({ mes, origem, chaves: escolhidos.map((p) => p.chave), empresa });
      await onFeito(`${n} lançamento(s) replicado(s) de ${rotuloMes(origem)} para ${rotuloMes(mes)}. Eles estão na Conferência do mês.`);
    } catch (e) {
      setErro(e.message);
      setGravando(false);
    }
  }

  return (
    <Modal titulo="Replicar de outro mês" subtitulo={`Para a competência ${rotuloMes(mes)}`} largura="lg"
      onFechar={onFechar} bloqueado={gravando}
      rodape={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onFechar} disabled={gravando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={replicar} disabled={gravando || !escolhidos.length}>
            <Copy size={16} /> {gravando ? 'Replicando…' : `Replicar ${escolhidos.length} pessoa(s)`}
          </button>
        </>
      )}>
      <p>
        Copia as pessoas e os valores do mês escolhido para {rotuloMes(mes)}. Cada uma vira um lançamento em
        “Conferência do DP”: o DP confere, encaminha ao gestor e o item segue para lote como os demais.
      </p>
      <div className="pj-form-grid">
        <Campo rotulo="Mês de origem">
          <select className="form-select" value={origem} onChange={(e) => setOrigem(e.target.value)}>
            {opcoes.map((m) => <option key={m} value={m}>{rotuloMes(m)} · {naGestao(m) ? 'gestão' : 'planilha'}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Coligada dos itens" dica={origemNaGestao ? 'Vazio mantém a coligada da origem.' : 'A planilha não tem coligada.'}>
          <select className="form-select" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            <option value="">{origemNaGestao ? 'Manter a da origem' : 'Sem coligada (completar depois)'}</option>
            {EMPRESAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
          </select>
        </Campo>
      </div>

      {semColigada > 0 && (
        <Aviso tipo="alerta">
          {semColigada} item(ns) vão entrar sem coligada e não podem ser encaminhados ao gestor até completar a
          coligada na concessão (tela Concessões).
        </Aviso>
      )}
      {previa.erro && <Aviso tipo="erro">{previa.erro}</Aviso>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {carregando && <Carregando texto="Montando a prévia…" />}
      {!carregando && !previa.erro && !lista.length && <Vazio>Nenhuma pessoa com valor em {rotuloMes(origem)}.</Vazio>}

      {!carregando && lista.length > 0 && (
        <>
          <div className="ac-repl-resumo">
            {Object.entries(SITUACAO).filter(([k]) => contagem[k]).map(([k, s]) => (
              <span key={k} className={`ac-tag ${s.marca ? 'ac-tag--ok' : ''}`}>{s.rotulo}: {contagem[k]}</span>
            ))}
            <span className="ac-repl-total">Selecionado: <b>{formatarMoeda(total)}</b></span>
          </div>
          <TableScroll>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="pj-centro" aria-label="Replicar" />
                  <th>Pessoa</th>
                  <th>Gestor</th>
                  <th>Obra</th>
                  <th className="pj-direita">Valor</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.chave} className={podeMarcar(p) ? '' : 'aclt-bloqueada'}>
                    <td className="pj-centro">
                      <input type="checkbox" disabled={!podeMarcar(p) || gravando}
                        checked={podeMarcar(p) && marcados.has(p.chave)} onChange={() => alternar(p.chave)}
                        aria-label={`Replicar ${p.nome}`} />
                    </td>
                    <td>
                      <b>{p.nome}</b>
                      {p.colaborador_nome && p.colaborador_nome !== p.nome && <div className="pj-sub">Cadastro: {p.colaborador_nome}</div>}
                    </td>
                    <td>{p.gestor_nome || <span className="ac-alterado">Sem gestor</span>}</td>
                    <td>{p.obra || '—'}</td>
                    <td className="pj-direita ac-num">{formatarMoeda(p.valor)}</td>
                    <td className="ac-mini">{SITUACAO[p.situacao]?.rotulo || p.situacao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}
    </Modal>
  );
}
