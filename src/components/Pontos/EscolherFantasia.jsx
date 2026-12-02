import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import FotoFantasia from './FotoFantasia';
import { FANTASIAS } from '../../config/fantasias';
import { comprar, usar } from '../../services/pontos';

/**
 * As fantasias de Natal, para escolher direto da Home. Vestir uma já é tudo:
 * nunca usada, "compra" de graça; já usada, só volta a vestir. Depois
 * `onEscolhida(id)` abre o ajuste do rosto.
 * `pessoasDe(id)`: os rostos de cada fantasia, como no card.
 */
export default function EscolherFantasia({ compras, pessoasDe, onEscolhida, onFechar }) {
  const [ocupado, setOcupado] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFechar]);

  const vestir = async (id) => {
    setOcupado(id);
    setErro('');
    try {
      if (compras.get(id)?.status === 'ok') await usar(id, true);
      else await comprar(id);
      onEscolhida(id);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="fant-ed-fundo" onClick={onFechar}>
      <div className="fant-ed fant-gal" role="dialog" aria-modal="true" aria-labelledby="fant-esc-tit" onClick={(e) => e.stopPropagation()}>
        <header className="fant-ed-head">
          <h2 id="fant-esc-tit">Escolha sua fantasia de Natal</h2>
          <button type="button" className="fant-ed-x" onClick={onFechar} aria-label="Fechar"><X size={18} /></button>
        </header>
        <p className="fant-esc-nota">Grátis enquanto o tema de Natal estiver em uso. Dá para trocar quando quiser.</p>
        {erro && <p className="fant-soc-erro fant-esc-erro" role="alert">{erro}</p>}
        <ul className="fant-gal-grade">
          {Object.entries(FANTASIAS).map(([id, f]) => (
            <li key={id}>
              <button type="button" onClick={() => vestir(id)} disabled={!!ocupado}>
                <FotoFantasia id={id} pessoas={pessoasDe(id)} className="fant-gal-foto" />
                <span>
                  {ocupado === id ? <Loader2 size={14} className="fant-spin" aria-label="Vestindo" /> : f.nome}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
