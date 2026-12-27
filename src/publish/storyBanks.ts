// Question banks between Midline and Storyline.
//
// Storyline keeps a bank's questions outside the scenes, in a scene of its own
// under quizMgr/bankLst, and puts a "draw" slide (root element bankSld) where
// learners meet them. Midline keeps the questions in the course, at that
// place, with a QuestionBank that says how many each learner gets.
//
// To save, each bank is folded back into one stand-in slide: the code that
// writes scenes, the menu and the summary then handles it like any slide.
import type { Project, QuestionBank, Slide, StorySource } from '../schema/types';
import { bankWant } from '../engine/banks';
import { redrawBank } from '../engine/redraws';
import { pinScenes } from '../engine/scenes';
import { fingerprint } from './storyPrint';
import { Edits, attrOf, innerOf, kidOf, readSpans, type Span } from './xmlSpans';

const ZERO = '00000000-0000-0000-0000-000000000000';

// ---------- reading ----------
export interface DrawSlide {
  g: string;
  name: string;
  bankG: string;
  count: number;       // -1 = the whole bank
  random: boolean;
  always: Set<string>; // question slides every learner gets
  never: Set<string>;  // left out of the draw
  linked: Set<string>; // questions that stay below the one above them
  top?: string;        // the question locked to the top of the draw
  bottom?: string;     // and to the bottom
}

// Storyline's words for a lock (read from a file made in Storyline, Dec 2026):
// "blw" is tied to the question below, "abv" to the one above, and the middle
// of a chain is "above, below". On the first question "abv" locks it to the
// top of the draw, and on the last "blw" locks it to the bottom.
const ABOVE = /abv|above/, BELOW = /blw|below/;
const linkWord = (above: boolean, below: boolean) => (above && below ? 'above, below' : above ? 'abv' : below ? 'blw' : 'none');

export function readDraw(el: Element): DrawSlide {
  const list = Array.from(el.children).find((k) => k.localName === 'questionLst');
  const items = Array.from(list?.children ?? []);
  const linkOf = (i: Element | undefined) => i?.getAttribute('link') ?? '';
  const gOf = (i: Element | undefined) => i?.getAttribute('sldG') ?? '';
  const last = items[items.length - 1];
  const named = (attr: string) => new Set(items.filter((i) => i.getAttribute(attr) === 'true').map((i) => i.getAttribute('sldG') ?? ''));
  return {
    g: el.getAttribute('g') ?? '', name: el.getAttribute('name') || 'Draw from question bank', bankG: el.getAttribute('bankG') ?? '',
    count: Number(el.getAttribute('incCnt') ?? -1) || -1, random: el.getAttribute('rnd') !== 'false',
    always: named('inc'), never: named('exc'), linked: new Set(items.filter((x, i) => i > 0 && (ABOVE.test(linkOf(x)) || BELOW.test(linkOf(items[i - 1])))).map(gOf)),
    ...(ABOVE.test(linkOf(items[0])) ? { top: gOf(items[0]) } : {}), ...(BELOW.test(linkOf(last)) ? { bottom: gOf(last) } : {})
  };
}

// The question slides a draw can give (in the bank's order).
export function drawPool(d: DrawSlide, slides: string[]): string[] {
  const live = slides.filter((g) => !d.never.has(g));
  if (d.random || d.count < 1 || d.count >= live.length) return live;
  // Not random: the first ones, plus those that always show.
  const first = live.filter((g) => !d.always.has(g)).slice(0, Math.max(0, d.count - live.filter((g) => d.always.has(g)).length));
  return live.filter((g) => d.always.has(g) || first.includes(g));
}

// `all` can hold questions only another draw from the bank gives; `pool` is
// what this one gives.
export function bankOf(d: DrawSlide, name: string, all: { id: string; g: string }[], uid: (prefix: string) => string, pool?: string[], links = true): QuestionBank {
  const members = pool ? all.filter((m) => pool.includes(m.g)) : all;
  const always = members.filter((m) => d.always.has(m.g)), free = members.filter((m) => !d.always.has(m.g));
  const partial = d.random && d.count > 0 && d.count < members.length;
  const bank: QuestionBank = { id: uid('bank'), name, slideIds: all.map((m) => m.id), draw: partial ? d.count : 0, shuffle: d.random };
  if (members.length < all.length) bank.never = all.filter((m) => !members.includes(m)).map((m) => m.id);
  const linked = links ? members.filter((m, i) => i > 0 && d.linked.has(m.g)).map((m) => m.id) : [];
  if (linked.length) bank.linked = linked;
  // Locked to an end: the question keeps its place while the rest are mixed.
  // Midline has that only when the whole bank shows.
  const ends = links && d.random && !partial ? members.filter((m, i) => (i === 0 && d.top === m.g) || (i === members.length - 1 && d.bottom === m.g)).map((m) => m.id) : [];
  if (ends.length) bank.locked = ends;
  // Questions that always show stand outside a group that holds the rest.
  if (partial && always.length && free.length) bank.groups = [{ id: uid('grp'), name: 'Drawn at random', slideIds: free.map((m) => m.id), draw: Math.max(1, d.count - always.length) }];
  return bank;
}

export const bankPrint = (b: QuestionBank) => fingerprint({ name: b.name, slideIds: b.slideIds, draw: b.draw, shuffle: b.shuffle, locked: b.locked ?? [], groups: (b.groups ?? []).map((g) => [g.slideIds, g.draw]), ...(b.never?.length ? { never: b.never } : {}), ...(b.linked?.length ? { linked: b.linked } : {}) });

// ---------- writing ----------
export interface Draw {
  stub: string;     // id of the stand-in slide
  g: string;        // the draw slide
  bankG: string;
  bank: QuestionBank;
  members: string[]; // Midline slide ids, in course order
  again?: string;   // a further draw from a bank: the slide's name
  isNew: boolean;
  changed: boolean;
}
export interface FoldedBanks {
  project: Project;      // each bank is one stand-in slide
  src: StorySource | null;
  ids: Map<string, string>; // slide id -> g, stand-ins included
  draws: Draw[];
  gone: NonNullable<StorySource['banks']>;
  notes: string[];
}
const stubId = (bankId: string) => `bank:${bankId}`;
export const isDrawStub = (s: { id: string; drawAgain?: unknown }) => !!s.drawAgain || s.id.startsWith('bank:');

export function foldBanks(p: Project, src: StorySource | null, ids: Map<string, string>, guid: () => string): FoldedBanks {
  const mine = src?.banks ?? [];
  if (!p.banks?.length && !mine.length) return { project: p, src, ids, draws: [], gone: [], notes: [] };
  const notes: string[] = [];
  const all = new Map(ids);
  const claimed = new Set<string>();
  const draws: Draw[] = [];
  const course = p.slides.filter((s) => !s.master && !s.lightbox && !s.drawAgain);
  for (const bank of p.banks ?? []) {
    const members = course.filter((s) => bank.slideIds.includes(s.id) && !claimed.has(s.id)).map((s) => s.id);
    if (!members.length) continue;
    members.forEach((id) => claimed.add(id));
    const old = mine.find((b) => b.id === bank.id);
    const d: Draw = { stub: stubId(bank.id), g: old?.g ?? guid(), bankG: old?.bankG ?? guid(), bank, members, isNew: !old, changed: !old || bankPrint({ ...bank, slideIds: members }) !== old.print };
    all.set(d.stub, d.g);
    draws.push(d);
  }
  // Further draws keep the slide they have in the course.
  const again = new Map<string, Draw>();
  for (const s of p.slides) {
    const from = s.drawAgain && !s.master ? draws.find((d) => !d.again && d.bank.id === s.drawAgain!.bankId) : undefined;
    if (!from) continue;
    const old = mine.find((b) => b.again && b.id === s.id);
    const bank = redrawBank(p, s)!;
    const d: Draw = { stub: s.id, g: old?.g ?? all.get(s.id) ?? guid(), bankG: from.bankG, bank, members: from.members, again: s.name, isNew: !old, changed: !old || old.name !== s.name || bankPrint({ ...bank, slideIds: from.members }) !== old.print };
    all.set(s.id, d.g);
    again.set(s.id, d);
  }
  draws.push(...again.values());
  const homes: Project = { ...p, slides: p.slides.map((s) => ({ ...s })) };
  pinScenes(homes);
  const stubOf = new Map(draws.filter((d) => !d.again).map((d) => [d.members[0], d]));
  const slides = homes.slides.flatMap((s): Slide[] => {
    const d = stubOf.get(s.id);
    if (d) return [{ id: d.stub, name: drawName(d), width: s.width, height: s.height, layers: [], triggers: [], ...(s.sceneId ? { sceneId: s.sceneId } : {}) }];
    if (s.drawAgain) return again.has(s.id) ? [{ ...s, layers: [], triggers: [] }] : [];
    return claimed.has(s.id) ? [] : [s];
  });
  const inBanks = new Set(mine.flatMap((b) => b.slideIds));
  const placeOf = (b: { id: string; again?: boolean }) => (b.again ? b.id : stubId(b.id));
  for (const b of mine) all.set(placeOf(b), b.g);
  return {
    project: { ...homes, slides }, ids: all, draws, notes,
    src: src && { ...src, slides: [...src.slides.filter((s) => !inBanks.has(s.id)), ...mine.map((b) => ({ id: placeOf(b), g: b.g, print: '' }))] },
    gone: mine.filter((b) => !draws.some((d) => d.bank.id === b.id))
  };
}
const drawName = (d: { bank: QuestionBank; again?: string }) => d.again || `Draw from ${d.bank.name}`;

// The questions a draw can give.
const shown = (d: Draw) => d.members.filter((id) => !d.bank.never?.includes(id));

// What a bank asks for, in Storyline's terms: a count, and the questions that
// always show.
function askOf(d: Draw): { want: number; always: Set<string>; random: boolean; notes: string[] } {
  const { bank } = d;
  const members = shown(d);
  const notes: string[] = [];
  const want = bankWant(bank, members);
  const always = new Set((bank.locked ?? []).filter((id) => members.includes(id)));
  // The first and the last question can hold their place in Storyline too.
  const whole = want >= members.length;
  if (bank.shuffle && [...always].some((id) => !whole || (id !== members[0] && id !== members[members.length - 1]))) notes.push(`the bank "${bank.name}" keeps some slides in place; in Storyline they always show, but at a random place`);
  const groups = (bank.groups ?? []).filter((g) => g.slideIds.length);
  if (groups.length) {
    const partial = groups.filter((g) => g.draw > 0 && g.draw < g.slideIds.filter((id) => members.includes(id)).length);
    const drawn = new Set(partial.flatMap((g) => g.slideIds));
    for (const id of members) if (!drawn.has(id)) always.add(id);
    if (partial.length > 1) notes.push(`the bank "${bank.name}" draws from ${partial.length} groups; it was saved as one draw of ${want}, so make a bank for each group in Storyline to keep their own counts`);
  }
  // Storyline draws at random only together with a random order.
  const random = bank.shuffle || want < members.length;
  if (random && !bank.shuffle) notes.push(`the questions drawn from the bank "${bank.name}" come in random order in Storyline`);
  return { want, always: want < members.length ? always : new Set(), random, notes };
}

// Each question's lock, in the draw's order.
function linkWords(d: Draw, ends: { top?: boolean; bottom?: boolean } = {}): Map<string, string> {
  const ids = shown(d), last = ids.length - 1;
  const tied = new Set(d.bank.linked ?? []);
  const held = new Set(d.bank.shuffle && bankWant(d.bank, ids) >= ids.length ? d.bank.locked ?? [] : []);
  return new Map(ids.map((id, i) => [id, linkWord(
    i > 0 ? tied.has(id) : held.has(id) || !!ends.top,
    i < last ? tied.has(ids[i + 1]) : i > 0 && (held.has(id) || !!ends.bottom)
  )]));
}
const question = (g: string, inc: boolean, exc: boolean, guid: () => string, link = 'none') => `<bankSld g="${guid()}" verG="${guid()}" sldG="${g}" inc="${inc}" exc="${exc}" link="${link}" />`;
const never = (d: Draw, id: string) => !!d.bank.never?.includes(id);

export interface DrawParts { layoutG: string; triggers: string; xa: (s: string) => string; width: number; height: number; guid: () => string }
export function drawSlideXml(d: Draw, ids: Map<string, string>, o: DrawParts): { xml: string; notes: string[] } {
  const ask = askOf(d);
  const gv = () => `g="${o.guid()}" verG="${o.guid()}"`;
  const rect = '<cropRect l="0" t="0" r="0" b="0" />';
  const links = linkWords(d);
  const list = d.members.map((id) => question(ids.get(id)!, ask.always.has(id), never(d, id), o.guid, links.get(id))).join('');
  // The count is written out when some are never shown: "all" (-1) may count
  // those too, toward the most points the quiz can give.
  return {
    notes: ask.notes,
    xml: `<?xml version="1.0" encoding="utf-8" standalone="yes"?><bankSld g="${d.g}" verG="${o.guid()}" timeManagerVisibilityLocked="true" typeName="" id="0" state="0" showMasterSp="false" name="${o.xa(drawName(d))}" role="" resetMode="auto" layoutG="${o.layoutG}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" assetG="${ZERO}" backVis="trans" layoutType="Content" hideToc="false" advMode="user" linkType="none" showInReview="true" includeInSlideCounts="true" zoomTransDur="1000" useNextTrans="true" bankG="${d.bankG}" incCnt="${ask.want < d.members.length ? ask.want : -1}" rnd="${ask.random}" sync="false"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><sz w="0" h="0" /><bg /><shapeLst /><trigLst>${o.triggers}</trigLst><localizedName /><trans /><note /><szCalc mode="scale" fillA="tl" v="2">${rect}<currSz w="${o.width}" h="${o.height}" /><lastSz w="${o.width}" h="${o.height}" /></szCalc><thumb g="${o.guid()}" sz="300" /><localizedNote /><panTime ${gv()} timeManagerVisibilityLocked="false" typeName="" hide="false" lock="false"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="0" /></panTime><panRect g="${o.guid()}"><rect l="0" t="0" r="0" b="0" /></panRect><questionLst>${list}</questionLst><excLst /></bankSld>`
  };
}

export const drawEntryXml = (g: string, guid: () => string) => `<tocSlideDrawEntry g="${guid()}" verG="${guid()}" refG="${g}" corG="${guid()}" expanded="true" show="false"><entryLst /><localizedName /></tocSlideDrawEntry>`;

// A draw slide the file has, with the changes made here. Questions Midline
// left out (set to never show) keep their entries.
export function patchDraw(xml: string, d: Draw, ids: Map<string, string>, known: Set<string>, xa: (s: string) => string, guid: () => string): { xml: string; notes: string[] } {
  const ask = askOf(d);
  const root = readSpans(xml).kids.find((k) => k.name === 'bankSld');
  const list = kidOf(root, 'questionLst');
  if (!root || !list) throw new Error('a question draw in the file could not be read');
  const e = new Edits(xml);
  const by = new Map(list.kids.map((k) => [attrOf(xml, k, 'sldG') ?? '', k]));
  const mine = new Set(d.members.map((id) => ids.get(id)!));
  const others = list.kids.filter((k) => { const g = attrOf(xml, k, 'sldG') ?? ''; return !mine.has(g) && !known.has(g); });
  e.attrs(root, { incCnt: ask.want < d.members.length || others.length ? String(ask.want) : '-1', rnd: String(ask.random), ...(d.again ? { name: xa(d.again) } : {}) });
  // A question locked to an end of a draw that shows only some of the bank has
  // no place in Midline, so that lock stays as the file has it.
  const partial = ask.want < shown(d).length;
  const holds = (k: Span | undefined, id: string | undefined, word: RegExp) => partial && !!k && !!id && attrOf(xml, k, 'sldG') === ids.get(id) && word.test(attrOf(xml, k, 'link') ?? '');
  const mineShown = shown(d);
  const links = linkWords(d, { top: holds(list.kids[0], mineShown[0], ABOVE), bottom: holds(list.kids[list.kids.length - 1], mineShown[mineShown.length - 1], BELOW) });
  const linkOf = (id: string) => links.get(id) ?? 'none';
  const set = (k: Span, inc: boolean, exc: boolean, link: string) => { const one = xml.slice(k.start, k.end); return one.replace(/(\slink=")[^"]*"/, `$1${link}"`).replace(/(\sinc=")[^"]*"/, `$1${inc}"`).replace(/(\sexc=")[^"]*"/, `$1${exc}"`); };
  e.inner(list, d.members.map((id) => { const g = ids.get(id)!, k = by.get(g); return k ? set(k, ask.always.has(id), never(d, id), linkOf(id)) : question(g, ask.always.has(id), never(d, id), guid, linkOf(id)); }).join('') + others.map((k) => xml.slice(k.start, k.end)).join(''));
  return { xml: e.apply(), notes: ask.notes };
}

// The banks in story.xml: which questions each holds, new ones added, and the
// ones taken apart here emptied.
export function writeBanks(story: string, f: FoldedBanks, known: Set<string>, partId: (g: string) => string, xa: (s: string) => string, guid: () => string): string {
  if (!f.draws.length && !f.gone.length) return story;
  const quizMgr = () => kidOf(readSpans(story).kids.find((k) => k.name === 'story'), 'quizMgr');
  if (!kidOf(quizMgr(), 'bankLst')) {
    const e = new Edits(story);
    const at = quizMgr();
    if (!at) throw new Error('The Storyline file has no place for question banks.');
    e.insert((kidOf(at, 'defaults')?.end) ?? at.openEnd, '<bankLst></bankLst>');
    story = e.apply();
  }
  const list = kidOf(quizMgr(), 'bankLst')!;
  const knownIds = new Set([...known].map(partId));
  const e = new Edits(story);
  let added = '';
  const fill = (g: string, want: string[], name?: string) => {
    const scene = list.kids.find((k) => attrOf(story, k, 'g') === g);
    const box = kidOf(scene, 'sldIdLst');
    if (!scene || !box) return false;
    const have = box.kids.map((k) => innerOf(story, k).trim());
    const next = [...want, ...have.filter((x) => !want.includes(x) && !knownIds.has(x))];
    if (next.join() !== have.join()) e.inner(box, next.map((x) => `<sldId>${x}</sldId>`).join(''));
    if (name !== undefined) e.attrs(scene, { name: xa(name) });
    return true;
  };
  for (const d of f.draws) {
    if (!d.changed || d.again) continue;
    const want = d.members.map((id) => partId(f.ids.get(id)!));
    const was = f.src?.banks?.find((b) => b.id === d.bank.id);
    if (fill(d.bankG, want, was && was.name !== d.bank.name ? d.bank.name : undefined)) continue;
    added += `<scene g="${d.bankG}" verG="${guid()}" name="${xa(d.bank.name)}" desc="" primaryId="${ZERO}" sceneType="scene" collapse="false" drawG="${ZERO}"><sldIdLst>${want.map((x) => `<sldId>${x}</sldId>`).join('')}</sldIdLst><localizedName /><bankProps g="${guid()}" verG="${guid()}" rand="false" include="-1" /></scene>`;
  }
  // A bank that is still drawn from keeps its questions.
  const drawn = new Set(f.draws.map((d) => d.bankG));
  for (const b of f.gone) if (!drawn.has(b.bankG)) fill(b.bankG, []);
  if (added) {
    if (list.closeStart === list.openEnd && list.end === list.openEnd) e.inner(list, added);
    else e.insert(list.closeStart, added);
  }
  story = e.apply();
  // A quiz lists the draw, not each question it can give.
  // A further draw counts in the quiz it was put in, or in the one that has the
  // bank's first draw when the course has no quizzes of its own.
  for (const d of f.draws.filter((x) => x.isNew && !x.again)) story = swapItems(story, d.members.map((id) => f.ids.get(id)!), [d.g]);
  const quizzes = f.project.quizzes;
  for (const d of f.draws.filter((x) => x.isNew && x.again)) {
    if (quizzes?.length && !quizzes.some((q) => q.slideIds.includes(d.stub))) continue;
    const first = f.draws.find((x) => !x.again && x.bankG === d.bankG)!;
    if (!story.includes(`<item>${d.g}</item>`)) story = swapItems(story, [first.g], [first.g, d.g]);
  }
  for (const b of f.gone) story = swapItems(story, [b.g], b.again ? [] : b.slideIds.map((id) => f.ids.get(id)).filter((g): g is string => !!g));
  return story;
}
// In every quiz that lists one of these, lists the others in its place.
export function swapItems(xml: string, from: string[], to: string[]): string {
  return xml.replace(/<questionIdLst>(.*?)<\/questionIdLst>/gs, (all, inner: string) => {
    const items = [...inner.matchAll(/<item>([^<]*)<\/item>/g)].map((m) => m[1].trim());
    const at = items.findIndex((g) => from.includes(g));
    if (at < 0) return all;
    const next = [...items.slice(0, at), ...to, ...items.slice(at)].filter((g, i, l) => (to.includes(g) || !from.includes(g)) && l.indexOf(g) === i);
    return `<questionIdLst>${next.map((g) => `<item>${g}</item>`).join('')}</questionIdLst>`;
  });
}
