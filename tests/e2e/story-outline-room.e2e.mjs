// Save as Storyline: an outlined button keeps its outline (it used to be
// filled with its own color, so dark words landed on a dark fill), and a text
// box is written tall enough for its font, so Storyline shows no scrollbar.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, finish, launch, editorPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const ed = await editorPage(browser);
ed.on('dialog', (d) => d.accept());

const button = (label, y, props, extra = {}) => { const b = f.createBlock('button', 60, y); return { ...b, id: `b-${label}`, name: label, w: 160, h: 48, ...extra, props: { ...b.props, label, ...props } }; };
const text = (name, y, h, props) => { const b = f.createBlock('text', 300, y); return { ...b, id: `t-${name}`, name, w: 800, h, props: { ...b.props, inset: {}, ...props } }; };
const slide = { ...f.createSlide('One'), id: 'slide-1', width: 1280, height: 720 };
slide.layers[0].blocks = [
  button('Back', 40, { variant: 'outline', fill: '#14110f', textColor: '#14110f' }, { shadow: { color: '#14110f', opacity: 1, blur: 0, distance: 9, angle: 45 } }),
  button('Plain', 100, { variant: 'outline', fill: '#0b6b45', textColor: undefined }),
  button('Dark', 160, { variant: 'solid', fill: '#14110f', textColor: undefined }),
  button('Pick', 220, { variant: 'outline', fill: '#14110f', textColor: '#14110f' }, { buttonSet: 'Set 1' }),
  text('Mono top', 40, 48, { html: '<p>Mono top</p>', fontFamily: 'Space Mono', fontSize: 38, lineHeight: 1.1 }),
  text('Mono middle', 140, 48, { html: '<p>Mono middle</p>', fontFamily: 'Space Mono', fontSize: 38, lineHeight: 1.1, valign: 'center' }),
  text('Roomy', 240, 200, { html: '<p>Roomy</p>', fontFamily: 'Space Mono', fontSize: 38, lineHeight: 1.1 }),
  text('Heading', 460, 48, { html: '<h2>Heading</h2>', fontFamily: 'Poppins', fontSize: 24, lineHeight: 1.15 })
];
const project = { ...f.createDemoProject(), banks: [], variables: [], slides: [slide] };
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);

await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const path = await dl.path();
const zip = await JSZip.loadAsync(readFileSync(path));
let xml = '';
for (const name of Object.keys(zip.files).filter((n) => /^story\/slides\/slide\d*\.xml$/.test(n))) {
  const x = await zip.file(name).async('string');
  if (x.includes('Mono top')) xml = x;
}
const got = await ed.evaluate((xml) => {
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, ''), 'text/xml');
  const kid = (el, n) => [...(el?.children ?? [])].find((c) => c.localName === n);
  const look = (el) => {
    const bG = kid(el, 'bG'), fill = kid(bG, 'solidFill'), line = kid(bG, 'solidLine'), loc = kid(el, 'loc');
    const n = (a) => Number(loc?.getAttribute(a));
    return {
      fill: fill?.querySelector('srgbClr')?.getAttribute('val') ?? null,
      alpha: fill?.querySelector('alpha')?.getAttribute('val') ?? null,
      line: line?.querySelector('srgbClr')?.getAttribute('val') ?? null,
      shadow: !!kid(bG, 'shdw')?.querySelector('srgbClr'),
      width: kid(bG, 'lineStyle')?.getAttribute('w'),
      words: /ForegroundColor="#(\w+)"/.exec(kid(el, 'text')?.textContent ?? '')?.[1],
      spacing: /LineSpacing="([\d.]+)"/.exec(kid(el, 'text')?.textContent ?? '')?.[1],
      autoFit: el.getAttribute('autoFit'), t: n('t'), h: n('b') - n('t')
    };
  };
  const out = {};
  for (const el of doc.querySelectorAll('shapeLst > *')) {
    const name = kid(el, 'plain')?.textContent;
    if (!name || el.closest('state')) continue;
    out[name] = { ...look(el), states: Object.fromEntries([...(kid(el, 'stateLst')?.children ?? [])].map((s) => [s.getAttribute('name'), look(kid(s, 'shapeLst').children[0])])) };
  }
  return out;
}, xml);
const say = (x) => JSON.stringify(x);

check('the slide is found and read', Object.keys(got).length >= 8, say(Object.keys(got)));
const back = got.Back;
check('an outlined button has a see-through inside', back?.alpha === '0', say(back));
check('its color is the outline', back?.line === '14110F' && back.width === '2', say(back));
check('no shadow shows through it', back?.shadow === false && Object.values(back.states).every((x) => !x.shadow), say(back));
check('its words keep their color', back?.words === '14110F', say(back));
check('no state of it is filled in', Object.values(back?.states ?? {}).length > 1 && Object.values(back.states).every((s) => s.alpha === '0' && s.line), say(back?.states));
check('hover changes the outline', back?.states.Hover?.line !== '14110F', say(back?.states.Hover));
check('words with no color of their own take the outline color', got.Plain?.words === '0B6B45' && got.Plain.states.Hover.words === got.Plain.states.Hover.line, say(got.Plain));
check('a dark solid button gets light words', got.Dark?.fill === '14110F' && got.Dark.alpha === null && got.Dark.words === 'FFFFFF', say(got.Dark));
const sel = got.Pick?.states.Selected;
check('an outlined button in a set fills up when selected, with words that show', sel?.fill === '14110F' && sel.alpha === null && sel.words === 'FFFFFF', say(sel));

// Space Mono draws a line 1.481 times its size.
const need = 38 * 1.481;
check('a box too short for its font is written taller', got['Mono top']?.h >= need && got['Mono top'].h < need * 1.25, say(got['Mono top']));
check('it still starts at the same place', got['Mono top']?.t === 40, say(got['Mono top']));
check('words in the middle stay in the middle', got['Mono middle']?.h >= need && Math.abs(got['Mono middle'].t + got['Mono middle'].h / 2 - 164) < 0.6, say(got['Mono middle']));
check('a box with room keeps its size', got.Roomy?.h === 200 && got.Roomy.t === 240, say(got.Roomy));
check('a heading is measured at its own size and font', got.Heading?.h >= 24 * 1.6 * 1.4, say(got.Heading));
check('the line height is a multiple of the font\'s own', Math.abs(Number(got['Mono top']?.spacing) - (20 * 1.1) / 1.48) < 0.05, say(got['Mono top']));

// Opened again in Midline.
await ed.locator('.story-report .btn-accent').click();
await ed.locator('input[type=file][accept*=".story"]').first().setInputFiles({ name: 'room.story', mimeType: 'application/octet-stream', buffer: readFileSync(path) });
await ed.waitForFunction(() => window.__forgeStore.getState().project.slides[0].id !== 'slide-1');
const again = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => /Back/.test(JSON.stringify(b.props))));
check('it opens again with its outline and no fill', /, 0\)$|transparent/.test(again?.props.fill ?? '') && /14110f/i.test(again.props.borderColor ?? ''), say(again?.props));
await browser.close();
finish();
