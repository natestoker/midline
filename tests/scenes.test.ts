import { Runtime } from '../src/engine/runtime';
import { addScene, adoptNeighbourScene, pinScenes, pruneScenes, removeScene, sceneGroups, groupByScene } from '../src/engine/scenes';
import { slideTriggerIssues } from '../src/engine/validate';
import { unreachableSlides } from '../src/publish/checks';
import { collectText, setText } from '../src/publish/courseText';

// Scenes: consecutive runs of slides, Storyline style.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const slide = (id: string, extra: any = {}) => ({
  id, name: id, width: 1, height: 1, triggers: [],
  layers: [{ id: 'base_' + id, name: 'Base', visibleByDefault: true, blocks: [] }],
  ...extra
});
const mk = (slides: any[], scenes?: any[]) => ({ id: 'p', title: 't', variables: [], slides, ...(scenes ? { scenes } : {}) }) as any;
const shape = (p: any) => sceneGroups(p).map((g) => [g.scene?.name ?? null, g.slides.map((s: any) => s.id)]);

// Grouping
eq('no scenes is one unnamed group', shape(mk([slide('a'), slide('b')])), [[null, ['a', 'b']]]);
const p1 = mk([slide('a'), slide('b', { sceneId: 'B' }), slide('c'), slide('d', { sceneId: 'A' })], [{ id: 'A', name: 'Intro' }, { id: 'B', name: 'Main' }]);
eq('slides without a scene stay in the one before', shape(p1), [['Intro', ['a']], ['Main', ['b', 'c']], ['Intro', ['d']]]);
eq('an unknown scene id is ignored', shape(mk([slide('a'), slide('b', { sceneId: 'gone' })], [{ id: 'A', name: 'Intro' }])), [['Intro', ['a', 'b']]]);
eq('groupByScene follows the order given', groupByScene(p1, ['c', 'a', 'b'], (x) => x).map((g) => [g.scene?.name, g.items]), [['Main', ['c']], ['Intro', ['a']], ['Main', ['b']]]);

// New scene
const p2 = mk([slide('a'), slide('b'), slide('c')]);
eq('first new scene splits at the selected slide', [addScene(p2, 'b'), shape(p2)], ['b', [['Scene 1', ['a']], ['Scene 2', ['b', 'c']]]]);
const p3 = mk([slide('a'), slide('b')]);
eq('new scene on slide 1 makes one scene', [addScene(p3, 'a'), shape(p3)], ['a', [['Scene 1', ['a', 'b']]]]);
eq('splitting a scene in the middle', [addScene(p2, 'c'), shape(p2)], ['c', [['Scene 1', ['a']], ['Scene 2', ['b']], ['Scene 3', ['c']]]]);
const newId = addScene(p2, 'b');
eq('new scene on a scene opener adds a blank slide after that scene', [p2.slides.map((s: any) => s.id).indexOf(newId), shape(p2).map((g: any) => g[0])], [2, ['Scene 1', 'Scene 2', 'Scene 4', 'Scene 3']]);

// Remove scene keeps the slides
const p4 = mk([slide('a', { sceneId: 'A' }), slide('b', { sceneId: 'B' }), slide('c')], [{ id: 'A', name: 'One' }, { id: 'B', name: 'Two' }]);
removeScene(p4, 'B');
eq('removed scene slides join the one before', shape(p4), [['One', ['a', 'b', 'c']]]);
removeScene(p4, 'A');
eq('removing the last scene leaves none', [p4.scenes, p4.slides.map((s: any) => s.sceneId ?? null)], [undefined, [null, null, null]]);

// Moving and deleting
const p5 = mk([slide('a', { sceneId: 'A' }), slide('b'), slide('c', { sceneId: 'B' }), slide('d')], [{ id: 'A', name: 'One' }, { id: 'B', name: 'Two' }]);
pinScenes(p5);
const [moved] = p5.slides.splice(1, 1); p5.slides.splice(2, 0, moved);
adoptNeighbourScene(p5, 'b');
eq('a moved slide joins the scene it lands in', shape(p5), [['One', ['a']], ['Two', ['c', 'b', 'd']]]);
const [m2] = p5.slides.splice(0, 1); p5.slides.splice(2, 0, m2);
adoptNeighbourScene(p5, 'a'); pruneScenes(p5);
eq('a scene left with no slides is dropped', [shape(p5), p5.scenes.map((s: any) => s.name)], [[['Two', ['c', 'b', 'a', 'd']]], ['Two']]);

// Runtime: go to scene
const p6 = mk([
  slide('a', { triggers: [{ id: 't', event: 'onClick', sourceBlockId: 'x', conditions: [], actions: [{ type: 'goToScene', sceneId: 'B' }, { type: 'setScore', score: 50 }] }] }),
  slide('b'), slide('c', { sceneId: 'B' }), slide('d')
], [{ id: 'A', name: 'One' }, { id: 'B', name: 'Two' }]);
p6.slides[0].layers[0].blocks = [{ id: 'x', name: 'x', type: 'button', x: 0, y: 0, w: 1, h: 1, props: {} }];
const rt = new Runtime(p6);
rt.clickBlock('x');
eq('go to scene lands on its first slide', rt.currentSlide().id, 'c');

// Validation and reach
const issues = slideTriggerIssues(mk([slide('a', { triggers: [{ id: 't', event: 'onSlideLoad', conditions: [], actions: [{ type: 'goToScene', sceneId: 'gone' }] }] })], [{ id: 'A', name: 'One' }]).slides[0], mk([slide('a')], [{ id: 'A', name: 'One' }]));
eq('a deleted scene is flagged', issues.map((i) => [i.kind, i.missing]), [['scene', 'deleted']]);
const p7 = mk([
  slide('a', { nav: { next: 'hide', back: 'hide' }, triggers: [{ id: 't', event: 'onSlideLoad', conditions: [], actions: [{ type: 'goToScene', sceneId: 'B' }] }] }),
  slide('b', { nav: { next: 'hide', back: 'hide' } }), slide('c', { sceneId: 'B', nav: { next: 'hide', back: 'hide' } })
], [{ id: 'A', name: 'One' }, { id: 'B', name: 'Two' }]);
eq('go to scene counts as a way to reach its first slide', unreachableSlides(p7).map((s: any) => s.id), ['b']);

// Scene names are course text
const p8 = mk([slide('a')], [{ id: 'A', name: 'Intro' }]);
const unit = collectText(p8).find((u) => u.id.startsWith('scene:'));
eq('scene name is listed for translation', unit?.text, 'Intro');
eq('and written back', [setText(p8, unit!.id, 'Einleitung'), p8.scenes[0].name], [true, 'Einleitung']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
