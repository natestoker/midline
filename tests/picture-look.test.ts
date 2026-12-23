// How a picture's look turns into drawing steps. The overlay numbers are read
// from Storyline's own slide previews.
import { cleanLook, cornerClip, cropWindow, filterSteps, flipTransform, recolorRamp } from '../src/blocks/image/look';

let fails = 0;
const ok = (name: string, cond: boolean, info = '') => { if (!cond) { fails++; console.log(`FAIL ${name} ${info}`); } else console.log(`ok ${name}`); };
const at = (table: string, v: number) => { const [a, b] = table.split(' ').map(Number); return (a + (b - a) * v) * 255; };

ok('no look, no filter', filterSteps(undefined) === null && filterSteps({ flipH: true }) === null);
ok('one color runs from black to that color', JSON.stringify(recolorRamp({ kind: 'color', color: '#ff0000' })) === '{"from":[0,0,0],"to":[1,0,0]}');
ok('grayscale needs no color table', filterSteps({ recolor: { kind: 'grayscale' } })?.tables === null && filterSteps({ recolor: { kind: 'grayscale' } })?.gray === true);
const base = [117 / 255, 208 / 255, 128 / 255];
for (const [color, want] of [['#1888E7', [24, 211, 230]], ['#0563C1', [4, 161, 202]], ['#903784', [128, 94, 129]]] as const) {
  const got = filterSteps({ blend: { mode: 'overlay', color } })!.blend!.map((t, i) => at(t, base[i]));
  ok(`overlay ${color} is close to Storyline's preview`, got.every((v, i) => Math.abs(v - want[i]) < 14), got.map(Math.round).join());
}
ok('multiply keeps black and turns white into the color', filterSteps({ blend: { mode: 'multiply', color: '#ff0000' } })!.blend!.join('|') === '0 1|0 0|0 0');
ok('brightness adds', filterSteps({ brightness: 20 })?.linear?.intercept === 0.2 && filterSteps({ brightness: 20 })?.linear?.slope === 1);
ok('contrast turns around the middle', Math.abs(filterSteps({ contrast: -50 })!.linear!.slope * 0.5 + filterSteps({ contrast: -50 })!.linear!.intercept - 0.5) < 1e-6);
const c = cropWindow({ l: 0.25, t: 0, r: 0.25, b: 0.5 }, 'fill').picture;
ok('a crop shows only the kept part', c.width === '200%' && c.height === '200%' && c.left === '-50%' && parseFloat(String(c.top)) === 0, JSON.stringify(c));
ok('flips', flipTransform({ flipH: true }) === 'scale(-1, 1)' && flipTransform({}) === undefined);
ok('corners follow the shorter side', cornerClip([0.25, 0]) === 'inset(0 round 25cqmin 0cqmin 25cqmin 0cqmin)', cornerClip([0.25, 0]));
ok('settings that do nothing are dropped', cleanLook({ brightness: 0, flipH: false, corners: [0, 0] }) === undefined);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('all passed');
