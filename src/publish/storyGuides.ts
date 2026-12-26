// Storyline's drawing guides: one set for the whole course, kept in story.xml
// as distances from the middle of the slide. Midline keeps guides per slide.
import type { GuideLine, Slide } from '../schema/types';

type Line = Pick<GuideLine, 'axis' | 'pos'>;
const LIST = /<guideLst>[\s\S]*?<\/guideLst>|<guideLst ?\/>/;
const same = (a: Line, b: Line) => a.axis === b.axis && a.pos === b.pos;

export function readGuides(story: string, w: number, h: number): GuideLine[] {
  const list = LIST.exec(story)?.[0] ?? '';
  const side = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(list)?.[1] ?? '';
  const read = (tag: string, axis: 'h' | 'v', size: number): Line[] =>
    [...side(tag).matchAll(/<guide\b[^>]*?\bpos="(-?[\d.]+)"/g)].map((m) => ({ axis, pos: Math.round(size / 2 + Number(m[1])) }));
  const lines = [...read('vert', 'v', w), ...read('horz', 'h', h)];
  // Fixed ids, since ids drawn from the import's seed would move all the others.
  return lines.filter((l, i) => lines.findIndex((o) => same(o, l)) === i).map((l, i) => ({ id: `gd_story_${i + 1}`, ...l }));
}

// What the course's one set should be: a guide goes in once every slide has it,
// and one the file already has stays until no slide has it.
export function courseGuides(slides: Slide[], before: Line[]): Line[] {
  const on = slides.map((s) => s.guides ?? []);
  if (!on.length) return before;
  const kept = before.filter((b) => on.some((list) => list.some((g) => same(g, b))));
  const shared = on[0].filter((g, i) => on.every((list) => list.some((o) => same(o, g))) && on[0].findIndex((o) => same(o, g)) === i);
  return [...kept, ...shared.filter((g) => !kept.some((k) => same(k, g)))].map(({ axis, pos }) => ({ axis, pos }));
}

export function writeGuides(story: string, guides: Line[], w: number, h: number): string {
  const side = (tag: string, axis: 'h' | 'v', size: number) => {
    const all = guides.filter((g) => g.axis === axis).map((g) => `<guide pos="${Math.round(g.pos - size / 2)}" />`).join('');
    return all ? `<${tag}>${all}</${tag}>` : `<${tag} />`;
  };
  const list = `<guideLst>${side('vert', 'v', w)}${side('horz', 'h', h)}</guideLst>`;
  // It sits right after the menu; the file Midline starts from has none.
  return LIST.test(story) ? story.replace(LIST, () => list) : story.replace('</toc>', () => `</toc>${list}`);
}

// Save-over: `read` is what came in with the file. Absent = the course was
// opened before Midline read guides, so the file's own stay as they are.
export function updateGuides(story: string, slides: Slide[], read: Line[] | undefined): string {
  if (!read || !slides.length) return story;
  const now = courseGuides(slides, read);
  if (now.length === read.length && now.every((g) => read.some((r) => same(r, g)))) return story;
  return writeGuides(story, now, slides[0].width, slides[0].height);
}
