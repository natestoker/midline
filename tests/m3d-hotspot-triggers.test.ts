// 3D model hotspots as trigger sources: a click on one hotspot runs only the
// triggers that name it (Trigger.hotspotId), a plain click on the model runs
// none of them, and Test course clicks a hotspot that leads on.
import { Runtime } from '../src/engine/runtime';
import { runAutopilot } from '../src/engine/autopilot';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const model = { id: 'm', type: 'model3d', name: 'Pump', x: 0, y: 0, w: 100, h: 100, props: {
  src: 'x', alt: '', lighting: 'studio', startView: { yaw: 0, pitch: 0, zoom: 1 }, views: [], allowOrbit: true, allowZoom: true,
  autoRotate: false, animationAutoplay: false, animationLoop: false, showControls: false,
  hotspots: [{ id: 'h1', title: 'Valve', body: '', position: [0, 0, 1] }, { id: 'h2', title: 'Gauge', body: '', position: [0, 1, 0] }]
} } as any;
const slide = (id: string, blocks: any[] = [], triggers: any[] = [], extra: any = {}) =>
  ({ id, name: id, width: 1, height: 1, triggers, layers: [{ id: 'base_' + id, name: 'base', visibleByDefault: true, blocks }, { id: 'ly_' + id, name: 'detail', blocks: [] }], ...extra });
const mk = (slides: any[], extra: any = {}) => ({ id: 'p', title: 't', variables: [], slides, ...extra }) as any;
const trig = (id: string, event: string, actions: any[], extra: any = {}) => ({ id, event, conditions: [], actions, ...extra });

const rt = new Runtime(mk([slide('a', [model], [
  trig('t1', 'onClick', [{ type: 'showLayer', layerId: 'ly_a' }], { sourceBlockId: 'm', hotspotId: 'h1' }),
  trig('t2', 'onClick', [{ type: 'setScore', score: 50 }], { sourceBlockId: 'm', hotspotId: 'h2' })
])]));
rt.clickBlock('m');
eq('a plain click on the model runs no hotspot trigger', [rt.isLayerVisible('ly_a'), rt.getScore() ?? 0], [false, 0]);
eq('the model does not count as clickable for its hotspot triggers', rt.blockHasClickTrigger('m'), false);
rt.clickHotspot('m', 'h2');
eq('a hotspot click runs only that hotspot\'s trigger', [rt.isLayerVisible('ly_a'), rt.getScore()], [false, 50]);
rt.clickHotspot('m', 'h1');
eq('the other hotspot runs its own', rt.isLayerVisible('ly_a'), true);

const r = runAutopilot(mk([
  slide('a', [model], [trig('tj', 'onClick', [{ type: 'goToSlide', slideId: 'c' }], { sourceBlockId: 'm', hotspotId: 'h2' })], { nav: { next: 'hide' } }),
  slide('b'), slide('c')
]));
eq('Test course follows a hotspot that leads on', r.runs[0].path, ['a', 'c']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
