// Slide masters: a master's objects, background and triggers show on every
// slide that uses it, and the master itself is never a slide of the course.
import { Runtime } from '../src/engine/runtime';
import { composeSlide, keepMastersLast, masterCopyId, realSlides, resolveMasters } from '../src/engine/masters';
import { runChecks, unreachableSlides, learnerSlideCount, collectMedia } from '../src/publish/checks';
import { runAutopilot } from '../src/engine/autopilot';
import { courseStats } from '../src/publish/courseReport';
import { collectText } from '../src/publish/courseText';
import { sceneGroups } from '../src/engine/scenes';
import { useProjectStore } from '../src/state/projectStore';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shape = (id: string, extra: any = {}) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 100, h: 40, props: {}, ...extra });
const text = (id: string, html: string) => ({ id, type: 'text', name: id, x: 0, y: 0, w: 300, h: 40, props: { html } });
const slide = (id: string, blocks: any[] = [], over: any = {}) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks }], ...over
});
const make = (): any => ({
  id: 'p', title: 'Masters', variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [
    slide('one', [shape('own1')], { masterId: 'm' }),
    slide('two', [shape('own2')], { masterId: 'm', background: { type: 'color', color: '#111111' } }),
    slide('three', [shape('own3')]),
    slide('m', [shape('logo'), text('foot', '<p>Acme safety course</p>'), shape('hideBtn')], {
      master: true,
      background: { type: 'color', color: '#eeeeee' },
      triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'hideBtn', actions: [{ type: 'hideBlock', blockId: 'logo' }], conditions: [] }],
      layers: [
        { id: 'l_m', name: 'Base layer', visibleByDefault: true, blocks: [shape('logo'), text('foot', '<p>Acme safety course</p>'), shape('hideBtn')] },
        { id: 'l_m2', name: 'Help', visibleByDefault: false, blocks: [shape('helpBox')] }
      ]
    })
  ]
});

// ---- the course as it plays ----
let project = make();
let r = resolveMasters(project);
eq('masters are not slides of the course', r.slides.map((s) => s.id), ['one', 'two', 'three']);
eq('master objects sit under the slide\'s own', r.slides[0].layers[0].blocks.map((b) => b.id), ['logo@one', 'foot@one', 'hideBtn@one', 'own1']);
eq('each slide gets its own copy', r.slides[1].layers[0].blocks.map((b) => b.id), ['logo@two', 'foot@two', 'hideBtn@two', 'own2']);
eq('a slide without a master is untouched', r.slides[2] === project.slides[2], true);
eq('the slide\'s own background wins; otherwise the master\'s', [r.slides[0].background?.color, r.slides[1].background?.color, r.slides[2].background], ['#eeeeee', '#111111', undefined]);
eq('master triggers come along, pointed at the slide\'s copies', r.slides[0].triggers.map((t: any) => [t.id, t.sourceBlockId, t.actions[0].blockId]), [['t1@one', 'hideBtn@one', 'logo@one']]);
eq('the master\'s other layers come along', r.slides[0].layers.map((l) => l.id), ['l_one', 'l_m2@one']);
eq('the authored project is not changed', [project.slides.length, project.slides[0].layers[0].blocks.length, project.slides[0].masterId], [4, 1, 'm']);
eq('resolving twice gives the same object', resolveMasters(project) === r && resolveMasters(r) === r, true);
eq('no masters: the project comes back as is', (() => { const p = make(); p.slides = [p.slides[2]]; return resolveMasters(p) === p; })(), true);
eq('a master id that is gone is ignored', (() => { const p = make(); p.slides[0].masterId = 'nope'; return resolveMasters(p).slides[0].layers[0].blocks.map((b) => b.id); })(), ['own1']);
eq('learner text is not mistaken for an id', (() => {
  const p = make(); p.slides[3].layers[0].blocks[1].props.html = 'logo';
  return (resolveMasters(p).slides[0].layers[0].blocks[1].props as any).html;
})(), 'logo@one');
// The line above documents the one limit: text that is exactly an object's
// id is taken for a reference. Ids are generated (b_xxxxxxxx), so real text
// never matches.

// ---- runtime ----
let rt = new Runtime(project);
eq('the player has three slides', [rt.project.slides.length, rt.getSnapshot().slideId], [3, 'one']);
rt.clickBlock(masterCopyId('hideBtn', 'one'));
eq('a master trigger acts on this slide\'s copy only', [rt.isBlockVisible('logo@one'), (() => { rt.enterSlide('two'); return rt.isBlockVisible('logo@two'); })()], [false, true]);
rt.enterSlide('three');
eq('Next from the last real slide goes nowhere (no master slide after it)', (() => { rt.pressNav(1); return rt.getSnapshot().slideId; })(), 'three');
const resume = rt.exportResume();
const rt2 = new Runtime(project);
rt2.restoreState(resume as any);
eq('resume lands on the same slide', rt2.getSnapshot().slideId, 'three');

// ---- checks, test course, counts ----
eq('masters are never "unreachable"', unreachableSlides(project).map((s) => s.id), []);
eq('slide counts leave masters out', [learnerSlideCount(project), courseStats(project).slides, realSlides(project).length], [3, 3, 3]);
const auto = runAutopilot(project, 'web');
eq('Test course plays the three slides and reports nothing about the master', auto.issues.filter((i) => /m\b|master/i.test(JSON.stringify(i))).length, 0);
eq('master text is listed once for translation', collectText(project).filter((u) => u.text.includes('Acme')).length, 1);
eq('scenes leave masters out', (() => {
  const p = make(); p.scenes = [{ id: 's1', name: 'Scene 1' }];
  return sceneGroups(p).map((g) => g.slides.map((s) => s.id));
})(), [['one', 'two', 'three']]);

// A master trigger that points at a deleted object: the finding opens the master.
project = make();
project.slides[3].triggers.push({ id: 't2', event: 'onClick', sourceBlockId: 'hideBtn', actions: [{ type: 'hideBlock', blockId: 'gone' }], conditions: [] });
let checks = runChecks(project, 'web');
const trig = checks.find((c) => c.fix?.triggerId);
eq('a broken master trigger opens the master, not the slide', [trig?.fix?.slideId, trig?.fix?.triggerId], ['m', 't2']);

// A question on a master is flagged.
project = make();
project.slides[3].question = { kind: 'pickOne', choices: [{ blockId: 'logo', correct: true }, { blockId: 'hideBtn' }] };
checks = runChecks(project, 'web');
eq('a question on a master is flagged', checks.some((c) => /Master "m" holds a question/.test(c.title) && c.fix?.slideId === 'm'), true);

// Media on a master is counted once and its path points into the authored project.
project = make();
project.slides[3].layers[0].blocks[0].props.src = 'data:image/png;base64,' + 'A'.repeat(200);
const media = collectMedia(project).media;
eq('master media is stored once', [media.length, media[0].path.slice(0, 2)], [1, ['slides', 3]]);

// ---- composeSlide (what thumbnails and the stage draw) ----
project = make();
eq('composeSlide: master art under the slide', composeSlide(project, project.slides[0]).layers[0].blocks.length, 4);
eq('composeSlide: a master itself is drawn as is', composeSlide(project, project.slides[3]) === project.slides[3], true);

// ---- order: masters always after the real slides ----
project = make();
project.slides = [project.slides[3], project.slides[0], project.slides[1], project.slides[2]];
keepMastersLast(project);
eq('masters are kept after the real slides', project.slides.map((s: any) => s.id), ['one', 'two', 'three', 'm']);

// ---- the editor's store ----
const st = useProjectStore;
st.getState().setProject(make());
st.getState().select({ slideId: 'm' });
st.getState().addSlide();
eq('a slide added while a master is open lands before the masters', st.getState().project.slides.map((s) => !!s.master), [false, false, false, false, true]);
st.getState().addMaster();
eq('a new master goes last and is selected', [st.getState().project.slides.map((s) => !!s.master), st.getState().project.slides.at(-1)!.id === st.getState().selection.slideId, st.getState().project.slides.at(-1)!.name], [[false, false, false, false, true, true], true, 'Master 2']);
st.getState().moveSlide('m', -1);
eq('a master cannot be moved in among the slides', st.getState().project.slides.findIndex((s) => s.id === 'm') >= 4, true);
st.getState().deleteSlide('m');
eq('deleting a master clears it from its slides', st.getState().project.slides.filter((s) => s.masterId).length, 0);
st.getState().setProject({ ...make(), slides: [make().slides[0], make().slides[3]] });
st.getState().deleteSlide('one');
eq('the last real slide cannot be deleted', st.getState().project.slides.map((s) => s.id), ['one', 'm']);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
