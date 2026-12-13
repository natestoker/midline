import { blockAccessibleName } from '../src/shared/blockName';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const b = (type: string, name: string, props: object) => ({ id: 'b', type, name, props }) as any;

eq('a button is named by its visible label, not its object name', blockAccessibleName(b('button', 'Start button', { label: 'Start the course →' })), 'Start the course →');
eq('clickable text is named by its words', blockAccessibleName(b('text', 'Intro', { html: '<p>Read <b>this</b>&nbsp;first &amp; then</p>' })), 'Read this first & then');
eq('a hotspot keeps its object name', blockAccessibleName(b('hotspot', 'Sender hotspot', {})), 'Sender hotspot');
eq('a button with no label falls back to its name', blockAccessibleName(b('button', 'Go', { label: '  ' })), 'Go');

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
