import type { Action, Block, BlockType, Condition, CursorProps, Layer, Slide, Trigger, Variable } from '../schema/types';
import { blockResultVariable, createBlock, createLayer, createSlide, uid } from '../schema/factory';
import { CURSOR_GLYPHS } from '../blocks/cursor/glyph';
import { THEME_BODY_FONT, themeRef } from './theme';

// Step-by-step screen simulations, after Storyline's: one set of screens
// makes slides that show the task (view), let learners do it with help (try),
// or check that they can (test). The slides are ordinary slides made of
// ordinary objects, so everything on them can be changed afterwards.

export type SimMode = 'view' | 'try' | 'test';
export type SimAction = 'click' | 'doubleClick' | 'type' | 'key' | 'none';

export interface SimStep {
  id: string;
  src: string; // the screen, as a data URL
  w: number;
  h: number;
  action: SimAction;
  // Where it happens, as fractions of the screen (0 to 1).
  box?: { x: number; y: number; w: number; h: number };
  target?: string; // what is there: "Save button"
  text?: string;   // type: what to type. key: the key
  say?: string;    // the instruction learners read
}

export const SIM_MODES: readonly { id: SimMode; label: string; about: string }[] = [
  { id: 'view', label: 'Show it', about: 'Plays by itself: the pointer moves and clicks while learners watch' },
  { id: 'try', label: 'Try it', about: 'Learners do each step with instructions. A wrong click shows them where to go' },
  { id: 'test', label: 'Test it', about: 'Learners do each step without help, and each is scored. Only instructions you wrote yourself are shown' }
];

const needsBox = (a: SimAction): boolean => a === 'click' || a === 'doubleClick' || a === 'type';

// What a step still lacks, for the author. Null when it is ready.
export function stepProblem(s: SimStep): string | null {
  if (needsBox(s.action) && !s.box) return s.action === 'type' ? 'Mark the box to type in' : 'Mark where to click';
  if (s.action === 'type' && !s.text?.trim()) return 'Say what to type';
  if (s.action === 'key' && !s.text?.trim()) return 'Choose the key';
  return null;
}

const KEY_NAMES: Record<string, string> = { ' ': 'the space bar', Escape: 'Esc', ArrowUp: 'the up arrow', ArrowDown: 'the down arrow', ArrowLeft: 'the left arrow', ArrowRight: 'the right arrow' };

export function instruction(s: SimStep): string {
  if (s.say?.trim()) return s.say.trim();
  const target = s.target?.trim();
  switch (s.action) {
    case 'click': return target ? `Click ${target}.` : 'Click here.';
    case 'doubleClick': return target ? `Double-click ${target}.` : 'Double-click here.';
    case 'type': return `Type "${s.text ?? ''}"${target ? ` in ${target}` : ''}.`;
    case 'key': return `Press ${KEY_NAMES[s.text ?? ''] ?? s.text ?? ''}.`;
    default: return '';
  }
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DARK = themeRef('dk1');
const PAPER = themeRef('lt1');
const ACCENT = themeRef('accent1');

type Box = [x: number, y: number, w: number, h: number];

function block(type: BlockType, name: string, [x, y, w, h]: Box, props: object): Block {
  const b = createBlock(type, Math.round(x), Math.round(y));
  return { ...b, name, w: Math.round(w), h: Math.round(h), props: { ...b.props, ...props } as Block['props'] };
}

const trigger = (t: Partial<Trigger> & Pick<Trigger, 'event' | 'actions'>): Trigger => ({ id: uid('trg'), conditions: [], ...t });

export function buildSimulation(steps: SimStep[], mode: SimMode, size: { width: number; height: number }): { slides: Slide[]; variables: Variable[] } {
  const variables: Variable[] = [];
  const slides = steps.map((s, i) => stepSlide(s, i, mode, size, variables));
  return { slides, variables };
}

function stepSlide(s: SimStep, i: number, mode: SimMode, size: { width: number; height: number }, variables: Variable[]): Slide {
  const { width: W, height: H } = size;
  const k = H / 720; // text and buttons grow with the slide
  const slide = createSlide(`${SIM_MODES.find((m) => m.id === mode)!.label}: step ${i + 1}`);
  slide.width = W;
  slide.height = H;
  slide.phoneLayout = 'fit';
  slide.background = { type: 'color', color: DARK };
  const fit = Math.min(W / s.w, H / s.h);
  const frame = { w: s.w * fit, h: s.h * fit, x: (W - s.w * fit) / 2, y: (H - s.h * fit) / 2 };
  const at: Box | null = s.box && needsBox(s.action)
    ? [frame.x + s.box.x * frame.w, frame.y + s.box.y * frame.h, Math.max(8, s.box.w * frame.w), Math.max(8, s.box.h * frame.h)]
    : null;
  const base = slide.layers[0].blocks;
  base.push(block('image', 'Screen', [frame.x, frame.y, frame.w, frame.h], { src: s.src, fit: 'fill', alt: `The screen at step ${i + 1}` }));

  // The words go where they don't cover the spot.
  const low = !at || at[1] + at[3] / 2 < H / 2;
  const barH = 64 * k;
  const bar = (words: string, name = 'Instruction'): Block[] => {
    const box: Box = [W * 0.15, low ? H - barH - 24 * k : 24 * k, W * 0.7, barH];
    return [
      block('shape', `${name} panel`, box, { fill: PAPER, borderColor: ACCENT, borderWidth: 2, cornerRadius: Math.round(8 * k) }),
      block('text', name, [box[0] + 16 * k, box[1], box[2] - 32 * k, box[3]], { html: `<p>${esc(words)}</p>`, fontSize: Math.round(22 * k), align: 'center', valign: 'center', color: DARK, fontFamily: THEME_BODY_FONT, autofit: 'shrink' })
    ];
  };
  const ring = (box: Box): Block => block('shape', 'Highlight', [box[0] - 4, box[1] - 4, box[2] + 8, box[3] + 8], { fill: ACCENT, noFill: true, borderColor: ACCENT, borderWidth: Math.max(3, Math.round(4 * k)), cornerRadius: 6 });
  const says = instruction(s);

  if (mode === 'view') {
    if (says) base.push(...bar(says));
    if (at) base.push(...pointer(at, s.action, W, H, k));
    if (at && s.action === 'type') base.push({ ...typed(s, at), timing: { start: 1.8 } });
    slide.timeline = { duration: Math.max(3, Math.min(9, 2 + says.length * 0.06)), autoAdvance: true };
    return slide;
  }

  // A step with nothing to do is there to be read: Next moves on.
  if (s.action === 'none') { if (says) base.push(...bar(says)); return slide; }

  const test = mode === 'test';
  const onward: Action[] = test ? [{ type: 'markCorrect' }, { type: 'nextSlide' }] : [{ type: 'nextSlide' }];
  if (test) slide.nav = { next: 'hide', back: 'hide' };

  // The help: a layer that rings the spot, or in a test says it was wrong.
  const help: Layer = { ...createLayer(test ? 'Not right' : 'Help'), modal: test || undefined };
  const wrong: Action[] = test ? [{ type: 'markIncorrect' }, { type: 'showLayer', layerId: help.id }] : [{ type: 'showLayer', layerId: help.id }];

  // Anywhere else on the screen. Under the spot, so the spot wins.
  // Named for screen readers only: a tooltip would point at the spot.
  const elsewhere = { ...block('hotspot', 'Anywhere else', [0, 0, W, H], { tooltip: '' }), accLabel: 'Somewhere else on the screen' };
  const missed = trigger({ event: 'onClick', sourceBlockId: elsewhere.id, actions: wrong });
  if (s.action !== 'key') { base.push(elsewhere); slide.triggers.push(missed); }

  if (at && (s.action === 'click' || s.action === 'doubleClick')) {
    const spot = { ...block('hotspot', 'Right spot', at, { tooltip: '' }), accLabel: s.target?.trim() || 'A spot on the screen' };
    base.push(spot);
    slide.triggers.push(trigger({ event: s.action === 'click' ? 'onClick' : 'onDoubleClick', sourceBlockId: spot.id, actions: onward }));
  } else if (at && s.action === 'type') {
    const field: Block = { ...block('textEntry', s.target?.trim() || 'Text box', at, { placeholder: '', fill: '#ffffff', textColor: '#111111', borderColor: '#767676', fontFamily: THEME_BODY_FONT, fontSize: Math.max(10, Math.round(Math.min(at[3] * 0.5, 28 * k))) }), accLabel: s.target?.trim() || 'Text box' };
    base.push(field);
    const v = blockResultVariable(field)!;
    variables.push(v);
    const is = (operator: 'eqIgnoreCase' | 'neIgnoreCase'): Condition => ({ variableId: v.id, operator, value: s.text!.trim() });
    const done = block('button', 'Done', [Math.min(W - 128 * k, at[0] + at[2] + 12 * k), at[1], 112 * k, Math.max(36 * k, Math.min(at[3], 52 * k))], { label: 'Done', fontSize: Math.round(18 * k), fill: ACCENT, fontFamily: THEME_BODY_FONT });
    // No room on the right: under the box, or over it at the bottom.
    if (at[0] + at[2] + 124 * k > W) { done.x = Math.round(at[0]); done.y = Math.round(at[1] + at[3] + 60 * k > H ? at[1] - 60 * k : at[1] + at[3] + 8 * k); }
    base.push(done);
    slide.triggers.push(
      trigger({ event: 'onClick', sourceBlockId: done.id, conditions: [is('eqIgnoreCase')], actions: onward }),
      trigger({ event: 'onClick', sourceBlockId: done.id, conditions: [is('neIgnoreCase')], actions: wrong })
    );
  } else if (s.action === 'key') {
    slide.triggers.push(trigger({ event: 'onKeyPress', key: s.text!, actions: onward }));
    // A way on for learners who have no such key, such as on a phone.
    const skip = block('button', 'I can\'t press it', [W - 220 * k, 24 * k, 196 * k, 44 * k], { label: test ? 'I don\'t know' : 'Skip this step', fontSize: Math.round(16 * k), fill: ACCENT, fontFamily: THEME_BODY_FONT });
    base.push(skip);
    slide.triggers.push(trigger({ event: 'onClick', sourceBlockId: skip.id, actions: test ? wrong : [{ type: 'nextSlide' }] }));
  }

  if (!test) {
    if (says) base.push(...bar(says));
    if (at) { help.blocks.push(ring(at)); slide.layers.push(help); }
    else slide.triggers = slide.triggers.filter((t) => t !== missed);
    return slide;
  }

  // In a test the words are the task when the author wrote one; the ready
  // sentence would give the answer away.
  if (s.say?.trim() || s.action === 'type') base.push(...bar(says, 'Task'));
  const go = block('button', 'Continue', [W / 2 - 90 * k, H / 2 + 30 * k, 180 * k, 52 * k], { label: 'Continue', fontSize: Math.round(20 * k), fill: ACCENT, fontFamily: THEME_BODY_FONT });
  help.blocks.push(
    block('shape', 'Panel', [W / 2 - 280 * k, H / 2 - 110 * k, 560 * k, 220 * k], { fill: PAPER, borderColor: PAPER, borderWidth: 0, cornerRadius: Math.round(12 * k) }),
    block('text', 'Feedback', [W / 2 - 250 * k, H / 2 - 90 * k, 500 * k, 110 * k], { html: `<p>Not quite. ${esc(answer(s))}</p>`, fontSize: Math.round(22 * k), align: 'center', valign: 'center', color: DARK, fontFamily: THEME_BODY_FONT, autofit: 'shrink' }),
    go
  );
  slide.layers.push(help);
  slide.triggers.push(trigger({ event: 'onClick', sourceBlockId: go.id, actions: [{ type: 'nextSlide' }] }));
  return slide;
}

// Where a simulation ends when the course has nothing after it: the last step
// goes to the next slide, and that would do nothing.
export function simulationEnd(size: { width: number; height: number }): Slide {
  const { width: W, height: H } = size;
  const k = H / 720;
  const slide = createSlide('Simulation finished');
  slide.width = W;
  slide.height = H;
  slide.background = { type: 'color', color: DARK };
  slide.layers[0].blocks.push(
    block('shape', 'Panel', [W / 2 - 280 * k, H / 2 - 90 * k, 560 * k, 180 * k], { fill: PAPER, borderColor: PAPER, borderWidth: 0, cornerRadius: Math.round(12 * k) }),
    block('text', 'Finished', [W / 2 - 250 * k, H / 2 - 60 * k, 500 * k, 120 * k], { html: '<p>That was the last step.</p>', fontSize: Math.round(28 * k), align: 'center', valign: 'center', color: DARK, fontFamily: THEME_BODY_FONT, autofit: 'shrink' })
  );
  return slide;
}

// The step in plain words, whatever task the author wrote for it.
function answer(s: SimStep): string {
  if (needsBox(s.action) && s.action !== 'type' && !s.target?.trim()) return 'That was not the right place.';
  return `The step was: ${instruction({ ...s, say: undefined })}`;
}

function pointer(at: Box, action: SimAction, W: number, H: number, k: number): Block[] {
  const [hx, hy] = CURSOR_GLYPHS.arrow.hot;
  const w = 32 * k;
  const x = at[0] + at[2] / 2;
  const y = at[1] + at[3] / 2;
  const props: Partial<CursorProps> = {
    // From the middle of the screen's far half, so it always has a way to go.
    fromX: Math.round((x > W / 2 ? W * 0.3 : W * 0.7) - x),
    fromY: Math.round((y > H / 2 ? H * 0.4 : H * 0.6) - y),
    click: action === 'doubleClick' ? 'double' : 'single',
    clickSound: true
  };
  return [{ ...block('cursor', 'Pointer', [x - hx * w, y - hy * w, w, w], props), timing: { start: 0.4 } }];
}

function typed(s: SimStep, at: Box): Block {
  return block('text', 'Typed words', at, { html: `<p>${esc(s.text ?? '')}</p>`, fontSize: Math.max(10, Math.round(at[3] * 0.5)), color: '#111111', valign: 'center', fontFamily: THEME_BODY_FONT, inset: { left: 6 } });
}

// ---- taking the screens --------------------------------------------------------
// While the author works, the shared screen is looked at a few times a second
// at a tiny size. A screen is kept once it has changed and then held still.

export const LOOK_W = 96;
export const LOOK_H = 54;
export const MAX_STEPS = 60;

// How many of the tiny picture's squares differ. RGBA in, as from getImageData.
export function changedSquares(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++;
  }
  return n;
}

const STILL = 3;   // a blinking caret or a ticking clock is less than this
const CHANGED = 8; // a menu opening is more than this

export class ScreenWatcher {
  private kept: Uint8ClampedArray | null = null;
  private last: Uint8ClampedArray | null = null;
  // Whether this look is a new screen to keep.
  look(now: Uint8ClampedArray): boolean {
    const still = this.last !== null && changedSquares(this.last, now) <= STILL;
    this.last = now;
    if (!still || (this.kept && changedSquares(this.kept, now) < CHANGED)) return false;
    this.kept = now;
    return true;
  }
}
