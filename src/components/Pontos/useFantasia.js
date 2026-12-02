import { useCallback, useEffect, useState } from 'react';
import { fantasiaMinha } from '../../services/pontos';
import { fotosDoFeed } from '../../services/feed';
import { MASCOTES } from '../../config/fantasias';

/**
 * Ajustes da fantasia de quem está logado (colega da dupla, enquadramentos,
 * de quem a pessoa está no colo) e a foto do colega.
 */
export function useFantasia(ativo = true) {
  const [dados, setDados] = useState(null);
  const [fotos, setFotos] = useState({});

  const recarregar = useCallback(async () => {
    try {
      setDados(await fantasiaMinha());
    } catch {
      setDados({});
    }
  }, []);

  useEffect(() => {
    if (!ativo) return undefined;
    let vivo = true;
    fantasiaMinha().then((d) => { if (vivo) setDados(d); }).catch(() => { if (vivo) setDados({}); });
    return () => { vivo = false; };
  }, [ativo]);

  const parceiroId = dados?.parceiro_id || null;
  useEffect(() => {
    if (!parceiroId) return undefined;
    let vivo = true;
    fotosDoFeed([parceiroId]).then((r) => {
      if (vivo) setFotos((v) => ({ ...v, [parceiroId]: r[parceiroId] || null }));
    });
    return () => { vivo = false; };
  }, [parceiroId]);

  // No colo: o colega ou, no lugar dele, um mascote (logo da PHD ou de uma IA).
  const mascote = MASCOTES[dados?.mascote];
  const fotoParceiro = mascote ? mascote.img : parceiroId ? fotos[parceiroId] || null : null;
  return { dados, fotoParceiro, recarregar };
}
