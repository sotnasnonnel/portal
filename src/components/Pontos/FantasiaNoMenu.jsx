import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { usePontos } from '../../contexts/PontosContext';
import FotoFantasia from './FotoFantasia';
import CompartilharFantasia from './CompartilharFantasia';
import { useFantasia } from './useFantasia';
import { ehFantasia, molduraValendo, naOrdem } from '../../config/fantasias';

/**
 * A fantasia de Natal inteira no pé do menu lateral, no espaço que sobra
 * abaixo dos links. Só com a fantasia valendo (tema de Natal, dezembro).
 * Clicar abre a versão grande para compartilhar.
 */
export default function FantasiaNoMenu() {
  const { perfil } = usePontos();
  const moldura = molduraValendo(perfil?.moldura, perfil?.tema);
  if (!ehFantasia(moldura)) return null;
  return <Fantasia id={moldura} />;
}

function Fantasia({ id }) {
  const { user, fotoUrl } = useAuth();
  const { dados, fotoParceiro } = useFantasia(!!user?.id);
  const [vendo, setVendo] = useState(false);
  // Antes da primeira resposta do banco não se sabe quem carrega quem na
  // dupla: melhor não desenhar do que desenhar trocado.
  if (!dados) return null;
  const pessoas = naOrdem(
    id,
    { foto: fotoUrl, rosto: dados?.rosto, nome: user?.nome },
    { foto: fotoParceiro, rosto: dados?.rosto_parceiro, nome: dados?.parceiro_nome },
    dados?.invertido,
  );
  return (
    <>
      <button type="button" className="fant-abrir modSb-fantasia" onClick={() => setVendo(true)} aria-label="Sua fantasia de Natal: ver grande e compartilhar">
        <FotoFantasia id={id} pessoas={pessoas} className="modSb-fantasia-foto" />
      </button>
      {vendo && <CompartilharFantasia id={id} pessoas={pessoas} onFechar={() => setVendo(false)} />}
    </>
  );
}
