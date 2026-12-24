// Storyline's player settings and course menu: saved to a .story file, read
// back, changed there without touching the rest, and used by the player.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const mutate = (code) => ed.evaluate((c) => window.__forgeStore.getState().mutate(new Function('p', c)), code);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
let report = '', fileName = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  fileName = dl.suggestedFilename();
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'My course v2.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).sort();
const tocOf = (parts) => parts['story/story.xml'].match(/<toc\b.*<\/toc>/s)[0];
const listed = (parts) => (tocOf(parts).split('<deleted')[0].match(/<tocSlideEntry [^>]*>/g) ?? []).map((t) => /\sname="([^"]*)"/.exec(t)?.[1] ?? '');

const slide = (id, more = {}) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], timeline: { duration: 6, autoAdvance: false }, layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks: [
  { id: `${id}-t`, type: 'text', name: `${id} words`, x: 40, y: 40, w: 400, h: 60, props: { html: `<p>${id}</p>`, fontSize: 20, color: '#112233', align: 'left', valign: 'top' } }] }], ...more });
const course = {
  id: 'p', title: 'Player & menu', variables: [],
  player: { next: { show: true, label: 'Onward' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: true, open: true, numbers: false }, volume: true, replay: true, chrome: 'light', accent: '#a02040', pageColor: '#e8e8ff' },
  slides: [slide('One'), slide('Two', { menu: { title: 'The <second> one' } }), slide('Three', { menu: { hidden: true } }), slide('Four')]
};

// ---- in the player ----
const pl = await playerPage(browser, course);
const rows = (page) => page.locator('.player-menu-label').allInnerTexts();
eq('the menu is open at the start, with its own titles and no hidden slide', await rows(pl), ['One', 'The <second> one', 'Four']);
eq('and no numbers', await pl.locator('.player-menu-num').count(), 0);
eq('the color behind the slide shows', await pl.locator('.player-stage-area').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(232, 232, 255)');
const seconds = async () => Number((await pl.locator('.player-time').innerText()).split('s')[0]);
await pl.waitForFunction(() => Number(document.querySelector('.player-time').textContent.split('s')[0]) >= 1.5);
await pl.locator('.player-replay').click();
check('Replay starts the slide again', (await seconds()) < 1, String(await seconds()));
eq('axe: the player with these settings', await axeViolations(pl), []);
const phone = await playerPage(browser, course, { viewport: { width: 390, height: 800 }, mobile: true });
eq('the menu starts open, but closed on a phone', await Promise.all([pl, phone].map((p) => p.locator('.player-sidenav.open').count())), [1, 0]);
const bare = await playerPage(browser, { ...course, player: { ...course.player, menu: { show: false }, playPause: false, replay: false, seekbar: 'hidden' } });
eq('menu, play, replay and seekbar can all be left out', await Promise.all(['.player-hamburger', '.player-play', '.player-replay', '.player-timeline input[type=range]'].map((s) => bare.locator(s).count())), [0, 0, 0, 0]);

const dark = await playerPage(browser, { ...course, player: { ...course.player, chrome: 'dark', accent: '#131f6b', pageColor: undefined, titlePosition: 'top' } });
eq('axe: a dark accent stays readable on the dark player', await axeViolations(dark), []);

// ---- to a file and back ----
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), course);
const made = await save();
const before = await partsOf(made);
eq('the menu is written, a renamed entry with its number in front', listed(before), ['', '1.2 The &lt;second&gt; one', '']);
check('Replay is saved with the seekbar', /name="seekbar" value="true"/.test(before['story/playerProps.xml']) && /name="replay" value="true"/.test(before['story/playerProps.xml']));
const opened = await open(made);
eq('the settings come back', [opened.player.next.label, opened.player.menu, opened.player.volume, opened.player.replay, opened.player.chrome, opened.player.accent, opened.player.pageColor],
  ['Onward', { show: true, open: true, numbers: false }, true, true, 'light', '#a02040', '#e8e8ff']);
eq('the menu comes back', opened.slides.map((s) => s.menu ?? null), [null, { title: 'The <second> one' }, { hidden: true }, null]);
eq('saved with no edits, every part is identical', differ(before, await partsOf(await save())), []);
eq('under the name of the file that was opened', fileName, 'My course v2.story');

// ---- changed in the editor ----
await mutate("p.player.menu.locked = true; p.player.accent = '#205080'; p.player.volume = undefined; p.slides[1].menu = { hidden: true }; p.slides[2].menu = undefined; p.slides[3].menu = { title: 'Last' };");
const changed = await partsOf(await save());
eq('only the player and the menu change', differ(before, changed), ['story/playerProps.xml', 'story/story.xml']);
eq('the new menu', listed(changed), ['', '', '1.4 Last']);
const parsed = await ed.evaluate((xs) => xs.map((x) => !new DOMParser().parseFromString(x.replace(/^\uFEFF/, ''), 'application/xml').querySelector('parsererror')), [changed['story/playerProps.xml'], changed['story/story.xml']]);
eq('both still parse', parsed, [true, true]);
const again = await open(await save());
eq('and all of it reads back', [again.player.menu.locked, again.player.accent, !!again.player.volume, again.slides.map((s) => s.menu ?? null)], [true, '#205080', false, [null, { hidden: true }, null, { title: 'Last' }]]);

await mutate('p.player.swipe = true;');
await save();
check('a setting only Midline has is named in the report', /swiping[\s\S]*only Midline's player has this/.test(report), report);

// A project opened before Midline read these keeps the file's own.
await mutate("delete p.storySource.player; p.player = { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: false } }; p.slides.forEach((s) => { delete s.menu; });");
const older = await partsOf(await save());
eq('an older project leaves the player and the menu alone', [listed(older), older['story/playerProps.xml'] === changed['story/playerProps.xml']], [['', '', '1.4 Last'], true]);

// ---- the controls ----
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), course);
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav-item', { hasText: 'Player' }).click();
for (const [label, on] of [['Menu open at the start', true], ['Numbers in the menu', false], ['Play and pause button', true], ['Replay button', true]]) eq(`${label} shows its setting`, await ed.locator('.cs-toggle', { hasText: label }).locator('input').isChecked(), on);
await ed.locator('.cs-toggle', { hasText: 'Replay button' }).locator('input').uncheck();
eq('and changes it', !!(await project()).player.replay, false);
eq('axe: Player settings', await axeViolations(ed, '.cs-root'), []);

await browser.close();
finish();
