// A learner leaves partway, the course is changed and published again, and the
// learner comes back: same slide, same slides seen, same answers. Set
// OLD_PLAYER to a player.html from before 0.2.229 to have that version save
// the older progress for real.
import { readFileSync } from 'node:fs';
import { eq, check, finish, launch, demoProject, editorPage, goToSlideWith, BASE } from './harness.mjs';

const player = readFileSync(new URL('../../dist/player.html', import.meta.url), 'utf8');
const oldPlayer = process.env.OLD_PLAYER ? readFileSync(process.env.OLD_PLAYER, 'utf8') : null;
const course = (project, html = player) => html.replace('<head>', () => `<head>\n<script>window.FORGE_PUBLISH = { target: "web" };</script>\n<script id="forge-project" type="application/json">${JSON.stringify(project).replace(/</g, '\\u003c')}</script>\n`);
const copy = (v) => JSON.parse(JSON.stringify(v));

const browser = await launch();
const project = await demoProject();
const KEY = `elearnforge.resume.${project.title}`;

// Plays to the quiz, answers it right and leaves. Then opens `later`.
async function comeBack(later, { saved = (s) => s, html = player } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  let body = course(project, html);
  await page.route('**/course.html', (r) => r.fulfill({ contentType: 'text/html', body }));
  const open = async () => { await page.goto(`${BASE}/course.html`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(900); };
  await open();
  await goToSlideWith(page, '.mc-choice.live');
  await page.locator('.mc-choice.live').nth(0).click();
  await page.locator('.mc-submit.live').first().click();
  await page.waitForTimeout(300);
  // Which slide is on the stage, by the objects drawn on it.
  const onStage = async (p) => {
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-block-id]')].map((e) => e.getAttribute('data-block-id')));
    return p.slides.find((s) => s.layers.some((l) => l.blocks.some((b) => ids.includes(b.id))))?.id ?? null;
  };
  const before = await onStage(project);
  await page.goto('about:blank'); // leaving saves
  await page.goto(`${BASE}/player.html`, { waitUntil: 'domcontentloaded' });
  const progress = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(saved(progress))]);
  body = course(later);
  await open();
  const at = await onStage(later);
  await page.goto('about:blank');
  await page.goto(`${BASE}/player.html`, { waitUntil: 'domcontentloaded' });
  const again = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  await ctx.close();
  const seen = (s, p) => p.slides.filter((_, i) => s.vw[i] === '1').map((x) => x.id);
  return { before, at, wasSeen: seen(progress, project), seen: seen(again, later).sort(), an: [progress.an, again.an], sc: [progress.sc, again.sc] };
}

const extra = { ...copy(project.slides[0]), id: 'sld_new', name: 'Brand new', layers: [{ id: 'lay_new', name: 'Base', visibleByDefault: true, blocks: [] }], triggers: [] };
const added = copy(project); added.slides.unshift(extra);
const moved = copy(project); moved.slides.splice(1, 0, moved.slides.pop());
const same = async (name, later, opts) => {
  const r = await comeBack(later, opts);
  check(`${name}: the learner had got somewhere`, !!r.before && r.wasSeen.length > 1, JSON.stringify(r));
  eq(`${name}: back on the same slide`, r.at, r.before);
  eq(`${name}: same slides seen`, r.seen, [...r.wasSeen].sort());
  eq(`${name}: same score`, r.sc[1], r.sc[0]);
  check(`${name}: the answer is kept`, r.an[0].includes('1') && r.an[1].includes('1'), JSON.stringify(r.an));
};
await same('slide added in front', added);
await same('last slide moved up', moved);

// The editor writes the layout down when it opens an older project, and
// progress saved by an older version is read with it.
const page = await editorPage(browser);
await page.evaluate((p) => { delete p.resumeBase; window.__forgeStore.getState().setProject(p); }, copy(project));
await page.waitForTimeout(1500); // autosave
eq('nothing written down while editing', await page.evaluate(() => window.__forgeStore.getState().project.resumeBase ?? null), null);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
const base = await page.evaluate(() => window.__forgeStore.getState().project.resumeBase ?? null);
eq('opening a saved project writes its layout down', base?.map((s) => s[0]), project.slides.map((s) => s.id));
await page.context().close();
const older = (s) => { const o = { ...s }; for (const k of ['fp', 'ck', 'sk', 'qk', 'bi', 'zk']) delete o[k]; return o; };
const opts = oldPlayer ? { html: oldPlayer } : { saved: older };
await same('older progress, slide added in front', { ...added, resumeBase: base }, opts);
await same('older progress, last slide moved up', { ...moved, resumeBase: base }, opts);

await browser.close();
finish();
