import { useId } from 'react';
import { opcoesDePeriodo, rotuloMes } from '../../lib/periodo';

// Mês e ano num campo só, o mesmo em Indicadores e em Satisfação. `dica` diz
// qual data vale em cada tela, porque não é a mesma.
export default function FiltroPeriodo({ valor, onChange, itens, campo, dica }) {
  const id = useId();
  return (
    <div className="adm-area">
      <label className="adm-area-rot" htmlFor={id}>Período</label>
      <span className="adm-quadro-filtro">
        <select id={id} className="adm-select" value={valor} onChange={(e) => onChange(e.target.value)}>
          {opcoesDePeriodo(itens, campo).map(({ ano, meses }) => (
            <optgroup key={ano} label={ano}>
              <option value={ano}>Ano todo de {ano}</option>
              {meses.map((m) => <option key={m} value={m}>{rotuloMes(m)}</option>)}
            </optgroup>
          ))}
          <option value="">Todo o histórico</option>
        </select>
      </span>
      <span className="adm-campo-dica adm-area-dica">{dica}</span>
    </div>
  );
}
