import { motionScript, readMotionScript, MOTION_MARK } from '../src/publish/storyAnimJs';
import { outlineShape } from '../src/publish/storyExport';
import { SHAPE_PATHS } from '../src/blocks/shape/geometry';
import type { MotionPath } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

// Curved motion paths become a script that carries the path back.
const curve: MotionPath = { preset: 'curve', vector: { x: 200, y: 0 }, points: [{ x: 100, y: -80 }, { x: 200, y: 0 }], start: 1.5, duration: 2, ease: 'power1.inOut', orient: true };
const js = motionScript('6abc', curve, 1, 0, { x: 0, y: 0 });
eq('script starts with the mark', js.startsWith(MOTION_MARK), true);
eq('script finds the object', js.includes("object('6abc')"), true);
eq('script waits for the start', js.includes('mpDelay = 1'), true);
eq('script follows the seekbar', js.includes('progressBarFill'), true);
eq('script turns the object', js.includes('mpObj.rotation ='), true);
eq('read back', readMotionScript(js), curve);
const arc: MotionPath = { preset: 'arc', vector: { x: 0, y: 150 }, start: 0, duration: 1, ease: 'linear' };
const arcJs = motionScript('7', arc, 0, 0, { x: 0, y: 0 });
eq('no delay plays at once', arcJs.includes('mpDelay = 0'), true);
eq('no turn when not oriented', arcJs.includes('mpObj.rotation ='), false);
const samples = JSON.parse(/var mpF = (\[.*?\]\]),/.exec(arcJs)![1]) as number[][];
eq('arc starts at the object', samples[0].slice(0, 2), [0, 0]);
eq('arc ends at the vector', samples[samples.length - 1].slice(0, 2), [0, 150]);
eq('arc bends away from the straight line', samples.some((r) => Math.abs(r[0]) > 10), true);
eq('other scripts are not motion', readMotionScript('// Midline animation: {}'), null);

// Every preset shape has an outline Storyline can draw.
const missing = Object.keys(SHAPE_PATHS).filter((k) => !outlineShape({ kind: k }));
eq('every preset path has an outline', missing, []);
const smiley = outlineShape({ kind: 'smileyFace' })!;
eq('smiley keeps eyes and mouth as extra outlines', smiley.rings.length, 3);
for (const k of ['calloutRectangle', 'calloutRoundRect', 'calloutEllipse']) {
  const o = outlineShape({ kind: k, tail: { x: 20, y: 110 } });
  eq(`${k} has an outline reaching the tip`, !!o && o.nodes.some((nd) => Math.abs(nd.x - 20) < 0.5 && Math.abs(nd.y - 110) < 0.5), true);
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
