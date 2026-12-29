// The sample courses: the cards on the Welcome window open them, and each new
// one plays to its end with real clicks, typing and dragging in the player.
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { axeViolations, BASE, check, editorPage, eq, finish, launch, playerPage } from './harness.mjs';

const outfile = join(mkdtempSync(join(tmpdir(), 'samples-')), 'samples.cjs');
await build({ entryPoints: [fileURLToPath(new URL('../../src/schema/demos/index.ts', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error' });
const { SAMPLES } = createRequire(import.meta.url)(outfile);
const make = (id) => SAMPLES.find((s) => s.id === id).make();
const browser = await launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function welcome() {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.samples-card');
  eq('a card for each sample', await page.locator('.samples-card b').allInnerTexts(), SAMPLES.map((s) => s.title));
  check('the window fits a small laptop without scrolling', await page.evaluate(() => { const w = document.querySelector('.welcome'); return w.scrollHeight <= w.clientHeight + 1; }));
  eq('Welcome window: axe', await axeViolations(page, '.welcome'), []);
  await ctx.close();
  const ed = await editorPage(browser);
  let asked = 0;
  ed.on('dialog', (d) => { asked++; return d.dismiss(); });
  const title = () => ed.evaluate(() => window.__forgeStore.getState().project.title);
  const open = async (name) => { await ed.getByRole('button', { name: /^File/ }).click(); await ed.locator('.menu-item', { hasText: 'Sample courses' }).click(); await ed.locator('.samples-card', { hasText: name }).click(); };
  for (const s of SAMPLES) {
    await open(s.title);
    await ed.waitForTimeout(250);
    eq(`${s.title} opens, and the window closes`, [await title(), await ed.locator('.welcome').count()], [s.make().title, 0]);
  }
  // Opened and left as they were: nothing of the author's to keep.
  await ed.getByRole('button', { name: /^File/ }).click();
  await ed.locator('.menu-item', { hasText: 'My courses' }).click();
  await ed.locator('.mycourses-empty').waitFor();
  eq('no questions, and samples only looked at are not in My courses', [asked, await ed.locator('.mycourses-card').count()], [0, 0]);
}

// Three courses at a time: eight at once ran out of time on GitHub.
let free = 3;
const waiting = [];
async function play(id, run) {
  if (free) free--; else await new Promise((r) => waiting.push(r));
  const p = make(id);
  const page = await playerPage(browser, p);
  const at = (name, i = 0) => page.locator(p.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).filter((b) => b.name === name).map((b) => `[data-block-id="${b.id}"]:visible`).join(',')).nth(i);
  const on = async (slide) => { await page.waitForFunction((n) => document.querySelector('.player-body, body').innerText.includes(n), slide); await page.waitForTimeout(700); };
  const next = () => page.locator('.player-chrome-btn', { hasText: 'Next' }).click();
  const drag = async (from, to) => {
    const a = await from.boundingBox(), b = await to.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 10, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150);
  };
  const axe = async (what) => eq(`${id}, ${what}: axe`, await axeViolations(page, '.player-stage'), []);
  try { await run({ p, page, at, on, next, drag, axe }); } catch (e) { check(`${id} plays to the end`, false, e.message); }
  await page.context().close();
  if (waiting.length) waiting.shift()(); else free++;
}
const score = (page) => page.locator('.player-stage').innerText();
// Waits for the words, since GitHub's machine is slow. Still fails when they never come.
const shows = async (page, name, words) => {
  const ok = await page.waitForFunction((w) => document.querySelector('.player-stage')?.innerText.toLowerCase().includes(w), words.toLowerCase(), { timeout: 15000 }).then(() => true, () => false);
  check(name, ok, ok ? '' : await score(page));
};

const jobs = [
  welcome(),
  play('extinguisher', async ({ page, at, on, next, drag, axe }) => {
    await at('Start').click(); await on('Fight it or leave'); await next();
    await on('What the parts do'); await at('Gauge').click(); await axe('the 3D slide'); await next();
    await on('Remember PASS'); await next(); await on('Put it in order');
    for (const [i, want] of ['Pull the pin', 'Aim at', 'Squeeze', 'Sweep'].entries()) {
      const up = at('PASS in order').getByRole('button', { name: new RegExp(`^Move "?${want}.* up`, 'i') });
      const place = async () => (await at('PASS in order').locator('.seq-text').allInnerTexts()).findIndex((t) => t.startsWith(want));
      while ((await place()) > i) await up.click();
    }
    await at('PASS in order').getByRole('button', { name: 'Check' }).click(); await page.waitForTimeout(300);
    check('PASS goes in order', /Pull, aim, squeeze, sweep/.test(await score(page)), await score(page)); await next();
    await on('Letters on the label'); await at('Class K').click(); await page.waitForTimeout(300);
    check('a tile tells its story', /grease in commercial kitchens/.test(await score(page))); await axe('an open tile'); await next();
    await on('Which extinguisher?');
    for (const [what, cls] of [['A pan of hot oil', 'K'], ['A stack of pallets', 'A'], ['A laptop on its charger', 'C'], ['Spilled gasoline', 'B']]) await drag(at(what), at(`Class ${cls}`));
    await page.locator('.player-chrome-btn', { hasText: 'Submit' }).click(); await page.waitForTimeout(400);
    check('the fires sort right', /All four are right/.test(await score(page))); await at('Continue').click();
    await on('One try'); await page.getByText('Leave, close the door').click(); await at('Judgment call').getByRole('button', { name: 'Submit' }).click(); await page.waitForTimeout(300);
    check('and the judgment call is right', /You get one try/.test(await score(page)), await score(page)); await next();
    await on('How you did'); check('extinguisher: 100% and the passing line', /100%[\s\S]*nearest your desk/.test(await score(page)), await score(page)); await axe('results');
  }),
  ...[['good', [0, 0, 0], 'She came back'], ['bad', [2, 2], 'She walked out'], ['fair', [0, 1, 0, 1], 'She slept, at least']].map(([kind, picks, end]) =>
    play('hotel', async ({ p, page, at, axe }) => {
      await at('Take the night shift').click(); await page.waitForTimeout(900);
      const replies = p.slides.slice(1, 4).map((s) => s.layers[0].blocks.filter((b) => b.name?.startsWith('Reply: ')).map((b) => b.id));
      let slide = 0;
      for (const [i, pick] of picks.entries()) {
        await page.locator(`[data-block-id="${replies[slide][pick]}"]`).click(); await page.waitForTimeout(700);
        if (i === 0 && kind === 'good') await axe('a reply');
        await page.getByText(/^(Fix it|Keep going|Call the taxi|Try something else|Uh-oh|Wave goodbye)$/).locator('visible=true').first().click(); await page.waitForTimeout(800);
        if (!(kind === 'fair' && i === 1)) slide++;
      }
      await shows(page, `hotel, ${kind} ending`, end);
      if (kind === 'bad') { await at('Try again').click(); await shows(page, 'Try again goes back to the desk', 'I booked in March'); return; }
      await at('See what mattered').click(); await shows(page, 'and what mattered', 'Tonight first');
    })),
  play('allergens', async ({ p, page, at, on, next, drag, axe }) => {
    await at('Clock in').click(); await on('The big nine'); await at('Sesame').click(); await page.waitForTimeout(300);
    check('sesame mentions tahini', /Tahini/.test(await score(page))); await axe('an open tile'); await next();
    await on('When a guest tells you'); await next(); await on('Sort the order');
    for (const [what, to] of [['Butter croissant', 'Has milk in it'], ['Black coffee', 'No milk'], ['Pasta with parmesan', 'Has milk in it'], ['Bowl of grapes', 'No milk'], ['Oil and vinegar salad', 'No milk']]) await drag(at(what), at(to));
    await page.locator('.player-chrome-btn', { hasText: 'Submit' }).click(); await page.waitForTimeout(400);
    check('the order sorts right', /Table 4 can eat/.test(await score(page))); await at('Continue').click(); await page.waitForTimeout(700);
    const pool = p.slides.flatMap((s) => s.layers[0].blocks).filter((b) => b.type === 'multipleChoice');
    let asked = 0;
    for (; asked < 6; asked++) {
      const text = await score(page); const q = pool.find((b) => text.includes(b.props.question)); if (!q) break;
      const box = page.locator(`[data-block-id="${q.id}"]`);
      await box.getByText(q.props.choices.find((c) => c.id === q.props.correctChoiceIds[0]).text).click(); await box.getByRole('button', { name: 'Submit' }).click(); await next(); await page.waitForTimeout(700);
    }
    eq('three questions out of six', asked, 3);
    check('allergens: 100%', /100%/.test(await score(page)), await score(page));
  }),
  play('expenses', async ({ page, at, on, next }) => {
    await at("Let's go").click(); await on('Before you start'); await next(); await on('Watch it once'); await at('Play it').click();
    await page.waitForTimeout(400); for (let i = 0; i < 4; i++) { await next(); await page.waitForTimeout(400); }
    for (const [label] of [['Start'], ["I'm ready"]]) {
      await at(label).click(); await page.waitForTimeout(600);
      await page.getByLabel('New report', { exact: true }).click(); await page.waitForTimeout(500);
      await page.getByRole('textbox', { name: 'Report name' }).fill('Denver trip'); await at('Done').click(); await page.waitForTimeout(500);
      await page.getByLabel('Add receipt', { exact: true }).click(); await page.waitForTimeout(500);
      await page.getByLabel('Submit for approval', { exact: true }).click(); await page.waitForTimeout(700);
    }
    await on('Sent'); await next(); await on('How you did'); check('expenses: 100%', /100%/.test(await score(page)), await score(page));
  })
];
await Promise.all(jobs);
await browser.close();
finish();
