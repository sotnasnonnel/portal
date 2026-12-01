import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { filtrarPessoas, partesDestaque } from '../../config/feed';
import { cargo, nomeProprio } from '../../utils/pessoas';
import { AvatarPessoa } from './partes';

/**
 * Campo "Para quem?": digita parte do nome e escolhe na lista, com foto e
 * função para não confundir homônimos. Escolhida a pessoa, o campo vira um
 * cartão com ela e um X para trocar.
 *
 * Setas escolhem, Enter confirma, Esc fecha a lista.
 */
export default function EscolherPessoa({ pessoas, valor, onChange, inputRef, carregando = false }) {
  const [termo, setTermo] = useState('');
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const rootRef = useRef(null);
  const listaId = useId();

  const opcoes = filtrarPessoas(pessoas || [], termo, 8);

  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setAberta(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberta]);

  const escolher = (p) => {
    onChange(p);
    setTermo('');
    setAberta(false);
  };

  const teclas = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAberta(true); setAtivo((i) => Math.min(i + 1, opcoes.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') {
      if (aberta && opcoes[ativo]) { e.preventDefault(); escolher(opcoes[ativo]); }
    } else if (e.key === 'Escape') setAberta(false);
  };

  if (valor) {
    return (
      <div className="msg-para-escolhida">
        <AvatarPessoa id={valor.id} nome={valor.nome} />
        <div className="msg-pessoa-txt">
          <b>{nomeProprio(valor.nome)}</b>
          {valor.funcao && <span>{cargo(valor.funcao)}</span>}
        </div>
        <button type="button" className="msg-iconbtn" onClick={() => onChange(null)} aria-label="Trocar destinatário" title="Trocar">
          <X size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="msg-busca" ref={rootRef}>
      <Search size={16} className="msg-busca-lupa" aria-hidden="true" />
      <input
        ref={inputRef}
        id="msg-para"
        value={termo}
        onChange={(e) => { setTermo(e.target.value); setAtivo(0); setAberta(true); }}
        onFocus={() => setAberta(true)}
        onKeyDown={teclas}
        placeholder={carregando ? 'Carregando pessoas…' : 'Digite o nome de quem vai receber'}
        autoComplete="off"
        role="combobox"
        aria-expanded={aberta}
        aria-controls={listaId}
        aria-autocomplete="list"
      />
      {aberta && !carregando && (
        <ul className="msg-busca-lista" id={listaId} role="listbox">
          {opcoes.length === 0 && (
            <li className="msg-busca-vazio">{termo ? 'Ninguém com esse nome.' : 'Ninguém disponível.'}</li>
          )}
          {opcoes.map((p, i) => {
            const [antes, achado, depois] = partesDestaque(nomeProprio(p.nome), termo);
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === ativo}
                className={i === ativo ? 'is-ativo' : ''}
                onMouseEnter={() => setAtivo(i)}
                onMouseDown={(e) => { e.preventDefault(); escolher(p); }}
              >
                <AvatarPessoa id={p.id} nome={p.nome} pequeno />
                <div className="msg-pessoa-txt">
                  <b>{antes}<mark>{achado}</mark>{depois}</b>
                  {p.funcao && <span>{cargo(p.funcao)}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
