import { blockTabCounts } from '../src/editor/BlockPanel';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const b = (extra: any) => ({ id: 'b', type: 'button', props: {}, x: 0, y: 0, w: 1, h: 1, ...extra }) as any;
eq('nothing set', blockTabCounts(b({})), { effects: 0, animate: 0 });
eq('emphasis counts on Animate, where it is set (Codex, #15)', blockTabCounts(b({ emphasis: 'pulse' })), { effects: 0, animate: 1 });
eq('shadow, reflection and a hover style are effects', blockTabCounts(b({ shadow: {}, reflection: {}, stateStyles: { hover: {} } })), { effects: 3, animate: 0 });
eq('entrance, exit, a stacked entrance and motion are animations',
  blockTabCounts(b({ timing: { start: 0, animIn: { type: 'fade' }, animOut: { type: 'none' }, animInStack: [{ type: 'zoom' }] }, motion: {} })), { effects: 0, animate: 3 });
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
