import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { fantasiaMinha } from '../../services/pontos';
import { fotosDoFeed } from '../../services/feed';
import { MASCOTES } from '../../config/fantasias';

// Guardado na memória da página, por usuário: o menu lateral é montado de novo
// a cada aba, e sem isso ele desenhava a dupla na ordem padrão até o banco
// responder (quem é carregado aparecia carregando, e trocava depois).
let cache = { dono: null, dados: null, fotos: {} };
const doCache = (dono) => (cache.dono === dono ? cache : { dono, dados: null, fotos: {} });

/**
 * Ajustes da fantasia de quem está logado (colega da dupla, enquadramentos,
 * de quem a pessoa está no colo) e a foto do colega. `dados` é null até a
 * primeira resposta do banco.
 */
export function useFantasia(ativo = true) {
  const { user } = useAuth();
  const dono = user?.id || null;
  const [dados, setDadosLocal] = useState(() => doCache(dono).dados);
  const [fotos, setFotosLocal] = useState(() => doCache(dono).fotos);

  const setDados = useCallback((d) => {
    cache = { ...doCache(dono), dados: d };
    setDadosLocal(d);
  }, [dono]);

  const recarregar = useCallback(async () => {
    try {
      setDados(await fantasiaMinha());
    } catch {
      setDados({});
    }
  }, [setDados]);

  useEffect(() => {
    if (!ativo) return undefined;
    let vivo = true;
    fantasiaMinha().then((d) => { if (vivo) setDados(d); }).catch(() => { if (vivo) setDados({}); });
    return () => { vivo = false; };
  }, [ativo, setDados]);

  const parceiroId = dados?.parceiro_id || null;
  useEffect(() => {
    if (!parceiroId || parceiroId in doCache(dono).fotos) return undefined;
    let vivo = true;
    fotosDoFeed([parceiroId]).then((r) => {
      const novas = { ...doCache(dono).fotos, [parceiroId]: r[parceiroId] || null };
      cache = { ...doCache(dono), fotos: novas };
      if (vivo) setFotosLocal(novas);
    });
    return () => { vivo = false; };
  }, [parceiroId, dono]);

  // No colo: o colega ou, no lugar dele, um mascote (logo da PHD ou de uma IA).
  const mascote = MASCOTES[dados?.mascote];
  const fotoParceiro = mascote ? mascote.img : parceiroId ? fotos[parceiroId] || null : null;
  return { dados, fotoParceiro, recarregar };
}
