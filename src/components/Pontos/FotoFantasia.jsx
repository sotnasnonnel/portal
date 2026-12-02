import { forwardRef } from 'react';
import { FANTASIAS, ROSTO_NO_BURACO, normalizarRosto } from '../../config/fantasias';
import { iniciais } from '../../utils/pessoas';
import './FotoFantasia.css';

/**
 * A fantasia de Natal com a foto da pessoa no buraco do rosto. A largura vem
 * de quem usa (className/style); a altura segue a proporção da roupa.
 *
 * pessoas: [{ foto, rosto, nome }] na ordem dos buracos (na dupla de elfos,
 * o segundo é o colega carregado). Sem foto, entram as iniciais.
 */
const FotoFantasia = forwardRef(function FotoFantasia({ id, pessoas = [], className = '', style, children }, ref) {
  const f = FANTASIAS[id];
  if (!f) return null;
  return (
    <span ref={ref} className={`fantasia ${className}`.trim()} style={{ aspectRatio: f.proporcao, ...style }}>
      {f.rostos.map((b, i) => (
        <Rosto key={i} buraco={b} {...(pessoas[i] || {})} />
      ))}
      <img className="fantasia-roupa" src={f.img} alt="" draggable={false} />
      {children}
    </span>
  );
});
export default FotoFantasia;

function Rosto({ buraco, foto, rosto, nome }) {
  const r = normalizarRosto(rosto);
  return (
    <span
      className="fantasia-rosto"
      style={{ left: `${buraco.x - buraco.w / 2}%`, top: `${buraco.y - buraco.h / 2}%`, width: `${buraco.w}%`, height: `${buraco.h}%` }}
    >
      {foto ? (
        // O centro do rosto (fx, fy) vai para o centro do buraco; a largura
        // do rosto (fw) vira a largura do buraco; o giro endireita a cabeça.
        <img
          src={foto}
          alt=""
          draggable={false}
          style={{
            width: `${(ROSTO_NO_BURACO * 100) / r.fw}%`,
            transform: `translate(${-r.fx * 100}%, ${-r.fy * 100}%) rotate(${-r.giro}deg)`,
            transformOrigin: `${r.fx * 100}% ${r.fy * 100}%`,
          }}
        />
      ) : (
        <span className="fantasia-iniciais">{nome ? iniciais(nome) : ''}</span>
      )}
    </span>
  );
}
