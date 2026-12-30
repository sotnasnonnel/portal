const LARANJA = '#e0602c'
const VERDE = '#4fb795'
const AZUL = '#5b8fd6'

type Cores = { cor?: string; capacete?: string }

function Pessoa({ cor = VERDE, capacete = LARANJA, x = 0 }: Cores & { x?: number }) {
  return (
    <g transform={`translate(${x})`} stroke="#1d3b38" strokeWidth="1.2" strokeLinejoin="round">
      <path d="M4.5 30.5c0-8 4.5-11.5 11.5-11.5s11.5 3.5 11.5 11.5z" fill={cor} />
      <path d="M8 28.5c.3-4 2-6 5-6.8" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2" strokeLinecap="round" />
      <path d="M22 29.5c0-3.5-.8-6-2.5-7.8 4 .8 6.2 3.3 6.6 7.8z" fill="#000" fillOpacity=".22" stroke="none" />
      <circle cx="16" cy="12.5" r="7" fill={cor} />
      <path d="M8.2 10.5a7.8 8 0 0 1 15.6 0h2.2v2.7H6v-2.7z" fill={capacete} />
      <path d="M11 8.5c.6-2 1.9-3.2 3.6-3.7" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  )
}

/** Bonequinho de capacete, no espírito dos mensageiros dos anos 90. O grupo leva dois. */
export function Boneco({ grupo = false, ...cores }: Cores & { grupo?: boolean }) {
  return (
    <svg className="mm-boneco" viewBox={grupo ? '0 0 44 32' : '0 0 32 32'} aria-hidden="true">
      {grupo && <Pessoa cor={AZUL} x={12} />}
      <Pessoa {...cores} />
    </svg>
  )
}

/** Ícones cheios da barra de ferramentas, feitos com o mesmo bonequinho. */
export function Icone({ tipo }: { tipo: 'grupo' | 'perfil' | 'som' | 'mudo' | 'sair' }) {
  return (
    <svg className="mm-desenho" viewBox="0 0 40 32" aria-hidden="true">
      {tipo === 'som' || tipo === 'mudo' ? (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 12h6l9-8v24l-9-8H6z" fill={tipo === 'som' ? '#ffd633' : '#c8c8c8'} stroke="#4a3a00" strokeWidth="1.5" />
          <path d={tipo === 'som' ? 'M26 11c3 3 3 7 0 10M31 7c5 5 5 13 0 18' : 'm27 11 9 10m0-10-9 10'} fill="none"
            stroke={tipo === 'som' ? '#3f7fd9' : '#d93a2b'} strokeWidth="2.6" />
        </g>
      ) : <Pessoa cor={tipo === 'sair' ? '#b9b9b9' : VERDE} x={tipo === 'grupo' ? 0 : -2} />}
      {tipo === 'perfil' && (
        <g stroke="#333" strokeWidth="1.1" strokeLinejoin="round">
          <path d="M23 12h14v16H23z" fill="#fff" />
          <path d="M26 17h8M26 20.5h8M26 24h5" stroke="#3f7fd9" strokeWidth="1.6" />
        </g>
      )}
      {tipo === 'grupo' && <path d="M28 12h5v5h5v5h-5v5h-5v-5h-5v-5h5z" fill="#ffd633" stroke="#6b5200" strokeWidth="1.2" />}
      {tipo === 'sair' && (
        <path d="M22 19h7v-5l9 8-9 8v-5h-7z" fill="#d93a2b" stroke="#5c0f08" strokeWidth="1.2" strokeLinejoin="round" />
      )}
    </svg>
  )
}

export function Computador({ ligado = true }: { ligado?: boolean }) {
  return (
    <svg className="mm-boneco" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M2 1h11v9H2z" fill="#d4d0c8" stroke="#404040" />
      <path d="M4 3h7v5H4z" fill={ligado ? '#1030d0' : '#808080'} />
      <path d="M4 3h3v1H4z" fill="#9db8ff" />
      <path d="M1 12h13v2H1z" fill="#d4d0c8" stroke="#404040" />
      <path d="M11 12h2v1h-2z" fill={ligado ? '#3fa33f' : '#d93a2b'} />
    </svg>
  )
}
