// 3D camera moves on the slide timeline: where the camera is at any time
// (the editor's still follows this), and the player's follower, which leaves
// the camera alone between moves, starts each move from wherever the camera
// is, and puts it back on the timeline after a seek.
import { cameraAt, CameraFollower } from '../src/blocks/model3d/cameraTrack';
let fails = 0;
const near = (a: any, b: any) => Math.abs(a.yaw - b.yaw) < 0.01 && Math.abs(a.pitch - b.pitch) < 0.01 && Math.abs(a.zoom - b.zoom) < 0.001;
const eq = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got ${JSON.stringify(got)}`);
};
const start = { yaw: 0, pitch: 10, zoom: 1 };
const side = { id: 'side', name: 'Side', yaw: 90, pitch: 0, zoom: 1 };
const top = { id: 'top', name: 'Top', yaw: 90, pitch: 80, zoom: 0.5 };
const props: any = {
  startView: start, views: [side, top],
  // Deliberately out of order: moves are sorted by time.
  cameraMoves: [{ id: 'b', at: 5, viewId: 'top', duration: 0 }, { id: 'a', at: 2, viewId: 'side', duration: 2 }]
};

eq('before the first move the camera is at the start view', near(cameraAt(props, 1).view, start), cameraAt(props, 1));
const mid = cameraAt(props, 3);
eq('halfway through a move it is between the views, eased', mid.active === 0 && mid.view.yaw > 45 && mid.view.yaw < 90, mid);
eq('after a move it rests on the target view', near(cameraAt(props, 4.5).view, side) && cameraAt(props, 4.5).active === -1, cameraAt(props, 4.5));
eq('a move with no length is a cut', near(cameraAt(props, 5).view, top), cameraAt(props, 5));
eq('a deleted view means the start view', near(cameraAt({ ...props, cameraMoves: [{ id: 'x', at: 0, viewId: 'gone', duration: 0 }] }, 1).view, start));
eq('the turn goes the short way round', (() => { const v = cameraAt({ startView: { yaw: 350, pitch: 0, zoom: 1 }, views: [{ id: 'v', name: 'v', yaw: 10, pitch: 0, zoom: 1 }], cameraMoves: [{ id: 'm', at: 0, viewId: 'v', duration: 2 }] } as any, 1).view; return v.yaw > 350; })());

// The follower, driven like the Player's clock.
let cam = { ...start };
const placed: any[] = [];
const f = new CameraFollower((v) => { cam = { ...v }; placed.push(v); }, () => cam);
f.tick(props, 0, false, false);
eq('the first tick places the camera on the timeline', near(cam, start) && placed.length === 1);
cam = { yaw: 200, pitch: 30, zoom: 2 }; // the learner turns the model
f.tick(props, 1, false, false);
eq('between moves the learner\'s turn is kept', near(cam, { yaw: 200, pitch: 30, zoom: 2 }));
f.tick(props, 2.0001, false, false);
f.tick(props, 4.5, false, false);
eq('a move that ends between ticks finishes on its view', near(cam, side), cam);
f.tick(props, 1, true, false);
eq('a seek back puts the camera where the timeline says', near(cam, start), cam);
const r = new CameraFollower((v) => { cam = { ...v }; }, () => cam);
r.tick(props, 2.1, false, true);
eq('the first tick mid-move places the camera on its way', cam.yaw > 0 && cam.yaw < 90, cam);
r.tick(props, 2.2, false, true);
eq('reduced motion: during a move the camera is already at the new view', near(cam, side), cam);
const none = new CameraFollower(() => { throw new Error('should not move'); }, () => cam);
none.tick({ ...props, cameraMoves: [] }, 3, true, false);
eq('a model with no moves is never touched', true);

if (fails) { console.log(`\n${fails} failing`); process.exit(1); }
