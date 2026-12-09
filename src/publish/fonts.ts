import type { Project } from '../schema/types';

// Fonts used in a course, and replacing one font with another everywhere
// (Storyline's Replace Fonts). Fonts live in three places: fontFamily props
// (buttons, labels, text styles, code blocks), inline CSS in text HTML
// ("font-family: X, sans-serif" or <font face="X">), and project.fonts, the
// list of Google fonts the published course loads.

const clean = (f: string) => f.trim().replace(/^['"]|['"]$/g, '').trim();
const firstFamily = (list: string) => clean(list.split(',')[0] ?? '');
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const SKIP_KEYS = new Set(['embeddedFonts', 'src', 'dataUrl', 'narrationSrc', 'poster', 'captionsVtt']);

const DECL = /(font-family\s*:\s*)([^;"<>]+)/gi;
const FACE = /(face\s*=\s*)(["'])([^"']+)\2/gi;

function walk(node: unknown, visit: (s: string, key: string) => string | void, key = ''): unknown {
  if (typeof node === 'string') {
    if (node.startsWith('data:')) return node;
    const out = visit(node, key);
    return out === undefined ? node : out;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) node[i] = walk(node[i], visit, key);
    return node;
  }
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!SKIP_KEYS.has(k)) o[k] = walk(o[k], visit, k);
  }
  return node;
}

// Every font the course uses, most used first.
export function fontsInCourse(project: Project): { family: string; count: number }[] {
  const counts = new Map<string, { family: string; count: number }>();
  const add = (f: string) => {
    if (!f || /^(inherit|initial|unset|sans-serif|serif|monospace|system-ui)$/i.test(f)) return;
    const k = f.toLowerCase();
    const e = counts.get(k) ?? { family: f, count: 0 };
    e.count++;
    counts.set(k, e);
  };
  // Read-only walk over a copy, so the project is never touched.
  walk(JSON.parse(JSON.stringify({ ...project, fonts: undefined })), (s, key) => {
    if (key === 'fontFamily') { add(firstFamily(s)); return; }
    if (s.includes('font-family') || /face\s*=/i.test(s)) {
      for (const m of s.matchAll(DECL)) add(firstFamily(m[2].replace(/&quot;/g, '"')));
      for (const m of s.matchAll(FACE)) add(firstFamily(m[3]));
    }
  });
  return [...counts.values()].sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));
}

// Replace `from` with `to` everywhere. Only the font name changes; fallbacks
// after it ("..., sans-serif") stay. Returns how many places changed.
export function replaceFont(project: Project, from: string, to: string): number {
  const name = clean(to);
  if (!clean(from) || !name || same(clean(from), name)) return 0;
  const quoted = /[\s]/.test(name) ? `'${name}'` : name;
  let n = 0;
  const swapList = (list: string, q: string) => {
    const parts = list.split(',');
    let hit = false;
    const out = parts.map((p) => {
      if (same(clean(p.replace(/&quot;/g, '"')), from)) { hit = true; return (p.match(/^\s*/)?.[0] ?? '') + q; }
      return p;
    });
    if (hit) n++;
    return out.join(',');
  };
  // The whole project (slides, saved templates, styles, player ...), so every
  // place fontsInCourse lists is reached. Nested objects are shared with the
  // copy, so the walk changes them in place.
  walk({ ...project, fonts: undefined, embeddedFonts: undefined }, (s, key) => {
    if (key === 'fontFamily') return swapList(s, name);
    if (!s.includes('font-family') && !/face\s*=/i.test(s)) return;
    return s
      .replace(DECL, (_m, pre: string, list: string) => pre + swapList(list, quoted))
      .replace(FACE, (_m, pre: string, qt: string, list: string) => pre + qt + swapList(list, name) + qt);
  });
  if (project.fonts?.some((f) => same(f, from))) {
    project.fonts = [...new Set(project.fonts.map((f) => (same(f, from) ? name : f)))];
  }
  return n;
}
