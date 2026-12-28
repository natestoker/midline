import { SLIDE_DESIGNS, cleanHtml, designSlide, readSlide, suggestedFamily, whyNoDesign, type Measure } from '../src/shared/slideDesigns';
import { plainSlide } from '../src/shared/slideInteractions';
import { SLIDE_TEMPLATES, buildTemplateSlide } from '../src/shared/slideTemplates';
import { createBlock, createSlide } from '../src/schema/factory';
import { textPropsOf } from '../src/shared/shapeText';
import { reflowOrder, reflowPanel } from '../src/runtime/phoneLayout';
import type { Block, Slide, TextProps } from '../src/schema/types';
let fails = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);

// A stand-in for the browser: about half an em a letter.
const EM: Record<string, number> = { h1: 2, h2: 1.6, h3: 1.3 };
const measure: Measure = (html, p, w) => {
  const fs = p.fontSize * (EM[/^\s*<(h\d)/.exec(html)?.[1] ?? ''] ?? 1);
  const paras = html.split(/<\/(?:p|li|h\d)>/).map((x) => x.replace(/<[^>]*>/g, '').trim()).filter(Boolean);
  return paras.reduce((sum, x) => sum + Math.ceil((x.length * fs * 0.55) / w) * fs * (p.lineHeight ?? 1.35), 0);
};
const words = (b: Block) => (textPropsOf(b)?.html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const text = (html: string, x: number, y: number, w: number, h: number, more: Partial<TextProps> = {}): Block => {
  const b = createBlock('text', x, y);
  return { ...b, w, h, props: { ...b.props, html, fontSize: 20, ...more } as TextProps };
};
const slideOf = (blocks: Block[]): Slide => { const s = createSlide('S'); s.width = 1280; s.height = 720; s.layers[0].blocks = blocks; return s; };
const own = (s: Slide) => s.layers[0].blocks.filter((b) => !/^(decor|art|slot|item-\d+-number)$/.test(b.role ?? ''));
// Every word a learner can reach, on any layer or inside an interaction.
const reach = (s: Slide) => {
  const found = new Set<string>();
  const walk = (v: unknown, key = ''): void => {
    if (typeof v === 'string') { if (/^(html|label|title|text|front|back|heading|body|left|right|description|content|prompt)/i.test(key)) v.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).forEach((w) => found.add(w)); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k));
  };
  s.layers.forEach((l) => l.blocks.filter((b) => !/^(decor|art|slot)$/.test(b.role ?? '')).forEach((b) => walk(b.props)));
  return found;
};
const allWords = (s: Slide) => own(s).map(words).filter(Boolean).sort().join(' | ').replace(/ \| /g, ' ').split(' ').sort().join(' ');
const noNumbers = (s: Slide) => allWords(s).split(' ').filter((w) => !/^\d+$/.test(w)).join(' ');
const theme = undefined;

const long = slideOf([
  text('<h2>A long heading that says what this whole slide is about</h2>', 80, 40, 1100, 80, { fontSize: 28 }),
  text('<p>An opening line that sets the scene for everything below it.</p>', 80, 130, 1100, 40),
  ...[0, 1, 2, 3, 4, 5].flatMap((i) => [
    text(`<h3>Point number ${i + 1}</h3>`, 80 + (i % 3) * 380, 200 + Math.floor(i / 3) * 230, 340, 40),
    text('<p>Two or three sentences explain the point. They are long enough to wrap. People do write slides like this one.</p>', 80 + (i % 3) * 380, 245 + Math.floor(i / 3) * 230, 340, 150)
  ])
]);
const slides: [string, Slide][] = [
  ...SLIDE_TEMPLATES.flatMap((t) => [{ width: 1280, height: 720 }, { width: 960, height: 540 }, { width: 720, height: 1280 }].map((size): [string, Slide] => [`${t.id} ${size.width}x${size.height}`, buildTemplateSlide(t.id, size)!.slide])),
  ['six long points', long]
];
let laidOut = 0;
for (const [name, slide] of slides) {
  if (whyNoDesign(slide)) continue;
  const before = JSON.stringify(slide);
  const flat = plainSlide(slide).slide;
  const apart = flat.layers.length !== slide.layers.length || JSON.stringify(flat) !== before;
  const bad: string[] = [];
  for (const d of SLIDE_DESIGNS) {
    const r = designSlide(slide, d.id, theme, measure);
    if (!r) { if (d.family === 'title') bad.push(`${d.id}: no layout`); continue; }
    laidOut++;
    const now = r.slide.layers[0].blocks;
    if (d.family === 'interactive' || apart) {
      const has = reach(r.slide);
      const gone = [...reach(flat)].filter((w) => !has.has(w) && !/^\d+$/.test(w)); // a bare number is drawn again, not kept
      if (gone.length) bad.push(`${d.id}: words gone: ${gone.join(' ')}`);
      const ids = r.slide.layers.flatMap((l) => l.blocks.map((b) => b.id));
      if (new Set(ids).size !== ids.length) bad.push(`${d.id}: an id twice`);
      if (r.fits && !r.slide.layers.every((l) => l.blocks.every((b) => /^(decor|art|slot)$/.test(b.role ?? '') && b.type !== 'button' || (b.w > 0 && b.h > 0 && b.x >= -1 && b.y >= -1 && b.x + b.w <= slide.width + 1 && b.y + b.h <= slide.height + 1)))) bad.push(`${d.id}: off the slide`);
      // And back again: the same words on one plain layer.
      const back = designSlide(r.slide, 'dark', theme, measure);
      const straight = designSlide(slide, 'dark', theme, measure)!;
      if (!back) bad.push(`${d.id}: no way back: ${whyNoDesign(r.slide)}`);
      else if (noNumbers(back.slide) !== noNumbers(straight.slide)) bad.push(`${d.id}: comes back as: ${allWords(back.slide)}\n      not ${allWords(straight.slide)}`);
      else if (back.slide.layers.length !== straight.slide.layers.length || back.slide.triggers.length !== straight.slide.triggers.length) bad.push(`${d.id}: leaves layers or triggers behind`);
      if (!r.fits && slide !== long) bad.push(`${d.id}: does not fit`);
      continue;
    }
    if (allWords(r.slide) !== allWords(slide)) bad.push(`${d.id}: words changed: ${allWords(r.slide)}`);
    const list = readSlide(slide).items.some((i) => i.body[0]?.id !== undefined && !slide.layers[0].blocks.some((b) => b.id === i.body[0]?.id));
    const kept = slide.layers[0].blocks.filter((b) => b.type !== 'shape' || textPropsOf(b));
    if (!kept.every((b) => now.some((x) => x.id === b.id && x.type === b.type))) bad.push(`${d.id}: lost an object`);
    if (!list && own(r.slide).length !== kept.length) bad.push(`${d.id}: ${own(r.slide).length} objects, not ${kept.length}`);
    if (new Set(now.map((b) => b.id)).size !== now.length) bad.push(`${d.id}: an id twice`);
    if (JSON.stringify(r.slide.triggers) !== JSON.stringify(slide.triggers)) bad.push(`${d.id}: triggers changed`);
    if (!r.fits) { if (slide !== long) bad.push(`${d.id}: does not fit`); continue; }
    if (!now.every((b) => /^(decor|art|slot)$/.test(b.role ?? '') || (b.w > 0 && b.h > 0 && b.x >= -1 && b.y >= -1 && b.x + b.w <= slide.width + 1 && b.y + b.h <= slide.height + 1))) bad.push(`${d.id}: off the slide ${JSON.stringify(own(r.slide).filter((b) => b.x < -1 || b.y < -1 || b.x + b.w > slide.width + 1 || b.y + b.h > slide.height + 1 || b.w <= 0 || b.h <= 0).map((b) => [b.role, b.x, b.y, b.w, b.h]))}`);
    const mine = own(r.slide);
    for (const a of mine) for (const b of mine) {
      if (d.id === 'photo-full' && (a.type === 'image' || b.type === 'image')) continue; // the words are on the photo
      if (a.id < b.id && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) bad.push(`${d.id}: ${a.role} on ${b.role}`);
    }
    // The next design reads this one exactly, and drops what it drew.
    const again = designSlide(r.slide, 'dark', theme, measure);
    const straight = designSlide(slide, 'dark', theme, measure)!;
    const shape = (s: Slide) => own(s).map((b) => [b.role, words(b), b.x, b.y, b.w, b.h]);
    if (again && JSON.stringify(shape(again.slide)) !== JSON.stringify(shape(straight.slide)) && !slide.layers[0].blocks.some((b) => b.type === 'button' || b.type === 'image')) bad.push(`${d.id}: reads back differently`);
  }
  check(`${name}: every design keeps it whole`, bad.length === 0, bad.join('\n   '));
  check(`${name}: the slide itself is untouched`, JSON.stringify(slide) === before);
}
check('says when the words do not fit', SLIDE_DESIGNS.some((d) => designSlide(long, d.id, theme, measure)?.fits === false) && SLIDE_DESIGNS.some((d) => designSlide(long, d.id, theme, measure)?.fits));
check('plenty was laid out', laidOut > 200, String(laidOut));

const roles = (s: Slide) => { const c = readSlide(s); return { title: c.title && words(c.title), lead: c.lead && words(c.lead), items: c.items.map((i) => [i.mark && words(i.mark), i.title && words(i.title), ...i.body.map(words)]) }; };
const tpl = (id: string) => buildTemplateSlide(id)!.slide;
eq('reads three cards', roles(tpl('cards')).items.length, 3);
eq('reads steps with their numbers', roles(tpl('steps')).items[1], ['2', 'Step 2', 'What to do']);
eq('reads key points', roles(tpl('summary')), { title: 'Key points', items: [1, 2, 3].map((n) => [String(n), null, 'Something to remember']) });
eq('a list becomes points', roles(tpl('text')).items, [[null, null, 'First point'], [null, null, 'Second point'], [null, null, 'Third point']]);
eq('a list stays whole with translations', readSlide(tpl('text'), { splitLists: false }).items.length, 0);
const listed = tpl('text');
eq('the list keeps its id on the first point', readSlide(listed).items[0].body[0].id, listed.layers[0].blocks[2].id);
eq('suggests by what is there', [suggestedFamily(tpl('cards')), suggestedFamily(tpl('title'))], ['content', 'title']);
eq('no points, no point designs', designSlide(tpl('quote'), 'cards', theme, measure), null);

check('a question is left alone', !!whyNoDesign(tpl('question')));
check('an empty slide says so', /no words/.test(whyNoDesign(slideOf([])) ?? ''));
const trig = tpl('cards');
trig.triggers = [{ id: 't', event: 'onClick', sourceBlockId: trig.layers[0].blocks[1].id, conditions: [], actions: [{ type: 'nextSlide' }] }];
check('a shape with a trigger is not thrown away', /trigger uses/.test(whyNoDesign(trig) ?? ''));
const locked = tpl('cards'); locked.layers[0].blocks[0].locked = true;
check('a locked object stays put', /locked/.test(whyNoDesign(locked) ?? ''));
const grouped = tpl('cards');
const g = createBlock('group', 100, 50);
grouped.layers[0].blocks = [grouped.layers[0].blocks[0], { ...g, w: 900, h: 500, props: { blocks: grouped.layers[0].blocks.slice(1).map((b) => ({ ...b, x: b.x - 100, y: b.y - 50 })) } } as Block];
eq('a plain group comes apart', roles(grouped).items, roles(tpl('cards')).items);

const shut = structuredClone(grouped); shut.layers[0].blocks[1].locked = true;
check('a locked group stays put', /locked/.test(whyNoDesign(shut) ?? ''));
const shutLayer = tpl('cards'); shutLayer.layers[0].locked = true;
check('a locked layer stays put', /locked/.test(whyNoDesign(shutLayer) ?? ''));
const known = tpl('text'); Object.assign(known.layers[0].blocks[2], { storyId: 'abc', accLabel: 'The list', audio: { src: 'x' } });
eq('only the first point of a split list keeps its Storyline id and sound', readSlide(known).items.map((i) => [i.body[0].storyId, i.body[0].audio?.src, i.body[0].accLabel]), [['abc', 'x', undefined], [undefined, undefined, undefined], [undefined, undefined, undefined]]);

const timed = tpl('cards');
timed.layers[0].blocks.forEach((b) => { if (b.name === 'Card 2 heading') b.timing = { start: 3 }; });
eq('a card comes in with its words', designSlide(timed, 'cards', theme, measure)!.slide.layers[0].blocks.filter((b) => b.role === 'decor' && b.timing?.start === 3).length, 2);
eq('typed-in colors and sizes go, the rest stays', cleanHtml('<p style="color: red; font-weight: 700"><span style="font-size:40px">a</span><font color="#fff" face="X">b</font> color="x"</p>'), '<p style=" font-weight: 700"><span>a</span><font>b</font> color="x"</p>');

// On a phone each point stays together, and words from a colored panel stay readable.
const cards = designSlide(tpl('cards'), 'cards', theme, measure)!.slide;
eq('phone order: heading then its words', reflowOrder(own(cards)).map((b) => b.role).slice(0, 5), ['title', 'item-1-title', 'item-1-body', 'item-2-title', 'item-2-body']);
const panel = slideOf([{ ...createBlock('shape', 0, 0), w: 500, h: 720, props: { ...createBlock('shape', 0, 0).props, fill: '#102030' } } as Block, text('<p>Light</p>', 40, 100, 400, 80, { color: '#ffffff' }), text('<p>Dark</p>', 600, 100, 400, 80, { color: '#111111' })]);
panel.background = { type: 'color', color: '#ffffff' };
const read = (a: string, b: string) => (a === b ? 1 : a === '#111111' && b === '#ffffff' ? 18 : 12);
eq('phone: light words bring their panel', panel.layers[0].blocks.slice(1).map((b) => reflowPanel(b, panel, read) ?? null), ['#102030', null]);

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
