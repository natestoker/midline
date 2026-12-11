// The audio editor: volume and cleanup for an audio object and for a
// slide's narration, heard before saving and saved as one undo step.
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';

// A 16 kHz recording: 0.5 s of faint hiss, 1 s of a 220 Hz tone at 30%, 0.7 s of hiss.
function wav() {
  const rate = 16000, n = Math.round(rate * 2.2);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647;
    const hiss = (seed / 2147483647 * 2 - 1) * 0.003;
    const t = i / rate;
    const v = t >= 0.5 && t < 1.5 ? 0.3 * Math.sin(2 * Math.PI * 220 * t) + hiss : hiss;
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2);
  }
  return `data:audio/wav;base64,${buf.toString('base64')}`;
}
const WAV = wav();

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  const audio = { ...f.createBlock('audio', 60, 60), id: 'snd', name: 'Voice', timing: { start: 1 } };
  audio.props = { ...audio.props, src: WAV, label: 'Voice clip' };
  p.slides = [
    { id: 's1', name: 'Clip', width: 960, height: 540, triggers: [], timeline: { duration: 6, autoAdvance: false }, layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [audio] }] },
    { id: 's2', name: 'Narrated', width: 960, height: 540, triggers: [], timeline: { duration: 3, autoAdvance: false, narrationSrc: WAV }, layers: [{ id: 's2_base', name: 'Base layer', visibleByDefault: true, blocks: [] }] },
    { id: 's3', name: 'Quiet', width: 960, height: 540, triggers: [], layers: [{ id: 's3_base', name: 'Base layer', visibleByDefault: true, blocks: [] }] }
  ];
  return p;
};
// Length and loudest point of a saved sound, read back in the page.
const measure = (page, src) => page.evaluate(async (url) => {
  const ctx = new AudioContext();
  const b = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  await ctx.close();
  const ch = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  return { seconds: b.duration, peak };
}, src);

const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: 'snd', blockIds: [] }); }, make());
await ed.waitForTimeout(400);
const block = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0]);
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const dialog = ed.getByRole('dialog');
const status = () => dialog.locator('.ai-status').innerText();

// ---- an audio object -------------------------------------------------------------
const open = ed.locator('.sidebar-right').getByRole('button', { name: 'Edit audio' });
await open.scrollIntoViewIfNeeded();
await open.click();
await dialog.getByRole('button', { name: 'Listen' }).waitFor();
check('the editor opens on the selected audio and says how long it is', (await status()).startsWith('2.2 s long. Loudest point: 30% of full level.'), await status());
check('Save waits for a change', await dialog.getByRole('button', { name: 'Save' }).isDisabled());
eq('the audio editor passes axe', await axeViolations(ed, '[role="dialog"]'), []);
check('the recording is drawn', await dialog.locator('canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 500; }));

await dialog.getByRole('button', { name: 'Loudest without distortion' }).click();
check('Loudest without distortion raises the volume to just under full level', /29\d%/.test(await dialog.locator('output').innerText()) && (await status()).includes('Loudest point: 89%'), await status());
await dialog.getByLabel('Volume').fill('400');
check('too much volume is called out', (await status()).includes('more than the recording can take'));
await dialog.getByRole('button', { name: 'Reset' }).click();
check('Reset puts everything back', (await dialog.locator('output').innerText()) === '100%' && await dialog.getByRole('button', { name: 'Save' }).isDisabled());

await dialog.getByLabel('Trim silence from the start and end').check();
const said = await status();
check('trimming shows the new length and what happens on the timeline', /2\.2 s long, 1\.[12] s after trimming/.test(said) && /0\.[34] s of silence comes off the start, so its bar on the timeline will start that much later/.test(said), said);
await dialog.getByLabel('Cut low rumble (hum, desk bumps, air conditioning)').check();
await dialog.getByLabel('Quiet the background between words').check();
await dialog.getByLabel('Fade out (s)').fill('0.1');
await dialog.getByRole('button', { name: 'Loudest without distortion' }).click();
await dialog.getByRole('button', { name: 'Listen' }).click();
check('Listen plays the result, and can be stopped', await dialog.getByRole('button', { name: 'Stop' }).isVisible());
await dialog.getByRole('button', { name: 'Stop' }).click();
await dialog.getByRole('button', { name: 'Listen' }).waitFor();
await dialog.getByRole('button', { name: 'Save' }).click();
await dialog.waitFor({ state: 'detached' });
const saved = await block();
check('Save replaces the sound with an MP3', saved.props.src.startsWith('data:audio/mpeg;base64,'));
const m = await measure(ed, saved.props.src);
check('the saved sound is trimmed and loud', m.seconds > 1.1 && m.seconds < 1.45 && m.peak > 0.7 && m.peak <= 1, JSON.stringify(m));
check('its bar starts later by the silence that was cut, so the words stay put', saved.timing.start > 1.3 && saved.timing.start < 1.45, String(saved.timing.start));
eq('one undo step', await past(), 1);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('Undo brings the old sound and its place back', [(await block()).props.src === WAV, (await block()).timing.start], [true, 1]);

// ---- a slide's narration ---------------------------------------------------------
const palette = async () => { await ed.keyboard.press('Control+k'); await ed.keyboard.type('narration audio'); await ed.waitForTimeout(200); await ed.keyboard.press('Enter'); };
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's2' }));
await ed.waitForTimeout(200);
await palette();
await dialog.getByRole('button', { name: 'Listen' }).waitFor();
check('narration keeps its start: only the end can be trimmed', await dialog.getByLabel('Trim silence from the end').isVisible() && await dialog.getByLabel('Trim silence from the start and end').count() === 0 && (await dialog.innerText()).includes('Silence at the start of narration is kept'));
eq('the narration editor passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByLabel('Volume').fill('50');
await dialog.getByLabel('Trim silence from the end').check();
await dialog.getByRole('button', { name: 'Save' }).click();
await dialog.waitFor({ state: 'detached' });
const nsrc = await ed.evaluate(() => window.__forgeStore.getState().project.slides[1].timeline.narrationSrc);
const nm = await measure(ed, nsrc);
check('the narration is saved quieter, with its start kept and its end trimmed', nsrc.startsWith('data:audio/mpeg') && nm.peak > 0.1 && nm.peak < 0.2 && nm.seconds > 1.5 && nm.seconds < 1.85, JSON.stringify(nm));

// A slide with no narration.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's3' }));
await ed.waitForTimeout(200);
await palette();
await dialog.waitFor();
check('a slide with no narration says so', (await dialog.innerText()).includes('This slide has no narration to edit.'));
await dialog.getByRole('button', { name: 'Close' }).last().click();
await ed.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's2' }); }, make());
await light.waitForTimeout(300);
await light.keyboard.press('Control+k'); await light.keyboard.type('narration audio'); await light.waitForTimeout(200); await light.keyboard.press('Enter');
await light.getByRole('dialog').getByRole('button', { name: 'Listen' }).waitFor();
eq('light: the audio editor passes axe', await axeViolations(light, '[role="dialog"]'), []);
await light.context().close();

await finish(browser);
