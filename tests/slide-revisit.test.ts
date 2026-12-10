import { Runtime } from '../src/engine/runtime';

// Storyline's "When revisiting" on slides: reset, resume or automatically
// decide.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, type = 'shape') => ({ id, name: id, type, x: 0, y: 0, w: 10, h: 10, props: {} }) as any;
const slide = (id: string, extra: any = {}, blocks: any[] = [blk(id + '_a'), blk(id + '_b')]) => ({
  id, name: id, width: 1, height: 1,
  triggers: [{ id: 't_' + id, event: 'onClick', sourceBlockId: id + '_a', conditions: [], actions: [{ type: 'setState', blockId: id + '_a', state: 'visited' }] }],
  layers: [{ id: 'base_' + id, name: 'Base', visibleByDefault: true, blocks }, { id: 'pop_' + id, name: 'Pop', visibleByDefault: false, blocks: [] }],
  ...extra
});
const mk = (slides: any[]) => ({ id: 'p', title: 't', variables: [], slides }) as any;

// Act on slide s: change a state, hide a block, show a layer, keep a block value.
const act = (rt: Runtime, s: string) => {
  rt.clickBlock(s + '_a');
  (rt as any).snapshot = { ...(rt as any).snapshot, blockVisible: { ...(rt as any).snapshot.blockVisible, [s + '_b']: false }, layerVisible: { ...(rt as any).snapshot.layerVisible, ['pop_' + s]: true } };
  rt.keepValue(s + '_a', 'picked', ['x']);
  rt.noteSlideTime(s, 0);
};
const look = (rt: Runtime, s: string) => [rt.getBlockState(s + '_a'), rt.isBlockVisible(s + '_b'), rt.isLayerVisible('pop_' + s), rt.keptValue(s + '_a', 'picked') ?? null];
const FRESH = ['normal', true, false, null];
const LEFT = ['visited', false, true, ['x']];

for (const [mode, want] of [[undefined, FRESH], ['reset', FRESH], ['resume', LEFT]] as const) {
  const rt = new Runtime(mk([slide('one', mode ? { revisit: mode } : {}), slide('two')]));
  act(rt, 'one');
  rt.enterSlide('two');
  rt.noteSlideTime('one', 4.5);
  rt.enterSlide('one');
  eq(`${mode ?? 'default'}: coming back`, look(rt, 'one'), want);
  eq(`${mode ?? 'default'}: timeline picks up`, rt.resumeTime(), mode === 'resume' ? 4.5 : null);
}

// Restart slide always starts fresh, even when the slide resumes.
{
  const rt = new Runtime(mk([slide('one', { revisit: 'resume' }), slide('two')]));
  act(rt, 'one');
  rt.enterSlide('one');
  eq('restart slide resets a resuming slide', look(rt, 'one'), FRESH);
}

// Automatically decide: a slide with a click trigger or a question resumes;
// a plain slide resets.
{
  const plain = slide('plain', { revisit: 'auto', triggers: [] });
  const quiz = slide('quiz', { revisit: 'auto', triggers: [] }, [blk('quiz_a', 'multipleChoice'), blk('quiz_b')]);
  const clicky = slide('clicky', { revisit: 'auto' });
  const rt = new Runtime(mk([plain, quiz, clicky, slide('end')]));
  eq('auto: plain slide resets', rt.revisitMode(plain), 'reset');
  eq('auto: a question resumes', rt.revisitMode(quiz), 'resume');
  eq('auto: a click trigger resumes', rt.revisitMode(clicky), 'resume');
}

// A reset visit forgets the old memory, so a later resume can't bring back
// a state from two visits ago.
{
  const rt = new Runtime(mk([slide('one', { revisit: 'resume' }), slide('two')]));
  act(rt, 'one');
  rt.enterSlide('two');
  rt.enterSlide('one');
  rt.enterSlide('one'); // restart
  rt.enterSlide('two');
  rt.enterSlide('one');
  eq('after a restart, the next resume shows the restarted state', look(rt, 'one'), FRESH);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
