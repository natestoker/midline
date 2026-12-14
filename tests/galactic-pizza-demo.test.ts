// The Galactic Pizza sample course: it has to stay a clean showcase. No
// check findings, Test course passes both ways, at most 25 slides, one slide
// size (Storyline keeps one), and only blocks Save as Storyline converts.
import { runAutopilot } from '../src/engine/autopilot';
import { runChecks } from '../src/publish/checks';
import { createSpacePizzaProject } from '../src/schema/demoSpacePizza';
import type { Block } from '../src/schema/types';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const p = createSpacePizzaProject();
eq('16 slides (15 plus a lightbox)', [p.slides.length, p.slides.filter((s) => s.lightbox).length], [16, 1]);
eq('every slide is 1280 by 720', [...new Set(p.slides.map((s) => `${s.width}x${s.height}`))], ['1280x720']);
eq('no errors or warnings from the checks', runChecks(p, 'web').filter((c) => c.sev === 'error' || c.sev === 'warn').map((c) => c.title), []);

const r = runAutopilot(p);
eq('Test course: no issues', r.issues.map((i) => i.title), []);
eq('Test course: right answers finish at 100%, wrong answers do not finish', r.runs.map((x) => [x.mode, x.completed, x.score]), [['pass', true, 100], ['fail', false, 0]]);
eq('Test course: every slide reached', r.reached.length, p.slides.filter((s) => !s.lightbox).length);

const all: Block[] = [];
const walk = (bs: Block[]) => bs.forEach((b) => { all.push(b); if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks); });
p.slides.forEach((s) => s.layers.forEach((l) => walk(l.blocks)));
// Types storyExport writes as Storyline objects (no outlined "not converted" box).
const SAVES = new Set(['text', 'shape', 'image', 'button', 'group', 'textEntry', 'tabs', 'flashcards', 'slider', 'sequence', 'matching', 'multipleChoice', 'fillBlank', 'dragDrop', 'scenario', 'checklist', 'results', 'varDisplay', 'timer']);
eq('only block types that Save as Storyline converts', [...new Set(all.map((b) => b.type))].filter((t) => !SAVES.has(t)), []);
eq('one quiz block per slide (Storyline allows one question per slide)', p.slides.filter((s) => s.layers[0].blocks.filter((b) => ['sequence', 'matching', 'multipleChoice', 'fillBlank', 'dragDrop'].includes(b.type)).length > 1).map((s) => s.name), []);
eq('the call sign field writes CallSign', all.filter((b) => b.type === 'textEntry').map((b) => p.variables.find((v) => v.id === (b.props as { variableId?: string }).variableId)?.name), ['CallSign']);
const pics = all.filter((b) => b.type === 'image').map((b) => b.props as { src: string; credit?: string });
eq('the course has pictures', pics.length > 20, true);
eq('every picture is embedded, so the course works offline', pics.filter((x) => !x.src.startsWith('data:image/svg+xml;base64,')).length, 0);
eq('every picture credits Fluent Emoji', pics.filter((x) => !/Fluent Emoji/.test(x.credit ?? '')).length, 0);

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
