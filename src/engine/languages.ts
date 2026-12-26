// One course in several languages.
//
// The project itself is the course in its original language. Each other
// language keeps only what differs, as a list of values by slot: a text, a
// picture, a caption file, when an object appears, the Resources list.
// Everything without a value of its own is the original's, so a change to a
// slide reaches every language at once.
//
// While the author works in another language the project is switched to it in
// place (enterLanguage) with the original's values set aside in
// `project.viewing`; leaveLanguage finds what is different, keeps it for that
// language and puts the original back. A file, a save or a published course
// is never left in that state: everything that leaves the editor goes through
// sourceView first.
import type { Block, CourseLanguage, Project, Slide, SlideTimeline } from '../schema/types';
import { defaultPlayerSettings } from '../schema/factory';
import { TEXT_KEYS, TEXT_LISTS, applyTranslations, collectText, type ApplyResult, type TextUnit } from '../publish/courseText';
import { MORE_LANGUAGES, PLAYER_LANGUAGES, languageLabels, playerLanguage } from '../runtime/playerLabels';

export type SlotKind = 'text' | 'media' | 'timing' | 'place' | 'player' | 'resources';

export interface Slot {
  id: string;
  kind: SlotKind;
  // The course text this slot holds: a unit's id is this, or starts with it.
  unit?: string;
  get: () => unknown;          // null when there is none
  set: (value: unknown) => void; // null takes it away
  // Only a change to something the original has belongs to one language. New
  // here, it is new in every language.
  needsOriginal?: boolean;
}

const RTL_CODES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'yi', 'dv', 'sd', 'ug']);
const isRtlCode = (code: string) => RTL_CODES.has(code.toLowerCase().split('-')[0]);

const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

// A deep copy that shares its strings: pictures and sound are long ones, and
// structuredClone would copy each of them.
function copy<T>(v: T): T {
  if (Array.isArray(v)) return v.map(copy) as T;
  if (!v || typeof v !== 'object' || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) as T;
}

const asText = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

type Bag = Record<string, any>;

function field(id: string, kind: SlotKind, holder: Bag, key: string, unit?: string): Slot {
  return {
    id, kind, unit,
    get: () => holder[key] ?? null,
    set: (v) => { if (v === null || v === undefined) delete holder[key]; else holder[key] = copy(v); }
  };
}

// Files a block shows or plays, listed by type so that one added in a single
// language is still seen as that language's own.
const MEDIA: Partial<Record<Block['type'], string[]>> = {
  image: ['src'],
  statement: ['imageSrc'],
  video: ['src', 'poster', 'captionsVtt', 'captionsLabel', 'captionsLang', 'trimStart', 'trimEnd'],
  audio: ['src'],
  labeledGraphic: ['src'],
  panorama: ['src'],
  marker: ['iconSrc'],
  slider: ['knobImage'],
  code: ['html', 'css', 'js', 'web']
};

const hasIds = (list: unknown[]): boolean => list.length > 0 && list.every((x) => x !== null && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string');

function holdsText(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(holdsText);
  if (!v || typeof v !== 'object') return false;
  return Object.entries(v).some(([k, x]) => (typeof x === 'string' ? TEXT_KEYS.has(k) : holdsText(x)));
}

// `path` is where the value is now; `key` names it by its choices' and
// cards' own ids, so reordering them does not move their translations.
function propSlots(node: Bag, path: string, key: string, out: Slot[]): void {
  for (const [k, v] of Object.entries(node)) {
    if (k === 'blocks') continue; // a group's children are blocks of their own
    const at = `${path}${k}`;
    const id = `${key}${k}`;
    if (typeof v === 'string') { if (TEXT_KEYS.has(k)) out.push(field(id, 'text', node, k, at)); }
    else if (Array.isArray(v)) {
      if (hasIds(v)) v.forEach((x, i) => propSlots(x, `${at}.${i}.`, `${id}.#${x.id}.`, out));
      // Nothing to tell the entries apart by: the list is one value.
      else if (TEXT_LISTS.has(k) || holdsText(v)) out.push(field(id, 'text', node, k, at));
    } else if (v && typeof v === 'object') propSlots(v, `${at}.`, `${id}.`, out);
  }
  // Text runs longer in some languages, and right to left in others.
  if (typeof node.fontSize === 'number') {
    out.push(field(`${key}fontSize`, 'place', node, 'fontSize'));
    if (typeof node.html === 'string') for (const k of ['align', 'rtl']) out.push(field(`${key}${k}`, 'place', node, k));
  }
}

function timelineSlots(holder: { timeline?: SlideTimeline }, key: string, out: Slot[]): void {
  // The length comes first: it makes the timeline, or takes it away.
  out.push({
    id: `${key}duration`, kind: 'timing',
    get: () => holder.timeline?.duration ?? null,
    set: (v) => {
      if (typeof v !== 'number') delete holder.timeline;
      else if (holder.timeline) holder.timeline.duration = v;
      else holder.timeline = { duration: v, autoAdvance: false };
    }
  });
  for (const k of ['narrationSrc', 'captionsVtt'] as const) {
    out.push({
      id: `${key}${k}`, kind: 'media',
      get: () => holder.timeline?.[k] ?? null,
      set: (v) => { if (!holder.timeline) return; if (typeof v === 'string') holder.timeline[k] = v; else delete holder.timeline[k]; }
    });
  }
  for (const cue of holder.timeline?.cues ?? []) out.push(field(`${key}cue.${cue.id}`, 'timing', cue as unknown as Bag, 'time'));
}

function blockSlots(b: Block, slideId: string, out: Slot[]): void {
  const key = `${slideId}|${b.id}|`;
  if (b.type !== 'code') propSlots(b.props as unknown as Bag, key, key, out);
  for (const k of MEDIA[b.type] ?? []) out.push(field(`${key}${k}`, 'media', b.props as unknown as Bag, k));
  const bag = b as unknown as Bag;
  out.push(field(`${key}@audio`, 'media', bag, 'audio'));
  out.push(field(`${key}@accLabel`, 'text', bag, 'accLabel'));
  for (const [state, look] of Object.entries({ ...b.stateStyles, ...b.customStates })) {
    if (look?.src) out.push(field(`${key}@state.${state}`, 'media', look as Bag, 'src'));
  }
  const sized = b.type !== 'symbol'; // a symbol's size belongs to the symbol
  out.push({
    id: `${key}@place`, kind: 'place',
    get: () => (sized ? { x: b.x, y: b.y, w: b.w, h: b.h } : { x: b.x, y: b.y }),
    set: (v) => { if (v) Object.assign(b, v); }
  });
  out.push({
    id: `${key}@timing`, kind: 'timing', needsOriginal: true,
    get: () => (b.timing ? { start: b.timing.start, ...(b.timing.end !== undefined ? { end: b.timing.end } : {}), ...(b.timing.paragraphs ? { paragraphs: b.timing.paragraphs } : {}) } : null),
    set: (v) => { if (!v || !b.timing) return; delete b.timing.end; Object.assign(b.timing, structuredClone(v)); }
  });
  out.push({
    id: `${key}@motion`, kind: 'timing', needsOriginal: true,
    get: () => (b.motion ? { start: b.motion.start, duration: b.motion.duration } : null),
    set: (v) => { if (v && b.motion) Object.assign(b.motion, v); }
  });
  if (b.type === 'group') for (const child of (b.props as { blocks: Block[] }).blocks) blockSlots(child, slideId, out);
}

function slideSlots(slide: Slide): Slot[] {
  const out: Slot[] = [];
  const bag = slide as unknown as Bag;
  out.push(field(`${slide.id}||name`, 'text', bag, 'name', `${slide.id}||name`));
  out.push(field(`${slide.id}||notes`, 'text', bag, 'notes', `${slide.id}||notes`));
  out.push({
    id: `${slide.id}||menu`, kind: 'text', unit: `${slide.id}||menu`,
    get: () => slide.menu?.title ?? null,
    set: (v) => { if (typeof v === 'string') slide.menu = { ...slide.menu, title: v }; else if (slide.menu) delete slide.menu.title; }
  });
  timelineSlots(slide, `${slide.id}||@timeline.`, out);
  for (const layer of slide.layers) {
    timelineSlots(layer, `${slide.id}||@layer.${layer.id}.`, out);
    for (const b of layer.blocks) blockSlots(b, slide.id, out);
  }
  return out;
}

// Everything in the course that can be different in another language.
export function languageSlots(project: Project): Slot[] {
  const out: Slot[] = [];
  const bag = project as unknown as Bag;
  out.push(field('||title', 'text', bag, 'title', '||title'));
  for (const sc of project.scenes ?? []) out.push(field(`scene:${sc.id}||name`, 'text', sc as unknown as Bag, 'name', `scene:${sc.id}||name`));
  const player = project.player as unknown as Bag | undefined;
  if (player) {
    for (const k of ['language', 'labels', 'rtl', 'tabs', 'logo', 'logoAlt']) out.push(field(`player||${k}`, 'player', player, k));
    for (const k of ['next', 'back', 'submit']) out.push(field(`player||${k}`, 'player', player[k], 'label'));
    if (player.presenter) for (const k of ['name', 'title', 'bio']) out.push(field(`presenter||${k}`, 'text', player.presenter, k, `presenter||${k}`));
  }
  out.push(field('||resources', 'resources', bag, 'resources'));
  out.push(field('||glossary', 'resources', bag, 'glossary'));
  for (const slide of project.slides) out.push(...slideSlots(slide));
  // Older files can hold two objects with one id.
  const seen = new Map<string, number>();
  for (const s of out) {
    const n = (seen.get(s.id) ?? 0) + 1;
    seen.set(s.id, n);
    if (n > 1) s.id = `${s.id}~${n}`;
  }
  return out;
}

const languageOf = (project: Project, code: string): CourseLanguage | undefined => project.languages?.find((l) => l.code === code);

function fill(project: Project, language: CourseLanguage): void {
  for (const s of languageSlots(project)) if (s.id in language.values) s.set(language.values[s.id]);
}

// ---------- in the editor ----------

export function enterLanguage(project: Project, code: string): boolean {
  if (project.viewing) leaveLanguage(project);
  const language = languageOf(project, code);
  if (!language) return false;
  const source: Record<string, unknown> = {};
  for (const s of languageSlots(project)) source[s.id] = copy(s.get());
  fill(project, language);
  project.viewing = { code, source };
  return true;
}

// `touched` are slots whose text was just translated: they count as done and
// up to date even when the words are the same in both languages.
export function leaveLanguage(project: Project, touched?: Set<string>): void {
  const view = project.viewing;
  if (!view) return;
  delete project.viewing;
  const language = languageOf(project, view.code);
  const slots = languageSlots(project);
  const here = new Set(slots.map((s) => s.id));
  for (const s of slots) {
    if (!(s.id in view.source)) continue; // added while in this language: in every language
    const now = s.get();
    const original = view.source[s.id];
    if (s.needsOriginal && original === null) continue;
    if (language) {
      const had = s.id in language.values;
      if (touched?.has(s.id) || !same(now, original)) {
        if (!had || touched?.has(s.id) || !same(language.values[s.id], now)) {
          language.values[s.id] = copy(now);
          if (s.kind === 'text') language.seen = { ...language.seen, [s.id]: asText(original) };
        }
      } else if (had && !same(language.values[s.id], now)) {
        delete language.values[s.id];
        delete language.seen?.[s.id];
      }
    }
    if (!same(now, original)) s.set(original);
  }
  // What was deleted while in this language needs no value any more.
  if (language) for (const id of Object.keys(language.values)) if (!here.has(id)) { delete language.values[id]; delete language.seen?.[id]; }
}

// Slides deleted since then leave their translations behind.
function withoutGone(project: Project): Project {
  if (!project.languages?.length) return project;
  const here = new Set(languageSlots(project).map((s) => s.id));
  if (project.languages.every((l) => Object.keys(l.values).every((id) => here.has(id)))) return project;
  const only = <T,>(bag: Record<string, T>) => Object.fromEntries(Object.entries(bag).filter(([id]) => here.has(id)));
  return { ...project, languages: project.languages.map((l) => ({ ...l, values: only(l.values), ...(l.seen ? { seen: only(l.seen) } : {}) })) };
}

// The course as it is kept: in its original language. The project itself when
// it already is.
export function sourceView(project: Project): Project {
  if (!project.viewing) return withoutGone(project);
  const out = copy(project);
  leaveLanguage(out);
  return out;
}

// The course in one language, on its own.
export function inLanguage(project: Project, code: string | null): Project {
  const source = sourceView(project);
  const language = code ? languageOf(source, code) : undefined;
  if (!source.languages) return source;
  const { languages: _all, ...rest } = source;
  if (!language) return rest;
  const out = copy(rest) as Project;
  fill(out, language);
  return out;
}

// What is being edited, on its own: for output in one language, such as a
// video.
export const shownLanguage = (project: Project): Project => (project.viewing ? inLanguage(project, project.viewing.code) : inLanguage(project, null));

// ---------- the list of languages ----------

export const sourceCode = (project: Project): string => {
  const was = project.viewing?.source['player||language'];
  return (project.viewing ? (typeof was === 'string' ? was : undefined) : project.player?.language) || 'en';
};

// The learner's menu shows the part before the brackets, such as "(Spanish)";
// the author's lists show both.
export const languageName = (code: string): string => [...PLAYER_LANGUAGES, ...MORE_LANGUAGES].find((l) => l.code === code)?.name ?? code;
export const ownName = (name: string): string => name.replace(/\s*\([^)]*\)\s*$/, '') || name;

export function addLanguage(project: Project, code: string, name = languageName(code)): boolean {
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(code) || languageOf(project, code) || code === sourceCode(project)) return false;
  if (!project.player) project.player = defaultPlayerSettings();
  const values: Record<string, unknown> = { 'player||language': code };
  // The player's own words, where Midline has them in this language.
  if (playerLanguage(code)) {
    const words = languageLabels(code);
    Object.assign(values, { 'player||next': words.next, 'player||back': words.back, 'player||submit': words.submit, 'player||labels': null });
  }
  values['player||rtl'] = isRtlCode(code);
  project.languages = [...(project.languages ?? []), { code, name, values }];
  return true;
}

export function removeLanguage(project: Project, code: string): void {
  if (project.viewing?.code === code) leaveLanguage(project);
  project.languages = project.languages?.filter((l) => l.code !== code);
  if (!project.languages?.length) delete project.languages;
}

// ---------- translating ----------

const slotOfUnit = (slots: Slot[]) => {
  const byUnit = new Map(slots.filter((s) => s.unit).map((s) => [s.unit!, s]));
  return (id: string): Slot | undefined => {
    for (let at = id; at; at = at.slice(0, Math.max(0, at.lastIndexOf('.')))) { const s = byUnit.get(at); if (s) return s; }
    return undefined;
  };
};

export interface LanguageStatus { units: TextUnit[]; missing: TextUnit[]; changed: TextUnit[] }

// Which of the original's texts have no translation, and which were changed
// after they were translated.
export function languageStatus(project: Project, code: string): LanguageStatus {
  const source = sourceView(project);
  const language = languageOf(source, code);
  const units = collectText(source);
  const find = slotOfUnit(languageSlots(source));
  const missing: TextUnit[] = [], changed: TextUnit[] = [];
  for (const u of units) {
    const s = find(u.id);
    if (!language || !s || !(s.id in language.values)) missing.push(u);
    else if (language.seen?.[s.id] !== undefined && language.seen[s.id] !== asText(s.get())) changed.push(u);
  }
  return { units, missing, changed };
}

// Put translations (by unit id, as exported) into one language.
export function translateInto(project: Project, code: string, translations: Map<string, string>): ApplyResult {
  const back = project.viewing?.code;
  if (!enterLanguage(project, code)) return { applied: 0, missing: [...translations.keys()] };
  const slots = languageSlots(project);
  const find = slotOfUnit(slots);
  const res = applyTranslations(project, translations);
  const missed = new Set(res.missing);
  const touched = new Set<string>();
  const byId = new Map(slots.map((s) => [s.id, s]));
  for (const id of translations.keys()) {
    const s = missed.has(id) ? undefined : find(id);
    if (!s) continue;
    touched.add(s.id);
    // Words that read right to left start from the right.
    if (isRtlCode(code) && s.id.endsWith('html')) {
      const at = s.id.slice(0, -4);
      if (!byId.get(`${at}rtl`)?.get()) {
        byId.get(`${at}rtl`)?.set(true);
        const align = byId.get(`${at}align`);
        if (align?.get() === 'left') align.set('right');
      }
    }
  }
  leaveLanguage(project, touched);
  if (back) enterLanguage(project, back);
  return res;
}

// ---------- matching the original again ----------

const onSlide = (id: string, slideId: string) => id.startsWith(`${slideId}|`);

// How many things of each kind are different here from the original.
export function ownCounts(project: Project, slideId: string): Record<SlotKind, number> {
  const out: Record<SlotKind, number> = { text: 0, media: 0, timing: 0, place: 0, player: 0, resources: 0 };
  const source = project.viewing?.source;
  const slide = project.slides.find((s) => s.id === slideId);
  if (!source || !slide) return out;
  for (const s of slideSlots(slide)) if (s.id in source && !(s.needsOriginal && source[s.id] === null) && !same(s.get(), source[s.id])) out[s.kind]++;
  return out;
}

export function matchOriginal(project: Project, slideId: string, kind: SlotKind): void {
  const source = project.viewing?.source;
  if (!source) return;
  for (const s of languageSlots(project)) if (s.kind === kind && onSlide(s.id, slideId) && s.id in source) s.set(source[s.id]);
}

// ---------- copies and moves ----------

function eachBag(project: Project, fn: (bag: Record<string, unknown>) => void): void {
  for (const l of project.languages ?? []) { fn(l.values); if (l.seen) fn(l.seen); }
  if (project.viewing) fn(project.viewing.source);
}

// A copied slide comes with its translations.
export function carrySlide(project: Project, from: Slide, to: Slide): void {
  if (!project.languages?.length) return;
  const a = slideSlots(from), b = slideSlots(to);
  if (a.length !== b.length) return;
  eachBag(project, (bag) => a.forEach((s, i) => { if (s.id in bag) bag[b[i].id] = copy(bag[s.id]); }));
}

// A copied or moved object does too. dx, dy: how far it is from where it was.
export function carryBlock(project: Project, fromSlide: string, from: Block, toSlide: string, to: Block, dx = 0, dy = 0): void {
  if (!project.languages?.length) return;
  const a = `${fromSlide}|${from.id}|`, b = `${toSlide}|${to.id}|`;
  if (a !== b) {
    eachBag(project, (bag) => {
      for (const id of Object.keys(bag)) if (id.startsWith(a)) bag[b + id.slice(a.length)] = copy(bag[id]);
    });
  }
  if (dx || dy) shiftBlock(project, toSlide, to.id, dx, dy);
  if (from.type === 'group' && to.type === 'group') {
    const kids = (to.props as { blocks: Block[] }).blocks;
    (from.props as { blocks: Block[] }).blocks.forEach((k, i) => { if (kids[i]) carryBlock(project, fromSlide, k, toSlide, kids[i]); });
  }
}

// An object's place is measured from its group, so it changes for every
// language when the object goes into one or comes out. Coming out of
// `groupId`, it moves by where the group is in each language.
export function shiftBlock(project: Project, slideId: string, blockId: string, dx: number, dy: number, groupId?: string): void {
  eachBag(project, (bag) => {
    const group = groupId ? (bag[`${slideId}|${groupId}|@place`] as { x: number; y: number } | undefined) : undefined;
    const at = bag[`${slideId}|${blockId}|@place`] as { x: number; y: number } | undefined;
    if (at) { at.x += group?.x ?? dx; at.y += group?.y ?? dy; }
  });
}
