// The sample courses on the Welcome window: each one has to stay a clean
// showcase. No check findings, Test course reaches every slide and passes, the
// pictures travel inside the file, and the wording is plain.
import { runAutopilot } from '../src/engine/autopilot';
import { runChecks } from '../src/publish/checks';
import { collectText } from '../src/publish/courseText';
import { SAMPLES } from '../src/schema/demos';
import type { Block } from '../src/schema/types';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
for (const s of SAMPLES) {
  const p = s.make();
  const found = runChecks(p, 'web').filter((c) => c.sev === 'error' || c.sev === 'warn');
  eq(`${s.title}: no errors or warnings`, found.map((c) => [c.title, c.detail, c.items?.map((i) => JSON.stringify(i))]), []);
  const r = runAutopilot(p);
  eq(`${s.title}: Test course has no issues`, r.issues.map((i) => [i.title, i.detail]), []);
  eq(`${s.title}: right answers finish it`, r.runs.find((x) => x.mode === 'pass')?.completed, true);
  const all: Block[] = [];
  const walk = (bs: Block[]) => bs.forEach((b) => { all.push(b); if (b.type === 'group') walk((b.props as { blocks: Block[] }).blocks); });
  p.slides.forEach((x) => x.layers.forEach((l) => walk(l.blocks)));
  const src = all.filter((b) => b.type === 'image').map((b) => b.props as { src: string; credit?: string });
  eq(`${s.title}: every picture is inside the course`, src.filter((x) => !x.src.startsWith('data:')).length, 0);
  eq(`${s.title}: no dashes or arrows in the words`, collectText(p).map((t) => t.text).filter((t) => /[\u2014\u2192\u2713]/.test(t)), []);
}
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
