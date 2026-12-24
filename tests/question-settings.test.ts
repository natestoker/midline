import { changeQuestions, changesTo, questionPools, questionsIn, settingsLine } from '../src/engine/questionSettings';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, type: string, props: any = {}) => ({ id, type, name: id, x: 0, y: 0, w: 10, h: 10, props });
const slide = (id: string, blocks: any[] = [], over: any = {}) => ({ id, name: id, width: 900, height: 500, triggers: [], layers: [{ id: `${id}-base`, name: 'b', visible: true, blocks }], ...over });
const make = (): any => ({
  id: 'p', title: 't', variables: [], completion: { maxAttempts: 3 },
  scenes: [{ id: 'a', name: 'One' }, { id: 'b', name: 'Two' }],
  banks: [{ id: 'bk', name: 'Pool', slideIds: ['pick'], draw: 1, shuffle: true }],
  slides: [
    slide('mc', [blk('g', 'group', { blocks: [blk('q1', 'multipleChoice', { question: '<b>Which&nbsp;one?</b>', choices: [] })] })], { sceneId: 'a' }),
    slide('match', [blk('q2', 'matching', { question: 'Pairs', maxAttempts: 1 })]),
    slide('pick', [blk('x', 'shape'), blk('y', 'shape')], { sceneId: 'b', question: { kind: 'pickOne', points: 5, choices: [{ blockId: 'x', correct: true }, { blockId: 'y' }] } }),
    slide('type', [blk('t', 'textEntry')], { question: { kind: 'textEntry', choices: [], noFeedback: true } }),
    slide('trig', [], { answerShuffle: { answers: [['a'], ['b']], on: false } }),
    slide('poll', [blk('q3', 'multipleChoice', { question: 'Opinion', survey: true })]),
    slide('plain', [blk('z', 'text')]),
    slide('m', [blk('q4', 'multipleChoice', {})], { master: true })
  ]
});
const all = (p: any) => new Set(questionsIn(p).map((q) => q.id));
const p = make();
const list = questionsIn(p);
eq('every question is listed, in course order', list.map((q) => q.id), ['q1', 'q2', 'q_pick', 'q_type', 'q_trig', 'q3']);
eq('by its words, or its slide', list.map((q) => q.title), ['Which one?', 'Pairs', 'pick', 'type', 'trig', 'Opinion']);
eq('its settings in words', list.slice(0, 4).map((q) => settingsLine(q, 3)), ['3 attempts (course setting)', '1 attempt', '3 attempts (course setting), 5 points', '3 attempts (course setting), 10 points, no feedback']);
eq('scenes and banks to pick by', questionPools(p).map((x) => [x.label, x.slideIds]), [['Scene: One', ['mc', 'match']], ['Scene: Two', ['pick', 'type', 'trig', 'poll', 'plain']], ['Question bank: Pool', ['pick']]]);

eq('attempts change where they apply', [changeQuestions(p, all(p), { attempts: 2 }), p.slides[0].layers[0].blocks[0].props.blocks[0].props.maxAttempts, p.slides[1].layers[0].blocks[0].props.maxAttempts, p.slides[2].question.maxAttempts, p.slides[5].layers[0].blocks[0].props.maxAttempts ?? null], [4, 2, 2, 2, null]);
eq('no layer is added unasked', p.slides[2].layers.length, 1);
eq('nothing left to change', questionsIn(p).filter((q) => changesTo(p, q, { attempts: 2 }).length).length, 0);
changeQuestions(p, all(p), { attempts: 'course' });
eq('back to the course setting', ['maxAttempts' in p.slides[1].layers[0].blocks[0].props, 'maxAttempts' in p.slides[2].question], [false, false]);

const t = make();
eq('Try again layers go where feedback shows', [changeQuestions(t, all(t), { attempts: 0, tryAgain: true }), t.slides[2].layers.map((l: any) => l.name), t.slides[2].question.tryAgainLayerId === t.slides[2].layers[1].id, t.slides[3].layers.length], [4, ['b', 'Try again'], true, 1]);
eq('one is enough', [changeQuestions(t, all(t), { attempts: 0, tryAgain: true }), t.slides[2].layers.length], [0, 2]);
const once = make();
changeQuestions(once, all(once), { attempts: 1, tryAgain: true });
eq('one attempt needs none', once.slides[2].layers.length, 1);

const s = make();
eq('shuffle', [changeQuestions(s, all(s), { shuffle: true }), s.slides[0].layers[0].blocks[0].props.blocks[0].props.shuffle, s.slides[2].question.shuffle, s.slides[4].answerShuffle.on, 'shuffle' in s.slides[3].question], [4, true, true, true, false]);
eq('points, only on a slide\'s own question', [changeQuestions(s, all(s), { points: 10 }), 'points' in s.slides[2].question], [1, false]);
eq('feedback on makes its layers', [changeQuestions(s, new Set(['q_type']), { feedback: true }), 'noFeedback' in s.slides[3].question, s.slides[3].layers.map((l: any) => l.name)], [1, false, ['b', 'Correct', 'Incorrect']]);
eq('feedback off keeps them', [changeQuestions(s, new Set(['q_type']), { feedback: false }), s.slides[3].question.noFeedback, s.slides[3].layers.length], [1, true, 3]);
const none = make(), was = JSON.stringify(none);
eq('questions not picked are left alone', [changeQuestions(none, new Set(), { attempts: 5, shuffle: true, points: 1, feedback: false }), JSON.stringify(none) === was], [0, true]);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
