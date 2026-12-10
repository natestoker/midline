// Freeform questions (Slide.question): a slide's own objects are the
// answers, graded on Submit.
import { Runtime } from '../src/engine/runtime';
import { gradedBlockIds, slideQuestionId } from '../src/engine/scoring';
import { questionOf, questionProblems, textMatches, keyLabel } from '../src/engine/slideQuestion';
import { runAutopilot } from '../src/engine/autopilot';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shape = (id: string, x = 0, y = 0) => ({ id, type: 'shape', name: id, x, y, w: 100, h: 40, props: {} });
const layer = (id: string) => ({ id, name: id, visibleByDefault: false, blocks: [] });
const slide = (id: string, blocks: any[], question: any, extra: any = {}) => ({
  id, name: id, width: 1280, height: 720, triggers: [],
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks }, layer(`${id}_ok`), layer(`${id}_no`), layer(`${id}_try`)],
  question: question && { correctLayerId: `${id}_ok`, incorrectLayerId: `${id}_no`, ...question }, ...extra
});
const entry = { id: 'field', type: 'textEntry', name: 'field', x: 0, y: 0, w: 200, h: 40, props: { placeholder: '', fontSize: 16 } };

const make = (): any => ({
  id: 'p', title: 'Freeform', completion: { mode: 'allSlides', autoScore: true, passingScore: 50 },
  variables: [{ id: 'v_txt', name: 'txt_field_value', type: 'string', defaultValue: '' }],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [
    slide('one', [shape('a'), shape('b'), shape('c')], { kind: 'pickOne', choices: [{ blockId: 'a' }, { blockId: 'b', correct: true }, { blockId: 'c' }], maxAttempts: 2, tryAgainLayerId: 'one_try' }),
    slide('many', [shape('m1'), shape('m2'), shape('m3')], { kind: 'pickMany', choices: [{ blockId: 'm1', correct: true }, { blockId: 'm2' }, { blockId: 'm3', correct: true }] }),
    slide('drag', [shape('d1'), shape('d2'), shape('d3'), shape('t1', 400, 0), shape('t2', 400, 200)], { kind: 'dragDrop', choices: [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }, { blockId: 'd3' }] }),
    slide('type', [entry], { kind: 'textEntry', choices: [], entryBlockId: 'field', answers: ['Paris', 'paris, france'] }),
    slide('key', [shape('k')], { kind: 'shortcutKey', choices: [], key: 's', maxAttempts: 1 }),
    slide('end', [], undefined)
  ]
});

const project = make();
const qid = slideQuestionId;
eq('each question slide counts as one question', gradedBlockIds(project), ['one', 'many', 'drag', 'type', 'key'].map(qid));

// ---- pick one ----
let rt = new Runtime(project);
eq('a choice acts as a radio button', [rt.choiceRole('a'), rt.choiceRole('zzz')], ['radio', null]);
rt.submit();
eq('submit with nothing chosen asks for an answer and grades nothing', [rt.questionNotice(), rt.questionResults()[0].result], ['Choose an answer first.', 'unanswered']);
rt.clickBlock('a');
rt.clickBlock('c');
eq('picking another choice clears the first', [rt.getBlockState('a'), rt.getBlockState('c'), rt.questionNotice()], ['normal', 'selected', '']);
rt.submit();
eq('a wrong answer with a try left shows the try again layer', [rt.isLayerVisible('one_try'), rt.isLayerVisible('one_no'), rt.questionLocked()], [true, false, false]);
rt.clickBlock('a');
rt.submit();
eq('the last wrong try shows the incorrect layer and locks the question', [rt.isLayerVisible('one_no'), rt.questionLocked(), rt.resolveReference('Score')], [true, true, '0']);
rt.clickBlock('b');
eq('a locked question keeps its answer', [rt.getBlockState('a'), rt.getBlockState('b')], ['selected', 'normal']);

rt = new Runtime(make());
rt.clickBlock('b');
rt.submit();
eq('the right choice shows the correct layer, scores and locks', [rt.isLayerVisible('one_ok'), rt.questionLocked(), rt.resolveReference('Score')], [true, true, '20']);

// ---- pick many ----
rt.enterSlide('many');
eq('a pick many choice acts as a check box', rt.choiceRole('m1'), 'checkbox');
rt.clickBlock('m1');
rt.submit();
eq('part of the right set is wrong', [rt.isLayerVisible('many_no'), rt.questionLocked()], [true, false]);
rt.clickBlock('m3');
rt.clickBlock('m2');
rt.clickBlock('m2');
rt.submit();
eq('exactly the right set is right', [rt.isLayerVisible('many_ok'), rt.resolveReference('Score')], [true, '40']);

// ---- drag and drop ----
rt.enterSlide('drag');
eq('the question makes its items draggable, onto any of its targets', [rt.isDragSource('d1'), rt.isDragSource('t1'), rt.dragTargets('d3')], [true, false, ['t1', 't2']]);
rt.submit();
eq('submit before any drop asks for one', rt.questionNotice(), 'Drag an item onto a target first.');
rt.dropBlock('d1', 't2');
eq('a dropped item snaps onto the target', [rt.droppedTarget('d1'), rt.dragOffsetOf('d1')], ['t2', { x: 400, y: 200 }]);
rt.dropBlock('d1', null);
eq('a miss sends it home', [rt.droppedTarget('d1'), rt.dragOffsetOf('d1')], [null, null]);
rt.dropBlock('d1', 't1');
rt.dropBlock('d2', 't2');
rt.dropBlock('d3', 't2');
eq('a second item on a target sits a little off the first', rt.dragOffsetOf('d3'), { x: 414, y: 214 });
rt.submit();
eq('an item that belongs nowhere, left on a target, is wrong', rt.isLayerVisible('drag_no'), true);
rt.dropBlock('d3', null);
rt.submit();
eq('every item where it belongs is right', [rt.isLayerVisible('drag_ok'), rt.isDragSource('d1')], [true, false]);

// ---- text entry ----
rt.enterSlide('type');
rt.submit();
eq('an empty field asks for an answer', rt.questionNotice(), 'Type an answer first.');
rt.setVariable('v_txt', '  PARIS ');
rt.submit();
eq('typed text matches without case or outer spaces', rt.isLayerVisible('type_ok'), true);
eq('case can be made to matter', [textMatches({ kind: 'textEntry', choices: [], answers: ['Paris'], caseSensitive: true }, 'paris'), textMatches({ kind: 'textEntry', choices: [], answers: ['Paris'], caseSensitive: true }, 'Paris')], [false, true]);

// ---- shortcut key ----
rt.enterSlide('key');
eq('Tab is never taken as an answer', [rt.keyPress('Tab'), rt.questionLocked()], [false, false]);
eq('the right key answers at once', [rt.keyPress('S'), rt.isLayerVisible('key_ok'), rt.resolveReference('Score')], [true, true, '100']);
eq('and the question takes no more keys', rt.keyPress('q'), false);
const wrongKey = new Runtime(make());
wrongKey.enterSlide('key');
wrongKey.keyPress('q');
eq('any other key is a wrong answer', [wrongKey.isLayerVisible('key_no'), wrongKey.questionLocked()], [true, true]);

// ---- review and reset ----
rt.enterSlide('end');
rt.startReview();
eq('review starts on the first question with its answer showing', [rt.getSnapshot().slideId, rt.getBlockState('b'), rt.choiceIsRight('b'), rt.choiceIsRight('a')], ['one', 'selected', true, false]);
rt.enterSlide('drag');
eq('review puts the drag items back where they were dropped', [rt.droppedTarget('d1'), rt.dragOffsetOf('d2'), rt.isDragSource('d1')], ['t1', { x: 400, y: 200 }, false]);

const again = new Runtime({ ...make(), slides: [...make().slides.slice(0, 1), { ...make().slides[5], triggers: [{ id: 'r', event: 'onSlideLoad', conditions: [], actions: [{ type: 'resetQuiz' }] }] }] });
again.clickBlock('b');
again.submit();
again.enterSlide('end');
again.enterSlide('one');
eq('reset results opens the question again, with nothing selected', [again.questionLocked(), again.getBlockState('b')], [false, 'normal']);

// ---- an author's own Submit button ----
const own = make();
own.slides[0].layers[0].blocks.push(shape('go'));
own.slides[0].triggers.push({ id: 't_go', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'submitQuestion' }] });
const o = new Runtime(own);
o.clickBlock('b');
o.clickBlock('go');
eq('the submit question action grades it', [o.isLayerVisible('one_ok'), o.resolveReference('Score')], [true, '20']);

// ---- authoring problems ----
const bad = make();
bad.slides[0].question.choices = [{ blockId: 'a' }, { blockId: 'gone', correct: true }];
bad.slides[0].question.correctLayerId = 'nope';
eq('a deleted object drops out of the question', questionOf(bad.slides[0])!.choices.map((c) => c.blockId), ['a']);
eq('and the problems are named', questionProblems(bad.slides[0]), ['an answer object was deleted', 'it needs at least two choices', 'no choice is marked correct', 'its correct feedback layer was deleted']);
eq('a sound question has none', make().slides.slice(0, 5).map((s: any) => questionProblems(s).length), [0, 0, 0, 0, 0]);
eq('keys read plainly', [keyLabel(' '), keyLabel('s'), keyLabel('ArrowLeft'), keyLabel(undefined)], ['Space', 'S', 'Arrow Left', 'none']);

// ---- Test course answers them ----
const report = runAutopilot(make());
eq('test course passes with every answer right and fails with every answer wrong', report.runs.map((r) => [r.mode, r.score]), [['pass', 100], ['fail', 0]]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
