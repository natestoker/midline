// The tutorials point at controls by name (data-tut). This fails when a
// control loses its name, and when a step can no longer tell it was done.
import './memStorage';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RIGHT_TABS } from '../src/state/uiStore';
import { useProjectStore } from '../src/state/projectStore';
import { createProject } from '../src/schema/factory';
import { TUTORIALS, tutorialById } from '../src/editor/tutorials/tutorials';
import { lookNow, useTutorials } from '../src/editor/tutorials/tutorialStore';

let fails = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return f === 'tutorials' ? [] : files(p);
  return /\.tsx$/.test(f) ? [p] : [];
});
const src = files(join(process.cwd(), 'src')).map((f) => readFileSync(f, 'utf8')).join('\n');
const named = new Set([...src.matchAll(/\btut\('([a-z-]+)'\)/g)].map((m) => m[1]));
// Inserts and toolbar menus take the name as a prop.
for (const m of src.matchAll(/<(?:MBtn|ToolbarMenu)\b[^>]*? name="([a-z-]+)"/g)) named.add(m[1]);
if (src.includes('tut(`rtab-${id}`)')) RIGHT_TABS.forEach((t) => named.add(`rtab-${t}`));
if (src.includes('tut(`tab-${tab.id}`)')) for (const t of ['insert', 'design', 'arrange', 'animate', 'view', 'format']) named.add(`tab-${t}`);

for (const t of TUTORIALS) {
  const lost = t.steps.flatMap((s, i) => s.targets.filter((x) => !named.has(x)).map((x) => `step ${i + 1}: ${x}`));
  check(`every control "${t.title}" points at is still there`, !lost.length, `\n   no control carries ${lost.join(', ')}\n   Put {...tut('name')} back on the control, or change the step in src/editor/tutorials/tutorials.ts.`);
  check(`"${t.title}" leads somewhere real`, !t.next || !!tutorialById(t.next), t.next);
}
check('ids are unique', new Set(TUTORIALS.map((t) => t.id)).size === TUTORIALS.length);
check('no em dashes in the words', !JSON.stringify(TUTORIALS).includes('\u2014'));

// Doing a step for real is noticed, and doing nothing is not.
const ps = () => useProjectStore.getState();
const tu = () => useTutorials.getState();
ps().setProject(createProject());
const step = () => tutorialById(tu().running!.id)!.steps[tu().running!.step];
const did = () => !!step().done?.(lookNow(), tu().start!, tu().seen);
tu().begin('click-to-reveal');
const act = (name: string, run: () => void) => { const before = did(); run(); check(name, !before && did(), `before ${before}, after ${did()}`); tu().go(tu().running!.step + 1); };
act('adding a slide is noticed', () => ps().addSlide());
act('adding a button is noticed', () => ps().addBlock('button'));
act('adding a layer is noticed', () => ps().addLayer(ps().selection.slideId));
act('text on the new layer is noticed', () => ps().addBlock('text'));
act('a trigger that shows the layer is noticed', () => ps().mutate((p) => {
  const s = p.slides.find((x) => x.id === ps().selection.slideId)!;
  s.triggers.push({ id: 't', event: 'onClick', sourceBlockId: s.layers[0].blocks[0].id, conditions: [], actions: [{ type: 'showLayer', layerId: s.layers[1].id }] });
}));

// Stopping keeps the place; finishing marks it done and clears the place.
const last = tu().running!.step;
tu().stop();
check('stopping keeps the place', tu().at['click-to-reveal'] === last && !tu().running);
tu().begin('click-to-reveal');
check('starting again picks up there', tu().running?.step === last);
tu().go(99);
check('the end marks it done', tu().done.includes('click-to-reveal') && !('click-to-reveal' in tu().at));

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
