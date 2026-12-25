// How videos start, background audio and random numbers: in the player, in
// the editor, and saved to a .story file and back.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, chromium, editorPage, eq, finish, launch } from './harness.mjs';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const textOf = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const CLIP = /'(data:video\/webm;base64,[^']+)'/.exec(textOf('./video-editor.e2e.mjs'))[1]; // 4 s, with sound
const MP4 = /'(data:video\/mp4;base64,[^']+)'/.exec(textOf('./story-export-quiz.e2e.mjs'))[1];
// A quiet tone as a WAV file.
const tone = (seconds, hz) => {
  const rate = 8000, n = seconds * rate, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * hz * i / rate)), 44 + i * 2);
  return `data:audio/wav;base64,${b.toString('base64')}`;
};
const block = (id, type, x, y, w, h, props, more = {}) => ({ id, type, name: id, x, y, w, h, props, ...more });
const video = (id, x, y, props, more) => block(id, 'video', x, y, 240, 135, { src: CLIP, controls: false, autoplay: false, loop: false, ...props }, more);
const button = (id, x, label) => block(id, 'button', x, 440, 130, 44, { label });
const slide = (id, blocks, triggers = [], more = {}) => ({ id, title: id, name: id, width: 960, height: 540, triggers, layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks }], ...more });
const onClick = (id, source, ...actions) => ({ id, event: 'onClick', sourceBlockId: source, conditions: [], actions });
const buttons = { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' } };

// ---- in the player -------------------------------------------------------------
const browser = await launch();
const course = {
  id: 'p', title: 'Media', player: { ...buttons, menu: { show: false }, volume: true, accessibilityMenu: true },
  variables: [{ id: 'roll', name: 'Roll', type: 'number', defaultValue: 0, random: { min: 4, max: 6 } }],
  backgroundAudio: { tracks: [{ id: 'a', name: 'One', src: tone(20, 330) }], volume: 0.4, loop: true, fade: false, duck: true, pauseForVideo: true, autoplay: true },
  slides: [
    slide('One', [video('byClick', 20, 20, { startOn: 'click' }), video('byTrigger', 280, 20, { startOn: 'trigger', muted: true }, { timing: { start: 0 } }), video('heard', 540, 20, { autoplay: true, muted: false }),
      button('go', 20, 'Play it'), button('music', 170, 'Pause music'), button('hush', 320, 'Stop video'),
      block('words', 'text', 20, 200, 400, 60, { html: '<p>Rolled %Roll%</p>', fontSize: 20, color: '#112233' })],
    [onClick('t1', 'go', { type: 'playAudio', blockId: 'byTrigger' }), onClick('t2', 'music', { type: 'backgroundAudio', op: 'pause' }), onClick('t3', 'hush', { type: 'stopMedia', blockId: 'heard' })],
    { timeline: { duration: 30, autoAdvance: false } }),
    slide('Two', [block('w2', 'text', 20, 20, 400, 60, { html: '<p>Second</p>', fontSize: 20, color: '#112233' })])
  ]
};
const spy = () => { const A = window.Audio; window.__music = []; window.Audio = function (src) { const a = new A(src); window.__music.push(a); return a; }; };
const openPlayer = async (b, project) => {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } });
  await ctx.addInitScript(spy);
  await ctx.addInitScript((pr) => localStorage.setItem('elearnforge.preview', JSON.stringify(pr)), project);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.goto(`${process.env.E2E_BASE_URL}/player.html`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-block-id="words"], [data-block-id="w2"]').first().waitFor();
  await page.waitForTimeout(700);
  return page;
};
const vid = (page, id) => page.evaluate((x) => { const v = document.querySelector(`[data-block-id="${x}"] video`); return [v.paused, v.muted]; }, id);
const music = (page) => page.evaluate(() => { const a = window.__music.at(-1); return { made: window.__music.length, paused: a?.paused, volume: a && Math.round(a.volume * 100) / 100 }; });
const until = (page, fn) => page.waitForFunction(fn).then(() => true, () => false);

const pl = await openPlayer(browser, course);
check('the number is drawn from its range', /Rolled [456]$/.test((await pl.locator('[data-block-id="words"]').innerText()).trim()), await pl.locator('[data-block-id="words"]').innerText());
eq('a video that starts when clicked waits', await vid(pl, 'byClick'), [true, false]);
eq('so does one started by a trigger, even on the timeline', await vid(pl, 'byTrigger'), [true, true]);
eq('an automatic video that is not muted plays with its sound', await vid(pl, 'heard'), [false, false]);
eq('background audio waits for the video that has sound', (await music(pl)).paused !== false, true);
await pl.locator('[data-block-id="hush"] button, [data-block-id="hush"]').first().click();
check('and plays once it stops', await until(pl, () => window.__music.at(-1)?.paused === false && Math.round(window.__music.at(-1).volume * 100) === 40), JSON.stringify(await music(pl)));
await pl.locator('[data-block-id="go"] button, [data-block-id="go"]').first().click();
await pl.waitForTimeout(300);
eq('the trigger starts its video, still muted', await vid(pl, 'byTrigger'), [false, true]);
eq('a muted video does not hold the music', (await music(pl)).paused, false);
await pl.locator('[data-block-id="byClick"] video').focus();
await pl.keyboard.press('Enter');
await pl.waitForTimeout(200);
eq('a click-to-start video works from the keyboard', (await vid(pl, 'byClick'))[0], false);
await pl.locator('[data-block-id="byClick"] video').click();
await pl.waitForTimeout(200);
eq('and a click pauses it', (await vid(pl, 'byClick'))[0], true);
await until(pl, () => window.__music.at(-1)?.paused === false);
await pl.locator('button:has-text("Next")').first().click();
await pl.locator('[data-block-id="w2"]').waitFor();
await pl.waitForTimeout(400);
eq('the music carries on to the next slide', [(await music(pl)).made, (await music(pl)).paused], [1, false]);
await pl.keyboard.press('Control+Alt+a');
check('Ctrl+Alt+A switches it off', await until(pl, () => window.__music.at(-1).paused));
await pl.getByRole('button', { name: 'Accessibility settings' }).click();
const box = pl.getByLabel('Background audio');
eq('the accessibility menu shows that', await box.isChecked(), false);
await box.check();
check('and switches it on again', await until(pl, () => !window.__music.at(-1).paused));
eq('axe: the player with background audio', await axeViolations(pl), []);
await pl.locator('button:has-text("Back")').first().click();
await pl.locator('[data-block-id="music"]').waitFor();
await pl.locator('[data-block-id="music"] button, [data-block-id="music"]').first().click();
await pl.locator('[data-block-id="hush"] button, [data-block-id="hush"]').first().click();
check('a trigger pauses the music', await until(pl, () => window.__music.at(-1).paused));

// A browser that wants a click before it plays sound.
const strict = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
const shy = await openPlayer(strict, course);
eq('with sound held back, the video starts muted', await vid(shy, 'heard'), [false, true]);
await shy.locator('.player-stage').click({ position: { x: 500, y: 330 } });
await shy.waitForTimeout(300);
eq('and is heard from the first click', await vid(shy, 'heard'), [false, false]);
await shy.locator('[data-block-id="hush"] button, [data-block-id="hush"]').first().click();
check('the music starts too', await until(shy, () => window.__music.at(-1)?.paused === false));
await strict.close();

// ---- in the editor -------------------------------------------------------------
const ed = await editorPage(browser);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const mutate = (code) => ed.evaluate((c) => window.__forgeStore.getState().mutate(new Function('p', c)), code);
const plain = { ...course, backgroundAudio: undefined, variables: [{ id: 'roll', name: 'Roll', type: 'number', defaultValue: 3 }], slides: [
  slide('One', [video('byClick', 20, 20, { src: MP4, startOn: 'click' }), video('loud', 280, 20, { src: MP4, autoplay: true, controls: true }), button('go', 20, 'Go')], [onClick('t1', 'go', { type: 'mathVariable', variableId: 'roll', op: 'random', value: 2, max: 9 })]),
  slide('Two', [block('w2', 'text', 20, 20, 400, 60, { html: '<p>Second</p>', fontSize: 20, color: '#112233' })])] };
const setProject = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
await setProject(plain);
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 'One', layerId: 'One-base', blockId: 'loud', blockIds: [] }));
const side = ed.locator('.sidebar-right');
const start = side.getByLabel('Start', { exact: true });
await start.scrollIntoViewIfNeeded();
const props = async (i) => (await project()).slides[0].layers[0].blocks[i].props;
eq('an autoplaying video reads as automatic and muted', [await start.inputValue(), await side.getByLabel('Muted').isChecked()], ['auto', true]);
await side.getByLabel('Muted').uncheck();
eq('the sound can be turned on', [(await props(1)).autoplay, (await props(1)).muted], [true, false]);
await start.selectOption('trigger');
eq('and the start handed to a trigger', [(await props(1)).autoplay, (await props(1)).startOn], [false, 'trigger']);

await side.getByRole('button', { name: /^Variables/ }).or(side.getByRole('tab', { name: /^Variables/ })).first().click();
await side.getByLabel('Random number each time the course opens').check();
eq('a number can start at random', (await project()).variables[0].random, { min: 1, max: 10 });
await side.getByLabel('To', { exact: true }).fill('20');
eq('between numbers the author picks', (await project()).variables[0].random, { min: 1, max: 20 });

const settings = ed.locator('.cs-root');
await ed.keyboard.press('Control+k');
await ed.keyboard.type('background audio');
await ed.keyboard.press('Enter');
await settings.waitFor();
const wav = (name, s) => ({ name, mimeType: 'audio/wav', buffer: Buffer.from(tone(s, 220).split(',')[1], 'base64') });
await settings.locator('input[type=file]').setInputFiles([wav('Calm.wav', 1), wav('Bright.wav', 2)]);
await settings.getByLabel('Loop').waitFor();
eq('tracks are added in order', (await project()).backgroundAudio.tracks.map((t) => t.name), ['Calm', 'Bright']);
eq('axe: the background audio settings', await axeViolations(ed, '.cs-root'), []);
await settings.getByRole('button', { name: 'Move Bright up' }).click();
await settings.getByLabel('Loop').uncheck();
await settings.getByLabel('Background audio volume').fill('25');
const bg = (await project()).backgroundAudio;
eq('and can be moved and changed', [bg.tracks.map((t) => t.name), bg.loop, bg.volume], [['Bright', 'Calm'], false, 0.25]);
await settings.getByRole('button', { name: 'Done' }).click();

// ---- to a .story file and back --------------------------------------------------
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Media.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).sort();
const tags = (xml, name) => (xml.match(new RegExp(`<${name} [^>]*>`, 'g')) ?? []);
const at = (tag, ...names) => names.map((n) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1]);
const slideXml = (parts) => parts[Object.keys(parts).find((k) => /slides\/slide\d*\.xml$/.test(k) && /<video [^>]*showCtrls/.test(parts[k]))];
const videos = (parts) => tags(slideXml(parts), 'video').filter((t) => /showCtrls=/.test(t));

const made = await save();
check('the report has nothing to say about background audio', !/background audio/i.test(report), report);
const first = await partsOf(made);
const musicOf = (parts) => {
  const at0 = parts['story/story.xml'].indexOf('<backgroundAudio');
  return at0 < 0 ? '' : parts['story/story.xml'].slice(at0);
};
const packed = (parts) => tags(musicOf(parts), 'bgTrack').map((t) => at(t, 'assetG')[0]).map((id) => {
  const clip = tags(parts['story/story.xml'], 'audio').find((t) => at(t, 'g')[0] === id);
  return clip && parts['story/theme/theme.xml'].includes(clip) ? at(clip, 'displayName')[0] : null;
});
eq('a new file gets the background audio, last in story.xml', [/<\/curCtx><backgroundAudio /.test(first['story/story.xml']), /<\/backgroundAudio><\/story>\s*$/.test(first['story/story.xml'])], [true, true]);
eq('with its settings', at(tags(musicOf(first), 'bgPlaylist')[0], 'volPct', 'loop', 'autoPlay'), ['25', 'false', 'true']);
eq('and both tracks, listed in both places', packed(first), ['Bright.mp3', 'Calm.mp3']);
eq('each packed once and named by the story part', [Object.keys(first).filter((k) => /\.mp3$/.test(k)).length, (first['story/_rels/story.xml.rels'].match(/\.mp3"/g) ?? []).length, /Extension="mp3"/.test(first['[Content_Types].xml'])], [2, 2, true]);
eq('the random start is saved', at(tags(first['story/story.xml'], 'var').find((t) => /name="Roll"/.test(t)), 'isRandom', 'randomMin', 'randomMax'), ['true', '1', '20']);
eq('and the trigger that rolls again', at(tags(slideXml(first), 'other').find((t) => /useRandom="true"/.test(t)) ?? '', 'op', 'randomMin', 'randomMax'), ['ass', '2', '9']);
eq('one video waits for a click, the other for a trigger', videos(first).map((t) => at(t, 'play', 'mute')), [['clk', 'false'], ['trig', 'false']]);
eq('the click needs no trigger of its own', (slideXml(first).match(/action="playMedia"/g) ?? []).length, 0);
check('the start Storyline refused is never written', !/play="click"/.test(slideXml(first)));

const back = await open(made);
eq('the background audio comes back', [back.backgroundAudio.tracks.map((t) => t.name), back.backgroundAudio.volume, back.backgroundAudio.loop], [['Bright', 'Calm'], 0.25, false]);
eq('a random start comes back', back.variables.find((v) => v.name === 'Roll').random, { min: 1, max: 20 });
eq('so does the trigger', back.slides[0].triggers.flatMap((t) => t.actions).filter((a) => a.type === 'mathVariable').map((a) => [a.op, a.value, a.max]), [['random', 2, 9]]);
eq('and how each video starts', back.slides[0].layers[0].blocks.filter((b) => b.type === 'video').map((b) => [b.props.autoplay, b.props.startOn, b.props.muted]), [[false, 'click', false], [false, 'trigger', false]]);
eq('saved again unchanged, every part is the same', differ(first, await partsOf(await save())), []);

await mutate('const v = p.slides[0].layers[0].blocks.filter((b) => b.type === "video")[1].props; v.autoplay = true; delete v.startOn; v.muted = true; v.loop = true; p.variables.find((v) => v.name === "Roll").random.max = 6;');
const second = await partsOf(await save());
const strip = (parts) => slideXml(parts).replace(/ verG="[^"]*"/g, '').replace(/(<video [^>]*?) (play|mute|loop)="[^"]*"/g, '$1').replace(/(<video [^>]*?) (play|mute|loop)="[^"]*"/g, '$1').replace(/(<video [^>]*?) (play|mute|loop)="[^"]*"/g, '$1');
eq('a changed video is written in place', at(videos(second)[1], 'play', 'mute', 'loop'), ['auto', 'true', 'true']);
eq('and nothing else on the slide moves', strip(second) === strip(first), true);
eq('the new range is saved', at(tags(second['story/story.xml'], 'var').find((t) => /name="Roll"/.test(t)), 'randomMin', 'randomMax'), ['1', '6']);

// A course opened from Storyline that never had any.
const bare = await JSZip.loadAsync(made);
bare.file('story/story.xml', first['story/story.xml'].replace(/<backgroundAudio .*<\/backgroundAudio>/s, ''), { createFolders: false });
const silent = await bare.generateAsync({ type: 'nodebuffer' });
const quiet = await partsOf(silent);
eq('a course without background audio opens without it', (await open(silent)).backgroundAudio, undefined);
const addMusic = (src, off) => ed.evaluate(([s, o]) => window.__forgeStore.getState().mutate((p) => { p.backgroundAudio = { tracks: [{ id: 'm', name: 'Added', src: s }], volume: 0.6, loop: true, fade: true, duck: true, pauseForVideo: true, autoplay: true, ...(o ? { off: true } : {}) }; }), [src, off]);
await addMusic(tone(1, 550), true);
const muted = await partsOf(await save());
check('audio that is switched off is not added, and the report says so', !musicOf(muted) && /switched off/.test(report), report);
await addMusic(tone(1, 550), false);
const gained = await partsOf(await save());
eq('audio added here goes into the original', [packed(gained), at(tags(musicOf(gained), 'bgPlaylist')[0], 'volPct', 'loop', 'fade', 'dipVol', 'pauseForVid')], [['Added.mp3'], ['60', 'true', 'true', 'true', 'true']]);
eq('and touches no slide or other part', differ(quiet, gained).filter((k) => !/\.mp3$/.test(k)), ['story/_rels/story.xml.rels', 'story/story.xml', 'story/theme/theme.xml']);
check('with nothing to report', !/background audio/i.test(report), report);

// A file that has background audio, in the form Storyline's own files use.
const zip = await JSZip.loadAsync(made);
const g = (n) => `0000000${n}-1111-4222-8333-444444444444`;
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(300, 7)]);
const md5 = require('node:crypto').createHash('md5').update(mp3).digest('hex');
zip.file('story/media/Rmusic.mp3', mp3, { createFolders: false });
let xml = await zip.file('story/story.xml').async('string');
xml = xml.replace(/<backgroundAudio .*<\/backgroundAudio>/s, '').replace('</mediaLst></mediaLst>', `<audio g="${g(1)}" verG="${g(2)}" type="Mp3" displayName="Theme tune.mp3" bytes="${mp3.length}"><md5Checksum><stream>${md5}</stream></md5Checksum></audio></mediaLst></mediaLst>`)
  .replace('</story>', `<backgroundAudio g="${g(3)}" verG="${g(4)}" noBgAudio="false"><playlists><bgPlaylist g="${g(5)}" verG="${g(6)}" name="Playlist 1" volPct="50" loop="true" fade="true" dipVol="false" pauseForVid="true" autoPlay="true"><tracks><bgTrack g="${g(7)}" verG="${g(8)}" assetG="${g(1)}" /></tracks></bgPlaylist></playlists></backgroundAudio></story>`);
zip.file('story/story.xml', xml, { createFolders: false });
const withMusic = await zip.generateAsync({ type: 'nodebuffer' });
const tuned = await open(withMusic);
const { tracks, ...rest } = tuned.backgroundAudio;
eq('background audio opens with its settings', [tracks.map((t) => [t.name, t.src.slice(0, 15)]), rest], [[['Theme tune', 'data:audio/mpeg']], { volume: 0.5, loop: true, fade: true, duck: false, pauseForVideo: true, autoplay: true }]);
const had = await partsOf(withMusic);
eq('and saves back untouched', differ(had, await partsOf(await save())), []);
await ed.evaluate((src) => window.__forgeStore.getState().mutate((p) => { p.backgroundAudio.volume = 0.3; p.backgroundAudio.duck = true; p.backgroundAudio.tracks.unshift({ id: 'new', name: 'Opener', src }); }), tone(1, 440));
const third = await partsOf(await save());
const tail = third['story/story.xml'].slice(third['story/story.xml'].indexOf('<backgroundAudio'));
eq('a change is written where it was', at(tags(tail, 'bgPlaylist')[0], 'volPct', 'loop', 'dipVol'), ['30', 'true', 'true']);
const assets = tags(tail, 'bgTrack').map((t) => at(t, 'assetG')[0]);
eq('with the new track first and the old one kept', [assets.length, assets[1]], [2, g(1)]);
check('the new track is listed and packed', third['story/story.xml'].includes(`<audio g="${assets[0]}"`) && third['story/theme/theme.xml'].includes(`<audio g="${assets[0]}"`)
  && Object.keys(third).filter((k) => !(k in had) && /\.mp3$/.test(k)).length === 1);
eq('and no slide changes', differ(had, third).filter((k) => /slides\//.test(k)), []);
check('the report has nothing left behind', !/background audio/.test(report), report);
await mutate('delete p.backgroundAudio');
const fourth = await partsOf(await save());
eq('taken out, it is switched off and the playlist stays', [at(tags(fourth['story/story.xml'], 'backgroundAudio')[0], 'noBgAudio')[0], tags(fourth['story/story.xml'], 'bgTrack').length], ['true', 1]);

await browser.close();
finish();
