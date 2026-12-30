import { useEffect, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { linkDoArquivo } from '../../../services/mensageiro'
import { tamanhoLegivel, tipoDe } from './anexos'
import type { Mensagem } from './tipos'

/** Foto aparece na conversa; os outros arquivos baixam ao clicar. */
export function Anexo({ anexo, avisar }: { anexo: NonNullable<Mensagem['anexo']>; avisar: (erro: string) => void }) {
  const { caminho, nome, tamanho } = anexo
  // O tipo gravado veio do navegador de quem enviou: só a extensão, conferida no envio, decide se abre ou baixa.
  const foto = !!tipoDe(caminho)?.startsWith('image/')
  const [miniatura, setMiniatura] = useState<string>()

  useEffect(() => {
    if (!foto) return
    let vivo = true
    linkDoArquivo(caminho).then((url) => { if (vivo && url) setMiniatura(url) })
    return () => { vivo = false }
  }, [caminho, foto])

  async function abrir() {
    // A aba abre antes do link chegar, senão o navegador a bloqueia.
    const aba = foto ? window.open('', '_blank') : null
    if (aba) aba.opener = null
    const url = await linkDoArquivo(caminho, foto ? undefined : nome)
    if (url) (aba ?? window).location.href = url
    else {
      aba?.close()
      avisar('Não deu para abrir o arquivo. Tente de novo.')
    }
  }

  return (
    <button type="button" className="mm-anexo" onClick={abrir}>
      {foto
        ? <img src={miniatura} alt={`Foto: ${nome}`} />
        : <><Paperclip size={16} aria-hidden="true" />{nome} ({tamanhoLegivel(tamanho)})</>}
    </button>
  )
}
