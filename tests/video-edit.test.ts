// Video edits kept beside the file: reading them, the crop window, and
// what the player's clock reads back from the element.
import { cleanCrop, cropStyles, croppedAspect, editAttrs, gainOf, hasVideoEdits, trimOf, videoEdits, videoFilter } from '../src/blocks/video/edit';
import type { VideoProps } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const base: VideoProps = { src: 'clip.mp4', controls: true, autoplay: false, loop: false };

// ---- reading the edits ------------------------------------------------------------
eq('a video with no edits plays whole, as filmed', videoEdits(base), { start: 0, end: null, gain: 1, brightness: 100, contrast: 100, crop: null });
yes('and counts as unedited', !hasVideoEdits(base));
const edited: VideoProps = { ...base, trimStart: 1.5, trimEnd: 4, volume: 0.4, brightness: 120, contrast: 90, crop: { l: 0.1, t: 0, r: 0.2, b: 0, ar: 16 / 9 } };
eq('edits are read as saved', [videoEdits(edited).start, videoEdits(edited).end, videoEdits(edited).gain, videoEdits(edited).brightness, videoEdits(edited).contrast], [1.5, 4, 0.4, 120, 90]);
yes('each kind of edit counts as edited', [{ trimStart: 1 }, { trimEnd: 2 }, { volume: 0.5 }, { brightness: 110 }, { contrast: 80 }, { crop: { l: 0.1, t: 0, r: 0, b: 0 } }].every((x) => hasVideoEdits({ ...base, ...x })));
eq('an end at or before the start is ignored', videoEdits({ ...base, trimStart: 3, trimEnd: 3 }).end, null);
eq('a negative start is 0', videoEdits({ ...base, trimStart: -2 }).start, 0);
eq('volume stays between 0 and 1', [videoEdits({ ...base, volume: 4 }).gain, videoEdits({ ...base, volume: -1 }).gain], [1, 0]);
eq('brightness and contrast stay in range', [videoEdits({ ...base, brightness: 900 }).brightness, videoEdits({ ...base, contrast: 1 }).contrast], [200, 20]);
eq('bad values fall back', videoEdits({ ...base, trimStart: NaN, volume: 'loud' as unknown as number, brightness: Infinity }), { start: 0, end: null, gain: 1, brightness: 100, contrast: 100, crop: null });

// ---- crop -------------------------------------------------------------------------
eq('no crop', [cleanCrop(undefined), cleanCrop({ l: 0, t: 0, r: 0, b: 0 })], [null, null]);
const over = cleanCrop({ l: 0.8, t: 0, r: 0.8, b: 0 })!;
yes('two sides can never cut the whole picture away', Math.abs(over.l + over.r - 0.9) < 1e-9 && over.l === over.r, over);
eq('negative crop is 0', cleanCrop({ l: -1, t: 0.2, r: 0, b: 0 }), { l: 0, t: 0.2, r: 0, b: 0 });
eq('the shape after a crop', [croppedAspect(2, null), croppedAspect(2, { l: 0.25, t: 0, r: 0.25, b: 0 }), croppedAspect(2, { l: 0, t: 0.5, r: 0, b: 0 })], [2, 1, 4]);
const cs = cropStyles({ l: 0.25, t: 0, r: 0.25, b: 0.5, ar: 2 });
eq('the video is stretched behind the window so the kept part fills it', [cs.video.width, cs.video.height, cs.video.left, cs.video.top], ['200.0000%', '200.0000%', '-50.0000%', '0.0000%']);
yes('the window takes the cropped shape and is centered in the block', String(cs.window.width).includes('2.00000') && cs.outer.containerType === 'size' && cs.outer.justifyContent === 'center');
eq('with no known shape the window fills the block', cropStyles({ l: 0.1, t: 0, r: 0, b: 0 }).window.width, '100%');

// ---- look -------------------------------------------------------------------------
eq('no filter when nothing changed', videoFilter({ brightness: 100, contrast: 100 }), undefined);
eq('brightness and contrast as a filter', videoFilter({ brightness: 130, contrast: 80 }), 'brightness(130%) contrast(80%)');

// ---- what the player reads back -----------------------------------------------------
eq('an unedited video carries no attributes', editAttrs(videoEdits(base)), {});
eq('an edited one carries its trim and volume', editAttrs(videoEdits(edited)), { 'data-trim-start': '1.5', 'data-trim-end': '4', 'data-gain': '0.4' });
const el = (ds: Record<string, string>, duration: number) => ({ dataset: ds as DOMStringMap, duration });
eq('an element with no trim plays its whole length', trimOf(el({}, 10)), { start: 0, end: 10 });
eq('trim is read from the element', trimOf(el({ trimStart: '1.5', trimEnd: '4' }, 10)), { start: 1.5, end: 4 });
eq('a trim end past the file is the file end', trimOf(el({ trimEnd: '40' }, 10)).end, 10);
eq('a file with no known length still honors the trim end', trimOf(el({ trimEnd: '4' }, NaN)).end, 4);
eq('audio (no attributes) is full volume', gainOf(el({}, 1)), 1);
eq('a video volume is read back, zero included', [gainOf(el({ gain: '0.4' }, 1)), gainOf(el({ gain: '0' }, 1))], [0.4, 0]);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
