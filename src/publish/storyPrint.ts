// Fingerprints of what came out of a .story file, to tell at save time what
// the author has changed since. Two 32-bit hashes over the value written out
// with sorted keys; undefined fields count as absent, as they do in a saved
// project file.
import { randomRange } from '../shared/randomVariable';
import type { Slide, Variable } from '../schema/types';

export function fingerprint(value: unknown): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  const eat = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
  };
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object') { eat(`${typeof v}:${String(v)};`); return; }
    if (Array.isArray(v)) { eat('['); v.forEach((x) => walk(x === undefined ? null : x)); eat(']'); return; }
    eat('{');
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x === undefined) continue;
      eat(`${k}=`); walk(x);
    }
    eat('}');
  };
  walk(value);
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

// Things only the editor uses, the id scripts use and an AI voice's script never make an object count as edited.
const EDITOR_ONLY = new Set(['locked', 'editorHidden', 'storyId', 'voiceScript', 'spoken', 'transcript']);
export function withoutEditorState<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutEditorState) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !EDITOR_ONLY.has(k)).map(([k, v]) => [k, withoutEditorState(v)])) as T;
}

// The scene is compared with the course's order and the menu entry with the
// file's menu, not with the slide.
export function slidePrint(slide: Slide): string {
  const { sceneId: _scene, guides: _guides, templateId: _template, menu: _menu, ...rest } = slide;
  return fingerprint(withoutEditorState(rest));
}
export const variablePrint = (v: Variable): string => fingerprint({ name: v.name, type: v.type, defaultValue: v.defaultValue, ...(randomRange(v) ? { random: randomRange(v) } : {}) });
