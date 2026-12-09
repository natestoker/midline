import type { SwipeDir } from '../schema/types';
// Which way a touch moved, or null when it was too short or too diagonal to
// count as a swipe.
export function swipeDirection(dx: number, dy: number): SwipeDir | null {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax >= 60 && ay <= ax * 0.6) return dx < 0 ? 'left' : 'right';
  if (ay >= 60 && ax <= ay * 0.6) return dy < 0 ? 'up' : 'down';
  return null;
}
