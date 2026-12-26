// Pictures and sound effects from AI services. The services are stood in for:
// no request leaves the machine.
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser, { width: 1400, height: 950 });
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
const PNG = await ed.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); g.fillStyle = 'teal'; g.fillRect(0, 0, 300, 200); return c.toDataURL('image/png').split(',')[1]; });
const sent = [];
let refuse = true;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
await ed.context().route(/api\.openai\.com|api\.elevenlabs\.io|generativelanguage/, async (route) => {
  const req = route.request();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  sent.push({ url: req.url(), body: req.postDataJSON() });
  if (req.url().includes('elevenlabs')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'audio/mpeg' }, body: Buffer.alloc(400, 1) });
  if (refuse) return route.fulfill({ status: 401, headers: cors, json: { error: { message: 'Incorrect API key' } } });
  return route.fulfill({ status: 200, headers: cors, json: { data: [{ b64_json: PNG }] } });
});
const blocks = (type) => ed.evaluate((t) => { const st = window.__forgeStore.getState(); return st.project.slides.find((s) => s.id === st.selection.slideId).layers.flatMap((l) => l.blocks).filter((b) => b.type === t); }, type);
const run = async (words) => { await ed.keyboard.press('Control+k'); await ed.waitForTimeout(300); await ed.keyboard.type(words); await ed.waitForTimeout(300); await ed.keyboard.press('Enter'); };
const dialog = ed.getByRole('dialog');

// ---- a picture ----
await run('make a picture with ai');
await dialog.waitFor();
const make = dialog.getByRole('button', { name: 'Make the picture' });
await dialog.getByLabel('Describe the picture').fill('A red kite');
check('nothing is sent without a key', await make.isDisabled());
await dialog.getByLabel('API key').pressSequentially('test-value');
check('the key box stays open while typing', await dialog.getByLabel('API key').isVisible());
eq('axe: the picture dialog', await axeViolations(ed, '[role=dialog]'), []);
if (process.env.SHOTS) await ed.screenshot({ path: `${process.env.SHOTS}/ai-picture.png` });
await make.click();
await dialog.getByRole('alert').waitFor();
check('a refused key is explained', /key/i.test(await dialog.getByRole('alert').innerText()), await dialog.getByRole('alert').innerText());
refuse = false;
const before = (await blocks('image')).length;
await make.click();
await dialog.getByAltText('The picture that was made').waitFor();
eq('only the description goes', sent.at(-1).body, { model: 'gpt-image-2.6-flare', prompt: 'A red kite', size: '1536x1024', output_format: 'jpeg' });
await dialog.getByLabel('Alt text').fill('A kite in the sky');
await dialog.getByRole('button', { name: 'Add to the slide' }).click();
await dialog.waitFor({ state: 'hidden' });
const images = await blocks('image');
const pic = images.at(-1);
eq('it is on the slide with its alt text and credit', [images.length - before, pic.props.alt, pic.props.credit], [1, 'A kite in the sky', 'Made with AI (OpenAI, gpt-image-2.6-flare)']);
check('in its own shape', Math.abs(pic.w / pic.h - 1.5) < 0.02, `${pic.w}x${pic.h}`);
check('the key is not in the course', !(await ed.evaluate(() => JSON.stringify(window.__forgeStore.getState().project))).includes('test-value'));

// ---- a sound ----
await run('make a sound effect with ai');
await dialog.waitFor();
await dialog.getByLabel('Describe the sound').fill('A bell');
await dialog.getByLabel('API key').fill('test-value');
await dialog.getByLabel(/^Seconds/).fill('2');
eq('axe: the sound dialog', await axeViolations(ed, '[role=dialog]'), []);
await dialog.getByRole('button', { name: 'Make the sound' }).click();
await dialog.locator('audio').waitFor();
eq('what is sent', sent.at(-1).body, { text: 'A bell', model_id: 'eleven_text_to_sound_v3', duration_seconds: 2 });
await dialog.getByRole('button', { name: 'Add to the slide' }).click();
const sound = (await blocks('audio')).at(-1);
check('it is on the slide', sound.name === 'A bell' && sound.props.src.startsWith('data:audio/mpeg'));
eq('no page errors', errors, []);
await browser.close();
finish();
