import type { Project, Scene, Slide } from '../schema/types';
import { createSlide, uid } from '../schema/factory';

// Scenes are runs of consecutive slides. A slide's sceneId names its scene;
// a slide without one (or naming a scene that no longer exists) stays in
// the scene of the slide before it, and the first slides fall in the first
// scene. Lightbox slides belong to scenes like any other slide.

export interface SceneGroup { scene: Scene | null; slides: Slide[] }

export function sceneGroups(project: Project, slides: Slide[] = project.slides): SceneGroup[] {
  const scenes = project.scenes ?? [];
  if (!scenes.length) return [{ scene: null, slides: slides.filter((s) => !s.master) }];
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const out: SceneGroup[] = [];
  let cur: Scene = scenes[0];
  for (const slide of project.slides) {
    // Slide masters are not part of the course's flow or of any scene.
    if (slide.master) continue;
    const own = slide.sceneId ? byId.get(slide.sceneId) : undefined;
    if (own) cur = own;
    if (!slides.includes(slide)) continue;
    const last = out[out.length - 1];
    if (last && last.scene === cur) last.slides.push(slide);
    else out.push({ scene: cur, slides: [slide] });
  }
  return out;
}

// The scene a slide is in, or null when the course has no scenes.
export function sceneOf(project: Project, slideId: string): Scene | null {
  for (const g of sceneGroups(project)) if (g.slides.some((s) => s.id === slideId)) return g.scene;
  return null;
}

// Put every slide's scene on it explicitly (after a reorder, every slide
// keeps the scene it showed in before).
export function pinScenes(project: Project): void {
  if (!project.scenes?.length) return;
  for (const g of sceneGroups(project)) for (const s of g.slides) s.sceneId = g.scene!.id;
}

// slide id to scene, built once for lists that group many slides.
export function sceneMap(project: Project): Map<string, Scene> {
  const out = new Map<string, Scene>();
  for (const g of sceneGroups(project)) if (g.scene) for (const s of g.slides) out.set(s.id, g.scene);
  return out;
}

// Consecutive runs of items that share a scene, in the order given (a
// player's slide order can differ from the project's when banks draw).
export function groupByScene<T>(project: Project, items: T[], idOf: (item: T) => string): { scene: Scene | null; items: T[] }[] {
  const map = sceneMap(project);
  const out: { scene: Scene | null; items: T[] }[] = [];
  for (const it of items) {
    const sc = map.get(idOf(it)) ?? null;
    const last = out[out.length - 1];
    if (last && last.scene === sc) last.items.push(it);
    else out.push({ scene: sc, items: [it] });
  }
  return out;
}

function nextSceneName(project: Project): string {
  const taken = new Set((project.scenes ?? []).map((s) => s.name));
  let n = (project.scenes?.length ?? 0) + 1;
  while (taken.has(`Scene ${n}`)) n++;
  return `Scene ${n}`;
}

// New scene, as Storyline does it from the slide list. With no scenes yet,
// every slide goes in Scene 1 and the new scene starts at the chosen slide
// (unless that is the first slide, which leaves one scene). Otherwise the
// chosen slide and the rest of its scene move to the new scene; when the
// chosen slide already starts its scene, a new blank slide is added after
// that scene to start the new one. Returns the new scene's first slide id.
export function addScene(project: Project, atSlideId: string | null): string | null {
  const at = project.slides.findIndex((s) => s.id === atSlideId);
  if (!project.scenes?.length) {
    const first: Scene = { id: uid('scene'), name: 'Scene 1' };
    project.scenes = [first];
    for (const s of project.slides) s.sceneId = first.id;
    if (at <= 0) return project.slides[0]?.id ?? null;
    const second: Scene = { id: uid('scene'), name: 'Scene 2' };
    project.scenes.push(second);
    for (const s of project.slides.slice(at)) s.sceneId = second.id;
    return project.slides[at].id;
  }
  pinScenes(project);
  const scene: Scene = { id: uid('scene'), name: nextSceneName(project) };
  const groups = sceneGroups(project);
  const group = groups.find((g) => g.slides.some((s) => s.id === atSlideId)) ?? groups[groups.length - 1];
  const pos = group.slides.findIndex((s) => s.id === atSlideId);
  const sceneIdx = project.scenes.findIndex((s) => s.id === group.scene!.id);
  project.scenes.splice(sceneIdx + 1, 0, scene);
  if (pos > 0) {
    for (const s of group.slides.slice(pos)) s.sceneId = scene.id;
    return group.slides[pos].id;
  }
  const slide = createSlide(`Slide ${project.slides.length + 1}`);
  slide.sceneId = scene.id;
  const lastIdx = project.slides.indexOf(group.slides[group.slides.length - 1]);
  project.slides.splice(lastIdx + 1, 0, slide);
  return slide.id;
}

// Remove a scene but keep its slides: they join the scene before it (or the
// one after, for the first scene). Removing the last scene leaves a course
// with no scenes.
export function removeScene(project: Project, sceneId: string): void {
  const scenes = project.scenes ?? [];
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return;
  pinScenes(project);
  const into = scenes[idx - 1] ?? scenes[idx + 1];
  for (const s of project.slides) if (s.sceneId === sceneId) s.sceneId = into?.id;
  scenes.splice(idx, 1);
  if (!scenes.length) {
    delete project.scenes;
    for (const s of project.slides) delete s.sceneId;
  }
}

// After a slide moves in the list it joins the scene of the slide now
// before it (or after it, at the top), so scenes stay consecutive runs.
export function adoptNeighbourScene(project: Project, slideId: string): void {
  if (!project.scenes?.length) return;
  const i = project.slides.findIndex((s) => s.id === slideId);
  if (i < 0) return;
  const neighbour = project.slides[i - 1] ?? project.slides[i + 1];
  if (neighbour) project.slides[i].sceneId = neighbour.sceneId;
}

// Drop scenes no slide is in any more (after a drag or a delete).
export function pruneScenes(project: Project): void {
  if (!project.scenes?.length) return;
  pinScenes(project);
  const used = new Set(project.slides.map((s) => s.sceneId));
  project.scenes = project.scenes.filter((s) => used.has(s.id));
  if (!project.scenes.length) delete project.scenes;
}
