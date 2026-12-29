// The AI assistant on a 3D model, in the real editor with a stubbed Claude:
// hotspots it places blind land on the model's surface in the same step
// (and it hears where); a view facing a hotspot is a real close-up that the
// player flies to when the hotspot is clicked; get_slide says which
// hotspots float and put_hotspots_on_model fixes them in one request; a
// zoom the camera would ignore is refused with how to close in. Then
// pictures in the chat: attach, paste and drop, sent to Claude as images,
// kept out of the project and storage, and a model that cannot see them
// (Qwen3 8B in Ollama) says so and does not send.
import { axeViolations, check, eq, finish, launch, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const F = 1 / Math.sqrt(3); // the cube's faces after Midline scales it to radius 1
const near = (a, b, tol = 0.01) => !!a && a.every((x, i) => Math.abs(x - b[i]) < tol);
// A 2 by 2 red PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP4z8DwHwyBNIQDBgCnTwX7m7BPnQAAAABJRU5ErkJggg==';

const page = await editorPage(browser);
const model = () => page.evaluate((bid) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props;
  return null;
}, bid);
const bid = await page.evaluate((s) => window.__forgeStore.getState().addBlock('model3d', (b) => { b.props.src = s; b.props.format = 'glb'; b.props.alt = 'Cube'; b.props.background = '#e9eef2'; }), src);
await page.waitForSelector('.stage-block img.m3d-poster', { timeout: 30000 });

// Claude, answered here: each turn gets a list of replies, in order.
async function script(list) {
  await page.evaluate((list) => {
    window.__seen = [];
    window.__midlineAssistant = async (request) => {
      window.__seen.push(request);
      const next = list[window.__seen.length - 1] ?? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] };
      return { id: 'm', type: 'message', role: 'assistant', model: request.model, ...next };
    };
  }, list);
}
const words = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
const use = (id, name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] });
const results = () => page.evaluate(() => window.__seen.flatMap((r) => r.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []).filter((c) => c.type === 'tool_result'))).map((c) => ({ id: c.tool_use_id, content: c.content, error: !!c.is_error })));
const past = () => page.evaluate(() => window.__forgeStore.getState().past.length);

await script([]);
await page.getByRole('tab', { name: 'AI Assistant' }).click();
await page.locator('.as-root').waitFor();
const box = page.getByLabel('Message to the assistant');
async function ask(text) {
  await box.fill(text);
  await box.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.as-working'), null, { timeout: 15000 });
}

// ---- 1. hotspots and close-ups ------------------------------------------------
const before = await past();
await script([
  use('t1', 'update_block', { block_id: bid, props: {
    hotspots: [
      { id: 'hFront', title: 'Front', body: 'The front face.', position: [0, 0, 0.95] },
      { id: 'hCorner', title: 'Edge', body: 'Near the side edge.', position: [0.5, 0, 0.9] }
    ],
    views: [{ id: 'vCorner', name: 'Corner close-up', facing: 'hCorner', zoom: 0.3 }]
  } }),
  use('t2', 'add_trigger', { slide_id: '1', trigger: { event: 'onClick', sourceBlockId: bid, hotspotId: 'hCorner', actions: [{ type: 'model3d', blockId: bid, op: 'goToView', viewId: 'vCorner' }] } }),
  words('Added two hotspots and a close-up of the corner.')
]);
await ask('Add a hotspot on the front and one near the side edge, and zoom in on that one when it is clicked');
let m = await model();
check('the floating hotspots landed on the surface', near(m.hotspots[0].position, [0, 0, F]) && near(m.hotspots[1].position, [0.5, 0, F]), JSON.stringify(m.hotspots.map((h) => h.position)));
eq('no marks are left in the project', [m.hotspots.some((h) => 'snap' in h), m.views.some((v) => 'aim' in v)], [false, false]);
check('the close-up looks at the hotspot where it landed', near(m.views[0].target, m.hotspots[1].position) && m.views[0].zoom === 0.3, JSON.stringify(m.views[0]));
let res = await results();
check('the assistant heard where the hotspots went', res.find((r) => r.id === 't1')?.content.includes('Moved onto the surface') && res.find((r) => r.id === 't1')?.content.includes('"Front" (0.37 off)'), res[0]?.content);
eq('the whole request is one undo step', (await past()) - before, 1);

// ---- 2. floating hotspots from before: found and put back ------------------------
await page.evaluate((id) => window.__forgeStore.getState().mutate((p) => {
  for (const s of p.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) b.props.hotspots.push({ id: 'hTop', title: 'Top', body: '', position: [0.1, 1.2, 0.1] });
}), bid);
await script([
  use('g1', 'get_slide', { slide_id: '1' }),
  use('p1', 'put_hotspots_on_model', { block_id: bid }),
  words('All three hotspots are on the model now.')
]);
await ask('put the hotspots back on the model');
res = await results();
const read = res.find((r) => r.id === 'g1')?.content ?? '';
check('reading the slide says which hotspot floats', read.includes('1 of 3 hotspots float off the model') && read.includes('hTop "Top"'), read.slice(-400));
m = await model();
check('one request put it back on the model', near(m.hotspots[2].position, [0.1, F, 0.1]), JSON.stringify(m.hotspots[2]));
check('and the others stayed where they were', near(m.hotspots[0].position, [0, 0, F]));

// ---- 3. a zoom the camera would ignore is refused, with what to do ----------------
await script([
  use('z1', 'update_block', { block_id: bid, props: { views: [{ id: 'vCorner', name: 'Corner close-up', facing: 'hCorner', zoom: 0.3 }, { id: 'vBad', name: 'Closer', yaw: 0, pitch: 0, zoom: 0.2 }] } }),
  words('OK.')
]);
await ask('Add a view that is closer');
res = await results();
const z = res.find((r) => r.id === 'z1');
check('a centred view closer than 0.45 is refused, saying to face a hotspot', z?.error && z.content.includes('give the view facing'), z?.content);
eq('and nothing changed', (await model()).views.map((v) => v.id), ['vCorner']);
const told = await page.locator('.as-notice', { hasText: 'Nothing in the course changed' }).innerText({ timeout: 5000 }).catch(async () => JSON.stringify(await page.locator('.as-notice').allInnerTexts()));
check('when every step failed, the chat says nothing changed, whatever the AI says after', told.includes('Nothing in the course changed'), told);

// ---- 4. the player: clicking the hotspot flies in close ---------------------------
const project = await page.evaluate(() => window.__forgeStore.getState().project);
{
  const pl = await playerPage(browser, project);
  const front = pl.locator('.m3d-pin[data-hotspot-id="hFront"]');
  const corner = pl.locator('.m3d-pin[data-hotspot-id="hCorner"]');
  await pl.waitForSelector('.m3d-pin[data-hotspot-id="hFront"]', { timeout: 15000 });
  await pl.waitForTimeout(400);
  const box0 = await pl.locator(`[data-block-id="${bid}"]`).boundingBox();
  const mid = (b) => [b.x + b.width / 2, b.y + b.height / 2];
  const gap = async () => { const a = await front.boundingBox(); const b = await corner.boundingBox(); return a && b ? Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]) : Infinity; };
  const g0 = await gap();
  await corner.click();
  await pl.waitForTimeout(1400);
  // Close the popup the click opened, so it does not hide the pins.
  await pl.keyboard.press('Escape');
  const g1 = await gap();
  const c1 = await corner.boundingBox();
  check('the close-up brings the camera far closer (the pins spread twice as far, or the other one leaves the view)', g1 > g0 * 2, JSON.stringify({ g0, g1 }));
  // The old camera always looked at the model's centre, so a part off the
  // middle never came to the middle of the view.
  check('and centres the clicked hotspot, though it is off the middle of the model', c1 && Math.abs(mid(c1)[0] - mid(box0)[0]) < box0.width * 0.08 && Math.abs(mid(c1)[1] - mid(box0)[1]) < box0.height * 0.08, JSON.stringify({ c1, box0 }));
  await pl.context().close();
}

// ---- 4b. hotspots with no place do not break the model -----------------------------
// Nathan asked the AI to "readd hotspots and definitions"; it wrote hotspots
// with no position and the model said "Could not read this model: a position
// is not iterable".
{
  const placesBefore = JSON.stringify((await model()).hotspots.map((h) => h.position));
  await script([
    use('n1', 'update_block', { block_id: bid, props: { hotspots: [...(await model()).hotspots.map((h) => ({ id: h.id, title: h.title, body: h.body })), { id: 'hCochlea', title: 'Cochlea', body: 'Turns sound into signals.' }] } }),
    words('Re-added the hotspots.')
  ]);
  await ask('Re-add the hotspots and definitions');
  const r = (await results()).find((x) => x.id === 'n1');
  check('the AI is told a new hotspot needs a part or a position', r?.error && r.content.includes('needs a place on the model'), r?.content);
  eq('and nothing changed', JSON.stringify((await model()).hotspots.map((h) => h.position)), placesBefore);

  // A project saved with such a hotspot (before this fix) still shows its model.
  await page.evaluate((id) => window.__forgeStore.getState().mutate((p) => {
    for (const s of p.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) b.props.hotspots.push({ id: 'hLost', title: 'Cochlea', body: '' });
  }), bid);
  await page.waitForTimeout(1500);
  const stage = page.locator(`.stage-block[data-block-id="${bid}"], [data-block-id="${bid}"]`).first();
  eq('the editor does not say it could not read the model', await stage.locator('text=Could not read this model').count(), 0);
  check('and shows the model', await stage.locator('img.m3d-poster').isVisible());
  const saved = await page.evaluate(() => window.__forgeStore.getState().project);
  const pl = await playerPage(browser, saved);
  await pl.waitForSelector('.m3d-pin[data-hotspot-id="hFront"]', { timeout: 15000 });
  eq('the player shows the model and its placed pins, and leaves out the one with no place', [await pl.locator('text=Could not read').count(), await pl.locator('.m3d-pin[data-hotspot-id="hLost"]').count()], [0, 0]);
  await pl.context().close();
  await page.evaluate((id) => window.__forgeStore.getState().mutate((p) => {
    for (const s of p.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) b.props.hotspots = b.props.hotspots.filter((h) => h.id !== 'hLost');
  }), bid);
}

// ---- 5. pictures in the chat -------------------------------------------------------
await script([words('I see a red square.')]);
const png = Buffer.from(PNG, 'base64');
await page.locator('.as-compose input[type="file"]').setInputFiles({ name: 'screenshot.png', mimeType: 'image/png', buffer: png });
await page.getByRole('list', { name: 'Attached pictures' }).waitFor();
// Paste one, and drop one on the panel.
await box.focus();
await page.evaluate((b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }));
  document.querySelector('.as-box').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  const drop = new DataTransfer();
  drop.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
  const root = document.querySelector('.as-root');
  root.dispatchEvent(new DragEvent('dragover', { dataTransfer: drop, bubbles: true, cancelable: true }));
  root.dispatchEvent(new DragEvent('drop', { dataTransfer: drop, bubbles: true, cancelable: true }));
}, PNG);
await page.waitForFunction(() => document.querySelectorAll('.as-compose .as-pic').length === 3);
eq('attach, paste and drop each add a picture', await page.locator('.as-compose .as-pic img').evaluateAll((x) => x.map((i) => i.alt)), ['screenshot.png', 'pasted.png', 'dropped.png']);
await page.getByRole('button', { name: 'Remove pasted.png' }).click();
eq('a picture can be taken off again', await page.locator('.as-compose .as-pic').count(), 2);
eq('the composer with pictures passes axe', await axeViolations(page, '.as-compose'), []);
await ask('Make the model look like this');
const sent = await page.evaluate(() => window.__seen[0].messages.at(-1).content.map((c) => (c.type === 'image' ? `image:${c.source.media_type}` : c.type)));
eq('Claude got both pictures, then the words', sent, ['image:image/png', 'image:image/png', 'text', 'text']);
eq('the message in the chat shows its pictures', await page.locator('.as-user .as-pic').count(), 2);
const stored = await page.evaluate((b64) => [JSON.stringify(window.__forgeStore.getState().project).includes(b64.slice(0, 40)), JSON.stringify({ ...localStorage }).includes(b64.slice(0, 40)), JSON.stringify({ ...sessionStorage }).includes(b64.slice(0, 40))], PNG);
eq('pictures are kept out of the project and the browser storage', stored, [false, false, false]);

// A model that cannot see pictures: Qwen3 8B in Ollama.
await page.route('https://ai.test/**', (route) => route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: '' }));
await page.evaluate(() => { delete window.__midlineAssistant; });
await page.getByRole('button', { name: 'Assistant settings' }).click();
await page.getByLabel('AI service', { exact: true }).selectOption('custom');
await page.getByLabel('Address', { exact: true }).fill('https://ai.test/v1');
await page.getByLabel('Model', { exact: true }).fill('qwen3:8b');
await page.getByRole('button', { name: /^(Done|Save and start)$/ }).click();
await page.locator('.as-compose input[type="file"]').setInputFiles({ name: 'screenshot.png', mimeType: 'image/png', buffer: png });
const alert = page.getByRole('alert');
await alert.waitFor();
check('it says plainly that the model cannot take pictures, and what to do', (await alert.innerText()).includes('qwen3:8b cannot see pictures') && (await alert.innerText()).includes('qwen2.5vl'), await alert.innerText());
await box.fill('Like this');
check('and does not send them', await page.getByRole('button', { name: 'Send' }).isDisabled());
await page.getByRole('button', { name: 'Remove screenshot.png' }).click();
check('without the picture the message can go', await page.getByRole('button', { name: 'Send' }).isEnabled());

await browser.close();
finish();
