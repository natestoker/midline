import type { Slide } from '../schema/types';
import { pickedSlides, useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { realSlides } from '../engine/masters';
import { moveSlidesTo, sceneOfSlides, slidesToScene, stepSlides } from '../engine/manySlides';
import { baked, courseLook, lookById, lookFonts, lookTheme, restyle, themeOfSlide } from '../shared/slideLooks';
import { applyMotion } from '../shared/slideMotion';
import { textMeasurer } from './measureText';

// Commands on the slides picked together (or the open one), for the slide
// list, Story view, the Inspect panel and the command search.

const store = () => useProjectStore.getState();
export const countText = (n: number) => `${n} ${n === 1 ? 'slide' : 'slides'}`;
const said = (message: string) => useUiStore.getState().setToast({ message, action: { label: 'Undo', run: () => store().undo() } });

// A click with Ctrl (or Cmd) adds or takes one slide, Shift picks everything
// from the open slide to this one. Says whether the click was one of those.
export function pickSlide(slide: Slide, keys: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean {
  if (slide.master || !(keys.shiftKey || keys.ctrlKey || keys.metaKey)) return false;
  const st = store();
  const real = realSlides(st.project);
  const open = real.find((s) => s.id === st.selection.slideId);
  if (!open) return false;
  const now = pickedSlides(st).map((s) => s.id);
  if (keys.shiftKey) {
    const [a, b] = [real.indexOf(open), real.findIndex((s) => s.id === slide.id)];
    setPicked(real.slice(Math.min(a, b), Math.max(a, b) + 1).map((s) => s.id), open);
  } else if (!now.includes(slide.id)) setPicked([...now, slide.id], open);
  else if (now.length > 1) {
    const left = now.filter((id) => id !== slide.id);
    setPicked(left, slide.id === open.id ? real.find((s) => s.id === left[0])! : open);
  }
  return true;
}

export function setPicked(ids: string[], open: Slide): void {
  const st = store();
  const same = open.id === st.selection.slideId;
  st.select({ slideId: open.id, ...(same ? {} : { layerId: open.layers[0].id }), blockId: null, blockIds: [], slideIds: ids.length > 1 ? ids : undefined });
}
export function pickAllSlides(): void {
  const st = store();
  const real = realSlides(st.project);
  setPicked(real.map((s) => s.id), real.find((s) => s.id === st.selection.slideId) ?? real[0]);
}
export function letGo(): void { store().select({ slideId: store().selection.slideId }); }

export function duplicatePicked(): void {
  const n = pickedSlides(store()).length;
  store().duplicateSlides(pickedSlides(store()).map((s) => s.id));
  if (n > 1) said(`${countText(n)} copied`);
}
export function deletePicked(): void {
  const st = store();
  const picked = pickedSlides(st);
  if (picked.length >= realSlides(st.project).length) {
    useUiStore.getState().setToast({ message: 'A course needs at least one slide, so keep one of these' });
    return;
  }
  st.deleteSlides(picked.map((s) => s.id));
  said(picked.length === 1 ? `"${picked[0].name}" deleted` : `${countText(picked.length)} deleted`);
}
export function stepPicked(dir: -1 | 1): void {
  const st = store();
  const ids = pickedSlides(st).map((s) => s.id);
  if (ids.length === 1) {
    const real = realSlides(st.project), to = real.findIndex((s) => s.id === ids[0]) + dir;
    if (to >= 0 && to < real.length) st.moveSlide(ids[0], dir);
    return;
  }
  st.mutate((p) => stepSlides(p, ids, dir));
}
export const placePicked = (ids: string[], at: number, history: boolean): void => store().mutate((p) => moveSlidesTo(p, ids, at), history);

export function pickedToScene(sceneId: string | null): void {
  const st = store();
  const picked = pickedSlides(st), ids = picked.map((s) => s.id);
  let name = '';
  st.mutate((p) => {
    if (sceneId) slidesToScene(p, ids, sceneId);
    else sceneOfSlides(p, ids);
    name = p.scenes?.find((s) => s.id === (sceneId ?? p.slides.find((x) => x.id === ids[0])?.sceneId))?.name ?? '';
  });
  said(`${countText(picked.length)} moved to ${name}`);
}

// One setting on every picked slide.
export function onPicked(change: (s: Slide) => void): void {
  const ids = new Set(pickedSlides(store()).map((s) => s.id));
  store().mutate((p) => { for (const s of p.slides) if (ids.has(s.id)) change(s); });
}

// Colors, fonts and art of a look ('' = the course theme), or entrances, as
// Change design does it for one slide. Nothing moves on the slides.
export function restylePicked(lookId: string | null, motion = 'keep'): void {
  const st = store();
  const picked = pickedSlides(st);
  const look = lookId ? lookById(lookId) : undefined;
  const { measure, done } = textMeasurer();
  try {
    const made = new Map(picked.map((own) => {
      let next = own;
      if (lookId !== null && (look || own.look)) {
        next = restyle(own, themeOfSlide(own, st.project), look ? lookTheme(look) : st.project.theme, (look ?? courseLook(st.project.theme))?.style, measure);
        if (look) next = baked(next, look);
        else { const { look: _was, ...plain } = next; next = plain; }
      }
      return [own.id, structuredClone(applyMotion(next, motion))];
    }));
    st.mutate((p) => {
      if (look) p.fonts = [...new Set([...(p.fonts ?? []), ...lookFonts(look)])];
      p.slides = p.slides.map((s) => made.get(s.id) ?? s);
    });
  } finally { done(); }
  said(lookId === null ? `Motion changed on ${countText(picked.length)}` : `${countText(picked.length)} now in ${look?.name ?? 'the course theme'}`);
}

// The Inspect panel on Slide, which shows what the picked slides share.
export function showPickedSettings(): void {
  const ui = useUiStore.getState();
  if (ui.collapsed.right) ui.toggleCollapsed('right');
  ui.setRightTab('inspect');
  ui.setInspectScope('slide');
}
