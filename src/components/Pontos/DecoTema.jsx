import { IMG } from '../../config/pontosImagens';

// Decoração dos temas sazonais, por cima do portal inteiro (sem receber
// clique). O Halloween não usa esta camada: a cena da noite é o próprio fundo
// da Home (styles/pontos.css), atrás do conteúdo. Só o Natal se mexe (neve e
// pisca-pisca, a pedido do dono); com "reduzir movimento" fica tudo parado.
// Os temas sem decoração não montam nada.
const MEIAS = [
  // Espalhadas no meio da tela, onde o topo não tem botão; o laço fica entre
  // a segunda e a terceira.
  { left: '27%', fio: 10, cor: 'meiaVermelha', giro: -4 },
  { left: '36%', fio: 18, cor: 'meiaVerde', giro: 3 },
  { left: '58%', fio: 12, cor: 'meiaVermelha', giro: -2 },
  { left: '67%', fio: 20, cor: 'meiaVerde', giro: 4 },
];

// Pisca-pisca no festão: lâmpadas vermelhas e amarelas alternadas. Sobram
// lâmpadas de propósito; o que passa da largura da tela é cortado.
const LAMPADAS = Array.from({ length: 64 }, (_, i) => i);

// Neve: 40 flocos com posição, tamanho e ritmo sorteados uma vez só, no
// carregamento do módulo, para não sortear de novo a cada render.
const FLOCOS = Array.from({ length: 40 }, () => {
  const queda = 8 + Math.random() * 10;
  return {
    left: `${(Math.random() * 100).toFixed(2)}%`,
    fontSize: `${(8 + Math.random() * 12).toFixed(1)}px`,
    opacity: (0.45 + Math.random() * 0.5).toFixed(2),
    animationDuration: `${queda.toFixed(1)}s, ${(2 + Math.random() * 3).toFixed(1)}s`,
    animationDelay: `${(-Math.random() * queda).toFixed(1)}s, 0s`,
  };
});

// Varal do Outubro Rosa / Novembro Azul: no meio da tela, longe dos botões.
const PENDURADOS = [
  { left: '26%', fio: 14, giro: -4 },
  { left: '34%', fio: 26, giro: 3 },
  { left: '42%', fio: 18, giro: -2 },
  { left: '50%', fio: 30, giro: 4 },
  { left: '58%', fio: 16, giro: -3 },
  { left: '66%', fio: 24, giro: 2 },
];

export default function DecoTema({ tema }) {
  if (tema === 'natal') {
    return (
      <div className="pts-deco pts-deco-natal" aria-hidden="true">
        {FLOCOS.map((f, i) => (
          <span key={i} className="floco" style={f}>❄</span>
        ))}
        <div className="festao" style={{ backgroundImage: `url(${JSON.stringify(IMG.festao)})` }} />
        <div className="pisca">
          {LAMPADAS.map((i) => <i key={i} />)}
        </div>
        {MEIAS.map((m) => (
          <span key={m.left} className="meia" style={{ left: m.left, transform: `rotate(${m.giro}deg)` }}>
            <i style={{ height: m.fio }} />
            <img src={IMG[m.cor]} alt="" />
          </span>
        ))}
        <img className="laco" src={IMG.fita} alt="" />
        <div className="bengala" />
      </div>
    );
  }

  if (tema === 'outubro-rosa' || tema === 'novembro-azul') {
    const laco = tema === 'outubro-rosa' ? IMG.lacoRosa : IMG.lacoAzul;
    return (
      <div className="pts-deco pts-deco-campanha" aria-hidden="true">
        <div className="varal" />
        {PENDURADOS.map((p, i) => (
          <span key={p.left} className="pendurado" style={{ left: p.left, transform: `rotate(${p.giro}deg)` }}>
            <i style={{ height: p.fio }} />
            {/* No Novembro Azul, laço e bigode se alternam no varal. */}
            {tema === 'novembro-azul' && i % 2 === 1
              ? <img className="bigode" src={IMG.bigode} alt="" />
              : <img src={laco} alt="" />}
          </span>
        ))}
        <div className="faixa" />
      </div>
    );
  }

  return null;
}
