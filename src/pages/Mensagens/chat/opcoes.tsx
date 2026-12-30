import { useState } from 'react'
import { MoreHorizontal, Reply, Trash2 } from 'lucide-react'

/** Menu dos três pontinhos. Fecha ao escolher, ao clicar fora e com Esc. */
export function OpcoesDaMensagem({ responder, apagar }: { responder: () => void; apagar?: () => void }) {
  const [aberto, setAberto] = useState<'' | 'menu' | 'confirmar'>('')
  const [acima, setAcima] = useState(false)
  const escolher = (acao?: () => void) => () => { setAberto(''); acao?.() }

  return (
    <div className="mm-mais" onKeyDown={(e) => { if (e.key === 'Escape') setAberto('') }}>
      <button className="mm-mais-botao" aria-label="Opções da mensagem" aria-expanded={!!aberto} onClick={(e) => {
        // Na metade de baixo da conversa, abre para cima, senão ficaria cortado.
        const botao = e.currentTarget.getBoundingClientRect()
        const fio = e.currentTarget.closest('.mm-fio')!.getBoundingClientRect()
        setAcima(botao.top > fio.top + fio.height / 2)
        setAberto(aberto ? '' : 'menu')
      }}><MoreHorizontal size={18} aria-hidden="true" /></button>
      {aberto && (
        <>
          <div className="mm-fora" onClick={() => setAberto('')} />
          <div className="mm-opcoes" data-acima={acima || undefined}>
            {aberto === 'menu' ? (
              <>
                <button autoFocus onClick={escolher(responder)}><Reply size={16} aria-hidden="true" />Responder</button>
                {apagar && (
                  <button onClick={() => setAberto('confirmar')}><Trash2 size={16} aria-hidden="true" />Apagar</button>
                )}
              </>
            ) : (
              <>
                <p>Apagar para todos?</p>
                <button onClick={escolher(apagar)}><Trash2 size={16} aria-hidden="true" />Sim, apagar</button>
                <button autoFocus onClick={escolher()}>Cancelar</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
