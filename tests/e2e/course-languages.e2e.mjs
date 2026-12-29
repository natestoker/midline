// One course in several languages: added and translated in the editor, with its
// own sound, pictures, timing and resources, then chosen by the learner.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, publishedPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);

const words = (id, html, x, y) => ({ id, type: 'text', name: id, x, y, w: 300, h: 60, props: { html, fontSize: 24, color: '#111111', align: 'left' } });
const box = (id, x, y, text) => ({ id, type: 'shape', name: id, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0, text: { html: text, fontSize: 18, color: '#ffffff', align: 'center' } } });
const slide = (id, name, blocks, more = {}) => ({ id, title: name, name, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visibleByDefault: true, blocks }], ...more });
const course = {
  id: 'langs', title: 'Safety', variables: [], resources: [{ id: 'r', title: 'Guide', url: 'https://example.com/en' }],
  slides: [
    slide('one', 'Welcome', [words('hello', 'Hello', 100, 60), { ...box('late', 100, 200, 'Later'), timing: { start: 1 } }], { timeline: { duration: 4, autoAdvance: false } }),
    slide('two', 'Pick', ['A', 'B', 'C', 'D', 'E', 'F'].map((k, i) => box(`c${k}`, 60 + (i % 3) * 220, 120 + Math.floor(i / 3) * 140, `Answer ${k}`)), { question: { kind: 'pickOne', shuffle: true, choices: ['A', 'B', 'C', 'D', 'E', 'F'].map((k, i) => ({ blockId: `c${k}`, correct: i === 0 })) } }),
    slide('three', 'End', [words('bye', 'Goodbye', 100, 60)])
  ]
};
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), course);
eq('no language menu for a course in one language', await ed.locator('.status-language').count(), 0);

const openDialog = async () => {
  await ed.getByRole('button', { name: 'Change the whole course' }).click();
  await ed.locator('.menu-item', { hasText: 'Languages and translation' }).click();
  await ed.waitForSelector('.tr');
};
await openDialog();
await ed.getByLabel('Add a language').selectOption('es');
check('the new language starts untranslated', /^0 of \d+ texts translated$/.test(await ed.locator('.tr-langs li').nth(1).locator('small').innerText()));
eq('translations go into it', await ed.getByLabel('Put translations in').inputValue(), 'es');

// Out to a file, translated, and back in.
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.getByRole('button', { name: 'Export CSV' }).click()]);
eq('the file is named for its language', dl.suggestedFilename(), 'Safety-es-text.csv');
const es = { Hello: 'Hola', Later: 'Luego', Goodbye: 'Adiós', Welcome: 'Bienvenida', Pick: 'Elija', End: 'Fin', Safety: 'Seguridad' };
const project0 = await get();
const csv = ['id,translation'];
const ids = [...readFileSync(await dl.path(), 'utf8').matchAll(/^"?([^",\n]*\|\|?[^",\n]*)"?,/gm)].map((m) => m[1]);
eq('the file lists every text', ids.length, 13);
const source = Object.fromEntries([['||title', 'Safety'], ...course.slides.flatMap((s) => [[`${s.id}||name`, s.name], ...s.layers[0].blocks.map((b) => [b.type === 'text' ? `${s.id}|${b.id}|html` : `${s.id}|${b.id}|text.html`, (b.props.text ?? b.props).html])])]);
for (const [id, text] of Object.entries(source)) if (id !== 'three|bye|html') csv.push(`"${id}","${es[text] ?? text.replace('Answer', 'Respuesta')}"`);
await ed.locator('.tr input[type=file]').setInputFiles({ name: 'es.csv', mimeType: 'text/csv', buffer: Buffer.from(csv.join('\n')) });
await ed.locator('.tr-result.ok').waitFor();
check('says where the text went', (await ed.locator('.tr-result').innerText()).includes('into Español'), await ed.locator('.tr-result').innerText());
eq('the original text is unchanged', (await get()).slides.map((s) => s.name), project0.slides.map((s) => s.name));
eq('one text is left to translate', await ed.locator('.tr-lead').innerText().then((t) => t.split(' ')[0]), '1');
eq('axe: languages dialog', await axeViolations(ed, '[role=dialog]'), []);
await ed.getByRole('button', { name: 'Work in Español (Spanish)' }).click();

// Work in Spanish on the canvas.
await ed.waitForSelector('.lang-strip');
eq('the canvas shows Spanish', (await get()).slides[0].layers[0].blocks[0].props.html, 'Hola');
check('and draws it', (await ed.locator('.center').innerText()).includes('Hola'));
const match = ed.getByRole('group', { name: 'Match the original on this slide' });
check('nothing to match yet', await match.getByRole('button', { name: 'Timing' }).isDisabled());
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => {
  const s = p.slides[0];
  s.timeline.duration = 8; s.layers[0].blocks[1].timing.start = 3; s.layers[0].blocks[0].x = 400;
  p.resources[0].url = 'https://example.com/es';
}));
check('timing can match the original again', await match.getByRole('button', { name: 'Timing' }).isEnabled());
await match.getByRole('button', { name: 'Size and position' }).click();
eq('position matches the original', (await get()).slides[0].layers[0].blocks[0].x, 100);
eq('axe: strip and status bar', [await axeViolations(ed, '.lang-strip'), await axeViolations(ed, '.statusbar')], [[], []]);
await ed.waitForTimeout(1200); // autosave
await ed.reload({ waitUntil: 'domcontentloaded' });
await ed.waitForTimeout(1500);
let p = await get();
eq('a reload opens the original, with Spanish kept', [p.viewing, p.slides[0].timeline.duration, p.slides[0].layers[0].blocks[0].props.html, p.languages.map((l) => l.code)], [undefined, 4, 'Hello', ['es']]);

// Changed after it was translated.
await ed.evaluate(() => window.__forgeStore.getState().mutate((d) => { d.slides[0].layers[0].blocks[0].props.html = 'Hello there'; }));
await openDialog();
check('the dialog counts it', (await ed.locator('.tr-langs li').nth(1).innerText()).includes('1 changed since'));
await ed.keyboard.press('Escape');

// Preview opens in the language on screen.
await ed.getByLabel('Language on the canvas').selectOption('es');
await ed.waitForTimeout(1500);
if (process.env.SHOTS) await ed.screenshot({ path: `${process.env.SHOTS}/pv.png` });
await ed.getByRole('button', { name: 'Preview options' }).click();
await ed.locator('.menu-item', { hasText: 'Preview from the start' }).click();
await ed.waitForSelector('.preview-overlay .player');
eq('Preview is in Spanish', await ed.locator('.preview-overlay .player-language').inputValue(), 'es');
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);
if (await ed.locator('.preview-overlay').count()) await ed.getByRole('button', { name: 'Close (Esc)' }).click();

// Storyline gets the original only, and the report says so.
await ed.getByRole('button', { name: /^File/ }).click();
const [story] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await story.path()));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /slides\/slide.*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
eq('the Storyline file is in the original language', [xml.includes('Hello there'), xml.includes('Hola')], [true, false]);
await ed.getByText('only the original language is in this file').first().waitFor();
check('the save report names what stayed behind', true);

// The learner's side.
p = await get();
const published = await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.viewLanguage(null); return window.__forgeStore.getState().project; });
const page = await publishedPage(browser, published, 'web');
const lang = page.locator('.player-language');
eq('the menu lists both languages', await lang.locator('option').allInnerTexts(), ['English', 'Español']);
eq('it starts in the original', [await lang.inputValue(), (await page.locator('.player-stage').innerText()).includes('Hello there')], ['', true]);
await page.locator('button:has-text("Next")').first().click();
await page.waitForTimeout(500);
const places = () => page.locator('.player-stage [data-block-id^="c"]').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute('data-block-id'), `${e.style.left} ${e.style.top}`]).sort()));
const before = await places();
await lang.selectOption('es');
await page.waitForTimeout(600);
const stage = await page.locator('.player-stage').innerText();
check('same slide, now in Spanish', stage.includes('Respuesta A') && !stage.includes('Answer'), stage);
eq('shuffled answers keep their places', await places(), before);
check('there are six answers', Object.keys(before).length === 6);
eq('focus is on the menu', await page.evaluate(() => document.activeElement.className.includes('player-language')), true);
eq('the player itself is in Spanish', [await page.locator('.player[lang]').getAttribute('lang'), await lang.getAttribute('aria-label'), await page.locator('button:has-text("Siguiente")').count() > 0], ['es', 'Idioma', true]);
eq('axe: player with a language menu', await axeViolations(page), []);
await page.locator('.player-info-btn', { hasText: 'Recursos' }).click();
eq('Spanish has its own resource', await page.locator('.player-info-panel a').first().getAttribute('href'), 'https://example.com/es');
await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
eq('it comes back in Spanish, on the same slide', [await lang.inputValue(), (await page.locator('.player-stage').innerText()).includes('Respuesta A')], ['es', true]);
// Another browser, same saved progress (an LMS keeps it): opens in Spanish.
await page.evaluate(() => localStorage.removeItem('midline.language.langs'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);
eq('saved progress remembers the language', [await lang.inputValue(), (await page.locator('.player-stage').innerText()).includes('Respuesta A')], ['es', true]);
// The slide keeps its own length in each language.
await page.locator('button:has-text("Atrás")').first().click();
await page.waitForTimeout(1500);
eq('an object still waits for its Spanish time', (await page.locator('.player-stage').innerText()).includes('Luego'), false);
await page.waitForTimeout(2300);
eq('and then appears', (await page.locator('.player-stage').innerText()).includes('Luego'), true);

// An address can ask for a language, and the browser's can be used.
const auto = await browser.newContext({ locale: 'es-MX' });
const second = await auto.newPage();
const html = await page.evaluate(() => fetch('/course.html').then((r) => r.text()));
await second.route('**/course.html*', (route) => route.fulfill({ contentType: 'text/html', body: html.replace('"id":"langs"', '"startLanguage":"browser","id":"langs"') }));
const base = new URL('/course.html', page.url()).href;
await second.goto(base, { waitUntil: 'domcontentloaded' });
await second.locator('.player-language').waitFor();
eq("starts in the browser's language", await second.locator('.player-language').inputValue(), 'es');
await second.goto(`${base}?lang=en`, { waitUntil: 'domcontentloaded' });
await second.locator('.player-language').waitFor();
eq('?lang= wins', await second.locator('.player-language').inputValue(), '');

// Phone: the menu fits.
await page.setViewportSize({ width: 390, height: 800 });
await page.waitForTimeout(500);
const b = await lang.boundingBox();
check('the menu fits on a phone', b && b.x >= 0 && b.x + b.width <= 390, JSON.stringify(b));
if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/phone.png` }); }

const light = await editorPage(browser, undefined, 'light');
await light.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.viewLanguage('es'); }, published);
await light.waitForSelector('.lang-strip');
eq('axe: strip in the light theme', await axeViolations(light, '.lang-strip'), []);
if (process.env.SHOTS) await light.screenshot({ path: `${process.env.SHOTS}/light.png` });
await light.getByLabel('Language on the canvas').selectOption('manage');
await light.waitForSelector('.tr');
eq('axe: dialog in the light theme', await axeViolations(light, '[role=dialog]'), []);
if (process.env.SHOTS) await light.screenshot({ path: `${process.env.SHOTS}/dialog.png` });

await browser.close();
finish();
