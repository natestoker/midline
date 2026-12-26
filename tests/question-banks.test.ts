import { Runtime } from '../src/engine/runtime';
import { encodeResume, decodeResume } from '../src/tracking/adapter';
import { learnerSlideCount, runChecks } from '../src/publish/checks';
import { bankWant, bankKeepsAll } from '../src/engine/banks';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const q = (id: string) => ({ id, type: 'multipleChoice', props: {} }) as any;
const slide = (id: string, blocks: any[] = [], extra: any = {}) => ({ id, name: id, width: 1, height: 1, triggers: [],
  layers: [{ id: 'l_' + id, name: 'b', visibleByDefault: true, blocks }], ...extra });
// intro, q1..q6 (a bank), outro, plus a lightbox
const slides = [slide('intro'), ...[1, 2, 3, 4, 5, 6].map((n) => slide('q' + n, [q('b' + n)])), slide('outro'), slide('popup', [], { lightbox: true })];
const mk = (banks: any[], extra: any = {}) => ({ id: 'p', title: 't', variables: [], slides, banks, ...extra }) as any;
const bank = (over: any = {}) => ({ id: 'bk1', name: 'Quiz', slideIds: ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'], draw: 3, shuffle: false, ...over });
const order = (rt: Runtime) => rt.effectiveSlides().map((s) => s.id);

// no banks: lightbox is left out, everything else in course order
eq('no banks: lightbox excluded', order(new Runtime(mk([]))), ['intro', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'outro']);

// draw 3 of 6
let rt = new Runtime(mk([bank()]));
let o = order(rt);
eq('draw 3: intro and outro stay at the ends', [o[0], o[o.length - 1], o.length], ['intro', 'outro', 5]);
const drawn = o.slice(1, 4);
eq('drawn slides are all bank members, no repeats', [drawn.every((id) => /^q[1-6]$/.test(id)), new Set(drawn).size], [true, 3]);
eq('unshuffled draw keeps course order', JSON.stringify(drawn) === JSON.stringify([...drawn].sort()), true);
eq('total slides counts the drawn ones', rt.resolveReference('TotalSlides'), '5');

// randomness actually varies across learners
const seen = new Set<string>();
for (let i = 0; i < 40; i++) seen.add(order(new Runtime(mk([bank()]))).join(','));
eq('different learners get different draws', seen.size > 3, true);
// shuffle changes order within the draw
const shuffled = new Set<string>();
for (let i = 0; i < 40; i++) shuffled.add(order(new Runtime(mk([bank({ draw: 0, shuffle: true })]))).join(','));
eq('shuffle gives different orders', shuffled.size > 5, true);

// Next / Back follow the learner's order
rt = new Runtime(mk([bank()]));
const seq = order(rt);
rt.stepSlide(1);
eq('Next goes to the second slide of this learner\'s order', rt.getSnapshot().slideId, seq[1]);
rt.stepSlide(-1);
eq('Back returns', rt.getSnapshot().slideId, seq[0]);
eq('neighbor of a left-out slide is the nearest one', typeof rt.neighborSlideId(['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].find((id) => !seq.includes(id))!, 1), 'string');

// completion needs only the slides this learner got
rt = new Runtime(mk([bank()], { completion: { mode: 'allSlides' } }));
const events: any[] = []; rt.onTrack((e) => events.push(e));
order(rt).forEach((id) => rt.enterSlide(id));
eq('allSlides completes after viewing only the drawn slides', events.some((e) => e.type === 'completed'), true);

// score counts only the drawn questions
rt = new Runtime(mk([bank()], { completion: { mode: 'allSlides', autoScore: true } }));
const gotQs = order(rt).filter((id) => id.startsWith('q'));
gotQs.forEach((id) => rt.reportInteraction('b' + id.slice(1), 'x', true));
eq('all drawn questions right = 100%', rt.getScore(), 100);

// resume restores the same draw, and the answers line up with it
rt = new Runtime(mk([bank({ draw: 3, shuffle: true })], { completion: { mode: 'allSlides', autoScore: true } }));
const before = order(rt);
rt.reportInteraction('b' + before[1].slice(1), 'x', true);
const saved = encodeResume(rt.exportResume());
let restoredSame = 0;
for (let i = 0; i < 10; i++) {
  const r2 = new Runtime(mk([bank({ draw: 3, shuffle: true })], { completion: { mode: 'allSlides', autoScore: true } }));
  r2.restoreState(decodeResume(saved)!);
  if (JSON.stringify(order(r2)) === JSON.stringify(before)) restoredSame++;
  if (i === 0) eq('resume: score restored against the same draw', r2.getScore(), rt.getScore());
}
eq('resume: the same questions every time', restoredSame, 10);

// a bank edited after the learner started: ignore the stale draw instead of breaking
const edited = new Runtime(mk([bank({ slideIds: ['q1', 'q2', 'q3'] })]));
edited.restoreState(decodeResume(saved)!);
eq('stale draw is ignored safely', order(edited).length >= 3, true);

// overlapping banks: first bank wins, nothing is duplicated
rt = new Runtime(mk([bank({ draw: 0 }), bank({ id: 'bk2', slideIds: ['q1', 'q2'], draw: 1 })]));
eq('a slide in two banks appears once', new Set(order(rt)).size, order(rt).length);
// a deleted slide in a bank is ignored
rt = new Runtime(mk([bank({ slideIds: ['q1', 'ghost', 'q2'], draw: 0 })]));
eq('missing slides in a bank are ignored', [order(rt).includes('ghost'), order(rt).includes('q1'), order(rt).includes('q2'), order(rt).length], [false, true, true, 8]);

// Lock in place: locked members are always drawn and keep their bank place
for (let i = 0; i < 30; i++) {
  const o2 = order(new Runtime(mk([bank({ locked: ['q1', 'q6'], draw: 3, shuffle: true })])));
  const d = o2.slice(1, 4);
  if (d[0] !== 'q1' || d[2] !== 'q6' || !/^q[2-5]$/.test(d[1])) { eq('locked slides keep the first and last places', d, ['q1', '?', 'q6']); break; }
  if (i === 29) eq('locked slides keep the first and last places', true, true);
}
const mids = new Set<string>();
for (let i = 0; i < 40; i++) mids.add(order(new Runtime(mk([bank({ locked: ['q1', 'q6'], draw: 3 })])))[2]);
eq('the free place is still drawn at random', mids.size > 1, true);
eq('more locked than the draw: all locked come, nothing else', order(new Runtime(mk([bank({ locked: ['q2', 'q4', 'q5'], draw: 2 })]))).slice(1, -1), ['q2', 'q4', 'q5']);
eq('a locked id that is not a member is ignored', order(new Runtime(mk([bank({ locked: ['intro'], draw: 0 })]))).length, 8);

// Groups: draw a set number from each, mixed together (Storyline: one draw
// slide pulling from several banks). Slides in no group are always given.
const grouped = (over: any = {}) => bank({ draw: 99, groups: [
  { id: 'gA', name: 'Easy', slideIds: ['q1', 'q2', 'q3'], draw: 2 },
  { id: 'gB', name: 'Hard', slideIds: ['q4', 'q5'], draw: 1 }
], ...over });
let groupOk = true;
const groupDraws = new Set<string>();
for (let i = 0; i < 60; i++) {
  const d = order(new Runtime(mk([grouped()]))).slice(1, -1);
  const a = d.filter((id) => ['q1', 'q2', 'q3'].includes(id)).length;
  const b = d.filter((id) => ['q4', 'q5'].includes(id)).length;
  if (d.length !== 4 || a !== 2 || b !== 1 || !d.includes('q6')) { groupOk = false; eq('groups: 2 easy, 1 hard, and the ungrouped slide', d, '2 of q1-q3, 1 of q4-q5, q6'); break; }
  groupDraws.add(d.join(','));
}
if (groupOk) eq('groups: 2 easy, 1 hard, and the ungrouped slide, every time', true, true);
eq('groups: the draw varies', groupDraws.size > 3, true);
eq('groups unshuffled keep course order', (() => { const d = order(new Runtime(mk([grouped()]))).slice(1, -1); return JSON.stringify(d) === JSON.stringify([...d].sort()); })(), true);
const mixed = new Set<string>();
for (let i = 0; i < 40; i++) { const d = order(new Runtime(mk([grouped({ shuffle: true })]))).slice(1, -1); mixed.add(d.map((id) => (['q1', 'q2', 'q3'].includes(id) ? 'A' : 'B')).join('')); }
eq('groups shuffled mix together', mixed.size > 2, true);
eq('a group drawing 0 gives all of it', order(new Runtime(mk([bank({ groups: [{ id: 'g', name: 'All', slideIds: ['q1', 'q2'], draw: 0 }] })]))).length, 8);
eq('learnerSlideCount follows the groups', learnerSlideCount(mk([grouped()])), 6);
const gsaved = new Runtime(mk([grouped({ shuffle: true })]));
const g2 = new Runtime(mk([grouped({ shuffle: true })]));
g2.restoreState(decodeResume(encodeResume(gsaved.exportResume()))!);
eq('groups: resume keeps the draw', order(g2), order(gsaved));
eq('a bank of groups that keeps everything stays put for Logic Guard', bankKeepsAll(bank({ groups: [{ id: 'g', name: 'x', slideIds: ['q1'], draw: 0 }] }), ['q1', 'q2']), true);
eq('a bank of groups that drops slides does not', bankKeepsAll(grouped(), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']), false);
eq('an empty group already turns off the bank-wide draw count', bankWant(bank({ draw: 2, groups: [{ id: 'g', name: 'New', slideIds: [], draw: 0 }] }), ['q1', 'q2', 'q3', 'q4']), 4);
const warnTitles = runChecks(mk([bank({ groups: [{ id: 'g', name: 'Empty', slideIds: [], draw: 1 }, { id: 'h', name: 'Small', slideIds: ['q1'], draw: 3 }] })]), 'web').map((c) => c.title);
eq('checks: an empty group and an over-drawn group are flagged', [warnTitles.some((t) => t.includes('"Empty"') && t.includes('no slides')), warnTitles.some((t) => t.includes('"Small"') && t.includes('draws 3'))], [true, true]);

// Linked slides: each stays right after the slide above it in the bank.
const linked = (over: any = {}) => bank({ linked: ['q2', 'q3', 'q5'], shuffle: true, draw: 0, ...over });
const after = (d: string[], a: string, b: string) => d.indexOf(b) === d.indexOf(a) + 1;
let linkOk = true;
const linkDraws = new Set<string>();
for (let i = 0; i < 60; i++) {
  const d = order(new Runtime(mk([linked()]))).slice(1, -1);
  if (d.length !== 6 || !after(d, 'q1', 'q2') || !after(d, 'q2', 'q3') || !after(d, 'q4', 'q5')) { linkOk = false; eq('linked slides stay together', d, 'q1 q2 q3 and q4 q5 together'); break; }
  linkDraws.add(d.join(','));
}
if (linkOk) eq('linked slides stay together, wherever the shuffle puts them', linkDraws.size > 2, true);
const partial = new Set<string>();
for (let i = 0; i < 60; i++) partial.add(order(new Runtime(mk([linked({ draw: 3 })]))).slice(1, -1).join(','));
eq('a draw of three takes whole sets', [...partial].every((d) => d.split(',').length === 3 && (d === 'q1,q2,q3' || (d.includes('q4,q5') && d.includes('q6')))), true);
eq('a draw smaller than every set takes its first slides', order(new Runtime(mk([bank({ slideIds: ['q1', 'q2', 'q3'], linked: ['q2', 'q3'], draw: 2 })]))).filter((id) => /^q[1-3]$/.test(id)), ['q1', 'q2']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
