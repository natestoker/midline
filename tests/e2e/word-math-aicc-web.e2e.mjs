// Batch 11 of the Storyline gaps: Word translation files, LaTeX equations,
// AICC (HACP) tracking, web object folders, the Spelling dialog (F7) and the
// drag and drop keyboard additions.
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import JSZip from 'jszip';
import { BASE, check, eq, finish, launch, editorPage, playerPage, axeViolations, demoProject, factory, goToSlideWith } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };

const project = await demoProject((p) => {
  const s0 = p.slides[0];
  s0.layers[0].blocks.push(
    blk('text', 'eq', 60, 400, 400, 80, { html: '<p>Area is the the answer.</p>' }),
    blk('code', 'web1', 500, 380, 360, 200, {}),
    blk('dragDrop', 'dd1', 40, 40, 860, 320, {})
  );
});

// A small web object folder on disk: a page, its stylesheet and a picture.
const dir = join(tmpdir(), `midline-webobj-${process.pid}`);
rmSync(dir, { recursive: true, force: true });
mkdirSync(join(dir, 'site', 'css'), { recursive: true });
writeFileSync(join(dir, 'site', 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="css/site.css"></head><body><h1 id="hi">Hello from the folder</h1><script>document.getElementById("hi").dataset.ran = "yes";</script></body></html>');
writeFileSync(join(dir, 'site', 'css', 'site.css'), 'h1 { color: rgb(255, 0, 0); }');

// ---- the editor ---------------------------------------------------------------
const ed = await editorPage(browser, { width: 1700, height: 1000 });
await ed.evaluate((p) => {
  window.__forgeStore.getState().setProject(p);
  window.__forgeStore.getState().select({ slideId: p.slides[0].id, blockId: 'web1' });
}, project);
await ed.waitForTimeout(500);
const blockOf = (id) => ed.evaluate((id) => {
  for (const l of window.__forgeStore.getState().project.slides[0].layers) for (const b of l.blocks) if (b.id === id) return b;
  return null;
}, id);

// Web object folder.
await ed.getByLabel('Web object folder').setInputFiles(join(dir, 'site'));
await ed.waitForTimeout(400);
const web = (await blockOf('web1')).props.web;
eq('the folder is packed into the block', [web?.kind, web?.entry, Object.keys(web?.files ?? {}).sort()], ['folder', 'index.html', ['css/site.css', 'index.html']]);
check('the inspector names the folder', /Folder\s+site: 2 files/.test(await ed.locator('.hint', { hasText: 'Folder' }).first().innerText()));

// LaTeX equation in a text block.
await ed.locator('[data-block-id="eq"] .text-block').dblclick();
await ed.waitForTimeout(300);
await ed.keyboard.press('End');
await ed.getByRole('button', { name: 'Insert equation' }).click();
await ed.waitForTimeout(200);
const latex = ed.getByLabel('Equation in LaTeX');
await latex.fill('\\pi r^2');
await ed.waitForTimeout(200);
check('the popover previews the equation', (await ed.locator('.rte-math-preview math').count()) === 1);
eq('the equation popover has no axe violations', await axeViolations(ed, '.rte-math'), []);
await latex.press('Enter');
await ed.waitForTimeout(200);
check('the equation sits in the text as MathML', (await ed.locator('.text-block.editing .ml-math math').count()) === 1);
await ed.locator('.ml-math').first().dblclick();
await ed.waitForTimeout(200);
eq('double-clicking an equation opens it again', await ed.getByLabel('Equation in LaTeX').inputValue(), '\\pi r^2');
await ed.getByLabel('Equation in LaTeX').fill('\\pi r^{2}');
await ed.getByRole('button', { name: 'Update' }).click();
await ed.waitForTimeout(200);
await ed.locator('.stage-wrap, .canvas-wrap, .editor-canvas').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
await ed.evaluate(() => document.activeElement?.blur?.());
await ed.waitForTimeout(400);
const eqHtml = (await blockOf('eq')).props.html;
check('the saved text keeps one equation with its LaTeX', (eqHtml.match(/class="ml-math"/g) ?? []).length === 1 && eqHtml.includes('data-latex="\\pi r^{2}"') && eqHtml.includes('<math'), eqHtml);

// Spelling (F7).
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: window.__forgeStore.getState().project.slides[0].id, blockId: null }));
await ed.locator('body').press('F7');
await ed.waitForTimeout(400);
const sp = ed.locator('.modal-content', { has: ed.locator('.sp-list') });
eq('F7 opens Spelling', await sp.count(), 1);
check('the repeated word is listed', /\bthe the\b/i.test(await sp.locator('.sp-repeats').innerText()), await sp.locator('.sp-repeats').innerText());
eq('the Spelling dialog has no axe violations', await axeViolations(ed, '.modal-content'), []);
const titleField = sp.locator('.sp-item input, .sp-item textarea').first();
const before = await titleField.inputValue();
await titleField.fill(before + ' fixed');
await titleField.blur();
await ed.waitForTimeout(300);
check('an edit saves when the field loses focus', JSON.stringify(await ed.evaluate(() => window.__forgeStore.getState().project)).includes(before + ' fixed'), before);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

// Word translation round trip.
await ed.getByRole('button', { name: 'Change the whole course' }).click();
await ed.locator('.menu-item', { hasText: 'Languages and translation' }).click();
await ed.waitForTimeout(300);
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.getByRole('button', { name: 'Export Word' }).click()]);
check('Export Word saves a .docx', /\.docx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const doc = await zip.file('word/document.xml').async('string');
const rows = doc.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g);
const cellText = (c) => [...c.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join('');
const firstRow = rows[1];
const firstCells = firstRow.match(/<w:tc>[\s\S]*?<\/w:tc>/g);
const original = cellText(firstCells[2]).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const filledRow = firstRow.replace(firstCells[3], firstCells[3].replace(/<\/w:pPr><\/w:p>/, '</w:pPr><w:r><w:t>Bonjour </w:t></w:r><w:proofErr w:type="spellStart"/><w:r><w:t>tout le monde</w:t></w:r></w:p>'));
zip.file('word/document.xml', doc.replace(firstRow, filledRow));
const filled = await zip.generateAsync({ type: 'nodebuffer' });
await ed.locator('.tr input[type=file]').setInputFiles({ name: 'fr.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: filled });
await ed.waitForTimeout(500);
const json = JSON.stringify(await ed.evaluate(() => window.__forgeStore.getState().project));
check('the filled Word row comes back into the course', json.includes('Bonjour tout le monde'), original);
await ed.keyboard.press('Escape');

const edited = await ed.evaluate(() => window.__forgeStore.getState().project);
await ed.context().close();

// ---- the player: equation, web object folder, drag and drop -----------------
{
  const page = await playerPage(browser, edited);
  eq('the player shows the equation as MathML', await page.locator('.player .ml-math math').count(), 1);
  const frame = page.frameLocator('iframe.web-object-frame');
  await page.waitForTimeout(500);
  eq('the web object folder page loads in the player', await frame.locator('#hi').innerText(), 'Hello from the folder');
  eq('its stylesheet came along', await frame.locator('#hi').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 0, 0)');
  eq('its script ran', await frame.locator('#hi').getAttribute('data-ran'), 'yes');
  eq('the frame is sandboxed without same-origin by default', await page.locator('iframe.web-object-frame').getAttribute('sandbox').then((s) => /allow-same-origin/.test(s)), false);

  const dd = page.locator('.dd-block').first();
  const how = await dd.getAttribute('aria-describedby');
  check('drag and drop is described for screen readers', /Escape puts it down/.test(await page.locator(`[id="${how}"]`).innerText()));
  const bankLabel = await dd.locator('.dd-bank').getAttribute('aria-label');
  check('the item bank says how many items it holds', /^Item bank, \d+ items?$/.test(bankLabel), bankLabel);
  const item = dd.locator('.dd-item').first();
  await item.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  eq('Enter picks an item up', await item.getAttribute('aria-pressed'), 'true');
  await dd.locator('.dd-place').first().focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  eq('Escape puts it down', await dd.locator('.dd-item[aria-pressed="true"]').count(), 0);
  eq('and focus goes back to the item', await page.evaluate(() => document.activeElement?.classList.contains('dd-item')), true);
  const tgt = dd.locator('.dd-target').first();
  check('each target says how many items it holds', /, 0 items$/.test(await tgt.getAttribute('aria-label')), await tgt.getAttribute('aria-label'));
  await item.focus();
  await page.keyboard.press('Enter');
  await dd.locator('.dd-place').first().click();
  await page.waitForTimeout(150);
  check('placing an item updates the target count', /, 1 item$/.test(await dd.locator('.dd-target').first().getAttribute('aria-label')), await dd.locator('.dd-target').first().getAttribute('aria-label'));
  eq('the drag and drop question has no axe violations', await axeViolations(page, '.dd-block'), []);
  await page.context().close();
}

// ---- AICC: a published course talking to a fake HACP server -----------------
{
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 } });
  const player = readFileSync(join(process.cwd(), 'dist/player.html'), 'utf8');
  const tracked = await demoProject();
  const inject = `<script>window.FORGE_PUBLISH = { target: "aicc" };</script>\n<script id="forge-project" type="application/json">${JSON.stringify(tracked).replace(/</g, '\\u003c')}</script>\n`;
  const html = player.replace('<head>', `<head>\n${inject}`);
  const calls = [];
  await ctx.route('**/course.html*', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await ctx.route('**/hacp', async (route) => {
    const form = new URLSearchParams(route.request().postData() ?? '');
    calls.push({ command: form.get('command'), sid: form.get('session_id'), data: form.get('aicc_data') ?? '' });
    const body = form.get('command').toLowerCase() === 'getparam'
      ? 'error=0\r\nerror_text=Successful\r\naicc_data=[Core]\r\nStudent_ID=s1\r\nStudent_Name=Learner, Pat\r\nLesson_Location=\r\nLesson_Status=not attempted\r\nScore=\r\nTime=00:00:00\r\n[Core_Lesson]\r\n'
      : 'error=0\r\nerror_text=Successful\r\n';
    await route.fulfill({ contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => check('no page errors (AICC)', false, e.message));
  await page.goto(`${BASE}/course.html?AICC_SID=abc123&AICC_URL=${encodeURIComponent(`${BASE}/hacp`)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  eq('the course asks the LMS for the learner first', calls[0]?.command, 'GetParam');
  eq('with the session id it was launched with', calls[0]?.sid, 'abc123');
  await goToSlideWith(page, '.player-block >> nth=0', 1);
  await page.locator('button:has-text("Next")').first().click();
  await page.waitForTimeout(1500);
  const put = calls.filter((c) => c.command === 'PutParam').pop();
  check('progress is sent with PutParam', Boolean(put), JSON.stringify(calls.map((c) => c.command)));
  check('PutParam carries a [Core] status and time', /\[Core\][\s\S]*Lesson_Status=\s*incomplete[\s\S]*Time=\d{2}:\d{2}:\d{2}/i.test(put?.data ?? ''), put?.data);
  // Resume data goes out when the page is hidden or closed, as with SCORM.
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(800);
  const hidden = calls.filter((c) => c.command === 'PutParam').pop();
  check('hiding the page sends resume data in [Core_Lesson]', /\[Core_Lesson\]\s*\S+/i.test(hidden?.data ?? ''), hidden?.data);
  // A closing page can only hand requests to sendBeacon; record what it gets.
  const beacons = await page.evaluate(() => {
    const got = [];
    navigator.sendBeacon = (url, body) => { got.push([String(url), new URLSearchParams(String(body)).get('command'), new URLSearchParams(String(body)).get('session_id')]); return true; };
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    return got;
  });
  eq('closing the course beacons PutParam then ExitAU', beacons.map((b) => [b[1], b[2]]), [['PutParam', 'abc123'], ['ExitAU', 'abc123']]);
  await ctx.close();
}

rmSync(dir, { recursive: true, force: true });
await browser.close();
finish();
