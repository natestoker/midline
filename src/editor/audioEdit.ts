// The audio editor's processing: volume, and cleanup of a voice recording
// (silence at the ends, low rumble, the hiss between words, fades). Plain
// math on samples, so it runs the same in a test as in the browser.

export interface AudioEditOptions {
  // 1 = as recorded. Above 1 is louder; the loudest parts are held at full
  // level, never wrapped.
  gain: number;
  trimStart: boolean;
  trimEnd: boolean;
  rumble: boolean;   // cut below 90 Hz
  quiet: boolean;    // turn the background down between words
  fadeIn: number;    // seconds
  fadeOut: number;   // seconds
}

export const NO_EDIT: AudioEditOptions = { gain: 1, trimStart: false, trimEnd: false, rumble: false, quiet: false, fadeIn: 0, fadeOut: 0 };

export interface AudioEditResult {
  samples: Float32Array;
  // Seconds cut from each end.
  cutStart: number;
  cutEnd: number;
  peakBefore: number;
  peakAfter: number;
  // Some samples wanted to go past full level and were held there.
  limited: boolean;
}

export function peakOf(samples: Float32Array): number {
  let p = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > p) p = a; }
  return p;
}

// The gain that brings the loudest moment to just under full level (-1 dB).
export const FULL_LEVEL = 0.89;
export function loudestGain(samples: Float32Array): number {
  const p = peakOf(samples);
  return p > 0.0005 ? FULL_LEVEL / p : 1;
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);

// Loudness of each 20 ms slice.
function frames(samples: Float32Array, rate: number): { size: number; rms: Float32Array } {
  const size = Math.max(1, Math.round(rate * 0.02));
  const n = Math.ceil(samples.length / size);
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    const end = Math.min(samples.length, (f + 1) * size);
    for (let i = f * size; i < end; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / Math.max(1, end - f * size));
  }
  return { size, rms };
}

// How loud the room is when nobody speaks: the level a tenth of the slices
// are quieter than.
export function noiseFloor(samples: Float32Array, rate: number): number {
  const { rms } = frames(samples, rate);
  if (!rms.length) return 0;
  const sorted = Float32Array.from(rms).sort();
  return sorted[Math.floor(sorted.length * 0.1)];
}

// Where the sound starts and stops. Keeps a little room (0.12 s) at each
// end so a word is not clipped. Returns sample positions.
export function soundBounds(samples: Float32Array, rate: number): { start: number; end: number } {
  const { size, rms } = frames(samples, rate);
  const floor = noiseFloor(samples, rate);
  // Sound is anything well above the room, and above -50 dB whatever the room.
  const level = Math.max(floor * 3, dbToGain(-50));
  let first = 0;
  while (first < rms.length && rms[first] < level) first++;
  if (first === rms.length) return { start: 0, end: samples.length };
  let last = rms.length - 1;
  while (last > first && rms[last] < level) last--;
  const pad = Math.round(rate * 0.12);
  return { start: Math.max(0, first * size - pad), end: Math.min(samples.length, (last + 1) * size + pad) };
}

// A second-order high-pass filter (the usual "RBJ" form), run twice.
export function cutRumble(samples: Float32Array, rate: number, hz = 90): Float32Array {
  const w = 2 * Math.PI * hz / rate;
  const cos = Math.cos(w), alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0, b1 = -(1 + cos) / a0, b2 = b0;
  const a1 = -2 * cos / a0, a2 = (1 - alpha) / a0;
  let out = samples;
  for (let pass = 0; pass < 2; pass++) {
    const src = out;
    out = new Float32Array(src.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++) {
      const x = src[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[i] = y;
    }
  }
  return out;
}

// Turns the gaps between words down by 14 dB. The level follows the voice:
// it opens fast (5 ms) so a word's start is kept, and closes slowly
// (150 ms) so a word's tail is not cut.
export function quietBackground(samples: Float32Array, rate: number): Float32Array {
  const floor = noiseFloor(samples, rate);
  const open = Math.max(floor * 2.5, dbToGain(-55));
  const down = dbToGain(-14);
  const attack = Math.exp(-1 / (rate * 0.005)), release = Math.exp(-1 / (rate * 0.15));
  const out = new Float32Array(samples.length);
  // Look a little ahead so the gate is open before the word arrives.
  const ahead = Math.round(rate * 0.01);
  let env = 0, g = down;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[Math.min(samples.length - 1, i + ahead)]);
    env = a > env ? a : env * release;
    const want = env > open ? 1 : down;
    g = want > g ? want + (g - want) * attack : want + (g - want) * release;
    out[i] = samples[i] * g;
  }
  return out;
}

export function processAudio(input: Float32Array, rate: number, o: AudioEditOptions): AudioEditResult {
  const peakBefore = peakOf(input);
  let s = input;
  if (o.rumble) s = cutRumble(s, rate);
  if (o.quiet) s = quietBackground(s, rate);
  let cutStart = 0, cutEnd = 0;
  if (o.trimStart || o.trimEnd) {
    const b = soundBounds(s, rate);
    const start = o.trimStart ? b.start : 0;
    const end = o.trimEnd ? b.end : s.length;
    cutStart = start / rate;
    cutEnd = (s.length - end) / rate;
    s = s.slice(start, end);
  } else if (s === input) s = input.slice();
  let limited = false;
  const gain = Math.max(0, o.gain);
  const fi = Math.min(s.length, Math.round(Math.max(0, o.fadeIn) * rate));
  const fo = Math.min(s.length, Math.round(Math.max(0, o.fadeOut) * rate));
  for (let i = 0; i < s.length; i++) {
    let v = s[i] * gain;
    if (i < fi) v *= i / fi;
    if (i >= s.length - fo) v *= (s.length - 1 - i) / fo;
    if (v > 1) { v = 1; limited = true; } else if (v < -1) { v = -1; limited = true; }
    s[i] = v;
  }
  return { samples: s, cutStart, cutEnd, peakBefore, peakAfter: peakOf(s), limited };
}

// The tallest sample in each of `buckets` slices, for drawing.
export function outline(samples: Float32Array, buckets: number): number[] {
  const out: number[] = [];
  const step = samples.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let p = 0;
    const end = Math.min(samples.length, Math.floor((b + 1) * step));
    for (let i = Math.floor(b * step); i < end; i++) { const a = Math.abs(samples[i]); if (a > p) p = a; }
    out.push(p);
  }
  return out;
}

export function isEdit(o: AudioEditOptions): boolean {
  return Math.abs(o.gain - 1) > 0.004 || o.trimStart || o.trimEnd || o.rumble || o.quiet || o.fadeIn > 0 || o.fadeOut > 0;
}
