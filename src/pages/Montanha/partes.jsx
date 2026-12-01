import { useEffect, useMemo, useState } from 'react';
import { gerarQr, caminhoQr } from '../../utils/qrcode';

/** Número que conta até o valor novo, em vez de trocar de uma vez. */
export function NumeroAnimado({ valor }) {
  const [mostrado, setMostrado] = useState(valor);
  useEffect(() => {
    if (mostrado === valor) return undefined;
    const de = mostrado;
    const inicio = performance.now();
    const dur = Math.min(900, 250 + Math.abs(valor - de) * 40);
    let quadro = requestAnimationFrame(function passo(agora) {
      const t = Math.min(1, (agora - inicio) / dur);
      const suave = 1 - (1 - t) ** 3;
      setMostrado(Math.round(de + (valor - de) * suave));
      if (t < 1) quadro = requestAnimationFrame(passo);
    });
    return () => cancelAnimationFrame(quadro);
    // Só o valor de destino dispara uma nova contagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return <>{mostrado.toLocaleString('pt-BR')}</>;
}

/** O QR do link, em SVG nítido em qualquer tamanho. */
export function QrCode({ texto, className = '', titulo = 'QR code' }) {
  const { d, n } = useMemo(() => {
    const m = gerarQr(texto, 'M');
    return { d: caminhoQr(m, 2), n: m.length + 4 };
  }, [texto]);
  return (
    <svg className={className} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={titulo} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="currentColor" />
    </svg>
  );
}

/** Letreiro da última novidade ("Respeito chegou à montanha"). Some sozinho. */
export function Letreiro({ ultima }) {
  if (!ultima) return null;
  const nova = ultima.tipo === 'nova';
  return (
    <div key={ultima.n} className={`mt-letreiro ${nova ? 'is-nova' : 'is-subiu'}`} role="status">
      <span className="mt-letreiro-icone" aria-hidden="true">{nova ? '✦' : '▲'}</span>
      {nova ? (
        <>
          <b>{ultima.texto}</b> chegou à montanha
        </>
      ) : (
        <>
          <b>{ultima.texto}</b> subiu: {ultima.total} {ultima.total === 1 ? 'voz' : 'vozes'}
        </>
      )}
    </div>
  );
}
