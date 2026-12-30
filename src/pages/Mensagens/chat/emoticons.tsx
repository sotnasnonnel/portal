import type { ReactNode } from 'react'
import { EMOTICONS, separar } from './codigos'

const T = { fill: 'none', stroke: '#4a2c00', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
const olhos = <g fill="#4a2c00"><ellipse cx="11.5" cy="17" rx="1.7" ry="2.5" /><ellipse cx="20.5" cy="17" rx="1.7" ry="2.5" /></g>

/** Carinha de capacete, como os bonequinhos do PHD Msg. */
function Rosto({ children }: { children: ReactNode }) {
  return (
    <g>
      <circle cx="16" cy="18" r="12" fill="#ffd84a" stroke="#8a5a00" strokeWidth="1.4" />
      {children}
      <path d="M5 12.5a11 10.5 0 0 1 22 0h2.5v2H2.5v-2z" fill="#e0602c" stroke="#6e2a0c" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9 9c1-2.5 2.8-4 5-4.6" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  )
}
const mao = <path d="M4 15h6v13H4zM11 27V16l5-5.5V5c3.5-1 5 1 4.5 4l-.8 4H26c3 0 3.5 3 1.5 4 2 1 1.5 3.5 0 4 1.2 1.2.5 3.3-1 3.6.7 1.7-.5 3.4-2.5 3.4H15z"
  fill="#ffd84a" stroke="#8a5a00" strokeWidth="1.6" strokeLinejoin="round" />

const DESENHOS: Record<string, ReactNode> = {
  sorriso: <Rosto>{olhos}<path d="M10 22c3 4.5 9 4.5 12 0" {...T} /></Rosto>,
  riso: <Rosto>{olhos}<path d="M9.5 21h13c-.5 8-12.5 8-13 0z" fill="#7a1414" stroke="#4a2c00" strokeWidth="1.4" /></Rosto>,
  piscada: <Rosto><ellipse cx="11.5" cy="17" rx="1.7" ry="2.5" fill="#4a2c00" /><path d="M18 17.5h5M10 22c3 4.5 9 4.5 12 0" {...T} /></Rosto>,
  lingua: <Rosto>{olhos}<path d="M15 23h6v3a3 3 0 0 1-6 0z" fill="#e8476a" stroke="#7a1430" /><path d="M10 22.5h12" {...T} /></Rosto>,
  espanto: <Rosto>{olhos}<ellipse cx="16" cy="24" rx="3" ry="3.8" fill="#7a1414" stroke="#4a2c00" /></Rosto>,
  triste: <Rosto>{olhos}<path d="M10.5 25.5c2.5-4 8.5-4 11 0" {...T} /></Rosto>,
  choro: <Rosto>{olhos}<path d="M11 25.5c2.5-3.5 7.5-3.5 10 0" {...T} /><path d="M22.5 19c2.5 4 2 6 0 6s-2.5-2 0-6z" fill="#4aa8ff" stroke="#14508a" strokeWidth=".8" /></Rosto>,
  oculos: <Rosto><path d="M6.5 15.5h19v2a4 4 0 0 1-8 .5h-3a4 4 0 0 1-8-.5z" fill="#1a1a1a" /><path d="M10.5 23.5c3 3 8 3 11 0" {...T} /></Rosto>,
  joia: mao,
  negativo: <g transform="rotate(180 16 16) translate(32) scale(-1 1)">{mao}</g>,
  coracao: <path d="M16 28C-4 15 7 1 16 9.5 25 1 36 15 16 28z" fill="#e0202c" stroke="#7a0c14" strokeWidth="1.5" />,
  capacete: <g stroke="#6e2a0c" strokeWidth="1.5" strokeLinejoin="round"><path d="M4 21a12 13 0 0 1 24 0h3v4H1v-4z" fill="#e0602c" /><path d="M13 9V6h6v3l1 12h-8z" fill="#f08a5a" /></g>,
  festa: <g strokeLinejoin="round"><path d="M3 29 11 11l10 10z" fill="#e0602c" stroke="#6e2a0c" strokeWidth="1.5" /><path d="M15 9c0-3 2-5 4-5M23 17c3 0 5-2 5-4M19 13l6-6" fill="none" stroke="#3f7fd9" strokeWidth="2" strokeLinecap="round" /><g fill="#e8408a"><circle cx="12" cy="5" r="1.8" /><circle cx="28" cy="21" r="1.8" /></g><g fill="#3fa33f"><circle cx="27" cy="4" r="1.8" /><circle cx="21" cy="8" r="1.5" /></g></g>,
  bolo: <g stroke="#6b3a1a" strokeWidth="1.4" strokeLinejoin="round"><path d="M4 17h24v11H4z" fill="#c98a4b" /><path d="M4 15h24v6c-3 3-5-1-8 1s-5-2-8 0-5 1-8-1z" fill="#ffc9dc" /><path d="M15 8h2v7h-2z" fill="#3f7fd9" /><path d="M16 2c2.5 3 1.5 5 0 5s-2.5-2 0-5z" fill="#ffb300" /></g>,
  cerveja: <g stroke="#7a4b00" strokeWidth="1.5" strokeLinejoin="round"><path d="M22 13h6v11h-6" fill="none" stroke="#8a8a8a" strokeWidth="2.5" /><path d="M6 11h16v18H6z" fill="#ffb91f" /><path d="M5 12c-2-5 3-7 5-5 2-5 8-4 9 0 5-1 5 5 3 5z" fill="#fff" stroke="#8a8a8a" /><path d="M11 16v9M17 16v9" stroke="#fff" strokeOpacity=".6" strokeWidth="2" /></g>,
  cafe: <g stroke="#4a2c14" strokeWidth="1.5" strokeLinejoin="round"><path d="M22 16h5v7h-6" fill="none" strokeWidth="2.2" /><path d="M5 14h18v8c0 4-3 6-6 6h-6c-3 0-6-2-6-6z" fill="#fff" /><path d="M7 14h14v3H7z" fill="#6b3a1a" /><path d="M11 10c-2-3 2-3 0-6M17 10c-2-3 2-3 0-6" fill="none" stroke="#888" strokeLinecap="round" /></g>,
  musica: <g fill="#6a1b9a" stroke="#3a0c58"><path d="M11 6l15-3v5L14 10.5V24h-3zM23 8h3v13h-3z" /><ellipse cx="9.5" cy="25" rx="4.5" ry="3.5" /><ellipse cx="21.5" cy="22" rx="4.5" ry="3.5" /></g>,
  estrela: <path d="m16 2 4.3 9.2 10 1.2-7.4 6.9 2 9.9L16 24.3 7.1 29.2l2-9.9L1.7 12.4l10-1.2z" fill="#ffd633" stroke="#8a6a00" strokeWidth="1.5" strokeLinejoin="round" />,
}

export const Emoticon = ({ nome, codigo }: { nome: string; codigo?: string }) => (
  <svg className="mm-emoticon" viewBox="0 0 32 32" role={codigo ? 'img' : undefined} aria-label={codigo && nome}
    aria-hidden={!codigo || undefined}>{DESENHOS[nome]}</svg>
)

export const Texto = ({ children }: { children: string }) =>
  separar(children).map((p, i) => (typeof p === 'string' ? p : <Emoticon key={i} {...p} />))

export function PainelEmoticons({ escolher }: { escolher: (codigo: string) => void }) {
  return (
    <div className="mm-painel" role="group" aria-label="Emoticons">
      {Object.entries(EMOTICONS).map(([codigo, nome]) => (
        <button key={codigo} type="button" title={`${nome} ${codigo}`} aria-label={nome} onClick={() => escolher(codigo)}>
          <Emoticon nome={nome} />
        </button>
      ))}
    </div>
  )
}
