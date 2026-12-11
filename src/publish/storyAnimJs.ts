// Animations Storyline has no native form for, written as an Execute
// JavaScript trigger instead of being dropped.
//
// Storyline keeps one entrance and one exit per object, from a fixed list.
// Midline can stack several (fade + spin + blur ...) and has effects
// Storyline lacks (blur, drop, roll ...). The native list stays native; the
// rest is played by a script on the object's "timeline starts" trigger using
// Storyline's JavaScript API (object(id), build 3.98 or later).
//
// The script carries its own samples: each effect's offsets are taken from
// Midline's own timeline engine at 31 points along the eased curve, so the
// motion matches the Midline player and needs no GSAP in the course.
//
// The first line holds the effects as JSON so Midline's .story import can
// turn the trigger back into the animations it came from.

import type { AnimSpec, BlockTiming, MotionPath } from '../schema/types';
import { motionOffsetAt, motionRunTime } from '../engine/motionPath';
import { animOffsets, easeFn, normalizeAnimSpec } from '../engine/timeline';

// Effects with a native Storyline form (see effectXml in storyExport.ts).
export const NATIVE_ANIM = new Set(['none', 'fade', 'slide', 'slideUp', 'slideDown', 'slideLeft', 'slideRight', 'rise', 'wipe', 'wipeUp', 'grow', 'zoom', 'spin', 'bounceIn', 'swivel']);

export const ANIM_MARK = '// Midline animation: ';

const on = (a: AnimSpec | undefined): AnimSpec | undefined => (a && a.type !== 'none' && a.duration > 0 ? a : undefined);

export interface AnimSplit {
  // What Storyline's own entrance/exit can carry.
  native: BlockTiming | undefined;
  // What the script has to play.
  scriptIn: AnimSpec[];
  scriptOut: AnimSpec[];
}

// Split a block's timing into the native part and the scripted part. An
// effect Storyline lacks moves to the script, and so does every stacked one.
export function splitAnimations(timing: BlockTiming | undefined): AnimSplit {
  if (!timing) return { native: timing, scriptIn: [], scriptOut: [] };
  // Once anything has to be scripted, the script plays the whole entrance
  // (or exit): a native effect running beside it would fight it over the
  // same properties (a native fade and a scripted spin both set opacity).
  // A native wipe is the exception: it only clips, which the script cannot
  // do and never touches.
  const part = (main: AnimSpec | undefined, stack: AnimSpec[] | undefined): [AnimSpec | undefined, AnimSpec[]] => {
    const extra = (stack ?? []).filter((a) => on(a));
    if (main && NATIVE_ANIM.has(main.type) && (!extra.length || normalizeAnimSpec(main).type === 'wipe')) return [main, extra];
    return [undefined, [...(main ? [main] : []), ...extra]];
  };
  const inP = on(timing.animIn), outP = on(timing.animOut);
  const [nativeIn, scriptIn] = part(inP, timing.animInStack);
  // An exit only plays when the object has an end time (as in the player).
  const [nativeOut, scriptOut] = timing.end === undefined ? [outP && NATIVE_ANIM.has(outP.type) ? outP : undefined, []] : part(outP, timing.animOutStack);
  const native: BlockTiming = { start: timing.start, ...(timing.end !== undefined ? { end: timing.end } : {}), ...(nativeIn ? { animIn: nativeIn } : {}), ...(nativeOut ? { animOut: nativeOut } : {}) };
  return { native, scriptIn, scriptOut };
}

// Storyline's object id in the JavaScript API (data-model-id in published
// output). It appears to be the same base-62 number Storyline uses for part
// names (partId without the "R"); not yet confirmed on a published course.
export function storylineObjectId(partId: string): string {
  return partId.replace(/^R/, '');
}

// Order of the numbers in each sample.
const KEYS = ['opacity', 'translateX', 'translateY', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotateX', 'rotateY', 'blur'] as const;
const REST = [1, 0, 0, 1, 1, 1, 0, 0, 0, 0];
const STEPS = 30;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function samples(spec: AnimSpec, entering: boolean): number[][] {
  // Wipe needs a clip, which the API cannot set: it plays as a fade.
  const s = normalizeAnimSpec(spec).type === 'wipe' ? { ...spec, type: 'fade' as const } : spec;
  const ease = easeFn(s.ease);
  const out: number[][] = [];
  for (let i = 0; i <= STEPS; i++) {
    const o = animOffsets(s, ease(i / STEPS), entering) as Record<string, number | undefined>;
    out.push(KEYS.map((k, j) => r3(o[k] ?? REST[j])));
  }
  return out;
}

export interface ScriptResult { js: string; usesWipe: boolean }

// The script for one object, or null when nothing needs scripting.
export function animationScript(objectId: string, timing: BlockTiming | undefined, split: AnimSplit): ScriptResult | null {
  if (!timing || (!split.scriptIn.length && !split.scriptOut.length)) return null;
  const life = (timing.end ?? 0) - timing.start;
  const ins = split.scriptIn.map((a) => ({ d: r3(a.duration), w: 0, f: samples(a, true) }));
  const outs = split.scriptOut.map((a) => ({ d: r3(a.duration), w: r3(Math.max(0, life - a.duration)), f: samples(a, false) }));
  const all = [...ins, ...outs];
  // Only write the properties some effect changes, so the script never
  // fights a native entrance (a native fade owns opacity, for instance).
  const used = KEYS.map((_, j) => all.some((e) => e.f.some((row) => row[j] !== REST[j])));
  const mark = JSON.stringify({ in: split.scriptIn, out: split.scriptOut });
  const lines = [
    `${ANIM_MARK}${mark}`,
    '// Plays the animations above. Needs Storyline 360 build 3.98 or later (JavaScript object API).',
    `var mlObj = typeof object === 'function' ? object('${objectId}') : null;`,
    'if (mlObj) {',
    `  var mlFx = ${JSON.stringify(all.map((e) => [e.d, e.w, e.f]))};`,
    "  var mlCalm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;",
    '  var mlBase = { x: mlObj.x, y: mlObj.y, r: mlObj.rotation, sx: mlObj.scaleX, sy: mlObj.scaleY, op: mlObj.opacity };',
    '  var mlNow = [];',
    '  var mlAt = function (f, p) { var x = p * (f.length - 1), i = Math.floor(x), j = Math.min(i + 1, f.length - 1), w = x - i, a = f[i], b = f[j], v = []; for (var k = 0; k < 10; k++) v.push(a[k] + (b[k] - a[k]) * w); return v; };',
    '  var mlApply = function () {',
    '    var v = [1, 0, 0, 1, 1, 1, 0, 0, 0, 0];',
    '    for (var i = 0; i < mlNow.length; i++) { var c = mlNow[i]; if (!c) continue; v[0] *= c[0]; v[1] += c[1]; v[2] += c[2]; v[3] *= c[3]; v[4] *= c[4]; v[5] *= c[5]; v[6] += c[6]; v[7] += c[7]; v[8] += c[8]; v[9] += c[9]; }',
    used[0] ? '    mlObj.opacity = mlBase.op * v[0];' : '',
    used[1] ? '    mlObj.x = mlBase.x + v[1];' : '',
    used[2] ? '    mlObj.y = mlBase.y + v[2];' : '',
    used[3] || used[4] || used[8] ? '    mlObj.scaleX = mlBase.sx * v[3] * v[4] * Math.abs(Math.cos(v[8] * Math.PI / 180));' : '',
    used[3] || used[5] || used[7] ? '    mlObj.scaleY = mlBase.sy * v[3] * v[5] * Math.abs(Math.cos(v[7] * Math.PI / 180));' : '',
    used[6] ? '    mlObj.rotation = mlBase.r + v[6];' : '',
    used[9] ? "    if (mlObj.style) mlObj.style.filter = v[9] > 0.05 ? 'blur(' + v[9].toFixed(1) + 'px)' : '';" : '',
    '  };',
    '  var mlPlay = function (i) {',
    '    var e = mlFx[i], t0 = Date.now();',
    '    var tick = function () { var p = mlCalm ? 1 : Math.min(1, (Date.now() - t0) / 1000 / e[0]); mlNow[i] = mlAt(e[2], p); mlApply(); if (p < 1) requestAnimationFrame(tick); };',
    '    tick();',
    '  };',
    '  for (var mlI = 0; mlI < mlFx.length; mlI++) {',
    '    if (mlFx[mlI][1] > 0) { (function (i) { setTimeout(function () { mlPlay(i); }, mlFx[i][1] * 1000); })(mlI); }',
    '    else mlPlay(mlI);',
    '  }',
    '}'
  ].filter(Boolean);
  const usesWipe = [...split.scriptIn, ...split.scriptOut].some((a) => normalizeAnimSpec(a).type === 'wipe');
  return { js: lines.join('\n'), usesWipe };
}

// Import side: read the effects back from a script this module wrote.
export function readAnimationScript(js: string): { in: AnimSpec[]; out: AnimSpec[] } | null {
  // The import may have put a note line above it.
  const first = js.split(/\r?\n/).slice(0, 3).find((l) => l.startsWith(ANIM_MARK));
  if (!first) return null;
  try {
    const v = JSON.parse(first.slice(ANIM_MARK.length)) as { in?: unknown; out?: unknown };
    const list = (x: unknown): AnimSpec[] => (Array.isArray(x) ? x.filter((a): a is AnimSpec => !!a && typeof a === 'object' && typeof (a as AnimSpec).type === 'string' && typeof (a as AnimSpec).duration === 'number') : []);
    return { in: list(v.in), out: list(v.out) };
  } catch { return null; }
}

// Put read-back effects onto a block's timing: the first one fills an empty
// entrance (or exit) slot, the rest stack.
export function restoreAnimations(timing: BlockTiming, read: { in: AnimSpec[]; out: AnimSpec[] }): BlockTiming {
  const t: BlockTiming = { ...timing };
  const ins = [...read.in], outs = [...read.out];
  if (ins.length && !on(t.animIn)) t.animIn = ins.shift();
  if (outs.length && !on(t.animOut)) t.animOut = outs.shift();
  if (ins.length) t.animInStack = [...(t.animInStack ?? []), ...ins];
  if (outs.length) t.animOutStack = [...(t.animOutStack ?? []), ...outs];
  return t;
}

// ---------------------------------------------------------------------------
// Motion paths Storyline has no known file form for (circle, curve,
// freeform). Storyline does have curve and freeform paths, but no sample of
// their XML has been seen, so the path is played by a script instead, the
// same way as stacked animations. Straight lines (linePath) and arcs (arcPath) stay native.


export const MOTION_MARK = '// Midline motion: ';
const MOTION_STEPS = 60;

// Offsets (px from the authored spot) and turn (degrees) along one run.
function motionSamples(m: MotionPath): number[][] {
  const run = motionRunTime(m);
  const ease = easeFn(m.ease);
  const out: number[][] = [];
  for (let i = 0; i <= MOTION_STEPS; i++) {
    const o = motionOffsetAt({ ...m, loop: false, start: 0 }, (run * i) / MOTION_STEPS, ease);
    out.push([Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10, Math.round(o.angle * 10) / 10]);
  }
  return out;
}

// The script for an object's motion path. delay = seconds from when the
// object appears until the path starts.
export function motionScript(objectId: string, m: MotionPath, delay: number): string {
  const f = motionSamples(m);
  const turns = f.some((r) => r[2] !== 0);
  const lines = [
    `${MOTION_MARK}${JSON.stringify(m)}`,
    '// Moves the object along the path above. Needs Storyline 360 build 3.98 or later (JavaScript object API).',
    `var mpObj = typeof object === 'function' ? object('${objectId}') : null;`,
    'if (mpObj) {',
    `  var mpF = ${JSON.stringify(f)}, mpRun = ${r3(motionRunTime(m))}, mpLoop = ${m.loop ? 'true' : 'false'};`,
    "  var mpCalm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;",
    '  var mpBase = { x: mpObj.x, y: mpObj.y, r: mpObj.rotation };',
    '  var mpAt = function (p) { var x = p * (mpF.length - 1), i = Math.floor(x), j = Math.min(i + 1, mpF.length - 1), w = x - i, a = mpF[i], b = mpF[j]; return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]; };',
    '  var mpGo = function () {',
    '    var t0 = Date.now();',
    '    var tick = function () {',
    '      var p = mpCalm || mpRun <= 0 ? 1 : (Date.now() - t0) / 1000 / mpRun;',
    '      if (mpLoop && !mpCalm) p = p - Math.floor(p); else p = Math.min(1, p);',
    '      var v = mpAt(p);',
    '      mpObj.x = mpBase.x + v[0]; mpObj.y = mpBase.y + v[1];',
    turns ? '      mpObj.rotation = mpBase.r + v[2];' : '',
    '      if (mpLoop || p < 1) requestAnimationFrame(tick);',
    '    };',
    '    tick();',
    '  };',
    delay > 0 ? `  setTimeout(mpGo, ${Math.round(delay * 1000)});` : '  mpGo();',
    '}'
  ].filter(Boolean);
  return lines.join('\n');
}

export function readMotionScript(js: string): MotionPath | null {
  const first = js.split(/\r?\n/).slice(0, 3).find((l) => l.startsWith(MOTION_MARK));
  if (!first) return null;
  try {
    const m = JSON.parse(first.slice(MOTION_MARK.length)) as MotionPath;
    return m && typeof m === 'object' && typeof m.preset === 'string' && m.vector ? m : null;
  } catch { return null; }
}
