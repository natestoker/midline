import { angleForValue, dialStart, snapValue, valueAtPoint } from '../src/blocks/slider/dial';

let fails = 0;
const ok = (name: string, cond: boolean, detail = '') => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : detail); };
const p = { min: 0, max: 100, step: 1, sweep: 270 };

ok('a 270 turn starts at -135 (about 7:30)', dialStart(270) === -135);
ok('a full turn starts at 12 o\'clock', dialStart(360) === 0);
ok('min sits at the start angle', angleForValue(0, 0, 100, 270) === -135);
ok('the middle value points straight up', angleForValue(50, 0, 100, 270) === 0);
ok('max sits at the end angle', angleForValue(100, 0, 100, 270) === 135);
ok('straight up reads the middle', valueAtPoint(0, -10, p) === 50, String(valueAtPoint(0, -10, p)));
ok('3 o\'clock reads 225 of 270 degrees in', valueAtPoint(10, 0, p) === 83, String(valueAtPoint(10, 0, p)));
ok('9 o\'clock reads 45 of 270 degrees in', valueAtPoint(-10, 0, p) === 17, String(valueAtPoint(-10, 0, p)));
ok('the gap just left of 6 o\'clock goes to min', valueAtPoint(-1, 10, p) === 0);
ok('the gap just right of 6 o\'clock goes to max', valueAtPoint(1, 10, p) === 100);
ok('a full turn: 6 o\'clock is the middle', valueAtPoint(0, 10, { ...p, sweep: 360 }) === 50, String(valueAtPoint(0, 10, { ...p, sweep: 360 })));
ok('values snap to the step', valueAtPoint(10, 0, { ...p, step: 5 }) === 85);
ok('decimal steps stay clean', snapValue(0.30000000000000004, 0, 1, 0.1) === 0.3);
ok('snapping clamps to the range', snapValue(120, 0, 100, 5) === 100 && snapValue(-3, 0, 100, 5) === 0);
ok('a reversed range (max below min) still works', valueAtPoint(0, -10, { min: 10, max: 0, step: 1, sweep: 270 }) === 5);

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
