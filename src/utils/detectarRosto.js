// Acha o rosto numa foto, no próprio navegador (MediaPipe Face Detector): a
// foto não sai do portal. O motor (~15 MB) e o modelo ficam em
// public/mediapipe e só são baixados na primeira vez que alguém ajusta uma
// fantasia; depois o navegador guarda em cache.

import { normalizarRosto } from '../config/fantasias';

const BASE = `${import.meta.env.BASE_URL}mediapipe`;
let detector = null;

function obterDetector() {
  if (!detector) {
    detector = (async () => {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const arquivos = await FilesetResolver.forVisionTasks(BASE);
      return FaceDetector.createFromOptions(arquivos, {
        baseOptions: { modelAssetPath: `${BASE}/blaze_face_short_range.tflite` },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.4,
      });
    })().catch((e) => {
      detector = null; // deixa tentar de novo na próxima
      throw e;
    });
  }
  return detector;
}

function carregar(src) {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => falha(new Error('Não deu para abrir a foto.'));
    img.src = src;
  });
}

/**
 * Enquadramento do rosto ({ fx, fy, fw, giro }, ver config/fantasias.js) ou
 * null se não achar nenhum rosto. Com mais de um, fica o maior.
 */
export async function detectarRosto(src) {
  if (!src) return null;
  const [img, det] = await Promise.all([carregar(src), obterDetector()]);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const achados = det.detect(img).detections || [];
  if (!achados.length) return null;
  const d = achados.reduce((a, b) => (b.boundingBox.width > a.boundingBox.width ? b : a));
  const { originX, originY, width, height } = d.boundingBox;

  // Pontos do modelo: 0 = olho direito, 1 = olho esquerdo (da pessoa).
  // O giro é o ângulo da linha dos olhos; cabeça de lado fica reta.
  let giro = 0;
  const [od, oe] = d.keypoints || [];
  if (od && oe) {
    giro = (Math.atan2((oe.y - od.y) * H, (oe.x - od.x) * W) * 180) / Math.PI;
    if (giro > 90) giro -= 180;
    if (giro < -90) giro += 180;
  }

  // A caixa do modelo vai das sobrancelhas ao queixo; o buraco da fantasia é
  // o rosto inteiro, então o centro sobe um pouco e a largura ganha folga.
  return normalizarRosto({
    fx: (originX + width / 2) / W,
    fy: (originY + height * 0.40) / H,
    fw: (width * 1.3) / W,
    giro,
  });
}
