// Artwork a slide takes from its Storyline layout and master: what shows, at
// what size, and changing it on one slide without touching the layout or the
// other slides. Also a new group, saved over a Storyline file with what is in it.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));

const box = (id, name, x, y, w = 160, h = 70, fill = '#117788') => ({ id, type: 'shape', name, x, y, w, h, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0 } });
const group = (id, name, x, y) => ({ id, type: 'group', name, x, y, w: 200, h: 80, props: { blocks: [box(`${id}-1`, `${name} left`, 0, 0, 90, 80, '#992211'), box(`${id}-2`, `${name} right`, 110, 0, 90, 80, '#229911')] } });
const slide = (id, name, blocks) => ({ id, title: name, name, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visibleByDefault: true, blocks }] });
const course = {
  id: 'p', title: 'Layouts', variables: [], scenes: [{ id: 'a', name: 'First' }],
  slides: [
    ...['One', 'Two', 'Three', 'Plain'].map((n, i) => slide(`s${i}`, n, [box(`own${i}`, `Own ${n}`, 400, 200)])),
    // Its objects are moved onto the layout and the master below.
    slide('src', 'Source', [box('logo', 'Logo', 700, 20, 200, 60, '#334455'), box('wide', 'Wide bar', 0, 980, 1920, 100, '#554433'), group('badge', 'Badge', 40, 400), box('stripe', 'Stripe', 0, 90, 960, 10, '#abcdef')])
  ].map((s) => ({ ...s, sceneId: 'a' }))
};
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir && /\.(xml|rels)$/.test(name)) parts[name] = await f.async('string');
  return { bytes, parts, report };
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Layouts.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}
const part = (parts, name) => Object.keys(parts).find((k) => /^story\/slides\/slide[^/]*\.xml$/.test(k) && new RegExp(`<sld\\b[^>]*name="${name}"`).test(parts[k]));
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && !k.startsWith('docProps/')).sort();
const at = (x, name) => new RegExp(` ${name}="([^"]*)"`).exec(x)?.[1];
const list = (x) => /<shapeLst>([\s\S]*)<\/shapeLst>/.exec(x)[1];
// The whole element of a named object.
const element = (x, name) => {
  const open = new RegExp(`<(\\w+) g="[^"]*"[^>]*typeName="${name}"[^>]*>`).exec(x);
  let depth = 0;
  for (const t of x.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*?(/?)>`, 'g'))) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) return x.slice(open.index, open.index + t.index + t[0].length); }
  return '';
};
const named = (s, name, layer = 0) => s.layers[layer].blocks.find((b) => b.name === name);
const names = (s) => s.layers[0].blocks.map((b) => b.name);
const spot = (b) => [b.x, b.y, b.w, b.h].map(Math.round);
const bySlide = (p, name) => p.slides.find((s) => s.name === name);

await set(course);
const made = await save();
const zip = await JSZip.loadAsync(made.bytes);
const source = made.parts[part(made.parts, 'Source')];
const layoutG = at(/<sld [^>]*>/.exec(source)[0], 'layoutG');
const layoutPath = Object.keys(made.parts).find((k) => /^story\/slideLayouts\/[^/]+\.xml$/.test(k) && at(/<layout [^>]*>/.exec(made.parts[k])[0], 'internalG') === layoutG);
const masterPath = Object.keys(made.parts).find((k) => /slideMasters\/_rels\//.test(k) && made.parts[k].includes(`/${layoutPath}"`)).replace('_rels/', '').replace('.rels', '');
const put = (x, items) => (/<shapeLst>/.test(x) ? x.replace('<shapeLst>', `<shapeLst>${items}`) : x.replace(/<shapeLst \/>/, `<shapeLst>${items}</shapeLst>`));
const flag = (x, tag, v) => x.replace(new RegExp(`(<${tag} [^>]*?showMasterSp=")\\w+"`), `$1${v}"`);
// New ids, so that nothing on a slide has the same one.
const reId = (x) => { const ids = new Map(); return x.replace(/(?<![\w-])([0-9a-f]{8})(-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g, (m, a, b) => { if (/^0{8}/.test(m) || made.parts['story/story.xml'].includes(m) || m === '7f817a98-1fec-49af-97a0-9a010cd18ba4') return m; if (!ids.has(m)) ids.set(m, a.split('').reverse().join('') + b); return ids.get(m); }); };
const wide = element(source, 'Wide bar').replace(/<sldSz [^>]*>/, '<sldSz w="1920" h="1080" />');
const layoutArt = reId([element(source, 'Logo'), wide, element(source, 'Badge'), element(source, 'Badge left'), element(source, 'Badge right')].join(''));
const masterArt = reId(element(source, 'Stripe'));
const build = async (layoutFlag) => {
  zip.file(layoutPath, flag(put(made.parts[layoutPath], layoutArt), 'layout', layoutFlag));
  zip.file(masterPath, put(made.parts[masterPath], masterArt));
  zip.file(part(made.parts, 'Plain'), flag(made.parts[part(made.parts, 'Plain')], 'sld', 'true'));
  return zip.generateAsync({ type: 'nodebuffer' });
};
eq('the test layout has a place for artwork', /typeName="Logo"/.test(flag(put(made.parts[layoutPath], layoutArt), 'layout', 'false')), true);

// --- what shows ---
const hiding = await open(await build('true'));
eq('a layout that hides background graphics leaves the master\'s artwork out', [names(bySlide(hiding, 'One')).includes('Stripe'), names(bySlide(hiding, 'One')).includes('Logo')], [false, true]);
const original = await build('false');
const first = await open(original);
eq('master artwork, then layout artwork, then the slide\'s own', names(bySlide(first, 'One')), ['Stripe', 'Logo', 'Wide bar', 'Badge', 'Own One']);
eq('a slide that hides background graphics has only its own', names(bySlide(first, 'Plain')), ['Own Plain']);
eq('artwork drawn for a larger slide is brought to this one\'s size', spot(named(bySlide(first, 'One'), 'Wide bar')), [0, 490, 960, 50]);
const before = await save();
const unedited = { parts: before.parts };
eq('nothing changed, nothing written', before.report.includes('its own copy'), false);

// --- changed on two slides ---
const p = await get();
const one = bySlide(p, 'One'), two = bySlide(p, 'Two');
named(one, 'Logo').x = 500;
two.layers[0].blocks = two.layers[0].blocks.filter((b) => b.name !== 'Badge');
await set(p);
const edited = await save();
const changed = differ(unedited.parts, edited.parts).filter((k) => !/\/story\.xml$|theme\.xml$/.test(k));
eq('only those two slides are different in the file', changed.filter((k) => !k.endsWith('.rels')), [part(edited.parts, 'One'), part(edited.parts, 'Two')].sort());
eq('they no longer take the layout\'s artwork', ['One', 'Two', 'Three'].map((n) => at(/<sld [^>]*>/.exec(edited.parts[part(edited.parts, n)])[0], 'showMasterSp')), ['true', 'true', 'false']);
eq('and keep their layout', at(/<sld [^>]*>/.exec(edited.parts[part(edited.parts, 'One')])[0], 'layoutG'), layoutG);
check('the report says what happened', /One\s+you changed "Logo" from the slide's layout, so this slide now has its own copy/.test(edited.report), edited.report);
const ids = ['One', 'Two'].flatMap((n) => [...list(edited.parts[part(edited.parts, n)]).matchAll(/<\w+ g="([^"]+)" verG="[^"]*" [^>]*typeName="(?:Logo|Stripe|Wide bar|Badge[^"]*)"/g)].map((m) => m[1]));
eq('each copy has ids of its own', [ids.length, new Set(ids).size, ids.some((g) => edited.parts[layoutPath].includes(g))], [9, 9, false]);
const again = await open(edited.bytes);
eq('the moved logo opens where it was put', spot(named(bySlide(again, 'One'), 'Logo')), [500, 20, 200, 60]);
eq('with everything else in its place and order', names(bySlide(again, 'One')), ['Stripe', 'Logo', 'Wide bar', 'Badge', 'Own One']);
eq('the group kept what is in it', named(bySlide(again, 'One'), 'Badge').props.blocks.length, 2);
eq('the deleted group stays deleted', names(bySlide(again, 'Two')), ['Stripe', 'Logo', 'Wide bar', 'Own Two']);
eq('the third slide still has the layout\'s logo', spot(named(bySlide(again, 'Three'), 'Logo')), [700, 20, 200, 60]);

// --- brought forward, and a trigger of its own ---
await open(original);
const q = await get();
const three = bySlide(q, 'Three');
three.layers[0].blocks = [...three.layers[0].blocks.filter((b) => b.name !== 'Logo'), named(three, 'Logo')];
const logo1 = named(bySlide(q, 'One'), 'Logo');
bySlide(q, 'One').triggers.push({ id: 'go', event: 'onClick', sourceBlockId: logo1.id, conditions: [], actions: [{ id: 'go-a', type: 'nextSlide' }] });
await set(q);
const third = await save();
const back = await open(third.bytes);
eq('artwork brought to the front stays there', names(bySlide(back, 'Three')), ['Stripe', 'Wide bar', 'Badge', 'Own Three', 'Logo']);
const r1 = bySlide(back, 'One');
eq('a trigger on layout artwork is saved with it', r1.triggers.filter((t) => t.event === 'onClick').map((t) => [t.sourceBlockId === named(r1, 'Logo').id, t.actions[0].type]), [[true, 'nextSlide']]);

// --- a new group on a slide of the file ---
await open(original);
const g = await get();
bySlide(g, 'Three').layers[0].blocks.push(group('fresh', 'Fresh', 300, 400));
await set(g);
const withGroup = await open((await save()).bytes);
eq('a new group is saved with what is in it', named(bySlide(withGroup, 'Three'), 'Fresh')?.props.blocks.map((b) => b.name), ['Fresh left', 'Fresh right']);

eq('no errors on the page', errors, []);
await browser.close();
finish();
