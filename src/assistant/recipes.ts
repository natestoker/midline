import type { Block, Layer, Project, Slide, Trigger } from '../schema/types';
import { blockResultVariable, createBlock, createLayer, createSlide, uid } from '../schema/factory';
import { keepMastersLast, realSlides } from '../engine/masters';
import { pinScenes, pruneScenes } from '../engine/scenes';
import { describeTrigger } from '../engine/describeTrigger';
import type { ToolDef, ToolOutcome } from './tools';

// One-step tools for the things authors ask for most. Each does in a single
// call what would otherwise take the model four or five (read the slide,
// work out a place, add blocks, add a layer, wire a trigger). Small local
// models manage one call far more reliably than a chain of them.
//
// They pick sizes, places and styles themselves, copying what the slide
// already uses, so the model only has to say what it wants.

type Input = Record<string, unknown>;
type Run = (project: Project, input: Input) => ToolOutcome;

const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const SLIDE = str('The slide: its id, its number in the course (1 is the first), or its name. "all" where the tool says so.');

function fail(message: string): never { throw new Error(message); }
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function textIn(input: Input, key: string, example: string, required = true): string | undefined {
  const v = input[key];
  if (v === undefined || v === null || v === '') { if (required) fail(`${key} is required, for example ${example}.`); return undefined; }
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string') fail(`${key} must be text, for example ${example}.`);
  return v as string;
}
function numIn(input: Input, key: string): number | undefined {
  const v = input[key];
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) fail(`${key} must be a number.`);
  return n as number;
}
function colorIn(input: Input, key: string): string | undefined {
  const v = textIn(input, key, '"#22c55e"', false);
  if (v === undefined) return undefined;
  if (!/^#[0-9a-f]{3,8}$|^[a-z]+$|^rgba?\(/i.test(v.trim())) fail(`${key} must be a color such as "#22c55e" or "white".`);
  return v.trim();
}

// A slide by id, number or name. Small models often say "1" or "Intro".
export function findSlide(project: Project, ref: unknown): Slide {
  const real = realSlides(project);
  const list = real.map((s, i) => `${i + 1}. ${s.name} (${s.id})`).join('; ');
  if (ref === undefined || ref === null || ref === '') fail(`slide is required. The slides are: ${list}.`);
  const r = String(ref).trim();
  const byId = project.slides.find((s) => s.id === r);
  if (byId) return byId;
  const n = /^(?:slide\s*)?(\d+)$/i.exec(r);
  if (n && real[Number(n[1]) - 1]) return real[Number(n[1]) - 1];
  const byName = real.filter((s) => s.name.trim().toLowerCase() === r.toLowerCase());
  if (byName.length === 1) return byName[0];
  return fail(`There is no slide "${r}". Use an id, a number or a name. The slides are: ${list}.`);
}
function slidesFor(project: Project, ref: unknown): Slide[] {
  return String(ref ?? '').trim().toLowerCase() === 'all' ? realSlides(project) : [findSlide(project, ref)];
}

// The words in a block's props: string values only, not prop names, colors,
// addresses or embedded files.
function textValues(v: unknown): string[] {
  if (typeof v === 'string') return /^(#|data:|https?:|rgba?\()/i.test(v) ? [] : [v];
  if (Array.isArray(v)) return v.flatMap(textValues);
  if (v && typeof v === 'object') return Object.entries(v).filter(([k]) => !/id$|Id$|^id/.test(k)).flatMap(([, x]) => textValues(x));
  return [];
}
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Text the model sends: plain words, or simple HTML it wrote itself.
const asHtml = (s: string) => (/<(p|h[1-6]|ul|ol|li|strong|em|br)\b/i.test(s) ? s : s.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join(''));

interface TextLook { fontSize: number; color?: string; fontFamily?: string; fontWeight?: number; align?: 'left' | 'center' | 'right' }
function textBlocks(slide: Slide): Block[] {
  const out: Block[] = [];
  const walk = (bs: Block[]) => bs.forEach((b) => { if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks); else if (b.type === 'text') out.push(b); });
  slide.layers.forEach((l) => walk(l.blocks));
  return out;
}
const lookOf = (b: Block): TextLook => {
  const p = b.props as unknown as TextLook & { bold?: boolean };
  return { fontSize: p.fontSize, color: p.color, fontFamily: p.fontFamily, fontWeight: p.fontWeight ?? (p.bold ? 700 : undefined), align: p.align };
};
// The title is the biggest text on the slide; body text the most common
// smaller size. Looks are taken from this slide, then from any slide.
function looks(project: Project, slide: Slide): { title: TextLook; body: TextLook } {
  const pick = (s: Slide) => {
    const ts = textBlocks(s).filter((b) => plain(String((b.props as { html?: string }).html ?? '')));
    if (!ts.length) return null;
    const big = ts.reduce((a, b) => (Number((b.props as { fontSize: number }).fontSize) > Number((a.props as { fontSize: number }).fontSize) ? b : a));
    const rest = ts.filter((b) => b !== big);
    const body = rest.length ? rest.sort((a, b) => plain(String((b.props as { html?: string }).html)).length - plain(String((a.props as { html?: string }).html)).length)[0] : null;
    return { title: lookOf(big), body: body ? lookOf(body) : null };
  };
  const here = pick(slide);
  const any = realSlides(project).map(pick).find((x) => x && x.body);
  const title = here?.title ?? any?.title ?? { fontSize: 44, fontWeight: 700 };
  const body = here?.body ?? any?.body ?? { fontSize: 24 };
  return { title: { ...title, fontWeight: title.fontWeight ?? 700 }, body };
}
// A text block sized for its words.
function textBlock(html: string, look: TextLook, x: number, y: number, w: number, name: string): Block {
  const b = createBlock('text', x, y);
  b.name = name; b.w = w;
  Object.assign(b.props, { html, fontSize: look.fontSize, align: look.align ?? 'left' }, look.color ? { color: look.color } : {}, look.fontFamily ? { fontFamily: look.fontFamily } : {}, look.fontWeight ? { fontWeight: look.fontWeight } : {});
  const chars = Math.max(1, plain(html).length);
  const perLine = Math.max(8, Math.floor(w / (look.fontSize * 0.55)));
  const paras = Math.max(1, (html.match(/<(p|li|h[1-6])\b/gi) ?? []).length);
  const lines = Math.max(paras, Math.ceil(chars / perLine) + Math.max(0, paras - 1));
  b.h = Math.round(lines * look.fontSize * 1.4 + 16);
  return b;
}
// The lowest point used on the base layer (ignoring full-slide backgrounds).
function contentBottom(slide: Slide): number {
  const bs = slide.layers[0]?.blocks.filter((b) => !(b.w >= slide.width * 0.9 && b.h >= slide.height * 0.9)) ?? [];
  return bs.length ? Math.max(...bs.map((b) => b.y + b.h)) : 0;
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const RECIPE_TOOLS: ToolDef[] = [
  {
    name: 'find', readOnly: true,
    description: 'Look something up across the whole course: where a variable, object, layer or slide is used (triggers, conditions, text that shows it), or which slides mention some words. Use it for "where is X used?", "what uses X?", "which slide talks about X?". Example: {query: "hotspot3"}.',
    input_schema: { type: 'object', properties: { query: str('A variable, object, layer or slide name or id, or words to look for.') }, required: ['query'] }
  },
  {
    name: 'add_border',
    description: 'One step: draw a border (a frame) around a slide, or around every slide with slide "all". Example: {slide: "1", color: "#22c55e", width: 8}.',
    input_schema: {
      type: 'object',
      properties: { slide: SLIDE, color: str('Border color, for example "#22c55e". Left out, the course accent.'), width: num('Line thickness in pixels. Default 6.'), inset: num('Gap between the slide edge and the border, in pixels. Default 0.'), rounded: num('Corner rounding in pixels. Default 0.') },
      required: ['slide']
    }
  },
  {
    name: 'add_highlight',
    description: 'One step: put a colored box BEHIND an object, sized to it. Use for "a highlight behind the title", "a yellow box behind this text", a backdrop. target is "title" or an object name or id. Example: {slide: "1", target: "title", color: "#fde047"}. Add full_width: true for a bar across the whole slide.',
    input_schema: { type: 'object', properties: { slide: SLIDE, target: str('"title", or the name or id of an object on the slide.'), color: str('Box color, default light yellow.'), padding: { type: 'number', description: 'Pixels of room around the object, default 16.' }, full_width: { type: 'boolean', description: 'Stretch the box across the whole slide.' } }, required: ['slide', 'target'] }
  },
  {
    name: 'add_text',
    description: 'One step: add a title, heading, paragraph or caption to a slide. It is sized, placed below what is there (or at the top for a title) and styled like the text already in the course. Example: {slide: "2", text: "Why it matters", kind: "title"}.',
    input_schema: {
      type: 'object',
      properties: {
        slide: SLIDE, text: str('The words. Plain text; a blank line starts a new paragraph.'),
        kind: { type: 'string', enum: ['title', 'body', 'caption'], description: 'title: big text at the top. body: a paragraph. caption: small text. Default body.' },
        align: { type: 'string', enum: ['left', 'center', 'right'] }
      },
      required: ['slide', 'text']
    }
  },
  {
    name: 'restyle_text',
    description: 'One step: change how text looks on a slide or on every slide ("all"): size, color, font, bold, alignment. which picks titles (the biggest text on each slide), body (the rest) or all. Example: {slide: "all", which: "titles", color: "#ffffff", font_size: 48}.',
    input_schema: {
      type: 'object',
      properties: {
        slide: SLIDE, which: { type: 'string', enum: ['titles', 'body', 'all'], description: 'Default all.' },
        font_size: num('New size in pixels.'), scale: num('Or multiply the size, for example 1.2 for 20% bigger.'), color: str('New color.'), font: str('A Google font name such as "Inter" or "Merriweather".'),
        bold: { type: 'boolean' }, align: { type: 'string', enum: ['left', 'center', 'right'] }
      },
      required: ['slide']
    }
  },
  {
    name: 'add_button',
    description: 'One step: add a button that goes somewhere when clicked: "next", "previous", a slide (id, number or name) or a web address. Placed at the bottom right unless x and y are given. Example: {slide: "3", label: "Continue", goes_to: "next"}.',
    input_schema: {
      type: 'object',
      properties: { slide: SLIDE, label: str('The words on the button.'), goes_to: str('"next", "previous", a slide, or an https:// address.'), x: num('Left edge (optional).'), y: num('Top edge (optional).') },
      required: ['slide', 'label', 'goes_to']
    }
  },
  {
    name: 'add_reveal',
    description: 'One step: a button that shows more information on a pop-up layer, with a Close button on the layer. Example: {slide: "4", button_label: "Learn more", title: "Phishing", text: "Phishing is ..."}.',
    input_schema: {
      type: 'object',
      properties: { slide: SLIDE, button_label: str('Words on the button that opens it.'), title: str('Heading on the pop-up.'), text: str('The words on the pop-up.') },
      required: ['slide', 'button_label', 'text']
    }
  },
  {
    name: 'add_quiz_question',
    description: 'One step: add a new slide with a multiple choice question, scored by the course. correct lists the right choices by number (1 is the first). Example: {question: "Which is a phishing sign?", choices: ["Urgent tone", "Your name spelled right"], correct: [1], after_slide: "5"}.',
    input_schema: {
      type: 'object',
      properties: {
        question: str('The question.'), choices: { type: 'array', items: { type: 'string' }, description: 'Two to six answers.' },
        correct: { type: 'array', items: { type: 'number' }, description: 'Numbers of the right answers, 1 for the first. More than one makes it pick-all-that-apply.' },
        after_slide: str('Put the new slide after this one. Left out, at the end.'),
        feedback_correct: str('Shown when right (optional).'), feedback_incorrect: str('Shown when wrong (optional).'), title: str('Slide name (optional).')
      },
      required: ['question', 'choices', 'correct']
    }
  },
  {
    name: 'set_background',
    description: 'One step: set the background color of a slide or of every slide ("all"). Example: {slide: "all", color: "#0b1220"}.',
    input_schema: { type: 'object', properties: { slide: SLIDE, color: str('A color such as "#0b1220".') }, required: ['slide', 'color'] }
  }
];

function goAction(project: Project, to: string): Trigger['actions'][number] {
  const t = to.trim();
  if (/^next$/i.test(t)) return { type: 'nextSlide' };
  if (/^(previous|prev|back)$/i.test(t)) return { type: 'prevSlide' };
  if (/^(https?:|mailto:)/i.test(t)) return { type: 'openUrl', url: t };
  return { type: 'goToSlide', slideId: findSlide(project, t).id };
}

export const RECIPE_RUN: Record<string, Run> = {
  find: (project, input) => {
    const q = textIn(input, 'query', '"Score"') ?? '';
    const ql = q.trim().toLowerCase();
    const real = realSlides(project);
    const where = (s: Slide) => `slide ${real.indexOf(s) + 1} "${s.name}"`;
    const out: string[] = [];
    // Things with that name or id.
    const named: { kind: string; id: string; name: string }[] = [];
    for (const v of project.variables) if (v.id === q || v.name.toLowerCase() === ql) named.push({ kind: 'variable', id: v.id, name: v.name });
    for (const s of project.slides) {
      if (s.id === q || s.name.toLowerCase() === ql) named.push({ kind: 'slide', id: s.id, name: s.name });
      for (const l of s.layers) {
        if (l.id === q || l.name.toLowerCase() === ql) named.push({ kind: `layer on ${where(s)}`, id: l.id, name: l.name });
        const walk = (bs: Block[]) => bs.forEach((b) => {
          if (b.id === q || (b.name ?? '').toLowerCase() === ql) named.push({ kind: `${b.type} object on ${where(s)}`, id: b.id, name: b.name || b.type });
          if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks);
        });
        walk(l.blocks);
      }
    }
    const wordRe = (w: string) => new RegExp(`(^|[^A-Za-z0-9_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9_])`, 'i');
    for (const n of named) {
      out.push(`${n.name} is a ${n.kind} (id ${n.id}).`);
      const uses: string[] = [];
      for (const s of project.slides) {
        for (const t of s.triggers) {
          const j = JSON.stringify(t);
          if (j.includes(`"${n.id}"`) || (n.kind === 'variable' && t.actions.some((a) => a.type === 'executeJs' && wordRe(n.name).test(String((a as { code?: string }).code ?? ''))))) {
            uses.push(`a trigger on ${where(s)}: ${describeTrigger(t, s, project)}`);
          }
        }
        if (n.kind === 'variable') {
          for (const l of s.layers) {
            const walk = (bs: Block[]) => bs.forEach((b) => {
              const j = JSON.stringify(b.props ?? {});
              if (j.includes(`%${n.name}%`) || j.includes(`"${n.id}"`)) uses.push(`${b.name || b.type} on ${where(s)}${l === s.layers[0] ? '' : ` (layer "${l.name}")`} shows or uses it`);
              if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks);
            });
            walk(l.blocks);
          }
        }
      }
      out.push(uses.length ? `Used by:\n- ${uses.join('\n- ')}` : 'Nothing in the course uses it.');
    }
    // Words on slides.
    if (!named.length || ql.length > 2) {
      const hits: string[] = [];
      for (const s of real) {
        const texts: string[] = [];
        for (const l of s.layers) {
          const walk = (bs: Block[]) => bs.forEach((b) => {
            const words = plain(textValues(b.props).join(' '));
            if (words.toLowerCase().includes(ql) && b.type !== 'group') texts.push(b.name || b.type);
            if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks);
          });
          walk(l.blocks);
        }
        if ((s.notes ?? '').toLowerCase().includes(ql)) texts.push('the notes');
        if (texts.length) hits.push(`${where(s)}: ${texts.slice(0, 6).join(', ')}`);
      }
      if (hits.length) out.push(`The words "${q}" appear on:\n- ${hits.join('\n- ')}`);
    }
    if (!out.length) out.push(`Nothing in the course is named "${q}" or mentions it. get_course lists the variables, slides and layers.`);
    return { result: out.join('\n'), note: `Looked up "${q}"` };
  },

  add_border: (project, input) => {
    const slides = slidesFor(project, input.slide);
    const color = colorIn(input, 'color') ?? project.theme?.accent ?? '#3ddc97';
    const width = Math.max(1, numIn(input, 'width') ?? 6);
    const inset = Math.max(0, numIn(input, 'inset') ?? 0);
    const rounded = Math.max(0, numIn(input, 'rounded') ?? 0);
    for (const s of slides) {
      const b = createBlock('shape', inset, inset);
      b.name = 'Border'; b.w = s.width - inset * 2; b.h = s.height - inset * 2;
      Object.assign(b.props, { kind: rounded ? 'roundedRectangle' : 'rectangle', noFill: true, fill: 'transparent', borderColor: color, borderWidth: width, cornerRadius: rounded });
      s.layers[0].blocks.push(b);
    }
    return { result: `Added a border to ${plural(slides.length, 'slide')}.`, note: `Added a border to ${slides.length === 1 ? `"${slides[0].name}"` : plural(slides.length, 'slide')}`, slideId: slides[0]?.id };
  },

  add_highlight: (project, input) => {
    const s = findSlide(project, input.slide);
    const ref = textIn(input, 'target', '"title"')!.trim();
    const layer = s.layers[0];
    const texts = textBlocks(s);
    let target: Block | undefined = layer.blocks.find((b) => b.id === ref || (b.name ?? '').toLowerCase() === ref.toLowerCase());
    if (!target && /^title$/i.test(ref)) {
      const max = Math.max(0, ...texts.map((b) => Number((b.props as { fontSize: number }).fontSize) || 0));
      target = texts.find((b) => Number((b.props as { fontSize: number }).fontSize) === max);
    }
    if (!target) target = texts.find((b) => plain(String((b.props as { html?: string }).html ?? '')).toLowerCase().includes(ref.toLowerCase()));
    if (!target) fail(`no object "${ref}" on this slide. Objects: ${layer.blocks.map((b) => `"${b.name || b.type}"`).join(', ') || 'none'}. Use "title" for the title.`);
    const color = colorIn(input, 'color') ?? '#fde047';
    const pad = Math.max(0, numIn(input, 'padding') ?? 16);
    const b = createBlock('shape', target.x - pad, target.y - pad);
    b.name = 'Highlight';
    b.w = target.w + pad * 2; b.h = target.h + pad * 2;
    if (input.full_width === true || String(input.full_width) === 'true') { b.x = 0; b.w = s.width; }
    Object.assign(b.props, { kind: 'rectangle', fill: color, noFill: false });
    // Blocks are drawn in order, so inserting just before the target puts the box behind it.
    layer.blocks.splice(layer.blocks.indexOf(target), 0, b);
    return { result: `Added a ${color} highlight box behind "${target.name || target.type}" on "${s.name}".`, note: `Added a highlight behind "${target.name || target.type}"`, slideId: s.id };
  },

  add_text: (project, input) => {
    const s = findSlide(project, input.slide);
    const words = textIn(input, 'text', '"Why it matters"')!;
    const kind = String(input.kind ?? 'body');
    const { title, body } = looks(project, s);
    const look: TextLook = kind === 'title' ? title : kind === 'caption' ? { ...body, fontSize: Math.max(12, Math.round(body.fontSize * 0.75)), fontWeight: undefined } : { ...body, fontWeight: undefined };
    const align = input.align === 'center' || input.align === 'right' || input.align === 'left' ? input.align : undefined;
    if (align) look.align = align;
    const m = 60;
    const y = kind === 'title' ? m : Math.min(s.height - m - look.fontSize * 2, Math.max(m, contentBottom(s) + 24));
    const html = kind === 'title' ? `<p>${esc(plain(words))}</p>` : asHtml(words);
    const b = textBlock(html, look, m, y, s.width - m * 2, kind === 'title' ? 'Title' : kind === 'caption' ? 'Caption' : 'Text');
    if (kind === 'title') {
      // Make room: push down whatever sits where the title goes.
      const clash = s.layers[0].blocks.filter((o) => o.y < y + b.h + 16 && o.y + o.h > y && !(o.w >= s.width * 0.9 && o.h >= s.height * 0.9));
      if (clash.length) fail(`"${s.name}" already has something at the top (${clash.map((o) => o.name || o.type).join(', ')}). Change that with update_block, or use kind "body".`);
    }
    s.layers[0].blocks.push(b);
    return { result: JSON.stringify({ block_id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, font_size: look.fontSize }), note: `Added ${kind === 'title' ? 'a title' : 'text'} to "${s.name}"`, slideId: s.id };
  },

  restyle_text: (project, input) => {
    const slides = slidesFor(project, input.slide);
    const which = String(input.which ?? 'all');
    const size = numIn(input, 'font_size'); const scale = numIn(input, 'scale');
    const color = colorIn(input, 'color'); const font = textIn(input, 'font', '"Inter"', false);
    const align = input.align === 'left' || input.align === 'center' || input.align === 'right' ? input.align : undefined;
    const bold = typeof input.bold === 'boolean' ? input.bold : undefined;
    if (size === undefined && scale === undefined && !color && !font && !align && bold === undefined) fail('Say what to change: font_size, scale, color, font, bold or align. Example: {slide: "all", which: "titles", color: "#ffffff"}.');
    let count = 0;
    for (const s of slides) {
      const ts = textBlocks(s).filter((b) => plain(String((b.props as { html?: string }).html ?? '')));
      if (!ts.length) continue;
      const max = Math.max(...ts.map((b) => Number((b.props as { fontSize: number }).fontSize) || 0));
      for (const b of ts) {
        const p = b.props as unknown as Record<string, unknown>;
        const isTitle = Number(p.fontSize) === max;
        if ((which === 'titles' && !isTitle) || (which === 'body' && isTitle)) continue;
        if (size !== undefined) p.fontSize = Math.max(6, size);
        if (scale !== undefined) p.fontSize = Math.max(6, Math.round(Number(p.fontSize) * scale));
        if (color) { p.color = color; p.html = String(p.html).replace(/\s*color:\s*[^;"]+;?/gi, ''); }
        if (font) { p.fontFamily = font; p.html = String(p.html).replace(/\s*font-family:\s*[^;"]+;?/gi, ''); }
        if (align) p.align = align;
        if (bold !== undefined) { p.fontWeight = bold ? 700 : 400; delete p.bold; }
        count++;
      }
    }
    if (!count) fail(`No ${which === 'all' ? '' : which + ' '}text was found on ${slides.length === 1 ? `"${slides[0].name}"` : 'any slide'}.`);
    return { result: `Changed ${plural(count, 'text block')}.`, note: `Restyled ${plural(count, 'text block')}`, slideId: slides.length === 1 ? slides[0].id : undefined };
  },

  add_button: (project, input) => {
    const s = findSlide(project, input.slide);
    const label = textIn(input, 'label', '"Continue"')!;
    const action = goAction(project, textIn(input, 'goes_to', '"next"')!);
    const b = createBlock('button', 0, 0);
    b.name = `${label} button`;
    Object.assign(b.props, { label }, project.theme?.accent ? { fill: project.theme.accent } : {});
    // A small model often passes its own x and y from a guess at the slide
    // size, which leaves the button hanging off the slide. Keep it inside.
    b.x = Math.max(0, Math.min(s.width - b.w, numIn(input, 'x') ?? s.width - b.w - 60));
    b.y = Math.max(0, Math.min(s.height - b.h, numIn(input, 'y') ?? s.height - b.h - 48));
    s.layers[0].blocks.push(b);
    s.triggers.push({ id: uid('trg'), event: 'onClick', sourceBlockId: b.id, conditions: [], actions: [action] });
    return { result: JSON.stringify({ block_id: b.id }), note: `Added a "${label}" button to "${s.name}"`, slideId: s.id };
  },

  add_reveal: (project, input) => {
    const s = findSlide(project, input.slide);
    const btnLabel = textIn(input, 'button_label', '"Learn more"')!;
    const words = textIn(input, 'text', '"More about this topic."')!;
    const heading = textIn(input, 'title', '"More"', false);
    const { title, body } = looks(project, s);
    // The opener goes below the content, or bottom left.
    const open = createBlock('button', 60, 0);
    open.name = `${btnLabel} button`;
    Object.assign(open.props, { label: btnLabel }, project.theme?.accent ? { fill: project.theme.accent } : {});
    open.y = Math.min(s.height - open.h - 48, Math.max(60, contentBottom(s) + 24));
    s.layers[0].blocks.push(open);
    const layer: Layer = createLayer(heading || btnLabel);
    layer.modal = true;
    const pw = Math.min(760, s.width - 160), px = Math.round((s.width - pw) / 2);
    const panel = createBlock('shape', px, 0);
    panel.name = 'Pop-up panel';
    const kids: Block[] = [];
    let y = 0;
    if (heading) { const h = textBlock(`<p>${esc(heading)}</p>`, { ...title, fontSize: Math.min(title.fontSize, 36) }, px + 32, 0, pw - 64, 'Pop-up title'); kids.push(h); }
    const t = textBlock(asHtml(words), { ...body, fontWeight: undefined }, px + 32, 0, pw - 64, 'Pop-up text'); kids.push(t);
    const close = createBlock('button', 0, 0);
    close.name = 'Close button'; Object.assign(close.props, { label: 'Close' }, project.theme?.accent ? { fill: project.theme.accent } : {});
    const ph = 32 + kids.reduce((a, k) => a + k.h + 12, 0) + close.h + 32;
    const py = Math.max(40, Math.round((s.height - ph) / 2));
    y = py + 32;
    for (const k of kids) { k.y = y; y += k.h + 12; }
    close.x = px + pw - close.w - 32; close.y = y;
    Object.assign(panel, { y: py, w: pw, h: ph });
    Object.assign(panel.props, { kind: 'roundedRectangle', fill: '#ffffff', borderColor: '#d0d7de', borderWidth: 1, cornerRadius: 12 });
    // Dark text on the white panel whatever the slide uses.
    for (const k of kids) (k.props as unknown as Record<string, unknown>).color = '#1f2328';
    layer.blocks.push(panel, ...kids, close);
    s.layers.push(layer);
    s.triggers.push(
      { id: uid('trg'), event: 'onClick', sourceBlockId: open.id, conditions: [], actions: [{ type: 'showLayer', layerId: layer.id }] },
      { id: uid('trg'), event: 'onClick', sourceBlockId: close.id, conditions: [], actions: [{ type: 'hideLayer', layerId: layer.id }] }
    );
    return { result: JSON.stringify({ button_id: open.id, layer_id: layer.id }), note: `Added a "${btnLabel}" pop-up to "${s.name}"`, slideId: s.id };
  },

  add_quiz_question: (project, input) => {
    const question = textIn(input, 'question', '"Which is a phishing sign?"')!;
    const raw = input.choices;
    const choices = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/\n|;/) : []).map((c) => String(c).trim()).filter(Boolean);
    if (choices.length < 2 || choices.length > 6) fail('choices needs two to six answers, for example ["Urgent tone", "Correct spelling"].');
    const rawC = Array.isArray(input.correct) ? input.correct : [input.correct];
    const correct = rawC.map((c) => (typeof c === 'string' && !/^\d+$/.test(c) ? choices.findIndex((x) => x.toLowerCase() === c.toLowerCase()) + 1 : Number(c))).filter((n) => Number.isInteger(n) && n >= 1 && n <= choices.length);
    if (!correct.length) fail(`correct lists the right answers by number, 1 to ${choices.length}. Example: [1].`);
    const slide = createSlide(textIn(input, 'title', '"Check your understanding"', false) ?? 'Check your understanding');
    const first = realSlides(project)[0];
    if (first) { slide.width = first.width; slide.height = first.height; }
    const mc = createBlock('multipleChoice', 0, 0);
    mc.name = 'Question';
    const ids = choices.map(() => uid('ch'));
    Object.assign(mc.props, {
      question, choices: choices.map((t, i) => ({ id: ids[i], text: t })), correctChoiceIds: correct.map((n) => ids[n - 1]), allowMultiple: correct.length > 1,
      ...(textIn(input, 'feedback_correct', '"Correct."', false) ? { feedbackCorrect: textIn(input, 'feedback_correct', '', false) } : {}),
      ...(textIn(input, 'feedback_incorrect', '"Not quite."', false) ? { feedbackIncorrect: textIn(input, 'feedback_incorrect', '', false) } : {})
    });
    mc.w = Math.min(880, slide.width - 120); mc.h = Math.min(slide.height - 120, 200 + choices.length * 64);
    mc.x = Math.round((slide.width - mc.w) / 2); mc.y = Math.round((slide.height - mc.h) / 2);
    slide.layers[0].blocks.push(mc);
    const v = blockResultVariable(mc);
    if (v) project.variables.push(v);
    pinScenes(project);
    const afterRef = input.after_slide;
    if (afterRef !== undefined && afterRef !== null && afterRef !== '') {
      const after = findSlide(project, afterRef);
      project.slides.splice(project.slides.indexOf(after) + 1, 0, slide);
      if (after.sceneId) slide.sceneId = after.sceneId;
    } else {
      project.slides.push(slide);
      const last = realSlides(project).filter((x) => x.id !== slide.id).pop();
      if (last?.sceneId) slide.sceneId = last.sceneId;
    }
    keepMastersLast(project);
    pruneScenes(project);
    return { result: JSON.stringify({ slide_id: slide.id, block_id: mc.id }), note: `Added a quiz question slide "${slide.name}"`, slideId: slide.id };
  },

  set_background: (project, input) => {
    const slides = slidesFor(project, input.slide);
    const color = colorIn(input, 'color') ?? fail('color is required, for example "#0b1220".');
    // A full-slide shape or picture on the slide (often locked) hides the
    // slide background. Recolor a covering shape, so the new color shows;
    // a covering picture cannot be recolored, so say which slides it hides.
    const covered = (s: Slide, b: Block) => b.w >= s.width * 0.9 && b.h >= s.height * 0.9;
    const recolored: string[] = [];
    const hidden: string[] = [];
    for (const s of slides) {
      s.background = { type: 'color', color };
      for (const l of s.layers.slice(0, 1)) {
        for (const b of l.blocks) {
          if (!covered(s, b)) continue;
          if (b.type === 'shape') { const sp = b.props as { fill: string; noFill?: boolean }; if (!sp.noFill) { sp.fill = color; recolored.push(s.name); } }
          else if (b.type === 'image') hidden.push(s.name);
        }
      }
    }
    const extra = [
      recolored.length ? ` A full-slide shape on ${plural(recolored.length, 'slide')} was hiding the background, so its fill was changed too (even where it was locked).` : '',
      hidden.length ? ` A full-slide picture covers the background on ${hidden.map((n) => `"${n}"`).join(', ')}, so the new color does not show there. Say so to the author; the picture itself was not changed.` : ''
    ].join('');
    return { result: `Set the background of ${plural(slides.length, 'slide')}.${extra}`, note: `Set the background of ${slides.length === 1 ? `"${slides[0].name}"` : plural(slides.length, 'slide')}${recolored.length ? ` and ${plural(recolored.length, 'covering shape')}` : ''}`, slideId: slides[0]?.id };
  }
};


// "all" for the tools that add something to a slide: run once per slide, and
// say which slides were skipped and why. Small models do a few slides and then
// ask to carry on; one call for the whole course avoids that.
function forEverySlide(name: string, one: Run): Run {
  return (project, input) => {
    if (String(input.slide ?? '').trim().toLowerCase() !== 'all') return one(project, input);
    const goes = String(input.goes_to ?? '').trim().toLowerCase();
    const slides = realSlides(project);
    const done: string[] = [];
    const skipped: string[] = [];
    slides.forEach((s, i) => {
      if (name === 'add_button' && ((goes === 'next' && i === slides.length - 1) || (/^(previous|prev|back)$/.test(goes) && i === 0))) { skipped.push(`"${s.name}" (nothing ${goes === 'next' ? 'after' : 'before'} it)`); return; }
      try { one(project, { ...input, slide: s.id }); done.push(s.name); } catch (e) { skipped.push(`"${s.name}" (${(e as Error).message.split('.')[0]})`); }
    });
    if (!done.length) fail(`Nothing was added. ${skipped.join('; ')}`);
    const what = name === 'add_text' ? 'text' : name === 'add_button' ? 'a button' : 'a pop-up';
    return {
      result: `Added ${what} to ${plural(done.length, 'slide')} (every slide is done).${skipped.length ? ` Skipped: ${skipped.join('; ')}.` : ''}`,
      note: `Added ${what} to ${plural(done.length, 'slide')}`,
      slideId: slides[0]?.id
    };
  };
}
for (const name of ['add_text', 'add_button', 'add_reveal']) RECIPE_RUN[name] = forEverySlide(name, RECIPE_RUN[name]);
for (const t of RECIPE_TOOLS) {
  if (['add_text', 'add_button', 'add_reveal'].includes(t.name)) t.description = t.description.replace(/ Example: /, ' Use slide "all" to do every slide in one call. Example: ');
}

export const isRecipeInput = isObject;
