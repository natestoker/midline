// Camera moves on the slide timeline: "at 3 s, move to Side view over 1.5 s".
// Pure functions shared by the player (which follows the slide clock) and the
// editor canvas (which follows the scrub playhead). No three.js here.
import type { Model3dCameraMove, Model3dProps, Model3dView } from '../../schema/types';

export function sortedMoves(p: Model3dProps): Model3dCameraMove[] {
  return [...(p.cameraMoves ?? [])].sort((a, b) => a.at - b.at);
}

// The view a move goes to. viewId '' (or a deleted view) = the start view.
export function moveTarget(p: Model3dProps, m: Model3dCameraMove): Model3dView {
  const v = p.views.find((x) => x.id === m.viewId);
  return v ? { yaw: v.yaw, pitch: v.pitch, zoom: v.zoom, ...(v.target ? { target: v.target } : {}) } : p.startView;
}

// Same easing and shortest-way-round turn as the viewer's own view tween.
export function easeOut(k: number): number {
  return 1 - Math.pow(1 - k, 3);
}
export function lerpView(from: Model3dView, to: Model3dView, e: number): Model3dView {
  const dy = ((((to.yaw - from.yaw) % 360) + 540) % 360) - 180;
  const view: Model3dView = {
    yaw: from.yaw + dy * e,
    pitch: from.pitch + (to.pitch - from.pitch) * e,
    zoom: from.zoom + (to.zoom - from.zoom) * e
  };
  // The focus point slides across too (absent = the centre).
  if (from.target || to.target) {
    const a = from.target ?? [0, 0, 0];
    const b = to.target ?? [0, 0, 0];
    view.target = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
  }
  return view;
}

// Where the camera is at time t if nobody touched it: the start view, then
// each move in turn from wherever the last one left it. `active` is the index
// (into sortedMoves) of the move under way at t, or -1 between moves; `k` is
// how far through it (0..1).
export function cameraAt(p: Model3dProps, t: number): { view: Model3dView; active: number; k: number } {
  const moves = sortedMoves(p);
  let view = p.startView;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (t < m.at) break;
    const to = moveTarget(p, m);
    const k = m.duration > 0 ? Math.min(1, (t - m.at) / m.duration) : 1;
    if (k < 1) return { view: lerpView(view, to, easeOut(k)), active: i, k };
    view = to;
  }
  return { view, active: -1, k: 0 };
}

// The time a move ends, for laying out the timeline and choosing where the
// next new move goes.
export function moveEnd(m: Model3dCameraMove): number {
  return m.at + Math.max(0, m.duration);
}

// Follows the slide clock in the player. Between moves the camera is left
// alone, so a learner can turn the model; a move starts from wherever the
// camera is at that moment. A jump (seek, replay, resume) puts the camera
// where the timeline says it would be.
export class CameraFollower {
  private active = -1;
  private from: Model3dView | null = null;
  private started = false;

  constructor(private place: (v: Model3dView) => void, private current: () => Model3dView) {}

  tick(p: Model3dProps, t: number, jumped: boolean, reduced: boolean) {
    const moves = sortedMoves(p);
    if (!moves.length) return;
    const at = cameraAt(p, t);
    // The first tick places the camera, wherever the clock starts.
    if (!this.started) { this.started = true; jumped = true; }
    if (jumped) {
      this.active = at.active;
      this.from = at.active >= 0 ? cameraAt(p, moves[at.active].at).view : null;
      this.place(at.view);
      return;
    }
    if (at.active !== this.active) {
      // The move that was running has ended between two ticks: finish it.
      if (this.active >= 0 && moves[this.active]) this.place(moveTarget(p, moves[this.active]));
      this.active = at.active;
      this.from = at.active >= 0 ? this.current() : null;
    }
    if (at.active < 0 || !this.from) return;
    const to = moveTarget(p, moves[at.active]);
    // Reduced motion: no flight, the camera is simply at the new view.
    this.place(reduced ? to : lerpView(this.from, to, easeOut(at.k)));
  }
}
