import type { Action, AudioProps, Block, Project, Slide, TextEntryProps, Trigger, VideoProps } from '../schema/types';
import { textPropsOf } from '../shared/shapeText';
import { blockDisplayName } from '../shared/blockName';
import { focusSorted } from '../shared/focusOrder';
import { reflowOrder } from '../runtime/phoneLayout';
import type { FixOp } from './accessFixes';
import type { Check } from './checks';

// Accessibility checks beyond contrast, captions and names (those live in
// checks.ts). Each finding is one of two kinds:
//   - a fix Midline can be sure of: it carries an `op`, one click does it.
//   - something only the author knows (what a picture means, whether the
//     color word is explained elsewhere): no op, it leads to the place, and a
//     `review` key lets the author say it is fine.
// Never give an op to a finding of the second kind: a made-up answer would
// turn the check green and leave the learner with the problem.

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}
const slideBlocks = (s: Slide) => s.layers.flatMap((l) => walk(l.blocks));
export const plainWords = (html: string | undefined) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// A review holds for the words that were reviewed: change them and the
// warning comes back.
export function reviewKey(check: string, id: string, words = ''): string {
  let h = 5381;
  for (let i = 0; i < words.length; i++) h = ((h * 33) ^ words.charCodeAt(i)) >>> 0;
  return `${check}:${id}:${h.toString(36)}`;
}

// ---------- hover, double-click and right-click with no key to press ----------

const MOUSE_ONLY: Partial<Record<Trigger['event'], string>> = { onHover: 'on hover', onDoubleClick: 'on a double-click', onRightClick: 'on a right-click' };
// Actions that come out the same when they run twice, so a mouse learner who
// hovers and then clicks sees no difference.
const REPEATABLE = new Set<Action['type']>(['showLayer', 'hideLayer', 'showBlock', 'hideBlock', 'setState', 'setVariable', 'openLightbox', 'goToSlide', 'pulseBlock']);

export interface MouseOnly { trigger: Trigger; leave: Trigger[]; certain: boolean }

export function mouseOnlyTriggers(slide: Slide): MouseOnly[] {
  const on = slide.triggers.filter((t) => t.enabled !== false && t.sourceBlockId);
  const clickable = new Set(on.filter((t) => t.event === 'onClick').map((t) => t.sourceBlockId));
  return on.filter((t) => MOUSE_ONLY[t.event] && !clickable.has(t.sourceBlockId)).flatMap((t) => {
    // An object that only changes its own look hides nothing from anyone.
    if (t.actions.every((a) => (a.type === 'setState' || a.type === 'pulseBlock') && (a.blockId === 'self' || a.blockId === t.sourceBlockId))) return [];
    const leave = t.event === 'onHover' ? on.filter((x) => x.event === 'onMouseLeave' && x.sourceBlockId === t.sourceBlockId) : [];
    // A layer that takes the focus would close itself again at once.
    const takesFocus = leave.length > 0 && t.actions.some((a) => a.type === 'openLightbox' || (a.type === 'showLayer' && slide.layers.find((l) => l.id === a.layerId)?.modal));
    const certain = !takesFocus && [t, ...leave].every((x) => x.actions.every((a) => REPEATABLE.has(a.type)));
    return [{ trigger: t, leave, certain }];
  });
}

// ---------- the order Tab and screen readers take ----------

// Objects a learner reads or operates.
function isRead(b: Block, slide: Slide): boolean {
  if (b.aria === 'exclude') return false;
  const text = textPropsOf(b);
  if (text && plainWords(text.html)) return true;
  if (slide.triggers.some((t) => t.sourceBlockId === b.id && t.event === 'onClick')) return true;
  return !['shape', 'text', 'image', 'cursor', 'zoomRegion', 'audio', 'group', 'symbol'].includes(b.type);
}

// Pairs in the wrong order: something is read before an object that sits
// wholly above it in the same column. Side by side is a matter of taste, an
// object that appears later is meant to be read later, and hotspots go with
// the picture they cover, so they are only compared with each other.
export function readBackwards(blocks: Block[], slide: Slide): [Block, Block] | null {
  const read = blocks.filter((b) => isRead(b, slide));
  for (let i = 0; i < read.length; i++) for (let j = i + 1; j < read.length; j++) {
    const first = read[i], then = read[j];
    if ((first.type === 'hotspot') !== (then.type === 'hotspot')) continue;
    const shared = Math.min(first.x + first.w, then.x + then.w) - Math.max(first.x, then.x);
    if (then.y + then.h > first.y + 4 || shared < Math.min(first.w, then.w) / 2) continue;
    if ((then.timing?.start ?? 0) > (first.timing?.start ?? 0)) continue;
    return [first, then];
  }
  return null;
}

export function readingOrder(slide: Slide): string[] {
  return slide.layers.flatMap((l) => (readBackwards(l.blocks, slide) ? reflowOrder(l.blocks) : l.blocks).map((b) => b.id));
}

// ---------- words too small to read ----------

// 10.5px on a slide 960 wide is Storyline's 8 point. Slides of another size
// are drawn scaled, so theirs is worked out from the size on screen.
const SMALLEST = 10.5;
export function smallText(b: Block, slide: Slide): { need: number; fits: boolean } | null {
  const p = textPropsOf(b);
  if (!p || !plainWords(p.html) || p.autofit === 'shrink') return null;
  const need = Math.ceil(SMALLEST / (Math.min(960 / slide.width, 540 / slide.height) * (b.scale ?? 1)));
  const inline = [...p.html.matchAll(/font-size\s*:\s*([\d.]+)px/gi)].map((m) => Number(m[1]));
  const least = Math.min(p.fontSize ?? 16, ...inline);
  if (least >= need) return null;
  // Certain only with one size throughout and room to spare: words are
  // counted wide (0.6 of the size a letter) so it never spills.
  const inset = { top: 8, right: 8, bottom: 8, left: 8, ...p.inset };
  const width = b.w - inset.left - inset.right;
  const lines = p.html.split(/<\/(?:p|div|li|h[1-6])>|<br\s*\/?>/i).map(plainWords).filter(Boolean)
    .reduce((n, line) => n + Math.max(1, Math.ceil((line.length * need * 0.6) / Math.max(1, width))), 0);
  const fits = !inline.length && !p.columns && !p.direction && lines * need * (p.lineHeight ?? 1.35) <= b.h - inset.top - inset.bottom;
  return { need, fits };
}

// ---------- words only the author can judge ----------

const COLORS = 'red|green|blue|yellow|orange|purple|pink|gr[ae]y|black|white|brown|teal';
const COLOR_DIRECTION = new RegExp(`\\b(?:click|tap|select|choose|pick|press|drag|find|open|see|use)\\b[^.!?]{0,40}\\b(?:${COLORS})\\b\\s+(?:\\w+\\s+)?(?:button|box|circle|shape|area|text|words?|icon|arrow|link|tab|card|square|item|part|section|dot|one|ones)s?\\b|\\b(?:in|marked|shown|highlighted)\\s+(?:in\\s+)?(?:${COLORS})\\b`, 'i');
export const namesColorOnly = (words: string): string | null => COLOR_DIRECTION.exec(words)?.[0].trim() ?? null;

const EMPTY_LABEL = /^(?:click|tap|press|select)?\s*(?:here|this|link|this link|more|read more|learn more|see more)\s*[.!>\u2026]*$/i;
export const saysNothing = (words: string): boolean => EMPTY_LABEL.test(words.trim());

// ---------- the list ----------

export function accessChecks(project: Project, authored: Project): Check[] {
  const out: Check[] = [];
  const slides = project.slides.filter((s) => !s.master);
  const done = new Set(authored.reviewed ?? []);
  const no = (s: Slide) => slides.indexOf(s) + 1;
  const at = (s: Slide, b: Block) => `Slide ${no(s)} · ${blockDisplayName(b)}`;
  const blocks = slides.flatMap((slide) => slideBlocks(slide).map((block) => ({ slide, block })));
  const player = project.player;
  type Item = NonNullable<Check['items']>[number];
  const list = (items: Item[], go: string, make: (n: number) => { title: string; detail: string }, more: Partial<Check> = {}) => {
    const open = items.filter((i) => !i.review || !done.has(i.review));
    if (!open.length) return;
    out.push({ sev: 'warn', ...make(open.length), fix: { label: go, slideId: open[0].slideId, blockId: open[0].blockId, triggerId: open[0].triggerId }, items: open, ...more });
  };

  // Pictures big enough to mean something, with no alt text and no word from
  // the author that they are decoration. Small ones and full backgrounds are
  // left as decoration, as the player treats them.
  list(blocks.filter(({ slide, block: b }) => {
    const p = b.props as { src?: string; alt?: string; placeholder?: boolean };
    const share = (b.w * b.h) / (slide.width * slide.height);
    return b.type === 'image' && !!p.src && !p.placeholder && !p.alt?.trim() && !b.accLabel?.trim() && b.aria !== 'exclude' && share >= 0.08 && share < 0.9;
  }).map(({ slide, block }) => ({ slideId: slide.id, blockId: block.id, label: at(slide, block) })), 'Add alt text', (n) => ({
    title: `${n} large picture${n === 1 ? ' has' : 's have'} no alt text`,
    detail: 'Say what each one shows, or mark it as decorative. Until then screen readers skip it.'
  }), { tool: { id: 'aiAlt', label: 'Draft with AI' } });

  // Things only a mouse can do.
  const mouse = slides.flatMap((slide) => mouseOnlyTriggers(slide).map((m) => ({ slide, ...m, block: slideBlocks(slide).find((b) => b.id === m.trigger.sourceBlockId) })).filter((m) => m.block));
  list(mouse.map(({ slide, trigger, certain, block }) => ({
    slideId: slide.id, blockId: block!.id, triggerId: trigger.id, label: `${at(slide, block!)} (${MOUSE_ONLY[trigger.event]})`,
    op: certain ? { kind: 'keyboard', slideId: slide.id, triggerId: trigger.id } as FixOp : undefined
  })), 'Open trigger', (n) => ({
    title: `${n} trigger${n === 1 ? ' needs' : 's need'} a mouse`,
    detail: 'Learners on a keyboard or a touch screen can\'t hover, double-click or right-click. Fix makes a click, Enter or Space do the same.'
  }));

  // Tab order. Read from the course as authored: the order is kept by the
  // slide's own objects.
  const order = authored.slides.filter((s) => !s.master && !s.lightbox && !s.focusOrder?.length).flatMap((s) => {
    const pair = s.layers.map((l) => readBackwards(l.blocks, s)).find(Boolean);
    if (!pair) return [];
    const ids = readingOrder(s);
    const solved = s.layers.every((l) => !readBackwards(focusSorted(l.blocks, ids), s));
    return [{ slideId: s.id, blockId: pair[1].id, label: `Slide ${authored.slides.indexOf(s) + 1} · ${blockDisplayName(pair[0])} is read before ${blockDisplayName(pair[1])}`, op: solved ? { kind: 'readingOrder', slideId: s.id } as FixOp : undefined }];
  });
  list(order, 'Go to slide', (n) => ({
    title: `${n} slide${n === 1 ? ' is' : 's are'} read out of order`,
    detail: 'Tab and screen readers reach something lower on the slide before what is above it. Fix sets the focus order top to bottom. Nothing moves on the slide.'
  }));

  // Words too small to read.
  list(blocks.flatMap(({ slide, block }) => {
    const small = smallText(block, slide);
    if (!small) return [];
    return [{ slideId: slide.id, blockId: block.id, label: `${at(slide, block)}${small.fits ? '' : ' (no room to grow by itself)'}`, review: reviewKey('small', block.id),
      op: small.fits ? { kind: 'textSize', slideId: slide.id, blockId: block.id, size: small.need } as FixOp : undefined }];
  }), 'Go to text', (n) => ({
    title: `${n} text${n === 1 ? ' is' : 's are'} very small`,
    detail: 'Smaller than 8 point at normal size. Fix makes the words bigger where the box has room.'
  }));

  // Directions that rest on a color, and links that say "click here".
  const words = blocks.filter(({ block }) => block.aria !== 'exclude').map((x) => ({ ...x, html: x.block.type === 'button' ? String((x.block.props as { label?: string }).label ?? '') : textPropsOf(x.block)?.html ?? '' })).filter((x) => x.html);
  list(words.flatMap(({ slide, block, html }) => {
    const said = namesColorOnly(plainWords(html));
    return said ? [{ slideId: slide.id, blockId: block.id, label: `Slide ${no(slide)} · "${said}"`, review: reviewKey('color', block.id, said) }] : [];
  }), 'Go to text', (n) => ({
    title: `${n} text${n === 1 ? ' points' : 's point'} to something by its color`,
    detail: 'Learners who can\'t tell the colors apart need another clue, such as a name, a label or an icon.'
  }));
  list(words.flatMap(({ slide, block, html }) => {
    const labels = block.type === 'button' ? [html] : [...html.matchAll(/<a\s[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => m[1]);
    const bad = labels.map(plainWords).find(saysNothing);
    return bad ? [{ slideId: slide.id, blockId: block.id, label: `Slide ${no(slide)} · "${bad}"`, review: reviewKey('label', block.id, bad) }] : [];
  }), 'Go to text', (n) => ({
    title: `${n} link${n === 1 ? ' or button doesn\'t' : 's or buttons don\'t'} say where ${n === 1 ? 'it leads' : 'they lead'}`,
    detail: 'Screen reader users often hear links on their own, out of the sentence. Name the page or the action.'
  }));

  // Fields to type in that a screen reader can only call "edit text".
  list(blocks.filter(({ block: b }) => b.type === 'textEntry' && !b.accLabel?.trim() && !(b.props as TextEntryProps).placeholder?.trim())
    .map(({ slide, block }) => ({ slideId: slide.id, blockId: block.id, label: at(slide, block) })), 'Add a label', (n) => ({
    title: `${n} text field${n === 1 ? ' has' : 's have'} no label`,
    detail: 'Give it a placeholder or a screen-reader label that says what to type.'
  }));

  // Audio learners play themselves, with nothing to read instead.
  list(blocks.filter(({ slide, block: b }) => {
    const p = b.props as AudioProps;
    return b.type === 'audio' && !!p.src && !p.hideInPlayer && p.controls && !p.transcript?.trim() && !slide.timeline?.captionsVtt?.trim();
  }).map(({ slide, block }) => ({ slideId: slide.id, blockId: block.id, label: at(slide, block), review: reviewKey('audio', block.id),
    // Certain only for a clip an AI voice read out from a script.
    op: (block.props as AudioProps).spoken?.trim() ? { kind: 'transcript', slideId: slide.id, blockId: block.id } as FixOp : undefined })), 'Go to audio', (n) => ({
    title: `${n} audio clip${n === 1 ? ' has' : 's have'} no transcript`,
    detail: 'Type what is said under Transcript in the clip\'s settings. Fix does it for clips made from a voice script. For music, or words already on the slide, choose This is fine.'
  }));

  const set = (title: string, detail: string, label: string, op: FixOp) => out.push({ sev: 'warn', title, detail, op, opLabel: label });

  // Captions with no transcript beside them.
  if (!player?.transcript) {
    const n = slides.filter((s) => s.timeline?.captionsVtt?.trim()).length;
    if (n) set('Captions have no transcript', `${n} slide${n === 1 ? ' has' : 's have'} captions, but learners can't read them as a page. A Transcript tab in the player shows them.`, 'Add the Transcript tab', { kind: 'player', set: { transcript: true } });
  }
  // A way to stop what plays by itself.
  if (player?.playPause === false && slides.some((s) => s.timeline)) {
    set('Learners can\'t pause the slides', 'The play and pause button is off, and some slides play on a timeline.', 'Show play and pause', { kind: 'player', set: { playPause: true } });
  }
  list(blocks.filter(({ slide, block: b }) => {
    const p = b.props as VideoProps;
    return b.type === 'video' && !!p.src && p.autoplay && !p.controls && !p.pauseOnClick && !(slide.timeline && b.timing);
  }).map(({ slide, block }) => ({ slideId: slide.id, blockId: block.id, label: at(slide, block), op: { kind: 'videoControls', slideId: slide.id, blockId: block.id } as FixOp })), 'Go to video', (n) => ({
    title: `${n} video${n === 1 ? ' plays' : 's play'} by ${n === 1 ? 'itself' : 'themselves'} and can't be paused`,
    detail: 'Fix shows the video\'s own controls.'
  }));
  if (!player?.accessibilityMenu) {
    const moving = blocks.filter(({ block: b }) => b.emphasis && b.emphasis !== 'none');
    if (moving.length) set(
      moving.length === 1 ? '1 object never stops moving' : `${moving.length} objects never stop moving`,
      `${at(moving[0].slide, moving[0].block)}${moving.length > 1 ? ' and others' : ''}. Learners need a way to stop movement. The player's Accessibility button has Reduce motion, along with text size and larger captions.`,
      'Add the Accessibility button', { kind: 'player', set: { accessibilityMenu: true } });
  }
  // Time limits: only the author knows whether the limit is the point.
  for (const q of project.quizzes ?? []) {
    const review = reviewKey('timed', q.id, String(q.timeLimit ?? 0));
    if ((q.timeLimit ?? 0) > 0 && !q.blend?.length && !done.has(review)) {
      out.push({ sev: 'warn', title: `"${q.name}" has a time limit`, detail: 'Some learners need longer to read and answer. Take the limit off or give more time, unless the test has to be timed.', review, settings: { section: 'quizzes', label: 'Open Quizzes' } });
    }
  }
  if (done.size) out.push({ sev: 'pass', title: `${done.size} accessibility warning${done.size === 1 ? '' : 's'} marked as fine by you`, op: { kind: 'unreview' }, opLabel: 'Check again' });
  return out;
}
