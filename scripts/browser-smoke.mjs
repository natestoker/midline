// Cross-browser smoke test for the ROADMAP beta item "the core flow works with
// no console errors on Chrome, Edge, Firefox and Safari".
//   npm run build && node scripts/browser-smoke.mjs [chromium|msedge|firefox|webkit]
// Opens dist/index.html straight from disk (file://, the way people use the
// one-file editor), plays the demo course in Preview, publishes it as a web
// file and opens that file, failing on any page error or console error.
// msedge uses the installed Edge; firefox and webkit need
// `npx playwright install firefox webkit` (webkit stands in for Safari).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(import.meta.url);
const pw = require('playwright');
const which = process.argv[2] ?? 'chromium';
const engine = which === 'msedge' || which === 'chrome' ? pw.chromium : pw[which];
if (!engine) { console.error(`Unknown browser ${which}`); process.exit(2); }

let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const errors = [];
const watch = (page, where) => {
  page.on('pageerror', (e) => errors.push(`${where}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${where} console: ${m.text()}`); });
};

const browser = await engine.launch(which === 'msedge' || which === 'chrome' ? { channel: which } : {});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
watch(page, 'editor');
await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
await page.waitForSelector('text=Phishing Awareness');
check(`${which}: editor opens from disk`, true);
await page.keyboard.press('Escape');

// Preview: walk every slide with the player's Next button.
await page.getByRole('button', { name: 'Preview options' }).click();
await page.locator('.menu-item', { hasText: 'Preview from the start' }).click();
const next = page.getByRole('button', { name: 'Next', exact: true }).last();
await next.waitFor();
const seen = [];
for (let i = 0; i < 8; i++) {
  const label = (await page.locator('main[aria-label*=" of "]').first().getAttribute('aria-label').catch(() => '')) ?? '';
  if (!seen.includes(label)) seen.push(label);
  if (!(await next.isEnabled().catch(() => false))) break;
  await next.click();
  await page.waitForTimeout(500);
}
check(`${which}: Preview reaches the last slide`, seen.some((s) => /slide 6 of 6/.test(s)), seen.join(' | '));
await page.keyboard.press('Escape');

// Publish as a web file and open what comes out.
await page.getByRole('button', { name: 'Publish', exact: true }).click();
await page.waitForSelector('.pd-root');
await page.locator('.pd-target', { hasText: 'Web' }).first().click();
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.pd-publish').click()]);
const out = join(mkdtempSync(join(tmpdir(), 'midline-smoke-')), dl.suggestedFilename());
await dl.saveAs(out);
check(`${which}: web publish downloads a file`, /\.html?$|\.zip$/.test(out), out);
if (/\.html?$/.test(out)) {
  const course = await ctx.newPage();
  watch(course, 'published');
  await course.goto(pathToFileURL(out).href);
  await course.waitForSelector('text=Phishing Awareness');
  check(`${which}: published course opens from disk`, true);
}

check(`${which}: no page or console errors`, errors.length === 0, '\n   ' + errors.join('\n   '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
