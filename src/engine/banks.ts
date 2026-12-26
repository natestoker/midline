import type { QuestionBank } from '../schema/types';

// Question bank drawing, shared by the runtime, the checks and Logic Guard.
//
// A bank can split its slides into groups (Storyline's "draw from more than
// one question bank" on one slide): each group gives its own number of
// slides, and the bank mixes them together. Without groups the bank draws
// `draw` slides from all its free (unlocked) members. Locked slides are
// always in and keep their place.

interface Pool { ids: string[]; draw: number }

// The members a draw can give: all but those it never shows.
const given = (bank: QuestionBank, members: string[]): string[] => (bank.never?.length ? members.filter((id) => !bank.never!.includes(id)) : members);

// The pools a bank draws from, among its live members, leaving locked slides
// out. With groups, slides in no group form one more pool that is drawn in
// full, so a slide is never silently dropped by forgetting to group it.
export function bankPools(bank: QuestionBank, all: string[]): Pool[] {
  const members = given(bank, all);
  const locked = new Set(bank.locked ?? []);
  const free = members.filter((id) => !locked.has(id));
  // Group mode starts as soon as a group exists, even an empty one: from
  // then on the bank-wide draw count no longer applies.
  const groups = bank.groups ?? [];
  if (!groups.length) {
    const lockedIn = members.length - free.length;
    const want = bank.draw > 0 && bank.draw < members.length ? Math.max(0, bank.draw - lockedIn) : free.length;
    return [{ ids: free, draw: want }];
  }
  const taken = new Set<string>();
  const pools: Pool[] = groups.filter((g) => g.slideIds.length).map((g) => {
    const ids = g.slideIds.filter((id) => free.includes(id) && !taken.has(id));
    ids.forEach((id) => taken.add(id));
    return { ids, draw: g.draw > 0 && g.draw < ids.length ? g.draw : ids.length };
  });
  const rest = free.filter((id) => !taken.has(id));
  if (rest.length) pools.push({ ids: rest, draw: rest.length });
  return pools;
}

// How many of these members each learner gets, locked ones included.
export function bankWant(bank: QuestionBank, all: string[]): number {
  const members = given(bank, all);
  const lockedIn = members.filter((id) => (bank.locked ?? []).includes(id)).length;
  return Math.min(members.length, lockedIn + bankPools(bank, members).reduce((n, p) => n + Math.min(p.draw, p.ids.length), 0));
}

// True when every learner gets every member in the authored order.
export function bankKeepsAll(bank: QuestionBank, members: string[]): boolean {
  return !bank.shuffle && bankWant(bank, members) >= members.length;
}

function shuffled<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The slides of a list, each with the ones that stay right after it.
function units(bank: QuestionBank, members: string[], ids: string[]): string[][] {
  const linked = new Set(bank.linked ?? []);
  const out: string[][] = [];
  const has = new Set(ids);
  members.forEach((id, i) => {
    if (!has.has(id)) return;
    if (linked.has(id) && i > 0 && has.has(members[i - 1])) out[out.length - 1].push(id);
    else out.push([id]);
  });
  return out;
}

// Picks `want` slides. Slides that belong together come together; only when
// nothing else can fill the last places does a set lose its later slides.
function pick(sets: string[][], want: number): string[] {
  const out: string[] = [];
  const over: string[][] = [];
  for (const set of sets) {
    if (out.length + set.length <= want) out.push(...set);
    else over.push(set);
  }
  if (out.length < want && over.length) out.push(...over[0].slice(0, want - out.length));
  return out;
}

// One learner's draw, in the order they see it.
export function drawBank(bank: QuestionBank, all: string[], rand: () => number = Math.random): string[] {
  const members = given(bank, all);
  const locked = new Set((bank.locked ?? []).filter((id) => members.includes(id)));
  let free = bankPools(bank, members).flatMap((p) => pick(shuffled(bank.linked?.length ? units(bank, members, p.ids) : p.ids.map((id) => [id]), rand), p.draw));
  // Groups mix together: with shuffle on, in random order; otherwise in the
  // bank's own order.
  if (bank.shuffle) free = (bank.linked?.length ? shuffled(units(bank, members, free), rand).flat() : shuffled(free, rand));
  else free.sort((a, b) => members.indexOf(a) - members.indexOf(b));
  // Locked slides keep their place in the bank's order; the drawn ones fill
  // the places around them.
  const chosen: string[] = [];
  let k = 0;
  for (const id of members) {
    if (locked.has(id)) chosen.push(id);
    else if (k < free.length) chosen.push(free[k++]);
  }
  return chosen;
}
