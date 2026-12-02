import { useCallback, useEffect, useState } from 'react';
import { fantasiasDaGalera } from '../../services/pontos';
import { fotosDasFantasias } from '../../services/feed';
import { MASCOTES, naOrdem } from '../../config/fantasias';

// Guardado na memória da página: a galeria e o "abrir a de alguém" usam a
// mesma lista. Some ao recarregar (fotos de outras pessoas não vão para o disco).
let cache = null;
let indo = null;

async function carregar() {
  const galera = await fantasiasDaGalera();
  const ids = [...new Set(galera.flatMap((g) => [g.id, g.parceiro_id].filter(Boolean)))];
  // A Edge Function atende até 60 pessoas por pedido: com mais gente, em lotes.
  const lotes = [];
  for (let i = 0; i < ids.length; i += 60) lotes.push(ids.slice(i, i + 60));
  const fotos = Object.assign({}, ...(await Promise.all(lotes.map(fotosDasFantasias))));
  cache = { galera, fotos, em: Date.now() };
  return cache;
}

/**
 * A galera fantasiada e as fotos: { dados, atualizar }. Recarrega se a lista
 * tiver mais de 5 min; `atualizar` relê só a lista (contagens de curtidas e
 * comentários), mantendo as fotos.
 */
export function useGaleria(ativo = true) {
  const [dados, setDados] = useState(cache);
  useEffect(() => {
    if (!ativo) return undefined;
    if (cache && Date.now() - cache.em < 5 * 60 * 1000) return undefined;
    let vivo = true;
    indo = indo || carregar().finally(() => { indo = null; });
    indo.then((d) => { if (vivo) setDados(d); }).catch(() => { if (vivo) setDados({ galera: [], fotos: {} }); });
    return () => { vivo = false; };
  }, [ativo]);
  const atualizar = useCallback(async () => {
    try {
      const galera = await fantasiasDaGalera();
      cache = { ...(cache || { fotos: {} }), galera, em: Date.now() };
      setDados(cache);
    } catch {
      // contagem velha não atrapalha
    }
  }, []);
  return { dados, atualizar };
}

/** Rostos de uma pessoa da galera, na ordem dos buracos da fantasia dela. */
export function pessoasDaGalera(g, fotos = {}) {
  const mascote = MASCOTES[g.mascote];
  return naOrdem(
    g.moldura,
    { foto: fotos[g.id], rosto: g.rosto, nome: g.nome },
    { foto: mascote ? mascote.img : fotos[g.parceiro_id], rosto: g.rosto_parceiro, nome: mascote ? mascote.nome : g.parceiro_nome },
    g.invertido,
  );
}
