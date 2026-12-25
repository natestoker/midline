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
  // Words that come in by paragraph can only do it with one of Storyline's own
  // effects: a script moves whole objects.
  const byParagraph = !!timing.paragraphs?.length;
  const inP = on(timing.animIn), outP = on(timing.animOut);
  const [nativeIn, scriptIn] = !byParagraph ? part(inP, timing.animInStack)
    : [inP && (NATIVE_ANIM.has(inP.type) ? inP : { ...inP, type: 'fade' as const }), []];
  // An exit only plays when the object has an end time (as in the player).
  const [nativeOut, scriptOut] = timing.end === undefined ? [outP && NATIVE_ANIM.has(outP.type) ? outP : undefined, []] : part(outP, timing.animOutStack);
  const native: BlockTiming = { start: timing.start, ...(timing.end !== undefined ? { end: timing.end } : {}), ...(nativeIn ? { animIn: nativeIn } : {}), ...(nativeOut ? { animOut: nativeOut } : {}), ...(byParagraph ? { paragraphs: timing.paragraphs } : {}) };
  return { native, scriptIn, scriptOut };
}

// Storyline's object id in the JavaScript API (data-model-id in published
// output): the base-62 number Storyline uses for part names, partId without
// the "R". Confirmed on a published course (Dec 2026): all 29 ids matched.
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

// The clock both scripts read. On the base layer it is the seekbar itself
// (the fill width times the slide length), so dragging the seekbar, going
// back and replaying all land every object on the right frame: the scripts
// keep no state, they draw the frame for the time they are given. Without a
// seekbar (or on a layer, which has its own timeline) it falls back to the
// wall clock since the trigger ran. <p>Local() returns seconds since this
// object appeared on its timeline.
//
// Storyline runs the trigger again whenever a seek sends the playhead back
// across the object's start, and the seekbar fill is one element for the whole
// course, so an older loop never ends by itself. Each run takes a token kept on
// window for this object and script kind; a loop whose token was taken by a
// newer run stops (<p>Mine). Without it, every seek left one more loop
// fighting over the object (checked in Storyline 360, Dec 2026).
function clockLines(p: string, objectId: string, objStart: number): string[] {
  return [
    `  var ${p}Id = '${objectId}', ${p}Start = ${r3(objStart)}, ${p}T0 = Date.now(), ${p}Fill = null, ${p}Doc = null, ${p}Dur = 0, ${p}Tries = 0;`,
    `  var ${p}Runs = window.__midlineRuns = window.__midlineRuns || {}, ${p}Tok = {}; ${p}Runs['${p}' + ${p}Id] = ${p}Tok;`,
    `  var ${p}Mine = function () { return ${p}Runs['${p}' + ${p}Id] === ${p}Tok; };`,
    `  var ${p}Look = function () {`,
    "    if (typeof document === 'undefined') return;",
    '    var docs = [document];',
    "    try { var fr = document.querySelectorAll('iframe'); for (var i = 0; i < fr.length; i++) { try { if (fr[i].contentDocument) docs.push(fr[i].contentDocument); } catch (e) {} } } catch (e) {}",
    '    for (var j = 0; j < docs.length; j++) {',
    '      var d = docs[j];',
    `      var el = d.querySelector('[data-model-id="' + ${p}Id + '"]'), f = d.querySelector('div[data-ref="progressBarFill"]'), pb = d.querySelector('input[type="range"][data-ref="progressBar"]');`,
    '      if (!el || !f || !pb) continue;',
    "      var lay = el.closest ? el.closest('.slide-layer') : null, first = d.querySelector('.slide-layer');",
    `      if (!lay || lay === first) { ${p}Fill = f; ${p}Doc = d; ${p}Dur = parseFloat(pb.getAttribute('max')) / 1000; }`,
    '      return;',
    '    }',
    '  };',
    `  var ${p}Local = function () {`,
    `    if (!${p}Fill && ${p}Tries < 300) { ${p}Tries++; ${p}Look(); }`,
    `    if (${p}Fill) { var m = /width:\\s*([\\d.]+)%/.exec(${p}Fill.getAttribute('style') || ''); if (m) return parseFloat(m[1]) / 100 * ${p}Dur - ${p}Start; }`,
    `    return (Date.now() - ${p}T0) / 1000;`,
    '  };',
    // true while the slide this object is on is still showing
    `  var ${p}Alive = function () { return !${p}Fill || !${p}Doc || !${p}Doc.contains || ${p}Doc.contains(${p}Fill); };`
  ];
}

export interface ScriptResult { js: string; usesWipe: boolean }

// Where the object sits as authored, in Storyline's JavaScript units: x and y
// are the top-left of its <loc> in slide pixels, rotation in degrees, opacity
// and scale in percent (100 = as authored). The scripts draw from these, never
// from the live object: a second run of the trigger (after a seek) would
// otherwise start from wherever the first run had left it (moved, faded).
export interface AuthoredPose { x: number; y: number; rotation?: number }
const poseJs = (p: AuthoredPose) => `{ x: ${r3(p.x)}, y: ${r3(p.y)}, r: ${r3(p.rotation ?? 0)}, sx: 100, sy: 100, op: 100 }`;

// The script for one object, or null when nothing needs scripting.
export function animationScript(objectId: string, timing: BlockTiming | undefined, split: AnimSplit, pose: AuthoredPose): ScriptResult | null {
  if (!timing || (!split.scriptIn.length && !split.scriptOut.length)) return null;
  const life = (timing.end ?? 0) - timing.start;
  const ins = split.scriptIn.map((a) => ({ d: r3(a.duration), w: 0, o: 0, f: samples(a, true) }));
  const outs = split.scriptOut.map((a) => ({ d: r3(a.duration), w: r3(Math.max(0, life - a.duration)), o: 1, f: samples(a, false) }));
  const all = [...ins, ...outs];
  // Only write the properties some effect changes, so the script never
  // fights a native entrance (a native fade owns opacity, for instance).
  const used = KEYS.map((_, j) => all.some((e) => e.f.some((row) => row[j] !== REST[j])));
  const mark = JSON.stringify({ in: split.scriptIn, out: split.scriptOut });
  const lines = [
    `${ANIM_MARK}${mark}`,
    '// Plays the animations above, locked to the seekbar. Needs Storyline 360 build 3.98 or later (JavaScript object API).',
    `var mlObj = typeof object === 'function' ? object('${objectId}') : null;`,
    'if (mlObj) {',
    `  var mlFx = ${JSON.stringify(all.map((e) => [e.d, e.w, e.f, e.o]))};`,
    "  var mlCalm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;",
    `  var mlBase = ${poseJs(pose)};`,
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
    '  var mlDraw = function (t) {',
    '    for (var i = 0; i < mlFx.length; i++) {',
    '      var e = mlFx[i], p;',
    '      if (mlCalm) p = e[3] ? (t >= e[1] ? 1 : 0) : 1;',
    '      else p = e[0] > 0 ? Math.max(0, Math.min(1, (t - e[1]) / e[0])) : (t >= e[1] ? 1 : 0);',
    '      mlNow[i] = mlAt(e[2], p);',
    '    }',
    '    mlApply();',
    '  };',
    ...clockLines('ml', objectId, timing.start),
    `  var mlLast = ${r3(Math.max(0, ...all.map((e) => e.w + e.d)))};`,
    '  var mlTick = function () {',
    '    var t;',
    '    if (!mlMine()) return;',
    '    try { t = mlLocal(); mlDraw(t); } catch (e) { return; }',
    '    if (!mlAlive()) return;',
    '    if (!mlFill && t > mlLast + 0.1) return;',
    '    requestAnimationFrame(mlTick);',
    '  };',
    '  mlTick();',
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
export function motionScript(objectId: string, m: MotionPath, delay: number, objStart: number, pose: AuthoredPose): string {
  const f = motionSamples(m);
  const turns = f.some((r) => r[2] !== 0);
  const lines = [
    `${MOTION_MARK}${JSON.stringify(m)}`,
    '// Moves the object along the path above, locked to the seekbar. Needs Storyline 360 build 3.98 or later (JavaScript object API).',
    `var mpObj = typeof object === 'function' ? object('${objectId}') : null;`,
    'if (mpObj) {',
    `  var mpF = ${JSON.stringify(f)}, mpRun = ${r3(motionRunTime(m))}, mpLoop = ${m.loop ? 'true' : 'false'}, mpDelay = ${r3(Math.max(0, delay))};`,
    "  var mpCalm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;",
    `  var mpBase = ${poseJs(pose)};`,
    '  var mpAt = function (p) { var x = p * (mpF.length - 1), i = Math.floor(x), j = Math.min(i + 1, mpF.length - 1), w = x - i, a = mpF[i], b = mpF[j]; return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]; };',
    ...clockLines('mp', objectId, objStart),
    '  var mpTick = function () {',
    '    var t, p;',
    '    if (!mpMine()) return;',
    '    try {',
    '      t = mpLocal() - mpDelay;',
    '      if (mpCalm) p = t >= 0 ? 1 : 0;',
    '      else if (t <= 0 || mpRun <= 0) p = t >= 0 && mpRun <= 0 ? 1 : 0;',
    '      else if (mpLoop) { p = t / mpRun; p = p - Math.floor(p); }',
    '      else p = Math.min(1, t / mpRun);',
    '      var v = mpAt(p);',
    '      mpObj.x = mpBase.x + v[0]; mpObj.y = mpBase.y + v[1];',
    turns ? '      mpObj.rotation = mpBase.r + v[2];' : '',
    '    } catch (e) { return; }',
    '    if (!mpAlive()) return;',
    '    if (!mpFill && !mpLoop && t > mpRun + 0.1) return;',
    '    requestAnimationFrame(mpTick);',
    '  };',
    '  mpTick();',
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
