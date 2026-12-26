// Une las categorías que trae el juego con las propias y con los cambios de palabras de la familia.
import { CATEGORIES } from './words.js';
import { state, save, uid, shuffle } from './store.js';

const MAX_WORD = 60;
export const MAX_NAME = 30;
const key = (text) => text.toLocaleLowerCase('es');

// De las categorías originales solo se guarda la diferencia, así siguen recibiendo palabras nuevas.
const withEdits = (category) => {
  const edit = state.wordEdits[category.id];
  if (!edit) return { ...category, builtin: true, edited: false };
  const removed = new Set(edit.removed);
  const kept = category.words.filter((w) => !removed.has(w));
  const existing = new Set(kept.map(key));
  return { ...category, words: [...edit.added.filter((w) => !existing.has(key(w))), ...kept], builtin: true, edited: true };
};

export const editableCategories = () => [...state.customCategories, ...CATEGORIES.map(withEdits)];

export const surprise = () => ({
  id: 'sorpresa', name: 'Sorpresa', emoji: '🎲',
  words: [...new Set(editableCategories().flatMap((category) => category.words))],
});

export const findCategory = (id) => editableCategories().find((category) => category.id === id) || surprise();

export const existingIds = (ids) => {
  const all = new Set(['sorpresa', ...editableCategories().map((c) => c.id)]);
  return ids.filter((id) => all.has(id));
};

// Cada categoría elegida tiene la misma probabilidad, sin importar cuántas palabras tenga.
// «Sorpresa» se convierte en cualquiera de todas.
export const drawPool = (ids) => {
  const every = shuffle(editableCategories());
  const chosen = shuffle(ids).map((id) => (id === 'sorpresa' ? every[0] : findCategory(id)));
  return ids.includes('sorpresa') ? [...chosen, ...every] : chosen;
};

export const mixLabel = (ids) => {
  const chosen = ids.map(findCategory);
  const names = chosen.map((c) => c.name);
  const name = names.length > 3 ? `${names.slice(0, 2).join(', ')} y ${names.length - 2} más`
    : names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0];
  return { name, emoji: chosen.slice(0, 3).map((c) => c.emoji).join(' ') };
};

// Nombre e ícono de un turno: se guardan con él para que el historial no cambie si se borra la categoría.
export const turnLabel = (turn) => turn.label || findCategory(turn.category);

// Acepta una palabra o una lista separada por comas, punto y coma o renglones.
export const parseWords = (text) =>
  text.split(/[,;\n]+/).map((word) => word.trim().replace(/\s+/g, ' ').slice(0, MAX_WORD)).filter(Boolean);

export const mergeWords = (words, text) => {
  const existing = new Set(words.map(key));
  const added = [];
  let repeated = 0;
  parseWords(text).forEach((word) => {
    if (existing.has(key(word))) { repeated += 1; return; }
    existing.add(key(word));
    added.push(word);
  });
  return { words: [...added, ...words], added: added.length, repeated };
};

// Deja un solo símbolo, el último que se escribió (un emoji puede ocupar varios caracteres).
export const oneSymbol = (text) => {
  const clean = text.trim();
  if (!clean) return '';
  if (!Intl.Segmenter) return [...clean].slice(-2).join('');
  return [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(clean)].at(-1).segment;
};

// Devuelve { error } o { id }.
export const saveCategory = (draft) => {
  const name = draft.name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
  if (!name) return { error: 'Escribe un título para la categoría.' };
  const taken = [surprise(), ...editableCategories()].some((c) => c.id !== draft.id && key(c.name) === key(name));
  if (taken) return { error: `Ya existe «${name}». Usa otro título.` };
  if (!draft.words.length) return { error: 'Agrega al menos una palabra.' };

  const previous = { customCategories: state.customCategories, wordEdits: state.wordEdits };
  const id = draft.id || `propia-${uid()}`;
  if (draft.builtin) {
    const original = CATEGORIES.find((c) => c.id === id).words;
    const now = new Set(draft.words);
    const base = new Set(original);
    const edit = { added: draft.words.filter((w) => !base.has(w)), removed: original.filter((w) => !now.has(w)) };
    const { [id]: _, ...others } = state.wordEdits;
    state.wordEdits = edit.added.length || edit.removed.length ? { ...others, [id]: edit } : others;
  } else {
    const category = { id, name, emoji: draft.emoji || '⭐', words: draft.words };
    state.customCategories = draft.id
      ? state.customCategories.map((c) => (c.id === id ? category : c))
      : [category, ...state.customCategories];
  }
  if (save()) return { id };
  Object.assign(state, previous);
  return { error: 'No hay espacio para guardar en este navegador. Prueba con menos palabras.' };
};

export const originalWords = (id) => [...CATEGORIES.find((c) => c.id === id).words];

export const deleteCategory = (id) => {
  state.customCategories = state.customCategories.filter((c) => c.id !== id);
  save();
};
