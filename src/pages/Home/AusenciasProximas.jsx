import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  DIAS_PROXIMAS, ROTA_AUSENCIA, fmtDataBr, quandoComeca, veAprovacoes, veAusenciaTodos,
} from '../../config/ausenciaProgramada';
import { MOD_AUSENCIA } from '../../config/modulosAusencia';
import { servicoAusencia } from '../../services/ausenciaProgramada';
import { cargo, nomeProprio } from '../../utils/pessoas';

// Lista longa empurra a coluna; o resto abre no clique (como os aniversários).
const VISIVEIS = 5;

// Quadro da lateral da Home: quem começa ausência programada nos próximos 30
// dias, com início, fim e dias (pedido do RH, 11/12/2026). O banco decide quem
// aparece (public.ausencia_proximas): o RH vê a empresa toda; os gestores, só
// os liderados. Quem não tem liderado recebe a lista vazia e não vê o quadro.
export default function AusenciasProximas() {
  const { user } = useAuth();
  const [lista, setLista] = useState(null);
  const [todos, setTodos] = useState(false);

  useEffect(() => {
    let vivo = true;
    servicoAusencia(MOD_AUSENCIA).listarProximas(DIAS_PROXIMAS)
      .then((l) => { if (vivo) setLista(l); })
      // Banco sem a migração ou falha de rede: o quadro só não aparece.
      .catch(() => { if (vivo) setLista([]); });
    return () => { vivo = false; };
  }, []);

  if (!lista?.length) return null;

  const daEmpresa = veAusenciaTodos(user);
  const rota = daEmpresa
    ? `${ROTA_AUSENCIA}/painel`
    : veAprovacoes(user) ? `${ROTA_AUSENCIA}/equipe` : null;
  const mostrados = todos ? lista : lista.slice(0, VISIVEIS);

  return (
    <section className="home-rail-card" aria-label={`Ausências nos próximos ${DIAS_PROXIMAS} dias`}>
      <h2><CalendarClock size={15} aria-hidden="true" /> Ausências nos próximos {DIAS_PROXIMAS} dias</h2>
      <p className="home-rail-nota">{daEmpresa ? 'Empresa toda' : 'Sua equipe'} · ausências aprovadas</p>
      <ul className="home-rail-lista">
        {mostrados.map((s) => (
          <li key={s.id}>
            <span className="home-rail-nome" title={s.colaborador_funcao ? cargo(s.colaborador_funcao) : undefined}>
              {nomeProprio(s.colaborador_nome)}
              <small>
                {fmtDataBr(s.data_inicio)} a {fmtDataBr(s.data_fim)} · {s.dias} {s.dias === 1 ? 'dia' : 'dias'}
              </small>
            </span>
            <span className="home-rail-dia">{quandoComeca(s.data_inicio)}</span>
          </li>
        ))}
      </ul>
      {lista.length > VISIVEIS && (
        <button type="button" className="home-rail-mais" onClick={() => setTodos((v) => !v)}>
          {todos ? 'Mostrar menos' : `Ver todas (${lista.length})`}
        </button>
      )}
      {rota && (
        <Link to={rota} className="home-rail-mais home-rail-link">
          Abrir {daEmpresa ? 'o painel' : 'a equipe'}
        </Link>
      )}
    </section>
  );
}
