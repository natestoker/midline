import type { Block, Slide } from '../schema/types';
import { parseVtt, type Cue } from '../runtime/captions';

// Sync to narration: start each object when the narration first says its
// words. It works from the slide's captions, which carry what is said and
// when, so no AI is needed. Storyline does this with its AI assistant.

export interface SpokenWord { word: string; time: number }

// Small words that are in every sentence and say nothing about which object
// is meant.
const STOP = new Set(('a an and are as at be but by for from has have he her his i if in into is it its of on or our she so than that the their them then there these they this to was we were what when which who will with you your ' +
  'el la los las un una y de del en que es por para con su al lo le la les des du et un une est pour dans sur au aux der die das und ist ein eine zu den von mit').split(' '));

export function wordsOf(text: string): string[] {
  return text.toLowerCase().replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? [];
}

// A light stem so "brakes" meets "brake" and "checking" meets "check".
export function stem(word: string): string {
  let w = word.replace(/['’]s$/, '');
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}

const content = (words: string[]) => {
  const kept = words.filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w)));
  return (kept.length ? kept : words).map(stem);
};

// Every spoken word with the moment it is said. Captions time a whole cue,
// so a word's moment is placed along the cue by how far into its text it is.
export function spokenWords(cues: Cue[]): SpokenWord[] {
  const out: SpokenWord[] = [];
  for (const cue of cues) {
    const text = cue.text;
    const re = /[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const at = text.length > 1 ? m.index / text.length : 0;
      out.push({ word: m[0].toLowerCase(), time: cue.start + (cue.end - cue.start) * at });
    }
  }
  return out;
}

const TEXT_KEYS = new Set(['html', 'text', 'label', 'title', 'heading', 'body', 'question', 'alt', 'caption', 'front']);

// The words a learner reads on an object (or, for a picture, its alt text).
export function blockWords(block: Block): string {
  const parts: string[] = [];
  const walk = (v: unknown, key: string) => {
    if (typeof v === 'string') { if (TEXT_KEYS.has(key) && v.trim()) parts.push(v); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, key); return; }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      // A group's own objects.
      if (Array.isArray(o.blocks)) for (const b of o.blocks as Block[]) parts.push(blockWords(b));
      for (const k of Object.keys(o)) if (k !== 'blocks') walk(o[k], k);
    }
  };
  walk(block.props, '');
  return parts.join(' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface SyncRow {
  blockId: string;
  name: string;
  from: number;
  // Null when the narration never says the object's words.
  to: number | null;
  // The narration around the match, for the author to judge it by.
  heard: string;
  why?: 'no words' | 'not said' | 'locked';
}

const KEY_WORDS = 6;
const SKIP_TYPES = new Set(['audio', 'zoomRegion', 'cursor']);

// Where in the narration an object's opening words are first said. Returns
// the index of the spoken word it starts at, or -1.
export function findSpoken(key: string[], spoken: string[]): number {
  if (!key.length) return -1;
  const reach = key.length * 3 + 4;
  const need = key.length === 1 ? 1 : Math.max(2, Math.ceil(key.length * 0.6));
  let best = -1, bestHits = 0;
  for (let i = 0; i < spoken.length; i++) {
    const first = key.indexOf(spoken[i]);
    // Start on one of the first two key words, so the match begins where
    // the object's text begins.
    if (first < 0 || first > 1) continue;
    let hits = 1, k = first + 1;
    for (let j = i + 1; j < Math.min(spoken.length, i + reach) && k < key.length; j++) {
      const at = key.indexOf(spoken[j], k);
      if (at >= 0) { hits++; k = at + 1; }
    }
    if (hits >= need && hits > bestHits) { best = i; bestHits = hits; if (hits === key.length) break; }
  }
  // A one-word label must be a real word, not "ok" or "1".
  if (best >= 0 && key.length === 1 && key[0].length < 4) return -1;
  return best;
}

export function planSync(slide: Slide, lead = 0.3): SyncRow[] {
  const cues = parseVtt(slide.timeline?.captionsVtt);
  const said = spokenWords(cues);
  // Stop words are dropped from the narration too, so the reach is counted
  // in words that matter.
  const kept = said.filter((w) => !STOP.has(w.word));
  const spoken = kept.map((w) => stem(w.word));
  const rows: SyncRow[] = [];
  for (const b of slide.layers[0]?.blocks ?? []) {
    if (SKIP_TYPES.has(b.type)) continue;
    const from = b.timing?.start ?? 0;
    const name = b.name || b.type;
    if (b.locked || slide.layers[0].locked) { rows.push({ blockId: b.id, name, from, to: null, heard: '', why: 'locked' }); continue; }
    const key = content(wordsOf(blockWords(b))).slice(0, KEY_WORDS);
    if (!key.length) { rows.push({ blockId: b.id, name, from, to: null, heard: '', why: 'no words' }); continue; }
    const i = findSpoken(key, spoken);
    if (i < 0) { rows.push({ blockId: b.id, name, from, to: null, heard: '', why: 'not said' }); continue; }
    const t = kept[i].time;
    const cue = cues.find((c) => t >= c.start && t < c.end) ?? cues.find((c) => t >= c.start && t <= c.end);
    // Something said in the first second and a half is there from the start.
    const to = t < 1.5 ? 0 : Math.round(Math.max(0, t - lead) * 10) / 10;
    rows.push({ blockId: b.id, name, from, to, heard: cue?.text.replace(/\s+/g, ' ') ?? '' });
  }
  return rows;
}

// Moves the objects. With `fade`, an object that had no entrance gets a
// short fade so it does not pop in. Returns how many moved.
export function applySync(slide: Slide, picks: { blockId: string; to: number }[], fade: boolean): number {
  let n = 0;
  for (const pick of picks) {
    const b = slide.layers[0]?.blocks.find((x) => x.id === pick.blockId);
    if (!b) continue;
    const timing = { ...(b.timing ?? { start: 0 }) };
    timing.start = pick.to;
    if (timing.end !== undefined && timing.end <= pick.to + 0.1) delete timing.end;
    if (fade && pick.to > 0 && !timing.animIn && !timing.animInStack?.length) timing.animIn = { type: 'fade', duration: 0.5, ease: 'power2.out' };
    b.timing = timing;
    n++;
  }
  return n;
}
