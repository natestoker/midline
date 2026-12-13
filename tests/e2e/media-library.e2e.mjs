// The free media library: search Openverse (answered here by the test, not
// the real service), add a picture with its credit, the list of other free
// sites, and the credits list.
import zlib from 'node:zlib';
import { axeViolations, check, eq, finish, launch, editorPage, factory, BASE } from './harness.mjs';

// A plain one-color PNG of any size.
function png(w, h, [r, g, b]) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const BIG = png(2400, 1600, [200, 60, 40]);
const SMALL = png(300, 200, [40, 90, 200]);
const THUMB = png(120, 80, [90, 160, 90]);

const hit = (id, title, creator, license, extra = {}) => ({
  id, title, creator, creator_url: `https://example.org/${id}/maker`, url: `https://live.example.org/${id}.png`,
  thumbnail: `https://api.openverse.org/v1/images/${id}/thumb/`, foreign_landing_url: `https://example.org/p/${id}`,
  license, license_version: license === 'cc0' ? '1.0' : '4.0', license_url: 'https://creativecommons.org/', width: 2400, height: 1600, ...extra
});

const asked = [];
async function answer(page) {
  await page.route('https://api.openverse.org/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (/\/thumb\/$/.test(url.pathname)) {
      if (url.pathname.includes('/h3/')) return route.abort();
      return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: THUMB });
    }
    asked.push({ q: url.searchParams.get('q'), license: url.searchParams.get('license'), page: url.searchParams.get('page'), size: url.searchParams.get('page_size'), referer: req.headers().referer ?? '', cookie: req.headers().cookie ?? '' });
    const q = url.searchParams.get('q');
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (q === 'busy') return json(429, { detail: 'Request was throttled.' });
    if (q === 'offline') return route.abort();
    if (q === 'nothing') return json(200, { result_count: 0, page_count: 0, results: [] });
    if (url.searchParams.get('page') === '2') return json(200, { result_count: 4, page_count: 2, results: [hit('h4', 'Blue helmet', 'Dee', 'cc0'), hit('h1', 'Red helmet', 'Ana Ruiz', 'by')] });
    return json(200, { result_count: 4, page_count: 2, results: [hit('h1', 'Red helmet', 'Ana Ruiz', 'by'), hit('h2', 'Hard hat on a shelf', '', 'cc0'), hit('h3', 'Closed site', 'Cy', 'cc0'), { id: 'bad', title: 'No address', license: 'cc0' }] });
  });
  await page.route('https://live.example.org/**', async (route) => {
    const name = new URL(route.request().url()).pathname;
    if (name === '/h1.png') return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: BIG });
    if (name === '/h4.png') return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: SMALL });
    return route.abort(); // a site that does not let a page read its files
  });
}

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.slides = [{ id: 's1', name: 'Site safety', width: 960, height: 540, triggers: [], layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [] }] }];
  return p;
};

const ed = await editorPage(browser, { width: 1280, height: 860 });
await ed.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await answer(ed);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await ed.waitForTimeout(400);
const blocks = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => ({ id: b.id, type: b.type, name: b.name, w: b.w, h: b.h, x: b.x, y: b.y, credit: b.props.credit, fit: b.props.fit, alt: b.props.alt, data: String(b.props.src ?? '').slice(0, 15), html: b.props.html })));
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const dialog = ed.getByRole('dialog', { name: 'Free media library' });
const status = () => dialog.locator('.media-search .media-status').innerText();
const settled = async (re) => { for (let i = 0; i < 40; i++) { if (re.test(await status())) return true; await ed.waitForTimeout(150); } return false; };

// ---- opening it ------------------------------------------------------------------
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.rbn-mbtn', { hasText: 'Image' }).click();
await ed.getByRole('menuitem', { name: 'Free media library' }).click();
check('Insert > Image > Free media library opens the dialog', await dialog.isVisible());
check('the search tab is the one shown', (await dialog.getByRole('tab', { name: 'Search pictures' }).getAttribute('aria-selected')) === 'true');
check('it says where the search words go', /Your search words go to Openverse/.test(await dialog.innerText()));

// ---- searching -------------------------------------------------------------------
await dialog.getByRole('button', { name: 'Search', exact: true }).click();
check('an empty search asks for words', /Type what you are looking for/.test(await status()));
eq('and nothing was sent', asked.length, 0);

await dialog.getByLabel('Search for').fill('helmet');
await dialog.getByLabel('Search for').press('Enter');
check('the search reports what it found', await settled(/4 found/), await status());
eq('the search asked for pictures that need no credit, 20 a page', asked.at(-1), { q: 'helmet', license: 'cc0,pdm', page: '1', size: '20', referer: '', cookie: '' });
eq('three usable results are shown', await dialog.locator('.media-hit').count(), 3);
check('each result names its maker and license', /Ana Ruiz/.test(await dialog.locator('.media-hit').first().innerText()) && /CC BY 4\.0/.test(await dialog.locator('.media-hit').first().innerText()));
check('a result with no maker says so', /Unknown maker/.test(await dialog.locator('.media-hit').nth(1).innerText()));
eq('each result links to its page in a new tab, safely', await dialog.locator('.media-hit a').first().evaluate((a) => [a.href, a.target, a.rel]), ['https://example.org/p/h1', '_blank', 'noopener noreferrer']);
eq('the dialog with results passes axe', await axeViolations(ed, '[role="dialog"]'), []);

await dialog.getByLabel('Show').selectOption('credit');
await dialog.getByRole('button', { name: 'Search', exact: true }).click();
await settled(/4 found/);
eq('including credited pictures asks for BY and BY-SA too', asked.at(-1).license, 'cc0,pdm,by,by-sa');

// ---- adding a picture ---------------------------------------------------------------
const before = await past();
await dialog.getByRole('button', { name: /^Add Red helmet by Ana Ruiz, CC BY 4\.0/ }).click();
check('adding says it worked and that a credit is needed', await settled(/Added "Red helmet" to the slide\. It needs a credit/), await status());
let list = await blocks();
eq('one picture was added', list.length, 1);
eq('it carries its name, credit and fit', [list[0].type, list[0].name, list[0].credit, list[0].fit, list[0].data], ['image', 'Red helmet', '"Red helmet" by Ana Ruiz, CC BY 4.0, https://example.org/p/h1', 'contain', 'data:image/png;']);
eq('it is fitted into 60% of the slide, in its own shape', [list[0].w, list[0].h], [486, 324]);
eq('and centered', [list[0].x, list[0].y], [237, 108]);
eq('alt text is left for the author to write', list[0].alt, '');
eq('a 2400 px picture is scaled down to 1920 on its long side', await ed.evaluate(async () => {
  const src = window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.src;
  const img = new Image(); img.src = src; await img.decode();
  return [img.naturalWidth, img.naturalHeight];
}), [1920, 1280]);
eq('adding is one undo step', await past(), before + 1);

await dialog.getByRole('button', { name: /^Add Hard hat on a shelf/ }).click();
check('when the site refuses, the smaller copy comes in and the dialog says so', await settled(/Added a smaller copy of "Hard hat on a shelf"/), await status());
list = await blocks();
eq('the smaller copy keeps its own size', [list.length, list[1].w, list[1].h, list[1].credit], [2, 120, 80, '"Hard hat on a shelf", CC0, https://example.org/p/h2']);
check('a picture that needs no credit does not ask for one', !/needs a credit/.test(await status()));

await dialog.getByRole('button', { name: /^Add Closed site/ }).click();
check('when nothing can be read, it says how to get the picture by hand', await settled(/could not be copied in from its site.*drag the file onto the slide/), await status());
check('that message is marked as a problem', await dialog.locator('.media-search .media-status.bad').count() === 1);
eq('and nothing was added', (await blocks()).length, 2);

// ---- more results, and errors ---------------------------------------------------------
await dialog.getByRole('button', { name: 'Show more' }).click();
await settled(/More results added/);
eq('page 2 was asked for with the same words and license', [asked.at(-1).page, asked.at(-1).q, asked.at(-1).license], ['2', 'helmet', 'cc0,pdm,by,by-sa']);
eq('new results are added, repeats are not', await dialog.locator('.media-hit').count(), 4);
eq('on the last page Show more goes away', await dialog.getByRole('button', { name: 'Show more' }).count(), 0);

for (const [word, re, name] of [['busy', /limiting searches right now/, 'a throttled search says to wait'], ['offline', /could not be reached/, 'no connection says so'], ['nothing', /Nothing found/, 'no results says so']]) {
  await dialog.getByLabel('Search for').fill(word);
  await dialog.getByLabel('Search for').press('Enter');
  check(name, await settled(re), await status());
}
eq('an empty answer clears the old results', await dialog.locator('.media-hit').count(), 0);

// ---- other free sites ----------------------------------------------------------------
await dialog.getByRole('tab', { name: 'Other free sites' }).click();
const links = await dialog.locator('.media-site-list a').evaluateAll((as) => as.map((a) => [a.textContent.replace(' (opens in a new tab)', ''), a.target, a.rel, a.href.startsWith('https://')]));
check('the list has photo, icon, people and sound sites', ['Unsplash', 'Pexels', 'Lucide', 'Open Peeps', 'Freesound'].every((n) => links.some((l) => l[0] === n)), JSON.stringify(links.map((l) => l[0])));
check('every link opens in a new tab, safely, over https', links.every((l) => l[1] === '_blank' && l[2] === 'noopener noreferrer' && l[3]));
check('it tells the author to read the license and drag the file in', /read the license on the site/.test(await dialog.innerText()) && /drag the file onto the slide/.test(await dialog.innerText()));
eq('the sites tab passes axe', await axeViolations(ed, '[role="dialog"]'), []);

// ---- credits -------------------------------------------------------------------------
await dialog.getByRole('tab', { name: 'Credits' }).click();
eq('the credits tab lists both pictures by slide', await dialog.locator('.media-credit-table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent))), [
  ['Site safety', 'Red helmet', '"Red helmet" by Ana Ruiz, CC BY 4.0, https://example.org/p/h1'],
  ['Site safety', 'Hard hat on a shelf', '"Hard hat on a shelf", CC0, https://example.org/p/h2']
]);
await dialog.getByRole('button', { name: 'Copy credits' }).click();
await ed.waitForTimeout(200);
eq('Copy credits puts them on the clipboard', await ed.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')), '"Red helmet" by Ana Ruiz, CC BY 4.0, https://example.org/p/h1\n"Hard hat on a shelf", CC0, https://example.org/p/h2');
await dialog.getByRole('button', { name: 'Add them to this slide as text' }).click();
list = await blocks();
eq('a credits text box is added', [list.length, list[2].type, list[2].name], [3, 'text', 'Picture credits']);
check('it holds the heading and both credits, escaped', /^Picture credits<br>"Red helmet" by Ana Ruiz, CC BY 4\.0, https:\/\/example\.org\/p\/h1<br>/.test(list[2].html), list[2].html);
eq('the credits tab passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(200);
eq('Escape closes the dialog', await dialog.count(), 0);

// ---- the credit in the picture's properties ------------------------------------------
await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.select({ blockId: s.project.slides[0].layers[0].blocks[1].id, blockIds: [] }); });
await ed.waitForTimeout(300);
const creditField = ed.locator('.sidebar-right').getByPlaceholder('Who made it and its license');
await creditField.scrollIntoViewIfNeeded();
eq('the picture shows its credit in its properties', await creditField.inputValue(), '"Hard hat on a shelf", CC0, https://example.org/p/h2');
await creditField.fill('');
await ed.waitForTimeout(500);
eq('clearing the field removes the credit', (await blocks())[1].credit, undefined);
await ed.locator('.sidebar-right').getByRole('button', { name: 'Free media library' }).click();
check('the properties button opens the library too', await dialog.isVisible());
await dialog.getByRole('tab', { name: 'Credits' }).click();
eq('the cleared credit is gone from the list', await dialog.locator('.media-credit-table tbody tr').count(), 1);
await ed.keyboard.press('Escape');

// ---- command search -------------------------------------------------------------------
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(300);
await ed.keyboard.type('stock photo');
await ed.waitForTimeout(300);
await ed.keyboard.press('Enter');
await ed.waitForTimeout(300);
check('Ctrl+K "stock photo" opens the library', await dialog.isVisible());
await ed.keyboard.press('Escape');

// ---- a course with no credits ---------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await answer(light);
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await light.keyboard.press('Control+k');
await light.waitForTimeout(300);
await light.keyboard.type('free media library');
await light.waitForTimeout(300);
await light.keyboard.press('Enter');
const ld = light.getByRole('dialog', { name: 'Free media library' });
await ld.getByLabel('Search for').fill('helmet');
await ld.getByLabel('Search for').press('Enter');
await light.waitForTimeout(800);
eq('light: the dialog with results passes axe', await axeViolations(light, '[role="dialog"]'), []);
await ld.getByRole('tab', { name: 'Credits' }).click();
check('with no credits the tab explains how one gets there', /No picture in this course has a credit yet/.test(await ld.innerText()));
eq('light: the empty credits tab passes axe', await axeViolations(light, '[role="dialog"]'), []);

// ---- the player does not carry it ------------------------------------------------------
const player = await (await fetch(`${BASE}/player.html`)).text();
check('the published player has no media library code', !/openverse/i.test(player));

await browser.close();
finish();
