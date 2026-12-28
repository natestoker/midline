import type { Project } from '../schema/types';
import { resolveMasters } from './masters';
import { expandDraws } from './redraws';
import { gradedBlockIds } from './scoring';

// Resume data that still fits after the course was changed and published
// again.
//
// Saved progress lists slides and questions by position, which is small
// enough for SCORM 1.2. Beside it goes a short key for each of them, made
// from its id, so a later version of the course can tell which is which when
// slides were added, moved or deleted.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const KEY_SIZE = 3;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Mix, so ids that differ only at the end spread over the whole key.
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

function letters(n: number, size: number): string {
  let out = '';
  for (let i = 0; i < size; i++) { out += ALPHABET[n & 63]; n >>>= 6; }
  return out;
}

export const keyOf = (id: string): string => letters(hash(id), KEY_SIZE);
export const keysOf = (ids: string[]): string => ids.map(keyOf).join('');

// The ids today for a list of saved keys; null for one that is gone. Two ids
// can share a key, so the second time a key comes up it means the second id.
export function idsForKeys(keys: string, ids: string[]): (string | null)[] {
  const byKey = new Map<string, string[]>();
  for (const id of ids) {
    const k = keyOf(id);
    const list = byKey.get(k);
    if (list) list.push(id); else byKey.set(k, [id]);
  }
  const out: (string | null)[] = [];
  for (let i = 0; i + KEY_SIZE <= keys.length; i += KEY_SIZE) out.push(byKey.get(keys.slice(i, i + KEY_SIZE))?.shift() ?? null);
  return out;
}

// One short mark for the whole layout: the same mark means every saved
// position still means the same thing.
export function layoutMark(project: Project): string {
  return letters(hash(JSON.stringify([
    project.slides.map((s) => s.id), gradedBlockIds(project),
    (project.banks ?? []).map((b) => b.id), (project.quizzes ?? []).map((q) => q.id)
  ])), 5);
}

// Courses published before the keys existed left progress with positions
// only. The first time such a project is opened, its layout is written down
// (Project.resumeBase), so that progress can still be read after the slides
// change. The last thing saved is the best guess at what was published.
export function rememberLayout(project: Project): Project {
  if (project.resumeBase || !Array.isArray(project.slides) || !project.slides.length) return project;
  try {
    const played = expandDraws(resolveMasters(project));
    const resumeBase = played.slides.map((s) => [s.id, ...gradedBlockIds(played, new Set([s.id]))]);
    return { ...project, resumeBase };
  } catch {
    return project; // a damaged file opens as before
  }
}
