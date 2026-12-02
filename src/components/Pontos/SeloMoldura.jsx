import { SELO_MOLDURA } from '../../config/pontos';
import { IMG } from '../../config/pontosImagens';
import { FANTASIAS } from '../../config/fantasias';
import { abrirFantasia } from './abrirFantasia';

/**
 * Selo da moldura (capacete, coroa...): sobre a cabeça ou no canto, fora do rosto.
 * Com `pessoaId` e fantasia de Natal, a bolinha inteira abre a fantasia da pessoa.
 */
export default function SeloMoldura({ moldura, pessoaId = null, nome = '' }) {
  const fantasia = FANTASIAS[moldura];
  if (fantasia) {
    return (
      <>
        <FantasiaNaBolinha f={fantasia} />
        {pessoaId && <AbrirFantasia id={pessoaId} nome={nome} />}
      </>
    );
  }
  const selo = SELO_MOLDURA[moldura];
  if (!selo) return null;
  return <img className={`pts-selo is-${selo.pos}`} src={IMG[selo.img]} alt="" aria-hidden="true" />;
}

// Um span (e não um botão): a bolinha às vezes já está dentro de um link ou botão.
function AbrirFantasia({ id, nome }) {
  const abrir = (e) => { e.preventDefault(); e.stopPropagation(); abrirFantasia(id); };
  return (
    <span
      className="pts-fant-abrir"
      role="button"
      tabIndex={0}
      aria-label={nome ? `Ver a fantasia de Natal de ${nome}` : 'Ver a fantasia de Natal'}
      title="Ver a fantasia"
      onClick={abrir}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') abrir(e); }}
    />
  );
}

// Tamanho do buraco do rosto em relação à bolinha: o gorro sai na mesma escala
// do desenho, sentado na cabeça.
const BURACO_NA_BOLINHA = 0.92;

/**
 * Fantasia de Natal na bolinha: só o gorro, recortado da própria roupa
 * (FANTASIAS[id].chapeu) e posto onde ele fica no desenho, em cima da foto.
 */
function FantasiaNaBolinha({ f }) {
  const b = f.rostos[0];
  const [x0, y0, x1, y1] = f.chapeu;
  // Medidas em % do diâmetro da bolinha.
  const largura = (BURACO_NA_BOLINHA * 100 * 100) / b.w;
  const altura = largura / f.proporcao;
  return (
    <span className="pts-fant" aria-hidden="true">
      <img
        src={f.img}
        alt=""
        draggable={false}
        style={{
          width: `${largura}%`,
          height: `${altura}%`,
          left: `${50 - (b.x / 100) * largura}%`,
          top: `${50 - (b.y / 100) * altura}%`,
          clipPath: `inset(${y0}% ${100 - x1}% ${100 - y1}% ${x0}%)`,
        }}
      />
    </span>
  );
}
