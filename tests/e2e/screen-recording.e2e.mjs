// Screen recording: Insert > Video > Record the screen. The browser's
// share picker can't be driven here, so a moving canvas stands in for the
// shared screen; the microphone is Chromium's fake device. Everything after
// the picker (recording, mixing, the length fix, adding to the slide) is real.
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

const standIn = () => {
  window.__shares = [];
  window.__micAsked = 0;
  const realMic = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (c) => { window.__micAsked++; return realMic(c); };
  navigator.mediaDevices.getDisplayMedia = async (opts) => {
    if (window.__refuse) { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; }
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    const g = c.getContext('2d');
    let n = 0;
    const timer = setInterval(() => { g.fillStyle = `hsl(${(n += 7) % 360} 70% 50%)`; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fff'; g.fillRect((n * 3) % 600, 150, 40, 40); }, 33);
    const stream = c.captureStream(30);
    stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(timer));
    window.__shares.push({ stream, opts });
    return stream;
  };
};

const ed = await editorPage(browser, { width: 1280, height: 860 });
await ed.context().grantPermissions(['microphone']);
await ed.evaluate(standIn);
const blocks = () => ed.evaluate(() => { const st = window.__forgeStore.getState(); const s = st.project.slides.find((x) => x.id === st.selection.slideId); return s.layers.flatMap((l) => l.blocks).filter((b) => b.type === 'video').map((b) => ({ id: b.id, name: b.name, w: b.w, h: b.h, controls: b.props.controls, kind: b.props.src.slice(0, 23), selected: st.selection.blockId === b.id })); });
const lengthOf = (page, id) => page.evaluate(async (bid) => {
  const st = window.__forgeStore.getState();
  const b = st.project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((x) => x.id === bid);
  const v = document.createElement('video');
  v.muted = true;
  await new Promise((r) => { v.onloadedmetadata = r; v.onerror = r; v.src = b.props.src; });
  return { seconds: v.duration, w: v.videoWidth, h: v.videoHeight };
}, id);
const before = await blocks();
const fit = await ed.evaluate(() => { const st = window.__forgeStore.getState(); const s = st.project.slides.find((x) => x.id === st.selection.slideId); const k = Math.min(1, s.width * 0.6 / 640, s.height * 0.6 / 360); return { w: Math.round(640 * k), h: Math.round(360 * k) }; });
const past0 = await ed.evaluate(() => window.__forgeStore.getState().past.length);
const dialog = ed.getByRole('dialog');

await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.rbn-mbtn', { hasText: 'Video' }).click();
await ed.getByRole('menuitem', { name: 'Record the screen' }).click();
await dialog.getByRole('button', { name: 'Start recording' }).waitFor();
eq('the recorder passes axe before a take', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByLabel('Record my voice with the microphone').check();
await dialog.getByRole('button', { name: 'Start recording' }).click();
await dialog.getByRole('button', { name: 'Stop recording' }).waitFor();
eq('the browser is asked for a screen with its sound, and for the microphone', await ed.evaluate(() => [window.__shares.length, window.__shares[0].opts.audio, Boolean(window.__shares[0].opts.video), window.__micAsked]), [1, true, true, 1]);
await ed.waitForTimeout(2300);
const clock = await dialog.locator('.screen-rec-clock').innerText();
check('the clock and the size run while recording', /0:0[23]/.test(clock) && /KB|MB/.test(clock), clock);
eq('the recorder passes axe during a take', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('button', { name: 'Stop recording' }).click();
await dialog.getByRole('button', { name: 'Add to this slide' }).waitFor();
check('sharing stops when the take ends', await ed.evaluate(() => window.__shares[0].stream.getTracks().every((t) => t.readyState === 'ended')));
const said = await dialog.locator('.ai-status').innerText();
check('the take says how long and how big it is', /^0:0[2-6] long, [\d.]+ (KB|MB)\./.test(said), said);
const preview = await dialog.locator('video').evaluate(async (v) => { if (v.readyState < 1) await new Promise((r) => { v.onloadedmetadata = r; }); return { seconds: v.duration, w: v.videoWidth }; });
check('the take knows its own length, so it can be scrubbed', Number.isFinite(preview.seconds) && preview.seconds > 1.8 && preview.seconds < 7 && preview.w === 640, JSON.stringify(preview));
eq('the recorder passes axe on the take', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('button', { name: 'Add to this slide' }).click();
await dialog.waitFor({ state: 'detached' });
const after = await blocks();
const added = after.find((b) => !before.some((x) => x.id === b.id));
eq('the take is added as a video, sized to its shape, with controls, and selected', { ...added, id: '', kind: added.kind.slice(0, 16) }, { id: '', name: 'Screen recording', w: fit.w, h: fit.h, controls: true, kind: 'data:video/webm;', selected: true });
check('the address of the video is a plain one a browser can read', added.kind === 'data:video/webm;base64,', added.kind);
eq('one undo step', (await ed.evaluate(() => window.__forgeStore.getState().past.length)) - past0, 1);
const kept = await lengthOf(ed, added.id);
check('the video in the course knows its length too', Number.isFinite(kept.seconds) && kept.seconds > 1.8 && kept.w === 640 && kept.h === 360, JSON.stringify(kept));
const heard = await ed.evaluate(async (bid) => {
  const st = window.__forgeStore.getState();
  const b = st.project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((x) => x.id === bid);
  const ctx = new AudioContext();
  try { const buf = await ctx.decodeAudioData(await (await fetch(b.props.src)).arrayBuffer()); let peak = 0; const ch = buf.getChannelData(0); for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i])); return peak; } catch { return -1; } finally { await ctx.close(); }
}, added.id);
check('the microphone is in the recording', heard > 0.001, String(heard));

// Stop sharing from the browser, then straight into the video editor.
await ed.keyboard.press('Control+k'); await ed.keyboard.type('record the screen'); await ed.waitForTimeout(200); await ed.keyboard.press('Enter');
await dialog.getByRole('button', { name: 'Start recording' }).click();
await dialog.getByRole('button', { name: 'Stop recording' }).waitFor();
await ed.waitForTimeout(1500);
await ed.evaluate(() => window.__shares[1].stream.getVideoTracks()[0].dispatchEvent(new Event('ended')));
await dialog.getByRole('button', { name: 'Add and trim' }).waitFor();
check('the browser\'s own Stop sharing ends the take', true);
await dialog.getByRole('button', { name: 'Record again' }).click();
await dialog.getByRole('button', { name: 'Start recording' }).click();
await dialog.getByRole('button', { name: 'Stop recording' }).waitFor();
await ed.waitForTimeout(1300);
await dialog.getByRole('button', { name: 'Stop recording' }).click();
await dialog.getByRole('button', { name: 'Add and trim' }).click();
await dialog.getByRole('button', { name: 'Save' }).waitFor();
const editor = await dialog.locator('.ai-status').innerText();
check('Add and trim opens the video editor on the new take, with its length', /^The file is [12]\.\d s long\./.test(editor), editor);
await dialog.getByRole('button', { name: 'Cancel' }).click();
eq('Record again threw the earlier take away: two recordings on the slide', (await blocks()).length - before.length, 2);

// Closing the share picker.
await ed.evaluate(() => { window.__refuse = true; });
await ed.keyboard.press('Control+k'); await ed.keyboard.type('record the screen'); await ed.waitForTimeout(200); await ed.keyboard.press('Enter');
await dialog.getByRole('button', { name: 'Start recording' }).click();
await dialog.getByRole('alert').waitFor();
check('closing the picker is explained, and Start is offered again', (await dialog.getByRole('alert').innerText()).startsWith('Nothing was shared') && await dialog.getByRole('button', { name: 'Start recording' }).isEnabled());
await dialog.getByRole('button', { name: 'Close' }).last().click();

// A browser that can't record the screen.
await ed.evaluate(() => { navigator.mediaDevices.getDisplayMedia = undefined; });
await ed.keyboard.press('Control+k'); await ed.keyboard.type('record the screen'); await ed.waitForTimeout(200); await ed.keyboard.press('Enter');
await dialog.waitFor();
check('a browser that can\'t record says so', (await dialog.innerText()).includes("This browser can't record the screen") && await dialog.getByRole('button', { name: 'Start recording' }).count() === 0);
await ed.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate(standIn);
await light.keyboard.press('Control+k'); await light.keyboard.type('record the screen'); await light.waitForTimeout(200); await light.keyboard.press('Enter');
const ld = light.getByRole('dialog');
await ld.getByRole('button', { name: 'Start recording' }).waitFor();
eq('light: the recorder passes axe before a take', await axeViolations(light, '[role="dialog"]'), []);
await ld.getByRole('button', { name: 'Start recording' }).click();
await ld.getByRole('button', { name: 'Stop recording' }).waitFor();
await light.waitForTimeout(1200);
eq('light: the recorder passes axe during a take', await axeViolations(light, '[role="dialog"]'), []);
await ld.getByRole('button', { name: 'Stop recording' }).click();
await ld.getByRole('button', { name: 'Add to this slide' }).waitFor();
eq('light: the recorder passes axe on the take', await axeViolations(light, '[role="dialog"]'), []);
await light.context().close();

await finish(browser);
