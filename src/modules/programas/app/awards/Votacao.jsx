import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';
import { AWARDS_CATEGORIAS } from '../../../../config/programas';
import { votar } from '../../lib/awards';
import {
  PONTOS_POR_POSICAO, erroDoVoto, nomeDoProjeto, posicoesExigidas,
} from '../../lib/awardsRegras';
import RankingVotacao from './RankingVotacao';

const pontos = (i) => `${PONTOS_POR_POSICAO[i]} ${PONTOS_POR_POSICAO[i] === 1 ? 'ponto' : 'pontos'}`;
const mesmoVoto = (a = [], b = []) => [0, 1, 2].every((i) => (a[i] || '') === (b[i] || ''));

/**
 * A votação em abas: "Votar" (ou "Projetos", com a votação encerrada), "Meu voto"
 * e, só para o super admin, "Ranking". A escolha ainda não salva fica guardada
 * aqui, para não se perder na troca de aba.
 */
export default function Votacao({ finalistas, meusVotos, aberta, verRanking, onVotou, onVer }) {
  const [aba, setAba] = useState(aberta ? 'votar' : 'meu');
  const [rascunhos, setRascunhos] = useState(() => Object.fromEntries(
    AWARDS_CATEGORIAS.map((c) => [c.valor, [0, 1, 2].map((i) => meusVotos[c.valor]?.[i] || '')]),
  ));

  const porCategoria = (cat) => finalistas.filter((p) => p.categoria === cat);
  const votadas = AWARDS_CATEGORIAS.filter((c) => (meusVotos[c.valor] || []).some(Boolean)).length;

  const abas = [
    { id: 'votar', label: aberta ? 'Votar' : 'Projetos' },
    { id: 'meu', label: 'Meu voto', cont: `${votadas}/${AWARDS_CATEGORIAS.length}` },
    ...(verRanking ? [{ id: 'ranking', label: 'Ranking', icone: <Lock size={13} aria-hidden="true" /> }] : []),
  ];

  return (
    <>
      <div className="pg-tabs" role="tablist" aria-label="Votação">
        {abas.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`aba-voto-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls={`painel-voto-${a.id}`}
            className={`pg-tab ${aba === a.id ? 'is-active' : ''}`}
            onClick={() => setAba(a.id)}
          >
            {a.icone}
            {a.label}
            {a.cont && <span className="pg-tab-cont">{a.cont}</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`painel-voto-${aba}`} aria-labelledby={`aba-voto-${aba}`}>
        {aba === 'votar' && AWARDS_CATEGORIAS.map((c) => (
          <VotoCategoria
            key={c.valor}
            categoria={c}
            projetos={porCategoria(c.valor)}
            voto={meusVotos[c.valor] || []}
            escolhas={rascunhos[c.valor]}
            aberta={aberta}
            onEscolher={(ids) => setRascunhos((atual) => ({ ...atual, [c.valor]: ids }))}
            onVotou={(ids) => onVotou(c.valor, ids)}
            onVer={onVer}
          />
        ))}

        {aba === 'meu' && AWARDS_CATEGORIAS.map((c) => (
          <MeuVoto
            key={c.valor}
            categoria={c}
            projetos={porCategoria(c.valor)}
            voto={meusVotos[c.valor] || []}
            aberta={aberta}
            onIrVotar={() => setAba('votar')}
            onVer={onVer}
          />
        ))}

        {aba === 'ranking' && verRanking && <RankingVotacao finalistas={finalistas} onVer={onVer} />}
      </div>
    </>
  );
}

/** Cada projeto com os botões 1º, 2º e 3º; em cima, o pódio que a pessoa está montando. */
function VotoCategoria({ categoria, projetos, voto, escolhas, aberta, onEscolher, onVotou, onVer }) {
  const exigidas = posicoesExigidas(projetos.length);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState(false);
  const jaVotou = voto.some(Boolean);
  const alterado = !mesmoVoto(escolhas.slice(0, exigidas), voto.slice(0, exigidas));
  const porId = new Map(projetos.map((p) => [p.id, p]));

  // Clicar na posição que o projeto já tem tira ele dela; em outra, ele muda de lugar.
  const marcar = (i, id) => {
    onEscolher(escolhas.map((v, j) => {
      if (j === i) return v === id ? '' : id;
      return v === id ? '' : v;
    }));
    setSalvo(false);
    setErro('');
  };

  const salvar = async () => {
    const ids = escolhas.slice(0, exigidas);
    const problema = erroDoVoto(ids, projetos.length);
    if (problema) { setErro(problema); return; }
    setSalvando(true);
    setErro('');
    try {
      await votar(categoria.valor, ids);
      onVotou(ids);
      setSalvo(true);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="pg-card">
      <div className="pg-roi-cab">
        <h2 className="pg-card-tit">{categoria.label}</h2>
        {aberta && exigidas > 0 && (
          jaVotou && !alterado
            ? <span className="pg-badge tom-concluido">Voto registrado</span>
            : <span className="pg-badge tom-neutro">{escolhas.slice(0, exigidas).filter(Boolean).length} de {exigidas} escolhidos</span>
        )}
      </div>

      {projetos.length === 0 && <p className="pg-aw-dica">Nenhum projeto nesta categoria.</p>}

      {aberta && exigidas > 0 && (
        <ol className="pg-aw-meupodio" aria-label={`Seu pódio em ${categoria.label}`}>
          {Array.from({ length: exigidas }, (_, i) => {
            const p = porId.get(escolhas[i]);
            return (
              <li key={i} className={p ? 'is-cheio' : ''}>
                <span className="pg-aw-lugar">{i + 1}º</span>
                <span className="pg-aw-meupodio-nome">{p ? nomeDoProjeto(p) : 'Escolha na lista abaixo'}</span>
                <span className="pg-aw-meupodio-pts">{pontos(i)}</span>
              </li>
            );
          })}
        </ol>
      )}

      {projetos.length > 0 && (
        <ul className="pg-aw-opcoes">
          {projetos.map((p) => {
            const pos = escolhas.indexOf(p.id);
            const escolhido = pos >= 0 && pos < exigidas;
            return (
              <li key={p.id} className={escolhido ? 'is-escolhido' : ''}>
                <div className="pg-aw-opcao-info">
                  <button type="button" className="pg-link" onClick={() => onVer(p)}>{nomeDoProjeto(p)}</button>
                  <span>{p.autorNome}</span>
                </div>
                {aberta && exigidas > 0 && (
                  <div className="pg-aw-posicoes" role="group" aria-label={`Posição de ${nomeDoProjeto(p)}`}>
                    {Array.from({ length: exigidas }, (_, i) => (
                      <button
                        key={i}
                        type="button"
                        className="pg-aw-posicao"
                        aria-pressed={pos === i}
                        title={`${i + 1}º lugar (${pontos(i)})`}
                        onClick={() => marcar(i, p.id)}
                      >
                        {i + 1}º
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {aberta && exigidas > 0 && (
        <>
          {erro && <div className="pg-aviso tom-erro"><AlertCircle size={16} /> {erro}</div>}
          {salvo && !alterado && (
            <div className="pg-aviso tom-ok"><CheckCircle2 size={16} /> Voto registrado. Você pode mudar até o encerramento.</div>
          )}
          <div className="pg-acoes" style={{ marginTop: 0 }}>
            {alterado && jaVotou && (
              <button type="button" className="pg-btn pg-btn-ghost" onClick={() => { onEscolher([0, 1, 2].map((i) => voto[i] || '')); setErro(''); }}>
                Desfazer mudanças
              </button>
            )}
            <button type="button" className="pg-btn pg-btn-primary" onClick={salvar} disabled={salvando || !alterado}>
              {salvando && <Loader2 size={15} className="pg-spin" />}
              {jaVotou ? 'Atualizar voto' : 'Votar'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** O voto que está gravado, do jeito que conta: posição, projeto e pontos. */
function MeuVoto({ categoria, projetos, voto, aberta, onIrVotar, onVer }) {
  const escolhidos = voto.map((id) => projetos.find((p) => p.id === id)).filter(Boolean);
  return (
    <section className="pg-card">
      <h2 className="pg-card-tit">{categoria.label}</h2>
      {escolhidos.length === 0 ? (
        <div className="pg-aw-semvoto">
          <p className="pg-aw-dica" style={{ margin: 0 }}>
            {aberta ? `Você ainda não votou em ${categoria.label}.` : `Você não votou em ${categoria.label}.`}
          </p>
          {aberta && projetos.length > 0 && (
            <button type="button" className="pg-btn pg-btn-primary" onClick={onIrVotar}>Votar em {categoria.label}</button>
          )}
        </div>
      ) : (
        <ol className="pg-aw-meupodio">
          {escolhidos.map((p, i) => (
            <li key={p.id} className="is-cheio">
              <span className="pg-aw-lugar">{i + 1}º</span>
              <span className="pg-aw-meupodio-nome">
                <button type="button" className="pg-link" onClick={() => onVer(p)}>{nomeDoProjeto(p)}</button>
                <small>{p.autorNome}</small>
              </span>
              <span className="pg-aw-meupodio-pts">{pontos(i)}</span>
            </li>
          ))}
        </ol>
      )}
      {escolhidos.length > 0 && aberta && (
        <div className="pg-acoes" style={{ marginTop: 12 }}>
          <button type="button" className="pg-btn pg-btn-ghost" onClick={onIrVotar}>Mudar o voto</button>
        </div>
      )}
    </section>
  );
}
