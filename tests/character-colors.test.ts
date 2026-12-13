// Character colors: every Open Peeps part takes its own color, unset colors
// follow their fallback so older characters look the same, and the credit
// links to the artist.
import { openPeeps, SCRUBS, SCRUBS_TOP, WHITES } from '../src/editor/characters/openPeeps';
import { characterColor, characterColorsFor, type CharacterChoice } from '../src/editor/characters/generators';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

// The markup of one part group (data-part="...") in a render.
const part = (svg: string, id: string) => {
  const start = svg.indexOf(`data-part="${id}"`);
  if (start < 0) return '';
  const next = svg.indexOf('data-part=', start + 10);
  return svg.slice(start, next < 0 ? undefined : next);
};
const fills = (s: string) => [...new Set([...s.matchAll(/fill="([^"]+)"/g)].map((m) => m[1]).filter((f) => f !== 'none'))].sort();

// ---- credit -------------------------------------------------------------------------
eq('the credit links to the Open Peeps site', openPeeps.creditUrl, 'https://www.openpeeps.com');
yes('the credit names Pablo Stanley and CC0', /Pablo Stanley.*CC0/.test(openPeeps.credit));

// ---- an older character (only Lines and Fill) looks the same -----------------------
const old: CharacterChoice = { parts: { pose: 'standing/ShirtPantsWB', face: 'Smile', hair: 'Short', facialHair: 'Full', accessory: 'GlassRound' }, colors: { line: '#3b2a20', fill: '#d9a273' } };
const o = openPeeps.render(old);
eq('skin follows Fill when unset', characterColor(openPeeps, old, 'skin'), '#d9a273');
eq('hair follows Lines when unset', characterColor(openPeeps, old, 'hair'), '#3b2a20');
eq('facial hair follows hair', characterColor(openPeeps, old, 'facialHair'), '#3b2a20');
eq('glasses follow Lines', characterColor(openPeeps, old, 'glasses'), '#3b2a20');
eq('so the figure uses the two old colors, plus white shoes', fills(o), ['#3b2a20', '#d9a273', '#ffffff']);
eq('shoes follow white when unset', characterColor(openPeeps, old, 'shoes'), '#ffffff');
yes('no placeholder is left in the markup', !/\{[SB]\}/.test(o));
eq('an empty choice falls back to ink and white', [characterColor(openPeeps, { parts: {}, colors: {} }, 'line'), characterColor(openPeeps, { parts: {}, colors: {} }, 'fill')], ['#1b1b1b', '#ffffff']);

// ---- each part takes its own color ----------------------------------------------------
const c: CharacterChoice = { ...old, colors: { line: '#111111', fill: '#bfdbfe', skin: '#8d5a3b', hair: '#d4a24c', facialHair: '#b91c1c', glasses: '#1f2f5c', shoes: '#b91c1c' } };
const r = openPeeps.render(c);
eq('body: Lines, Clothes, Skin (hands) and Shoes', fills(part(r, 'body')), ['#111111', '#8d5a3b', '#b91c1c', '#bfdbfe']);
const body = part(r, 'body');
yes('hands and shoes sit under the lines', body.indexOf('fill="#8d5a3b"') < body.lastIndexOf('fill="#111111"') && body.indexOf('fill="#b91c1c"') < body.lastIndexOf('fill="#111111"'));
yes('and over the clothes color', body.indexOf('fill="#bfdbfe"') < body.indexOf('fill="#8d5a3b"'));
eq('hair: hair color over skin', fills(part(r, 'hair')), ['#8d5a3b', '#d4a24c']);
eq('face lines stay Lines', fills(part(r, 'face')), ['#111111']);
eq('facial hair has its own color', fills(part(r, 'facialHair')), ['#b91c1c']);
eq('glasses have their own color', fills(part(r, 'glasses')), ['#1f2f5c']);

// ---- which colors are offered -----------------------------------------------------------
const ids = (ch: CharacterChoice) => characterColorsFor(openPeeps, ch).map((x) => x.id);
eq('a beard and glasses offer their colors', ids(old), ['line', 'fill', 'skin', 'shoes', 'hair', 'facialHair', 'glasses']);
const plain = { ...old, parts: { ...old.parts, facialHair: 'None', accessory: 'None' } };
eq('no beard, no glasses: those colors are hidden', ids(plain), ['line', 'fill', 'skin', 'shoes', 'hair']);
eq('a head-and-shoulders body has no Shoes color', ids({ ...plain, parts: { ...plain.parts, pose: 'bust/Shirt' } }), ['line', 'fill', 'skin', 'hair']);
yes('a body with hands but no shoes draws the hands', fills(part(openPeeps.render({ ...c, parts: { ...c.parts, pose: 'bust/Coffee' } }), 'body')).includes('#8d5a3b'));

// ---- medical outfits ---------------------------------------------------------------------
const doc: CharacterChoice = { parts: { pose: 'standing/Doc', face: 'Smile', hair: 'DocSurgery', facialHair: 'None', accessory: 'None' }, colors: { line: '#1b1b1b', fill: '#ffffff' } };
eq('a doctor offers scrubs, scrubs top and coat colors', ids(doc), ['line', 'fill', 'skin', 'hair', 'scrubs', 'scrubsTop', 'whites']);
const d0 = openPeeps.render(doc);
yes('unset, the outfit keeps Open Peeps colors', fills(d0).includes(SCRUBS.toLowerCase()) && fills(d0).includes(SCRUBS_TOP.toLowerCase()), fills(d0));
const d1 = openPeeps.render({ ...doc, colors: { ...doc.colors, scrubs: '#86efac', scrubsTop: '#c4b5fd', whites: '#fef3c7' } });
yes('scrubs recolor the body and the cap', fills(part(d1, 'body')).includes('#86efac') && fills(part(d1, 'hair')).includes('#86efac'));
yes('the scrubs top and coat recolor', fills(d1).includes('#c4b5fd') && fills(d1).includes('#fef3c7'));
yes('none of the old outfit colors remain', ![SCRUBS, SCRUBS_TOP, WHITES].some((h) => d1.includes(`fill="${h}"`)));

// ---- colors from a project file are checked ------------------------------------------
const evil: CharacterChoice = { ...old, colors: { line: '"><script>alert(1)</script>', fill: 'red" onload="x', hair: '#12345' } };
const e = openPeeps.render(evil);
yes('a color that is not #rrggbb never reaches the markup', !/script|onload|#12345"/.test(e), e.slice(0, 200));
eq('it falls back instead', [characterColor(openPeeps, evil, 'line'), characterColor(openPeeps, evil, 'fill'), characterColor(openPeeps, evil, 'hair')], ['#1b1b1b', '#ffffff', '#1b1b1b']);
yes('unknown parts draw nothing', !openPeeps.render({ ...old, parts: { pose: '<img src=x onerror=alert(1)>', hair: '__proto__' } }).includes('onerror'));

// ---- the added shapes line up with their bodies ----------------------------------------
import fillData from '../src/editor/characters/openPeepsFills.json';
import partData from '../src/editor/characters/openPeepsParts.json';
const poses = partData.pose as Record<string, Record<string, string>>;
let lined = 0;
for (const [id, f] of Object.entries(fillData as Record<string, { transform?: string; skin?: string; shoes?: string }>)) {
  const [kind, name] = id.split('/');
  const svg = poses[kind]?.[name];
  const ink = svg?.match(/<path d="[^"]*"(?: transform="([^"]*)")? fill="\{S\}"/);
  if (ink && (ink[1] ?? '') === (f.transform ?? '') && /^(M[-\d. L]+Z)+$/.test((f.skin ?? '') + (f.shoes ?? ''))) lined++;
  else yes(`${id} has a matching ink path and plain path data`, false);
}
yes('every added shape uses its body ink transform and plain path data', lined === Object.keys(fillData).length && lined > 40, lined);

// ---- random -------------------------------------------------------------------------------
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rc = openPeeps.random(rand);
yes('Random picks a skin and a hair color', Boolean(rc.colors.skin && rc.colors.hair));

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
