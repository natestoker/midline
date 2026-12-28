import type { Block, Project, Slide } from '../schema/types';
import { blockDisplayName } from '../shared/blockName';

// Every piece of learner-facing text in a course, as a flat list, plus the
// way back in. Find and replace and the translation export / import both
// work from this list, so they agree on what counts as course text.
//
// A unit's id is stable across sessions: "slideId|blockId|prop.path" for
// block text, "slideId||name" and "slideId||notes" for a slide, and
// "||title" for the course title. Code blocks, variable references, urls,
// ids and style values are never included.

export interface TextUnit {
  id: string;
  slideIndex: number;     // -1 for the course title
  slideId: string;
  blockId: string | null;
  where: string;          // "Slide 2, Quiz question: choice 1" for people
  field: string;
  format: 'plain' | 'html';
  text: string;
}

// Property names that hold text a learner reads. `html` is rich text.
export const TEXT_KEYS = new Set([
  'html', 'label', 'tooltip', 'heading', 'body', 'question', 'text', 'title', 'front', 'back',
  'speaker', 'feedbackCorrect', 'feedbackIncorrect', 'passMessage', 'failMessage', 'noScoreMessage', 'reviewLabel', 'retryLabel', 'printLabel',
  'left', 'right', 'placeholder', 'alt', 'suffix', 'prefix', 'caption', 'description', 'prompt', 'words', 'transcript'
]);
// Lists of plain strings a learner reads or types: accepted answers, the
// other words in a word bank, the points on a rating scale.
export const TEXT_LISTS = new Set(['correctAnswers', 'wordBank', 'scale']);
// Whole block types, and props inside others, that are never course text.
const SKIP_TYPES = new Set(['code']);
const FIELD_LABEL: Record<string, string> = {
  html: 'text', words: 'link words', feedbackCorrect: 'correct feedback', feedbackIncorrect: 'incorrect feedback',
  passMessage: 'pass message', failMessage: 'fail message', noScoreMessage: 'no-score message', reviewLabel: 'review button', retryLabel: 'retry button', printLabel: 'print button', alt: 'alt text'
};

type Path = (string | number)[];

function walkProps(value: unknown, path: Path, out: { path: Path; text: string }[]): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      const parent = String(path[path.length - 1] ?? '');
      // An array of plain strings counts when its own name is a text field
      // (fill-in-the-blank accepted answers).
      if (typeof v === 'string') { if (TEXT_LISTS.has(parent) && v.trim()) out.push({ path: [...path, i], text: v }); }
      else walkProps(v, [...path, i], out);
    });
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'blocks') continue; // a group's children are walked as blocks
    if (typeof v === 'string') { if (TEXT_KEYS.has(k) && v.trim()) out.push({ path: [...path, k], text: v }); }
    else walkProps(v, [...path, k], out);
  }
}

function pathLabel(path: Path): string {
  const parts: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (typeof p === 'number') continue;
    const words = FIELD_LABEL[p] ?? p.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    const next = path[i + 1];
    // "choices" + index 0 reads as "choice 1".
    parts.push(typeof next === 'number' ? `${words.replace(/s$/, '')} ${next + 1}` : words);
  }
  // The words in a shape sit at text.html: "text", not "text, text".
  return parts.filter((p, i) => p !== parts[i - 1]).join(', ');
}

function eachBlock(blocks: Block[], fn: (b: Block) => void): void {
  for (const b of blocks) {
    fn(b);
    if (b.type === 'group') eachBlock((b.props as { blocks: Block[] }).blocks, fn);
  }
}

export function collectText(project: Project): TextUnit[] {
  const out: TextUnit[] = [];
  if (project.title?.trim()) out.push({ id: '||title', slideIndex: -1, slideId: '', blockId: null, where: 'Course title', field: 'title', format: 'plain', text: project.title });
  // Scene names show as headings in the player menu.
  for (const sc of project.scenes ?? []) {
    if (sc.name.trim()) out.push({ id: `scene:${sc.id}||name`, slideIndex: -1, slideId: '', blockId: null, where: `Scene ${sc.name}, name`, field: 'name', format: 'plain', text: sc.name });
  }
  // The presenter card in the player menu.
  const presenter = project.player?.presenter;
  if (presenter) {
    for (const key of ['name', 'title', 'bio'] as const) {
      const text = presenter[key];
      if (text?.trim()) out.push({ id: `presenter||${key}`, slideIndex: -1, slideId: '', blockId: null, where: `Presenter, ${key === 'title' ? 'job title' : key}`, field: key, format: 'plain', text });
    }
  }
  project.slides.forEach((slide, si) => {
    const at = `Slide ${si + 1}`;
    if (slide.name?.trim()) out.push({ id: `${slide.id}||name`, slideIndex: si, slideId: slide.id, blockId: null, where: `${at}, slide name`, field: 'name', format: 'plain', text: slide.name });
    if (slide.menu?.title?.trim()) out.push({ id: `${slide.id}||menu`, slideIndex: si, slideId: slide.id, blockId: null, where: `${at}, title in the menu`, field: 'menu', format: 'plain', text: slide.menu.title });
    if (slide.notes?.trim()) out.push({ id: `${slide.id}||notes`, slideIndex: si, slideId: slide.id, blockId: null, where: `${at}, notes`, field: 'notes', format: 'plain', text: slide.notes });
    for (const layer of slide.layers) {
      eachBlock(layer.blocks, (b) => {
        if (SKIP_TYPES.has(b.type)) return;
        const found: { path: Path; text: string }[] = [];
        walkProps(b.props, [], found);
        for (const f of found) {
          const key = String(f.path.filter((p) => typeof p === 'string').pop());
          out.push({
            id: `${slide.id}|${b.id}|${f.path.join('.')}`,
            slideIndex: si, slideId: slide.id, blockId: b.id,
            where: `${at}, ${blockDisplayName(b)}: ${pathLabel(f.path)}`,
            field: key, format: key === 'html' ? 'html' : 'plain', text: f.text
          });
        }
      });
    }
  });
  return out;
}

function findSlideBlock(slide: Slide, id: string): Block | null {
  let hit: Block | null = null;
  for (const l of slide.layers) eachBlock(l.blocks, (b) => { if (b.id === id) hit = b; });
  return hit;
}

// Write one unit's text back. Returns false when the place no longer exists
// (a slide or block deleted since the text was exported).
export function setText(project: Project, id: string, text: string): boolean {
  const [slideId, blockId, path] = id.split('|');
  if (!slideId) { if (path === 'title') { project.title = text; return true; } return false; }
  if (slideId === 'presenter') {
    const pr = project.player?.presenter;
    if (!pr || (path !== 'name' && path !== 'title' && path !== 'bio')) return false;
    pr[path] = text;
    return true;
  }
  if (slideId.startsWith('scene:')) {
    const sc = project.scenes?.find((x) => x.id === slideId.slice(6));
    if (!sc) return false;
    sc.name = text;
    return true;
  }
  const slide = project.slides.find((s) => s.id === slideId);
  if (!slide) return false;
  if (!blockId) {
    if (path === 'name') { slide.name = text; return true; }
    if (path === 'notes') { slide.notes = text; return true; }
    if (path === 'menu') { slide.menu = { ...slide.menu, title: text }; return true; }
    return false;
  }
  const block = findSlideBlock(slide, blockId);
  if (!block) return false;
  const keys = path.split('.');
  let node: any = block.props;
  for (let i = 0; i < keys.length - 1; i++) {
    node = node?.[/^\d+$/.test(keys[i]) ? Number(keys[i]) : keys[i]];
    if (node == null || typeof node !== 'object') return false;
  }
  const last = keys[keys.length - 1];
  const k = /^\d+$/.test(last) ? Number(last) : last;
  if (typeof node[k] !== 'string') return false;
  node[k] = text;
  return true;
}

// ---------- find and replace ----------

export interface FindOptions { matchCase?: boolean; wholeWord?: boolean }

function pattern(find: string, o: FindOptions): RegExp | null {
  if (!find) return null;
  const esc = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Unicode-aware word edges, so "cafe" does not match inside "cafeteria"
  // and accented letters count as letters.
  const body = o.wholeWord ? `(?<![\\p{L}\\p{N}_])${esc}(?![\\p{L}\\p{N}_])` : esc;
  return new RegExp(body, o.matchCase ? 'gu' : 'giu');
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m]);
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');

// Rich text: only the text between tags is searched or changed, so a search
// for "span" or "b" never touches markup.
function mapHtmlText(html: string, fn: (text: string) => string): string {
  return html.split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part : encode(fn(decode(part))))).join('');
}
export const htmlToPlain = (html: string) => decode(html.replace(/<[^>]*>/g, ''));

export interface Match { unit: TextUnit; count: number; snippet: string }

export function findInCourse(project: Project, find: string, o: FindOptions = {}): Match[] {
  const re = pattern(find, o);
  if (!re) return [];
  const out: Match[] = [];
  for (const unit of collectText(project)) {
    const plain = unit.format === 'html' ? htmlToPlain(unit.text) : unit.text;
    const hits = [...plain.matchAll(re)];
    if (!hits.length) continue;
    const at = hits[0].index ?? 0;
    const start = Math.max(0, at - 30);
    const snippet = (start > 0 ? '...' : '') + plain.slice(start, at + find.length + 40).replace(/\s+/g, ' ') + (at + find.length + 40 < plain.length ? '...' : '');
    out.push({ unit, count: hits.length, snippet });
  }
  return out;
}

// Replace every match. Mutates `project`; returns how many were replaced.
// `only` limits it to some unit ids (Replace in this one).
export function replaceInCourse(project: Project, find: string, replacement: string, o: FindOptions = {}, only?: Set<string>): number {
  const re = pattern(find, o);
  if (!re) return 0;
  let n = 0;
  for (const unit of collectText(project)) {
    if (only && !only.has(unit.id)) continue;
    const swap = (t: string) => t.replace(re, () => { n++; return replacement; });
    const next = unit.format === 'html' ? mapHtmlText(unit.text, swap) : swap(unit.text);
    if (next !== unit.text) setText(project, unit.id, next);
  }
  return n;
}

// ---------- translation: CSV and XLIFF 1.2 ----------

const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`;

// One row per text unit. Translators fill the last column. Rich text keeps
// its tags in the source so bold and links survive; the format column says so.
export function toCsv(units: TextUnit[]): string {
  const rows = [['id', 'where', 'format', 'source', 'translation'].map(csvCell).join(',')];
  for (const u of units) rows.push([u.id, u.where, u.format, u.text, ''].map(csvCell).join(','));
  // A byte order mark so Excel opens it as UTF-8.
  return '﻿' + rows.join('\r\n') + '\r\n';
}

export function parseCsvRows(csv: string): string[][] {
  const text = csv.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

// id -> translated text, from a CSV made by toCsv. Empty translations are
// skipped, so a half-finished file can be imported safely.
export function translationsFromCsv(csv: string): Map<string, string> {
  const rows = parseCsvRows(csv);
  const out = new Map<string, string>();
  if (!rows.length) return out;
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const idCol = head.indexOf('id');
  const trCol = head.indexOf('translation');
  if (idCol < 0 || trCol < 0) throw new Error('This file needs "id" and "translation" columns. Export a fresh file from Midline and fill in its translation column.');
  for (const r of rows.slice(1)) {
    const id = (r[idCol] ?? '').trim();
    const tr = r[trCol] ?? '';
    if (id && tr.trim()) out.set(id, tr);
  }
  return out;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function toXliff(units: TextUnit[], courseTitle: string, sourceLang = 'en', targetLang = ''): string {
  const body = units.map((u) =>
    `      <trans-unit id="${xml(u.id)}" datatype="${u.format === 'html' ? 'html' : 'plaintext'}" xml:space="preserve">\n` +
    `        <source>${xml(u.text)}</source>\n` +
    `        <target></target>\n` +
    `        <note>${xml(u.where)}</note>\n` +
    `      </trans-unit>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">\n` +
    `  <file original="${xml(courseTitle || 'course')}" source-language="${xml(sourceLang)}"${targetLang ? ` target-language="${xml(targetLang)}"` : ''} datatype="html">\n` +
    `    <body>\n${body}\n    </body>\n  </file>\n</xliff>\n`;
}

export function translationsFromXliff(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const unit = /<trans-unit\b[^>]*\bid="([^"]*)"[^>]*>([\s\S]*?)<\/trans-unit>/g;
  let m: RegExpExecArray | null;
  while ((m = unit.exec(text))) {
    const target = /<target\b[^>]*>([\s\S]*?)<\/target>/.exec(m[2]);
    if (!target) continue;
    // Tools may wrap text in CDATA or leave it escaped; accept both.
    const raw = target[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1');
    const value = target[1].startsWith('<![CDATA[') ? raw : unxml(raw);
    if (value.trim()) out.set(unxml(m[1]), value);
  }
  return out;
}

export interface ApplyResult { applied: number; missing: string[] }

// Write translations into the project. Units whose slide or block is gone
// are reported, not guessed at.
export function applyTranslations(project: Project, translations: Map<string, string>): ApplyResult {
  let applied = 0;
  const missing: string[] = [];
  for (const [id, text] of translations) {
    if (setText(project, id, text)) applied++;
    else missing.push(id);
  }
  return { applied, missing };
}

// ---------- spelling ----------

// Words typed twice in a row ("the the"), which a browser's spell checker
// lets through. Numbers and single letters are skipped ("1 1", "a a" in a
// list). Rich text is read as words, without its tags.
export interface RepeatedWord { unit: TextUnit; word: string; snippet: string }
export function repeatedWords(units: TextUnit[]): RepeatedWord[] {
  const out: RepeatedWord[] = [];
  for (const u of units) {
    // Block tags end a line, so the last word of one paragraph and the
    // first of the next are not a repeat; inline tags just go.
    const plain = u.format === 'html'
      ? u.text.replace(/<(script|style|math)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|h[1-6]|td|th)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      : u.text;
    const re = /(?<![\p{L}\p{N}])(\p{L}{2,})[ \t\u00A0]+\1(?![\p{L}\p{N}])/giu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(plain))) {
      const at = m.index;
      out.push({ unit: u, word: m[1], snippet: plain.slice(Math.max(0, at - 30), at + m[0].length + 30).replace(/\s+/g, ' ').trim() });
    }
  }
  return out;
}
