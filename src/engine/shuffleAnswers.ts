// Shuffled answers (Storyline's Shuffle: Answers) on slides whose own objects
// are the answers. The answers trade places once, when the course starts, on
// the player's own copy of the slide: everything that works from an object's
// place (dragging, going home, focus order) then works as if the slide had
// been drawn that way. The project itself never changes.
import type { Block, GroupProps, Project, Slide } from '../schema/types';

export type Random = () => number;

function mixed<T>(list: T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The objects of each answer, for a slide that shuffles them.
export function answersToShuffle(slide: Slide): string[][] {
  const q = slide.question;
  if (q?.shuffle && (q.kind === 'pickOne' || q.kind === 'pickMany' || q.kind === 'dragDrop')) return q.choices.map((c) => [c.blockId]);
  return !q && slide.answerShuffle?.on ? slide.answerShuffle.answers : [];
}

const corner = (blocks: Block[]) => ({ x: Math.min(...blocks.map((b) => b.x)), y: Math.min(...blocks.map((b) => b.y)) });

export function shuffleSlide(slide: Slide, random: Random = Math.random): Slide {
  const answers = answersToShuffle(slide);
  if (answers.length < 2) return slide;
  const out = structuredClone(slide);
  const renamed = new Map<string, string>();
  // Answers only trade places with others in the same group or on the same
  // layer, because their places are measured from there.
  const walk = (list: Block[]) => {
    for (const b of list) if (b.type === 'group') walk((b.props as GroupProps).blocks ?? []);
    const here = answers
      .map((ids) => ids.map((id) => list.find((b) => b.id === id)))
      .filter((a): a is Block[] => a.length > 0 && a.every(Boolean));
    if (here.length < 2) return;
    const places = here.map(corner);
    const slots = here.map((a) => a.map((b) => list.indexOf(b)));
    const even = slots.every((s) => s.length === slots[0].length);
    mixed(here, random).forEach((a, i) => {
      const from = corner(a);
      a.forEach((b, k) => {
        b.x += places[i].x - from.x;
        b.y += places[i].y - from.y;
        // The stacking and reading order goes with the place.
        if (even) { renamed.set(here[i][k].id, b.id); list[slots[i][k]] = b; }
      });
    });
  };
  if (out.layers[0]) walk(out.layers[0].blocks);
  if (out.focusOrder) out.focusOrder = out.focusOrder.map((id) => renamed.get(id) ?? id);
  if (out.phoneOrder) out.phoneOrder = out.phoneOrder.map((id) => renamed.get(id) ?? id);
  if (out.phoneHidden) out.phoneHidden = out.phoneHidden.map((id) => renamed.get(id) ?? id);
  // Items that come up one at a time come up in a random order.
  if (out.question?.kind === 'dragDrop' && out.question.drag?.oneAtATime) out.question.choices = mixed(out.question.choices, random);
  return out;
}

export function shuffleAnswers(project: Project, random: Random = Math.random): Project {
  if (!project.slides.some((s) => answersToShuffle(s).length > 1)) return project;
  return { ...project, slides: project.slides.map((s) => shuffleSlide(s, random)) };
}
