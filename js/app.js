import {
  editableCategories, surprise, findCategory, turnLabel, mergeWords, oneSymbol, saveCategory, deleteCategory,
  existingIds, drawPool, mixLabel,
  originalWords, MAX_NAME,
} from './categories.js';
import {
  state, save, setNumber, LIMITS, addPlayer, activePlayers, savedPlayers, setPlaying, forgetPlayer, newGame, setCategories, startTurn, drawWord, answerWord, commitTurn, restingCount, clearShown, finishGame,
  currentPlayer, currentRound, isGameOver, ranking, countOk, winners, totals,
} from './store.js';
import { requestMotion, hasMotion } from './motion.js';
import {
  enterFullscreen, releaseFullscreen, followOrientation, keepAwake, allowSleep, unlockAudio,
  isIPhone, isInstalled, canVibrate, testVibration,
} from './device.js';
import { startStage } from './stage.js';
import { openCamera, record, pauseRecording, closeCamera, saveClip, rotateClip } from './video.js';
import { openViewer } from './viewer.js';

const app = document.getElementById('app');
const stageRoot = document.getElementById('stage');
const viewerRoot = document.getElementById('viewer');
const dialog = document.getElementById('dialog');

// Estado de la interfaz que no necesita guardarse
const ui = { screen: 'home', picked: [], notice: '', error: '', record: null, tab: 'games', starting: false, buttonsOnly: false, draft: null, editorBack: 'pick', listBack: 'settings', forgetting: false, videoNote: '', preparing: false };

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pointsText = (n) => plural(n, 'punto', 'puntos');
const joinNames = (people) => people.map((p) => esc(p.name)).join(' y ');

// ---------- Piezas ----------
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">${ICONS[name]}</svg>`;

const header = (title, back = 'home') => `
  <header class="flex items-center gap-2 pt-3 pb-5">
    <button class="icon-btn -ml-3" data-go="${back}" aria-label="Volver">${icon('back')}</button>
    <h1 class="text-2xl font-extrabold tracking-tight">${title}</h1>
  </header>`;

// Al salir del turno (giro de pantalla) el iPhone puede ignorar toques sobre un botón fijo hasta que
// la persona desplaza la página: en esas pantallas el botón va dentro del contenido.
const pageInline = (content, button) => `<main class="page page-inline">${content}<div class="mt-6">${button}</div></main>`;

const page = (content, footer = '') => `
  <main class="page">${content}</main>
  ${footer ? `<footer class="page-footer"><div class="mx-auto w-full max-w-xl">${footer}</div></footer>` : ''}`;

const stepper = (key, label, help, unit) => `
  <div class="row">
    <label for="${key}" class="min-w-0 flex-1">
      <span class="block font-semibold">${label}</span>
      <span class="block text-sm text-muted">${help}</span>
    </label>
    <div class="flex items-center gap-1">
      <button class="step-btn" data-step="${key}" data-dir="-1" aria-label="Bajar ${label.toLowerCase()}">−</button>
      <div class="w-14 text-center">
        <input id="${key}" class="number" type="number" inputmode="numeric" data-number="${key}"
          min="${LIMITS[key].min}" max="${LIMITS[key].max}" value="${state.settings[key]}">
        ${unit ? `<span class="block text-xs text-muted">${unit}</span>` : ''}
      </div>
      <button class="step-btn" data-step="${key}" data-dir="1" aria-label="Subir ${label.toLowerCase()}">+</button>
    </div>
  </div>`;

const choice = (key, label, help, options) => `
  <fieldset class="row flex-col items-stretch">
    <legend class="sr-only">${label}</legend>
    <div>
      <span class="block font-semibold">${label}</span>
      <span class="block text-sm text-muted">${help}</span>
    </div>
    <div class="segmented">
      ${options.map(([value, text]) => `
        <button data-set="${key}" data-value="${value}" aria-pressed="${String(state.settings[key]) === value}">${text}</button>`).join('')}
    </div>
  </fieldset>`;

const wordChips = (words) => {
  const chip = ({ w, ok, e }) => `<li class="${ok ? 'chip-ok' : 'chip-no'}">${e ? `${esc(e)} ` : ''}${esc(w)}</li>`;
  return words.length
    ? `<ul class="mt-2 flex flex-wrap gap-1.5">${[...words].sort((a, b) => b.ok - a.ok).map(chip).join('')}</ul>`
    : '<p class="mt-1 text-sm text-muted">Sin palabras en este turno</p>';
};

const turnDetail = (record, player) => record.turns.filter((t) => t.playerId === player.id).map((t) => {
  const category = turnLabel(t);
  return `<div class="mt-3">
      <p class="text-sm font-semibold">${esc(category.emoji)} ${esc(category.name)}, ${countOk(t.words)} de ${t.words.length}</p>
      ${wordChips(t.words)}
    </div>`;
}).join('');

const playerDetails = (record) => record.players.map((p) => `
  <details class="border-t border-line py-3">
    <summary class="flex cursor-pointer items-center gap-3">
      <span class="w-7 font-bold text-muted">${p.place}.º</span>
      <span class="min-w-0 flex-1 truncate font-semibold">${esc(p.name)}</span>
      <span class="font-semibold tabular-nums">${pointsText(p.points)}</span>
      <span class="chevron" aria-hidden="true"></span>
    </summary>
    ${turnDetail(record, p) || '<p class="mt-2 text-sm text-muted">No alcanzó a jugar</p>'}
  </details>`).join('');

// Ningún navegador informa si el celular está en silencio o sin vibración: se avisa siempre y se ofrece probar.
const vibrationHint = () => (canVibrate
  ? `<div class="flex items-center gap-3">
      <p class="min-w-0 flex-1 text-sm"><b class="block text-base">Revisa el modo silencio</b>
      En silencio o con la vibración apagada, puede que el celular no vibre. Si al probar no lo sientes, actívala en Sonido y vibración.</p>
      <button class="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white" data-action="vibrate">Probar</button>
    </div>`
  : `<p class="text-sm"><b class="block text-base">${isIPhone ? 'Quita el modo silencio' : 'Aquí la señal es el sonido'}</b>
      ${isIPhone ? 'El iPhone no deja vibrar a las páginas web, y en silencio tampoco se oyen los pitidos. Sube también el volumen.' : 'Este navegador no permite vibrar. Sube el volumen para oír la cuenta.'}</p>`);

const needsInstall = () => isIPhone && !isInstalled();

// ---------- Pantallas ----------
const homeScreen = () => `
  <main class="home">
    <div class="home-demo" aria-hidden="true">
      <div class="demo-phone"><span class="demo-word">Chigüiro</span><span class="demo-ok">¡Correcta!</span><span class="demo-pass">Paso</span></div>
    </div>
    <div class="home-panel">
      <h1 class="text-6xl font-extrabold tracking-tighter short:text-5xl">Charadas</h1>
      <p class="mt-2 max-w-xs text-lg leading-snug">Celular en la frente. Baja si adivinas, sube para pasar.</p>
      <div class="mt-7 grid gap-3">
        ${state.game ? `<button class="btn btn-primary" data-action="resume">Continuar partida</button>
          <button class="btn btn-quiet" data-action="new">Partida nueva</button>`
    : '<button class="btn btn-primary" data-action="new">Jugar</button>'}
        <div class="grid grid-cols-2 gap-3">
          <button class="btn btn-quiet" data-go="history">Historial</button>
          <button class="btn btn-quiet" data-go="settings">Ajustes</button>
        </div>
        ${needsInstall() ? '<button class="min-h-11 font-semibold underline underline-offset-4" data-action="install-help">Jugar en pantalla completa</button>' : ''}
      </div>
    </div>
  </main>`;

const playersScreen = () => {
  const playing = activePlayers();
  const saved = savedPlayers();
  const count = playing.length;
  const rows = playing.map((p) => `
    <li class="flex items-center border-t border-line first:border-0">
      <span class="min-w-0 flex-1 truncate py-3 text-lg font-semibold">${esc(p.name)}</span>
      <button class="icon-btn -mr-3 text-muted" data-bench="${p.id}" aria-label="Sacar a ${esc(p.name)} de esta partida">${icon('close')}</button>
    </li>`).join('');
  const savedList = saved.length ? `
    <div class="mt-5 mb-2 flex items-center justify-between">
      <h2 class="text-lg font-bold">Nombres guardados</h2>
      <button class="-mr-2 min-h-11 px-2 font-semibold text-brand" data-action="toggle-forget">${ui.forgetting ? 'Listo' : 'Borrar'}</button>
    </div>
    <ul class="flex flex-wrap gap-2">
      ${saved.map((p) => `<li class="max-w-full"><button class="word ${ui.forgetting ? 'is-danger' : ''}" ${ui.forgetting ? 'data-forget' : 'data-join'}="${p.id}"
        aria-label="${ui.forgetting ? 'Borrar' : 'Agregar'} ${esc(p.name)}"><span class="truncate">${esc(p.name)}</span>${icon(ui.forgetting ? 'close' : 'plus')}</button></li>`).join('')}
    </ul>` : '';
  return page(`
    ${header('¿Quiénes juegan?')}
    <form id="add-player" class="flex gap-2">
      <label class="sr-only" for="name">Nombre del jugador</label>
      <input id="name" class="field" placeholder="Nombre" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done">
      <button class="btn btn-accent w-auto px-5">Agregar</button>
    </form>
    <p class="min-h-6 pt-1 text-sm font-medium text-pass" role="status">${esc(ui.error)}</p>
    ${rows ? `<ul class="card mt-2 py-1">${rows}</ul>` : `<p class="mt-2 text-muted">${saved.length ? 'Toca un nombre guardado o escribe uno nuevo.' : 'Escribe cada nombre una sola vez: queda guardado para las próximas partidas.'}</p>`}
    ${savedList}
    <div class="card mt-4">${stepper('rounds', 'Rondas', 'Turnos que juega cada persona', '')}</div>`,
  `<button class="btn btn-primary" data-action="create" ${count < 2 ? 'disabled' : ''}>
      ${count < 2 ? 'Agrega al menos 2 jugadores' : `Empezar con ${count} jugadores`}</button>`);
};

const settingsScreen = () => page(`
  ${header('Ajustes')}
  <div class="card">
    ${stepper('duration', 'Tiempo por turno', 'Para adivinar palabras', 'segundos')}
    ${stepper('countdown', 'Cuenta regresiva', 'Antes de la primera palabra', 'segundos')}
    ${stepper('rounds', 'Rondas', 'Turnos por persona, desde la próxima partida', '')}
    ${stepper('repeatAfter', 'Descanso de palabras', 'Turnos antes de que una palabra pueda repetirse, aunque cambien de partida', 'turnos')}
    <div class="row items-center justify-between">
      <p class="text-sm text-muted">${plural(restingCount(), 'palabra en descanso', 'palabras en descanso')}</p>
      <button class="-mr-2 min-h-11 px-2 font-semibold text-brand disabled:text-muted" data-action="clear-shown" ${restingCount() ? '' : 'disabled'}>Limpiar ahora</button>
    </div>
  </div>
  <div class="card mt-4">
    ${choice('control', 'Cómo se responde', 'Usa botones si tu celular no detecta la inclinación', [['tilt', 'Inclinando'], ['touch', 'Con botones']])}
    ${choice('sensitivity', 'Sensibilidad', 'Con la alta basta inclinar un poco', [['baja', 'Baja'], ['normal', 'Normal'], ['alta', 'Alta']])}
    ${choice('video', 'Video del turno', 'La cámara frontal graba a quienes dan las pistas', [['true', 'Grabar'], ['false', 'No grabar']])}
    ${choice('sound', 'Sonido', 'En modo silencio puede que no se oiga', [['true', 'Encendido'], ['false', 'Apagado']])}
    <div class="row flex-col">${vibrationHint()}</div>
  </div>
  <button class="btn btn-quiet mt-4" data-action="edit-categories">Categorías y palabras</button>
  ${needsInstall() ? '<button class="btn btn-quiet mt-4" data-action="install-help">Jugar en pantalla completa</button>' : ''}`);

const categoryTile = (c) => `
  <button class="category" data-category="${c.id}" aria-pressed="${ui.picked.includes(c.id)}">
    <span class="flex w-full items-start justify-between"><span class="text-3xl">${esc(c.emoji)}</span><span class="tick">${icon('check')}</span></span><span class="max-w-full leading-tight font-semibold break-words">${esc(c.name)}</span>
  </button>`;

const categoriesScreen = () => page(`
  ${header('Categorías', ui.listBack)}
  <ul class="card py-1">
    ${editableCategories().map((c) => `
      <li class="border-t border-line first:border-0">
        <button class="flex w-full items-center gap-3 py-3 text-left" data-edit="${c.id}">
          <span class="w-9 text-2xl">${esc(c.emoji)}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-lg font-semibold">${esc(c.name)}</span>
            <span class="block text-sm text-muted">${plural(c.words.length, 'palabra', 'palabras')}${c.builtin ? (c.edited ? ', con cambios' : '') : ', creada aquí'}</span>
          </span>
          <span class="font-semibold text-brand">Editar</span>
        </button>
      </li>`).join('')}
  </ul>`,
'<button class="btn btn-primary" data-action="new-category">Nueva categoría</button>');

const EMOJIS = [...'⭐🎉👪🏡🎂🍔🍻🚗✈️🏖️🎮📚🧸👑👻🤖🐶🌵🌮⚡🔥💃🎁😂'.matchAll(/\p{Extended_Pictographic}\uFE0F?/gu)].map(([e]) => e);

const editorScreen = () => {
  const { draft } = ui;
  const identity = draft.builtin ? '' : `
    <div class="flex gap-2">
      <div class="w-20 shrink-0">
        <label class="mb-1 block font-semibold" for="cat-emoji">Ícono</label>
        <input id="cat-emoji" class="field px-0 text-center text-2xl" data-draft="emoji" autocomplete="off" value="${esc(draft.emoji)}">
      </div>
      <div class="min-w-0 flex-1">
        <label class="mb-1 block font-semibold" for="cat-name">Título</label>
        <input id="cat-name" class="field" data-draft="name" maxlength="${MAX_NAME}" autocomplete="off" placeholder="Cosas de la familia" value="${esc(draft.name)}">
      </div>
    </div>
    <div class="emoji-row" role="group" aria-label="Íconos sugeridos">
      ${EMOJIS.map((e) => `<button data-emoji="${e}" aria-pressed="${e === draft.emoji}">${e}</button>`).join('')}
    </div>`;
  const danger = draft.builtin
    ? (draft.canRestore ? '<button class="mt-6 w-full p-3 font-semibold text-brand" data-action="restore-words">Volver a las palabras originales</button>' : '')
    : (draft.id ? '<button class="mt-6 w-full p-3 font-semibold text-pass" data-action="delete-category">Borrar categoría</button>' : '');
  return page(`
    <header class="flex items-center gap-2 pt-3 pb-5">
      <button class="icon-btn -ml-3" data-action="leave-editor" aria-label="Volver">${icon('back')}</button>
      <h1 class="min-w-0 truncate text-2xl font-extrabold tracking-tight">${draft.builtin ? `${esc(draft.emoji)} ${esc(draft.name)}` : draft.id ? 'Editar categoría' : 'Nueva categoría'}</h1>
    </header>
    ${identity}
    <form id="add-words" class="${draft.builtin ? '' : 'mt-5'}">
      <label class="mb-1 block font-semibold" for="cat-words">Agregar palabras</label>
      <textarea id="cat-words" class="field py-3 leading-snug" rows="3" data-draft="pending" aria-describedby="words-help"
        placeholder="Abuela, Paseo de olla, El primo Juan">${esc(draft.pending)}</textarea>
      <p id="words-help" class="mt-1 text-sm text-muted">Una sola o varias separadas por comas, sin límite.</p>
      <button class="btn btn-accent mt-3">Agregar</button>
    </form>
    <div class="flex min-h-11 items-center justify-between gap-3 pt-2" role="status">
      <span class="text-sm font-medium ${ui.error ? 'text-pass' : ''}">${esc(ui.error || draft.message)}</span>
      ${draft.removed && !ui.error ? '<button class="min-h-11 px-2 font-semibold text-brand" data-action="undo-word">Deshacer</button>' : ''}
    </div>
    <h2 class="mt-2 mb-3 text-lg font-bold">${plural(draft.words.length, 'palabra', 'palabras')}</h2>
    ${draft.words.length
    ? `<ul class="flex flex-wrap gap-2">${draft.words.map((w, i) => `
        <li class="max-w-full"><button class="word" data-word="${i}" aria-label="Quitar ${esc(w)}"><span class="truncate">${esc(w)}</span>${icon('close')}</button></li>`).join('')}</ul>`
    : '<p class="text-muted">Con 25 o más es difícil que se repitan en un mismo turno.</p>'}
    ${danger}`,
  '<button class="btn btn-primary" data-action="save-category">Guardar categoría</button>');
};

const pickLabel = () => {
  const count = ui.picked.length;
  return count ? `Jugar con ${plural(count, 'categoría', 'categorías')}` : 'Elige al menos una categoría';
};

const pickScreen = () => page(`
  ${header('Categorías', state.game.categories.length ? 'turn' : 'players')}
  <p class="-mt-2 text-muted">Elige una o varias. Se mezclan y quedan para toda la partida.</p>
  <div class="mt-2 mb-1 flex justify-end">
    <button class="-mr-2 min-h-11 px-2 font-semibold text-brand" data-action="edit-categories">Editar palabras</button>
  </div>
  <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
    ${categoryTile(surprise())}
    <button class="category category-new" data-action="new-category">
      ${icon('plus')}<span class="leading-tight font-semibold">Nueva categoría</span>
    </button>
    ${editableCategories().map(categoryTile).join('')}
  </div>`,
`<button class="btn btn-primary" data-action="use-categories" ${ui.picked.length ? '' : 'disabled'}>${pickLabel()}</button>`);

const turnScreen = () => {
  const { game } = state;
  const { turn } = game;
  const player = currentPlayer(game);
  const chosen = game.categories.map(findCategory);
  const paused = turn
    ? `<p class="notice">Turno en pausa. Quedan ${turn.remaining} segundos y van ${plural(countOk(turn.words), 'palabra', 'palabras')}.</p>` : '';
  return pageInline(`
    <header class="flex items-center justify-between pt-3">
      <p class="font-semibold text-muted">Ronda ${currentRound(game)} de ${game.rounds}</p>
      <button class="-mr-2 p-2 font-semibold text-brand" data-action="leave">Salir</button>
    </header>
    <h1 class="mt-1 text-4xl font-extrabold tracking-tight break-words">Turno de ${esc(player.name)}</h1>
    ${paused}
    ${ui.notice ? `<p class="notice" role="status">${esc(ui.notice)}</p>` : ''}
    <div class="card mt-5 py-4">
      <div class="flex min-h-11 items-center justify-between">
        <h2 class="font-bold">${chosen.length === 1 ? 'Categoría' : 'Categorías'}</h2>
        ${turn ? '' : '<button class="-mr-2 min-h-11 px-2 font-semibold text-brand" data-action="change-categories">Cambiar</button>'}
      </div>
      <ul class="mt-1 flex flex-wrap gap-2">
        ${chosen.map((c) => `<li class="rounded-full bg-mist px-3 py-1.5 font-medium">${esc(c.emoji)} ${esc(c.name)}</li>`).join('')}
      </ul>
    </div>
    <h2 class="mt-6 font-bold">Marcador</h2>
    <ul class="mt-2 flex flex-wrap gap-2">
      ${ranking(game).map((p) => `<li class="score">${esc(p.name)} <b class="tabular-nums">${p.points}</b></li>`).join('')}
    </ul>
    ${game.turns.length || turn ? '' : `<div class="notice mt-6">${vibrationHint()}</div>`}`,
  `<button class="btn btn-primary" data-action="play" ${ui.starting ? 'disabled' : ''}>${turn ? 'Continuar turno' : 'Comenzar'}</button>`);
};

const reviewScreen = () => {
  const { turn, players } = state.game;
  const player = players.find((p) => p.id === turn.playerId);
  const category = turnLabel(turn);
  return pageInline(`
    <p class="pt-5 font-semibold text-muted">${esc(category.emoji)} ${esc(category.name)}</p>
    <h1 class="mt-1 text-4xl font-extrabold tracking-tight break-words">${esc(player.name)}: ${pointsText(countOk(turn.words))}</h1>
    <p class="mt-2 text-muted">${turn.words.length ? '¿Alguna quedó mal? Tócala para cambiarla.' : 'No salieron palabras en este turno.'}</p>
    <ul class="mt-5 grid gap-2">
      ${turn.words.map(({ w, ok, e }, i) => `
        <li><button class="review ${ok ? 'is-ok' : ''}" data-fix="${i}" aria-pressed="${ok}">
          <span class="mark">${icon(ok ? 'check' : 'close')}</span>
          <span class="min-w-0 flex-1 text-lg font-semibold">${esc(w)} <span class="text-base">${esc(e || '')}</span></span>
          <span class="text-sm">${ok ? 'Adivinada' : 'No adivinada'}</span>
        </button></li>`).join('')}
    </ul>
    <div id="clips"></div>`,
  '<button class="btn btn-primary" data-action="commit">Guardar turno</button>');
};

const resultScreen = () => {
  const { record } = ui;
  const top = record.players.slice(0, 3);
  const won = winners(record);
  const wonBy = won.length === 1 ? [...new Set(record.turns
    .filter((t) => t.playerId === won[0].id && countOk(t.words) > 0)
    .map((t) => esc(turnLabel(t).name)))] : [];
  const title = !won.length ? 'Nadie sumó puntos' : won.length === 1 ? `¡Ganó ${esc(won[0].name)}!` : '¡Empate!';
  const subtitle = !won.length ? 'La revancha los espera.'
    : won.length > 1 ? `${joinNames(won)} con ${pointsText(won[0].points)}` : `Con ${wonBy.join(', ')}`;
  return pageInline(`
    <div class="pt-8 text-center">
      <h1 class="text-4xl font-extrabold tracking-tight break-words">${title}</h1>
      <p class="mt-2 text-muted">${subtitle}</p>
    </div>
    <ol class="podium" aria-label="Los tres primeros">
      ${top.map((p, i) => `<li class="podium-${i + 1}" data-place="${p.place}">
        <span class="w-full truncate text-lg font-bold">${esc(p.name)}</span>
        <span class="text-sm text-muted">${pointsText(p.points)}</span>
        <span class="block-step">${p.place}</span>
      </li>`).join('')}
    </ol>
    <h2 class="mt-8 mb-2 text-lg font-bold">Palabras de cada uno</h2>
    <div class="card py-0 [&>details:first-child]:border-0">${playerDetails(record)}</div>`,
  `<div class="grid grid-cols-2 gap-3">
      <button class="btn btn-quiet" data-go="home">Inicio</button>
      <button class="btn btn-primary" data-go="players">Revancha</button>
    </div>`);
};

const dateFormat = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const historyScreen = () => {
  if (!state.history.length) {
    return page(`${header('Historial')}<p class="text-muted">Aquí aparecerán los ganadores, sus categorías y las palabras que adivinaron.</p>`,
      '<button class="btn btn-primary" data-go="players">Jugar la primera partida</button>');
  }
  const games = state.history.map((record) => {
    const won = winners(record);
    const cats = [...new Set(record.turns.filter((t) => won.some((p) => p.id === t.playerId)).map((t) => esc(turnLabel(t).emoji)))];
    return `
    <details class="card mb-3 py-0">
      <summary class="flex cursor-pointer items-center gap-3 py-4">
        <span class="min-w-0 flex-1">
          <span class="block truncate text-lg font-bold">${won.length ? joinNames(won) : 'Sin ganador'}</span>
          <span class="block text-sm text-muted">${dateFormat.format(record.endedAt)}</span>
        </span>
        <span class="text-right text-sm"><b class="block text-base">${won.length ? pointsText(won[0].points) : ''}</b>${cats.join(' ')}</span>
        <span class="chevron" aria-hidden="true"></span>
      </summary>
      ${playerDetails(record)}
    </details>`;
  }).join('');
  const people = `<ul class="card py-1">${totals().map((p) => `
    <li class="flex items-center gap-3 border-t border-line py-3 first:border-0">
      <span class="min-w-0 flex-1 truncate text-lg font-semibold">${esc(p.name)}</span>
      <span class="text-right"><b class="block">${plural(p.wins, 'victoria', 'victorias')}</b>
      <span class="text-sm text-muted">${pointsText(p.points)} en ${plural(p.games, 'partida', 'partidas')}</span></span>
    </li>`).join('')}</ul>`;
  return page(`
    ${header('Historial')}
    <div class="segmented mb-4">
      <button data-tab="games" aria-pressed="${ui.tab === 'games'}">Partidas</button>
      <button data-tab="people" aria-pressed="${ui.tab === 'people'}">Jugadores</button>
    </div>
    ${ui.tab === 'games' ? games : people}
    <button class="mt-4 w-full p-3 font-semibold text-pass" data-action="clear-history">Borrar historial</button>`);
};

const SCREENS = {
  home: homeScreen, players: playersScreen, settings: settingsScreen, turn: turnScreen,
  review: reviewScreen, result: resultScreen, history: historyScreen,
  categories: categoriesScreen, pick: pickScreen, editor: editorScreen,
};

// El video vive en un nodo aparte para no reiniciarse cuando se corrige una palabra.
const clipsNode = Object.assign(document.createElement('section'), { className: 'mt-6' });
let clips = []; // más de uno si el turno se pausó y se retomó

const renderClips = () => {
  clipsNode.innerHTML = clips.length ? `
    <div class="grid gap-2">
      ${clips.map((clip, i) => `<button class="btn btn-accent" data-clip="${i}">Ver video${clips.length > 1 ? `, parte ${i + 1}` : ''}</button>`).join('')}
    </div>
    <p class="mt-2 text-sm text-muted">${clips.every((clip) => clip.saved) ? 'Ya lo guardaste.' : 'Ábrelo para guardarlo. Si no, se pierde al pasar al siguiente turno.'}</p>`
    : ui.preparing ? '<p class="text-sm text-muted">Preparando el video…</p>' : (ui.videoNote ? `<p class="text-sm text-muted">${ui.videoNote}</p>` : '');
};

const dropClips = () => {
  clips.forEach((clip) => URL.revokeObjectURL(clip.url));
  clips = [];
  renderClips();
};

const keepClip = async () => {
  ui.preparing = state.settings.video && !ui.videoNote;
  renderClips();
  const clip = await closeCamera().catch(() => null);
  ui.preparing = false;
  if (clip) clips.push(clip);
  renderClips();
};

const render = () => {
  app.innerHTML = SCREENS[ui.screen]();
  app.querySelector('#clips')?.replaceWith(clipsNode);
  document.body.dataset.screen = ui.screen;
};

const go = (screen) => {
  Object.assign(ui, { screen, error: '', notice: '', forgetting: false });
  render();
  window.scrollTo(0, 0);
};

const installHelp = () => {
  dialog.innerHTML = `<form method="dialog">
      <h2 class="text-xl font-bold">Pantalla completa en iPhone</h2>
      <p class="mt-2 text-muted">Agrega el juego a tu pantalla de inicio y ábrelo desde ahí, sin barras del navegador.</p>
      <ol class="mt-4 list-decimal space-y-2 pl-5 font-medium">
        <li>Toca Compartir, el cuadro con la flecha hacia arriba.</li>
        <li>Elige «Agregar a inicio».</li>
        <li>Abre Charadas desde el ícono nuevo.</li>
      </ol>
      <p class="mt-4 text-sm text-muted">Ahí empieza con jugadores e historial nuevos.</p>
      <button class="btn btn-primary mt-6">Entendido</button>
    </form>`;
  dialog.showModal();
};

const confirmDialog = (title, text, ok, cancel = 'Cancelar') => new Promise((resolve) => {
  dialog.innerHTML = `<form method="dialog">
      <h2 class="text-xl font-bold">${title}</h2>
      <p class="mt-2 text-muted">${text}</p>
      <div class="mt-6 grid gap-2">
        <button class="btn btn-primary" value="ok">${ok}</button>
        <button class="btn btn-quiet" value="cancel">${cancel}</button>
      </div>
    </form>`;
  dialog.returnValue = '';
  dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  dialog.showModal();
});

// ---------- Turno ----------
// Hace por la persona el pequeño desplazamiento que obliga al iPhone a recalcular dónde están los botones.
const refreshTouch = () => {
  const y = window.scrollY;
  document.body.style.minHeight = 'calc(100vh + 2px)';
  window.scrollTo(0, y + 1);
  requestAnimationFrame(() => {
    window.scrollTo(0, y);
    document.body.style.minHeight = '';
  });
};
window.addEventListener('orientationchange', () => setTimeout(() => { if (!stageRoot.children.length && !viewerRoot.children.length) refreshTouch(); }, 400));

const leaveStage = (screen, notice = '') => {
  allowSleep();
  releaseFullscreen();
  go(screen);
  if (notice) { ui.notice = notice; render(); }
  setTimeout(refreshTouch, 100);
};

const startCamera = async () => {
  if (!state.settings.video) { ui.videoNote = ''; return false; }
  // Si ya negaron el permiso no se insiste en cada turno: se vuelve a intentar al recargar.
  if (!ui.videoNote) ui.videoNote = await openCamera();
  return !ui.videoNote;
};

const playTurn = async () => {
  if (ui.starting) return;
  // Estas tres llamadas deben salir del mismo toque, antes de cualquier await.
  const wantsTilt = state.settings.control === 'tilt' && !ui.buttonsOnly;
  const permission = wantsTilt ? requestMotion() : Promise.resolve('off');
  enterFullscreen();
  unlockAudio();
  ui.starting = true;
  render();

  const granted = (await permission) === 'granted';
  // Lo que decide es si llegan datos: algunos navegadores responden mal al permiso y aun así envían.
  const tilt = wantsTilt && (await hasMotion());

  if (wantsTilt && !tilt) {
    const reason = !window.isSecureContext
      ? 'Para usar la inclinación, abre el juego con una dirección https.'
      : !granted ? 'El permiso de movimiento está apagado. Cierra la pestaña, ábrela otra vez y toca Permitir.'
        : 'Este dispositivo no envía datos de inclinación.';
    const useButtons = await confirmDialog('Juguemos con botones', `${reason} Mientras tanto puedes responder tocando la pantalla.`, 'Jugar con botones');
    if (!useButtons) { ui.starting = false; leaveStage('turn'); return; }
    ui.buttonsOnly = true; // hasta recargar, para no preguntar en cada turno
  }

  const recording = await startCamera();
  unlockAudio(); // en iPhone, abrir el micrófono puede suspender el sonido
  ui.starting = false;

  const { game, settings } = state;
  if (!game.turn) dropClips();
  if (!game.turn) startTurn(mixLabel(game.categories));
  const { turn } = game;
  app.innerHTML = '';
  keepAwake();

  startStage(stageRoot, {
    ...settings, tilt, recording, remaining: turn.remaining, currentWord: turn.current,
  }, {
    drawWord: () => drawWord(drawPool(game.categories)),
    onAnswer: answerWord,
    onRemaining: (seconds) => { turn.remaining = seconds; save(); },
    onMode: (mode, side) => {
      if (mode === 'count') record(turn.remaining + settings.countdown + 5, side);
      if (mode === 'orient') pauseRecording();
    },
    onFinish: () => { turn.phase = 'review'; save(); keepClip(); leaveStage('review'); },
    onPause: () => { keepClip(); leaveStage('turn'); },
  });
};

// Propone las de la partida en curso o, si es nueva, las de la anterior.
const openPicker = () => {
  const { categories } = state.game;
  ui.picked = existingIds(categories.length ? categories : state.lastCategories);
  go('pick');
};

const resume = () => {
  if (isGameOver(state.game)) { endGame(); return; }
  if (!state.game.categories.length) { openPicker(); return; }
  go(state.game.turn?.phase === 'review' ? 'review' : 'turn');
};

const endGame = () => {
  ui.record = finishGame();
  go('result');
};

// ---------- Categorías ----------
const openEditor = (category) => {
  const base = category || { id: null, builtin: false, name: '', emoji: '⭐', words: [] };
  const { id, builtin = false, edited = false, name, emoji, words } = base;
  ui.editorBack = ui.screen;
  ui.draft = { id, builtin, canRestore: edited, name, emoji, words: [...words], pending: '', message: '', removed: null, dirty: false };
  go('editor');
};

const closeEditor = () => {
  ui.draft = null;
  go(ui.editorBack);
};

const addDraftWords = () => {
  const { draft } = ui;
  const { words, added, repeated } = mergeWords(draft.words, draft.pending);
  const repeatedText = repeated ? `${plural(repeated, 'ya estaba', 'ya estaban')}.` : '';
  const addedText = added ? `${plural(added, 'palabra agregada', 'palabras agregadas')}.` : '';
  Object.assign(draft, {
    words, pending: '', removed: null, dirty: draft.dirty || added > 0,
    message: [addedText, repeatedText].filter(Boolean).join(' ') || 'Escribe una palabra para agregarla.',
  });
  ui.error = '';
};

const CATEGORY_ACTIONS = {
  'edit-categories': () => { ui.listBack = ui.screen; go('categories'); },
  'new-category': () => openEditor(null),
  'leave-editor': async () => {
    const { dirty, pending } = ui.draft;
    if ((dirty || pending.trim())
      && !(await confirmDialog('¿Salir sin guardar?', 'Se pierden los cambios de esta categoría.', 'Salir sin guardar', 'Seguir editando'))) return;
    closeEditor();
  },
  'save-category': () => {
    if (ui.draft.pending.trim()) addDraftWords();
    const { id, error } = saveCategory(ui.draft);
    if (error) {
      ui.error = error;
      render();
      app.querySelector('[role="status"]').scrollIntoView({ block: 'center' });
      return;
    }
    if (ui.editorBack === 'pick' && !ui.picked.includes(id)) ui.picked.push(id);
    closeEditor();
  },
  'undo-word': () => {
    const { draft } = ui;
    draft.words.splice(draft.removed.index, 0, draft.removed.word);
    Object.assign(draft, { removed: null, message: '' });
    render();
  },
  'restore-words': () => {
    Object.assign(ui.draft, {
      words: originalWords(ui.draft.id), canRestore: false, removed: null, dirty: true, message: 'Palabras originales de vuelta. Guarda para conservarlas.',
    });
    render();
  },
  'delete-category': async () => {
    const { id, name } = ui.draft;
    if (state.game?.categories.includes(id)) {
      ui.error = 'La partida en curso usa esta categoría. Cámbiala o termina la partida para borrarla.';
      render();
      app.querySelector('[role="status"]').scrollIntoView({ block: 'center' });
      return;
    }
    const ok = await confirmDialog(`¿Borrar «${esc(name.trim())}»?`, 'Se pierden sus palabras. Las partidas del historial se conservan.', 'Borrar categoría');
    if (!ok) return;
    deleteCategory(id);
    ui.picked = ui.picked.filter((picked) => picked !== id);
    closeEditor();
  },
};

const ACTIONS = {
  ...CATEGORY_ACTIONS,
  resume,
  play: playTurn,
  'clear-shown': () => { clearShown(); render(); },
  'toggle-forget': () => { ui.forgetting = !ui.forgetting; render(); },
  vibrate: testVibration,
  'install-help': installHelp,
  new: async () => {
    if (state.game) {
      const ok = await confirmDialog('¿Empezar otra partida?', 'La partida en curso se borra y no queda en el historial.', 'Empezar otra');
      if (!ok) return;
      state.game = null;
      save();
    }
    go('players');
  },
  create: () => { newGame(); openPicker(); },
  'change-categories': openPicker,
  'use-categories': () => { setCategories([...ui.picked]); go('turn'); },
  commit: () => {
    dropClips();
    commitTurn();
    if (isGameOver(state.game)) endGame();
    else go('turn');
  },
  leave: async () => {
    if (!state.game.turns.length) { go('home'); return; }
    const finish = await confirmDialog('¿Terminar la partida?', 'Puedes cerrarla con los puntos de ahora o dejarla guardada para seguir después.', 'Terminar y ver ganadores', 'Seguir después');
    if (finish) endGame();
    else go('home');
  },
  'clear-history': async () => {
    const ok = await confirmDialog('¿Borrar el historial?', 'Se pierden todas las partidas guardadas en este celular.', 'Borrar todo');
    if (ok) { state.history = []; save(); render(); }
  },
};

const parseSetting = (value) => (value === 'true' ? true : value === 'false' ? false : value);

app.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  if (target.dataset.clip) {
    const clip = clips[Number(target.dataset.clip)];
    const player = state.game.players.find((p) => p.id === state.game.turn.playerId);
    app.innerHTML = '';
    openViewer(viewerRoot, clip, {
      onRotate: () => rotateClip(clip),
      onSave: async () => {
        const saved = await saveClip(clip, `Charadas ${player.name}`);
        clip.saved = clip.saved || saved;
        return saved;
      },
      onClose: () => { renderClips(); go('review'); setTimeout(refreshTouch, 100); },
    });
    return;
  }
  const { go: screen, action, bench, join, forget, step, dir, set, value, category, fix, tab, edit, word, emoji } = target.dataset;
  if (screen) go(screen);
  else if (action) ACTIONS[action]();
  else if (bench || join) {
    setPlaying(bench || join, Boolean(join));
    ui.error = '';
    render();
  } else if (forget) {
    forgetPlayer(forget);
    ui.forgetting = savedPlayers().length > 0;
    render();
  } else if (step) {
    setNumber(step, state.settings[step] + LIMITS[step].step * Number(dir));
    render();
    app.querySelector(`[data-step="${step}"][data-dir="${dir}"]`)?.focus();
  } else if (set) {
    state.settings[set] = parseSetting(value);
    save();
    render();
  } else if (category) {
    const on = !ui.picked.includes(category);
    ui.picked = on ? [...ui.picked, category] : ui.picked.filter((id) => id !== category);
    target.setAttribute('aria-pressed', on);
    const button = app.querySelector('[data-action="use-categories"]');
    button.disabled = !ui.picked.length;
    button.textContent = pickLabel();
  } else if (fix) {
    const item = state.game.turn.words[Number(fix)];
    item.ok = !item.ok;
    save();
    render();
  } else if (tab) { ui.tab = tab; render(); }
  else if (edit) openEditor(findCategory(edit));
  else if (word) {
    const index = Number(word);
    const [removed] = ui.draft.words.splice(index, 1);
    Object.assign(ui.draft, { removed: { word: removed, index }, dirty: true, message: `Quitaste «${removed}».` });
    ui.error = '';
    render();
  } else if (emoji) {
    Object.assign(ui.draft, { emoji, dirty: true });
    app.querySelector('#cat-emoji').value = emoji;
    markEmoji();
  }
});

const markEmoji = () => app.querySelectorAll('[data-emoji]')
  .forEach((b) => b.setAttribute('aria-pressed', b.dataset.emoji === ui.draft.emoji));

app.addEventListener('input', (event) => {
  const field = event.target.dataset.draft;
  if (!field) return;
  if (field === 'emoji' && !event.isComposing) event.target.value = oneSymbol(event.target.value);
  ui.draft[field] = event.target.value;
  if (field !== 'pending') ui.draft.dirty = true;
  if (field === 'emoji') markEmoji();
});

app.addEventListener('change', (event) => {
  const key = event.target.dataset.number;
  if (!key) return;
  setNumber(key, event.target.value);
  if (key === 'repeatAfter') render(); // cambia cuántas palabras están en descanso
  else event.target.value = state.settings[key];
});

app.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'add-words') {
    addDraftWords();
    render();
    app.querySelector('#cat-words').focus({ preventScroll: true });
    return;
  }
  ui.error = addPlayer(app.querySelector('#name').value);
  render();
  app.querySelector('#name').focus();
});

render();
followOrientation();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
