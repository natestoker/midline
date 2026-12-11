import { createDemoProject } from '../src/schema/factory';
import { runTool, TOOLS } from '../src/assistant/tools';
import { realSlides } from '../src/engine/masters';
import type { Block, Project } from '../src/schema/types';

// The one-step recipe tools that let a small local model do common asks.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, got: unknown) => eq(name, !!got, true);
const throws = (name: string, fn: () => unknown, part: string) => {
  let message = '';
  try { fn(); } catch (e) { message = (e as Error).message; }
  eq(name, message.includes(part), true);
  if (!message.includes(part)) console.log('   message was:', message || '(nothing thrown)');
};
const fresh = (): Project => createDemoProject();
const blocksOf = (p: Project, i: number): Block[] => realSlides(p)[i].layers.flatMap((l) => l.blocks);

// ---- the list ----------------------------------------------------------------
const names = TOOLS.map((t) => t.name);
eq('recipes come right after get_course', names.slice(0, 10), ['get_course', 'find', 'add_border', 'add_highlight', 'add_text', 'restyle_text', 'add_button', 'add_reveal', 'add_quiz_question', 'set_background']);
eq('every recipe description has an example', TOOLS.slice(1, 9).filter((t) => !/Example: \{/.test(t.description)).map((t) => t.name), []);

// ---- slides by number, name or id ------------------------------------------------
{
  const p = fresh();
  const s1 = realSlides(p)[0];
  eq('slide "1" finds the first slide', runTool(p, 'add_border', { slide: '1' }).slideId, s1.id);
  eq('slide "slide 1" works too', runTool(p, 'add_border', { slide: 'slide 1' }).slideId, s1.id);
  eq('a slide name works', runTool(p, 'add_border', { slide: s1.name }).slideId, s1.id);
  eq('a number works', runTool(p, 'add_border', { slide: 1 }).slideId, s1.id);
  throws('an unknown slide lists the slides', () => runTool(p, 'add_border', { slide: 'nope' }), `1. ${s1.name}`);
  throws('a missing slide lists the slides', () => runTool(p, 'add_border', {}), 'The slides are');
  // The general tools take numbers now too.
  yes('get_slide takes "1"', JSON.parse(runTool(p, 'get_slide', { slide_id: '1' }).result));
}

// ---- add_border ----------------------------------------------------------------
{
  const p = fresh();
  const before = blocksOf(p, 0).length;
  runTool(p, 'add_border', { slide: '1', color: '#22c55e', width: 8 });
  const b = blocksOf(p, 0).find((x) => x.name === 'Border');
  yes('add_border adds a block named Border', b);
  const props = b?.props as Record<string, unknown>;
  eq('border is a hollow rectangle with the color and width', [b?.type, props?.noFill, props?.borderColor, props?.borderWidth], ['shape', true, '#22c55e', 8]);
  eq('border covers the slide', [b?.x, b?.y, b?.w, b?.h], [0, 0, realSlides(p)[0].width, realSlides(p)[0].height]);
  eq('one block added', blocksOf(p, 0).length, before + 1);
  runTool(p, 'add_border', { slide: 'all' });
  eq('"all" puts a border on every slide', realSlides(p).every((s) => s.layers[0].blocks.some((x) => x.name === 'Border')), true);
  throws('a bad color says what a color looks like', () => runTool(p, 'add_border', { slide: '1', color: 'not a color!' }), '"#22c55e"');
}

// ---- add_text ------------------------------------------------------------------
{
  const p = fresh();
  const out = runTool(p, 'add_text', { slide: '2', text: 'Why it matters\n\nSecond paragraph', kind: 'body' });
  const t = blocksOf(p, 1).find((b) => b.id === JSON.parse(out.result).block_id);
  yes('add_text adds a text block', t?.type === 'text');
  const html = (t?.props as { html: string }).html;
  eq('blank line makes two paragraphs', (html.match(/<p>/g) ?? []).length, 2);
  yes('text stays inside the slide', t && t.x >= 0 && t.y + t.h <= realSlides(p)[1].height);
  const e = runTool(p, 'add_text', { slide: '2', text: '<b>x</b> & <script>', kind: 'caption' });
  const h2 = (blocksOf(p, 1).find((b) => b.id === JSON.parse(e.result).block_id)?.props as { html: string }).html;
  yes('plain text is escaped', h2.includes('&lt;script&gt;'));
  throws('text is required', () => runTool(p, 'add_text', { slide: '2' }), 'text');
}

// ---- restyle_text --------------------------------------------------------------
{
  const p = fresh();
  const out = runTool(p, 'restyle_text', { slide: 'all', which: 'all', color: '#ffffff' });
  yes('restyle_text reports how many it changed', /\d+ text/.test(out.result));
  const texts = realSlides(p).flatMap((s) => s.layers.flatMap((l) => l.blocks)).filter((b) => b.type === 'text');
  eq('every text block is white', texts.every((b) => (b.props as { color?: string }).color === '#ffffff'), true);
  throws('restyle with nothing to change says so', () => runTool(p, 'restyle_text', { slide: '1' }), 'font_size');
}

// ---- add_button ------------------------------------------------------------------
{
  const p = fresh();
  const out = runTool(p, 'add_button', { slide: '1', label: 'Continue', goes_to: 'next' });
  const id = JSON.parse(out.result).block_id;
  const s = realSlides(p)[0];
  const trig = s.triggers.find((t) => t.sourceBlockId === id);
  eq('button gets an onClick that goes next', [trig?.event, trig?.actions[0].type], ['onClick', 'nextSlide']);
  const out2 = runTool(p, 'add_button', { slide: '1', label: 'Go to 3', goes_to: '3' });
  const t2 = s.triggers.find((t) => t.sourceBlockId === JSON.parse(out2.result).block_id);
  eq('goes_to "3" jumps to slide 3', t2?.actions[0], { type: 'goToSlide', slideId: realSlides(p)[2].id });
}

// ---- add_reveal ------------------------------------------------------------------
{
  const p = fresh();
  const s = realSlides(p)[0];
  const layers = s.layers.length;
  runTool(p, 'add_reveal', { slide: '1', button_label: 'Learn more', title: 'Phishing', text: 'Phishing is a trick.' });
  eq('add_reveal adds one layer', s.layers.length, layers + 1);
  const layer = s.layers[s.layers.length - 1];
  yes('the layer is modal and hidden at start', layer.modal && !layer.visible);
  const close = layer.blocks.find((b) => b.type === 'button');
  yes('the layer has a Close button that hides it', s.triggers.some((t) => t.sourceBlockId === close?.id && t.actions.some((a) => a.type === 'hideLayer')));
  yes('the slide has a button that shows it', s.triggers.some((t) => t.actions.some((a) => a.type === 'showLayer' && a.layerId === layer.id)));
}

// ---- add_quiz_question -------------------------------------------------------------
{
  const p = fresh();
  const n = realSlides(p).length;
  const out = runTool(p, 'add_quiz_question', { question: 'Which is a phishing sign?', choices: ['Urgent tone', 'Your name spelled right', 'A known sender'], correct: [1], after_slide: '2' });
  eq('one slide added', realSlides(p).length, n + 1);
  eq('it is the third slide', realSlides(p)[2].id, out.slideId);
  const mc = blocksOf(p, 2).find((b) => b.type === 'multipleChoice');
  const props = mc?.props as { choices: { id: string; text: string }[]; correctChoiceIds: string[] };
  eq('the right choice is the first', props.correctChoiceIds, [props.choices[0].id]);
  yes('a result variable is made', p.variables.some((v) => v.name.includes(mc!.id)));
  runTool(p, 'add_quiz_question', { question: 'Pick both', choices: ['a', 'b'], correct: ['a', 'b'] });
  const last = realSlides(p)[realSlides(p).length - 1];
  const mc2 = last.layers[0].blocks.find((b) => b.type === 'multipleChoice')?.props as { allowMultiple: boolean; correctChoiceIds: string[] };
  eq('correct by text, two makes pick many', [mc2.allowMultiple, mc2.correctChoiceIds.length], [true, 2]);
  throws('correct out of range says which numbers', () => runTool(p, 'add_quiz_question', { question: 'q', choices: ['a', 'b'], correct: [5] }), '1 to 2');
}

// ---- add_button stays on the slide -------------------------------------------------
{
  const p = fresh();
  const s1 = realSlides(p)[0];
  runTool(p, 'add_button', { slide: '1', label: 'Next', goes_to: 'next', x: 1120, y: 660 });
  const bt = s1.layers[0].blocks.filter((b) => b.type === 'button').pop()!;
  yes('a button given too far right and down is pulled back inside the slide', bt.x + bt.w <= s1.width && bt.y + bt.h <= s1.height);
}

// ---- add_highlight -----------------------------------------------------------------
{
  const p = fresh();
  const s1 = realSlides(p)[0];
  const layer = s1.layers[0];
  const texts = layer.blocks.filter((b) => b.type === 'text');
  const title = texts.reduce((a, b) => (Number((b.props as { fontSize: number }).fontSize) > Number((a.props as { fontSize: number }).fontSize) ? b : a));
  runTool(p, 'add_highlight', { slide: '1', target: 'title', color: 'yellow' });
  const box = layer.blocks.find((b) => b.name === 'Highlight')!;
  yes('the box sits behind the title in drawing order', layer.blocks.indexOf(box) < layer.blocks.indexOf(title));
  eq('the box surrounds the title with room', [box.x < title.x, box.y < title.y, box.x + box.w > title.x + title.w, box.y + box.h > title.y + title.h], [true, true, true, true]);
  runTool(p, 'add_highlight', { slide: '1', target: 'title', full_width: true });
  const wide = layer.blocks.filter((b) => b.name === 'Highlight').pop()!;
  eq('full width spans the slide', [wide.x, wide.w], [0, s1.width]);
  throws('an unknown target lists the objects', () => runTool(p, 'add_highlight', { slide: '1', target: 'nope' }), 'Objects:');
}

// ---- set_background ----------------------------------------------------------------
{
  const p = fresh();
  runTool(p, 'set_background', { slide: 'all', color: '#0b1220' });
  eq('every slide gets the color', realSlides(p).every((s) => s.background?.type === 'color' && (s.background as { color: string }).color === '#0b1220'), true);
}
{
  // A locked full-slide shape hides the background: it is recolored too.
  const p = fresh();
  const s1 = realSlides(p)[0];
  runTool(p, 'add_block', { slide: '1', type: 'shape', x: 0, y: 0, w: s1.width, h: s1.height, props: { kind: 'rectangle', fill: '#ffffff' } });
  const cover = s1.layers[0].blocks[s1.layers[0].blocks.length - 1];
  cover.locked = true;
  const r = runTool(p, 'set_background', { slide: 'all', color: '#0b1220' });
  eq('a covering locked shape takes the color', (cover.props as { fill: string }).fill, '#0b1220');
  yes('the result says so', r.result.includes('was hiding the background'));
}

// ---- the forgiving front door --------------------------------------------------
{
  const p = fresh();
  const s1 = realSlides(p)[0];
  eq('a tool name in other case or with dashes works', runTool(p, 'Add-Border', { slide: '1' }).slideId, s1.id);
  throws('an unknown tool suggests the nearest', () => runTool(p, 'add_boarder', { slide: '1' }), 'Did you mean add_border');
  eq('slide_id works where slide is asked', runTool(p, 'add_border', { slide_id: '1' }).slideId, s1.id);
  eq('slide works where slide_id is asked', JSON.parse(runTool(p, 'get_slide', { slide: '1' }).result).id, s1.id);
  eq('arguments sent as a JSON string work', runTool(p, 'add_border', '{"slide": "1"}').slideId, s1.id);
  runTool(p, 'add_border', { slide: '1', border_color: '#ff0000', thickness: '12' });
  const b = blocksOf(p, 0).filter((x) => x.name === 'Border').pop()?.props as Record<string, unknown>;
  eq('field aliases and numbers as text work', [b.borderColor, b.borderWidth], ['#ff0000', 12]);
  throws('an error shows a right call', () => runTool(p, 'add_text', { slide: '1' }), 'A right call looks like {slide: "2"');
  throws('an error lists the fields', () => runTool(p, 'add_text', { slide: '1' }), 'add_text takes: slide (required), text (required)');
  const q = runTool(p, 'add_quiz_question', { question: 'q', answers: ['a', 'b'], correct_answer: 2 });
  const mc = realSlides(p).find((s) => s.id === q.slideId)!.layers[0].blocks[0].props as { choices: { id: string }[]; correctChoiceIds: string[] };
  eq('answers and a lone correct number work', mc.correctChoiceIds, [mc.choices[1].id]);
  const upd = runTool(p, 'update_block', { id: blocksOf(p, 0)[0].id, x: '100' });
  yes('update_block takes id and x as text', upd.result);
  eq('x was set from text', blocksOf(p, 0)[0].x, 100);
}

// ---- find ----------------------------------------------------------------------
{
  const p = fresh();
  runTool(p, 'add_variable', { name: 'hotspot3', type: 'boolean', default_value: false });
  const v = p.variables.find((x) => x.name === 'hotspot3')!;
  runTool(p, 'add_button', { slide: '2', label: 'Check', goes_to: 'next' });
  const s2 = realSlides(p)[1];
  const btn = s2.triggers[s2.triggers.length - 1];
  btn.actions.unshift({ type: 'setVariable', variableId: v.id, value: true } as never);
  runTool(p, 'add_text', { slide: '3', text: 'You found %hotspot3% hotspots' });
  const r = runTool(p, 'find', { query: 'hotspot3' }).result;
  yes('find names it as a variable', r.includes('hotspot3 is a variable'));
  yes('find lists the trigger that sets it, with its slide', r.includes('a trigger on slide 2'));
  yes('find lists text that shows it', /on slide 3 .*shows or uses it/.test(r));
  eq('find is read-only', TOOLS.find((t) => t.name === 'find')?.readOnly, true);
  const none = runTool(p, 'add_variable', { name: 'Lonely', type: 'number' });
  yes('an unused variable says so', none && runTool(p, 'find', { query: 'lonely' }).result.includes('Nothing in the course uses it'));
  yes('words on slides are found', runTool(p, 'find', { query: 'You found' }).result.includes('slide 3'));
  yes('nothing found says so', runTool(p, 'find', { query: 'zzqx' }).result.startsWith('Nothing in the course'));
}

// ---- "all" for the tools that add things -------------------------------------------
{
  const p = fresh();
  const n = realSlides(p).length;
  const out = runTool(p, 'add_button', { slide: 'all', label: 'Continue', goes_to: 'next' });
  eq('add_button "all" adds one to every slide but the last', realSlides(p).map((s) => s.layers[0].blocks.some((b) => b.name === 'Continue button')), [...Array(n - 1).fill(true), false]);
  yes('and says every slide is done and what it skipped', out.result.includes('every slide is done') && out.result.includes('Skipped'));
  runTool(p, 'add_text', { slide: 'all', text: 'Course footer', kind: 'caption' });
  eq('add_text "all" adds to every slide', realSlides(p).every((s) => s.layers[0].blocks.some((b) => String((b.props as { html?: string }).html ?? '').includes('Course footer'))), true);
  runTool(p, 'add_reveal', { slide: 'all', button_label: 'More', text: 'More about this.' });
  eq('add_reveal "all" adds a layer to every slide', realSlides(p).every((s) => s.layers.length >= 2), true);
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
