import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { AWARDS_CATEGORIAS } from '../../../../config/programas';
import { buscarResultado, buscarVotosNominais } from '../../lib/awards';
import { nomeDoProjeto, rankingDaCategoria } from '../../lib/awardsRegras';

/**
 * O placar ao vivo, só da votação (3/2/1 pontos), sem a nota da comissão: essa
 * fica em Projetos inscritos. Só o super admin vê a aba; o banco
 * (awards_resultado) também barra quem não é ele nem da comissão.
 */
export default function RankingVotacao({ finalistas, onVer }) {
  const [linhas, setLinhas] = useState([]);
  const [votos, setVotos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [hora, setHora] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [resultado, nominais] = await Promise.all([buscarResultado(), buscarVotosNominais()]);
      setLinhas(resultado);
      setVotos(nominais);
      setHora(new Date());
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const porId = new Map(finalistas.map((p) => [p.id, p]));

  return (
    <>
      <div className="pg-aw-ranking-topo">
        <p className="pg-aw-dica" style={{ margin: 0 }}>
          Só você vê esta aba, inclusive quem votou em quem. 1º lugar vale 3 pontos, 2º vale 2 e 3º vale 1.
          {hora && ` Atualizado às ${hora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`}
        </p>
        <button type="button" className="pg-btn pg-btn-ghost" onClick={carregar} disabled={carregando}>
          <RefreshCw size={15} className={carregando ? 'pg-spin' : ''} /> Atualizar
        </button>
      </div>

      {erro && <div className="pg-aviso tom-erro"><AlertCircle size={16} /> {erro}</div>}

      {carregando && linhas.length === 0 ? (
        <div className="pg-vazio"><Loader2 size={20} className="pg-spin" /> Carregando…</div>
      ) : AWARDS_CATEGORIAS.map((c) => {
        // Sem critérios: a ordem é só pelos pontos (desempate sugerido por votos em 1º e em 2º).
        const ranking = rankingDaCategoria(linhas.filter((l) => l.categoria === c.valor), {}, []);
        const eleitores = ranking[0]?.eleitores || 0;
        const maior = Math.max(1, ...ranking.map((l) => l.pontos));
        return (
          <section className="pg-card" key={c.valor}>
            <div className="pg-roi-cab">
              <h2 className="pg-card-tit">{c.label}</h2>
              <span className="pg-badge tom-neutro">{eleitores} {eleitores === 1 ? 'pessoa votou' : 'pessoas votaram'}</span>
            </div>
            {ranking.length === 0 ? (
              <p className="pg-aw-dica">Nenhum projeto nesta categoria.</p>
            ) : (
              <div className="pg-tabela-scroll">
                <table className="pg-tabela pg-aw-placar">
                  <thead>
                    <tr>
                      <th>Posição</th>
                      <th className="col-titulo">Projeto</th>
                      <th>Cadastrado por</th>
                      <th className="num">Em 1º</th>
                      <th className="num">Em 2º</th>
                      <th className="num">Em 3º</th>
                      <th className="pg-aw-placar-pts">Pontos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((l) => {
                      const p = porId.get(l.projeto_id);
                      return (
                        <tr key={l.projeto_id} className={l.posicao <= 3 ? 'pg-roi-podio' : ''}>
                          <td>
                            <span className="pg-roi-pos">{l.posicao}º</span>
                            {l.empate && <span className="pg-badge tom-andamento" style={{ marginLeft: 6 }}>Empate</span>}
                          </td>
                          <td className="col-titulo">
                            {p ? <button type="button" className="pg-link" onClick={() => onVer(p)}>{nomeDoProjeto(p)}</button> : '—'}
                          </td>
                          <td>{p?.autorNome || '—'}</td>
                          <td className="num">{l.primeiro}</td>
                          <td className="num">{l.segundo}</td>
                          <td className="num">{l.terceiro}</td>
                          <td className="pg-aw-placar-pts">
                            <span className="pg-aw-barra" aria-hidden="true">
                              <span style={{ width: `${(l.pontos / maior) * 100}%` }} />
                            </span>
                            <strong>{l.pontos}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <QuemVotou votos={votos.filter((v) => v.categoria === c.valor)} porId={porId} onVer={onVer} />
          </section>
        );
      })}
    </>
  );
}

/** Uma linha por eleitor, com o projeto que ele pôs em 1º, 2º e 3º. */
function QuemVotou({ votos, porId, onVer }) {
  const porEleitor = new Map();
  votos.forEach((v) => {
    if (!porEleitor.has(v.eleitor_id)) porEleitor.set(v.eleitor_id, { id: v.eleitor_id, nome: v.eleitor_nome, escolhas: [] });
    porEleitor.get(v.eleitor_id).escolhas[v.posicao - 1] = v.projeto_id;
  });
  const eleitores = [...porEleitor.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (eleitores.length === 0) return null;

  const celula = (id) => {
    const p = id && porId.get(id);
    if (!p) return '—';
    return <button type="button" className="pg-link" onClick={() => onVer(p)}>{nomeDoProjeto(p)}</button>;
  };

  return (
    <>
      <h3 className="pg-aw-quemvotou-tit">Quem votou</h3>
      <div className="pg-tabela-scroll">
        <table className="pg-tabela pg-aw-placar">
          <thead>
            <tr>
              <th>Quem votou</th>
              <th>1º lugar</th>
              <th>2º lugar</th>
              <th>3º lugar</th>
            </tr>
          </thead>
          <tbody>
            {eleitores.map((e) => (
              <tr key={e.id}>
                <td>{e.nome}</td>
                <td>{celula(e.escolhas[0])}</td>
                <td>{celula(e.escolhas[1])}</td>
                <td>{celula(e.escolhas[2])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
