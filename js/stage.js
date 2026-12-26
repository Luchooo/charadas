// Pantalla de juego: orientar -> cuenta regresiva -> palabras -> tiempo.
import { listenTilt, NEUTRAL, THRESHOLDS } from './motion.js';
import { play } from './device.js';

const TICK = 100;
const HOLD_LANDSCAPE = 700; // ms en horizontal antes de arrancar la cuenta
const LOSE_LANDSCAPE = 500; // ms fuera de horizontal para volver a pedirla
const FLASH = 500; // ms mínimos de "Correcta" / "Paso"

const viewportLandscape = () => window.innerWidth > window.innerHeight;

const fitText = (el, box) => {
  let low = 24;
  let high = 320;
  while (high - low > 2) {
    const size = (low + high) / 2;
    el.style.fontSize = `${size}px`;
    if (el.scrollWidth <= box.clientWidth && el.offsetHeight <= box.clientHeight) low = size;
    else high = size;
  }
  el.style.fontSize = `${low}px`;
};

/**
 * @param root      elemento donde se dibuja
 * @param options   { countdown, remaining, sensitivity, sound, tilt, currentWord, recording }
 * @param callbacks { drawWord(), onAnswer(word, ok), onRemaining(seconds), onFinish(), onPause(), onMode(mode, side) }
 */
export const startStage = (root, options, callbacks) => {
  const { tilt, sound } = options;
  const threshold = THRESHOLDS[options.sensitivity] || THRESHOLDS.normal;

  root.innerHTML = `
    <div class="stage" data-mode="orient">
      <div class="stage-orient">
        <div class="turn-phone" aria-hidden="true"></div>
        <p class="stage-title">Gira el celular</p>
        <p class="stage-text">Ponlo horizontal y empieza la cuenta</p>
        <button class="stage-link" data-stage="force" hidden>Mi pantalla no gira</button>
      </div>
      <div class="stage-count" aria-live="assertive">
        <p class="stage-text">${tilt ? 'Celular en la frente, pantalla hacia los demás' : 'Muéstrale la pantalla a los demás'}</p>
        <p class="stage-number"></p>
      </div>
      <div class="stage-play">
        <p class="stage-clock"></p>
        <div class="stage-box"><p class="stage-word"></p></div>
        <div class="stage-touch" ${tilt ? 'hidden' : ''}>
          <button data-stage="pass">Paso</button>
          <button data-stage="ok">Correcta</button>
        </div>
      </div>
      <div class="stage-flash" aria-live="polite"><p></p></div>
      ${options.recording ? '<p class="stage-rec">Grabando</p>' : ''}
      <button class="stage-exit" data-stage="pause">Pausar</button>
    </div>`;

  const stage = root.firstElementChild;
  const find = (selector) => stage.querySelector(selector);
  const wordEl = find('.stage-word');
  const boxEl = find('.stage-box');
  const clockEl = find('.stage-clock');
  const numberEl = find('.stage-number');
  const flashEl = find('.stage-flash p');

  let mode = 'orient';
  let modeAt = performance.now();
  let landscape = tilt ? false : viewportLandscape();
  let landscapeAt = performance.now(); // último cambio de orientación
  let side = 1; // hacia qué lado girar si el iPhone tiene la rotación bloqueada
  let forced = false;
  let angle = 0;
  let overCount = 0;
  let armed = false; // solo cuenta una inclinación si antes volvió al centro
  let word = null;
  let savedWord = options.currentWord; // la que quedó en pantalla si se retoma un turno
  let shown = null; // último número mostrado
  let remaining = options.remaining;
  let deadline = 0;
  let closed = false;

  const setMode = (next) => {
    mode = next;
    modeAt = performance.now();
    shown = null;
    stage.dataset.mode = next;
    callbacks.onMode(next, tilt ? side : 0);
  };

  const setLandscape = (value) => {
    if (value === landscape) return;
    landscape = value;
    landscapeAt = performance.now();
  };

  // Con la rotación bloqueada la página sigue vertical: se gira el contenido por CSS.
  const layout = () => {
    const playing = mode !== 'orient';
    const steady = performance.now() - landscapeAt > LOSE_LANDSCAPE;
    const rotate = !viewportLandscape() && (forced || playing || (landscape && steady));
    const key = `${rotate}|${side}|${window.innerWidth}|${window.innerHeight}`;
    if (stage.dataset.layout === key) return;
    stage.dataset.layout = key;
    stage.style.width = rotate ? `${window.innerHeight}px` : '';
    stage.style.height = rotate ? `${window.innerWidth}px` : '';
    stage.style.transform = rotate ? `translate(-50%, -50%) rotate(${side * 90}deg)` : '';
    stage.classList.toggle('is-rotated', rotate);
    if (word) fitText(wordEl, boxEl);
  };

  const showWord = (next) => {
    word = next;
    setMode('play');
    wordEl.textContent = word;
    fitText(wordEl, boxEl);
  };

  const answer = (ok) => {
    if (mode !== 'play') return;
    armed = false;
    overCount = 0;
    callbacks.onAnswer(word, ok);
    word = null;
    flashEl.textContent = ok ? '¡Correcta!' : 'Paso';
    stage.dataset.result = ok ? 'ok' : 'pass';
    setMode('flash');
    play(ok ? 'ok' : 'pass', sound);
  };

  const onTilt = (reading) => {
    angle = reading.angle;
    const x = Math.abs(reading.x);
    const y = Math.abs(reading.y);
    // Acostado sobre una mesa no se sabe la orientación: se conserva la última.
    if (Math.hypot(x, y) > 0.35) {
      if (x > y * 1.2) {
        setLandscape(true);
        if (mode === 'orient') side = reading.x > 0 ? 1 : -1;
      } else if (y > x * 1.2 && y > 0.6) setLandscape(false); // vertical claro, no una inclinación para responder
    }
    if (mode !== 'play') return;
    if (Math.abs(angle) < NEUTRAL) armed = true;
    overCount = armed && Math.abs(angle) > threshold ? overCount + 1 : 0;
    if (overCount >= 2) answer(angle < 0);
  };

  const close = () => {
    if (closed) return false;
    closed = true;
    clearInterval(timer);
    stopTilt();
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('keydown', onKey);
    root.innerHTML = '';
    return true;
  };

  const pause = () => {
    if (mode === 'over') return;
    callbacks.onRemaining(Math.max(1, Math.ceil(remaining)));
    if (close()) callbacks.onPause();
  };

  const onHidden = () => { if (document.hidden) pause(); };

  const onKey = (event) => {
    if (event.key === 'ArrowDown') answer(true);
    if (event.key === 'ArrowUp') answer(false);
    if (event.key === 'Escape') pause();
  };

  const tickClock = (now) => {
    remaining = Math.max(0, (deadline - now) / 1000);
    const seconds = Math.ceil(remaining);
    if (seconds === shown) return;
    clockEl.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    stage.classList.toggle('is-ending', seconds <= 5);
    if (shown !== null && seconds > 0 && seconds <= 5) play('ending', sound);
    shown = seconds;
    if (seconds > 0) callbacks.onRemaining(seconds);
  };

  // En pleno juego, poner el celular vertical detiene el tiempo hasta volver a horizontal.
  const pausedByPortrait = (now) => {
    if (forced || landscape || now - landscapeAt <= LOSE_LANDSCAPE) return false;
    remaining = Math.min(options.remaining, remaining + (now - landscapeAt) / 1000); // devuelve lo que tardó en notarse
    const seconds = Math.ceil(remaining);
    callbacks.onRemaining(seconds);
    find('.stage-title').textContent = 'Juego en pausa';
    find('.stage-orient .stage-text').textContent = `Ponlo horizontal para seguir. ${seconds === 1 ? 'Queda 1 segundo' : `Quedan ${seconds} segundos`}`;
    setMode('orient');
    return true;
  };

  const steps = {
    orient: (now) => {
      if ((forced || landscape) && now - Math.max(landscapeAt, modeAt) > HOLD_LANDSCAPE) setMode('count');
    },
    count: (now) => {
      if (!forced && !landscape && now - landscapeAt > LOSE_LANDSCAPE) { setMode('orient'); return; }
      const left = Math.ceil(options.countdown - (now - modeAt) / 1000);
      if (left <= 0) {
        play('go', sound);
        deadline = now + remaining * 1000;
        armed = Math.abs(angle) < NEUTRAL;
        const next = word || savedWord || callbacks.drawWord();
        savedWord = null;
        showWord(next);
        return;
      }
      if (left !== shown) {
        shown = left;
        numberEl.textContent = left;
        play('tick', sound);
      }
    },
    play: (now) => { if (!pausedByPortrait(now)) tickClock(now); },
    flash: (now) => {
      if (pausedByPortrait(now)) return;
      tickClock(now);
      const ready = !tilt || Math.abs(angle) < NEUTRAL;
      if (remaining > 0 && ready && now - modeAt > FLASH) {
        armed = true;
        showWord(callbacks.drawWord());
      }
    },
    over: (now) => {
      if (now - modeAt > 1600 && close()) callbacks.onFinish();
    },
  };

  const tick = () => {
    const now = performance.now();
    if (!tilt) setLandscape(viewportLandscape());
    layout();
    steps[mode](now);
    if ((mode === 'play' || mode === 'flash') && remaining <= 0) {
      // La palabra que quedó en pantalla se registra como no adivinada (se puede corregir).
      if (word) callbacks.onAnswer(word, false);
      word = null;
      flashEl.textContent = '¡Tiempo!';
      stage.dataset.result = 'end';
      setMode('over');
      play('end', sound);
    }
  };

  stage.addEventListener('click', (event) => {
    const action = event.target.closest('[data-stage]')?.dataset.stage;
    if (action === 'pause') pause();
    if (action === 'ok') answer(true);
    if (action === 'pass') answer(false);
    if (action === 'force') forced = true;
  });

  find('[data-stage="force"]').hidden = tilt;
  const stopTilt = tilt ? listenTilt(onTilt) : () => {};
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('keydown', onKey);
  const timer = setInterval(tick, TICK);
  tick();
};
