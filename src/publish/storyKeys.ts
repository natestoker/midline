// Key names in a .story file. Storyline writes a key-press trigger's key
// the way Windows names keys (System.Windows.Forms.Keys): letters as A-Z,
// digits as D0-D9, punctuation as Oem names, and a modifier as ", Control".
// A code Windows has no name for is written as a number: the key code plus
// flag bits. 524325 is 0x80000 + 37: Storyline's published player plays it
// as plain Left (key code 37, no Shift, Ctrl or Alt), so the 0x80000 bit is
// dropped. Checked against the published output of a client course.
//
// Midline keys are KeyboardEvent.key values ("a", "1", "ArrowLeft", " "),
// with modifiers in front ("Ctrl+Shift+a").
import { joinKey, splitKey, type Modifier } from '../shared/keyCombo';

const CODE_TO_KEY: Record<number, string> = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Escape', 32: ' ',
  33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
  37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown',
  45: 'Insert', 46: 'Delete',
  106: '*', 107: '+', 109: '-', 110: '.', 111: '/',
  186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`',
  219: '[', 220: '\\', 221: ']', 222: "'",
};

// Windows key names to key codes (the ones a .story file can hold).
const NAME_TO_CODE: Record<string, number> = {
  Back: 8, Tab: 9, Return: 13, Enter: 13, Escape: 27, Space: 32,
  Prior: 33, PageUp: 33, Next: 34, PageDown: 34, End: 35, Home: 36,
  Left: 37, Up: 38, Right: 39, Down: 40, Insert: 45, Delete: 46,
  Multiply: 106, Add: 107, Subtract: 109, Decimal: 110, Divide: 111,
  OemSemicolon: 186, Oem1: 186, Oemplus: 187, Oemcomma: 188, OemMinus: 189,
  OemPeriod: 190, OemQuestion: 191, Oem2: 191, Oemtilde: 192, Oem3: 192,
  OemOpenBrackets: 219, Oem4: 219, OemPipe: 220, Oem5: 220,
  OemCloseBrackets: 221, Oem6: 221, OemQuotes: 222, Oem7: 222,
};

const MODS = /^(Shift|Control|Alt)$/;
const MOD_IN: Record<string, Modifier> = { Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt' };
// Windows lists the flags by value: Shift, then Control, then Alt.
const MOD_OUT: [Modifier, string][] = [['Shift', 'Shift'], ['Ctrl', 'Control'], ['Alt', 'Alt']];
const MOD_BITS: [number, Modifier][] = [[0x10000, 'Shift'], [0x20000, 'Ctrl'], [0x40000, 'Alt']];

function codeToKey(code: number): string | null {
  if (code >= 65 && code <= 90) return String.fromCharCode(code).toLowerCase();
  if (code >= 48 && code <= 57) return String(code - 48);
  if (code >= 96 && code <= 105) return String(code - 96);
  if (code >= 112 && code <= 135) return `F${code - 111}`;
  return CODE_TO_KEY[code] ?? null;
}

// One Windows key name to a Midline key, or null when Midline has none.
function nameToKey(name: string): string | null {
  if (/^[A-Z]$/i.test(name)) return name.toLowerCase();
  const d = /^(?:D|NumPad)(\d)$/.exec(name);
  if (d) return d[1];
  if (/^F([1-9]|1\d|2[0-4])$/.test(name)) return name;
  const code = NAME_TO_CODE[name];
  return code === undefined ? null : codeToKey(code);
}

// A .story key to a Midline key. unknown: Midline has no name for it, so the
// original text is kept and written back as it was.
export function fromStoryKey(keys: string): { key: string; unknown: boolean } {
  const text = keys.trim();
  const parts = text.split(',').map((x) => x.trim()).filter(Boolean);
  let key: string | null = null;
  let mods: Modifier[] = [];
  if (/^\d+$/.test(text)) {
    key = codeToKey(Number(text) & 0xffff);
    mods = MOD_BITS.filter(([bit]) => Number(text) & bit).map(([, m]) => m);
  } else {
    const base = parts.filter((p) => !MODS.test(p));
    if (base.length === 1) key = nameToKey(base[0]);
    mods = parts.filter((p) => MODS.test(p)).map((p) => MOD_IN[p]);
  }
  return key === null ? { key: keys, unknown: true } : { key: joinKey(key, mods), unknown: false };
}

// The same as Midline read it before 0.2.211: a combination kept its
// original text (combo) and never fired.
export function plainStoryKey(keys: string): { key: string; combo: boolean } {
  const parts = keys.split(',').map((x) => x.trim()).filter(Boolean);
  if (/^\d+$/.test(keys.trim())) {
    const n = Number(keys.trim());
    const combo = (n & 0x70000) !== 0;
    const k = codeToKey(n & 0xffff);
    return k && !combo ? { key: k, combo } : { key: keys, combo: true };
  }
  const base = parts.filter((p) => !MODS.test(p));
  if (base.length !== 1 || parts.length > 1) return { key: keys, combo: parts.length > 1 };
  return { key: nameToKey(base[0]) ?? keys, combo: false };
}

const KEY_TO_NAME: Record<string, string> = {
  ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  ' ': 'Space', Enter: 'Return', Escape: 'Escape', Tab: 'Tab', Backspace: 'Back',
  PageUp: 'Prior', PageDown: 'Next', End: 'End', Home: 'Home', Insert: 'Insert', Delete: 'Delete',
  ';': 'OemSemicolon', '=': 'Oemplus', ',': 'Oemcomma', '-': 'OemMinus', '.': 'OemPeriod',
  '/': 'OemQuestion', '`': 'Oemtilde', '[': 'OemOpenBrackets', '\\': 'OemPipe', ']': 'OemCloseBrackets', "'": 'OemQuotes',
};

// A Midline key to the text a .story file holds, or '' when there is none.
// A key that came from a .story file and has no Midline form is written back
// as it was.
export function toStoryKey(value: string): string {
  const { key, mods } = splitKey(value);
  const base = plainName(key);
  return base && mods.length ? [base, ...MOD_OUT.filter(([m]) => mods.includes(m)).map(([, name]) => name)].join(', ') : base;
}

function plainName(key: string): string {
  if (!key) return '';
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  if (/^\d$/.test(key)) return `D${key}`;
  if (/^F([1-9]|1\d|2[0-4])$/.test(key)) return key;
  if (KEY_TO_NAME[key]) return KEY_TO_NAME[key];
  if (looksLikeStoryKey(key)) return key;
  return '';
}

function looksLikeStoryKey(k: string): boolean {
  if (/^\d{3,}$/.test(k)) return true;
  const parts = k.split(',').map((x) => x.trim());
  return parts.every((p) => MODS.test(p) || /^[A-Z]$/.test(p) || /^D\d$/.test(p) || /^NumPad\d$/.test(p) || /^F\d{1,2}$/.test(p) || p in NAME_TO_CODE);
}
