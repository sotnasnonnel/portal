import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Presenca, Situacao } from './tipos'
import { Boneco } from './boneco'

export const SITUACOES: Record<Situacao, string> = {
  disponivel: 'Disponível', ocupado: 'Ocupado', reuniao: 'Em reunião', almoco: 'Em almoço', ausente: 'Ausente',
}
// As mesmas da regra em msg_perfis: todas legíveis sobre branco.
const CORES = {
  '#000000': 'Preto', '#0a246a': 'Azul', '#b00000': 'Vermelho', '#006b2d': 'Verde',
  '#6a1b9a': 'Roxo', '#a83a12': 'Laranja', '#b0126e': 'Rosa', '#00626e': 'Petróleo',
}

export function situacaoDe(p: Presenca | undefined) {
  if (!p?.online) return { texto: 'Não conectado', cor: '#b5312a' }
  return { texto: SITUACOES[p.situacao], cor: p.situacao === 'disponivel' ? undefined : '#e0a800' }
}

type Dados = Pick<Presenca, 'situacao' | 'frase' | 'cor'>

export function JanelaPerfil({ atual, salvar, fechar }: {
  atual: Presenca | undefined
  salvar: (d: Dados) => Promise<boolean>
  fechar: () => void
}) {
  const janela = useRef<HTMLDialogElement>(null)
  const [dados, setDados] = useState<Dados>({
    situacao: atual?.situacao ?? 'disponivel', frase: atual?.frase ?? '', cor: atual?.cor ?? '#0a246a',
  })
  const [erro, setErro] = useState(false)
  useEffect(() => { janela.current?.showModal() }, [])

  return (
    <dialog ref={janela} className="mm-perfil mm-janela" onClose={fechar} aria-labelledby="perfil-titulo">
      <header className="mm-titulo">
        <Boneco /><h2 id="perfil-titulo">Meu perfil</h2>
        <button className="mm-fechar" onClick={() => janela.current?.close()} aria-label="Fechar"><X size={14} strokeWidth={3} /></button>
      </header>
      <form onSubmit={async (e) => {
        e.preventDefault()
        setErro(false)
        if (await salvar(dados)) janela.current?.close()
        else setErro(true)
      }}>
        <fieldset>
          <legend>Status</legend>
          {Object.entries(SITUACOES).map(([valor, nome]) => (
            <label key={valor}>
              <input type="radio" name="situacao" checked={dados.situacao === valor}
                onChange={() => setDados({ ...dados, situacao: valor as Situacao })} />{nome}
            </label>
          ))}
        </fieldset>
        <label htmlFor="frase">Frase pessoal (todos os colegas veem)</label>
        <input id="frase" type="text" maxLength={80} autoComplete="off" value={dados.frase ?? ''}
          onChange={(e) => setDados({ ...dados, frase: e.target.value })} />
        <fieldset className="mm-cores">
          <legend>Cor das minhas mensagens</legend>
          {Object.entries(CORES).map(([valor, nome]) => (
            <label key={valor} title={nome}>
              <input type="radio" name="cor" aria-label={nome} checked={dados.cor === valor}
                style={{ background: valor }} onChange={() => setDados({ ...dados, cor: valor })} />
            </label>
          ))}
        </fieldset>
        <p style={{ color: dados.cor ?? undefined }}>Minhas mensagens ficam assim.</p>
        {erro && <p className="mm-alerta" role="alert">Não deu para salvar. Tente de novo.</p>}
        <footer>
          <button className="mm-btn">OK</button>
          <button type="button" className="mm-btn mm-fantasma" onClick={() => janela.current?.close()}>Cancelar</button>
        </footer>
      </form>
    </dialog>
  )
}
