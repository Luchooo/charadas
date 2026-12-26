// Pantalla para ver el video del turno. Al voltear el celular ocupa la pantalla en horizontal,
// aunque el iPhone tenga la rotación bloqueada.
import { listenTilt } from './motion.js';

export const openViewer = (root, clip, { onClose, onSave, onRotate }) => {
  root.innerHTML = `
    <div class="viewer">
      <video controls playsinline autoplay preload="auto"></video>
      <div class="viewer-bar">
        <button data-view="close">Volver</button>
        <button data-view="rotate" ${clip.canRotate ? '' : 'hidden'}>Girar</button>
        <button data-view="save" class="is-main">Guardar</button>
        <span class="viewer-size"></span>
      </div>
    </div>`;
  const viewer = root.firstElementChild;
  const video = viewer.querySelector('video');
  const saveButton = viewer.querySelector('[data-view="save"]');
  let side = 0; // 0 vertical; 1 o -1: qué lado del celular está arriba

  const load = () => { video.src = clip.url; };

  const layout = () => {
    const wide = window.innerWidth > window.innerHeight;
    const turned = !wide && side !== 0;
    viewer.classList.toggle('is-wide', wide || turned);
    viewer.classList.toggle('is-turned', turned);
    viewer.style.width = turned ? `${window.innerHeight}px` : '';
    viewer.style.height = turned ? `${window.innerWidth}px` : '';
    viewer.style.transform = turned ? `translate(-50%, -50%) rotate(${side * 90}deg)` : '';
  };

  const stopTilt = listenTilt(({ x, y }) => {
    if (Math.hypot(x, y) < 0.5) return; // acostado: se queda como está
    const next = Math.abs(x) > Math.abs(y) * 1.4 ? Math.sign(x) : Math.abs(y) > Math.abs(x) * 1.4 ? 0 : side;
    if (next === side) return;
    side = next;
    setTimeout(layout, 350); // da tiempo a que gire la página si la rotación está libre
  });

  const close = () => {
    stopTilt();
    window.removeEventListener('resize', layout);
    video.pause();
    video.removeAttribute('src');
    video.load();
    root.innerHTML = '';
    onClose();
  };

  const actions = {
    close,
    rotate: async (button) => {
      button.disabled = true;
      await onRotate();
      button.disabled = false;
      saveButton.textContent = 'Guardar';
      load();
    },
    save: async () => {
      if (await onSave()) saveButton.textContent = 'Guardado';
    },
  };

  video.addEventListener('loadedmetadata', () => {
    viewer.querySelector('.viewer-size').textContent = `${video.videoWidth} × ${video.videoHeight}`;
  });
  viewer.addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (button) actions[button.dataset.view](button);
  });
  window.addEventListener('resize', layout);
  load();
  layout();
};
