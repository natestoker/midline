// Storyline works out the score percent two ways (read from its published
// player, Dec 2026): with "round score up" on it rounds to a whole percent,
// with it off it cuts to two decimals. Two of three right against a 67% pass
// mark passes one way and fails the other, so Midline follows the setting.
import { Runtime } from '../src/engine/runtime';
import { scorePercentOf } from '../src/engine/scoring';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const blk = (id: string) => ({ id, type: 'multipleChoice', props: {} }) as any;
const mk = (completion: any) => ({
  id: 'p', title: 't', variables: [], completion,
  slides: [{ id: 's0', name: 's0', width: 960, height: 540, triggers: [], layers: [{ id: 'l', name: 'base', visibleByDefault: true, blocks: [blk('q1'), blk('q2'), blk('q3')] }] }]
}) as any;
const twoOfThree = (completion: any) => {
  const rt = new Runtime(mk(completion));
  const ev: any[] = [];
  rt.onTrack((e) => ev.push(e));
  rt.reportInteraction('q1', 'a', true); rt.reportInteraction('q2', 'a', true); rt.reportInteraction('q3', 'a', false);
  return { score: rt.getScore(), passed: ev.filter((e) => e.type === 'scored').pop()?.passed };
};
eq('rounded: two of three is 67% and passes 67', twoOfThree({ mode: 'passed', autoScore: true, passingScore: 67 }), { score: 67, passed: true });
eq('exact: two of three is 66.66% and fails 67', twoOfThree({ mode: 'passed', autoScore: true, passingScore: 67, exactScore: true }), { score: 66.66, passed: false });
eq('exact cuts, not rounds: 5 of 6 is 83.33', scorePercentOf(mk({ exactScore: true }), 5, 6), 83.33);
eq('rounded: 5 of 6 is 83', scorePercentOf(mk({}), 5, 6), 83);
eq('exact keeps a whole score whole: 3 of 4 is 75', scorePercentOf(mk({ exactScore: true }), 3, 4), 75);
if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
