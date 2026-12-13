// 3D hotspot pin look: the colours stay readable whatever colour the author
// picks, and each label choice puts the right thing in the pin.
import { pinClass, pinColors, pinText, pinVars, placeBeside, viewedMarks, viewedText } from '../src/blocks/model3d/pinLook';
import { contrast, parseHex } from '../src/shared/accent';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const c = (h: string) => parseHex(h)!;
const W = c('#ffffff');

eq('no look = the mint numbered circle', [pinColors(undefined).bg, pinClass(undefined), pinText(undefined, 2)], ['#3ddc97', 'shape-circle label-number marks-viewed', '3']);
for (const col of ['#3ddc97', '#e5484d', '#ffe600', '#1e3a8a', '#ffffff', '#000000', '#7c3aed']) {
  const k = pinColors(col);
  eq(`${col}: the text on the pin reads (3:1 or better)`, contrast(c(k.bg), c(k.fg)) >= 3, true);
  eq(`${col}: an opened pin's text reads on white (4.5:1)`, contrast(c(k.seen), W) >= 4.5, true);
}
eq('a plus, a dot and a name label', [pinText({ label: 'plus' }, 0), pinText({ label: 'dot' }, 0), pinText({ label: 'name' }, 0)], ['+', '', '']);
eq('number and name: the number in the pin', pinText({ label: 'numberName' }, 1), '2');
eq('shape and label classes', pinClass({ shape: 'diamond', label: 'name' }), 'shape-diamond label-name marks-viewed');
eq('opened hotspots get a check and a count unless the author says otherwise', [viewedMarks(undefined), viewedMarks({ viewed: 'check' }), viewedMarks({ viewed: 'count' }), viewedMarks({ viewed: 'off' })], [{ check: true, count: true }, { check: true, count: false }, { check: false, count: true }, { check: false, count: false }]);
eq('no check class when the author turns checks off', pinClass({ viewed: 'count' }), 'shape-circle label-number');
eq('the count reads plainly', [viewedText(0, 5), viewedText(2, 5), viewedText(5, 5)], ['0 of 5 viewed', '2 of 5 viewed', 'All 5 viewed']);
eq('sizes', [pinVars({ size: 'small' })['--pin-size'], pinVars({})['--pin-size'], pinVars({ size: 'large' })['--pin-size']], ['20px', '26px', '34px']);
eq('a dot is smaller than a numbered pin', parseInt(pinVars({ label: 'dot' })['--pin-size']) < 26, true);
eq('a bad colour falls back to mint', pinColors('nope').bg, '#3ddc97');

const area = { w: 600, h: 400 }, box = { w: 200, h: 80 };
eq('the popup opens to the right of its pin, level with it', placeBeside({ x: 100, y: 200, size: 26 }, box, area), { left: 123, top: 160 });
eq('near the right edge it opens to the left', placeBeside({ x: 520, y: 200, size: 26 }, box, area), { left: 297, top: 160 });
eq('it stays inside the model at the top and bottom', [placeBeside({ x: 100, y: 5, size: 26 }, box, area).top, placeBeside({ x: 100, y: 398, size: 26 }, box, area).top], [8, 312]);

if (fails) { console.log(`\n${fails} failing`); process.exit(1); }
