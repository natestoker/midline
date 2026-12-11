// Publish to video: the course plays by itself, edge to edge, while the tab
// is recorded, and the result downloads as a video file. The test browser
// can't capture a real tab, so a moving canvas stands in for the tab's
// picture; the self-playing course, the recording and the file are real.
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';
import { statSync } from 'fs';

const browser = await launch();
const f = await factory();
const slide = (id, blocks = [], extra = {}) => ({ id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }], ...extra });
const make = () => {
  const p = f.createDemoProject();
  p.title = 'Ladder Safety';
  p.banks = [];
  p.variables = [];
  p.slides = [
    slide('one', [{ ...f.createBlock('text', 100, 100), id: 't1' }]),
    slide('two', [{ ...f.createBlock('shape', 100, 100), id: 's2', timing: { start: 0.5 } }], { timeline: { duration: 2, autoAdvance: false } }),
    slide('pop', [], { lightbox: true }),
    slide('three', [{ ...f.createBlock('button', 100, 100), id: 'b3' }])
  ];
  return p;
};
const standIn = () => {
  window.__shares = [];
  window.__told = [];
  window.addEventListener('message', (e) => { if (e.data?.source === 'midline-video') window.__told.push(e.data.done ? 'done' : `${e.data.slide}/${e.data.of} ${e.data.name}`); });
  navigator.mediaDevices.getDisplayMedia = async (opts) => {
    if (window.__refuse) { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; }
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    const g = c.getContext('2d');
    let n = 0;
    const timer = setInterval(() => { g.fillStyle = `hsl(${(n += 5) % 360} 60% 45%)`; g.fillRect(0, 0, 640, 360); }, 33);
    const stream = c.captureStream(30);
    stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(timer));
    window.__shares.push({ stream, opts });
    return stream;
  };
};
const openIt = async (page) => { await page.keyboard.press('Control+k'); await page.keyboard.type('publish to video'); await page.waitForTimeout(200); await page.keyboard.press('Enter'); };

const ed = await editorPage(browser, { width: 1280, height: 800 });
await ed.evaluate(standIn);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), make());
await ed.waitForTimeout(300);
const dialog = ed.getByRole('dialog', { name: 'Publish to video' });
const status = () => dialog.locator('.ai-status').first().innerText();

await openIt(ed);
await dialog.getByRole('button', { name: 'Start recording' }).waitFor();
check('it says how many slides and about how long', (await status()).startsWith('3 slides, about 0:12.'), await status());
await dialog.getByLabel('Seconds on a slide that has no timeline').fill('1');
check('the length follows the seconds chosen for slides with no timeline', (await status()).startsWith('3 slides, about 0:04.'), await status());
eq('the dialog passes axe', await axeViolations(ed, '[role="dialog"]'), []);

await dialog.getByRole('button', { name: 'Start recording' }).click();
const stage = ed.locator('.video-pub-stage');
await stage.waitFor();
eq('the browser is asked for this tab, with its sound', await ed.evaluate(() => { const o = window.__shares[0].opts; return [o.preferCurrentTab, o.audio, o.video.cursor]; }), [true, true, 'never']);
const course = ed.frameLocator('.video-pub-frame');
await course.locator('.player-stage').waitFor();
const look = await ed.evaluate(() => {
  const stageEl = document.querySelector('.video-pub-stage'), fr = document.querySelector('.video-pub-frame');
  const s = stageEl.getBoundingClientRect(), r = fr.getBoundingClientRect();
  const doc = fr.contentDocument;
  const shown = (sel) => [...doc.querySelectorAll(sel)].some((el) => el.getClientRects().length > 0);
  const ps = doc.querySelector('.player-stage').getBoundingClientRect();
  return { covers: s.width === innerWidth && s.height === innerHeight, shape: r.width / r.height, video: doc.querySelector('.player').classList.contains('player-video'), chrome: shown('.player-controls, .player-topbar, .player-hamburger, .player-titlebar, .player-extras, .player-chrome-bar'), fills: ps.width / r.width };
});
check('the course covers the tab, in the shape of its slides', look.covers && Math.abs(look.shape - 960 / 540) < 0.01, JSON.stringify(look));
check('the course plays with no player frame, edge to edge', look.video && !look.chrome && look.fills > 0.98, JSON.stringify(look));
await dialog.getByRole('button', { name: 'Download video' }).waitFor({ timeout: 15000 });
eq('the course played every slide by itself, in order, skipping the lightbox slide, and said when it ended', await ed.evaluate(() => window.__told), ['1/3 one', '2/3 two', '3/3 three', 'done']);
check('the overlay is gone and sharing has stopped', (await stage.count()) === 0 && await ed.evaluate(() => window.__shares[0].stream.getTracks().every((t) => t.readyState === 'ended')));
const lead = await dialog.locator('.ai-lead').innerText();
check('it says the whole course was recorded', lead.startsWith('The whole course was recorded.'), lead);
const said = await status();
check('it says how long and how big the video is, and its kind', /^0:0[4-7] long, [\d.]+ (KB|MB), (WebM|MP4)\./.test(said), said);
const preview = await dialog.locator('video').evaluate(async (v) => { if (v.readyState < 1) await new Promise((r) => { v.onloadedmetadata = r; }); return v.duration; });
check('the video knows its own length', Number.isFinite(preview) && preview > 4 && preview < 8, String(preview));
eq('the result passes axe', await axeViolations(ed, '[role="dialog"]'), []);
const [download] = await Promise.all([ed.waitForEvent('download'), dialog.getByRole('button', { name: 'Download video' }).click()]);
check('the file is named for the course', /^ladder-safety\.(webm|mp4)$/.test(download.suggestedFilename()), download.suggestedFilename());
check('the file kind on the label matches the file', said.includes(download.suggestedFilename().endsWith('mp4') ? 'MP4' : 'WebM'));
check('and it is a real file', statSync(await download.path()).size > 20000);
eq('the course in the editor is untouched', await ed.evaluate(() => { const s = window.__forgeStore.getState(); return [s.project.slides.length, s.project.slides[0].timeline ?? null, s.past.length]; }), [4, null, 0]);

// Stopping early with Esc keeps what was recorded, and the dialog stays open.
await dialog.getByRole('button', { name: 'Record again' }).click();
await dialog.getByLabel('Seconds on a slide that has no timeline').fill('6');
await dialog.getByRole('button', { name: 'Start recording' }).click();
await stage.waitFor();
await course.locator('.player-stage').waitFor();
await ed.waitForTimeout(1600);
await ed.keyboard.press('Escape');
await dialog.getByRole('button', { name: 'Download video' }).waitFor();
const early = await dialog.locator('.ai-lead').innerText();
check('Esc stops early and keeps the video', early.startsWith('The recording was stopped early, on slide 1 of 3.'), early);
await dialog.getByRole('button', { name: 'Close' }).last().click();

// Closing the share picker.
await ed.evaluate(() => { window.__refuse = true; });
await openIt(ed);
await dialog.getByRole('button', { name: 'Start recording' }).click();
await dialog.getByRole('alert').waitFor();
check('closing the picker is explained and nothing covers the tab', (await dialog.getByRole('alert').innerText()).startsWith('Nothing was shared') && (await stage.count()) === 0);
await dialog.getByRole('button', { name: 'Close' }).last().click();

// From the Publish dialog.
await ed.getByRole('button', { name: 'Publish', exact: true }).click();
await ed.getByRole('button', { name: 'Publish to video' }).click();
check('the Publish dialog leads here too', await dialog.getByRole('button', { name: 'Start recording' }).isVisible());
await ed.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate(standIn);
await openIt(light);
await light.getByRole('dialog').getByRole('button', { name: 'Start recording' }).waitFor();
eq('light: the dialog passes axe', await axeViolations(light, '[role="dialog"]'), []);
await light.context().close();

await finish(browser);
