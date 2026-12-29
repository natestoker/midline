import type { Action, Block, BlockType, Condition, ImageProps, Layer, Project, ShapeProps, Slide, TextProps, Trigger, Variable } from '../types';
import { blockResultVariable, createBlock, createLayer, createProject, createSlide, defaultPlayerSettings, flashcardsDoneVariableName, sequenceVariableName, uid } from '../factory';
import { designSlide, type Measure } from '../../shared/slideDesigns';
import { artFor, lookById, lookFonts, lookTheme, type Look } from '../../shared/slideLooks';
import { applyMotion } from '../../shared/slideMotion';
import { THEME_BODY_FONT, THEME_HEADING_FONT, themeRef } from '../../shared/theme';
import { ICONS, type IconName } from './icons';

// What the sample courses are built from. Content slides go through the same
// designs, looks and motion as the Change design window, so an author who
// opens a sample can press Change design on any of them and carry on.

export const DARK = themeRef('dk1');
export const PAPER = themeRef('lt1');
export const DEEP = themeRef('dk2');
export const PALE = themeRef('lt2');
export const ACCENT = themeRef('accent1');
export const HEAD = THEME_HEADING_FONT;
export const BODY = THEME_BODY_FONT;

type Box = [x: number, y: number, w: number, h: number];

export function block(type: BlockType, name: string, [x, y, w, h]: Box, props: object = {}, more: Partial<Block> = {}): Block {
  const b = createBlock(type, x, y);
  return { ...b, name, w, h, props: { ...b.props, ...props } as Block['props'], ...more };
}
export const heading = (html: string, box: Box, more: Partial<TextProps> = {}): Block =>
  block('text', 'Heading', box, { html: `<h2>${html}</h2>`, fontSize: 28, fontWeight: 700, color: DARK, fontFamily: HEAD, lineHeight: 1.2, ...more });
export const words = (name: string, html: string, box: Box, more: Partial<TextProps> = {}): Block =>
  block('text', name, box, { html: `<p>${html}</p>`, fontSize: 22, color: DARK, fontFamily: BODY, ...more });
export const panel = (name: string, box: Box, fill: string, more: Partial<ShapeProps> = {}): Block =>
  block('shape', name, box, { kind: more.cornerRadius === 0 ? 'rectangle' : 'roundedRectangle', fill, borderColor: fill, borderWidth: 0, cornerRadius: 12, ...more }, { aria: 'exclude' });
export const button = (label: string, box: Box, more: object = {}): Block =>
  block('button', label, box, { label, variant: 'solid', fontSize: 20, fill: ACCENT, fontFamily: BODY, ...more });
// No alt text = decoration.
export function picture(icon: IconName, box: Box, alt = '', name?: string): Block {
  const b = block('image', name ?? (alt || 'Picture'), box, { src: ICONS[icon], fit: 'contain', alt, credit: 'Fluent Emoji by Microsoft, MIT License' } satisfies ImageProps);
  return alt ? b : { ...b, aria: 'exclude' };
}

export const when = (t: Partial<Trigger> & Pick<Trigger, 'event' | 'actions'>): Trigger => ({ id: uid('trg'), conditions: [], ...t });
export const onClick = (b: Block, ...actions: Action[]): Trigger => when({ event: 'onClick', sourceBlockId: b.id, actions });
export const is = (variableId: string, operator: Condition['operator'], value: Condition['value']): Condition => ({ variableId, operator, value });

export interface Point { title: string; body: string; icon?: IconName }

// A letter is about this wide, as a share of the type size. The browser can't
// measure a web font that hasn't loaded yet, and the samples should come out
// the same every time, so the designs get these instead. A little wide, so
// words never run out of their box.
const LETTER: Record<string, number> = { 'Archivo Black': 0.66, Bangers: 0.46, 'Patrick Hand': 0.45, Fredoka: 0.56, 'Comic Neue': 0.52, Inter: 0.56, Nunito: 0.54 };
const HEADING_SIZE: Record<string, number> = { h1: 2, h2: 1.6, h3: 1.3 };
export const estimate: Measure = (html, p, width) => {
  const size = p.fontSize * (HEADING_SIZE[/^\s*<(h\d)/.exec(html)?.[1] ?? ''] ?? 1);
  const letter = size * (LETTER[p.fontFamily ?? ''] ?? 0.56);
  let height = 0;
  for (const para of html.split(/<\/(?:p|li|h\d)>|<br\s*\/?>/)) {
    const text = para.replace(/<[^>]*>/g, '').trim();
    if (!text) continue;
    let lines = 1, at = 0;
    for (const w of text.split(/\s+/)) {
      const len = w.length * letter;
      if (len > width) height += 10000;
      if (at && at + len > width) { lines++; at = 0; }
      at += len + letter;
    }
    height += lines * size * (p.lineHeight ?? 1.35);
  }
  return height;
};

export interface Course {
  project: Project;
  look: Look;
  // A slide of a heading, an opening line and points, drawn in a design.
  designed(name: string, design: string, c: { title: string; lead?: string; eyebrow?: string; points?: Point[]; pictures?: Block[]; buttons?: Block[] }, motion?: string): Slide;
  // A slide laid out by hand, on the look's own background and artwork.
  open(name: string, blocks: Block[], opts?: { art?: boolean; fill?: string; motion?: string }): Slide;
  // Picture tiles on the left; clicking one tells its story on the right and
  // leaves a check mark on the tile.
  tiles(name: string, c: { title: string; lead: string; hint: string; points: Required<Point>[] }): Slide;
  variable(name: string, type: Variable['type'], defaultValue: Variable['defaultValue']): Variable;
  result(b: Block): Variable;
  next(s: Slide, b: Block): void;
  // The score, a line for passing or not, and buttons to go over the answers
  // or start again, all in the course's own look.
  results(pass: string, fail: string): Slide;
}

export function course(title: string, lookId: string): Course {
  const look = lookById(lookId)!;
  const project = createProject(title);
  project.theme = lookTheme(look);
  project.fonts = lookFonts(look);
  project.player = { ...defaultPlayerSettings(), ...project.player, accessibilityMenu: true };
  project.slides = [];
  const add = (s: Slide) => { project.slides.push(s); return s; };
  const made: Course = {
    project,
    look,
    designed(name, design, c, motion = 'cascade') {
      const s = createSlide(name);
      // Named by role, as a slide made by a design is, so nothing is guessed.
      const role = (b: Block, r: string): Block => ({ ...b, role: r });
      const blocks: Block[] = [];
      if (c.eyebrow) blocks.push(role(words('Eyebrow', c.eyebrow, [80, 30, 600, 30], { fontSize: 18 }), 'eyebrow'));
      blocks.push(role(heading(c.title, [80, 70, 1100, 80]), 'title'));
      if (c.lead) blocks.push(role(words('Lead', c.lead, [80, 160, 1100, 60]), 'lead'));
      (c.points ?? []).forEach((p, i) => {
        const x = 80 + (i % 3) * 380, y = 250 + Math.floor(i / 3) * 150, item = `item-${i + 1}`;
        if (p.icon) blocks.push(picture(p.icon, [x, y, 40, 40]));
        blocks.push(role(block('text', p.title, [x + 50, y, 300, 36], { html: `<h3>${p.title}</h3>`, fontSize: 18, fontFamily: HEAD, color: DARK }), `${item}-title`));
        blocks.push(role(words(`${p.title} text`, p.body, [x + 50, y + 40, 300, 90], { fontSize: 18 }), `${item}-body`));
      });
      s.layers[0].blocks = [...blocks, ...(c.pictures ?? []), ...(c.buttons ?? [])];
      const r = designSlide(s, design, project.theme, estimate, { style: look.style });
      if (!r) throw new Error(`${name}: the ${design} design doesn't take this slide`);
      return add(applyMotion(r.slide, motion));
    },
    open(name, blocks, opts = {}) {
      const s = createSlide(name);
      s.background = { type: 'color', color: opts.fill ?? PAPER };
      s.layers[0].blocks = [...(opts.art === false ? [] : artFor(look.style, s)), ...blocks];
      return add(opts.motion ? applyMotion(s, opts.motion) : s);
    },
    tiles(name, c) {
      const rows = Math.ceil(c.points.length / 3), h = (486 - 12 * (rows - 1)) / rows, art = Math.min(110, h - 66);
      const at = (i: number): Box => [64 + (i % 3) * 246, 176 + Math.floor(i / 3) * (h + 12), 234, h];
      const side: Box = [824, 176, 392, 486];
      const marks = c.points.map((p, i) => ({ ...picture('check', [at(i)[0] + 196, at(i)[1] + 10, 28, 28], '', `${p.title} seen`) }));
      const cards = c.points.map((p, i): Block => block('group', p.title, at(i), {
        blocks: [
          panel('Tile', [0, 0, 234, h], PALE, { cornerRadius: look.id === 'swiss' ? 0 : 12 }),
          picture(p.icon, [(234 - art) / 2, (h - art - 46) / 2, art, art]),
          words('Name', `<b>${p.title}</b>`, [4, h - 54, 226, 44], { align: 'center', valign: 'center', fontSize: 24 })
        ]
      }, { accLabel: p.title }));
      const s = made.open(name, [
        heading(c.title, [60, 40, 1080, 70]),
        words('Lead', c.lead, [60, 108, 1080, 48], { fontSize: 24 }),
        panel('Side', side, PALE),
        words('Hint', c.hint, [864, 330, 312, 160], { align: 'center', valign: 'center', fontSize: 26 }),
        ...cards, ...marks
      ]);
      s.triggers.push(when({ event: 'onSlideLoad', actions: marks.map((m) => ({ type: 'hideBlock', blockId: m.id })) }));
      c.points.forEach((p, i) => {
        const [x, y, w, hh] = at(i);
        const l = layer(s, p.title, [
          panel('Side', side, PALE),
          block('shape', 'Ring', [x, y, w, hh], { kind: 'roundedRectangle', fill: ACCENT, noFill: true, borderColor: ACCENT, borderWidth: 5, cornerRadius: look.id === 'swiss' ? 0 : 12 }, { aria: 'exclude' }),
          picture(p.icon, [960, 204, 120, 120]),
          heading(p.title, [854, 338, 332, 60], { align: 'center' }),
          words('About', p.body, [854, 402, 332, 240], { align: 'center', fontSize: 24 })
        ], { hideOthers: true });
        s.triggers.push(onClick(cards[i], { type: 'showBlock', blockId: marks[i].id }, { type: 'showLayer', layerId: l.id }));
      });
      return s;
    },
    variable(name, type, defaultValue) {
      const v: Variable = { id: uid('var'), name, type, defaultValue };
      project.variables.push(v);
      return v;
    },
    result(b) {
      const v: Variable = blockResultVariable(b) ?? { id: uid('var'), name: b.type === 'sequence' ? sequenceVariableName(b.id) : flashcardsDoneVariableName(b.id), type: 'boolean', defaultValue: false };
      project.variables.push(v);
      return v;
    },
    next(s, b) { s.triggers.push(onClick(b, { type: 'nextSlide' })); },
    results(pass, fail) {
      const mark = project.completion?.passingScore ?? 80;
      const review = button('Go over my answers', [390, 590, 250, 56], { variant: 'outline', fill: DARK, textColor: DARK });
      const again = button('Start the quiz again', [660, 590, 250, 56]);
      const s = made.open('How you did', [
        block('results', 'Results', [390, 100, 500, 60], { quiet: true }),
        heading('How you did', [240, 90, 800, 70], { align: 'center' }),
        block('text', 'Score', [340, 170, 600, 190], { html: '<b>%Score%%</b>', fontSize: 130, align: 'center', valign: 'center', lineHeight: 1.1, fontFamily: HEAD, color: DARK }),
        words('Pass mark', `You need ${mark}% to pass.`, [340, 365, 600, 44], { align: 'center' }),
        review, again
      ]);
      const line = (name: string, html: string) => layer(s, name, [words(`${name} message`, html, [290, 420, 700, 130], { fontSize: 28, align: 'center', valign: 'center' })]);
      const passed = line('Passed', pass), failed = line('Not passed', fail);
      Object.assign(s.layers[0].blocks.find((b) => b.type === 'results')!.props, { passLayerId: passed.id, failLayerId: failed.id });
      const score = (operator: 'gte' | 'lt'): Condition => ({ variableId: '', score: true, operator, value: mark });
      s.triggers.push(
        when({ event: 'onSlideLoad', conditions: [score('gte')], actions: [{ type: 'showLayer', layerId: passed.id }] }),
        when({ event: 'onSlideLoad', conditions: [score('lt')], actions: [{ type: 'showLayer', layerId: failed.id }] }),
        onClick(review, { type: 'reviewResults' }),
        onClick(again, { type: 'resetQuiz' })
      );
      return s;
    }
  };
  return made;
}

export function layer(s: Slide, name: string, blocks: Block[], more: Partial<Layer> = {}): Layer {
  const l: Layer = { ...createLayer(name, false), ...more, blocks };
  s.layers.push(l);
  return l;
}
