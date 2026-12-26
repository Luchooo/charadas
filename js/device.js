// Pantalla completa, pantalla encendida, sonido y vibración. Todo es opcional según el navegador.
let wakeLock = null;
let audio = null;

// En iPhone ningún navegador permite pantalla completa a una página: solo la app agregada al inicio.
export const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
export const isInstalled = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
export const canVibrate = !isIPhone && typeof navigator.vibrate === 'function';

const isFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const isLandscape = () => Boolean(screen.orientation?.type?.startsWith('landscape'));

const requestFullscreen = () => {
  const el = document.documentElement;
  const request = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!request) return Promise.reject(new Error('Sin pantalla completa'));
  return isFullscreen() ? Promise.resolve() : Promise.resolve(request.call(el, { navigationUI: 'hide' }));
};

// Durante el turno: pantalla completa y horizontal fija.
export const enterFullscreen = () => {
  requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
};

// Al terminar el turno se suelta la orientación; si el celular queda vertical, se sale.
export const releaseFullscreen = () => {
  try { screen.orientation?.unlock?.(); } catch { /* no soportado */ }
  setTimeout(() => { if (!isLandscape()) exitFullscreen(); }, 500);
};

// Android: horizontal entra a pantalla completa y vertical sale.
export const followOrientation = () => {
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  screen.orientation?.addEventListener?.('change', () => {
    if (isLandscape()) requestFullscreen().catch(() => {});
    else exitFullscreen();
  });
};

const exitFullscreen = () => {
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit && isFullscreen()) {
    Promise.resolve(exit.call(document)).catch(() => {});
  }
};

export const keepAwake = async () => {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
};

export const allowSleep = () => {
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
};

// Se llama dentro de un toque para que iPhone permita el sonido.
export const unlockAudio = () => {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  audio = audio || new Context();
  if (audio.state !== 'running') audio.resume().catch(() => {});
};

const tone = (frequency, start, length, volume = 0.25) => {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const at = audio.currentTime + start;
  osc.type = 'triangle';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + length);
};

const SOUNDS = {
  tick: [[660, 0, 0.12]],
  ending: [[880, 0, 0.12]],
  go: [[990, 0, 0.35]],
  ok: [[660, 0, 0.12], [990, 0.1, 0.25]],
  pass: [[330, 0, 0.12], [220, 0.1, 0.25]],
  end: [[520, 0, 0.2], [520, 0.22, 0.2], [390, 0.44, 0.6]],
};
// Milisegundos: vibra, pausa, vibra... Safari en iPhone no permite vibrar desde una página.
const VIBRATION = {
  tick: 120, // cada número de la cuenta regresiva
  go: 350, // aparece la primera palabra
  ending: [90, 70, 90], // cada uno de los últimos 5 segundos
  end: 800,
  ok: 80,
  pass: [40, 60, 40],
};

const vibrate = (name) => {
  if (canVibrate && VIBRATION[name]) navigator.vibrate(VIBRATION[name]);
};

export const testVibration = () => navigator.vibrate(VIBRATION.end);

export const play = (name, enabled) => {
  vibrate(name);
  if (enabled && audio?.state === 'running') SOUNDS[name].forEach((args) => tone(...args));
};
