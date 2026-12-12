import { splitAnimations, animationScript, readAnimationScript, restoreAnimations, storylineObjectId, ANIM_MARK } from '../src/publish/storyAnimJs';
import type { AnimSpec, BlockTiming } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol = 0.6) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got ${got}, want ${want}`);
};

// Where the stand-in object sits as authored (matches base below).
const POSE = { x: 100, y: 50 };
const fade: AnimSpec = { type: 'fade', duration: 0.5, ease: 'power2.out' };
const spin: AnimSpec = { type: 'spin', duration: 0.8, ease: 'power2.out' };
const blur: AnimSpec = { type: 'blur', duration: 0.6, ease: 'power2.out' };
const drop: AnimSpec = { type: 'drop', duration: 0.7, ease: 'bounce.out' };
const zoomOut: AnimSpec = { type: 'zoomOut', duration: 0.4, ease: 'power2.in' };

// Split: native effects stay native, the rest go to the script.
{
  const t: BlockTiming = { start: 1, animIn: fade, animInStack: [spin] };
  const s = splitAnimations(t);
  eq('with a stack, the script plays the fade too (no native effect fighting it)', [s.native?.animIn, s.scriptIn.map((a) => a.type)], [undefined, ['fade', 'spin']]);
  eq('a lone native effect stays native', splitAnimations({ start: 0, animIn: fade }).native?.animIn?.type, 'fade');
  const w = splitAnimations({ start: 0, animIn: { type: 'wipe', duration: 0.5, ease: 'none' }, animInStack: [spin] });
  eq('a native wipe stays native beside a stack (it only clips)', [w.native?.animIn?.type, w.scriptIn.map((a) => a.type)], ['wipe', ['spin']]);
}
{
  const s = splitAnimations({ start: 0, animIn: blur, end: 3, animOut: zoomOut });
  eq('blur (no Storyline match) is scripted, not saved as a fade', [s.native?.animIn, s.scriptIn.map((a) => a.type)], [undefined, ['blur']]);
  eq('zoom out exit is scripted', s.scriptOut.map((a) => a.type), ['zoomOut']);
}
{
  const s = splitAnimations({ start: 0, animOut: zoomOut });
  eq('an exit on an object with no end time plays nowhere', s.scriptOut, []);
  eq('nothing to script means no script', animationScript('x', { start: 0, animIn: fade }, splitAnimations({ start: 0, animIn: fade }), POSE), null);
}

eq('object id is the part id without its R', storylineObjectId('R5pGMn2y5GAn'), '5pGMn2y5GAn');

// Run a script against a stand-in for Storyline's object() API.
function run(js: string, start: Record<string, number>, ms: number, calm = false) {
  const obj: Record<string, unknown> = { ...start, style: { filter: '' } };
  let now = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const frames: (() => void)[] = [];
  const fakeDate = { now: () => now };
  const win = { matchMedia: () => ({ matches: calm }) };
  const fn = new Function('object', 'window', 'requestAnimationFrame', 'setTimeout', 'Date', js);
  fn((id: string) => (id === 'abc' ? obj : null), win, (f: () => void) => frames.push(f), (f: () => void, d: number) => timers.push({ at: now + d, fn: f }), fakeDate);
  const log: Record<string, unknown>[] = [];
  for (; now <= ms; now += 16) {
    timers.filter((t) => t.at <= now).forEach((t) => { timers.splice(timers.indexOf(t), 1); t.fn(); });
    const due = frames.splice(0);
    due.forEach((f) => f());
    log.push({ t: now, ...obj, filter: (obj.style as { filter: string }).filter });
  }
  return { obj, log };
}
const base = { x: 100, y: 50, rotation: 0, scaleX: 100, scaleY: 100, opacity: 100 };

{
  const t: BlockTiming = { start: 0, animIn: fade, animInStack: [spin, drop] };
  const sc = animationScript('abc', t, splitAnimations(t), POSE)!;
  eq('first line carries the effects', sc.js.startsWith(ANIM_MARK), true);
  eq('the script owns opacity once it plays the fade', /mlObj\.opacity =/.test(sc.js), true);
  const { obj, log } = run(sc.js, base, 1500);
  near('spin starts turned', Number(log[0].rotation), -180, 1);
  near('drop starts above', Number(log[0].y), -150, 1);
  near('ends at rest: x', Number(obj.x), 100);
  near('ends at rest: y', Number(obj.y), 50);
  near('ends at rest: rotation', Number(obj.rotation), 0);
  near('ends at rest: scale', Number(obj.scaleX), 100);
  near('starts transparent', Number(log[0].opacity), 0, 1);
  near('ends opaque', Number(obj.opacity), 100);
}
{
  const t: BlockTiming = { start: 2, end: 5, animIn: blur, animOut: zoomOut };
  const sc = animationScript('abc', t, splitAnimations(t), POSE)!;
  const { log } = run(sc.js, base, 3200);
  eq('blur starts blurred', String(log[0].filter).startsWith('blur('), true);
  near('blur starts transparent', Number(log[0].opacity), 0, 1);
  const mid = log.find((r) => Number(r.t) >= 1500)!;
  near('visible between entrance and exit', Number(mid.opacity), 100, 0.5);
  eq('no blur once in', mid.filter, '');
  const last = log[log.length - 1];
  near('exit ends faded out', Number(last.opacity), 0, 1);
  near('exit ends scaled up', Number(last.scaleX), 140, 1);
}
{
  const t: BlockTiming = { start: 0, animIn: drop };
  const sc = animationScript('abc', t, splitAnimations(t), POSE)!;
  const { log } = run(sc.js, base, 100, true);
  near('reduce motion jumps to rest', Number(log[0].y), 50);
}
{
  const sc = animationScript('nope', { start: 0, animIn: drop }, splitAnimations({ start: 0, animIn: drop }), POSE)!;
  let threw = false;
  try { run(sc.js, base, 50); } catch { threw = true; }
  eq('an object the API cannot find is left alone', threw, false);
}

// Locked to the seekbar: the frame depends only on the seekbar position, so
// scrubbing forward, back and past the end all land on the right frame.
{
  const t: BlockTiming = { start: 2, end: 6, animIn: blur, animInStack: [spin], animOut: zoomOut };
  const sc = animationScript('abc', t, splitAnimations(t), POSE)!;
  const obj: Record<string, unknown> = { ...base, style: { filter: '' } };
  let pct = 0;
  const fill = { getAttribute: () => `width: ${pct}%;` };
  const bar = { getAttribute: () => '10000' };
  const slideLayer = {};
  const el = { closest: () => slideLayer };
  const doc = {
    querySelectorAll: () => [],
    querySelector: (q: string) => (q.includes('data-model-id') ? el : q.includes('progressBarFill') ? fill : q.includes('progressBar') ? bar : q === '.slide-layer' ? slideLayer : null),
    contains: () => true
  };
  const frames: (() => void)[] = [];
  new Function('object', 'window', 'requestAnimationFrame', 'setTimeout', 'Date', 'document', sc.js)(
    (id: string) => (id === 'abc' ? obj : null), { matchMedia: () => ({ matches: false }) }, (f: () => void) => frames.push(f), () => 0, { now: () => 0 }, doc
  );
  const at = (seconds: number) => { pct = (seconds / 10) * 100; frames.splice(0).forEach((f) => f()); };
  at(1.9);
  near('before it appears the entrance is at its first frame', Number(obj.opacity), 0, 1);
  at(2.8);
  near('after the entrance it is at rest', Number(obj.opacity), 100, 1);
  near('and back in place', Number(obj.rotation), 0, 1);
  at(2.2);
  eq('dragging back replays the entrance mid-way', Number(obj.opacity) < 100, true);
  at(9);
  near('past the end it stays out', Number(obj.opacity), 0, 1);
  at(3);
  near('dragging back from the end brings it back', Number(obj.opacity), 100, 1);
}

// Storyline runs the trigger again after a seek back across the start, while
// the first run has the object moved and faded. The second run must still
// draw from the authored pose, and the first run's loop must stop (seen in
// Storyline 360: each run started 300 px lower, at opacity 0).
{
  const t: BlockTiming = { start: 0.8, animIn: { type: 'slide', duration: 0.5, ease: 'power2.out', direction: 'up', distance: 300 } as AnimSpec, animInStack: [blur] };
  const sc = animationScript('abc', t, splitAnimations(t), { x: 104, y: 304 })!;
  const obj: Record<string, unknown> = { x: 104, y: 304, rotation: 0, scaleX: 100, scaleY: 100, opacity: 100, style: { filter: '' } };
  let pct = 0;
  const fill = { getAttribute: () => `width: ${pct}%;` };
  const bar = { getAttribute: () => '30000' };
  const slideLayer = {};
  const el = { closest: () => slideLayer };
  const doc = {
    querySelectorAll: () => [],
    querySelector: (q: string) => (q.includes('data-model-id') ? el : q.includes('progressBarFill') ? fill : q.includes('progressBar') ? bar : q === '.slide-layer' ? slideLayer : null),
    contains: () => true
  };
  const win = { matchMedia: () => ({ matches: false }) };
  let frames: (() => void)[] = [];
  const start = () => new Function('object', 'window', 'requestAnimationFrame', 'setTimeout', 'Date', 'document', sc.js)(
    (id: string) => (id === 'abc' ? obj : null), win, (f: () => void) => frames.push(f), () => 0, { now: () => 0 }, doc
  );
  const at = (seconds: number) => { pct = (seconds / 30) * 100; const due = frames; frames = []; due.forEach((f) => f()); };
  pct = (0.8 / 30) * 100; start();
  at(0.9);
  const firstY = Number(obj.y), firstOp = Number(obj.opacity);
  eq('mid-entrance the object is moved and faded', firstY > 304 && firstOp < 100, true);
  start(); // the seek re-fires the trigger
  at(0.9);
  near('a second run lands on the same y', Number(obj.y), firstY, 0.01);
  near('and the same opacity', Number(obj.opacity), firstOp, 0.01);
  at(2);
  near('and ends at the authored y', Number(obj.y), 304, 0.01);
  near('fully opaque', Number(obj.opacity), 100, 0.01);
  at(2.1);
  eq('only one loop is left running', frames.length, 1);
}

// Read back (import side), also with the note the importer adds on top.
{
  const t: BlockTiming = { start: 0, animIn: fade, animInStack: [spin], end: 4, animOut: zoomOut };
  const sc = animationScript('abc', t, splitAnimations(t), POSE)!;
  const read = readAnimationScript(`// Imported from Storyline. Change the ids.\n${sc.js}`)!;
  eq('reads the effects back', [read.in.map((a) => a.type), read.out.map((a) => a.type)], [['fade', 'spin'], ['zoomOut']]);
  const back = restoreAnimations({ start: 0, end: 4 }, read);
  eq('the fade and its stack come back as they were', [back.animIn?.type, back.animInStack?.map((a) => a.type), back.animOut?.type], ['fade', ['spin'], 'zoomOut']);
  eq('plain scripts are not mistaken for animations', readAnimationScript("var p = GetPlayer();"), null);
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
