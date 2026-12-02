import { useMemo, useState } from 'react';
import { Gift, Heart, Share2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePontos } from '../../contexts/PontosContext';
import FotoFantasia from '../../components/Pontos/FotoFantasia';
import CompartilharFantasia from '../../components/Pontos/CompartilharFantasia';
import EditorFantasia from '../../components/Pontos/EditorFantasia';
import EscolherFantasia from '../../components/Pontos/EscolherFantasia';
import { abrirFantasia } from '../../components/Pontos/abrirFantasia';
import { useFantasia } from '../../components/Pontos/useFantasia';
import { ehFantasia, molduraValendo, naOrdem } from '../../config/fantasias';

/**
 * Tema de Natal na Home: a pessoa fantasiada, grande, no alto da coluna da
 * direita. Sem fantasia, o card fica em branco: clicar abre as fantasias,
 * escolher veste na hora e abre o ajuste do rosto.
 */
export default function CardFantasia() {
  const { user, fotoUrl } = useAuth();
  const { perfil, resumo, recarregar } = usePontos();
  const moldura = molduraValendo(perfil?.moldura, perfil?.tema);
  const vestindo = ehFantasia(moldura);
  const fant = useFantasia(!!user?.id);
  const { dados, fotoParceiro } = fant;
  const [vendo, setVendo] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const [editando, setEditando] = useState(null);
  const compras = useMemo(() => new Map((resumo?.compras || []).map((c) => [c.item_id, c])), [resumo]);

  const pessoasDe = (id) => naOrdem(
    id,
    { foto: fotoUrl, rosto: dados?.rosto, nome: user?.nome },
    { foto: fotoParceiro, rosto: dados?.rosto_parceiro, nome: dados?.parceiro_nome },
    dados?.invertido,
  );

  const escolhida = async (id) => {
    setEscolhendo(false);
    await recarregar();
    setEditando(id);
  };

  return (
    <section className="home-fantasia" aria-label="Sua fantasia de Natal">
      {vestindo ? (
        <>
          <button type="button" className="fant-abrir" onClick={() => setVendo(true)} aria-label="Ver grande e compartilhar">
            <FotoFantasia id={moldura} pessoas={pessoasDe(moldura)} className="home-fantasia-foto" />
          </button>
          <div className="home-fantasia-acoes">
            <button type="button" className="fant-btn" onClick={() => setVendo(true)}>
              <Share2 size={15} aria-hidden="true" /> Compartilhar
            </button>
            <button type="button" className="fant-btn is-sec" onClick={() => setEditando(moldura)}>Ajustar</button>
            <button type="button" className="fant-btn is-sec" onClick={() => setEscolhendo(true)}>Trocar</button>
          </div>
          <button type="button" className="home-fantasia-galera" onClick={() => abrirFantasia(user?.id)}>
            <Heart size={14} aria-hidden="true" /> Curtidas e comentários
          </button>
        </>
      ) : (
        <button type="button" className="home-fantasia-vazia" onClick={() => setEscolhendo(true)}>
          <span className="home-fantasia-vazia-moldura" aria-hidden="true"><Gift size={34} /></span>
          <b>Escolha sua fantasia de Natal</b>
          <span>Elfo, Papai Noel, Grinch e mais, com o seu rosto.</span>
        </button>
      )}
      <button type="button" className="home-fantasia-galera" onClick={() => abrirFantasia()}>
        Ver as fantasias da galera
      </button>

      {vendo && <CompartilharFantasia id={moldura} pessoas={pessoasDe(moldura)} onFechar={() => setVendo(false)} />}
      {escolhendo && (
        <EscolherFantasia compras={compras} pessoasDe={pessoasDe} onEscolhida={escolhida} onFechar={() => setEscolhendo(false)} />
      )}
      {editando && (
        <EditorFantasia
          id={editando}
          foto={fotoUrl}
          nome={user?.nome}
          dados={dados}
          fotoParceiro={fotoParceiro}
          onFechar={() => setEditando(null)}
          onSalvo={fant.recarregar}
        />
      )}
    </section>
  );
}
