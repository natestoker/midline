import { lowContrastText, textColors, parseColor } from '../src/publish/contrastCheck';
import { runChecks } from '../src/publish/checks';
import { createDemoProject } from '../src/schema/factory';

// The issues list flags learner text that is hard to read (WCAG 1.4.3).
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const text = (id: string, html: string, x = 100, y = 100, extra: any = {}) => ({ id, name: id, type: 'text', x, y, w: 300, h: 60, props: { html, fontSize: 16, align: 'left', ...extra } });
const shape = (id: string, fill: string, extra: any = {}) => ({ id, name: id, type: 'shape', x: 0, y: 0, w: 600, h: 400, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0, cornerRadius: 0, ...extra } });
const mk = (blocks: any[], background?: any) => ({ id: 'p', title: 't', variables: [], slides: [{ id: 's1', name: 'One', width: 960, height: 540, background, triggers: [], layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks }] }] }) as any;
const ids = (p: any) => lowContrastText(p).map((f) => [f.blockId, f.ratio, f.need]);

eq('colors: hex, short hex, rgb', [parseColor('#fff'), parseColor('rgb(10, 20, 30)'), parseColor('rgba(0,0,0,0.5)')], [[255, 255, 255], [10, 20, 30], null]);
eq('text colors: a span and the plain runs', textColors('<p>Hi <span style="color: #ff0000">there</span></p>', '#000000'), [[255, 0, 0], [0, 0, 0]]);
eq('text colors: background-color is not a text color', textColors('<p style="background-color:#000">Hi</p>', undefined), [[28, 33, 29]]);

eq('dark text on the white stage passes', ids(mk([text('a', '<p>Hello</p>')])), []);
eq('light gray text on white is flagged', ids(mk([text('a', '<p>Hello</p>', 100, 100, { color: '#bbbbbb' })])), [['a', 1.9, 4.5]]);
eq('large text only needs 3:1', ids(mk([text('a', '<p>Hello</p>', 100, 100, { color: '#888888', fontSize: 28 })])), []);
eq('a colored span is judged too', ids(mk([text('a', '<p>Hi <span style="color:#eeeeee">x</span></p>')])).map((x) => x[0]), ['a']);
eq('white text on a dark shape passes', ids(mk([shape('bg', '#1a1a1a'), text('a', '<p>Hello</p>', 100, 100, { color: '#ffffff' })])), []);
eq('dark text on a dark shape is flagged', ids(mk([shape('bg', '#333333'), text('a', '<p>Hello</p>')])).map((x) => x[0]), ['a']);
eq('a shape with no fill is looked through', ids(mk([shape('bg', '#333333', { noFill: true }), text('a', '<p>Hello</p>')])), []);
eq('text over a picture is skipped', ids(mk([{ id: 'pic', type: 'image', x: 0, y: 0, w: 960, h: 540, props: { src: 'x' } }, text('a', '<p>Hello</p>', 100, 100, { color: '#ffffff' })])), []);
eq('a shape above the text does not count as behind it', ids(mk([text('a', '<p>Hello</p>'), shape('top', '#000000')])), []);
eq('a dark slide color', ids(mk([text('a', '<p>Hello</p>')], { type: 'color', color: '#202020' })).map((x) => x[0]), ['a']);
eq('a gradient is judged at its worst end', ids(mk([text('a', '<p>Hello</p>', 100, 100, { color: '#ffffff' })], { type: 'gradient', from: '#000000', to: '#eeeeee' })).map((x) => x[0]), ['a']);
eq('an image background is skipped', ids(mk([text('a', '<p>Hello</p>', 100, 100, { color: '#ffffff' })], { type: 'image', src: 'x' })), []);
eq('empty text and variable-only text are skipped', ids(mk([text('a', '<p> </p>', 100, 100, { color: '#ffffff' }), text('b', '<p>%Score%</p>', 100, 200, { color: '#ffffff' })])), []);
const btn = (fill: string, textColor?: string) => ({ id: 'b', name: 'b', type: 'button', x: 0, y: 0, w: 100, h: 40, props: { label: 'Go', variant: 'solid', fontSize: 16, fill, textColor } });
eq('a button with its own text color is judged', ids(mk([btn('#3ddc97', '#ffffff')])).map((x) => x[0]), ['b']);
eq('a button left on auto ink is not', ids(mk([btn('#3ddc97')])), []);

const checks = runChecks(mk([text('a', '<p>Hello</p>', 100, 100, { color: '#cccccc' })]), 'web');
const c = checks.find((x) => /hard to read/.test(x.title));
eq('the issues list carries it with a fix', [c?.sev, c?.fix?.blockId, c?.items?.length], ['warn', 'a', 1]);
eq('the demo course has no contrast findings', lowContrastText(createDemoProject() as any), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
