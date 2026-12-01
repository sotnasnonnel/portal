import { useCallback, useEffect, useState } from 'react';
import { estadoMontanha, palavrasMontanha, ouvirMontanha } from '../../services/montanha';
import { ordenarPalavras, palavraExibida } from '../../config/montanha';

// Aplica na lista uma mudança que veio do realtime em montanha_palavras, sem
// ir ao banco: com a sala inteira mandando palavra ao mesmo tempo, recarregar a
// lista a cada envio, em cada celular, viraria uma enxurrada de consultas.
function aplicarMudanca(lista, payload) {
  const atual = lista || [];
  if (payload.eventType === 'DELETE') {
    const chave = payload.old?.chave;
    return chave ? atual.filter((p) => p.chave !== chave) : atual;
  }
  const nova = payload.new;
  if (!nova?.chave) return atual;
  const sem = atual.filter((p) => p.chave !== nova.chave);
  return nova.total > 0 ? [...sem, nova] : sem;
}

/**
 * Estado e palavras da montanha, ao vivo. `palavras` é null até a primeira
 * carga. `aoVivo` diz se o canal do realtime está ligado (senão, a tela ainda
 * se atualiza pela consulta periódica).
 */
export function useMontanha() {
  const [estado, setEstado] = useState(null);
  const [palavras, setPalavras] = useState(null);
  const [erro, setErro] = useState('');
  const [aoVivo, setAoVivo] = useState(false);

  const carregar = useCallback(() => Promise.all([estadoMontanha(), palavrasMontanha()]).then(
    ([e, p]) => {
      setEstado(e);
      setPalavras(p);
      setErro('');
    },
    (err) => {
      setErro(err.message);
      setPalavras((atual) => atual ?? []);
    },
  ), []);

  useEffect(() => {
    let vivo = true;
    let espera = null;
    // Mudança no estado (pergunta, moderação, zerar) recarrega tudo: o realtime
    // não avisa quem deixou de enxergar a palavra que ficou oculta.
    const recarregarLogo = () => {
      clearTimeout(espera);
      espera = setTimeout(() => { if (vivo) carregar(); }, 300);
    };
    carregar();
    const parar = ouvirMontanha(
      (payload) => {
        if (!vivo) return;
        if (payload.table === 'montanha_palavras') setPalavras((l) => aplicarMudanca(l, payload));
        else recarregarLogo();
      },
      (status) => { if (vivo) setAoVivo(status === 'SUBSCRIBED'); },
    );
    // Rede de segurança: se o realtime cair, a tela não para no tempo.
    const periodica = setInterval(() => { if (vivo) carregar(); }, 45000);
    const aoVoltar = () => { if (document.visibilityState === 'visible') carregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      vivo = false;
      clearTimeout(espera);
      clearInterval(periodica);
      document.removeEventListener('visibilitychange', aoVoltar);
      parar();
    };
  }, [carregar]);

  return { estado, palavras, erro, aoVivo, recarregar: carregar };
}

const DURACAO_EFEITO = 3600;

/**
 * O que cada palavra está "fazendo" agora, para a animação:
 *   inicial  chegou com a tela (entra em cascata, com `atraso` em ms);
 *   nova     apareceu agora na montanha;
 *   pulso    alguém repetiu (o total subiu).
 * `ultima` é a novidade mais recente, para o letreiro da tela. Compara com a
 * lista anterior durante o render (sem efeito), e limpa sozinho depois.
 */
export function useEfeitosMontanha(palavras) {
  const [anterior, setAnterior] = useState(null);
  const [efeitos, setEfeitos] = useState({ mapa: {}, seq: 0, ultima: null });

  if (palavras !== anterior) {
    setAnterior(palavras);
    if (palavras) {
      const antes = new Map((anterior || []).map((p) => [p.chave, p.oculta ? 0 : p.total]));
      const mapa = { ...efeitos.mapa };
      let { seq, ultima } = efeitos;
      ordenarPalavras(palavras).forEach((p, i) => {
        const t0 = antes.get(p.chave);
        if (anterior === null) {
          seq += 1;
          mapa[p.chave] = { tipo: 'inicial', n: seq, atraso: Math.min(i * 45, 1800) };
        } else if (!t0) {
          seq += 1;
          mapa[p.chave] = { tipo: 'nova', n: seq };
          ultima = { tipo: 'nova', texto: palavraExibida(p.palavra), total: p.total, n: seq };
        } else if (p.total > t0) {
          seq += 1;
          mapa[p.chave] = { tipo: 'pulso', n: seq };
          ultima = { tipo: 'subiu', texto: palavraExibida(p.palavra), total: p.total, n: seq };
        }
      });
      if (seq !== efeitos.seq) setEfeitos({ mapa, seq, ultima });
    }
  }

  useEffect(() => {
    if (!efeitos.seq) return undefined;
    const ate = efeitos.seq;
    const t = setTimeout(() => {
      setEfeitos((e) => ({
        ...e,
        mapa: Object.fromEntries(Object.entries(e.mapa).filter(([, v]) => v.n > ate)),
      }));
    }, DURACAO_EFEITO);
    return () => clearTimeout(t);
  }, [efeitos.seq]);

  return efeitos;
}
