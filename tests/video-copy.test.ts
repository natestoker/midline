// Publish to video: the copy of the course that plays by itself.
import { videoCopy, videoFilename, videoSeconds, videoSlides } from '../src/publish/videoCopy';
import { createDemoProject } from '../src/schema/factory';
import type { Project, Slide } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const slide = (id: string, more: Partial<Slide> = {}): Slide => ({ id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}_b`, name: 'Base layer', visibleByDefault: true, blocks: [] }], ...more } as Slide);
const p: Project = { ...createDemoProject(), title: 'Fire Safety: Level 1!' };
p.slides = [
  slide('a'),
  slide('b', { timeline: { duration: 8, autoAdvance: false, narrationSrc: 'data:audio/mpeg;base64,AA' } }),
  slide('pop', { lightbox: true }),
  slide('c', { timeline: { duration: 0, autoAdvance: false } }),
  slide('m', { master: true })
];
const before = JSON.stringify(p);
const copy = videoCopy(p, { seconds: 4 });
eq('the course itself is not changed', JSON.stringify(p), before);
eq('lightbox slides are left out; masters stay for the slides that use them', copy.slides.map((s) => s.id), ['a', 'b', 'c', 'm']);
eq('a slide with no timeline gets one of the chosen length that moves on', copy.slides[0].timeline, { duration: 4, autoAdvance: true });
eq('a slide with a timeline keeps its length and narration, and moves on', [copy.slides[1].timeline?.duration, copy.slides[1].timeline?.autoAdvance, copy.slides[1].timeline?.narrationSrc], [8, true, 'data:audio/mpeg;base64,AA']);
eq('a timeline of no length takes the chosen one', copy.slides[2].timeline?.duration, 4);
eq('a master gets no timeline', copy.slides[3].timeline, undefined);
eq('the slides a video shows', videoSlides(p).map((s) => s.id), ['a', 'b', 'c']);
eq('the length adds up, and narrated slides are counted', videoSeconds(p, { seconds: 4 }), { seconds: 16, slides: 3, narrated: 1 });
eq('a silly length falls back or is held in range', [videoCopy(p, { seconds: -3 }).slides[0].timeline?.duration, videoCopy(p, { seconds: 9999 }).slides[0].timeline?.duration, videoCopy(p).slides[0].timeline?.duration], [5, 120, 5]);
eq('file names', [videoFilename(p, 'video/webm'), videoFilename(p, 'video/mp4'), videoFilename({ ...p, title: '' }, 'video/webm')], ['fire-safety-level-1.webm', 'fire-safety-level-1.mp4', 'course.webm']);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
