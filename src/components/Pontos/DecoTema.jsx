import { useEffect, useRef, useState } from 'react';
import { IMG } from '../../config/pontosImagens';
import { NATAL } from '../../config/natalImagens';
import GrinchCanto from './GrinchCanto';

// Decoração dos temas sazonais, por cima do portal inteiro (sem receber
// clique). O Halloween não usa esta camada: a cena da noite é o próprio fundo
// da Home (styles/pontos.css), atrás do conteúdo. Só o Natal se mexe (neve,
// pisca-pisca e o trenó do Noel, a pedido do dono); com "reduzir movimento"
// fica tudo parado e o trenó não passa. Os temas sem decoração não montam nada.

// Natal: figuras desenhadas à mão (assets/natal) penduradas no fio do
// pisca-pisca, no meio da tela, onde o topo não tem botão. A guirlanda fica no
// centro, no lugar do antigo laço.
const PENDURADAS = [
  { left: '28%', fio: 8, img: 'meia', larg: 24, giro: -5 },
  { left: '36%', fio: 20, img: 'bola', larg: 22, giro: 4 },
  { left: '47%', fio: 2, img: 'guirlanda', larg: 40, giro: 0 },
  { left: '55%', fio: 14, img: 'enfeite', larg: 16, giro: -3 },
  { left: '62%', fio: 22, img: 'estrela', larg: 26, giro: 6 },
];

// Pisca-pisca no fio: lâmpadas vermelhas e amarelas alternadas. Sobram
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

// Trenó do Noel: cruza a Home de vez em quando (a primeira vez logo depois de
// abrir, depois a cada 40 a 75 s), soltando glitter branco que cai e some.
// Só na Home (o CSS esconde nas outras telas) e com a aba visível.
const PRIMEIRO_VOO_MS = 3500;
const REVER_MS = 5000;
const intervaloVoo = () => 40000 + Math.random() * 35000;

function TrenoNoel() {
  const [voo, setVoo] = useState(0); // 0 = parado; senão, o id do voo
  const jaVoou = useRef(false);
  const trenoRef = useRef(null);
  const glitterRef = useRef(null);

  // Parado: agenda o próximo voo. Fora da Home (ou com ela ainda carregando)
  // e com a aba escondida ninguém veria: olha de novo em alguns segundos, e o
  // trenó passa pouco depois de a pessoa voltar para a Home.
  useEffect(() => {
    if (voo) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let t;
    const agenda = (ms) => {
      t = setTimeout(() => {
        if (document.hidden || !document.querySelector('.home-hero')) agenda(REVER_MS);
        else {
          jaVoou.current = true;
          setVoo(Date.now());
        }
      }, ms);
    };
    agenda(jaVoou.current ? intervaloVoo() : PRIMEIRO_VOO_MS);
    return () => clearTimeout(t);
  }, [voo]);

  // Voando: solta glitter atrás do trenó.
  useEffect(() => {
    if (!voo) return undefined;
    let quadro;
    let ultimo = 0;
    const solta = (agora) => {
      quadro = requestAnimationFrame(solta);
      if (agora - ultimo < 34) return;
      ultimo = agora;
      const treno = trenoRef.current;
      const camada = glitterRef.current;
      if (!treno || !camada) return;
      const r = treno.getBoundingClientRect();
      if (r.right < 0 || r.left > window.innerWidth) return;
      for (let k = 0; k < 2; k += 1) {
        const g = document.createElement('i');
        const tam = 2 + Math.random() * 5;
        // Sai da traseira do trenó, espalhado na altura dele.
        g.style.left = `${r.left + r.width * 0.06 + (Math.random() - 0.5) * 18}px`;
        g.style.top = `${r.top + r.height * (0.45 + Math.random() * 0.5)}px`;
        g.style.width = `${tam}px`;
        g.style.height = `${tam}px`;
        g.style.animationDuration = `${(1.6 + Math.random() * 1.4).toFixed(2)}s`;
        if (Math.random() < 0.4) g.className = 'estrela';
        g.addEventListener('animationend', () => g.remove(), { once: true });
        camada.appendChild(g);
      }
    };
    quadro = requestAnimationFrame(solta);
    return () => cancelAnimationFrame(quadro);
  }, [voo]);

  return (
    <>
      <div className="glitter" ref={glitterRef} />
      {voo > 0 && (
        <div key={voo} className="treno" onAnimationEnd={(e) => { if (e.target === e.currentTarget) setVoo(0); }}>
          <img ref={trenoRef} src={NATAL.treno} alt="" />
        </div>
      )}
    </>
  );
}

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
      <>
      <div className="pts-deco pts-deco-natal" aria-hidden="true">
        {FLOCOS.map((f, i) => (
          <span key={i} className="floco" style={f}>❄</span>
        ))}
        <div className="fio" />
        <div className="pisca">
          {LAMPADAS.map((i) => <i key={i} />)}
        </div>
        {PENDURADAS.map((p) => (
          <span key={p.left} className="pendurada" style={{ left: p.left, transform: `rotate(${p.giro}deg)` }}>
            <i style={{ height: p.fio }} />
            <img src={NATAL[p.img]} alt="" style={{ width: p.larg }} />
          </span>
        ))}
        <TrenoNoel />
      </div>
      {/* Fora da camada de enfeites: ela é aria-hidden e não recebe clique. */}
      <GrinchCanto />
      </>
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
