// SCORM 1.2 status pairs (Storyline's LMS reporting options) and the
// "number of slides viewed" completion rule.
import { Scorm12Adapter, statusFor } from '../src/tracking/scorm12';
import { Runtime } from '../src/engine/runtime';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq('pass / fail words for each pair',
  (['passed-incomplete', 'passed-failed', 'completed-incomplete', 'completed-failed', undefined] as const).map((p) => [statusFor(p, true), statusFor(p, false)]),
  [['passed', null], ['passed', 'failed'], ['completed', null], ['completed', 'failed'], ['passed', 'failed']]);

const w: any = { parent: null, opener: null };
w.parent = w;
(globalThis as any).window = w;
const run = (pair: any, events: any[]) => {
  const store: Record<string, string> = {};
  w.API = { LMSInitialize: () => 'true', LMSGetValue: (k: string) => store[k] ?? '', LMSSetValue: (k: string, v: string) => { store[k] = v; return 'true'; }, LMSCommit: () => 'true', LMSFinish: () => 'true', LMSGetLastError: () => '0' };
  const a = new Scorm12Adapter(pair); a.initialize('t');
  events.forEach((e) => a.handle(e));
  return store['cmi.core.lesson_status'];
};
const fail = { type: 'scored', score: 40, passed: false, gated: true };
const pass = { type: 'scored', score: 90, passed: true, gated: true };
eq('Passed / Incomplete: a fail stays incomplete', run('passed-incomplete', [fail]), 'incomplete');
eq('Passed / Incomplete: then a pass', run('passed-incomplete', [fail, pass, { type: 'completed', passed: true }]), 'passed');
eq('Completed / Failed: a fail', run('completed-failed', [fail]), 'failed');
eq('Completed / Failed: a pass says completed', run('completed-failed', [pass, { type: 'completed', passed: true }]), 'completed');
eq('Completed / Incomplete: a fail stays incomplete', run('completed-incomplete', [fail]), 'incomplete');
eq('a pair with no quiz reports its first word on completion', [run('passed-incomplete', [{ type: 'completed' }]), run('completed-failed', [{ type: 'completed' }])], ['passed', 'completed']);
eq('no pair keeps the old behavior', [run(undefined, [fail]), run(undefined, [{ type: 'completed' }])], ['failed', 'completed']);

// Number of slides viewed.
const slide = (id: string) => ({ id, name: id, width: 1, height: 1, triggers: [], layers: [{ id: 'l' + id, name: 'b', visibleByDefault: true, blocks: [] }] });
const project = { id: 'p', title: 't', variables: [], completion: { mode: 'slideCount', slidesToView: 2 }, slides: ['a', 'b', 'c', 'd'].map(slide) } as any;
const rt = new Runtime(project);
const done: any[] = [];
rt.onTrack((e: any) => { if (e.type === 'completed') done.push(e); });

eq('one slide seen is not enough', done.length, 0);
rt.stepSlide(1);
eq('the second slide completes the course', done.length, 1);
rt.stepSlide(1);
eq('and only once', done.length, 1);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
