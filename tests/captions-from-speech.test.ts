// Captions from speech: turning what the recognizer hears into caption
// cues, and cutting long recordings at quiet moments.
import { chunksToCues, cuesToVtt, quietSplits, splitCaptionText, srtToVtt, vttTime } from '../src/editor/transcribe';
import { slideCaptionSources } from '../src/editor/CaptionsSection';
import { parseVtt } from '../src/runtime/captions';
import { runChecks } from '../src/publish/checks';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

// ---- text splitting ----
eq('short text stays whole', splitCaptionText('  Welcome to   the course. '), ['Welcome to the course.']);
const long = 'Phishing emails try to rush you. They ask for a password, a payment or a click, and they often look like they come from someone you know. Slow down and check the sender.';
const parts = splitCaptionText(long);
eq('long text is cut at sentence ends first', parts, ['Phishing emails try to rush you.', 'They ask for a password, a payment or a click,', 'and they often look like they come from someone you know.', 'Slow down and check the sender.']);
eq('no piece is over 84 characters', parts.every((p) => p.length <= 84), true);
eq('a run with no punctuation is cut between words', splitCaptionText('word '.repeat(40).trim()).every((p) => p.length <= 84 && !p.startsWith(' ') && !/wor$|wo$|^ord/.test(p)), true);
eq('nothing is lost', splitCaptionText(long).join(' '), long);

// ---- cues ----
let cues = chunksToCues([
  { start: 0, end: 2.5, text: ' Welcome to the course.' },
  { start: 2.5, end: 12.5, text: ` ${long}` },
  { start: 13, end: null, text: ' Thanks for listening.' }
], 15);
eq('segments become cues in order, long ones split with time shared by length', [cues.length, cues[0], cues[1].start, cues[4].end, cues[5]], [6, { start: 0, end: 2.5, text: 'Welcome to the course.' }, 2.5, 12.5, { start: 13, end: 15, text: 'Thanks for listening.' }]);
eq('cues never overlap and each has some length', cues.every((c, i) => c.end > c.start && (i === 0 || c.start >= cues[i - 1].end)), true);
eq('sounds the model writes in brackets are left out', chunksToCues([{ start: 0, end: 2, text: '[MUSIC]' }, { start: 2, end: 4, text: '(applause)' }, { start: 4, end: 6, text: 'Hello.' }, { start: 6, end: 7, text: ' ♪ ' }]).map((c) => c.text), ['Hello.']);
eq('an open segment ends where the next starts', chunksToCues([{ start: 1, end: null, text: 'One.' }, { start: 3, end: 4, text: 'Two.' }])[0], { start: 1, end: 3, text: 'One.' });
eq('overlapping segments are trimmed', chunksToCues([{ start: 0, end: 5, text: 'One.' }, { start: 4, end: 6, text: 'Two.' }]).map((c) => [c.start, c.end]), [[0, 4], [4, 6]]);
eq('a long slow segment is split by time too', chunksToCues([{ start: 0, end: 20, text: 'This sentence is spoken very slowly over twenty seconds' }]).length >= 2, true);
eq('no speech, no cues', chunksToCues([]), []);

// ---- WebVTT ----
eq('times are written the WebVTT way', [vttTime(0), vttTime(3.25), vttTime(75.5), vttTime(3723.004)], ['00:00.000', '00:03.250', '01:15.500', '01:02:03.004']);
const vtt = cuesToVtt(cues);
eq('the file the player reads gives the same cues back', parseVtt(vtt), cues);
eq('no cues, no file', cuesToVtt([]), '');
eq('an .srt file is read', parseVtt(srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\nHello there\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye\r\n')), [{ start: 1, end: 2.5, text: 'Hello there' }, { start: 3, end: 4, text: 'Bye' }]);

// ---- cutting long recordings ----
const rate = 1000;
const sound = new Float32Array(70 * rate).fill(0.5);
for (let i = 25.2 * rate; i < 25.4 * rate; i++) sound[i] = 0;   // a pause at 25.3 s
for (let i = 51 * rate; i < 51.3 * rate; i++) sound[i] = 0;     // and at 51.15 s
const starts = quietSplits(sound, rate).map((s) => Math.round((s / rate) * 10) / 10);
eq('a 70 second recording is cut in the pauses', [starts.length, starts[0], Math.abs(starts[1] - 25.3) < 0.15, Math.abs(starts[2] - 51.15) < 0.2], [3, 0, true, true]);
eq('every piece fits the model (30 seconds)', quietSplits(sound, rate).every((s, i, a) => ((a[i + 1] ?? sound.length) - s) / rate <= 30), true);
eq('a short recording is one piece', quietSplits(new Float32Array(10 * rate), rate), [0]);

// ---- which sounds a slide's captions come from ----
const audio = (id: string, start: number | null, extra: any = {}) => ({ id, type: 'audio', name: id, x: 0, y: 0, w: 100, h: 40, ...(start === null ? {} : { timing: { start, end: start + 5 } }), props: { src: `data:audio/mp3;base64,${id}`, controls: false, autoplay: true, ...extra } });
const slide = (over: any = {}): any => ({ id: 's1', name: 'One', width: 960, height: 540, triggers: [], timeline: { duration: 20, autoAdvance: false }, layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [] }], ...over });
eq('narration and timed audio, each at its start', slideCaptionSources(slide({ timeline: { duration: 20, autoAdvance: false, narrationSrc: 'data:audio/mp3;base64,n' }, layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [audio('a', 6), audio('b', null)] }] })).map((s) => [s.src.slice(-1), s.offset]), [['n', 0], ['a', 6]]);
eq('a slide with no sound has none', slideCaptionSources(slide()), []);

// ---- the publish check ----
const project = (s: any): any => ({ id: 'p', title: 'T', variables: [], slides: [s] });
const flagged = (s: any) => runChecks(project(s), 'web').some((c) => /narrated slide has no captions/.test(c.title));
eq('narration with no captions is flagged', flagged(slide({ timeline: { duration: 20, autoAdvance: false, narrationSrc: 'data:audio/mp3;base64,n' } })), true);
eq('a hidden narration track with no captions is flagged', flagged(slide({ layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [audio('a', 0, { hideInPlayer: true })] }] })), true);
eq('with captions it is not', flagged(slide({ timeline: { duration: 20, autoAdvance: false, narrationSrc: 'data:audio/mp3;base64,n', captionsVtt: vtt } })), false);
eq('a visible sound effect is not counted as narration', flagged(slide({ layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [audio('a', 0)] }] })), false);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
