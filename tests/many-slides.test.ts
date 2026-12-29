import { moveSlidesTo, relink, sceneOfSlides, shared, slidesToScene, stepSlides } from '../src/engine/manySlides';
import { sceneGroups } from '../src/engine/scenes';
import { pickedSlides, reconcileSelection, useProjectStore } from '../src/state/projectStore';

// Several slides at once: order, scenes, links between copies, one undo.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const slide = (id: string, extra: any = {}) => ({ id, name: id, width: 1280, height: 720, triggers: [], layers: [{ id: 'base_' + id, name: 'Base', visibleByDefault: true, blocks: [] }], ...extra });
const mk = (ids: string, scenes?: any[], extra: any[] = []) => ({ id: 'p', title: 't', variables: [], theme: {}, slides: [...ids.split('').map((c) => slide(c)), ...extra], ...(scenes ? { scenes } : {}) }) as any;
const order = (p: any) => p.slides.map((s: any) => s.id).join('');
const shape = (p: any) => sceneGroups(p).map((g) => `${g.scene?.name ?? '-'}:${g.slides.map((s: any) => s.id).join('')}`);
const after = (p: any, f: (p: any) => void) => { f(p); return p; };

eq('a group moves down', order(after(mk('abcdef'), (p) => moveSlidesTo(p, ['b', 'c'], 3))), 'adebcf');
eq('scattered slides come together in course order', order(after(mk('abcdef'), (p) => moveSlidesTo(p, ['e', 'a', 'c'], 0))), 'acebdf');
eq('past either end stops at the end', order(after(mk('abcd'), (p) => moveSlidesTo(p, ['a', 'b'], 99))), 'cdab');
eq('masters stay at the back', order(after(mk('abc', undefined, [slide('M', { master: true })]), (p) => moveSlidesTo(p, ['a'], 2))), 'bcaM');
eq('one step down', order(after(mk('abcde'), (p) => stepSlides(p, ['b', 'c'], 1))), 'adbce');
eq('one step up', order(after(mk('abcde'), (p) => stepSlides(p, ['b', 'c'], -1))), 'bcade');
eq('no step past the top', order(after(mk('abcde'), (p) => stepSlides(p, ['a', 'b'], -1))), 'abcde');
eq('no step past the bottom', order(after(mk('abcde'), (p) => stepSlides(p, ['d', 'e'], 1))), 'abcde');
eq('scattered, down: together at the last one', order(after(mk('abcde'), (p) => stepSlides(p, ['a', 'd'], 1))), 'bcade');
eq('scattered, up: together at the first one', order(after(mk('abcde'), (p) => stepSlides(p, ['b', 'e'], -1))), 'abecd');

const two = () => { const p = mk('abcdef', [{ id: 'A', name: 'One' }, { id: 'B', name: 'Two' }]); p.slides.forEach((s: any, i: number) => { s.sceneId = i < 3 ? 'A' : 'B'; }); return p; };
eq('a group joins the scene it lands in', shape(after(two(), (p) => moveSlidesTo(p, ['a', 'b'], 2))), ['One:c', 'Two:dabef']);
eq('to a scene, at its end', shape(after(two(), (p) => slidesToScene(p, ['a', 'c'], 'B'))), ['One:b', 'Two:defac']);
eq('some are in that scene already', shape(after(two(), (p) => slidesToScene(p, ['c', 'd'], 'B'))), ['One:ab', 'Two:efcd']);
eq('all of that scene and one more', shape(after(two(), (p) => slidesToScene(p, ['c', 'd', 'e', 'f'], 'B'))), ['One:ab', 'Two:cdef']);
eq('an emptied scene goes', shape(after(two(), (p) => slidesToScene(p, ['a', 'b', 'c'], 'B'))), ['Two:defabc']);
eq('an unknown scene changes nothing', shape(after(two(), (p) => slidesToScene(p, ['a'], 'zz'))), ['One:abc', 'Two:def']);
eq('a new scene of some slides', shape(after(two(), (p) => sceneOfSlides(p, ['a', 'e']))), ['One:bc', 'Scene 3:ae', 'Two:df']);
eq('a new scene in a course with none', shape(after(mk('abcd'), (p) => sceneOfSlides(p, ['b', 'c']))), ['Scene 1:ad', 'Scene 2:bc']);

const linked = relink({ ...slide('x'), id: 'x', triggers: [{ actions: [{ slideId: 'b' }, { slideId: 'z' }] }], t: '<a href="#slide:b">go</a>', src: 'data:b' } as any, new Map([['b', 'B2']])) as any;
eq('copies point at each other', [linked.triggers[0].actions[0].slideId, linked.triggers[0].actions[1].slideId, linked.t, linked.src], ['B2', 'z', '<a href="#slide:B2">go</a>', 'data:b']);
eq('a shared setting', shared([slide('a', { transition: 'fade' }), slide('b', { transition: 'fade' })] as any, (s) => s.transition), { same: true, value: 'fade' });
eq('a mixed setting', shared([slide('a'), slide('b', { transition: 'fade' })] as any, (s) => s.transition).same, false);

// Changes less than 400 ms apart share an undo step, so wait between them.
const beat = () => new Promise((r) => setTimeout(r, 450));
void (async () => {
const st = () => useProjectStore.getState();
const names = () => st().project.slides.filter((s) => !s.master).map((s) => s.name);
while (st().project.slides.filter((s) => !s.master).length < 6) st().addSlide();
st().mutate((p) => p.slides.forEach((s, i) => { s.name = `S${i}`; }));
const ids = st().project.slides.map((s) => s.id);
const pick = (a: number[]) => st().select({ slideId: ids[a[0]], blockId: null, slideIds: a.map((i) => ids[i]) });
const start = names(), depth = () => (st() as any).past.length;
pick([1, 3]);
eq('picked in course order', pickedSlides(st()).map((s) => s.name), ['S1', 'S3']);
await beat();
let was = depth();
st().duplicateSlides([ids[1], ids[3]]);
eq('copies go after the last one', names().slice(0, 6), ['S0', 'S1', 'S2', 'S3', 'S1 copy', 'S3 copy']);
eq('the copies are picked', pickedSlides(st()).map((s) => s.name), ['S1 copy', 'S3 copy']);
eq('copying is one undo step', depth() - was, 1);
st().undo();
eq('undo takes both copies out', names(), start);
pick([1, 2, 4]);
await beat();
was = depth();
st().deleteSlides([ids[1], ids[2], ids[4]]);
eq('delete several', names(), start.filter((_, i) => ![1, 2, 4].includes(i)));
eq('in one undo step', depth() - was, 1);
eq('nothing stays picked', st().selection.slideIds, undefined);
st().undo();
eq('undo brings them back', names(), start);
st().deleteSlides(ids);
eq('never every slide', names(), start);
pick([0, 1]);
st().select({ slideId: ids[3] });
eq('going to a slide lets the others go', st().selection.slideIds, undefined);
eq('a picked slide that is gone is dropped', reconcileSelection({ slideId: ids[0], layerId: '', blockId: null, slideIds: [ids[0], 'gone'] } as any, st().project).slideIds, undefined);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
})();
