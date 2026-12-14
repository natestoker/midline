// Saved characters: an author builds a character once in the Character
// builder, saves it under a name, and reuses it on any slide of any course.
// The library is an editor setting kept in this browser (localStorage), like
// the theme; it is never written into a project. Export and Import move it
// between browsers or share it with a team as a small JSON file.
//
// Everything read back (localStorage or an imported file) is untrusted: the
// builder shows a character's markup as HTML. Loading keeps plain strings
// and #rrggbb colors only; cleanChoice() then keeps only part names and
// color ids the generator really has, the same rule render follows.
import { isThemeRef } from '../../shared/theme';
import { create } from 'zustand';
import { characterGenerators, type CharacterChoice, type CharacterGenerator } from './generators';

export interface SavedCharacter {
  id: string;
  name: string;
  generator: string;
  parts: Record<string, string>;
  colors: Record<string, string>;
  flip?: boolean;
  savedAt: number;
}

export const LIBRARY_KEY = 'midline.characters';
export const FILE_FORMAT = 'midline-characters';
export const MAX_SAVED = 200;
export const MAX_NAME = 60;

const HEX = /^#[0-9a-fA-F]{6}$/;
// Part names and color ids: letters, digits, spaces and a few separators
// (Open Peeps bodies look like "standing/ShirtWB").
const NAME_RE = /^[A-Za-z0-9 _./-]{0,80}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function cleanName(v: unknown, fallback = 'Character'): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim() : '';
  return s || fallback;
}

// One saved character from untrusted data, or null when it can't be used.
export function parseSaved(raw: unknown, known: string[] = characterGenerators().map((g) => g.id)): SavedCharacter | null {
  if (!isRecord(raw)) return null;
  const generator = raw.generator;
  if (typeof generator !== 'string' || !known.includes(generator)) return null;
  if (!isRecord(raw.parts) || !isRecord(raw.colors)) return null;
  const parts: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.parts)) {
    if (NAME_RE.test(k) && typeof v === 'string' && NAME_RE.test(v)) parts[k] = v;
  }
  if (!Object.keys(parts).length) return null;
  const colors: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.colors)) {
    if (NAME_RE.test(k) && typeof v === 'string' && (HEX.test(v) || isThemeRef(v))) colors[k] = HEX.test(v) ? v.toLowerCase() : v;
  }
  const id = typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(raw.id) ? raw.id : newId();
  const savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : Date.now();
  return { id, name: cleanName(raw.name), generator, parts, colors, ...(raw.flip === true ? { flip: true } : {}), savedAt };
}

// A list of saved characters from untrusted data (the stored array or an
// exported file). Bad entries are dropped; repeated ids get new ones.
export function parseLibrary(raw: unknown, known?: string[]): SavedCharacter[] {
  const list = isRecord(raw) && raw.format === FILE_FORMAT ? raw.characters : raw;
  if (!Array.isArray(list)) return [];
  const out: SavedCharacter[] = [];
  const ids = new Set<string>();
  for (const item of list.slice(0, MAX_SAVED)) {
    const c = parseSaved(item, known);
    if (!c) continue;
    if (ids.has(c.id)) c.id = newId();
    ids.add(c.id);
    out.push(c);
  }
  return out;
}

// The choice a saved character makes with this generator: only slots and
// options the generator has, only its colors, only hex values. A part the
// generator no longer has takes its default.
export function cleanChoice(gen: Pick<CharacterGenerator, 'slots' | 'colors' | 'defaults'>, saved: { parts: Record<string, string>; colors: Record<string, string>; flip?: boolean }): CharacterChoice {
  const base = gen.defaults();
  const parts: Record<string, string> = { ...base.parts };
  for (const slot of gen.slots) {
    const v = saved.parts?.[slot.id];
    if (typeof v === 'string' && slot.options.some((o) => o.id === v)) parts[slot.id] = v;
  }
  const colors: Record<string, string> = {};
  for (const col of gen.colors) {
    const v = saved.colors?.[col.id];
    if (typeof v === 'string' && HEX.test(v)) colors[col.id] = v.toLowerCase();
    // A theme color follows the theme of the course it is used in.
    else if (typeof v === 'string' && !col.skin && isThemeRef(v)) colors[col.id] = v;
    else if (base.colors[col.id]) colors[col.id] = base.colors[col.id];
  }
  return { parts, colors, ...(saved.flip ? { flip: true } : {}) };
}

// The file Export writes.
export function libraryFile(list: SavedCharacter[]): string {
  return JSON.stringify({ format: FILE_FORMAT, version: 1, characters: list }, null, 2);
}

// Adds imported characters to a list. Same id: the imported one replaces
// it. Returns the new list and how many came in.
export function mergeLibrary(list: SavedCharacter[], incoming: SavedCharacter[]): { list: SavedCharacter[]; added: number } {
  const next = [...list];
  for (const c of incoming) {
    const i = next.findIndex((x) => x.id === c.id);
    if (i >= 0) next[i] = c;
    else next.push(c);
  }
  return { list: next.slice(0, MAX_SAVED), added: incoming.length };
}

let counter = 0;
function newId(): string {
  counter = (counter + 1) % 1e6;
  return `ch_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function readStored(): SavedCharacter[] {
  try {
    return parseLibrary(JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

interface LibraryState {
  characters: SavedCharacter[];
  // False when the browser refused to keep the last change (private mode,
  // storage full).
  kept: boolean;
  save: (name: string, generator: string, choice: CharacterChoice) => SavedCharacter;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  importText: (text: string) => number;
  reload: () => void;
}

function write(list: SavedCharacter[]): boolean {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export const useCharacterLibrary = create<LibraryState>((set, get) => ({
  characters: typeof localStorage === 'undefined' ? [] : readStored(),
  kept: true,
  save(name, generator, choice) {
    const saved = parseSaved({ id: newId(), name, generator, parts: choice.parts, colors: choice.colors, flip: choice.flip, savedAt: Date.now() }, [generator]);
    if (!saved) throw new Error('This character cannot be saved.');
    const characters = [...get().characters, saved].slice(-MAX_SAVED);
    set({ characters, kept: write(characters) });
    return saved;
  },
  rename(id, name) {
    const characters = get().characters.map((c) => (c.id === id ? { ...c, name: cleanName(name, c.name) } : c));
    set({ characters, kept: write(characters) });
  },
  remove(id) {
    const characters = get().characters.filter((c) => c.id !== id);
    set({ characters, kept: write(characters) });
  },
  importText(text) {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return 0; }
    const { list, added } = mergeLibrary(get().characters, parseLibrary(raw));
    if (added) set({ characters: list, kept: write(list) });
    return added;
  },
  reload() {
    set({ characters: readStored() });
  }
}));

// Another Midline tab saved or deleted one: follow it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === LIBRARY_KEY) useCharacterLibrary.getState().reload();
  });
}

// A suggested name for the next save: "Character 3".
export function nextCharacterName(list: SavedCharacter[]): string {
  const taken = new Set(list.map((c) => c.name.toLowerCase()));
  for (let n = list.length + 1; ; n++) {
    const name = `Character ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
