// Captions from speech: Generate captions on a slide's narration and on a
// video, the caption editor in the Slide inspector, and the captions in the
// player. The speech model itself is not downloaded here: a stand-in
// recognizer answers in its place (window.__midlineRecognizer), so this
// covers everything around the model, not the model's hearing.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();

// A 3 second mono WAV (a quiet tone), as a data URL.
const wav = (seconds, rate = 8000) => {
  const n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 6) * 3000), 44 + i * 2);
  return `data:audio/wav;base64,${buf.toString('base64')}`;
};
const sound = wav(3);
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.completion = { mode: 'allSlides' };
  p.slides = [{
    id: 's1', name: 'Narrated', width: 960, height: 540, triggers: [],
    timeline: { duration: 3, autoAdvance: false, narrationSrc: sound },
    layers: [{ id: 'l1', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'vid', type: 'video', name: 'Clip', x: 40, y: 40, w: 320, h: 180, props: { src: sound, controls: true, autoplay: false, loop: false } }
    ] }]
  }];
  return p;
};
const standIn = () => {
  window.__heard = [];
  window.__midlineRecognizer = async (samples, opts) => {
    window.__heard.push({ n: samples.length, language: opts.language });
    return [{ start: 0.2, end: 1.4, text: ' Welcome to the course.' }, { start: 1.5, end: null, text: ' Let us begin.' }, { start: 2.9, end: 3, text: '[MUSIC]' }];
  };
};

const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), make());
await ed.evaluate(standIn);
const slide = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0]);
const cuesOf = (vtt) => [...(vtt ?? '').matchAll(/([\d:.]+) --> ([\d:.]+)\n(.+)/g)].map((m) => [m[1], m[2], m[3]]);

// The issues list says the narrated slide has no captions.
await ed.locator('.rtab', { hasText: 'Inspect' }).click();
await ed.waitForTimeout(300);
const sec = ed.locator('[data-section="slide.captions"]');
await sec.locator('.insp-fold-head').click();
check('the Captions section offers Generate captions for a slide with narration', await sec.getByRole('button', { name: 'Generate captions' }).isVisible());
check('it says the work stays on this computer and what the first run downloads', /not sent anywhere/.test(await sec.locator('.caption-maker .hint').textContent()) && /speech model/.test(await sec.locator('.caption-maker .hint').textContent()));
eq('axe: Captions section before generating', await axeViolations(ed, '[data-section="slide.captions"]'), []);

await sec.getByRole('button', { name: 'Generate captions' }).click();
await ed.waitForFunction(() => /captions written/.test(document.querySelector('.caption-maker-status')?.textContent ?? ''), null, { timeout: 15000 });
const heard = await ed.evaluate(() => window.__heard);
check('the recognizer got the narration as 16 kHz sound (3 seconds, one piece)', heard.length === 1 && Math.abs(heard[0].n - 48000) < 400 && heard[0].language === 'en', JSON.stringify(heard));
eq('the captions are written to the slide, timed, with the [MUSIC] note left out', cuesOf((await slide()).timeline.captionsVtt), [['00:00.200', '00:01.400', 'Welcome to the course.'], ['00:01.500', '00:03.000', 'Let us begin.']]);
check('the status says how many and asks for a read-through', /^2 captions written\. Read them through/.test(await sec.locator('.caption-maker-status').textContent()), await sec.locator('.caption-maker-status').textContent());
eq('the editor lists both captions', await sec.locator('.caption-row').count(), 2);
check('the button now says Generate again', await sec.getByRole('button', { name: 'Generate again' }).isVisible());

// Editing: fix a word, move a time, remove and add.
const text1 = sec.getByLabel('Caption 1 text');
await text1.fill('Welcome to the phishing course.');
await text1.blur();
await ed.waitForTimeout(200);
eq('a corrected caption is saved when the field is left', cuesOf((await slide()).timeline.captionsVtt)[0][2], 'Welcome to the phishing course.');
await sec.getByLabel('Caption 1 ends at (seconds)').fill('1.2');
await ed.waitForTimeout(200);
eq('a caption\'s end time can be changed', cuesOf((await slide()).timeline.captionsVtt)[0][1], '00:01.200');
await ed.waitForTimeout(500);
await sec.getByRole('button', { name: 'Add caption' }).click();
await ed.waitForTimeout(200);
eq('Add caption puts one after the last', cuesOf((await slide()).timeline.captionsVtt)[2], ['00:03.000', '00:06.000', 'New caption']);
await ed.waitForTimeout(500);
await sec.getByRole('button', { name: 'Remove caption 3' }).click();
await ed.waitForTimeout(200);
eq('a caption can be removed', cuesOf((await slide()).timeline.captionsVtt).length, 2);
// Emptying a caption's text and leaving the field removes it; undo restores.
await ed.waitForTimeout(500);
const text2 = sec.getByLabel('Caption 2 text');
await text2.fill('');
check('an emptied caption stays while it is being retyped', (await sec.locator('.caption-row').count()) === 2);
await text2.blur();
await ed.waitForTimeout(200);
eq('and goes when the field is left empty', cuesOf((await slide()).timeline.captionsVtt).length, 1);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(300);
eq('undo brings it back', cuesOf((await slide()).timeline.captionsVtt).length, 2);
eq('axe: Captions section with captions', await axeViolations(ed, '[data-section="slide.captions"]'), []);

// A caption file replaces what is there.
const dir = mkdtempSync(join(tmpdir(), 'cc-'));
writeFileSync(join(dir, 'c.srt'), '1\r\n00:00:00,500 --> 00:00:02,000\r\nFrom the file\r\n');
await sec.getByLabel('Open a caption file').setInputFiles(join(dir, 'c.srt'));
await ed.waitForTimeout(400);
eq('an .srt file is opened as captions', cuesOf((await slide()).timeline.captionsVtt), [['00:00.500', '00:02.000', 'From the file']]);

// Language is passed on and remembered.
await sec.getByLabel('Language spoken').selectOption('es');
await ed.waitForTimeout(500);
await sec.getByRole('button', { name: 'Generate again' }).click();
await ed.waitForFunction(() => window.__heard.length === 2, null, { timeout: 15000 });
await ed.waitForFunction(() => /captions written/.test(document.querySelector('.caption-maker-status')?.textContent ?? ''), null, { timeout: 15000 });
eq('the chosen language goes to the recognizer, and generating again replaces the captions', [(await ed.evaluate(() => window.__heard[1].language)), cuesOf((await slide()).timeline.captionsVtt).length], ['es', 2]);
await sec.getByLabel('Language spoken').selectOption('en');

// A video: captions from its own sound, written to the video.
await ed.locator('[data-block-id="vid"]').click();
await ed.waitForTimeout(400);
const right = ed.locator('.sidebar-right');
await right.getByRole('button', { name: 'Generate captions' }).scrollIntoViewIfNeeded();
await right.getByRole('button', { name: 'Generate captions' }).click();
await ed.waitForFunction(() => window.__heard.length === 3, null, { timeout: 15000 });
await ed.waitForFunction(() => Boolean(window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.captionsVtt), null, { timeout: 15000 });
const vp = (await slide()).layers[0].blocks[0].props;
eq('a video gets its captions, with the language set', [cuesOf(vp.captionsVtt).length, vp.captionsLang, vp.captionsLabel], [2, 'en', 'English']);

// When the speech model can't be fetched, the author is told, and nothing changes.
await ed.evaluate(() => { delete window.__midlineRecognizer; });
await ed.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
const before = vp.captionsVtt;
await right.getByRole('button', { name: 'Generate again' }).click();
await right.getByRole('alert').waitFor({ timeout: 20000 });
check('a failed model download says so', /speech model could not be downloaded/.test(await right.getByRole('alert').textContent()), await right.getByRole('alert').textContent());
eq('and the captions are left as they were', (await slide()).layers[0].blocks[0].props.captionsVtt, before);
check('the button is ready to try again', await right.getByRole('button', { name: 'Generate again' }).isEnabled());
await ed.context().close();

// Light theme: the section reads well there too.
const light = await editorPage(browser, { width: 1500, height: 900 }, 'light');
await light.evaluate((p) => window.__forgeStore.getState().setProject(p), (() => { const p = make(); p.slides[0].timeline.captionsVtt = 'WEBVTT\n\n00:00.200 --> 00:01.400\nWelcome to the course.\n'; return p; })());
await light.locator('.rtab', { hasText: 'Inspect' }).click();
await light.waitForTimeout(300);
if (!(await light.locator('[data-section="slide.captions"] .caption-row').count())) await light.locator('[data-section="slide.captions"] .insp-fold-head').click();
await light.waitForTimeout(200);
eq('axe: Captions section, light', await axeViolations(light, '[data-section="slide.captions"]'), []);
await light.context().close();

// ---- the player shows the generated captions --------------------------------------
const p = make();
p.slides[0].timeline.captionsVtt = 'WEBVTT\n\n00:00.200 --> 00:01.400\nWelcome to the course.\n\n00:01.500 --> 00:03.000\nLet us begin.\n';
p.slides[0].layers[0].blocks = [];
const pl = await playerPage(browser, p);
await pl.waitForSelector('.player-captions', { timeout: 8000 }).catch(() => {});
if (!(await pl.locator('.player-captions').count())) {
  const cc = pl.getByRole('button', { name: /caption/i }).first();
  if (await cc.count()) await cc.click();
  const play = pl.getByRole('button', { name: /^Play/ }).first();
  if (await play.count()) await play.click();
}
await pl.waitForFunction(() => /Welcome to the course|Let us begin/.test(document.querySelector('.player-captions')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
check('the player shows the captions while the slide plays', /Welcome to the course|Let us begin/.test((await pl.locator('.player-captions').textContent().catch(() => '')) ?? ''));

await browser.close();
finish();
