import { Runtime } from '../src/engine/runtime';
import { BUILT_INS } from '../src/engine/builtins';
import { describeCondition } from '../src/engine/describeTrigger';
import { slideTriggerIssues } from '../src/engine/validate';

// Storyline built-in variables in conditions and %references%.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const slide = (id: string, extra: any = {}) => ({
  id, name: `Slide ${id}`, width: 1, height: 1, triggers: [],
  layers: [{ id: 'base_' + id, name: 'Base', visibleByDefault: true, blocks: [] }],
  ...extra
});
const project: any = {
  id: 'p', title: 't', variables: [],
  scenes: [{ id: 'A', name: 'Intro' }, { id: 'B', name: 'Main' }],
  slides: [slide('a', { sceneId: 'A' }), slide('b'), slide('c', { sceneId: 'B' }), slide('d'), slide('e')]
};
const rt = new Runtime(project);
const v = (n: string) => rt.builtInValue(n);
const many = (ns: string[]) => ns.map(v);

eq('on the first slide', many(['Project.Progress', 'Project.SlidesViewed', 'Project.TotalSlides', 'Project.SlideNumber', 'Project.SlideTitle']), [20, 1, 5, 1, 'Slide a']);
eq('scene numbers at the start', many(['Project.SceneNumber', 'Project.TotalScenes', 'Project.ScenesViewed', 'Scene.SlideNumber', 'Scene.TotalSlides', 'Scene.Progress']), [1, 2, 1, 1, 2, 50]);
rt.enterSlide('d');
eq('after jumping into the second scene', many(['Project.Progress', 'Project.SlidesViewed', 'Project.SlideNumber', 'Project.SceneNumber', 'Project.ScenesViewed', 'Scene.SlideNumber', 'Scene.TotalSlides', 'Scene.SlidesViewed', 'Scene.Progress']), [40, 2, 4, 2, 2, 2, 3, 1, 33]);
eq('menu variables follow the course', many(['Menu.Progress', 'Menu.SlidesViewed', 'Menu.TotalSlides', 'Menu.SlideNumber', 'Menu.SlideTitle']), [40, 2, 5, 4, 'Slide d']);
eq('elapsed times are numbers of ms', ['Project.ElapsedTime', 'Scene.ElapsedTime', 'Slide.ElapsedTime'].map((n) => typeof v(n) === 'number' && (v(n) as number) >= 0), [true, true, true]);

// Slide.ElapsedTime adds up across visits.
const t0 = Date.now();
const realNow = Date.now;
let fake = t0;
(Date as any).now = () => fake;
const rt2 = new Runtime(project);
fake += 3000; rt2.enterSlide('b');
fake += 1000; rt2.enterSlide('a');
fake += 2000;
eq('Slide.ElapsedTime counts every visit', v2('Slide.ElapsedTime'), 5000);
eq('Scene.ElapsedTime counts the whole scene', v2('Scene.ElapsedTime'), 6000);
eq('Project.ElapsedTime counts since the start', v2('Project.ElapsedTime'), 6000);
(Date as any).now = realNow;
function v2(n: string) { return rt2.builtInValue(n); }

eq('captions follow the player', [v('Player.DisplayCaptions'), (rt.setCaptionsOn(false), v('Player.DisplayCaptions'))], [true, false]);
rt.reportInteraction('q1', 'x', true);
eq('Question.Correct after a right answer', v('Question.Correct'), true);
rt.reportInteraction('q2', 'y', false);
eq('and after a wrong one', v('Question.Correct'), false);

// Conditions
const cond = (c: any) => rt.checkCondition({ variableId: '', ...c });
eq('Project.Progress at least 40 passes', cond({ builtIn: 'Project.Progress', operator: 'gte', value: 40 }), true);
eq('Project.Progress at least 50 fails', cond({ builtIn: 'Project.Progress', operator: 'gte', value: 50 }), false);
eq('a text built-in', cond({ builtIn: 'Project.SlideTitle', operator: 'eq', value: 'Slide d' }), true);
eq('a true/false built-in', cond({ builtIn: 'Player.DisplayCaptions', operator: 'eq', value: false }), true);

// Text references
eq('%Project.Progress% in text', rt.resolveReference('Project.Progress'), '40');
eq('every built-in resolves', BUILT_INS.every((b) => rt.resolveReference(b.name) !== null), true);

// Wording and checks
eq('the condition reads with the Storyline name', describeCondition({ variableId: '', builtIn: 'Project.Progress', operator: 'gte', value: 80 } as any, project.slides[0], project), 'Project.Progress is at least 80');
const bad = { ...slide('x'), triggers: [{ id: 't', event: 'onSlideLoad', conditions: [{ variableId: '', builtIn: 'Project.Nope', operator: 'eq', value: 1 }, { variableId: '', builtIn: 'Scene.Progress', operator: 'eq', value: 1 }], actions: [{ type: 'nextSlide' }] }] };
eq('an unknown built-in is flagged, a known one is not', slideTriggerIssues(bad as any, project).map((i) => [i.part, i.index]), [['condition', 0]]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
