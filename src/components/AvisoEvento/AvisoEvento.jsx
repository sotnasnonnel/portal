import { useEffect } from 'react';
import { X } from 'lucide-react';
import imagem from '../../assets/save-the-date-phd-day.webp';
import './AvisoEvento.css';

// Arte do "Save the date" do PHD Day. Quando abre e até quando: config/avisoEvento.js.
export default function AvisoEvento({ onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = antes;
    };
  }, [onClose]);

  return (
    <div className="aviso-evento-overlay" onClick={onClose}>
      <div
        className="aviso-evento"
        role="dialog"
        aria-modal="true"
        aria-label="Save the date: PHD Day em 18 de dezembro e a nossa festa em 19 de dezembro"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="aviso-evento-x" onClick={onClose} aria-label="Fechar" autoFocus>
          <X size={18} aria-hidden="true" />
        </button>
        <img
          src={imagem}
          width="1600"
          height="900"
          alt="Save the date. 18 de dezembro: PHD Day, no Hotel Boulevard Plaza (Av. Getúlio Vargas, 1640, Savassi, Belo Horizonte), a partir das 7:30. 19 de dezembro: a nossa festa, no Recanto Buri (Av. Professor Mário Werneck, 515, Buritis, Belo Horizonte), das 15h às 21h, festa all inclusive."
        />
      </div>
    </div>
  );
}
