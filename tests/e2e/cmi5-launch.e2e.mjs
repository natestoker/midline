// cmi5: the Publish dialog makes a ZIP with cmi5.xml, and the published
// course, launched the way a cmi5 LMS launches it, swaps the fetch URL for a
// token, reads LMS.LaunchData and sends its statements in cmi5 order. The
// LMS and LRS are mocked with page.route on the page's own origin.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, goToSlideWith } from './harness.mjs';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const page = await editorPage(browser);
await page.evaluate(() => {
  const s = window.__forgeStore.getState();
  s.setProject({ ...s.project, completion: { ...(s.project.completion ?? {}), mode: 'allSlides', autoScore: true, passingScore: 50 } });
});
await page.getByRole('button', { name: 'Publish', exact: true }).click();
await page.waitForSelector('.pd-root');
await page.locator('.pd-target', { hasText: 'cmi5' }).click();
check('the dialog explains cmi5', (await page.locator('.pd-root').innerText()).includes('imports cmi5 packages'));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.pd-publish').click()]);
check('the file is a cmi5 zip', /-cmi5\.zip$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
eq('ZIP holds cmi5.xml and index.html', Object.keys(zip.files).sort(), ['cmi5.xml', 'index.html']);
const xml = await zip.file('cmi5.xml').async('string');
check('cmi5.xml has one AU launching index.html', /<au id="[^"]+\/au" moveOn="Completed[^"]*"/.test(xml) && xml.includes('<url>index.html</url>'), xml);
const html = await zip.file('index.html').async('string');

// Launch it.
const origin = new URL(process.env.E2E_BASE_URL).origin;
const AU = 'https://lms.example/au/42';
const actor = { objectType: 'Agent', name: 'Test Learner', account: { homePage: 'https://lms.example', name: 'l-42' } };
const launchData = {
  contextTemplate: { contextActivities: { grouping: [{ id: 'https://lms.example/course/42' }] },
    extensions: { 'https://w3id.org/xapi/cmi5/context/extensions/sessionid': 'session-7' } },
  launchMode: 'Normal', masteryScore: 0.5, returnURL: `${origin}/back.html`
};
const statements = [];
let fetchCalls = 0;
let badAuth = 0;
const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 } });
const play = await ctx.newPage();
play.setDefaultTimeout(6000);
const errors = [];
play.on('pageerror', (e) => errors.push(e.message));
await play.route('**/course/index.html**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
await play.route('**/back.html', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>LMS</h1>' }));
await play.route('**/fetch-token**', (r) => { fetchCalls++; r.fulfill({ contentType: 'application/json', body: JSON.stringify({ 'auth-token': 'T0K3N' }) }); });
await play.route('**/lrs/**', (r) => {
  const req = r.request();
  if (req.headers()['authorization'] !== 'Basic T0K3N') { badAuth++; return r.fulfill({ status: 401, body: '' }); }
  const u = new URL(req.url());
  if (u.pathname.endsWith('/statements')) { statements.push(JSON.parse(req.postData())); return r.fulfill({ contentType: 'application/json', body: '["x"]' }); }
  if (u.searchParams.get('stateId') === 'LMS.LaunchData') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(launchData) });
  return r.fulfill({ status: req.method() === 'GET' ? 404 : 204, body: '' });
});
const q = new URLSearchParams({ endpoint: `${origin}/lrs`, fetch: `${origin}/fetch-token?k=1`, actor: JSON.stringify(actor), registration: 'reg-42', activityId: AU });
await play.goto(`${origin}/course/index.html?${q}`, { waitUntil: 'domcontentloaded' });
await play.waitForSelector('.player', { timeout: 20000 });
await play.waitForTimeout(800);

check('reached the quiz', (await goToSlideWith(play, '.mc-choice.live')) > 0);
// demo quiz: the first choice is right (as in the xAPI suite's retry)
await play.locator('.mc-choice.live').nth(0).click();
await play.locator('.mc-submit.live').first().click();
await play.waitForTimeout(400);
for (let i = 0; i < 12; i++) {
  const next = play.locator('button:has-text("Next")').first();
  if (await next.isDisabled().catch(() => true)) break;
  await next.focus(); await play.keyboard.press('Enter'); await play.waitForTimeout(250);
}
await play.waitForTimeout(800);
// Exit course goes back to the LMS return URL after terminated.
await play.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await play.waitForTimeout(800);

const verbs = statements.map((s) => s.verb.id.split('/').pop());
console.log('   statements:', verbs.join(', '));
eq('token fetched once, every LRS call authorized', [fetchCalls, badAuth], [1, 0]);
eq('initialized first, terminated last', [verbs[0], verbs[verbs.length - 1]], ['initialized', 'terminated']);
check('completed and passed were sent once each', verbs.filter((v) => v === 'completed').length === 1 && verbs.filter((v) => v === 'passed').length === 1, verbs.join(','));
const defined = statements.filter((s) => ['initialized', 'completed', 'passed', 'failed', 'terminated'].includes(s.verb.id.split('/').pop()));
check('defined statements target the AU and carry the cmi5 category',
  defined.every((s) => s.object.id === AU && s.context.contextActivities.category.some((c) => c.id.endsWith('/categories/cmi5'))));
check('every statement has the registration and session id',
  statements.every((s) => s.context.registration === 'reg-42' && s.context.extensions?.['https://w3id.org/xapi/cmi5/context/extensions/sessionid'] === 'session-7'));
const passed = statements.find((s) => s.verb.id.endsWith('/passed'));
check('passed carries moveon, mastery score and duration',
  passed && passed.context.contextActivities.category.some((c) => c.id.endsWith('/moveon')) &&
  passed.context.extensions['https://w3id.org/xapi/cmi5/context/extensions/masteryscore'] === 0.5 && /^PT/.test(passed.result.duration));
eq('no page errors', errors, []);
await ctx.close();

// Exit course button: returns to the LMS.
const ctx2 = await browser.newContext();
const p2 = await ctx2.newPage();
await p2.route('**/course/index.html**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
await p2.route('**/back.html', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>LMS</h1>' }));
await p2.route('**/fetch-token**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ 'auth-token': 'T0K3N' }) }));
const s2 = [];
await p2.route('**/lrs/**', (r) => {
  const u = new URL(r.request().url());
  if (u.pathname.endsWith('/statements')) { s2.push(JSON.parse(r.request().postData()).verb.id.split('/').pop()); return r.fulfill({ body: '["x"]' }); }
  if (u.searchParams.get('stateId') === 'LMS.LaunchData') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(launchData) });
  return r.fulfill({ status: 204, body: '' });
});
await p2.goto(`${origin}/course/index.html?${q}`, { waitUntil: 'domcontentloaded' });
await p2.waitForSelector('.player', { timeout: 20000 });
await p2.waitForTimeout(800);
for (let i = 0; i < 12; i++) {
  const next = p2.locator('button:has-text("Next")').first();
  if (!(await next.count()) || await next.isDisabled().catch(() => true)) break;
  await next.click(); await p2.waitForTimeout(200);
}
await p2.locator('button.player-chrome-btn', { hasText: 'Finish' }).click();
await p2.waitForURL('**/back.html', { timeout: 6000 }).catch(() => {});
check('Exit course lands on the LMS return URL', p2.url().endsWith('/back.html'), p2.url());
eq('terminated was sent before leaving', s2[s2.length - 1], 'terminated');

await browser.close();
finish();
