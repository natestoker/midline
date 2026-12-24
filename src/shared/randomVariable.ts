// A number variable that starts at a random whole number each time the course
// is opened (Storyline's "Random" on a number variable). Both ends count.
import type { Variable } from '../schema/types';

export const RANDOM_MAX = 2147483647; // the largest number Storyline keeps

export const wholeNumber = (v: unknown): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(RANDOM_MAX, Math.max(0, n)) : 0;
};

// The range as it is used: whole numbers from 0 up, the smaller one first.
export function randomRange(v: Pick<Variable, 'type' | 'random'>): { min: number; max: number } | null {
  if (v.type !== 'number' || !v.random) return null;
  const a = wholeNumber(v.random.min), b = wholeNumber(v.random.max);
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

// What the variable holds when the course starts.
export function startValue(v: Variable, random: () => number = Math.random): Variable['defaultValue'] {
  const range = randomRange(v);
  return range ? range.min + Math.floor(random() * (range.max - range.min + 1)) : v.defaultValue;
}
