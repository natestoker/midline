// Which language a course opens in: the one its address asks for (?lang=es),
// then the one this learner picked last time, then their browser's when the
// author chose that, then the original.
import { sourceCode } from '../engine/languages';
import type { Project } from '../schema/types';
import type { Random } from '../engine/shuffleAnswers';

const storageKey = (project: Project) => `midline.language.${project.id}`;

// "es-MX" finds "es-MX", then "es", then another Spanish. undefined = the
// course does not have it; null = the original.
export function matchLanguage(project: Project, want: string): string | null | undefined {
  const codes: (string | null)[] = [null, ...(project.languages ?? []).map((l) => l.code)];
  const name = (c: string | null) => (c ?? sourceCode(project)).toLowerCase();
  const full = want.trim().toLowerCase().replace('_', '-');
  const short = full.split('-')[0];
  if (!short) return undefined;
  for (const test of [(c: string) => c === full, (c: string) => c === short, (c: string) => c.split('-')[0] === short]) {
    const hit = codes.find((c) => test(name(c)));
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export function askedLanguage(project: Project): string | null | undefined {
  if (!project.languages?.length) return undefined;
  try {
    const asked = new URLSearchParams(window.location.search).get('lang');
    return asked ? matchLanguage(project, asked) : undefined;
  } catch { return undefined; }
}

export function firstLanguage(project: Project): string | null {
  if (!project.languages?.length) return null;
  const asked = askedLanguage(project);
  if (asked !== undefined) return asked;
  try {
    const saved = localStorage.getItem(storageKey(project));
    if (saved === '') return null;
    if (saved && project.languages.some((l) => l.code === saved)) return saved;
  } catch { /* storage is blocked */ }
  if (project.startLanguage === 'browser') {
    for (const want of navigator.languages ?? [navigator.language]) {
      const hit = matchLanguage(project, want);
      if (hit !== undefined) return hit;
    }
  }
  return null;
}

export function rememberLanguage(project: Project, code: string | null): void {
  try { localStorage.setItem(storageKey(project), code ?? ''); } catch { /* storage is blocked */ }
}

// mulberry32: the same numbers every time for one seed.
export function seededRandom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
