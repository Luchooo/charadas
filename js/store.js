// Todo se guarda en localStorage bajo una sola llave.
const KEY = 'charadas:v1';
const MAX_HISTORY = 300;

export const LIMITS = {
  countdown: { min: 1, max: 60, step: 1 },
  duration: { min: 10, max: 600, step: 10 },
  rounds: { min: 1, max: 20, step: 1 },
  repeatAfter: { min: 1, max: 500, step: 5 },
};

const DEFAULTS = {
  settings: { countdown: 5, duration: 60, rounds: 2, repeatAfter: 30, sensitivity: 'normal', control: 'tilt', sound: true, video: true },
  players: [], // { id, name, active }
  game: null, // partida en curso
  history: [], // partidas terminadas, la más reciente primero
  customCategories: [], // { id, name, emoji, words }
  wordEdits: {}, // cambios a las categorías originales: { id: { added, removed } }
  lastCategories: [], // las de la última partida, para proponerlas en la siguiente
  shown: {}, // { palabra: turno en que salió por última vez }
  turnCount: 0, // turnos jugados en total, entre todas las partidas
};

const read = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    // Partidas empezadas cuando la categoría se elegía en cada turno
    if (saved.game && !saved.game.categories) saved.game.categories = saved.game.turn ? [saved.game.turn.category] : [];
    // Antes las palabras usadas se guardaban por categoría
    if (saved.seen) {
      saved.shown = Object.fromEntries(Object.values(saved.seen).flat().map((word) => [word.toLocaleLowerCase('es'), 0]));
      delete saved.seen;
    }
    return { ...structuredClone(DEFAULTS), ...saved, settings: { ...DEFAULTS.settings, ...saved.settings } };
  } catch {
    return structuredClone(DEFAULTS);
  }
};

export const state = read();

export const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false; // navegación privada o almacenamiento lleno
  }
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const setNumber = (key, value) => {
  const { min, max } = LIMITS[key];
  const number = Math.round(Number(value));
  if (Number.isFinite(number) && String(value).trim() !== '') {
    state.settings[key] = Math.min(max, Math.max(min, number));
  }
  save();
};

// ---------- Jugadores ----------
export const addPlayer = (rawName) => {
  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 20);
  if (!name) return 'Escribe un nombre para agregarlo.';
  const same = state.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same?.active) return `${same.name} ya está en la lista.`;
  if (same) setPlaying(same.id, true);
  else {
    // Si ya jugó antes y se borró su nombre, recupera sus victorias.
    const known = state.history.flatMap((r) => r.players).find((p) => p.name.toLowerCase() === name.toLowerCase());
    state.players.push({ id: known?.id || uid(), name, active: true });
    save();
  }
  return '';
};

// Entra al final de la lista (orden de turnos) o sale de la partida sin perder el nombre.
export const setPlaying = (id, active) => {
  const player = state.players.find((p) => p.id === id);
  state.players = [...state.players.filter((p) => p.id !== id), { ...player, active }];
  save();
};

export const forgetPlayer = (id) => {
  state.players = state.players.filter((p) => p.id !== id);
  save();
};

export const savedPlayers = () => state.players.filter((p) => !p.active).sort((a, b) => a.name.localeCompare(b.name, 'es'));

export const activePlayers = () => state.players.filter((p) => p.active);

// ---------- Partida ----------
export const newGame = () => {
  state.game = {
    id: uid(),
    startedAt: Date.now(),
    rounds: state.settings.rounds,
    players: activePlayers().map(({ id, name }) => ({ id, name })),
    categories: [], // ids; valen para toda la partida
    turns: [], // { playerId, label, words: [{ w, ok, e }] }
    turn: null, // turno en juego o en revisión
  };
  save();
};

export const currentPlayer = (game) => game.players[game.turns.length % game.players.length];
export const currentRound = (game) => Math.floor(game.turns.length / game.players.length) + 1;
export const isGameOver = (game) => game.turns.length >= game.rounds * game.players.length;
export const countOk = (words) => words.filter((item) => item.ok).length;

export const ranking = (game) => {
  const rows = game.players.map((player) => ({
    ...player,
    points: game.turns.filter((t) => t.playerId === player.id).reduce((sum, t) => sum + countOk(t.words), 0),
  }));
  return rows
    .map((row) => ({ ...row, place: 1 + rows.filter((other) => other.points > row.points).length }))
    .sort((a, b) => a.place - b.place);
};

export const shuffle = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export const startTurn = (label) => {
  state.turnCount += 1;
  state.game.turn = {
    playerId: currentPlayer(state.game).id,
    label, // { name, emoji }
    words: [],
    current: null,
    remaining: state.settings.duration,
    phase: 'play',
  };
  save();
};

// ---------- Sorteo de palabras ----------
// state.shown guarda en qué turno salió cada palabra por última vez, sin importar la categoría ni la partida.
const wordKey = (word) => word.toLocaleLowerCase('es');
const isResting = (word) => {
  const turn = state.shown[wordKey(word)];
  return turn !== undefined && state.turnCount - turn <= state.settings.repeatAfter;
};

export const restingCount = () => Object.keys(state.shown).filter(isResting).length;

export const clearShown = () => {
  state.shown = {};
  save();
};

// pool: categorías en orden de preferencia. Orden del sorteo:
// 1. una palabra que nunca ha salido; 2. una que ya descansó; 3. lo mismo en las demás categorías;
// 4. si todas están en descanso, una de las que hace más tiempo no salen. Así nunca se acaban.
export const chooseWord = (pool) => {
  const { words } = state.game.turn;
  const inTurn = new Set(words.map((item) => wordKey(item.w)));
  const any = (options) => shuffle(options)[0];

  for (const category of pool) {
    const options = category.words.filter((w) => !inTurn.has(wordKey(w)) && !isResting(w));
    const unseen = options.filter((w) => state.shown[wordKey(w)] === undefined);
    if (options.length) return { word: any(unseen.length ? unseen : options), category };
  }

  const all = pool.flatMap((category) => category.words.map((word) => ({ word, category })));
  const oldest = shuffle(all.filter(({ word }) => !inTurn.has(wordKey(word))))
    .sort((x, y) => state.shown[wordKey(x.word)] - state.shown[wordKey(y.word)]);
  if (oldest.length) return any(oldest.slice(0, Math.max(5, Math.ceil(oldest.length / 4))));

  // Todas salieron ya en este turno: se repiten, pero nunca la misma dos veces seguidas.
  const last = words.at(-1)?.w;
  return any(all.filter(({ word }) => word !== last)) || all[0];
};

export const drawWord = (pool) => {
  const { word, category } = chooseWord(pool);
  state.shown[wordKey(word)] = state.turnCount;
  Object.assign(state.game.turn, { current: word, currentEmoji: category.emoji });
  save();
  return word;
};

export const answerWord = (w, ok) => {
  const { turn } = state.game;
  turn.words.push({ w, ok, e: turn.currentEmoji });
  turn.current = null;
  save();
};

export const setCategories = (ids) => {
  state.game.categories = ids;
  state.lastCategories = ids;
  save();
};

export const commitTurn = () => {
  const { playerId, category, label, words } = state.game.turn;
  state.game.turns.push({ playerId, category, label, words });
  state.game.turn = null;
  save();
};

// Pasa la partida al historial y devuelve el registro guardado.
export const finishGame = () => {
  const { id, startedAt, turns, players } = state.game;
  const record = { id, startedAt, endedAt: Date.now(), players: ranking({ players, turns }), turns };
  state.history = [record, ...state.history].slice(0, MAX_HISTORY);
  state.game = null;
  save();
  return record;
};

export const winners = (record) => record.players.filter((p) => p.place === 1 && p.points > 0);

export const totals = () => {
  const byPlayer = new Map();
  state.history.forEach((record) => {
    const won = new Set(winners(record).map((p) => p.id));
    record.players.forEach(({ id, name, points }) => {
      const row = byPlayer.get(id) || { id, name, points: 0, games: 0, wins: 0 };
      byPlayer.set(id, {
        ...row,
        points: row.points + points,
        games: row.games + 1,
        wins: row.wins + (won.has(id) ? 1 : 0),
      });
    });
  });
  return [...byPlayer.values()].sort((a, b) => b.wins - a.wins || b.points - a.points);
};
