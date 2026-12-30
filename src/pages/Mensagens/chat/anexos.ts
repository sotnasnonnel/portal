export const LIMITE = 20 * 1024 * 1024

// A extensão decide o tipo: o navegador nem sempre sabe (dwg, por exemplo) e não é confiável.
const TIPOS: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip', dwg: 'application/octet-stream',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
export const ACEITOS = Object.keys(TIPOS).map((e) => `.${e}`).join(',')
export const extensao = (nome: string) => nome.split('.').pop()!.toLowerCase()
export const tipoDe = (nome: string) => (Object.hasOwn(TIPOS, extensao(nome)) ? TIPOS[extensao(nome)] : null)

export const tamanhoLegivel = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`

/** Foto de celular tem 5 MB ou mais: reduz antes de enviar. Também tira a localização gravada na foto. */
export async function reduzirFoto(arquivo: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(tipoDe(arquivo.name) ?? '')) return arquivo
  try {
    const foto = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
    const escala = Math.min(1, 1600 / Math.max(foto.width, foto.height))
    const tela = document.createElement('canvas')
    tela.width = Math.round(foto.width * escala)
    tela.height = Math.round(foto.height * escala)
    const c = tela.getContext('2d')!
    c.fillStyle = '#fff'
    c.fillRect(0, 0, tela.width, tela.height)
    c.drawImage(foto, 0, 0, tela.width, tela.height)
    foto.close()
    const jpg = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/jpeg', 0.85))
    return jpg ? new File([jpg], arquivo.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : arquivo
  } catch {
    return arquivo
  }
}
