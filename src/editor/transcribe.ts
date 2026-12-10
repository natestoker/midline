import type { Cue } from '../runtime/captions';

// Captions from speech ("AI captions"): the slide's narration or a video's
// sound is transcribed in the browser with Whisper (transformers.js, ONNX,
// WASM). Like the Kokoro narration voice, the library and the model are NOT
// bundled: they are fetched the first time the author asks for captions and
// cached by the browser. Nothing is uploaded; the published course carries
// only the caption text.

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
const MODEL_ENGLISH = 'Xenova/whisper-base.en';
const MODEL_MANY = 'Xenova/whisper-base';
export const SPEECH_RATE = 16000;

// Languages offered. English uses the English-only model (smaller mistakes
// on English); the rest use the multilingual one.
export const CAPTION_LANGUAGES: { id: string; label: string; whisper?: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Spanish', whisper: 'spanish' },
  { id: 'fr', label: 'French', whisper: 'french' },
  { id: 'de', label: 'German', whisper: 'german' },
  { id: 'pt', label: 'Portuguese', whisper: 'portuguese' },
  { id: 'it', label: 'Italian', whisper: 'italian' },
  { id: 'nl', label: 'Dutch', whisper: 'dutch' },
  { id: 'ja', label: 'Japanese', whisper: 'japanese' },
  { id: 'zh', label: 'Chinese', whisper: 'chinese' }
];

// A piece of recognized speech. `end` is null when the model ran out of
// audio before it closed the segment.
export interface SpeechChunk { start: number; end: number | null; text: string }

// ---- pure helpers (unit tested) ---------------------------------------------

const MAX_CHARS = 84;   // two lines of 42, the usual caption limit
const MAX_SECONDS = 6;
const MIN_SECONDS = 0.8;

// Break a long piece of text into caption-sized pieces, at sentence ends
// first, then at commas, then between words.
export function splitCaptionText(text: string, maxChars = MAX_CHARS): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const out: string[] = [];
  const cut = (s: string, re: RegExp): string[] => s.split(re).map((x) => x.trim()).filter(Boolean);
  const pack = (parts: string[]): string[] => {
    const lines: string[] = [];
    let cur = '';
    for (const p of parts) {
      if (!cur) cur = p;
      else if ((cur + ' ' + p).length <= maxChars) cur += ' ' + p;
      else { lines.push(cur); cur = p; }
    }
    if (cur) lines.push(cur);
    return lines;
  };
  for (const sentence of pack(cut(clean, /(?<=[.!?。！？])\s+/))) {
    if (sentence.length <= maxChars) { out.push(sentence); continue; }
    for (const clause of pack(cut(sentence, /(?<=[,;:])\s+/))) {
      if (clause.length <= maxChars) { out.push(clause); continue; }
      for (const words of pack(clause.split(' '))) {
        // A single "word" longer than a caption (no spaces): hard cut.
        for (let i = 0; i < words.length; i += maxChars) out.push(words.slice(i, i + maxChars));
      }
    }
  }
  return out;
}

// Recognized speech to caption cues: tidy the text, close open segments,
// split long ones (time shared by length), and keep cues in order without
// overlap. `total` is the length of the sound in seconds.
export function chunksToCues(chunks: SpeechChunk[], total?: number): Cue[] {
  const cues: Cue[] = [];
  const sorted = chunks
    .map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }))
    // Whisper writes sounds as [MUSIC], (applause) or a lone note: not speech.
    .filter((c) => c.text && !/^[\[(][^\])]*[\])]$/.test(c.text) && !/^[♪\s]+$/.test(c.text))
    .sort((a, b) => a.start - b.start);
  sorted.forEach((c, i) => {
    const nextStart = sorted[i + 1]?.start;
    let end = c.end ?? nextStart ?? total ?? c.start + Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, c.text.length / 15));
    if (!(end > c.start)) end = c.start + MIN_SECONDS;
    if (total !== undefined) end = Math.min(end, Math.max(total, c.start + 0.1));
    const span = end - c.start;
    const pieces = splitCaptionText(c.text);
    // Long but short enough to read as one caption: split by time as well.
    const parts = pieces.length === 1 && span > MAX_SECONDS * 1.5 ? splitCaptionText(c.text, Math.max(20, Math.ceil(c.text.length / Math.ceil(span / MAX_SECONDS)))) : pieces;
    const chars = parts.reduce((n, p) => n + p.length, 0) || 1;
    let at = c.start;
    for (const p of parts) {
      const len = span * (p.length / chars);
      cues.push({ start: at, end: at + len, text: p });
      at += len;
    }
  });
  // No overlaps, and nothing shorter than a blink.
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1];
    if (next && cues[i].end > next.start) cues[i].end = next.start;
    if (cues[i].end - cues[i].start < 0.2) cues[i].end = Math.min(next?.start ?? Infinity, cues[i].start + MIN_SECONDS);
  }
  return cues.map((c) => ({ start: round3(c.start), end: round3(c.end), text: c.text }));
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function vttTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${h > 0 ? `${pad(h)}:` : ''}${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

export function cuesToVtt(cues: Cue[]): string {
  const live = cues.filter((c) => c.text.trim());
  if (!live.length) return '';
  return `WEBVTT\n\n${live.map((c) => `${vttTime(c.start)} --> ${vttTime(Math.max(c.end, c.start + 0.05))}\n${c.text.trim()}`).join('\n\n')}\n`;
}

// Minimal SRT -> WebVTT: strip the numeric counters, swap the comma in
// timestamps for a dot, and prepend the required signature.
export function srtToVtt(srt: string): string {
  const body = srt
    .replace(/\r+/g, '')
    .replace(/^\s*\d+\s*$/gm, '')                       // sequence numbers
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')   // , -> . in timecodes
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return `WEBVTT\n\n${body}\n`;
}

// Where to cut a long recording into pieces the model can take (it reads at
// most 30 seconds at a time). Each cut lands on the quietest moment in the
// last few seconds of its window, so words are not sliced in half.
// Returns the start sample of each piece.
export function quietSplits(samples: Float32Array, rate: number, windowSeconds = 28, searchSeconds = 5): number[] {
  const win = Math.floor(windowSeconds * rate);
  const search = Math.floor(searchSeconds * rate);
  const frame = Math.max(1, Math.floor(rate * 0.05));
  const starts = [0];
  let at = 0;
  while (samples.length - at > win) {
    const hi = at + win;
    let best = hi;
    let bestEnergy = Infinity;
    for (let f = hi - search; f + frame <= hi; f += frame) {
      let e = 0;
      for (let i = f; i < f + frame; i++) e += samples[i] * samples[i];
      if (e < bestEnergy) { bestEnergy = e; best = f + (frame >> 1); }
    }
    starts.push(best);
    at = best;
  }
  return starts;
}

// ---- browser side -----------------------------------------------------------

export interface TranscribeProgress { stage: 'read' | 'model' | 'listen'; percent: number }

// Test hook and escape hatch: a function set here is used instead of the
// Whisper model (the browser suites set one, so they never download it).
type Recognizer = (samples: Float32Array, opts: { language: string }) => Promise<SpeechChunk[]>;
declare global { interface Window { __midlineRecognizer?: Recognizer } }

// Decode any sound the browser can play (a data URL, or a file on a site
// that allows it) to 16 kHz mono, which is what the model listens to.
export async function decodeSpeech(src: string): Promise<{ samples: Float32Array; seconds: number }> {
  let bytes: ArrayBuffer;
  try {
    bytes = await (await fetch(src)).arrayBuffer();
  } catch {
    throw new Error('The sound could not be read. If it is a link to another site, upload the file instead.');
  }
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(bytes);
  } catch {
    throw new Error('This file has no sound the browser can read.');
  } finally {
    void ctx.close();
  }
  const frames = Math.max(1, Math.ceil(decoded.duration * SPEECH_RATE));
  const off = new OfflineAudioContext(1, frames, SPEECH_RATE);
  const node = off.createBufferSource();
  node.buffer = decoded;
  node.connect(off.destination);
  node.start();
  const out = await off.startRendering();
  return { samples: out.getChannelData(0), seconds: decoded.duration };
}

interface AsrOutput { text: string; chunks?: { timestamp: [number, number | null]; text: string }[] }
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<AsrOutput | AsrOutput[]>;
interface TransformersModule {
  pipeline: (task: string, model: string, opts: Record<string, unknown>) => Promise<Asr>;
}

let modPromise: Promise<TransformersModule> | null = null;
const asrCache = new Map<string, Promise<Asr>>();

function loadAsr(model: string, onProgress?: (percent: number) => void): Promise<Asr> {
  const hit = asrCache.get(model);
  if (hit) return hit;
  if (!modPromise) modPromise = import(/* @vite-ignore */ TRANSFORMERS_CDN) as Promise<TransformersModule>;
  const files = new Map<string, { loaded: number; total: number }>();
  const made = modPromise.then((m) => m.pipeline('automatic-speech-recognition', model, {
    dtype: 'q8',
    progress_callback: (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== 'progress' || !p.file || !p.total) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      let loaded = 0, total = 0;
      for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      onProgress?.(total ? Math.min(99, Math.round((loaded / total) * 100)) : 0);
    }
  }));
  asrCache.set(model, made);
  // A failed download must not poison the next try.
  made.catch(() => { asrCache.delete(model); modPromise = null; });
  return made;
}

const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

// Sound to caption cues. Times are seconds from the start of the sound.
export async function transcribe(src: string, opts: { language?: string; onProgress?: (p: TranscribeProgress) => void } = {}): Promise<Cue[]> {
  const language = opts.language ?? 'en';
  const say = (stage: TranscribeProgress['stage'], percent: number) => opts.onProgress?.({ stage, percent });
  say('read', 0);
  const { samples, seconds } = await decodeSpeech(src);
  let recognize: Recognizer;
  if (typeof window !== 'undefined' && window.__midlineRecognizer) {
    recognize = window.__midlineRecognizer;
  } else {
    say('model', 0);
    const lang = CAPTION_LANGUAGES.find((l) => l.id === language);
    let asr: Asr;
    try {
      asr = await loadAsr(lang?.whisper ? MODEL_MANY : MODEL_ENGLISH, (pct) => say('model', pct));
    } catch {
      throw new Error('The speech model could not be downloaded. Check the connection and try again.');
    }
    recognize = async (piece) => {
      const res = await asr(piece, { return_timestamps: true, ...(lang?.whisper ? { language: lang.whisper, task: 'transcribe' } : {}) });
      const one = Array.isArray(res) ? res[0] : res;
      if (one.chunks?.length) return one.chunks.map((c) => ({ start: c.timestamp[0] ?? 0, end: c.timestamp[1], text: c.text }));
      return one.text.trim() ? [{ start: 0, end: null, text: one.text }] : [];
    };
  }
  const starts = quietSplits(samples, SPEECH_RATE);
  const chunks: SpeechChunk[] = [];
  for (let i = 0; i < starts.length; i++) {
    say('listen', Math.round((i / starts.length) * 100));
    // Recognition blocks the page while it runs; let the progress paint.
    await nextPaint();
    const from = starts[i];
    const to = starts[i + 1] ?? samples.length;
    const base = from / SPEECH_RATE;
    const pieceEnd = to / SPEECH_RATE;
    for (const c of await recognize(samples.subarray(from, to), { language })) {
      chunks.push({ start: Math.min(base + c.start, pieceEnd), end: c.end === null ? pieceEnd : Math.min(base + c.end, pieceEnd), text: c.text });
    }
  }
  say('listen', 100);
  return chunksToCues(chunks, seconds);
}
