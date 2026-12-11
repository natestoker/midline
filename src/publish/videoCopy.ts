// Publish to video: a copy of the course that plays by itself from the
// first slide to the last, so it can be recorded. Every slide gets a
// timeline that moves on when it ends; nothing is clicked, so layers and
// branches that need a learner are not shown.
import type { Project, Slide } from '../schema/types';

export const DEFAULT_SLIDE_SECONDS = 5;
export const MIN_SLIDE_SECONDS = 1, MAX_SLIDE_SECONDS = 120;

// The slides a video shows, in order: no masters, no lightbox slides.
export function videoSlides(project: Project): Slide[] {
  return project.slides.filter((s) => !s.master && !s.lightbox);
}

const clampSeconds = (v: number) => Math.min(MAX_SLIDE_SECONDS, Math.max(MIN_SLIDE_SECONDS, isFinite(v) && v > 0 ? v : DEFAULT_SLIDE_SECONDS));

export function videoCopy(project: Project, opts: { seconds?: number } = {}): Project {
  const seconds = clampSeconds(opts.seconds ?? DEFAULT_SLIDE_SECONDS);
  const copy = JSON.parse(JSON.stringify(project)) as Project;
  // A video has no learner: no question banks drawing at random, no resume.
  copy.slides = copy.slides.filter((s) => !s.lightbox);
  for (const s of copy.slides) {
    if (s.master) continue;
    const own = s.timeline;
    s.timeline = { ...(own ?? {}), duration: own && own.duration > 0 ? own.duration : seconds, autoAdvance: true };
  }
  if (copy.player) copy.player = { ...copy.player, accessibilityMenu: false };
  return copy;
}

// How long the video will be, give or take: slide lengths added up. A slide
// whose narration runs longer than its timeline takes the narration's
// length, which is not known until it plays.
export function videoSeconds(project: Project, opts: { seconds?: number } = {}): { seconds: number; slides: number; narrated: number } {
  const each = clampSeconds(opts.seconds ?? DEFAULT_SLIDE_SECONDS);
  const list = videoSlides(project);
  let total = 0, narrated = 0;
  for (const s of list) {
    total += s.timeline && s.timeline.duration > 0 ? s.timeline.duration : each;
    if (s.timeline?.narrationSrc) narrated++;
  }
  return { seconds: total, slides: list.length, narrated };
}

export function videoFilename(project: Project, type: string): string {
  const slug = (project.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'course';
  return `${slug}.${/mp4/i.test(type) ? 'mp4' : 'webm'}`;
}
