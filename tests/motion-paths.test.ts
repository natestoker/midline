import { motionEnd, motionOffsetAt, motionPoints, motionRunTime } from '../src/engine/motionPath';
import type { MotionPath } from '../src/schema/types';

let fails = 0;
const near = (a: number, b: number, tol = 0.5) => Math.abs(a - b) <= tol;
const ok = (name: string, cond: boolean, detail = '') => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : detail); };
const lin = (p: number) => p;
const base = (m: Partial<MotionPath>): MotionPath => ({ preset: 'line', vector: { x: 100, y: 0 }, start: 0, duration: 1, ease: 'none', ...m });

// Freeform: straight segments through the points.
const L = base({ preset: 'freeform', points: [{ x: 100, y: 0 }, { x: 100, y: 100 }], vector: { x: 100, y: 100 } });
ok('freeform goes through its points', JSON.stringify(motionPoints(L)) === JSON.stringify([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]));
let o = motionOffsetAt(L, 0.25, lin);
ok('freeform halfway along the first leg', near(o.x, 50) && near(o.y, 0), JSON.stringify(o));
o = motionOffsetAt(L, 0.75, lin);
ok('freeform halfway along the second leg', near(o.x, 100) && near(o.y, 50), JSON.stringify(o));

// Curve: smooth, passes through every point.
const C = base({ preset: 'curve', points: [{ x: 50, y: -40 }, { x: 100, y: 40 }, { x: 150, y: 0 }], vector: { x: 150, y: 0 } });
const cp = motionPoints(C);
ok('curve passes through its points', [{ x: 50, y: -40 }, { x: 100, y: 40 }, { x: 150, y: 0 }].every((p) => cp.some((q) => near(q.x, p.x, 0.01) && near(q.y, p.y, 0.01))));
ok('curve is smooth (many samples)', cp.length > 20);
o = motionOffsetAt(C, 1, lin);
ok('curve ends at its last point', near(o.x, 150) && near(o.y, 0));

// Orient: no turn on the first leg, a quarter turn on the second.
const LO = { ...L, orient: true };
ok('orient: no turn at the start', motionOffsetAt(LO, 0.2, lin).angle === 0);
ok('orient: 90 degrees after the corner', near(motionOffsetAt(LO, 0.8, lin).angle, 90, 0.01), String(motionOffsetAt(LO, 0.8, lin).angle));
ok('no orient, no turn', motionOffsetAt(L, 0.8, lin).angle === 0);

// Reverse: starts at the end, ends at the start.
const R = { ...L, reverse: true };
o = motionOffsetAt(R, 0, lin);
ok('reverse starts at the path end', near(o.x, 100) && near(o.y, 100), JSON.stringify(o));
o = motionEnd(R);
ok('reverse ends at the path start', near(o.x, 0) && near(o.y, 0), JSON.stringify(o));
ok('before its start a reversed path waits at its first point', near(motionOffsetAt({ ...R, start: 2 }, 1, lin).y, 100));

// Auto reverse: there and back in twice the time.
const A = base({ autoReverse: true });
ok('auto reverse doubles the run time', motionRunTime(A) === 2);
ok('auto reverse is at the end halfway', near(motionOffsetAt(A, 1, lin).x, 100));
ok('auto reverse comes back', near(motionOffsetAt(A, 1.5, lin).x, 50) && near(motionEnd(A).x, 0));
ok('auto reverse with orient faces back on the way home', near(Math.abs(motionOffsetAt({ ...A, orient: true }, 1.5, lin).angle), 180, 0.01));
ok('auto reverse loops', near(motionOffsetAt({ ...A, loop: true }, 2.5, lin).x, 50));

// Old presets unchanged.
ok('line still ends at the vector', near(motionEnd(base({})).x, 100));
ok('circle comes home', near(motionEnd(base({ preset: 'circle' })).x, 0, 0.01));

if (fails) { console.log(`${fails} failed`); process.exit(1); }
