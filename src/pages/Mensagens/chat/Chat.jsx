import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { pedir } from '../../../services/mensageiro';
import { useTelaDoApp } from '../useTelaDoApp';
import { Mensageiro } from './mensageiro';
import './chat.css';

// Chat entre colegas, trazido do PHD Msg (projeto à parte, com entrada por
// CPF). Aqui quem entra é quem já está logado no portal. O visual de Windows
// 2000 é de propósito: chat.css não usa os tokens de ui.css.
export default function Chat() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(false);
  const ref = useRef(null);
  useTelaDoApp(ref);

  useEffect(() => {
    let vivo = true;
    // Resposta vazia: a pessoa não é colaboradora ativa.
    pedir('inicio').then((r) => { if (vivo) { if (r?.ok) setDados(r.ok); else setErro(true); } });
    return () => { vivo = false; };
  }, []);

  return (
    <div className="mm" ref={ref}>
      {dados ? (
        <Mensageiro eu={dados.eu} conversasIniciais={dados.conversas} colegas={dados.colegas} presencasIniciais={dados.presencas} />
      ) : (
        <div className="mm-abertura" role="status">
          <div className="mm-janela">
            <p>{erro ? 'Não deu para abrir o chat.' : 'Abrindo o chat…'}</p>
            <Link to="/home" className="mm-btn">Voltar</Link>
          </div>
        </div>
      )}
    </div>
  );
}
