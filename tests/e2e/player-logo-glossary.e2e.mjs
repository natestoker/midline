// The player's logo and glossary, and links to slides: saved to a .story file,
// read back, and changed there without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const mutate = (code, arg) => ed.evaluate(([c, a]) => window.__forgeStore.getState().mutate((p) => new Function('p', 'a', c)(p, a)), [code, arg]);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Logo.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const PLAYER = 'story/playerProps.xml';
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).sort();
const tabOf = (parts) => /<listitem name="glossary"[^>]*value="(\w+)"/.exec(parts[PLAYER])[1];
const terms = (p) => (p.glossary ?? []).map((t) => [t.term, t.definition]);
const pngOf = (w, h, color) => ed.evaluate(([a, b, c]) => { const k = document.createElement('canvas'); k.width = a; k.height = b; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, a, b); return k.toDataURL('image/png'); }, [w, h, color]);
const RED = await pngOf(40, 20, '#cc0000'), BLUE = await pngOf(30, 60, '#0000cc');

const slide = (id, html) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], timeline: { duration: 5, autoAdvance: false }, layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks: [
  { id: `${id}-t`, type: 'text', name: `${id} words`, x: 40, y: 40, w: 500, h: 120, props: { html, fontSize: 20, color: '#112233', align: 'left', valign: 'top' } }] }] });
const base = { show: true, label: 'Next' };
const course = {
  id: 'p', title: 'Logo', variables: [],
  player: { next: base, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: true, open: true }, logo: RED, logoAlt: 'Acme & "Sons"' },
  glossary: [{ id: 'g1', term: 'Phishing', definition: 'A <fake> message.\nSecond "line".' }, { id: 'g2', term: 'Spoofing', definition: 'Faking a sender' }, { id: 'g3', term: ' ', definition: 'no term' }],
  slides: [slide('One', '<p>Go to <a href="#slide:Two">the <b>second</b> &amp; last page</a>, <a href="#slide:next">onward</a> or <a href="https://example.com/a">a site</a>.</p>'), slide('Two', '<p>Two</p>')]
};

// ---- in the player ----
const pl = await playerPage(browser, course);
eq('the logo shows with its description', await pl.locator('.player-menu-logo').getAttribute('alt'), 'Acme & "Sons"');
await pl.getByRole('button', { name: 'Glossary' }).click();
eq('the glossary lists its terms', await pl.locator('.player-glossary-word').allInnerTexts(), ['Phishing', 'Spoofing']);
eq('axe: the player with a logo and the glossary open', await axeViolations(pl), []);
const quiet = await playerPage(browser, { ...course, player: { ...course.player, glossaryTab: false } });
eq('the Glossary button can be left out', await quiet.getByRole('button', { name: 'Glossary' }).count(), 0);

// ---- a new file ----
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), course);
const first = await save();
const parts = await partsOf(first);
const props = parts[PLAYER];
const g = /<logo assetguid="([^"]+)" AssetName="Logo\.png" imageSourceType="mediaLibrary"><asset>([^<]+)</.exec(props);
eq('the logo is written with a copy of the picture', g?.[2], RED.split(',')[1]);
check('and listed in the course and the theme', ['story/story.xml', 'story/theme/theme.xml'].every((p) => parts[p].includes(`<media g="${g[1]}"`)));
const file = Object.keys(parts).find((k) => k.startsWith('story/media/') && parts[k] === RED.split(',')[1]);
check('the course names its file', !!file && parts['story/_rels/story.xml.rels'].includes(`/${file}`), file);
eq('its size is stored', [...props.matchAll(/<option name="(?:html5_)?logo_url"[^>]*>.*?<\/properties>/gs)].map((m) => [...m[0].matchAll(/value="(\d+)"/g)].map((x) => Number(x[1]))), [[40, 20], [40, 20]]);
eq('the glossary tab is on', tabOf(parts), 'true');
const triggers = [...parts['story/slides/slide.xml'].matchAll(/<hlinkTrig .*?<\/hlinkTrig>/gs)].map((m) => /<customData[^>]*data="([^"]*)"/.exec(m[0])?.[1]);
eq('a slide link carries its words for the Triggers panel, a web link its address', triggers, ['the second &amp; last page', 'onward', 'https://example.com/a']);

// ---- read back ----
let p = await open(first);
eq('the logo and its description come back', [p.player.logo, p.player.logoAlt], [RED, 'Acme & "Sons"']);
eq('so do the terms, line breaks included', [terms(p), p.player.glossaryTab], [course.glossary.slice(0, 2).map((t) => [t.term, t.definition]), undefined]);
check('the picture is not kept twice', !JSON.stringify(p.storySource).includes('base64'));
eq('saved again with nothing changed, nothing changes', differ(parts, await partsOf(await save())), []);

// ---- one change at a time ----
await open(first);
await mutate('p.glossary[1].definition = a; p.glossary.push({ id: "n", term: "New", definition: "Added" });', 'Changed');
let now = await partsOf(await save());
eq('a changed glossary changes only the player settings', differ(parts, now), [PLAYER]);
const guids = (x) => [...x.matchAll(/<term [^>]*TranslationGuid="([^"]+)"/g)].map((m) => m[1]);
eq('terms from the file keep their guids', guids(now[PLAYER]).slice(0, 2), guids(props));
eq('and the new one is there', guids(now[PLAYER]).length, 3);

await open(first);
await mutate('p.player.logoAlt = "Just Acme";');
now = await partsOf(await save());
eq('a new description changes one setting', [differ(parts, now), now[PLAYER] === props.replace('altText="Acme &amp; &quot;Sons&quot;"', 'altText="Just Acme"')], [[PLAYER], true]);

await open(first);
await mutate('p.player.logo = a;', BLUE);
const swapped = await save();
now = await partsOf(swapped);
eq('a new logo brings its picture', differ(parts, now).map((k) => (k.startsWith('story/media/') ? 'media' : k)).sort(), ['media', 'story/_rels/story.xml.rels', PLAYER, 'story/story.xml', 'story/theme/theme.xml']);
eq('and comes back', (await open(swapped)).player.logo, BLUE);

await open(first);
await mutate('delete p.player.logo; delete p.player.logoAlt; p.player.glossaryTab = false;');
const bare = await save();
now = await partsOf(bare);
eq('no logo and the glossary tab off', [/<logo [^>]*>/.exec(now[PLAYER])[0], /name="logo_enabled" value="(\w+)"/.exec(now[PLAYER])[1], tabOf(now), guids(now[PLAYER]).length], ['<logo assetguid="00000000-0000-0000-0000-000000000000" AssetName="" imageSourceType="" />', 'false', 'false', 2]);
p = await open(bare);
eq('terms behind a hidden tab stay, and stay hidden', [p.player.logo, terms(p).length, p.player.glossaryTab], [undefined, 2, false]);
check('and the report says so', /glossary has 2 terms, but its tab is turned off/.test(report), report);

// ---- a project opened before Midline read these ----
await open(first);
await mutate('delete p.storySource.logo; delete p.storySource.glossary; delete p.glossary; delete p.player.logo; delete p.player.logoAlt;');
eq('its unread logo and terms are left alone', differ(parts, await partsOf(await save())), []);
await mutate('p.glossary = [{ id: "x", term: "Mine", definition: "Own" }];');
eq('and its own terms join them', [...(await partsOf(await save()))[PLAYER].matchAll(/<term name="([^"]*)"/g)].map((m) => m[1]), ['Phishing', 'Spoofing', 'Mine']);

// ---- in Course settings ----
await open(first);
await ed.evaluate(() => window.__forgeStore.getState());
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav button, .cs-side button, [role=tab]').filter({ hasText: 'Glossary' }).first().click();
await ed.getByLabel('Show the Glossary button to learners').uncheck();
eq('the Glossary button is a setting', (await project()).player.glossaryTab, false);
await ed.waitForTimeout(400);
eq('axe: glossary settings', await axeViolations(ed, '.cs-root'), []);
await ed.locator('.cs-nav button, .cs-side button, [role=tab]').filter({ hasText: 'Player' }).first().click();
await ed.getByLabel('Description for screen readers').fill('Acme');
eq('so is the logo description', (await project()).player.logoAlt, 'Acme');
await ed.waitForTimeout(400);
eq('axe: player settings', await axeViolations(ed, '.cs-root'), []);
eq('no errors', errors, []);
await finish(browser);
