import { useState } from 'react'

type Item = { rotulo: string; acao: () => void }

/** Barra de menu: fecha ao escolher, ao clicar fora e com Esc. */
export function BarraDeMenu({ menus }: { menus: { nome: string; itens: Item[] }[] }) {
  const [aberto, setAberto] = useState('')
  return (
    <div className="mm-menu" onKeyDown={(e) => { if (e.key === 'Escape') setAberto('') }}>
      {aberto && <div className="mm-menu-fora" onClick={() => setAberto('')} />}
      {menus.map(({ nome, itens }) => (
        <div key={nome}>
          <button aria-expanded={aberto === nome} onClick={() => setAberto(aberto === nome ? '' : nome)}
            onPointerEnter={() => { if (aberto) setAberto(nome) }}>
            <u>{nome[0]}</u>{nome.slice(1)}
          </button>
          {aberto === nome && (
            <ul>
              {itens.map(({ rotulo, acao }) => (
                <li key={rotulo}><button onClick={() => { setAberto(''); acao() }}>{rotulo}</button></li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
