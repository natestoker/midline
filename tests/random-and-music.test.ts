// Variables that start at a random number, and the background audio player.
import { Runtime } from '../src/engine/runtime';
import { BackgroundMusic, DUCKED } from '../src/runtime/backgroundMusic';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const project: any = {
  id: 'p', title: 't',
  variables: [{ id: 'r', name: 'Roll', type: 'number', defaultValue: 0, random: { min: 3, max: 5 } }, { id: 'n', name: 'Plain', type: 'number', defaultValue: 7 }],
  slides: [{ id: 's1', name: 'One', width: 960, height: 540, layers: [{ id: 'l', name: 'base', visible: true, visibleByDefault: true, blocks: [{ id: 'b', type: 'button', x: 0, y: 0, w: 10, h: 10, props: { label: 'x' } }] }],
    triggers: [
      { id: 'a', event: 'onClick', sourceBlockId: 'b', conditions: [], actions: [{ type: 'setVariable', variableId: 'r', value: 99 }, { type: 'resetVariable', variableId: 'r' }] }] }]
};
const rolled = (random: () => number) => new Runtime(project, random).getSnapshot().variables.r;
eq('the ends are both possible', [rolled(() => 0), rolled(() => 0.5), rolled(() => 0.9999)], [3, 4, 5]);
const rt = new Runtime(project, () => 0.9999);
rt.clickBlock('b');
eq('reset goes back to the number that was drawn', rt.getSnapshot().variables.r, 5);
const later = new Runtime(project, () => 0);
later.restoreState(rt.exportResume() as any);
eq('a learner who comes back keeps their number', [later.getSnapshot().variables.r, later.getSnapshot().variables.n], [5, 7]);

// A stand-in for the browser's audio element.
const made: FakeAudio[] = [];
class FakeAudio {
  paused = true; muted = false; volume = 1; currentTime = 0; duration = 30; error = null; heard: Record<string, () => void> = {};
  constructor(public src: string) { made.push(this); }
  addEventListener(k: string, f: () => void) { this.heard[k] = f; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
(globalThis as any).Audio = FakeAudio;
const set = (more = {}): any => ({ tracks: [{ id: '1', name: 'One', src: 'one' }, { id: '2', name: 'Two', src: 'two' }], volume: 0.5, loop: true, fade: true, duck: true, pauseForVideo: true, autoplay: true, ...more });
const quiet = { slideAudio: false, slideVideo: false, volume: 1, muted: false, allowed: true };
let now = 1000;
const run = (m: BackgroundMusic, scene = {}, seconds = 2) => { for (let i = 0; i < seconds * 10; i++) m.tick({ ...quiet, ...scene }, now += 100); };
const near = (x: number) => Math.round(x * 100) / 100;

const m = new BackgroundMusic();
m.load(set());
m.tick(quiet, now += 100); m.tick(quiet, now += 100);
const one = made[0];
eq('it fades in', one.volume > 0 && one.volume < 0.2, true);
run(m);
eq('up to its volume', [one.src, one.paused, near(one.volume)], ['one', false, 0.5]);
run(m, { slideAudio: true });
eq('slide audio lowers it', near(one.volume), near(0.5 * DUCKED));
run(m, { slideVideo: true });
eq('a video with sound pauses it', one.paused, true);
run(m);
eq('and it carries on after', [one.paused, near(one.volume), made.length], [false, 0.5, 1]);
run(m, { volume: 0.5, muted: true });
eq('the learner\'s volume and mute apply', [near(one.volume), one.muted], [0.25, true]);
run(m, { allowed: false });
eq('the learner can switch it off', one.paused, true);
run(m);
one.currentTime = 29.5;
run(m);
eq('it fades out near the end of a track', near(one.volume), 0);
one.heard.ended();
run(m);
eq('then the next track plays', [made[1].src, made[1].paused, near(made[1].volume)], ['two', false, 0.5]);
made[1].heard.ended();
run(m);
eq('and the first again', made[2].src, 'one');
m.act('pause'); run(m);
eq('a trigger pauses it', made[2].paused, true);
m.act('play'); run(m);
eq('and plays it on', [made[2].paused, made.length], [false, 3]);
m.act('stop'); run(m);
eq('stop ends it', made[2].paused, true);
m.act('play'); run(m);
eq('play after stop starts at the first track', [made.length, made[3].src], [4, 'one']);
m.load(set({ volume: 0.2 })); run(m);
eq('a new volume does not start the track again', [made.length, near(made[3].volume)], [4, 0.2]);

made.length = 0;
const once = new BackgroundMusic();
once.load(set({ loop: false, fade: false, autoplay: false }));
run(once);
eq('it waits for a trigger when it does not start by itself', made.length, 0);
once.act('play'); once.tick(quiet, now += 100);
eq('without a fade it is at full volume at once', near(made[0].volume), 0.5);
made[0].heard.ended(); run(once); made[1].heard.ended(); run(once);
eq('without loop it ends after the last track', made.length, 2);
once.load(set({ off: true })); once.act('play'); run(once);
eq('switched off, nothing plays', made.length, 2);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
