// Change one slide of a Storyline file where the author changed it, and
// leave the rest of its XML as Storyline wrote it.
//
// Three things go in: the slide's own XML, what Midline read from it (before)
// and what the project has now (after), plus the slide as storyExport.ts
// would write it now ("fresh"), its pieces marked with the Midline ids they
// were written for and using the file's own ids. Each object that differs is
// changed as narrowly as possible: a move edits its position, new words
// replace its words, and only a change with no narrower form takes the whole
// object from the fresh copy. Objects Midline has no equivalent for are never
// touched. A change that can't be placed safely throws CannotPatch, and
// storyMerge.ts then rebuilds the slide.
import { BRIDGE_MARK } from './storyBridge';
import type { Block, ImageProps, Layer, MultipleChoiceProps, PictureLook, ShapeProps, Slide, StateStyle, Trigger } from '../schema/types';
import type { StoryMaps } from './storyImport';
import { flatBlocks, partId } from './storyExport';
import { tabOrderOf, writeTabOrder } from './storyFocus';
import { easyQuestionChange, matchAreas, patchQuestion } from './storyDrag';
import { picksItself } from './storyPicks';
import { fingerprint, withoutEditorState } from './storyPrint';
import { Edits, attrOf, innerOf, kidOf, readSpans, textOf, walkSpans, withAttr, type Span } from './xmlSpans';

export class CannotPatch extends Error {}
const no = (why: string): never => { throw new CannotPatch(why); };
const ZERO = '00000000-0000-0000-0000-000000000000';
const same = (a: unknown, b: unknown) => fingerprint(a) === fingerprint(b);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Blocks that Storyline holds as several objects, layers or a question.
const COMPOUND = new Set(['multipleChoice', 'matching', 'dragDrop', 'sequence', 'fillBlank', 'results', 'tabs', 'labeledGraphic', 'scenario', 'marker', 'flashcards', 'checklist', 'zoomRegion', 'cursor', 'statement', 'progress', 'table', 'symbol']);
const QUIZ = new Set(['multipleChoice', 'matching', 'dragDrop', 'sequence', 'fillBlank']);
const isGroup = (b: Block) => b.type === 'group';
const membersOf = (b: Block): Block[] => (b.props as { blocks?: Block[] }).blocks ?? [];

// Every block of a layer in slide coordinates, groups opened, each with the
// group it sits in.
interface Placed { block: Block; parent: string | null }
function placed(blocks: Block[], dx = 0, dy = 0, parent: string | null = null): Placed[] {
  return blocks.flatMap((b) => {
    const at = { ...b, x: b.x + dx, y: b.y + dy };
    return isGroup(b)
      ? [{ block: { ...at, props: { ...(b.props as object), blocks: [] } as unknown as Block['props'] }, parent }, ...placed(membersOf(b), at.x, at.y, b.id)]
      : [{ block: at, parent }];
  });
}

// The fields that differ between two versions of a block, props as "props.x".
function changedFields(a: Block, b: Block): Set<string> {
  const out = new Set<string>();
  const A = withoutEditorState(a) as unknown as Record<string, unknown>, B = withoutEditorState(b) as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (k !== 'props' && !same(A[k], B[k])) out.add(k);
  const pa = (A.props ?? {}) as Record<string, unknown>, pb = (B.props ?? {}) as Record<string, unknown>;
  for (const k of new Set([...Object.keys(pa), ...Object.keys(pb)])) if (!same(pa[k], pb[k])) out.add(`props.${k}`);
  return out;
}

const GEOMETRY = new Set(['x', 'y', 'w', 'h']);
const WORDS = new Set(['props.html', 'props.fontSize', 'props.color', 'props.fontFamily', 'props.align', 'props.valign', 'props.lineHeight', 'props.letterSpacing', 'props.inset', 'props.bold', 'props.fontWeight', 'props.rtl']);
const PAINT = new Set(['props.fill', 'props.noFill', 'props.borderColor', 'props.borderWidth']);
// Effects, and the part of an object's paint each one is.
const EFFECTS: Record<string, string> = { shadow: 'shdw', glow: 'glow', softEdge: 'softEdge', reflection: 'reflection' };
const NO_EFFECT: Record<string, string> = { glow: '<glow type="none" spread="0"><clr /></glow>', softEdge: '<softEdge type="none" spread="0" />', reflection: '<reflection type="none" />' };
// Words that run across are "not" turned, or "horz".
const sideways = (textDir: string | undefined) => !!textDir && textDir !== 'not' && textDir !== 'horz';
// Tags whose drawing simply fills their box, so the box alone can change.
const RESIZABLE = new Set(['pic', 'svgimage', 'char', 'textBox', 'feedbackTextBox', 'rect', 'roundRect', 'ellipse', 'oval', 'btn', 'feedBackBtn', 'video', 'web', 'clkAreaRect', 'clkAreaOval', 'group', 'textEntry', 'triangle', 'rtTriangle', 'diamond']);

const f = (v: number) => String(Math.round(v * 1e6) / 1e6);
const numAttr = (xml: string, s: Span, name: string) => Number(attrOf(xml, s, name) ?? 0);
// An object turned over has its box the wrong way round: it grows at the
// other end, and turning it over (flipH, flipV) swaps the two ends.
const moved = (xml: string, loc: Span, dx: number, dy: number, dw: number, dh: number, flipH = false, flipV = false) => {
  const side = (a: string, b: string, d: number, grow: number, flip: boolean) => {
    const p = numAttr(xml, loc, a), q = numAttr(xml, loc, b), over = p > q;
    const ends = [p + d + (over ? grow : 0), q + d + (over ? 0 : grow)].map(f);
    return flip ? ends.reverse() : ends;
  };
  const [l, r] = side('l', 'r', dx, dw, flipH), [t, b] = side('t', 'b', dy, dh, flipV);
  return { l, t, r, b };
};
const widthOf = (xml: string, s: Span) => Math.abs(numAttr(xml, s, 'r') - numAttr(xml, s, 'l'));
const heightOf = (xml: string, s: Span) => Math.abs(numAttr(xml, s, 'b') - numAttr(xml, s, 't'));
// Settings of a picture that can change without touching the rest of it.
const PICTURE = new Set(['props.look', 'props.clipKind']);
// Text is held as an escaped document; the quotes in it may be escaped too.
const quoted = (doc: string) => doc.replace(/&quot;/g, '"');
const wordsOf = (doc: string) => [...quoted(doc).matchAll(/&lt;Span Text="([^"]*)"/g)].map((m) => m[1].replace(/&amp;#x?A;|&#x?A;|\s+$/gi, '')).join('\n');
const hasWords = (xml: string, t: Span | undefined) => !!t && wordsOf(innerOf(xml, t)).trim() !== '';
const inkOf = (doc: string) => /ForegroundColor="([^"]*)"/.exec(quoted(doc))?.[1];

// A shape that has words before and after is looked at as the shape and its
// words, so each change goes to the narrow edit that knows it.
function apartWords({ from, to }: { from: Block; to: Block }): { from: Block; to: Block }[] {
  const words = (b: Block) => (b.type === 'shape' ? (b.props as ShapeProps).text : undefined);
  const a = words(from), b = words(to);
  if (!a || !b || same(a, b)) return [{ from, to }];
  const bare = (x: Block): Block => ({ ...x, props: { ...x.props, text: undefined } as unknown as Block['props'] });
  return [{ from: bare(from), to: bare(to) }, { from: { ...from, type: 'text', props: a }, to: { ...to, type: 'text', props: b } }];
}

// Writes one effect into an object's paint, after the ones that come before it.
function putEffect(e: Edits, bg: Span, name: string, text: string): void {
  const order = Object.values(EFFECTS);
  const a = bg.kids.find((s) => s.name === name);
  if (a) { e.replace(a, text); return; }
  const before = bg.kids.filter((s) => s.name === 'gradOvrlyFill' || (order.includes(s.name) && order.indexOf(s.name) < order.indexOf(name))).pop();
  if (!before) return no('it has no place for effects');
  e.insert(before.end, text);
}

// The states whose glow changed, by the names Storyline gives them. None when
// anything else about the states changed too.
function relitStates({ from, to }: { from: Block; to: Block }): Set<string> {
  const names = new Set<string>();
  for (const [a, b, named] of [[from.stateStyles, to.stateStyles, false], [from.customStates, to.customStates, true]] as [Record<string, StateStyle> | undefined, Record<string, StateStyle> | undefined, boolean][]) {
    const bare = (looks: typeof a) => Object.fromEntries(Object.entries(looks ?? {}).map(([k, look]) => { const { glow: _g, ...rest } = look; return [k, rest]; }));
    if (!same(bare(a), bare(b))) return new Set();
    for (const k of Object.keys(b ?? {})) if (!same(a?.[k]?.glow, b?.[k]?.glow)) names.add(named ? esc(k) : k[0].toUpperCase() + k.slice(1));
  }
  return names;
}

// One element of the file changed to match its blocks. `fresh` is the same
// object as Midline writes it (null when it writes none or several).
// The links in a fresh object's words, for the object or state `g` they go
// on: each owner has link ids and triggers of its own.
function linkParts(fresh: string, fel: Span | undefined, g: string): { list: string; trigs: string; ids: (s: string) => string } {
  const list = kidOf(fel, 'hLinkLst');
  const trigs = (kidOf(fel, 'trigLst')?.kids ?? []).filter((t) => t.name === 'hlinkTrig').map((t) => textOf(fresh, t)).join('');
  const own = new Map([...trigs.matchAll(/<hlinkTrig g="([^"]+)"/g), ...(list ? textOf(fresh, list).matchAll(/<item id="([^"]+)"/g) : [])].map((m) => [m[1], crypto.randomUUID()]));
  const ids = (s: string) => { let out = s; for (const [from, to] of own) out = out.split(from).join(to); return out; };
  return { list: list?.kids.length ? ids(textOf(fresh, list)) : '<hLinkLst />', trigs: ids(trigs).replace(/copiedG="[^"]*"/g, `copiedG="${g}"`), ids };
}
// Puts them on an object of the file, in place of the ones it had.
function putLinks(e: Edits, xml: string, owner: Span, links: { list: string; trigs: string }): void {
  const list = kidOf(owner, 'hLinkLst'), trigs = kidOf(owner, 'trigLst');
  if (list && (list.kids.length || links.trigs)) e.replace(list, links.list);
  const old = trigs?.kids.filter((t) => t.name === 'hlinkTrig') ?? [];
  if (!old.length && !links.trigs) return;
  if (!list || !trigs) return no('it has no place for a link');
  const rest = trigs.kids.filter((t) => t.name !== 'hlinkTrig').map((t) => textOf(xml, t)).join('') + links.trigs;
  e.replace(trigs, rest ? `<trigLst>${rest}</trigLst>` : '<trigLst />');
}

// A video's settings and the attributes each one lives in.
const PLAYBACK: Record<string, string[]> = {
  'props.autoplay': ['play', 'mute'], 'props.startOn': ['play'], 'props.muted': ['mute'], 'props.volume': ['vol'],
  'props.pauseOnClick': ['pauseOnClick'], 'props.controls': ['showCtrls'], 'props.loop': ['loop']
};

function patchElement(xml: string, blocks: { from: Block; to: Block }[], fresh: string | null): string {
  const pairs = blocks.flatMap(apartWords);
  const doc = readSpans(xml);
  const el = doc.kids[0];
  const tag = el.name;
  const e = new Edits(xml);
  const root: Record<string, string> = {};
  const fdoc = fresh ? readSpans(fresh) : null;
  const fel = fdoc?.kids[0];
  const fkid = (name: string) => (fel ? kidOf(fel, name) : undefined);
  const need = (): string => fresh ?? no('it has no single Storyline object');
  const fields = pairs.map((p) => ({ ...p, diff: changedFields(p.from, p.to) }));
  const all = new Set(fields.flatMap((p) => [...p.diff]));
  const states = kidOf(el, 'stateLst');

  // A picture turned over in Midline: its box is swapped, on its states too.
  const lookOf = (b: Block) => (b.props as ImageProps).look;
  const picture = tag === 'pic' && fields.length === 1 && [...all].some((k) => PICTURE.has(k));
  // A shape filled with a picture comes in as a picture too. Its colors can
  // change in place; a crop or a flip has no form there.
  const TONES = ['brightness', 'contrast', 'recolor', 'blend'] as const;
  const pictureFill = (s: Span | undefined) => kidOf(kidOf(kidOf(s, 'bG'), 'picFill'), 'pic');
  const toned = !picture && fields.length === 1 && fields[0].to.type === 'image' && all.has('props.look') && !!pictureFill(el) && (() => {
    const rest = (b: Block) => { const { brightness: _b, contrast: _c, recolor: _r, blend: _l, ...x } = lookOf(b) ?? {}; return x; };
    return same(rest(fields[0].from), rest(fields[0].to));
  })();
  const flipH = picture && !!lookOf(fields[0].from)?.flipH !== !!lookOf(fields[0].to)?.flipH;
  const flipV = picture && !!lookOf(fields[0].from)?.flipV !== !!lookOf(fields[0].to)?.flipV;

  // Position and size: every block of the object has to agree on the change.
  if (flipH || flipV || [...all].some((k) => GEOMETRY.has(k))) {
    const d = fields.map(({ from, to }) => [to.x - from.x, to.y - from.y, to.w - from.w, to.h - from.h]);
    if (!d.every((x) => same(x, d[0]))) no('parts of one object were moved apart');
    const [dx, dy, dw, dh] = d[0];
    const resized = Math.abs(dw) > 0.001 || Math.abs(dh) > 0.001;
    if (resized && !RESIZABLE.has(tag)) no('a resized drawing');
    const textDir = attrOf(xml, el, 'textDir');
    if (resized && sideways(textDir)) no('resized sideways text');
    const loc = kidOf(el, 'loc') ?? no('it has no position');
    // A placeholder that never moved is drawn where its layout has it, and its
    // own <loc> can be somewhere else. Once moved it needs a place of its own,
    // and the bit of its state that says so (0x2000), or Storyline ignores it.
    const ph = kidOf(el, 'ph'), state = Number(attrOf(xml, el, 'state'));
    const { x, y } = fields[0].from, away = [x - Math.min(numAttr(xml, loc, 'l'), numAttr(xml, loc, 'r')), y - Math.min(numAttr(xml, loc, 't'), numAttr(xml, loc, 'b')), fields[0].from.w - widthOf(xml, loc), fields[0].from.h - heightOf(xml, loc)];
    const onLayout = !!ph && Number.isInteger(state) && !(state & 0x2000) && /[1-9a-f]/i.test(attrOf(xml, ph, 'g') ?? '');
    if (onLayout) root.state = String(state | 0x2000);
    const [ox, oy, ow, oh] = onLayout && away.some((v) => Math.abs(v) > 1) ? away : [0, 0, 0, 0];
    e.attrs(loc, moved(xml, loc, dx + ox, dy + oy, dw + ow, dh + oh, flipH, flipV));
    // Each state draws the object again at its own size.
    if ((resized || flipH || flipV) && states && tag !== 'group') {
      const w = pairs[0].from.w, h = pairs[0].from.h;
      walkSpans(states, (s) => {
        if (s.name !== 'loc') return;
        const sw = widthOf(xml, s), sh = heightOf(xml, s);
        if (Math.abs(sw - w) <= 1.5 && Math.abs(sh - h) <= 1.5) e.attrs(s, moved(xml, s, 0, 0, dw, dh, flipH, flipV));
      });
    }
  }
  if (all.has('rotation')) {
    const textDir = attrOf(xml, el, 'textDir');
    if (sideways(textDir)) no('turned sideways text');
    if (tag === 'group' || el.name.includes('line')) no('a turned group or line');
    const r = pairs[0].to.rotation;
    root.rot = r ? f(((r % 360) + 360) % 360) : '-1';
  }
  if (all.has('aria')) {
    const hidden = fields.map((x) => x.to.aria === 'exclude');
    if (hidden.some((h) => h !== hidden[0])) no('parts of one object were hidden from screen readers apart');
    root.acc = hidden[0] ? 'false' : 'true';
  }
  if (all.has('name')) {
    // A shape with words is two blocks, the second named "... text".
    const name = fields[0].to.name?.trim() ?? '';
    if (fields[0].diff.has('name')) { root.typeName = esc(name); root.id = '-1'; }
  }
  // Words that come in by paragraph are listed with when each one starts. A
  // course opened before Midline read that list leaves it alone.
  const byParagraph = /lvl="txt/.test(kidOf(el, 'animEffect') ? textOf(xml, kidOf(el, 'animEffect')!) : '');
  let listed = false;
  const putParagraphs = () => {
    if (listed) return;
    listed = true;
    const mine = kidOf(el, 'parLst'), theirs = fkid('parLst');
    if (!mine || !theirs) return no('it has no list of paragraphs');
    // When only the times changed, each paragraph keeps its own entry and
    // formatting and just moves (both lists run from the last paragraph up).
    const clocks = (list: Span) => list.kids.map((p) => kidOf(kidOf(p, 'tmCtxLst'), 'paraTmCtx'));
    const was = clocks(mine), now = clocks(theirs);
    const reworded = fields.some((f) => f.to.type === 'text' && [...f.diff].some((k) => WORDS.has(k)));
    if (!reworded && was.length && was.length === now.length && [...was, ...now].every(Boolean)) {
      was.forEach((c, i) => e.attrs(c!, { start: attrOf(fresh!, now[i]!, 'start') ?? '0', dur: attrOf(fresh!, now[i]!, 'dur') ?? '5000' }));
      return;
    }
    e.replace(mine, textOf(fresh!, theirs));
  };
  if (all.has('timing')) {
    if (fields.some(({ from, to }) => !same(from.timing, fields[0].from.timing) || !same(to.timing, fields[0].to.timing))) no('parts of one object were timed apart');
    if (/Midline animation: /.test(need())) no('an animation played by a script');
    const from = fields[0].from.timing, to = fields[0].to.timing;
    const clock = (list: Span | undefined) => list?.kids.find((k) => /TmCtx$|^tmCtx$/.test(k.name));
    const mine = clock(kidOf(el, 'tmCtxLst')), theirs = clock(fkid('tmCtxLst'));
    if (!mine || !theirs) return no('it has no timing of its own');
    if (from?.start !== to?.start || from?.end !== to?.end) {
      e.attrs(mine, { start: attrOf(fresh!, theirs, 'start') ?? '0', dur: attrOf(fresh!, theirs, 'dur') ?? '5000', untilEnd: attrOf(fresh!, theirs, 'untilEnd') ?? 'true' });
    }
    const fx = (t: Block['timing']) => (t ? { ...t, start: 0, end: 0 } : { start: 0, end: 0 });
    if (!same(fx(from), fx(to))) {
      const a = kidOf(el, 'animEffect'), b = fkid('animEffect');
      if (!a || !b || /<emphAnims/.test(textOf(xml, a)) || (!from?.paragraphs && byParagraph)) return no('an animation by paragraph or with emphasis');
      e.replace(a, textOf(fresh!, b));
    }
    if (from?.paragraphs || to?.paragraphs) putParagraphs();
  }
  const altChanged = all.has('accLabel') || all.has('props.alt');
  if (altChanged) {
    const to = fields.map((p) => p.to.accLabel ?? (p.to.props as { alt?: string }).alt).find((x) => x !== undefined) ?? '';
    const mine = kidOf(el, 'alt');
    if (mine) e.replace(mine, to ? `<alt>${esc(to)}</alt>` : '');
    else if (to) {
      // After propBag and before dialData, as Storyline orders them.
      const before = kidOf(el, 'propBag') ?? no('it has no place for alt text');
      e.insert(before.end, `<alt>${esc(to)}</alt>`);
    }
  }

  const words = fields.filter((p) => p.to.type === 'text' && [...p.diff].some((k) => WORDS.has(k)));
  if (words.length) {
    need();
    const mine = kidOf(el, 'text'), theirs = fkid('text');
    if (!theirs) return no('its words have no Storyline form');
    const par = kidOf(el, 'parLst');
    if (byParagraph && !fields[0].from.timing?.paragraphs) no('text animated by paragraph');
    if (par?.kids.length) putParagraphs();
    if (kidOf(el, 'langText')?.kids.length) no('text with translations');
    // The words may sit on the object, on its states, or on both.
    const inStates: Span[] = [];
    if (states) walkSpans(states, (s) => { if (s.name === 'text' && hasWords(xml, s)) inStates.push(s); });
    const old = hasWords(xml, mine) ? innerOf(xml, mine!) : inStates[0] ? innerOf(xml, inStates[0]) : no('its words were not found');
    const plain = (s: Span | undefined, src: string) => (s && kidOf(s, 'plain') ? innerOf(src, kidOf(s, 'plain')!) : '');
    const newText = innerOf(fresh!, theirs), newPlain = plain(fel, fresh!);
    const swap = (owner: Span, ink?: string) => {
      const t = kidOf(owner, 'text'), p = kidOf(owner, 'plain'), links = linkParts(fresh!, fel, attrOf(xml, owner, 'g') ?? '');
      const said = links.ids(newText);
      if (t) e.inner(t, ink ? said.replace(/(ForegroundColor=(?:"|&quot;))[^"&]*/g, `$1${ink}`) : said);
      if (p) e.replace(p, `<plain>${newPlain}</plain>`);
      putLinks(e, xml, owner, links);
    };
    if (hasWords(xml, mine)) swap(el);
    // A state with the same words follows, in its own color when it has one;
    // a state with words of its own keeps them. Normal is what the canvas
    // showed, so it always follows. Storyline may write the same text with
    // other spacing in each state, so the words are compared, not the XML.
    for (const st of states?.kids ?? []) {
      const normal = attrOf(xml, st, 'name') === 'Normal';
      walkSpans(st, (s) => {
        const t = kidOf(s, 'text');
        if (!t || !hasWords(xml, t)) return;
        const mineNow = innerOf(xml, t);
        if (wordsOf(mineNow) !== wordsOf(old)) return;
        swap(s, !normal && inkOf(mineNow) !== inkOf(old) ? inkOf(mineNow) : undefined);
      });
    }
    const d = new Set(words.flatMap((p) => [...p.diff]));
    const attr = (name: string) => { const v = fel && attrOf(fresh!, fel, name); if (v !== undefined && attrOf(xml, el, name) !== undefined) root[name] = v; };
    if (d.has('props.align')) attr('horzAlign');
    if (d.has('props.valign')) attr('vertAlign');
    if (d.has('props.rtl')) attr('rtl');
    if (d.has('props.inset')) {
      const a = kidOf(el, 'textMargin'), b = fkid('textMargin');
      if (!a || !b) return no('it has no text margins');
      e.replace(a, textOf(fresh!, b));
    }
  }

  // Words typed into a shape that had none: its outline, fill and states stay,
  // and every state shows the words.
  const typed = fields.filter((p) => p.to.type === 'shape' && p.diff.has('props.text') && !(p.from.props as ShapeProps).text);
  if (typed.length) {
    const theirs = fel ?? readSpans(need()).kids[0];
    const parts = ['text', 'plain', 'textMargin', 'bounds'].map((n) => kidOf(theirs, n) ?? no('its words have no Storyline form'));
    const owners = [el, ...(states?.kids ?? []).flatMap((st) => (kidOf(st, 'shapeLst')?.kids ?? []).filter((s) => s.name === tag).slice(0, 1))];
    for (const o of owners) {
      if (hasWords(xml, kidOf(o, 'text'))) return no('it has words on some of its states');
      const links = linkParts(fresh!, theirs, attrOf(xml, o, 'g') ?? '');
      for (const part of parts) {
        const mine = kidOf(o, part.name);
        if (mine) e.replace(mine, links.ids(textOf(fresh!, part)));
        else if (part.name === 'text') e.insert((kidOf(o, 'fmtText') ?? kidOf(o, 'propBag') ?? no('it has no place for words')).start, links.ids(textOf(fresh!, part)));
        else return no(`it has no ${part.name}`);
      }
      putLinks(e, xml, o, links);
      const values = Object.fromEntries(['autoFit', 'horzAlign', 'vertAlign', 'rtl', 'textDir'].map((n) => [n, attrOf(fresh!, theirs, n) ?? '']));
      if (o === el) Object.assign(root, values); else e.attrs(o, values);
    }
  }

  const painted = fields.filter((p) => p.to.type === 'shape' && [...p.diff].some((k) => PAINT.has(k)));
  if (painted.length) {
    need();
    const mine = kidOf(el, 'bG'), theirs = fkid('bG');
    if (!mine || !theirs) return no('it has no fill of its own');
    const isFill = (s: Span) => /Fill$/.test(s.name) && s.name !== 'gradOvrlyFill';
    const isLine = (s: Span) => /Line$/.test(s.name);
    const fill = theirs.kids.find(isFill), line = theirs.kids.find(isLine), style = theirs.kids.find((s) => s.name === 'lineStyle');
    if (!fill || !/^(solidFill|noFill)$/.test(fill.name)) return no('a fill that is not one color');
    const d = new Set(painted.flatMap((p) => [...p.diff]));
    const old = innerOf(xml, mine);
    const paint = (bg: Span) => {
      if (d.has('props.fill') || d.has('props.noFill')) { const a = bg.kids.find(isFill); if (a) e.replace(a, textOf(fresh!, fill)); else e.insert(bg.openEnd, textOf(fresh!, fill)); }
      if (d.has('props.borderColor') || d.has('props.borderWidth')) {
        const a = bg.kids.find(isLine), st = bg.kids.find((s) => s.name === 'lineStyle');
        if (line) { if (a) e.replace(a, textOf(fresh!, line)); else if (st) e.insert(st.start, textOf(fresh!, line)); }
        if (st && style) e.attrs(st, { w: attrOf(fresh!, style, 'w') ?? '0' });
      }
    };
    if (mine.end === mine.openEnd) return no('it has no fill of its own');
    paint(mine);
    // The states that looked like the object still do.
    // Normal is what the canvas showed, so it always follows.
    const normal = states?.kids.find((st) => attrOf(xml, st, 'name') === 'Normal');
    const shown = normal && kidOf(kidOf(normal, 'shapeLst')?.kids[0], 'bG');
    const drawn = shown && shown.end !== shown.openEnd ? innerOf(xml, shown) : old;
    if (states) walkSpans(states, (s) => { if (s.name === 'bG' && s.end !== s.openEnd && (s === shown || [old, drawn].includes(innerOf(xml, s)))) paint(s); });
  }

  // A changed shadow, glow, soft edge or reflection, on the object and on the
  // states that looked like it.
  const isWords = /textBox$/i.test(tag);
  const affected = fields.filter((p) => (['shape', 'image', 'button'].includes(p.to.type) && [...p.diff].some((k) => k in EFFECTS)) || (isWords && p.to.type === 'text' && p.diff.has('glow')));
  const relit = relitStates(fields[0]);
  if (affected.length) {
    need();
    const mine = kidOf(el, 'bG'), theirs = fkid('bG');
    if (!mine || !theirs || mine.end === mine.openEnd) return no('it has no place for effects');
    const names = Object.keys(EFFECTS).filter((k) => affected.some((p) => p.diff.has(k) && (p.to.type !== 'text' || k === 'glow'))).map((k) => EFFECTS[k]);
    const valueOf = (bg: Span, name: string) => {
      const s = bg.kids.find((k) => k.name === name) ?? mine.kids.find((k) => k.name === name);
      return !s || attrOf(xml, s, 'type') === 'none' ? '' : textOf(xml, s);
    };
    const put = (bg: Span, name: string) => {
      const b = theirs.kids.find((s) => s.name === name);
      putEffect(e, bg, name, b ? textOf(fresh!, b) : NO_EFFECT[name]);
    };
    for (const name of names) put(mine, name);
    const normal = states?.kids.find((st) => attrOf(xml, st, 'name') === 'Normal');
    const shown = normal && kidOf(kidOf(normal, 'shapeLst')?.kids[0], 'bG');
    for (const st of states?.kids ?? []) {
      const bg = kidOf(kidOf(st, 'shapeLst')?.kids[0], 'bG');
      if (!bg || bg.end === bg.openEnd) continue;
      for (const name of names) {
        if (name === 'glow' && relit.has(attrOf(xml, st, 'name') ?? '')) continue;
        // A state that leaves the effect out goes on following the object.
        const follows = valueOf(bg, name) === valueOf(shown ?? mine, name), says = bg.kids.some((s) => s.name === name);
        if (bg === shown || (follows && says)) put(bg, name);
        else if (!follows && !says) putEffect(e, bg, name, valueOf(mine, name) || NO_EFFECT[name]);
      }
    }
  }
  // The glow of one state, on that state's copy of the object only.
  if (relit.size) {
    need();
    const drawn = (src: string, list: Span | undefined, name: string) => kidOf(kidOf(kidOf(list?.kids.find((st) => attrOf(src, st, 'name') === name), 'shapeLst')?.kids[0] , 'bG'), 'glow');
    for (const name of relit) {
      const bg = kidOf(kidOf(states?.kids.find((st) => attrOf(xml, st, 'name') === name), 'shapeLst')?.kids[0], 'bG');
      if (!bg || bg.end === bg.openEnd) return no(`its ${name} state has no place for a glow`);
      const glow = drawn(fresh!, fkid('stateLst'), name) ?? kidOf(fkid('bG'), 'glow');
      putEffect(e, bg, 'glow', glow ? textOf(fresh!, glow) : NO_EFFECT.glow);
    }
  }

  if (picture) {
    need();
    if (!fel || fel.name !== 'pic') return no('its picture has no Storyline form');
    const parts = ['prstGeom', 'crop', 'picFormat'] as const;
    const normal = states?.kids.find((st) => attrOf(xml, st, 'name') === 'Normal');
    const picOf = (st: Span | undefined) => kidOf(st, 'shapeLst')?.kids.find((k) => k.name === 'pic');
    const looks = (s: Span) => parts.map((p) => { const k = kidOf(s, p); return k ? textOf(xml, k) : ''; }).join('');
    const face = picOf(normal), shown = looks(face ?? el);
    // Only the settings that changed are written, so the rest keep
    // Storyline's own numbers.
    const from = lookOf(fields[0].from) ?? {}, to = lookOf(fields[0].to) ?? {};
    const other = (k: keyof PictureLook) => !same(from[k] ?? null, to[k] ?? null);
    const reshaped = other('corners') || fields[0].diff.has('props.clipKind');
    const tones = TONES.filter(other);
    const put = (s: Span) => {
      const swap = (part: 'prstGeom' | 'crop', next: string) => {
        const mine = kidOf(s, part), theirs = kidOf(fel, part), text = theirs ? textOf(fresh!, theirs) : '';
        if (mine) e.replace(mine, text);
        else if (text) e.insert((kidOf(s, next) ?? no(`it has no place for its ${part}`)).start, text);
      };
      if (reshaped) swap('prstGeom', 'dialData');
      const crop = kidOf(s, 'crop');
      if (other('crop')) swap('crop', 'picFormat');
      else if (crop && (flipH || flipV)) {
        e.attrs(crop, { ...(flipH ? { scaleX: f(-numAttr(xml, crop, 'scaleX')) } : {}), ...(flipV ? { scaleY: f(-numAttr(xml, crop, 'scaleY')) } : {}) });
      }
      const pic = (o: Span, src: string) => kidOf(kidOf(o, 'picFormat'), 'pic') ?? no(`it has no ${src} settings`);
      for (const tone of tones) {
        const a = kidOf(pic(s, 'picture'), tone), b = kidOf(pic(fel, 'picture'), tone);
        if (!a || !b) return no(`it has no ${tone} setting`);
        e.replace(a, textOf(fresh!, b));
      }
    };
    put(el);
    // Normal is what the canvas showed, so it always follows, and so does a
    // state that looked the same. A state with a look of its own keeps it.
    for (const st of states?.kids ?? []) {
      const p = picOf(st);
      if (p && (p === face || looks(p) === shown)) put(p);
    }
  }

  if (toned) {
    need();
    const theirs = kidOf(kidOf(fel, 'picFormat'), 'pic') ?? no('its picture has no Storyline form');
    const tones = TONES.filter((k) => !same(lookOf(fields[0].from)?.[k] ?? null, lookOf(fields[0].to)?.[k] ?? null));
    const drawing = (st: Span) => kidOf(st, 'shapeLst')?.kids[0];
    const normal = states?.kids.find((st) => attrOf(xml, st, 'name') === 'Normal');
    const shown = (normal && pictureFill(drawing(normal))) ?? pictureFill(el)!;
    const put = (pic: Span) => {
      for (const tone of tones) {
        const a = kidOf(pic, tone), b = kidOf(theirs, tone);
        if (!a || !b) return no(`it has no ${tone} setting`);
        e.replace(a, textOf(fresh!, b));
      }
    };
    put(pictureFill(el)!);
    for (const st of states?.kids ?? []) {
      const p = pictureFill(drawing(st));
      if (p && (p === shown || textOf(xml, p) === textOf(xml, shown))) put(p);
    }
  }

  // How a video starts, sounds and loops: values on the object itself. A video
  // from a website has them in its embed code instead.
  const playing = tag === 'video' && fields.length === 1 && attrOf(xml, el, 'vidSrcType') !== 'online' && [...all].some((k) => k in PLAYBACK);
  if (playing) {
    if (!fel || fel.name !== 'video') return no('its video has no Storyline form');
    for (const k of all) for (const name of PLAYBACK[k] ?? []) root[name] = attrOf(fresh!, fel, name) ?? 'false';
  }

  let set: string | undefined; // the button set it is in now, '' for none
  for (const { diff, to } of fields) for (const k of diff) {
    if (playing && k in PLAYBACK) continue;
    if ((picture && PICTURE.has(k)) || (toned && k === 'props.look')) continue;
    if (GEOMETRY.has(k) || k === 'rotation' || k === 'name' || k === 'timing' || k === 'accLabel' || k === 'aria' || k === 'props.alt') continue;
    if (WORDS.has(k) && to.type === 'text') continue;
    if (PAINT.has(k) && to.type === 'shape') continue;
    if (k in EFFECTS && affected.length) continue;
    if ((k === 'stateStyles' || k === 'customStates') && relit.size) continue;
    if (k === 'props.text' && typed.length) continue;
    // A radio button is always in a set: with none of its own, the slide's
    // shared one (as storyExport.ts writes it).
    if (k === 'buttonSet') { set = to.buttonSet?.trim() || (tag === 'radio' ? 'Radio buttons' : ''); continue; }
    no(`its ${k.replace('props.', '')} changed`);
  }
  if (set) root.grpId = esc(set);
  if (Object.keys(root).length) e.attrs(el, root);
  const out = e.apply();
  return set === '' ? out.replace(/^(<[^>]*?) grpId="[^"]*"/, '$1') : out;
}

// An object taken whole from the fresh copy. Its triggers stay the file's
// (they are matched one by one later) and its states keep their ids, which
// triggers elsewhere name.
function takeFresh(xml: string, fresh: string): string {
  const el = readSpans(xml).kids[0];
  const fel = readSpans(fresh).kids[0];
  const e = new Edits(fresh);
  const t = kidOf(el, 'trigLst'), ft = kidOf(fel, 'trigLst');
  if (t && ft) {
    // The links in its words are triggers too, and go with the new words.
    const all = [...t.kids.filter((k) => k.name !== 'hlinkTrig').map((k) => textOf(xml, k)), ...ft.kids.filter((k) => k.name === 'hlinkTrig').map((k) => textOf(fresh, k))].join('');
    e.replace(ft, all ? `<trigLst>${all}</trigLst>` : '<trigLst />');
  }
  const byName = new Map((kidOf(el, 'stateLst')?.kids ?? []).map((s) => [attrOf(xml, s, 'name') ?? '', attrOf(xml, s, 'g') ?? '']));
  for (const s of kidOf(fel, 'stateLst')?.kids ?? []) {
    const g = byName.get(attrOf(fresh, s, 'name') ?? '');
    if (g) e.attrs(s, { g });
  }
  // Triggers name the object's emphasis by id, so it stays the file's.
  const emph = kidOf(kidOf(el, 'animEffect'), 'emphAnims');
  const fanim = kidOf(fel, 'animEffect'), femph = kidOf(fanim, 'emphAnims');
  if (emph?.kids.length && fanim) {
    if (femph) e.replace(femph, textOf(xml, emph));
    else if (fanim.end === fanim.openEnd) e.replace(fanim, `<animEffect>${textOf(xml, emph)}</animEffect>`);
    else e.insert(fanim.closeStart, textOf(xml, emph));
  }
  return e.apply();
}

const stripMarks = (xml: string) => xml.replace(/<!--\/?mt[^>]*-->/g, '').replace(/(<trig) mt="[^"]*"/g, '$1');

// Where an object sits on the slide.
function boxOf(xml: string): { l: number; t: number; w: number; h: number } | null {
  const loc = kidOf(readSpans(xml).kids[0], 'loc');
  if (!loc) return null;
  const [l, t, r, b] = ['l', 't', 'r', 'b'].map((k) => numAttr(xml, loc, k));
  return { l: Math.min(l, r), t: Math.min(t, b), w: Math.abs(r - l), h: Math.abs(b - t) };
}
// Is the middle of one object inside another?
function middleIn(xml: string, outer: string): boolean {
  const a = boxOf(xml), b = boxOf(outer);
  if (!a || !b) return false;
  const x = a.l + a.w / 2, y = a.t + a.h / 2;
  return x >= b.l && x <= b.l + b.w && y >= b.t && y <= b.t + b.h;
}

// Moves and stretches the objects of one question. The block is drawn over the
// question area and its title (`area`), and can be taller than they are, to fit
// its rows: once it is resized, they take the size the author gave it.
function stretchQuestion(parts: { xml: string }[], area: { xml: string }[], from: Block, to: Block): void {
  const boxes = area.map((p) => boxOf(p.xml)).filter((b): b is NonNullable<typeof b> => !!b && b.w > 0 && b.h > 0);
  const tall = boxes.length ? Math.max(...boxes.map((b) => b.t + b.h)) - Math.min(...boxes.map((b) => b.t)) : from.h;
  const sx = to.w / from.w, sy = Math.abs(to.h - from.h) < 0.001 ? 1 : to.h / Math.min(tall, from.h);
  for (const p of parts) {
    const box = boxOf(p.xml);
    if (!box) continue;
    const doc = readSpans(p.xml), el = doc.kids[0], e = new Edits(p.xml);
    const dw = box.w * (sx - 1), dh = box.h * (sy - 1);
    e.attrs(kidOf(el, 'loc')!, moved(p.xml, kidOf(el, 'loc')!, to.x + (box.l - from.x) * sx - box.l, to.y + (box.t - from.y) * sy - box.t, dw, dh));
    // Each state draws the object again. What reaches its far edge, such as an
    // answer's words beside its button, still does.
    const states = kidOf(el, 'stateLst');
    if (states && (Math.abs(dw) > 0.001 || Math.abs(dh) > 0.001)) walkSpans(states, (s) => {
      if (s.name !== 'loc') return;
      const far = (a: string, b: string, size: number) => Math.abs(Math.max(numAttr(p.xml, s, a), numAttr(p.xml, s, b)) - size) <= 1.5;
      e.attrs(s, moved(p.xml, s, 0, 0, far('l', 'r', box.w) ? dw : 0, far('t', 'b', box.h) ? dh : 0));
    });
    p.xml = e.apply();
  }
}

export interface PatchInput {
  xml: string;    // the slide as the file has it
  before: Slide;  // what Midline read from it
  after: Slide;   // what the project has now
  fresh: string;  // the slide as storyExport.ts writes it now, marked
  maps: StoryMaps;
}

export interface PatchResult { xml: string; rewritten: string[] }

export function patchSlide({ xml, before, after, fresh, maps }: PatchInput): PatchResult {
  const rewritten: string[] = [];
  // Settings with no narrow form in the file.
  if (!easyQuestionChange(before, after)) no('the slide\'s question changed');
  for (const k of ['masterId', 'background', 'width', 'height'] as const) if (!same(before[k], after[k])) no(`the slide's ${k} changed`);
  const tl = (s: Slide) => { const { duration: _d, cues: _c, autoAdvance: _a, ...rest } = s.timeline ?? { duration: 0 }; return rest; };
  if (!same(tl(before), tl(after))) no('the slide\'s narration or captions changed');

  // Pieces of the fresh slide by Midline id.
  const freshBlocks = new Map<string, string>();
  for (const m of fresh.matchAll(/<!--mt:([^>]+?)-->([\s\S]*?)<!--\/mt-->/g)) freshBlocks.set(m[1], m[2]);
  // A shape and its words are written as one object, under the shape's id.
  const firstOf = new Map<string, string>();
  for (const [id, g] of maps.blocks) if (!firstOf.has(g)) firstOf.set(g, id);
  for (const [id, g] of maps.blocks) { const one = freshBlocks.get(firstOf.get(g)!); if (one && !freshBlocks.has(id)) freshBlocks.set(id, one); }
  const freshDoc = readSpans(fresh);
  const freshTrigs = new Map<string, { owner: string; xml: string }[]>();
  const freshCopies = new Set<Span>();
  walkSpans(freshDoc, (s) => {
    if (isAreaCopy(s, freshCopies)) return;
    const list = kidOf(s, 'trigLst');
    for (const t of list?.kids ?? []) {
      const id = attrOf(fresh, t, 'mt');
      if (id) freshTrigs.set(id, [...(freshTrigs.get(id) ?? []), { owner: attrOf(fresh, s, 'g') ?? '', xml: stripMarks(textOf(fresh, t)) }]);
    }
  });
  const freshSld = freshDoc.kids[0];
  const tryLayers: string[] = [];
  const freshLayers = new Map((kidOf(freshSld, 'sldLayerLst')?.kids ?? []).map((l) => [attrOf(fresh, l, 'g') ?? '', l]));
  const layerG = new Map([...maps.layers].map(([id, g]) => [id, g]));

  const gone = new Set<string>(); // ids of objects and layers taken out

  // One shapeLst: `list` is its inner XML.
  const patchShapes = (list: string, a: Layer, b: Layer): string => {
    if (same(withoutEditorState(a.blocks), withoutEditorState(b.blocks))) return list;
    const doc = readSpans(list);
    const items = doc.kids.map((s) => ({ g: attrOf(list, s, 'g') ?? '', parent: attrOf(list, s, 'parentG') ?? '', shape: attrOf(list, s, 'shapeG') ?? '', z: numAttr(list, s, 'zOrder'), tag: s.name, xml: textOf(list, s) }));
    const byG = new Map(items.map((it) => [it.g, it]));
    const fileXml = new Map(items.map((it) => [it.g, it.xml]));
    const was = placed(a.blocks), now = placed(b.blocks);
    const wasBy = new Map(was.map((p) => [p.block.id, p])), nowBy = new Map(now.map((p) => [p.block.id, p]));
    const gOf = (id: string) => maps.blocks.get(id);

    // The objects of the file, each with the blocks it came in as.
    const units = new Map<string, string[]>();
    for (const p of was) {
      const g = gOf(p.block.id);
      if (!g || !byG.has(g)) { if (!nowBy.has(p.block.id) || !same(withoutEditorState(p.block), withoutEditorState(nowBy.get(p.block.id)!.block))) no(`"${p.block.name ?? p.block.type}" is not a single object in the file`); continue; }
      units.set(g, [...(units.get(g) ?? []), p.block.id]);
    }
    for (const [id, p] of nowBy) if (wasBy.has(id) && wasBy.get(id)!.parent !== p.parent) no('objects were grouped or ungrouped');
    // What the slide's question names. An answer in its own list can go: it is
    // taken off that list too (patchQuestion).
    const questionRefs = items.filter((it) => /Intr$/.test(it.tag)).map((it) => it.xml).join('');
    const heldRefs = items.filter((it) => /Intr$/.test(it.tag)).map((it) => it.xml.replace(/hotspot/i.test(it.tag) ? /<choices>[\s\S]*?<\/choices>/g : /<intrFreeChoice [\s\S]*?<\/intrFreeChoice>|<order>[\s\S]*?<\/order>/g, '')).join('');

    const drop = new Set<string>();
    const take = (g: string) => {
      if (heldRefs.includes(g)) no('a part of the slide\'s question was removed');
      for (const it of items) if (it.g === g || it.shape === g) { drop.add(it.g); gone.add(it.g); }
      for (const it of items) if (it.parent === g && !drop.has(it.g)) take(it.g);
    };
    for (const [g, ids] of units) {
      const left = ids.filter((id) => nowBy.has(id));
      const it = byG.get(g)!;
      if (!left.length) { take(g); continue; }
      const pairs = left.map((id) => ({ from: wasBy.get(id)!.block, to: nowBy.get(id)!.block }));
      if (left.length === ids.length && pairs.every((p) => !changedFields(p.from, p.to).size)) continue;
      // A question's Shuffle and attempts are values on its object.
      let diff = pairs.length === 1 ? [...changedFields(pairs[0].from, pairs[0].to)] : [];
      // The object that keeps the quiz's score is never drawn, so where it
      // sits and how big it is have no place in the file.
      if (it.tag === 'rsltsIntr' && diff.length && diff.every((k) => GEOMETRY.has(k))) continue;
      // A question in Storyline's Form view is several objects: they move and
      // stretch together.
      if (/Intr$/.test(it.tag) && QUIZ.has(pairs[0].to.type) && diff.some((k) => GEOMETRY.has(k)) && diff.every((k) => GEOMETRY.has(k) || k === 'props.shuffle' || k === 'props.maxAttempts')) {
        const theirs = new Set([it]);
        for (const x of items) if (!units.has(x.g) && !/Intr$/.test(x.tag) && it.xml.includes(x.g)) theirs.add(x);
        // A dropdown can stand on its own in the file, with nothing to say
        // which question it is part of but where it sits.
        const asked = items.filter((x) => /Intr$/.test(x.tag) && x.tag !== 'rsltsIntr');
        for (const x of items.filter((y) => /^combo/.test(y.tag) && !units.has(y.g) && !asked.some((q) => q.g === y.parent))) {
          const over = asked.length > 1 ? asked.filter((q) => middleIn(fileXml.get(x.g)!, fileXml.get(q.g)!)) : asked;
          if (over.length !== 1) no('a dropdown could be part of two questions');
          if (over[0] === it) theirs.add(x);
        }
        for (let n = 0; n !== theirs.size;) { n = theirs.size; for (const x of items) if (!units.has(x.g) && [...theirs].some((p) => p.g === x.parent)) theirs.add(x); }
        const title = attrOf(it.xml, kidOf(readSpans(it.xml).kids[0], 'intrProps') ?? readSpans(it.xml).kids[0], 'titleBoxG');
        stretchQuestion([...theirs], [it, ...items.filter((x) => x.g === title)], pairs[0].from, pairs[0].to);
        diff = diff.filter((k) => !GEOMETRY.has(k));
        if (!diff.length) continue;
      }
      if (QUIZ.has(pairs[0].to.type) && diff.length && diff.every((k) => k === 'props.shuffle' || k === 'props.maxAttempts') && it.xml.split(/<intrProps /).length === 2) {
        const made = /<intrProps [^>]*>/.exec(freshBlocks.get(pairs[0].to.id) ?? fresh)?.[0] ?? no('the question was not written');
        const valueOf = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
        it.xml = it.xml.replace(/<intrProps [^>]*>/, (was) => {
          let tag = was;
          if (diff.includes('props.shuffle')) tag = withAttr(tag, 'shuffle', String(!!(pairs[0].to.props as MultipleChoiceProps).shuffle));
          if (diff.includes('props.maxAttempts')) {
            tag = withAttr(tag, 'attempts', valueOf(made, 'attempts'));
            // More than one attempt needs a Try Again layer.
            const tryG = valueOf(made, 'tryFbG'), layer = freshLayers.get(tryG);
            if (tryG !== ZERO && layer && valueOf(tag, 'tryFbG') === ZERO) {
              tag = withAttr(withAttr(tag, 'tryFbG', tryG), 'showTryFb', 'true');
              tryLayers.push(stripMarks(textOf(fresh, layer)));
            }
          }
          return tag;
        });
        continue;
      }
      // The first block carries the object's id, so its fresh copy is the
      // object; the words of a shape come from the text block's copy.
      const wordy = pairs.find((p) => p.to.type === 'text' && [...changedFields(p.from, p.to)].some((k) => WORDS.has(k)));
      const own = pairs[0];
      const freshOf = (id: string) => { const x = freshBlocks.get(id); if (!x) return null; const c = readSpans(x).kids.filter((k) => !/Path$/.test(k.name)); return c.length === 1 ? stripMarks(textOf(x, c[0])) : null; };
      try {
        if (left.length !== ids.length) no('part of an object was removed');
        const others = pairs.map((p) => (p === wordy ? { from: { ...p.from, props: {} } as Block, to: { ...p.to, props: {} } as Block } : p));
        let out = patchElement(it.xml, wordy ? others : pairs, freshOf(own.to.id));
        if (wordy) out = patchElement(out, [{ from: { ...wordy.to, props: wordy.from.props }, to: wordy.to }], freshOf(wordy.to.id));
        it.xml = out;
      } catch (err) {
        if (!(err instanceof CannotPatch)) throw err;
        if (COMPOUND.has(own.to.type) || isGroup(own.to) || questionRefs.includes(g)) throw err;
        if (pairs.some((p) => !same(p.from.motion, p.to.motion) || !same(p.from.audio, p.to.audio) || !same(p.from.buttonSet, p.to.buttonSet))) throw err;
        const pieces = [...new Set(pairs.map((p) => freshOf(p.to.id) ?? no(`"${p.to.name ?? p.to.type}" has no single Storyline object`)))];
        // The object's own id goes on the first piece; a second one follows it.
        const parent = it.parent && !/ parentG="/.test(pieces[0]) ? it.parent : '';
        const put = (x: string) => { const el = readSpans(x).kids[0]; let tag = withAttr(x.slice(0, el.openEnd), 'zOrder', String(it.z)); if (parent) tag = withAttr(tag, 'parentG', parent); return tag + x.slice(el.openEnd); };
        if (pieces.length > 1 && it.parent) no('a grouped shape with words needs rebuilding');
        it.xml = put(takeFresh(it.xml, withG(pieces[0], g))) + pieces.slice(1).map(put).join('');
        rewritten.push(own.to.name?.trim() || own.to.type);
      }
    }
    let out = items.filter((it) => !drop.has(it.g));

    // Drawing order: top-level objects sorted by zOrder, with the ones the
    // project has now in the project's order, and new ones after the object
    // they follow.
    const top = (it: { parent: string }) => !it.parent || !byG.has(it.parent);
    const topIds = (ps: Placed[]) => ps.filter((p) => p.parent === null).map((p) => p.block.id);
    const unitOrder = (ids: string[]) => [...new Set(ids.map((id) => gOf(id)).filter((g): g is string => !!g && byG.has(g) && !drop.has(g)))];
    const kept0 = unitOrder(topIds(was)), kept1 = unitOrder(topIds(now));
    const reordered = !same(kept0.filter((g) => kept1.includes(g)), kept1);
    for (const p of was) if (isGroup(p.block) && nowBy.has(p.block.id)) {
      const order = (ps: Placed[]) => ps.filter((x) => x.parent === p.block.id && wasBy.has(x.block.id) && nowBy.has(x.block.id)).map((x) => x.block.id);
      if (!same(order(was), order(now))) no('objects inside a group were reordered');
    }
    const added = now.filter((p) => !wasBy.has(p.block.id));
    if (added.some((p) => p.parent !== null && wasBy.has(p.parent))) no('an object was added to a group');
    const fresh1 = added.filter((p) => p.parent === null);
    if (reordered || fresh1.length) {
      const list1 = topIds(now);
      // Everything inside a new group, at any depth: `now` holds groups emptied.
      const within = (id: string): string[] => now.filter((x) => x.parent === id).flatMap((x) => [x.block.id, ...within(x.block.id)]);
      const moveTo = <T extends { g: string }>(seq: T[]): T[] => {
        if (!reordered) return seq;
        const want = kept1.map((g) => seq.find((x) => x.g === g)!);
        let i = 0;
        return seq.map((x) => (kept1.includes(x.g) ? want[i++] : x));
      };
      let z = moveTo(out.filter(top).sort((x, y) => x.z - y.z));
      // The file lists each object with its members and paths after it.
      const tail = (g: string) => out.filter((it) => it.g !== g && ((it.parent === g && byG.has(g)) || (it.shape === g && !top(it))));
      const blocksOf = (head: typeof out[number]): typeof out => [head, ...tail(head.g).flatMap((k) => (k.parent === head.g ? blocksOf(k) : [k]))];
      const chunks = moveTo(out.filter(top)).map((h) => ({ g: h.g, items: blocksOf(h) }));
      const total = chunks.reduce((s, c) => s + c.items.length, 0);
      if (total !== out.length) no('the slide\'s object list has an unusual order');
      for (const p of fresh1) {
        const b = p.block;
        if (COMPOUND.has(b.type) || b.motion || b.audio) no(`a new "${b.name ?? b.type}" needs layers or paths of its own`);
        const pieces = [b.id, ...within(b.id)].map((id) => stripMarks(freshBlocks.get(id) ?? no(`"${b.name ?? b.type}" has no Storyline object`)));
        const made = pieces.map((x) => ({ g: attrOf(x, readSpans(x).kids[0], 'g') ?? '', parent: '', shape: '', z: 0, tag: '', xml: stripTriggers(x) }));
        const head = made[0];
        const i = list1.indexOf(b.id);
        let after = '';
        for (let j = i - 1; j >= 0 && !after; j--) { const g = gOf(list1[j]) ?? newG.get(list1[j]) ?? ''; if (z.some((x) => x.g === g)) after = g; }
        newG.set(b.id, head.g);
        const put = <T extends { g: string }>(seq: T[], x: T) => { const at = after ? seq.findIndex((y) => y.g === after) + 1 : 0; return [...seq.slice(0, at), x, ...seq.slice(at)]; };
        z = put(z, head);
        const next = put(chunks, { g: head.g, items: made });
        chunks.splice(0, chunks.length, ...next);
      }
      const rank = new Map(z.map((it, k) => [it.g, k]));
      out = chunks.flatMap((c) => c.items);
      for (const it of out) if (rank.has(it.g)) { const el = readSpans(it.xml).kids[0]; it.xml = withAttr(it.xml.slice(0, el.openEnd), 'zOrder', String(rank.get(it.g))) + it.xml.slice(el.openEnd); }
    }
    return out.map((it) => it.xml).join('');
  };
  const newG = new Map<string, string>();

  // --- the slide, from the inside out ---
  const doc = readSpans(xml);
  const sld = doc.kids[0];
  const e = new Edits(xml);
  const shapesOf = (owner: Span, a: Layer, b: Layer, edits: Edits) => {
    const list = kidOf(owner, 'shapeLst');
    if (!list) return no('it has no object list');
    const inner = innerOf(xml, list);
    const next = patchShapes(inner, a, b);
    if (next !== inner) edits.inner(list, next);
  };
  shapesOf(sld, before.layers[0], after.layers[0], e);

  const layersEl = kidOf(sld, 'sldLayerLst');
  const elByG = new Map((layersEl?.kids ?? []).map((l) => [attrOf(xml, l, 'g') ?? '', l]));
  // A transition Midline doesn't know stays until the author picks another.
  const transOf = (owner: Span, from: Span | undefined, a: Slide | Layer, b: Slide | Layer) => {
    if (same([a.transition, a.transitionSeconds], [b.transition, b.transitionSeconds])) return;
    const x = kidOf(owner, 'trans'), y = kidOf(from, 'trans');
    if (!x || !y) return no('it has no place for a transition');
    e.replace(x, textOf(fresh, y));
  };
  transOf(sld, freshSld, before, after);
  const LAYER_ATTRS: [keyof Layer, string][] = [['name', 'name'], ['modal', 'modal'], ['blockBase', 'modal'], ['pauseBase', 'pause'], ['hideOthers', 'top'], ['allowSeek', 'seek'], ['revisit', 'resetMode']];
  const wasLayers = new Map(before.layers.slice(1).map((l) => [l.id, l]));
  const nowLayers = new Map(after.layers.slice(1).map((l) => [l.id, l]));
  for (const [id, a] of wasLayers) {
    const el = elByG.get(layerG.get(id) ?? '');
    const b = nowLayers.get(id);
    if (b && same(withoutEditorState(a), withoutEditorState(b))) continue;
    if (!el) return no(`layer "${a.name}" is not a layer in the file`);
    if (!b) {
      const g = attrOf(xml, el, 'g')!;
      if ((kidOf(sld, 'shapeLst') && innerOf(xml, kidOf(sld, 'shapeLst')!).match(new RegExp(`FbG="${g}"`)))) no('a feedback layer was removed');
      e.replace(el, ''); gone.add(g);
      walkSpans(el, (s) => { const x = attrOf(xml, s, 'g'); if (x && kidOf(s, 'loc')) gone.add(x); });
      continue;
    }
    for (const k of ['masterId', 'hideBase', 'visibleByDefault'] as const) if (!same(a[k], b[k])) no(`layer "${b.name}": its ${k} changed`);
    if (!same(a.timeline, b.timeline) && !same({ ...a.timeline, duration: 0 }, { ...b.timeline, duration: 0 })) no(`layer "${b.name}": its narration changed`);
    const fl = freshLayers.get(attrOf(xml, el, 'g') ?? '');
    const values: Record<string, string> = {};
    for (const [k, attr] of LAYER_ATTRS) if (!same(a[k], b[k])) { const v = fl && attrOf(fresh, fl, attr); if (v === undefined) return no(`layer "${b.name}" was not written`); values[attr] = v; }
    if (Object.keys(values).length) e.attrs(el, values);
    transOf(el, fl, a, b);
    if (a.timeline?.duration !== b.timeline?.duration && b.timeline) { const t = kidOf(el, 'tmProps'); if (t) e.attrs(t, { min: String(Math.round(b.timeline.duration * 1000)) }); }
    shapesOf(el, a, b, e);
  }
  const order0 = [...wasLayers.keys()].filter((id) => nowLayers.has(id)), order1 = [...nowLayers.keys()].filter((id) => wasLayers.has(id));
  if (!same(order0, order1)) no('layers were reordered');
  let lastId = Math.max(0, ...[...elByG.values()].map((l) => Number(attrOf(xml, l, 'id')) || 0));
  const numbered = (x: string) => { const { openEnd } = readSpans(x).kids[0]; return withAttr(x.slice(0, openEnd), 'id', String(++lastId)) + x.slice(openEnd); };
  let addedLayers = tryLayers.map(numbered).join('');
  for (const [id, l] of nowLayers) {
    if (wasLayers.has(id)) continue;
    if (l.masterId || placed(l.blocks).some((p) => COMPOUND.has(p.block.type) || p.block.motion)) no(`the new layer "${l.name}" holds something that needs rebuilding`);
    const g = [...freshLayers.keys()].find((x) => attrOf(fresh, freshLayers.get(x)!, 'name') === esc(l.name) && !elByG.has(x) && !addedLayers.includes(x));
    if (!g) return no(`the new layer "${l.name}" was not written`);
    const x = stripMarks(textOf(fresh, freshLayers.get(g)!));
    addedLayers += numbered(x);
  }
  if (addedLayers) {
    if (layersEl && layersEl.end !== layersEl.openEnd) e.insert(layersEl.closeStart, addedLayers);
    else if (layersEl) e.replace(layersEl, `<sldLayerLst nextIdx="0">${addedLayers}</sldLayerLst>`);
    else e.insert((kidOf(sld, 'navData') ?? no('it has no place for layers')).end, `<sldLayerLst nextIdx="0">${addedLayers}</sldLayerLst>`);
  }

  // Slide settings.
  const attrs: Record<string, string> = {};
  const copy = (attr: string) => { const v = attrOf(fresh, freshSld, attr); if (v !== undefined) attrs[attr] = v; };
  if (before.name !== after.name) attrs.name = esc(after.name);
  if (before.revisit !== after.revisit) copy('resetMode');
  if (!!before.lightbox !== !!after.lightbox) copy('hideToc');
  if (!!before.timeline?.autoAdvance !== !!after.timeline?.autoAdvance) copy('advMode');
  if (Object.keys(attrs).length) e.attrs(sld, attrs);
  if (before.notes !== after.notes) {
    const a = kidOf(sld, 'note'), b = kidOf(freshSld, 'note');
    if (a) e.replace(a, b ? textOf(fresh, b) : '<note />');
    else if (b) e.insert((kidOf(sld, 'trans') ?? no('it has no place for notes')).end, textOf(fresh, b));
  }
  if (!same(before.nav, after.nav)) {
    const a = kidOf(sld, 'navData'), b = kidOf(freshSld, 'navData');
    if (!a || !b) return no('it has no player settings');
    const values: Record<string, string> = {};
    for (const [k, list] of [['back', ['prev']], ['next', ['next']], ['seek', ['seek']], ['menu', ['menu']], ['notes', ['notes']], ['gestures', ['prevGesture', 'nextGesture']]] as [keyof NonNullable<Slide['nav']>, string[]][]) {
      if (!same(before.nav?.[k], after.nav?.[k])) for (const at of list) values[at] = attrOf(fresh, b, at) ?? 'true';
    }
    if (!same(before.nav?.submit, after.nav?.submit)) values.submit = after.nav?.submit === 'show' ? 'true' : 'false';
    if (Object.keys(values).length) e.attrs(a, values);
  }
  if (after.timeline && before.timeline?.duration !== after.timeline.duration) {
    const t = kidOf(sld, 'tmProps');
    if (t) e.attrs(t, { min: String(Math.round(after.timeline.duration * 1000)) });
  }
  let out = patchQuestion(e.apply(), before, after, fresh, gone, new Map([...maps.blocks, ...newG])) ?? no('the slide\'s question changed');

  out = patchTriggers(out, before, after, freshTrigs, maps, gone);
  out = patchBridge(out, fresh);
  // Whatever still names an object that is gone names nothing, which is what
  // Storyline does when an object is deleted.
  for (const g of gone) out = out.split(`<g>${g}</g>`).join('').split(`="${g}"`).join(`="${ZERO}"`);
  out = matchAreas(xml, out) ?? no('a hotspot area and its copy in the question do not match');
  // An object that was added or deleted changes the list as well.
  const onSlide = (s: Slide) => s.layers.flatMap((l) => flatBlocks(l.blocks)).map((b) => b.id).sort();
  if (!same(before.focusOrder, after.focusOrder) || (after.focusOrder?.length && !same(onSlide(before), onSlide(after)))) {
    out = writeTabOrder(out, after.focusOrder?.length ? tabOrderOf(stripMarks(fresh), partId) : undefined, partId) ?? no('it has no place for a focus order');
  }
  return { xml: out, rewritten };
}

function withG(xml: string, g: string): string {
  const el = readSpans(xml).kids[0];
  const old = attrOf(xml, el, 'g');
  return old && old !== g ? xml.split(old).join(g) : xml;
}
// A new object's triggers are added with the other new triggers. The links in
// its words are its own.
function stripTriggers(xml: string): string {
  const el = readSpans(xml).kids[0];
  const t = kidOf(el, 'trigLst');
  if (!t) return xml;
  const e = new Edits(xml);
  const links = t.kids.filter((k) => k.name === 'hlinkTrig').map((k) => textOf(xml, k)).join('');
  e.replace(t, links ? `<trigLst>${links}</trigLst>` : '<trigLst />');
  return e.apply();
}

// The trigger that serves the slide's web objects is Midline's own: it comes
// from the fresh copy when an object that needs it was added.
function patchBridge(xml: string, fresh: string): string {
  const mine = (text: string) => {
    const root = readSpans(text).kids[0];
    const list = kidOf(root, 'trigLst');
    const trig = list?.kids.find((k) => textOf(text, k).includes(` js="${BRIDGE_MARK}`));
    return { list, trig };
  };
  const theirs = mine(fresh);
  if (!theirs.trig) return xml;
  const add = textOf(fresh, theirs.trig);
  const jsOf = (t: string) => /\sjs="([^"]*)"/.exec(t)?.[1];
  const { list, trig } = mine(xml);
  if (!list || (trig && jsOf(textOf(xml, trig)) === jsOf(add))) return xml;
  const e = new Edits(xml);
  if (trig) e.replace(trig, add);
  else if (list.end === list.openEnd) e.replace(list, `<trigLst>${add}</trigLst>`);
  else e.insert(list.closeStart, add);
  return e.apply();
}

// A hotspot question holds a copy of each of its areas, triggers and all. The
// area on the slide is the one to edit. `copies` collects what is in such a
// list as the walk goes down.
function isAreaCopy(s: Span, copies: Set<Span>): boolean {
  if (/hotspotIntr$/i.test(s.name)) walkSpans(kidOf(s, 'choices') ?? { ...s, kids: [] }, (k) => { copies.add(k); });
  return copies.has(s);
}

function patchTriggers(xml: string, before: Slide, after: Slide, fresh: Map<string, { owner: string; xml: string }[]>, maps: StoryMaps, gone: Set<string>): string {
  const cueTime = (s: Slide, t: Trigger) => (t.cueId ? s.timeline?.cues?.find((c) => c.id === t.cueId)?.time : undefined);
  const live = new Set(after.layers.flatMap((l) => placed(l.blocks).map((p) => p.block.id)));
  // An action on an object that is gone is not a change of the trigger.
  const tidy = (t: Trigger) => ({ ...t, actions: t.actions.filter((a) => !('blockId' in a) || a.blockId === 'self' || live.has(a.blockId as string)) });
  const was = new Map(before.triggers.map((t) => [t.id, t])), now = new Map(after.triggers.map((t) => [t.id, t]));
  const changed: Trigger[] = [], added: Trigger[] = [], removed: string[] = [];
  for (const t of after.triggers) {
    const old = was.get(t.id);
    if (!old) added.push(t);
    else if (!same(tidy(old), tidy(t)) || cueTime(before, old) !== cueTime(after, t)) changed.push(t);
  }
  for (const id of was.keys()) if (!now.has(id)) removed.push(id);
  const order = (a: Trigger[], b: Map<string, Trigger>) => a.filter((t) => b.has(t.id)).map((t) => t.id);
  const reordered = !same(order(before.triggers, now), order(after.triggers, was));
  if (!changed.length && !added.length && !removed.length && !reordered) return xml;
  if (reordered) no('triggers were reordered');

  const doc = readSpans(xml);
  const lists = new Map<string, { owner: Span; list: Span | undefined }>();
  const trigs = new Map<string, Span>();
  const copies = new Set<Span>();
  walkSpans(doc, (s) => {
    if (isAreaCopy(s, copies)) return;
    const g = attrOf(xml, s, 'g');
    const list = kidOf(s, 'trigLst');
    if (!g || !list || lists.has(g)) return;
    lists.set(g, { owner: s, list });
    for (const t of list.kids) trigs.set(attrOf(xml, t, 'g') ?? '', t);
  });
  // One Storyline trigger can be several here (a Submit with its right and
  // wrong sides); those, and ones Midline made up itself, are not edited alone.
  const uses = new Map<string, number>();
  // A trigger on a shape with words is one trigger here on each of the two:
  // changed or deleted on both, it is still one change in the file.
  const family = new Map<string, string[]>();
  for (const [id, g] of maps.triggers) if (was.has(id)) family.set(g, [...(family.get(g) ?? []), id]);
  const gonePair = new Set<string>();
  for (const [g, ids] of family) {
    const bare = (t: Trigger) => { const { id: _i, sourceBlockId: s, ...rest } = t; return fingerprint({ ...rest, on: s && maps.blocks.get(s) }); };
    const twins = ids.length > 1 && ids.every((id) => bare(was.get(id)!) === bare(was.get(ids[0])!));
    const after1 = ids.map((id) => now.get(id));
    const together = twins && (after1.every((t) => !t) || (after1.every(Boolean) && after1.every((t) => bare(t!) === bare(after1[0]!))));
    uses.set(g, together ? 1 : ids.length);
    if (together) for (const id of ids.slice(1)) gonePair.add(id);
  }
  const source = (id: string): Span | null => {
    const g = maps.triggers.get(id);
    if (!g || (uses.get(g) ?? 0) > 1) return no('a trigger that belongs to the slide\'s question or start state changed');
    return trigs.get(g) ?? null;
  };
  const written = (t: Trigger) => {
    if (t.actions.some((a) => a.type === 'pulseBlock')) no('an emphasis trigger changed');
    const list = fresh.get(t.id);
    if (!list?.length) return no('a changed trigger has no Storyline form');
    // The slide keeps its own timeline markers, so a time stands on its own.
    return list.map((x) => ({ ...x, xml: x.xml.replace(/(event="OnTimelineEvent"[\s\S]*?cuePoint=")[^"]*"/, '$10"') }));
  };
  const e = new Edits(xml);
  const tail = new Map<string, string>();
  for (const id of removed) { if (gonePair.has(id) || (!maps.triggers.get(id) && picksItself(before, was.get(id)!))) continue; const s = source(id); if (s) e.replace(s, ''); }
  for (const t of changed) {
    if (gonePair.has(t.id) || (!maps.triggers.get(t.id) && picksItself(before, was.get(t.id)!) && picksItself(after, t))) continue;
    const s = source(t.id);
    const pieces = written(t);
    const home = s && [...lists].find(([, v]) => v.list?.kids.includes(s))?.[0];
    if (s && pieces.every((p) => p.owner === home)) e.replace(s, pieces.map((p, i) => (i === 0 ? withAttr(p.xml.slice(0, p.xml.indexOf('>') + 1), 'g', attrOf(xml, s, 'g')!) + p.xml.slice(p.xml.indexOf('>') + 1) : p.xml)).join(''));
    else { if (s) e.replace(s, ''); pieces.forEach((p) => tail.set(p.owner, (tail.get(p.owner) ?? '') + p.xml)); }
  }
  for (const t of added) if (!picksItself(after, t)) for (const p of written(t)) tail.set(p.owner, (tail.get(p.owner) ?? '') + p.xml);
  for (const [g, x] of tail) {
    if (gone.has(g)) continue;
    const at = lists.get(g);
    if (!at?.list) return no('a trigger\'s object was not found in the file');
    if (at.list.end === at.list.openEnd) e.replace(at.list, `<trigLst>${x}</trigLst>`);
    else e.insert(at.list.closeStart, x);
  }
  return e.apply();
}
