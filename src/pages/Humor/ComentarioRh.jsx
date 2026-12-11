import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { COMENTARIO_RH_MAX } from '../../config/humor';
import { salvarComentarioRh } from '../../services/humor';

const nomeCurto = (nome) => String(nome || '')
  .toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).split(' ').slice(0, 2).join(' ');

const quando = (iso) => (iso
  ? new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).replace(',', '')
  : '');

/**
 * "Comentário RH": a tratativa dada a uma resposta do humor (pedido do RH,
 * 11/12/2026). Só aparece no painel de quem já vê a resposta de cada pessoa, e
 * o banco guarda o texto fora de humor_registros — a pessoa que respondeu não
 * o lê nem com um select direto (supabase_migration_humor_alerta_tratativa_rh.sql).
 *
 * Editar é na própria célula: a lista é longa e abrir outra tela para cada
 * linha faria o RH perder o lugar. Texto vazio apaga.
 *
 * @param resposta linha de humor_respostas
 * @param onSalvo  recebe { comentario_rh, comentario_rh_autor, comentario_rh_em }
 */
export default function ComentarioRh({ resposta, onSalvo }) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const atual = resposta.comentario_rh || '';

  const abrir = () => {
    setRascunho(atual);
    setErro('');
    setEditando(true);
  };

  const salvar = async (e) => {
    e.preventDefault();
    const texto = rascunho.trim();
    if (texto === atual) { setEditando(false); return; }
    setSalvando(true);
    setErro('');
    try {
      onSalvo(await salvarComentarioRh(resposta.registro_id, texto));
      setEditando(false);
    } catch (err) {
      setErro(err?.message || 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  // Sem registro_id é o front novo falando com o banco antigo: melhor não
  // oferecer um botão que só daria erro.
  if (!resposta.registro_id) return <span className="hum-rh-vazio">—</span>;

  if (editando) {
    return (
      <form className="hum-rh-form" onSubmit={salvar}>
        <textarea
          className="hum-rh-texto"
          value={rascunho}
          onChange={(e) => setRascunho(e.target.value)}
          maxLength={COMENTARIO_RH_MAX}
          rows={3}
          placeholder="Tratativa dada (só o RH vê)"
          aria-label={`Comentário RH sobre a resposta de ${nomeCurto(resposta.nome)}`}
          disabled={salvando}
          autoFocus
        />
        {erro && <span className="hum-rh-erro" role="alert">{erro}</span>}
        <div className="hum-rh-acoes">
          <button type="submit" className="hum-rh-salvar" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
          <button type="button" className="hum-rh-cancelar" onClick={() => setEditando(false)} disabled={salvando}>
            Cancelar
          </button>
        </div>
      </form>
    );
  }

  if (!atual) {
    return (
      <button type="button" className="hum-rh-add" onClick={abrir}
        aria-label={`Registrar tratativa para ${nomeCurto(resposta.nome)}`}>
        <Plus size={14} aria-hidden="true" /> Registrar
      </button>
    );
  }

  return (
    <div className="hum-rh">
      <span className="hum-rh-lido">{atual}</span>
      <span className="hum-rh-meta">
        {[nomeCurto(resposta.comentario_rh_autor), quando(resposta.comentario_rh_em)].filter(Boolean).join(' · ')}
        <button type="button" className="hum-rh-editar" onClick={abrir}
          aria-label={`Editar o comentário RH de ${nomeCurto(resposta.nome)}`}>
          <Pencil size={12} aria-hidden="true" /> Editar
        </button>
      </span>
    </div>
  );
}
