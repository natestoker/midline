// Review comments, end to end: the author saves a review copy, a reviewer
// comments in it (pinned and whole-slide, plus a reply), downloads the
// file, and the author brings it in, jumps to the object and resolves.
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser, { width: 1600, height: 1000 });
const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const s1 = project.slides[0];

// ---- the author: a first comment, then the review copy --------------------
await ed.getByRole('button', { name: /^Comments/ }).click();
const dlg = ed.getByRole('dialog', { name: 'Review comments' });
await dlg.getByLabel('Your name').fill('Nate');
await dlg.getByLabel(/^Add a comment on slide 1/).fill('Check the title wording.');
await dlg.getByRole('button', { name: 'Add comment' }).click();
eq('the author comment is saved on slide 1', await ed.evaluate(() => window.__forgeStore.getState().project.comments.map((c) => [c.author, c.text])), [['Nate', 'Check the title wording.']]);
eq('the toolbar counts open comments', await ed.getByRole('button', { name: 'Comments, 1 open' }).count(), 1);
eq('the dialog has no axe violations', await axeViolations(ed, '[role="dialog"]'), []);
const [copy] = await Promise.all([ed.waitForEvent('download'), dlg.getByRole('button', { name: 'Save a review copy' }).click()]);
check('the review copy is an HTML file', /-review\.html$/.test(copy.suggestedFilename()), copy.suggestedFilename());
const reviewHtml = readFileSync(await copy.path(), 'utf8');
check('it carries the review flag and the comment', reviewHtml.includes('review: true') && reviewHtml.includes('Check the title wording.'));

// ---- the reviewer ------------------------------------------------------
const rctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const rv = await rctx.newPage();
rv.setDefaultTimeout(6000);
rv.on('pageerror', (e) => check('no page errors in the review copy', false, e.message));
await rv.route('**/review.html', (route) => route.fulfill({ contentType: 'text/html', body: reviewHtml }));
await rv.goto(`${process.env.E2E_BASE_URL}/review.html`, { waitUntil: 'domcontentloaded' });
await rv.waitForTimeout(1000);
const panel = rv.getByRole('region', { name: 'Review comments' });
eq('the panel shows the author comment', await panel.locator('.review-item p').first().innerText(), 'Check the title wording.');
await panel.getByLabel('Your name').fill('Ana');
await panel.getByRole('button', { name: 'Reply' }).first().click();
await panel.getByLabel('Reply to comment 1').fill('Agreed, too long.');
await panel.locator('.review-reply-box').getByRole('button', { name: 'Reply' }).click();
await panel.getByLabel('New comment').fill('The whole slide feels busy.');
await panel.getByRole('button', { name: 'Add comment' }).click();
// A pinned comment on the first object of the slide.
const b = s1.layers[0].blocks[0];
await panel.getByRole('button', { name: 'Pin to a spot' }).click();
const stage = rv.locator('.player-stage');
const box = await stage.boundingBox();
const sc = box.width / s1.width;
await rv.mouse.click(box.x + (b.x + 4) * sc, box.y + (b.y + 4) * sc);
eq('the pin shows on the slide', await rv.locator('.review-pin.pending').count(), 1);
await panel.getByLabel('New comment').fill('Move this up a little.');
await panel.getByRole('button', { name: 'Add comment' }).click();
eq('three comments on the slide now', await panel.locator('.review-item').count(), 3);
eq('one pin: whole-slide comments have none', await rv.locator('.review-pin').count(), 1);
eq('the review panel has no axe violations', await axeViolations(rv, '.review-panel'), []);
const [file] = await Promise.all([rv.waitForEvent('download'), panel.getByRole('button', { name: /^Download my comments/ }).click()]);
const filePath = '/tmp/midline-review-comments-test.json';
await file.saveAs(filePath);
const saved = JSON.parse(readFileSync(filePath, 'utf8'));
eq('the file holds the reply and two new comments', [saved.kind, saved.comments.length, saved.comments.map((c) => c.author)], ['midline-review-comments', 3, ['Nate', 'Ana', 'Ana']]);
const pinned = saved.comments.find((c) => c.text === 'Move this up a little.');
eq('the pinned comment names the object under it', pinned.blockId, b.id);
await rv.reload(); await rv.waitForTimeout(900);
eq('comments survive a reload in that browser', await rv.getByRole('region', { name: 'Review comments' }).locator('.review-item').count(), 3);
await rctx.close();

// ---- the author brings them in -------------------------------------------
await dlg.locator('input[type="file"]').setInputFiles(filePath);
await ed.waitForTimeout(300);
check('the dialog says what came in', /2 new comments and 1 new reply/.test(await dlg.locator('.cm-note').innerText()), await dlg.locator('.cm-note').innerText());
await dlg.locator('input[type="file"]').setInputFiles(filePath);
await ed.waitForTimeout(300);
check('bringing the same file in again adds nothing', /0 new comments and 0 new replies/.test(await dlg.locator('.cm-note').innerText()));
eq('3 open comments', await dlg.getByRole('button', { name: 'Open (3)' }).count(), 1);
await dlg.locator('.cm-item', { hasText: 'Check the title wording.' }).getByRole('button', { name: 'Resolve' }).click();
eq('resolving moves it out of Open', await dlg.getByRole('button', { name: 'Open (2)' }).count(), 1);
await dlg.locator('.cm-item', { hasText: 'Move this up a little.' }).getByRole('button', { name: 'Go to object' }).click();
await ed.waitForTimeout(200);
eq('Go to object selects it', await ed.evaluate(() => window.__forgeStore.getState().selection.blockId), b.id);
eq('the dialog closed', await dlg.count(), 0);

await browser.close();
finish();
