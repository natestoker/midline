// Writes src/schema/demos/covers.ts: a small picture of each sample course's
// title slide, for the cards on the Welcome window. Run it after changing one:
//   npm run build && node scripts/build-sample-covers.mjs
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const COURSES = {
  phishing: ['factory', 'createDemoProject'], extinguisher: ['demos/extinguisher', 'createExtinguisherProject'],
  hotel: ['demos/hotel', 'createHotelProject'], allergens: ['demos/allergens', 'createAllergensProject'],
  expenses: ['demos/expenses', 'createExpensesProject'], pizza: ['demoSpacePizza', 'createSpacePizzaProject']
};
const dir = mkdtempSync(join(tmpdir(), 'covers-'));
const server = createServer((q, r) => {
  try { r.setHeader('content-type', q.url.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(readFileSync(at(`dist${q.url.split('?')[0]}`))); }
  catch { r.statusCode = 404; r.end(); }
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const shots = await Promise.all(Object.entries(COURSES).map(async ([id, [file, make]]) => {
  const outfile = join(dir, `${id}.cjs`);
  await build({ entryPoints: [at(`src/schema/${file}.ts`)], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'error' });
  const course = createRequire(import.meta.url)(outfile)[make]();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript((p) => localStorage.setItem('elearnforge.preview', JSON.stringify(p)), course);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/player.html`);
  await page.waitForTimeout(6000);
  const png = (await page.locator('.player-stage').first().screenshot()).toString('base64');
  const src = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 400; c.height = 225;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, 400, 225);
    return c.toDataURL('image/webp', 0.8);
  }, png);
  return `  ${id}: '${src}'`;
}));
await browser.close();
server.close();
writeFileSync(at('src/schema/demos/covers.ts'), `// Pictures of the sample courses' title slides. Written by
// scripts/build-sample-covers.mjs.
/* eslint-disable */
export const COVERS = {
${shots.join(',\n')}
} as const;
`);
console.log(`${shots.length} covers, ${Math.round(shots.join('').length / 1024)} KB`);
