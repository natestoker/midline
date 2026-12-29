// Slide and layer transitions, and links inside text: set in the editor,
// played in the player, saved to a .story file, read back, and changed there
// without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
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
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Links.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const blockOf = (p, name) => p.slides[0].layers.flatMap((l) => l.blocks).find((x) => x.name === name);
const wordsOf = (p, name) => { const b = blockOf(p, name); return (b.type === 'text' ? b.props : b.props.text).html; };
const hrefs = (html) => [...html.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]);

const words = { fontSize: 20, color: '#112233', align: 'left', valign: 'top' };
const text = (id, y, html, extra = {}) => ({ id, type: 'text', name: id, x: 40, y, w: 420, h: 60, ...extra, props: { ...words, html } });
const shape = (id, x, y, extra = {}, props = {}) => ({ id, type: 'shape', name: id, x, y, w: 200, h: 90, ...extra, props: { kind: 'rectangle', fill: '#ffffff', borderColor: 'transparent', borderWidth: 0, ...props } });
const layer = (id, blocks, more = {}) => ({ id, name: id, visible: true, visibleByDefault: id === 'base', blocks, ...more });
const slide = (id, layers, more = {}) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], layers, ...more });
const course = {
  id: 'p', title: 'Links', variables: [{ id: 'v', name: 'Clicked', type: 'boolean', defaultValue: false }],
  slides: [
    slide('One', [
      layer('base', [
        text('Web', 40, '<p>Read <a href="https://example.com/a?b=1&amp;c=2">the <strong>guide</strong></a> first</p>'),
        text('Mail', 120, '<p>Ask <a href="mailto:help@example.com" style="color: inherit;">the team</a></p>'),
        text('Bad', 200, '<p>Never <a href="javascript:alert(1)">this</a></p>'),
        shape('Card', 520, 40, { stateStyles: { hover: { fill: '#ddeeff' } } }, { text: { ...words, html: '<p>Open <a href="https://example.com/card">the card</a></p>' } }),
        shape('Mover', 520, 200)
      ]),
      layer('Fading', [text('Faded', 300, '<p>Hello</p>')], { transition: 'fade', transitionSeconds: 0.7 }),
      layer('Morphing', [shape('Mover2', 700, 400, { name: 'Mover' })], { transition: 'morph', transitionSeconds: 0.9 })
    ], {
      transition: 'fade', transitionSeconds: 1.2,
      triggers: [
        { id: 't1', event: 'onClick', sourceBlockId: 'Web', conditions: [], actions: [{ type: 'setVariable', variableId: 'v', value: true }] },
        { id: 't2', event: 'onClick', sourceBlockId: 'Mail', conditions: [], actions: [{ type: 'showLayer', layerId: 'Fading' }] },
        { id: 't3', event: 'onClick', sourceBlockId: 'Bad', conditions: [], actions: [{ type: 'showLayer', layerId: 'Morphing' }] }
      ]
    }),
    slide('Two', [layer('base', [text('Zoomed', 40, '<p>Two</p>')])], { transition: 'zoom' }),
    slide('Three', [layer('base', [text('Plain', 40, '<p>Three</p>')])])
  ]
};

// ---- in the player ----
const pl = await playerPage(browser, course);
const link = (id) => pl.locator(`[data-block-id="${id}"] a`).first();
eq('a page opens beside the course', await link('Web').evaluate((a) => [a.target, a.rel]), ['_blank', 'noopener noreferrer']);
eq('an email link opens no window', await link('Mail').evaluate((a) => [a.target, a.getAttribute('href')]), ['', 'mailto:help@example.com']);
eq('a script is no link', await link('Bad').evaluate((a) => a.hasAttribute('href')), false);
await pl.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest?.('a[href]')) e.preventDefault(); }, true));
const animsOf = (id) => pl.evaluate((x) => [...document.querySelectorAll(`.player-layer[data-layer-id="${x}"], .player-layer[data-layer-id="${x}"] .player-block`)].flatMap((el) => el.getAnimations().map((a) => [a.id, a.effect.getTiming().duration])), id);
await link('Mail').click();
eq('a click on a link is not a click on its object', await pl.locator('[data-layer-id="Fading"]').count(), 0);
await pl.locator('[data-block-id="Mail"]').click({ position: { x: 300, y: 5 }, noWaitAfter: true });
await pl.waitForSelector('[data-layer-id="Fading"]');
eq('a layer fades in over its own time', await animsOf('Fading'), [['layer-in', 700]]);
await pl.locator('[data-block-id="Bad"]').click({ position: { x: 300, y: 5 }, noWaitAfter: true });
await pl.waitForSelector('[data-layer-id="Morphing"]');
const morphs = await animsOf('Morphing');
check('a layer morphs from the base layer', morphs.length > 0 && morphs.every(([id, ms]) => /^morph/.test(id) && ms === 900), JSON.stringify(morphs));

// ---- to a file and back ----
await set(course);
const made = await save();
check('a link that leads nowhere is reported', /1 link in text does not lead to a web page/.test(report), report);
check('a transition with no Storyline form is reported', /"Zoom in" transition was not saved/i.test(report), report);
const before = await partsOf(made);
const slidePath = (n) => Object.keys(before).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p) && before[p].includes(`name="${n}"`) && new RegExp(`<sld [^>]* name="${n}"`).test(before[p]));
const one = slidePath('One');
eq('the transitions are written', [...before[one].matchAll(/<trans dur="([^"]*)"><(\w+)/g)].map((m) => [m[1], m[2]]), [['PT1.2S', 'fade'], ['PT0.7S', 'fade'], ['PT0.9S', 'morph']]);
check('and only on the slide that has them', /<trans \/>/.test(before[slidePath('Two')]) && !/<trans dur/.test(before[slidePath('Three')]));

// Every linked run has its item, its trigger and its owner.
const linksIn = (xml) => ed.evaluate((x) => {
  // Some Chromium versions refuse XML that starts with a byte order mark.
  const doc = new DOMParser().parseFromString(x.replace(/^\uFEFF/, ''), 'application/xml');
  if (doc.querySelector('parsererror')) return { bad: ['the slide does not parse'], out: [] };
  const kid = (e, n) => [...e.children].find((c) => c.localName === n);
  const seen = [], bad = [], out = [];
  for (const o of doc.querySelectorAll('*')) {
    const list = kid(o, 'hLinkLst');
    if (!list) continue;
    const ids = [...new Set([...(kid(o, 'text')?.textContent ?? '').matchAll(/LinkId="([^"]+)"/g)].map((m) => m[1]))];
    const items = [...list.children], trigs = [...(kid(o, 'trigLst')?.children ?? [])].filter((t) => t.localName === 'hlinkTrig');
    if (JSON.stringify(items.map((i) => i.id || i.getAttribute('id'))) !== JSON.stringify(ids)) bad.push('items');
    items.forEach((i, k) => {
      const t = trigs[k], d = t && kid(t, 'data');
      if (!t || i.children[0].getAttribute('trigG') !== t.getAttribute('g') || i.children[0].getAttribute('g') !== i.getAttribute('id')) { bad.push('trigger'); return; }
      if (t.getAttribute('copiedG') !== o.getAttribute('g')) bad.push('owner');
      seen.push(t.getAttribute('g'), i.getAttribute('id'));
      const at = kid(d, 'other').getAttribute(d.getAttribute('action') === 'sendEmail' ? 'email' : 'open');
      // Storyline's trigger panel reads the address from customData.
      out.push([d.getAttribute('action'), kid(d, 'customData')?.getAttribute('data') === at ? at : `${at} without customData`]);
    });
    if (trigs.length !== items.length) bad.push('count');
  }
  if (new Set(seen).size !== seen.length) bad.push('an id is used twice');
  return { bad, out };
}, xml);
const wrote = await linksIn(before[one]);
eq('each link is whole, on the object and on its states', wrote, { bad: [], out: [
  ['jumpToFileUrl', 'https://example.com/a?b=1&c=2'], ['sendEmail', 'help@example.com'], ...Array(3).fill(['jumpToFileUrl', 'https://example.com/card'])] });
check('a linked run leaves the underline to the link', (before[one].match(/&lt;Style [^;]*?LinkId/g) ?? before[one].match(/LinkId=/g) ?? []).length > 0 && !/FontIsUnderline=(?:"|&quot;)True(?:"|&quot;)[^/]*LinkId/.test(before[one]));

const opened = await open(made);
const s1 = opened.slides[0];
eq('the slide transition comes back', [s1.transition, s1.transitionSeconds], ['fade', 1.2]);
eq('the layer transitions come back', s1.layers.map((l) => [l.transition ?? '', l.transitionSeconds ?? 0]), [['', 0], ['fade', 0.7], ['morph', 0.9]]);
eq('the links come back', ['Web', 'Mail', 'Bad', 'Card'].map((n) => hrefs(wordsOf(opened, n))), [['https://example.com/a?b=1&amp;c=2'], ['mailto:help@example.com'], [], ['https://example.com/card']]);
check('one link in two styles stays one link', /<a [^>]*>.*the .*guide.*<\/a>/.test(wordsOf(opened, 'Web')), wordsOf(opened, 'Web'));
const again = await partsOf(await save());
eq('saved with no edits, every part is identical', Object.keys({ ...before, ...again }).filter((k) => before[k] !== again[k]), []);

// ---- the editor ----
const web = blockOf(opened, 'Web').id;
const onCanvas = ed.locator(`.canvas-block[data-block-id="${web}"], [data-block-id="${web}"]`).first();
eq('a link on the canvas takes no clicks', await onCanvas.locator('a').first().evaluate((a) => getComputedStyle(a).pointerEvents), 'none');
await onCanvas.dblclick();
await ed.locator('.text-block.editing a').first().click();
await ed.getByRole('button', { name: 'Link', exact: true }).click();
const field = ed.getByRole('textbox', { name: 'Web page or email address' });
eq('the link button starts from the address it has', await field.inputValue(), 'https://example.com/a?b=1&c=2');
await field.fill('not an address');
await field.press('Enter');
check('a bad address is explained beside the field', await ed.getByText('That is not a web or email address.').isVisible());
await field.fill('www.example.org/new');
await field.press('Enter');
await ed.keyboard.press('Escape');
await ed.evaluate(() => document.activeElement?.blur());
await ed.waitForTimeout(300);
eq('and changes the whole link', [hrefs(wordsOf(await project(), 'Web').replace(/<a [^>]*?href/g, '<a href'))[0], (wordsOf(await project(), 'Web').match(/<a /g) ?? []).length], ['https://www.example.org/new', 1]);

await ed.keyboard.press('Escape');
await ed.locator('.layer-item', { hasText: 'Fading' }).first().click();
const layerSelect = ed.getByLabel('Transition for Fading');
await layerSelect.selectOption('morph');
await ed.getByLabel('Transition length in seconds for Fading').fill('0.3');
eq('a layer transition is set in the Layers panel', await project().then((p) => [p.slides[0].layers[1].transition, p.slides[0].layers[1].transitionSeconds]), ['morph', 0.3]);

const edited = await partsOf(await save());
eq('only the changed slide is written', Object.keys({ ...before, ...edited }).filter((k) => before[k] !== edited[k]), [one]);
eq('its links are whole again', (await linksIn(edited[one])), { bad: [], out: [['jumpToFileUrl', 'https://www.example.org/new'], ...wrote.out.slice(1)] });
const tag = (xml, name) => new RegExp(`<(\\w+) [^>]*typeName="${name}"[\\s\\S]*?</\\1>`).exec(xml)?.[0] ?? '';
eq('the objects beside it are untouched', ['Mail', 'Bad', 'Card', 'Mover'].filter((n) => !tag(before[one], n) || tag(before[one], n) !== tag(edited[one], n)), []);
check('its click trigger stays', /action="adjustVar"/.test(tag(edited[one], 'Web')));
check('the layer has its new transition', edited[one].includes('<trans dur="PT0.3S"><morph dur="PT1S" /></trans>'));

// ---- the slide panel ----
await set(structuredClone(course));
await ed.evaluate(() => window.__forgeStore.getState().setProject(window.__forgeStore.getState().project));
const slideSeconds = ed.getByLabel('Transition length in seconds', { exact: true });
await slideSeconds.scrollIntoViewIfNeeded();
await slideSeconds.fill('2.5');
await ed.keyboard.press('Tab');
eq('the slide panel sets the length', (await project()).slides[0].transitionSeconds, 2.5);
eq('the slide panel passes axe', await axeViolations(ed, '.sidebar-right'), []);

// ---- things Midline doesn't know stay in the file ----
const zip = await JSZip.loadAsync(made);
const odd = before[one].replace('<trans dur="PT1.2S"><fade dur="PT1S" type="smooth" /></trans>', '<trans dur="PT1.2S"><swirl dur="PT1S" /></trans>')
  .replace(/(<hlinkTrig [^>]*><data [^>]*)action="jumpToFileUrl"/, '$1action="jumpToScene"');
zip.file(one, odd, { createFolders: false });
const oddBytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const p5 = await open(oddBytes);
check('an unknown transition is reported', /"swirl" transition was not recognized/.test(report), report);
check('so is a link that opens no page', /a link in the words of "Web" does something other/.test(report), report);
check('which shows underlined', /<u>/.test(wordsOf(p5, 'Web')) && !/<a /.test(wordsOf(p5, 'Web')), wordsOf(p5, 'Web'));
blockOf(p5, 'Mover').x += 10;
await set(p5);
const kept = (await partsOf(await save()))[one];
check('both stay when something else changes', kept !== odd && kept.includes('<swirl dur="PT1S" />') && tag(kept, 'Web') === tag(odd, 'Web'));

// ---- one transition for the whole course ----
const p6 = await open(made);
p6.slideTransition = 'fade';
await set(p6);
const all = await partsOf(await save());
eq('a course transition goes on the slides without their own', ['One', 'Two', 'Three'].map((n) => /<\/trigLst><localizedName \/>(<trans[^>]*>)(?:<\w+ [^>]*><\/trans>)?<note|<trigLst \/><localizedName \/>(<trans[^>]*>)/.test(all[slidePath(n)]) && /<trans dur="([^"]*)"><fade/.exec(all[slidePath(n)])?.[1]), ['PT1.2S', 'PT0.4S', 'PT0.4S']);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
