import { useEffect, useState } from 'react';
import { Heart, Loader2, MessageCircle, X } from 'lucide-react';
import FotoFantasia from './FotoFantasia';
import { useGaleria, pessoasDaGalera } from './useGaleria';
import { nomeProprio } from '../../utils/pessoas';
import { useAuth } from '../../contexts/AuthContext';
import { EVENTO_FANTASIA as EVENTO } from './abrirFantasia';
import FantasiaSocial from './FantasiaSocial';


/**
 * Montado uma vez (PontosContext), só no tema de Natal: escuta abrirFantasia e
 * mostra a galeria ou a fantasia de alguém, grande, como um perfil.
 */
export default function FantasiaAberta() {
  const [aberto, setAberto] = useState(null); // { id } ou null
  useEffect(() => {
    const ouvir = (e) => setAberto({ id: e.detail?.id ?? null });
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, []);
  if (!aberto) return null;
  return <Galeria idInicial={aberto.id} onFechar={() => setAberto(null)} />;
}

// Primeiro e último nome: com muita gente, "Lucas" sozinho repete.
function nomeCurto(nome) {
  const p = nomeProprio(nome || '').split(' ').filter(Boolean);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0] || '';
}

function Galeria({ idInicial, onFechar }) {
  const { dados, atualizar } = useGaleria(true);
  const [vendo, setVendo] = useState(idInicial);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFechar]);

  const galera = dados?.galera || [];
  // A minha foto já está na tela (Microsoft 365): vale mesmo se a função não trouxer.
  const { user, fotoUrl } = useAuth();
  const fotos = { ...(dados?.fotos || {}), ...(user?.id && fotoUrl ? { [user.id]: fotoUrl } : {}) };
  const pessoa = vendo ? galera.find((g) => g.id === vendo) : null;
  const primeiro = (n) => nomeProprio(n || '').split(' ')[0];
  const semAcento = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termo = semAcento(busca.trim());
  const lista = termo ? galera.filter((g) => semAcento(g.nome).includes(termo)) : galera;

  return (
    <div className="fant-ed-fundo" onClick={onFechar}>
      <div className="fant-ed fant-gal" role="dialog" aria-modal="true" aria-labelledby="fant-gal-tit" onClick={(e) => e.stopPropagation()}>
        <header className="fant-ed-head">
          <h2 id="fant-gal-tit">{pessoa ? nomeProprio(pessoa.nome) : 'Fantasias da galera'}</h2>
          <button type="button" className="fant-ed-x" onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </header>

        {!dados ? (
          <p className="fant-gal-vazio"><Loader2 size={18} className="fant-spin" /> Carregando…</p>
        ) : pessoa ? (
          <div className="fant-gal-um">
            <div className="fant-gal-um-foto">
              <div className="fant-comp-palco">
                <FotoFantasia id={pessoa.moldura} pessoas={pessoasDaGalera(pessoa, fotos)} className="fant-comp-foto" />
              </div>
              {pessoa.parceiro_nome && pessoa.moldura === 'f-amigos' && (
                <p className="fant-ed-nota">
                  {pessoa.invertido ? `No colo de ${primeiro(pessoa.parceiro_nome)}.` : `Carregando ${primeiro(pessoa.parceiro_nome)} no colo.`}
                </p>
              )}
              <button type="button" className="fant-btn is-sec" onClick={() => setVendo(null)}>Ver a galera toda</button>
            </div>
            <FantasiaSocial donoId={pessoa.id} euSou={pessoa.id === user?.id} onMudou={atualizar} />
          </div>
        ) : galera.length === 0 ? (
          <p className="fant-gal-vazio">Ninguém fantasiado ainda. Que tal ser o primeiro?</p>
        ) : (
          <>
            {galera.length > 8 && (
              <div className="fant-gal-busca">
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar pelo nome"
                  aria-label="Buscar fantasia pelo nome"
                />
                <span>{galera.length} fantasiados</span>
              </div>
            )}
            {lista.length === 0 && <p className="fant-gal-vazio">Ninguém com esse nome está fantasiado.</p>}
          <ul className="fant-gal-grade">
            {lista.map((g) => (
              <li key={g.id}>
                <button type="button" onClick={() => setVendo(g.id)}>
                  <FotoFantasia id={g.moldura} pessoas={pessoasDaGalera(g, fotos)} className="fant-gal-foto" />
                  <span title={nomeProprio(g.nome)}>{nomeCurto(g.nome)}</span>
                  {(g.curtidas > 0 || g.comentarios > 0) && (
                    <small className="fant-gal-conta">
                      {g.curtidas > 0 && <span aria-label={`${g.curtidas} curtidas`}><Heart size={12} fill="currentColor" aria-hidden="true" /> {g.curtidas}</span>}
                      {g.comentarios > 0 && <span className="is-com" aria-label={`${g.comentarios} comentários`}><MessageCircle size={12} aria-hidden="true" /> {g.comentarios}</span>}
                    </small>
                  )}
                </button>
              </li>
            ))}
          </ul>
          </>
        )}
      </div>
    </div>
  );
}
