// A key a trigger listens for, as one piece of text: a KeyboardEvent.key
// value ("a", "ArrowLeft", " "), with any modifiers in front of it in a
// fixed order: "Ctrl+Alt+Shift+a". The + key itself is "+" or "Ctrl++".

export type Modifier = 'Ctrl' | 'Alt' | 'Shift';
export const MODIFIERS: Modifier[] = ['Ctrl', 'Alt', 'Shift'];

export interface KeyParts { key: string; mods: Modifier[] }

export function splitKey(value: string): KeyParts {
  const mods: Modifier[] = [];
  let rest = value;
  for (;;) {
    const m = MODIFIERS.find((x) => rest.length > x.length + 1 && rest.startsWith(`${x}+`));
    if (!m) break;
    mods.push(m);
    rest = rest.slice(m.length + 1);
  }
  return { key: rest, mods };
}

export const joinKey = (key: string, mods: Modifier[]): string =>
  [...MODIFIERS.filter((m) => mods.includes(m)), key].join('+');

// The same key press always gives the same text, whatever the case.
export function normalKey(value: string): string {
  const { key, mods } = splitKey(value);
  return joinKey(key.length === 1 ? key.toLowerCase() : key, mods);
}

const NAMES: Record<string, string> = {
  ' ': 'Space', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow'
};

// As an author reads it: "Ctrl + Shift + A".
export function keyComboLabel(value: string): string {
  const { key, mods } = splitKey(value);
  return [...mods, NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key)].join(' + ');
}

// Shift and Alt change what KeyboardEvent.key says ("!" for Shift+1, an
// accented letter for Option+A on a Mac), so a combination is read from the
// key's place on the keyboard instead.
const CODES: Record<string, string> = {
  Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.', Slash: '/', Backquote: '`',
  BracketLeft: '[', Backslash: '\\', BracketRight: ']', Quote: "'", Space: ' ',
  NumpadMultiply: '*', NumpadAdd: '+', NumpadSubtract: '-', NumpadDecimal: '.', NumpadDivide: '/'
};

type KeyLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

// The combination being pressed, or '' when no modifier is held.
export function comboOf(e: KeyLike): string {
  const mods = MODIFIERS.filter((m) => (m === 'Ctrl' ? e.ctrlKey : m === 'Alt' ? e.altKey : e.shiftKey));
  if (!mods.length || /^(Control|Alt|Shift|Meta|AltGraph)$/.test(e.key)) return '';
  // A letter comes from what the keyboard layout types, when it types one.
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key([A-Z])$/.exec(e.code ?? '')?.[1].toLowerCase();
  const key = letter ?? /^(?:Digit|Numpad)(\d)$/.exec(e.code ?? '')?.[1] ?? CODES[e.code ?? ''] ?? e.key;
  return joinKey(key, mods);
}

// Combinations a browser keeps for itself, so a course never sees them.
const TAKEN = new Set(['Ctrl+n', 'Ctrl+t', 'Ctrl+w', 'Ctrl+Shift+n', 'Ctrl+Shift+t', 'Ctrl+Shift+w', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+Tab', 'Alt+F4', 'Ctrl+Alt+Delete']);
export const browserKeeps = (value: string): boolean => TAKEN.has(normalKey(value));

// Storyline itself opens its AI Assistant on Alt+C, also while it previews a
// course, so the course never sees the key there (seen in Storyline, Dec 2026).
export const storylineKeeps = (value: string): boolean => normalKey(value) === 'Alt+c';
