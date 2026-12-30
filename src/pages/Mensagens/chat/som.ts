let audio: AudioContext | null = null

/** O navegador só libera som a partir de um toque ou clique: o primeiro toque na tela prepara. */
export async function prepararSom() {
  audio ??= new AudioContext()
  if (audio.state !== 'running') await audio.resume()
}

export const somLigado = () => localStorage.getItem('msg-som') !== 'nao'
export const ligarSom = (sim: boolean) => localStorage.setItem('msg-som', sim ? 'sim' : 'nao')

type Nota = [frequencia: number, quando: number]
function tocar(notas: Nota[], duracao: number, forca = 1) {
  if (!audio || audio.state !== 'running' || !somLigado()) return
  for (const [freq, quando] of notas) {
    for (const [multiplo, volume] of [[1, 0.16], [2, 0.05], [3, 0.02]]) {
      const inicio = audio.currentTime + 0.03 + quando
      const som = audio.createOscillator()
      const ganho = audio.createGain()
      som.frequency.value = freq * multiplo
      ganho.gain.setValueAtTime(0, inicio)
      ganho.gain.linearRampToValueAtTime(volume * forca, inicio + 0.01)
      ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao)
      som.connect(ganho).connect(audio.destination)
      som.start(inicio)
      som.stop(inicio + duracao + 0.05)
    }
  }
}

// Toques próprios, compostos para o PHD Msg.
/** Com a página recarregada, só toca depois do primeiro clique. */
export const tocarEntrada = () => tocar([[523.25, 0], [783.99, 0.13], [698.46, 0.26], [1046.5, 0.42]], 1.1)

let ultimo = 0
/** Em conversa agitada, no máximo um toque a cada 1,5 s. */
export function tocarMensagem() {
  if (Date.now() - ultimo < 1500) return
  ultimo = Date.now()
  tocar([[880, 0], [1174.66, 0.09]], 0.35, 0.8)
}
export const tocarAtencao = () =>
  tocar([0, 0.09, 0.18, 0.27, 0.36, 0.45].map((q, i): Nota => [i % 2 ? 392 : 493.88, q]), 0.12, 1.4)
