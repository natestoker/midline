import { cursorDataUrl, cursorOffset, cursorPathD, CURSOR_GLYPHS } from '../src/blocks/cursor/glyph';
import { createBlock } from '../src/schema/factory';
import { accessibilityFor } from '../src/runtime/accessibility';
import type { CursorProps } from '../src/schema/types';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const r = (o: { x: number; y: number }) => [Math.round(o.x * 10) / 10 + 0, Math.round(o.y * 10) / 10 + 0];

const straight = { fromX: -200, fromY: 100, bend: 0 };
eq('it starts at its start point', r(cursorOffset(straight, 0)), [-200, 100]);
eq('and ends on the block', r(cursorOffset(straight, 1)), [0, 0]);
eq('halfway in time is halfway along (the ease is even both ways)', r(cursorOffset(straight, 0.5)), [-100, 50]);
eq('a quarter of the time is less than a quarter of the way: it starts slowly', Math.abs(cursorOffset(straight, 0.25).x) > 150, true);
eq('time before the start and after the end is held', [r(cursorOffset(straight, -3)), r(cursorOffset(straight, 9))], [[-200, 100], [0, 0]]);

const bowed = { fromX: -200, fromY: 0, bend: 25 };
eq('a curved path bows sideways in the middle', r(cursorOffset(bowed, 0.5)), [-100, -50]);
eq('and still starts and ends in the same places', [r(cursorOffset(bowed, 0)), r(cursorOffset(bowed, 1))], [[-200, 0], [0, 0]]);
eq('a pointer that does not move stays put', r(cursorOffset({ fromX: 0, fromY: 0, bend: 40 }, 0.5)), [0, 0]);

const d = cursorPathD(straight, 4);
eq('the guide line runs from the start to the block', [d.startsWith('M-200.0 100.0'), d.endsWith('L0.0 0.0')], [true, true]);

const b = createBlock('cursor', 400, 300);
const p = b.props as CursorProps;
eq('a new pointer is a small arrow that clicks once', [b.w, b.h, p.style, p.click, p.clickSound], [32, 32, 'arrow', 'single', false]);
eq('screen readers skip it unless the author describes it', [accessibilityFor(b).hidden, accessibilityFor({ ...b, accLabel: 'The pointer moves to Save' }).hidden], [true, false]);
eq('every style has a picture and a hot spot inside the box', Object.values(CURSOR_GLYPHS).every((g) => g.d.length > 10 && g.hot.every((v) => v >= 0 && v <= 1)), true);
const url = cursorDataUrl(p, 64);
eq('the picture for other formats is an SVG data URL in the pointer\'s colors', [url.startsWith('data:image/svg+xml'), decodeURIComponent(url).includes('fill="#ffffff"'), decodeURIComponent(url).includes('width="64"')], [true, true, true]);

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
