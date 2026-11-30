import { anoDoPeriodo, anosParaFiltro, periodoDoAno } from '../../lib/format';

/**
 * Atalho de ano para o filtro de período, no Dashboard e em Registros.
 *
 * Existe porque o range de duas datas sozinho não serve para histórico: com
 * apontamento desde 2022, olhar um ano era mexer em dois campos e acertar 01/01
 * e 31/12 na mão. O range continua ao lado, para quem quer um pedaço do ano —
 * e quando ele deixa de ser um ano inteiro o seletor volta para "Período".
 *
 * Mesmo componente nas duas telas de propósito: elas já tinham o filtro de
 * período duplicado, e dois seletores de ano escritos separados divergem no
 * primeiro ajuste.
 */
export default function SeletorAno({ id, range, onChange }) {
  const anos = anosParaFiltro();
  const atual = anoDoPeriodo(range);

  return (
    <div className="horas-fld" style={{ maxWidth: 150 }}>
      <label htmlFor={id}>Ano</label>
      <select
        id={id}
        value={atual}
        onChange={(e) => { if (e.target.value) onChange(periodoDoAno(e.target.value)); }}
      >
        {/* Sem ano casando, a opção neutra mostra que o range manda. Escolhê-la
            não faz nada: não há "período" para voltar, é o que já está ali. */}
        <option value="">{atual ? 'Período…' : 'Período'}</option>
        {anos.map((a) => (
          <option key={a} value={a}>{a}</option>
        ))}
      </select>
    </div>
  );
}
