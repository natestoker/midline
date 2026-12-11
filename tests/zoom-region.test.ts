import { cameraAt, zoomView } from '../src/engine/zoomRegion';
import { createBlock, createDemoProject } from '../src/schema/factory';
import { runChecks } from '../src/publish/checks';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const cam = (c: { x: number; y: number; scale: number }) => [r2(c.x), r2(c.y), r2(c.scale)];
const zr = (id: string, x: number, y: number, w: number, h: number, start: number, end: number | undefined, transition = 1) =>
  ({ ...createBlock('zoomRegion', x, y), id, x, y, w, h, timing: { start, ...(end === undefined ? {} : { end }) }, props: { transition } });
const slide = (...blocks: any[]) => ({ width: 1280, height: 720, layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks }] }) as any;

// One region: the right half of the slide's middle, from 2 s to 6 s.
const one = slide(zr('a', 640, 180, 640, 360, 2, 6));
eq('before the region the slide is not zoomed', cam(cameraAt(one, 1, 10)), [0, 0, 1]);
eq('once zoomed in, the region fills the slide', cam(cameraAt(one, 4, 10)), [640, 180, 2]);
eq('halfway through zooming in it is halfway there', cam(cameraAt(one, 2.5, 10)), [320, 90, 1.33]);
eq('it starts back out one transition before its end', cam(cameraAt(one, 5.5, 10)), [320, 90, 1.33]);
eq('and is back to the whole slide at its end', cam(cameraAt(one, 6, 10)), [0, 0, 1]);
eq('reduced motion: it cuts in and out with no travel', [cam(cameraAt(one, 2.1, 10, { instant: true })), cam(cameraAt(one, 5.9, 10, { instant: true })), cam(cameraAt(one, 6, 10, { instant: true }))], [[640, 180, 2], [640, 180, 2], [0, 0, 1]]);
eq('a region with no end holds until the timeline ends', cam(cameraAt(slide(zr('a', 640, 180, 640, 360, 2, undefined)), 8, 10)), [640, 180, 2]);

// The view keeps the slide's shape and stays on the slide.
eq('a tall box shows the slide shape round it', zoomView({ x: 600, y: 0, w: 80, h: 360 }, 1280, 720), { x: 320, y: 0, w: 640 });
eq('a box in a corner does not look past the edge', zoomView({ x: 0, y: 0, w: 100, h: 100 }, 1280, 720), { x: 0, y: 0, w: 177.77777777777777 });
eq('a tiny box stops at 8 times', r2(1280 / zoomView({ x: 600, y: 300, w: 4, h: 4 }, 1280, 720).w), 8);
eq('a box bigger than the slide does not zoom out', zoomView({ x: -100, y: -100, w: 2000, h: 2000 }, 1280, 720), { x: 0, y: 0, w: 1280 });

// Two regions back to back pan across without zooming out in between.
const two = slide(zr('a', 0, 0, 640, 360, 1, 4), zr('b', 640, 360, 640, 360, 4, 8));
eq('the first region holds right up to the hand-over', cam(cameraAt(two, 3.9, 10)), [0, 0, 2]);
eq('halfway through the hand-over it is between the two, still zoomed in', cam(cameraAt(two, 4.5, 10)), [320, 180, 2]);
eq('then it rests on the second', cam(cameraAt(two, 6, 10)), [640, 360, 2]);
// With a gap between them it zooms out and back in.
const gap = slide(zr('a', 0, 0, 640, 360, 1, 4), zr('b', 640, 360, 640, 360, 6, 9));
eq('regions with a gap between them zoom out in the gap', cam(cameraAt(gap, 5, 10)), [0, 0, 1]);

// Regions on other layers, and slides with none, leave the camera alone.
const layered = { width: 1280, height: 720, layers: [{ id: 'base', blocks: [] }, { id: 'l2', blocks: [zr('a', 0, 0, 640, 360, 0, 5)] }] } as any;
eq('a region on a layer does nothing', cam(cameraAt(layered, 2, 10)), [0, 0, 1]);

// Publish checks.
const p = createDemoProject();
const s0 = p.slides[0];
s0.layers[0].blocks.push(zr('z1', 0, 0, 640, 360, 1, 3) as any);
const titles = (proj: any) => runChecks(proj, 'web').map((c) => c.title).filter((t) => /zoom region/.test(t));
eq('a zoom region on a slide with a timeline raises nothing', s0.timeline ? titles(p) : ['skip'], s0.timeline ? [] : ['skip']);
const noTl = structuredClone(p); delete (noTl.slides[0] as any).timeline;
eq('with no timeline the check says it never plays', titles(noTl), ['Slide 1: the zoom region never plays']);
const onLayer = structuredClone(p);
onLayer.slides[0].layers[0].blocks = onLayer.slides[0].layers[0].blocks.filter((b: any) => b.id !== 'z1');
onLayer.slides[0].layers.push({ id: 'extra', name: 'Extra', visibleByDefault: false, blocks: [zr('z2', 0, 0, 640, 360, 0, 2)] } as any);
eq('a zoom region on a layer is flagged', titles(onLayer), ['Slide 1: a zoom region is on a layer']);

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
