// The audio editor's processing: volume and cleanup.
import { cutRumble, dbToGain, isEdit, loudestGain, noiseFloor, outline, peakOf, processAudio, quietBackground, soundBounds, FULL_LEVEL, NO_EDIT } from '../src/editor/audioEdit';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

const RATE = 16000;
const tone = (hz: number, seconds: number, amp: number) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / RATE));
// A steady hiss that is the same on every run.
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
const hiss = (seconds: number, amp: number) => Float32Array.from({ length: Math.round(RATE * seconds) }, () => amp * rand());
const join = (...parts: Float32Array[]) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const mix = (a: Float32Array, b: Float32Array) => a.map((v, i) => v + (b[i] ?? 0));
const rms = (s: Float32Array, from = 0, to = s.length) => { let sum = 0; for (let i = from; i < to; i++) sum += s[i] * s[i]; return Math.sqrt(sum / Math.max(1, to - from)); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

// A recording: 1 s of room hiss, 2 s of voice over the hiss, 1.5 s of hiss.
const voice = join(hiss(1, 0.004), mix(tone(220, 2, 0.4), hiss(2, 0.004)), hiss(1.5, 0.004));

// ---- volume ------------------------------------------------------------------
yes('the peak is read', near(peakOf(tone(220, 0.5, 0.4)), 0.4, 0.001));
yes('the loudest gain brings the peak to just under full level', near(peakOf(tone(220, 0.5, 0.2)) * loudestGain(tone(220, 0.5, 0.2)), FULL_LEVEL, 0.001));
eq('silence has no loudest gain to give', loudestGain(new Float32Array(100)), 1);
const half = processAudio(tone(220, 0.5, 0.4), RATE, { ...NO_EDIT, gain: 0.5 });
yes('half volume halves the level', near(half.peakAfter, 0.2, 0.001) && !half.limited, half.peakAfter);
const loud = processAudio(tone(220, 0.5, 0.4), RATE, { ...NO_EDIT, gain: 4 });
eq('too much volume is held at full level and says so', [loud.peakAfter, loud.limited, loud.samples.every((v) => v >= -1 && v <= 1)], [1, true, true]);
const src = tone(220, 0.5, 0.4);
processAudio(src, RATE, { ...NO_EDIT, gain: 0.1 });
yes('the recording handed in is not changed', near(peakOf(src), 0.4, 0.001));
eq('no change is not an edit, and any setting is', [isEdit(NO_EDIT), isEdit({ ...NO_EDIT, gain: 1.2 }), isEdit({ ...NO_EDIT, quiet: true }), isEdit({ ...NO_EDIT, fadeOut: 0.5 })], [false, true, true, true]);

// ---- silence at the ends -----------------------------------------------------
yes('the room level is the hiss, not the voice', noiseFloor(voice, RATE) < 0.01, noiseFloor(voice, RATE));
const b = soundBounds(voice, RATE);
yes('sound is found from just before the voice to just after it', near(b.start / RATE, 0.88, 0.06) && near(b.end / RATE, 3.12, 0.06), [b.start / RATE, b.end / RATE]);
const trimmed = processAudio(voice, RATE, { ...NO_EDIT, trimStart: true, trimEnd: true });
yes('trimming both ends reports what was cut', near(trimmed.cutStart, 0.88, 0.06) && near(trimmed.cutEnd, 1.38, 0.06), [trimmed.cutStart, trimmed.cutEnd]);
yes('and the recording is that much shorter', near(trimmed.samples.length / RATE, 4.5 - trimmed.cutStart - trimmed.cutEnd, 0.001));
const endOnly = processAudio(voice, RATE, { ...NO_EDIT, trimEnd: true });
eq('trimming only the end leaves the start alone', [endOnly.cutStart, endOnly.cutEnd > 1], [0, true]);
const quietAll = soundBounds(hiss(1, 0.0005), RATE);
eq('a recording with no sound in it is not trimmed to nothing', [quietAll.start, quietAll.end], [0, RATE]);

// ---- rumble ------------------------------------------------------------------
const low = cutRumble(tone(40, 1, 0.5), RATE);
const mid = cutRumble(tone(300, 1, 0.5), RATE);
yes('a 40 Hz hum is cut by more than 20 dB', rms(low, RATE / 2) < rms(tone(40, 1, 0.5), RATE / 2) * dbToGain(-20), rms(low, RATE / 2));
yes('a 300 Hz voice tone is left within 1 dB', rms(mid, RATE / 2) > rms(tone(300, 1, 0.5), RATE / 2) * dbToGain(-1), rms(mid, RATE / 2));

// ---- the background between words ------------------------------------------------
const gated = quietBackground(voice, RATE);
yes('the hiss before the voice is turned down by about 14 dB', near(20 * Math.log10(rms(gated, RATE * 0.2, RATE * 0.8) / rms(voice, RATE * 0.2, RATE * 0.8)), -14, 2));
yes('the voice itself is untouched', near(rms(gated, RATE * 1.5, RATE * 2.5) / rms(voice, RATE * 1.5, RATE * 2.5), 1, 0.02));
yes('the first moment of the voice is not cut', rms(gated, RATE * 1.0, RATE * 1.02) > rms(voice, RATE * 1.0, RATE * 1.02) * 0.7);

// ---- fades and the outline ---------------------------------------------------
const faded = processAudio(tone(220, 2, 0.5), RATE, { ...NO_EDIT, fadeIn: 0.5, fadeOut: 0.5 });
yes('a fade in starts from nothing and a fade out ends at nothing', Math.abs(faded.samples[0]) < 0.001 && Math.abs(faded.samples[faded.samples.length - 1]) < 0.001 && rms(faded.samples, 0, RATE * 0.1) < 0.05 && near(rms(faded.samples, RATE * 0.8, RATE * 1.2), 0.5 * Math.SQRT1_2, 0.01));
eq('the outline has one height per slice', [outline(voice, 50).length, outline(voice, 50)[25] > 0.3, outline(voice, 50)[2] < 0.01], [50, true, true]);

// ---- everything at once ------------------------------------------------------
const all = processAudio(voice, RATE, { gain: loudestGain(voice), trimStart: true, trimEnd: true, rumble: true, quiet: true, fadeIn: 0.05, fadeOut: 0.05 });
yes('cleanup and volume together give a tight, full-level recording', near(all.peakAfter, FULL_LEVEL, 0.05) && all.samples.length < voice.length * 0.6 && !Number.isNaN(all.samples[1000]), [all.peakAfter, all.samples.length]);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
