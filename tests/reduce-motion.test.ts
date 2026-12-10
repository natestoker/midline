import { blockStateAt } from '../src/engine/timeline';
import { runEmphasis, setReducedMotion } from '../src/blocks/emphasis';

// Reduce motion in the player: entrances, exits and clock motion paths, and
// the GSAP emphasis loops that triggers and the Emphasis setting start.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const timing = { start: 1, end: 5, animIn: { type: 'fade', duration: 1, ease: 'linear' }, animOut: { type: 'fade', duration: 1, ease: 'linear' } } as never;
eq('normally an entrance is half way at its midpoint', blockStateAt(1.5, timing, 10).opacity, 0.5);
eq('with reduce motion it is fully in at once', blockStateAt(1.5, timing, 10, undefined, true).opacity, 1);
eq('and the exit does not fade', blockStateAt(4.5, timing, 10, undefined, true).opacity, 1);
eq('it still leaves at its end time', blockStateAt(5.5, timing, 10, undefined, true).present, false);

const path = { preset: 'line', vector: { x: 100, y: 0 }, start: 0, duration: 2, ease: 'linear' } as never;
const mid = blockStateAt(1, undefined, 10, path);
eq('normally a path is part way along at 1s', mid.translateX > 0 && mid.translateX < 100, true);
eq('with reduce motion it sits at the end', blockStateAt(1, undefined, 10, path, true).translateX, blockStateAt(2, undefined, 10, path).translateX);
eq('a looping path stays put', blockStateAt(1, undefined, 10, { ...(path as object), loop: true } as never, true).translateX, 0);

// A stand-in element: GSAP only needs a style object to animate.
const el = { style: {}, _gsap: undefined } as unknown as HTMLElement;
setReducedMotion(true);
let started = false;
const stop = runEmphasis(new Proxy(el, { get(t, k) { if (k === 'style') started = true; return (t as never)[k]; } }), 'pulse');
eq('with reduce motion emphasis does not start', started, false);
stop();
setReducedMotion(false);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
