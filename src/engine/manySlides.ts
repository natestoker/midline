import type { Project, Slide } from '../schema/types';
import { realSlides } from './masters';
import { addScene, pinScenes, pruneScenes } from './scenes';
import { uid } from '../schema/factory';

// Changes to several slides at once. Each takes the project draft of one
// mutate(), so it is one undo step however many slides are in it.

const placeRun = (project: Project, others: Slide[], run: Slide[], at: number) => {
  const masters = project.slides.filter((s) => s.master);
  // The run joins the scene of the slide now before it, or after it at the top.
  const scene = (others[at - 1] ?? others[at])?.sceneId;
  if (project.scenes?.length && scene) for (const s of run) s.sceneId = scene;
  project.slides = [...others.slice(0, at), ...run, ...others.slice(at), ...masters];
};

// Puts the slides together, in course order, so that the first one is number
// `at` (from 0) among the slides that stay.
export function moveSlidesTo(project: Project, ids: string[], at: number): void {
  const want = new Set(ids);
  const real = realSlides(project);
  const run = real.filter((s) => want.has(s.id));
  const others = real.filter((s) => !want.has(s.id));
  if (!run.length || !others.length) return;
  pinScenes(project);
  placeRun(project, others, run, Math.max(0, Math.min(others.length, at)));
}

// One place up or down as a block. Slides picked here and there come
// together first.
export function stepSlides(project: Project, ids: string[], dir: -1 | 1): void {
  const want = new Set(ids);
  const real = realSlides(project);
  const at = real.map((s, i) => (want.has(s.id) ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return;
  const together = at[at.length - 1] - at[0] === at.length - 1;
  const others = real.filter((s) => !want.has(s.id));
  const before = others.filter((s) => real.indexOf(s) < (dir < 0 ? at[0] : at[at.length - 1])).length;
  const to = before + (together ? dir : 0);
  if (to < 0 || to > others.length) return;
  moveSlidesTo(project, ids, to);
  pruneScenes(project);
}

// The slides, one after another, right after the last slide of `sceneId` that
// is not one of them (or where the first of them was, when none is left).
function gather(project: Project, ids: string[], sceneId: string | undefined, into: string): void {
  const want = new Set(ids);
  const real = realSlides(project);
  const run = real.filter((s) => want.has(s.id));
  const others = real.filter((s) => !want.has(s.id));
  let at = others.filter((s) => s.sceneId === sceneId).length
    ? others.reduce((n, s, i) => (s.sceneId === sceneId ? i + 1 : n), 0)
    : others.filter((s) => real.indexOf(s) < real.indexOf(run[0])).length;
  // Never in the middle of another scene.
  while (at > 0 && at < others.length && others[at - 1].sceneId === others[at].sceneId) at++;
  for (const s of run) s.sceneId = into;
  project.slides = [...others.slice(0, at), ...run, ...others.slice(at), ...project.slides.filter((s) => s.master)];
  pruneScenes(project);
}

// To the end of a scene, in course order.
export function slidesToScene(project: Project, ids: string[], sceneId: string): void {
  if (!project.scenes?.some((s) => s.id === sceneId)) return;
  pinScenes(project);
  gather(project, ids, sceneId, sceneId);
}

// A new scene of just these slides, after the scene the first of them was in.
// In a course with no scenes the other slides become Scene 1.
export function sceneOfSlides(project: Project, ids: string[]): void {
  if (!project.scenes?.length) addScene(project, null);
  pinScenes(project);
  const scenes = project.scenes!;
  const own = realSlides(project).find((s) => ids.includes(s.id))?.sceneId;
  let n = scenes.length + 1;
  while (scenes.some((s) => s.name === `Scene ${n}`)) n++;
  const id = uid('scene');
  scenes.splice(scenes.findIndex((s) => s.id === own) + 1, 0, { id, name: `Scene ${n}` });
  gather(project, ids, own, id);
}

// Copies made together point at each other, not back at the originals.
export function relink(slide: Slide, copies: Map<string, string>): Slide {
  const walk = (v: unknown): unknown => {
    // An id on its own, or in a link inside text. Pictures are left alone.
    if (typeof v === 'string') {
      if (copies.has(v)) return copies.get(v)!;
      if (v.startsWith('data:') || !v.includes('slide:')) return v;
      return [...copies].reduce((t, [from, to]) => t.split(from).join(to), v);
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { ...(walk(slide) as Slide), id: slide.id };
}

// The value a setting has on every slide, or undefined when they differ.
export function shared<T>(slides: Slide[], read: (s: Slide) => T): { same: boolean; value: T } {
  const value = read(slides[0]);
  const key = JSON.stringify(value ?? null);
  return { same: slides.every((s) => JSON.stringify(read(s) ?? null) === key), value };
}
