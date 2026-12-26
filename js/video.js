// Video del turno con la cámara frontal. Vive solo en memoria: si no se guarda, se pierde.
import { isIPhone } from './device.js';
import { rotateMp4 } from './mp4.js';

const MAX_BITRATE = 12_000_000; // 1080p nítido
const MAX_BYTES = 250_000_000; // el video vive en memoria: en turnos largos baja un poco la calidad
const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
let stream = null;
let recorder = null;
let chunks = [];
let uprightTurn = 0; // grados para enderezar si la cámara grabó como si el celular estuviera vertical

const supported = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

const request = (audio) => navigator.mediaDevices.getUserMedia({
  video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
  // Sin filtros de llamada: se oyen mejor las risas y los pitidos no bajan de volumen
  audio: audio && { echoCancellation: false, noiseSuppression: false },
});

// Devuelve '' si la cámara quedó lista, o el motivo para mostrarlo.
export const openCamera = async () => {
  if (!supported()) return 'Este navegador no permite grabar video.';
  try {
    stream = await request(true).catch((error) => {
      if (error.name === 'NotAllowedError') throw error;
      return request(false); // sin micrófono disponible
    });
    return '';
  } catch (error) {
    return error.name === 'NotAllowedError'
      ? 'No hay video porque falta el permiso de cámara y micrófono. Actívalo en los ajustes del navegador y recarga la página.'
      : 'No hay video porque la cámara no está disponible. Revisa que otra app no la esté usando.';
  }
};

// seconds: duración esperada. side: qué lado del celular está arriba (1 derecho, -1 izquierdo, 0 no se sabe).
export const record = (seconds, side) => {
  if (!stream) return;
  if (recorder?.state === 'paused') { recorder.resume(); return; }
  if (recorder) return;
  try {
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: Math.round(Math.min(MAX_BITRATE, (MAX_BYTES * 8) / seconds)),
      audioBitsPerSecond: 160_000,
    });
    uprightTurn = { 1: 90, [-1]: 270 }[side] || 0;
    const parts = []; // propios de esta grabación
    chunks = parts;
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) parts.push(event.data); });
    recorder.start();
  } catch {
    recorder = null;
  }
};

export const pauseRecording = () => {
  if (recorder?.state === 'recording') recorder.pause();
};

const isPortrait = (url) => new Promise((resolve) => {
  const video = document.createElement('video');
  const finish = (value) => { clearTimeout(timer); video.removeAttribute('src'); resolve(value); };
  const timer = setTimeout(() => finish(false), 4000);
  video.addEventListener('loadedmetadata', () => finish(video.videoHeight > video.videoWidth));
  video.addEventListener('error', () => finish(false));
  Object.assign(video, { muted: true, playsInline: true, preload: 'metadata', src: url });
});

export const rotateClip = async (clip, degrees = 90) => {
  if (!clip.canRotate) return;
  const blob = await rotateMp4(clip.blob, degrees);
  if (!blob) { clip.canRotate = false; return; }
  URL.revokeObjectURL(clip.url);
  Object.assign(clip, { blob, url: URL.createObjectURL(blob) });
};

// Apaga la cámara y entrega el video grabado, o null si no hubo.
export const closeCamera = async () => {
  const turn = uprightTurn;
  const [current, parts, camera] = [recorder, chunks, stream];
  [recorder, chunks, stream] = [null, [], null];
  if (current && current.state !== 'inactive') {
    await new Promise((resolve) => {
      current.addEventListener('stop', resolve, { once: true });
      current.addEventListener('error', resolve, { once: true });
      current.stop();
    });
  }
  camera?.getTracks().forEach((track) => track.stop());
  if (!current || !parts.length) return null;
  const blob = new Blob(parts, { type: (current.mimeType || parts[0].type).split(';')[0] });
  const clip = { blob, url: URL.createObjectURL(blob), canRotate: blob.type.includes('mp4') };
  // Se jugó en horizontal: si el video salió vertical, está de lado.
  if (turn && (await isPortrait(clip.url))) await rotateClip(clip, turn);
  return clip;
};

const download = ({ url }, name) => {
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
};

// iPhone: el menú de compartir trae «Guardar video». En los demás se descarga.
// Devuelve true si se guardó o compartió.
export const saveClip = async (clip, title) => {
  const extension = clip.blob.type.includes('mp4') ? 'mp4' : 'webm';
  const name = `${title.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'charadas'}.${extension}`;
  const file = new File([clip.blob], name, { type: clip.blob.type });
  if (isIPhone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false; // cerró el menú
    }
  }
  download(clip, name);
  return true;
};
