import type { Block, Project, QuestionBank, Slide } from '../schema/types';

// Further draws from a question bank.
//
// A bank's own questions sit in the course where its first draw plays. A
// slide with `drawAgain` stands for one more draw from the same bank: at that
// place the learner gets questions from the full pool again, whatever the
// first draw gave (Storyline does the same, so a question can come up twice).
//
// The player, Test course and the slide counts work on expandDraws(project),
// where each stand-in is replaced by a private copy of the bank's slides and a
// bank of its own that draws from them. The editor and the exporters keep the
// stand-in.

export const drawsAgain = (s: Slide | undefined): boolean => !!s?.drawAgain;

// The slides of the bank a further draw can give, in the course's order.
export function redrawMembers(project: Project, slide: Slide): Slide[] {
  const bank = (project.banks ?? []).find((b) => b.id === slide.drawAgain?.bankId);
  if (!bank) return [];
  const never = new Set(slide.drawAgain!.never ?? []);
  return project.slides.filter((s) => bank.slideIds.includes(s.id) && !s.master && !s.lightbox && !s.drawAgain && !never.has(s.id));
}

// A further draw as a bank over the original slides, for counts and saving.
export function redrawBank(project: Project, slide: Slide): QuestionBank | undefined {
  const again = slide.drawAgain;
  const bank = (project.banks ?? []).find((b) => b.id === again?.bankId);
  if (!again || !bank) return undefined;
  const { bankId: _of, ...rest } = again;
  return { ...rest, id: slide.id, name: bank.name, slideIds: bank.slideIds };
}

// The first copy takes the stand-in's id, so a jump to the draw lands on it.
const copyId = (slideId: string, at: number, stub: string) => (at === 0 ? stub : `${slideId}@${stub}`);

// The slide in the editor that a slide in the player came from.
export function authoredSlideId(project: Project, id: string): string {
  const stub = project.slides.find((s) => s.drawAgain && (s.id === id || id.endsWith(`@${s.id}`)));
  if (!stub) return id;
  return stub.id === id ? redrawMembers(project, stub)[0]?.id ?? id : id.slice(0, -(stub.id.length + 1));
}
export function authoredTriggerId(project: Project, id: string): string {
  const stub = project.slides.find((s) => s.drawAgain && id.endsWith(`@${s.id}`));
  return stub ? id.slice(0, -(stub.id.length + 1)) : id;
}

function ownIds(slide: Slide): { blocks: string[]; all: string[] } {
  const blocks: string[] = [];
  const walk = (list: Block[]) => {
    for (const b of list) {
      blocks.push(b.id);
      if (b.type === 'group') walk((b.props as { blocks?: Block[] }).blocks ?? []);
    }
  };
  for (const l of slide.layers) walk(l.blocks);
  return { blocks, all: [...blocks, ...slide.layers.map((l) => l.id), ...slide.triggers.map((t) => t.id)] };
}

const expanded = new WeakMap<Project, Project>();

// The course with every further draw written out. A project without any comes
// back as is.
export function expandDraws(project: Project): Project {
  if (!project.slides.some(drawsAgain)) return project;
  const hit = expanded.get(project);
  if (hit) return hit;

  const stubs = new Set(project.slides.filter(drawsAgain).map((s) => s.id));
  const banks: QuestionBank[] = (project.banks ?? []).map((b) => (b.slideIds.some((id) => stubs.has(id)) ? { ...b, slideIds: b.slideIds.filter((id) => !stubs.has(id)) } : b));
  const variables = [...project.variables];
  const copiesOf = new Map<string, string[]>();
  const slides = project.slides.flatMap((stub): Slide[] => {
    const again = stub.drawAgain;
    if (!again) return [stub];
    const members = redrawMembers(project, stub);
    copiesOf.set(stub.id, []);
    if (!members.length) return [];

    // Everything on the copies gets ids of its own, so an answer given in one
    // draw is not the answer in the other. A jump from one question of the
    // bank to another stays inside the copy.
    const ids = new Map<string, string>();
    const slideIds = new Map(members.map((s, i) => [s.id, copyId(s.id, i, stub.id)]));
    slideIds.forEach((to, from) => ids.set(from, to));
    const blockIds: string[] = [];
    for (const s of members) {
      const own = ownIds(s);
      blockIds.push(...own.blocks);
      for (const id of own.all) ids.set(id, `${id}@${stub.id}`);
    }
    // The variables that hold each question's result carry its id in their name.
    const names = new Map<string, string>();
    for (const v of project.variables) {
      const of = blockIds.find((id) => v.name.includes(id));
      if (!of) continue;
      const name = v.name.split(of).join(ids.get(of)!);
      ids.set(v.id, `${v.id}@${stub.id}`);
      names.set(v.name, name);
      variables.push({ ...v, id: ids.get(v.id)!, name });
    }
    const words = (text: string): string => {
      let out = text;
      if (out.includes('#slide:')) out = out.replace(/#slide:([\w@:-]+)/g, (all, id: string) => (slideIds.has(id) ? `#slide:${slideIds.get(id)}` : all));
      if (names.size && out.includes('%')) out = out.replace(/%([^%\s<>]+)%/g, (all, name: string) => (names.has(name) ? `%${names.get(name)}%` : all));
      return out;
    };
    const remap = (v: unknown): unknown => {
      if (typeof v === 'string') return ids.get(v) ?? words(v);
      if (Array.isArray(v)) return v.map(remap);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x)]));
      return v;
    };
    const copies = members.map((s, i) => {
      const { sceneId: _scene, ...copy } = remap(s) as Slide;
      return i === 0 && stub.sceneId ? { ...copy, sceneId: stub.sceneId } : copy;
    });
    const own = (list: string[] | undefined) => (list ?? []).flatMap((id) => slideIds.get(id) ?? []);
    banks.push({
      id: stub.id, name: stub.name, slideIds: copies.map((s) => s.id), draw: again.draw, shuffle: again.shuffle,
      ...(again.locked ? { locked: own(again.locked) } : {}),
      ...(again.linked ? { linked: own(again.linked) } : {}),
      ...(again.groups ? { groups: again.groups.map((g) => ({ ...g, slideIds: own(g.slideIds) })) } : {})
    });
    copiesOf.set(stub.id, copies.map((s) => s.id));
    return copies;
  });
  const out: Project = {
    ...project, banks, variables,
    slides: slides.length ? slides : project.slides.map(({ drawAgain: _again, ...s }) => s),
    ...(project.quizzes ? { quizzes: project.quizzes.map((q) => (q.slideIds.some((id) => stubs.has(id)) ? { ...q, slideIds: q.slideIds.flatMap((id) => copiesOf.get(id) ?? [id]) } : q)) } : {})
  };
  expanded.set(project, out);
  return out;
}
