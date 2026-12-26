// Lectura de inclinación. Se calcula hacia dónde apunta la gravedad a partir de beta y gamma:
// así no importan los saltos de ángulo en horizontal ni las diferencias entre iPhone y Android.
const RAD = Math.PI / 180;

export const THRESHOLDS = { alta: 32, normal: 42, baja: 54 }; // grados para que cuente
export const NEUTRAL = 22; // grados para volver a la posición de juego

// angle: 0 = pantalla vertical (en la frente), + = mira al techo, - = mira al piso.
// x / y: qué lado del celular está arriba (x domina = horizontal).
export const readTilt = (beta, gamma) => {
  const b = beta * RAD;
  const g = gamma * RAD;
  return {
    angle: Math.asin(Math.max(-1, Math.min(1, Math.cos(b) * Math.cos(g)))) / RAD,
    x: -Math.cos(b) * Math.sin(g),
    y: Math.sin(b),
  };
};

// iPhone pide permiso y solo lo acepta dentro de un toque: llamar sin await previo.
export const requestMotion = () => {
  const ask = window.DeviceOrientationEvent?.requestPermission;
  if (!ask) return Promise.resolve('granted');
  return ask.call(window.DeviceOrientationEvent).catch(() => 'denied');
};

export const listenTilt = (callback) => {
  const handler = (event) => {
    if (event.beta === null || event.gamma === null) return;
    callback(readTilt(event.beta, event.gamma));
  };
  window.addEventListener('deviceorientation', handler);
  return () => window.removeEventListener('deviceorientation', handler);
};

// ¿Llegan datos reales del sensor? En computadores o sin https no llegan.
export const hasMotion = (timeout = 1200) =>
  new Promise((resolve) => {
    let stop = () => {};
    const timer = setTimeout(() => { stop(); resolve(false); }, timeout);
    stop = listenTilt(() => { clearTimeout(timer); stop(); resolve(true); });
  });
