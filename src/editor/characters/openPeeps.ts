// Open Peeps (openpeeps.com) by Pablo Stanley, released under CC0. The part
// data is built from the react-peeps package by scripts/build-open-peeps.mjs.
import parts from './openPeepsParts.json';
// Hands, bare skin and shoes, which the original art leaves as empty
// outlines; built by scripts/build-open-peeps-fills.mjs.
import fillData from './openPeepsFills.json';
import { characterColor, type CharacterGenerator, type CharacterOption } from './generators';

type Parts = {
  pose: Record<'standing' | 'sitting' | 'bust', Record<string, string>>;
  hair: Record<string, string>;
  face: Record<string, string>;
  facialHair: Record<string, string>;
  accessories: Record<string, string>;
};
const P = parts as Parts;
type Fill = { transform?: string; skin?: string; shoes?: string };
const F = fillData as Record<string, Fill>;

const KINDS = [['standing', 'Standing'], ['sitting', 'Sitting'], ['bust', 'Head and shoulders']] as const;

// "ShirtPantsWB" -> "Shirt pants A". The WB / BW pairs are the same outfit
// in two color layouts; NM marks a second take of a face.
export function peepLabel(id: string): string {
  let suffix = '';
  let base = id;
  if (/WB$/.test(base)) { base = base.slice(0, -2); suffix = ' A'; }
  else if (/BW$/.test(base)) { base = base.slice(0, -2); suffix = ' B'; }
  else if (/NM$/.test(base)) { base = base.slice(0, -2); suffix = ' 2'; }
  const words = base.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1) + suffix).trim();
}

const poseOptions: CharacterOption[] = KINDS.flatMap(([kind, group]) =>
  Object.keys(P.pose[kind]).map((name) => ({ id: `${kind}/${name}`, label: peepLabel(name), group })));
const opts = (rec: Record<string, string>, noneFirst = false): CharacterOption[] => {
  const keys = Object.keys(rec);
  const list = noneFirst && keys.includes('None') ? ['None', ...keys.filter((k) => k !== 'None')] : keys;
  return list.map((id) => ({ id, label: id === 'None' ? 'None' : peepLabel(id) }));
};

// Frames for thumbnails, in Open Peeps units (measured from every part).
const KIND_VIEW: Record<string, string> = {
  standing: '-220 -130 1510 3130',
  sitting: '-1040 -130 3330 3360',
  bust: '-240 -130 1320 1330'
};
const HEAD_VIEW = '130 -80 680 780';

// Each part's drawing has two placeholder colors, {S} (its ink: outlines
// and solid dark areas) and {B} (its fill), plus a few fixed colors on the
// medical outfits. Every part is a separate layer, so each can take its own
// colors. A body is one fill shape and one ink shape, plus the skin and
// shoe shapes added from openPeepsFills.json.
const paint = (svg: string, map: Record<string, string>) => {
  let out = svg;
  for (const [from, to] of Object.entries(map)) out = out.split(from).join(to);
  return out;
};
// The fixed colors Open Peeps uses on the medical outfits and caps.
export const SCRUBS = '#8FA7DF';
export const SCRUBS_TOP = '#9FD8E5';
export const WHITES = '#FFFFFF';
const fixed = (hex: string) => `fill="${hex}"`;
// A part's drawing by name. Names come from a project file, so only the
// library's own entries count (never "__proto__" and the like).
const own = (rec: Record<string, string> | undefined, key: string | undefined): string =>
  rec && typeof key === 'string' && Object.prototype.hasOwnProperty.call(rec, key) && typeof rec[key] === 'string' ? rec[key] : '';

function poseMarkup(id: string): string {
  const [kind, name] = String(id ?? '').split('/') as [keyof Parts['pose'], string];
  const group = Object.prototype.hasOwnProperty.call(P.pose, kind) ? P.pose[kind] : undefined;
  return own(group, name);
}
function poseFill(id: string): Fill | undefined {
  return poseMarkup(id) && Object.prototype.hasOwnProperty.call(F, id) ? F[id] : undefined;
}
// The body with its skin and shoe shapes slipped in just under the ink, so
// the lines stay on top and the shapes sit over the color block.
function bodyMarkup(id: string, skin: string, shoes: string): string {
  const svg = poseMarkup(id);
  const f = poseFill(id);
  if (!f || (!f.skin && !f.shoes)) return svg;
  const t = f.transform ? ` transform="${f.transform}"` : '';
  // Lowercase, so a color never matches the fixed outfit colors that paint()
  // swaps afterwards (those are written in uppercase).
  skin = skin.toLowerCase();
  shoes = shoes.toLowerCase();
  const shapes = (f.skin ? `<path d="${f.skin}"${t} fill="${skin}"></path>` : '') + (f.shoes ? `<path d="${f.shoes}"${t} fill="${shoes}"></path>` : '');
  const at = svg.search(/<path [^>]*fill="\{S\}"/);
  return at < 0 ? svg : svg.slice(0, at) + shapes + svg.slice(at);
}

export const LINE_SWATCHES = ['#1b1b1b', '#3b2a20', '#1f2f5c', '#4a1f4f', '#0f5246', '#7a1f1f'];
export const FILL_SWATCHES = ['#ffffff', '#f6dcc0', '#d9a273', '#8d5a3b', '#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0'];
export const SKIN_SWATCHES = ['#ffffff', '#f6dcc0', '#e8b98f', '#d9a273', '#a86f48', '#8d5a3b', '#5c3a24'];
export const HAIR_SWATCHES = ['#1b1b1b', '#3b2a20', '#6b4423', '#a0522d', '#d4a24c', '#e8d39a', '#9ca3af', '#b91c1c'];
export const SCRUBS_SWATCHES = [SCRUBS.toLowerCase(), SCRUBS_TOP.toLowerCase(), '#86efac', '#c4b5fd', '#fda4af', '#1f2f5c'];
export const SHOE_SWATCHES = ['#ffffff', '#1b1b1b', '#e5e7eb', '#8d5a3b', '#b91c1c', '#1f2f5c', '#fde68a', '#86efac'];
export const WHITES_SWATCHES = ['#ffffff', '#e5e7eb', '#bfdbfe', '#fef3c7'];

const has = (svg: string | undefined, hex: string) => Boolean(svg && svg.includes(fixed(hex)));

const pick = <T,>(list: T[], rand: () => number) => list[Math.floor(rand() * list.length) % list.length];

export const openPeeps: CharacterGenerator = {
  id: 'openPeeps',
  name: 'Open Peeps',
  credit: 'Open Peeps by Pablo Stanley (openpeeps.com), CC0',
  creditUrl: 'https://www.openpeeps.com',
  slots: [
    { id: 'pose', label: 'Body', options: poseOptions, thumbView: (_c, o) => KIND_VIEW[o.split('/')[0]] ?? KIND_VIEW.standing },
    { id: 'face', label: 'Face', options: opts(P.face), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'hair', label: 'Hair', options: opts(P.hair), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'facialHair', label: 'Facial hair', options: opts(P.facialHair, true), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'accessory', label: 'Glasses', options: opts(P.accessories, true), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] }
  ],
  // Colors left unset follow their fallback, so characters saved before a
  // color existed (only Lines and Fill) look the same as they did.
  colors: [
    { id: 'line', label: 'Lines', swatches: LINE_SWATCHES, fallback: '#1b1b1b' },
    { id: 'fill', label: 'Clothes', swatches: FILL_SWATCHES, fallback: '#ffffff' },
    { id: 'skin', label: 'Skin', swatches: SKIN_SWATCHES, fallback: 'fill', skin: true },
    { id: 'shoes', label: 'Shoes', swatches: SHOE_SWATCHES, fallback: '#ffffff', applies: (c) => Boolean(poseFill(c.parts.pose)?.shoes) },
    { id: 'hair', label: 'Hair', swatches: HAIR_SWATCHES, fallback: 'line' },
    { id: 'facialHair', label: 'Facial hair', swatches: HAIR_SWATCHES, fallback: 'hair', applies: (c) => Boolean(c.parts.facialHair) && c.parts.facialHair !== 'None' },
    { id: 'glasses', label: 'Glasses', swatches: LINE_SWATCHES, fallback: 'line', applies: (c) => Boolean(c.parts.accessory) && c.parts.accessory !== 'None' },
    { id: 'scrubs', label: 'Scrubs', swatches: SCRUBS_SWATCHES, fallback: SCRUBS.toLowerCase(), applies: (c) => has(poseMarkup(c.parts.pose), SCRUBS) || has(own(P.hair, c.parts.hair), SCRUBS) },
    { id: 'scrubsTop', label: 'Scrubs top', swatches: SCRUBS_SWATCHES, fallback: SCRUBS_TOP.toLowerCase(), applies: (c) => has(poseMarkup(c.parts.pose), SCRUBS_TOP) },
    { id: 'whites', label: 'Coat and mask', swatches: WHITES_SWATCHES, fallback: WHITES.toLowerCase(), applies: (c) => has(poseMarkup(c.parts.pose), WHITES) || has(own(P.hair, c.parts.hair), WHITES) }
  ],
  defaults: () => ({
    parts: { pose: 'standing/ShirtWB', face: 'Smile', hair: 'Short', facialHair: 'None', accessory: 'None' },
    colors: { line: LINE_SWATCHES[0], fill: FILL_SWATCHES[0] }
  }),
  random(rand = Math.random) {
    return {
      parts: {
        pose: pick(poseOptions, rand).id,
        face: pick(Object.keys(P.face), rand),
        hair: pick(Object.keys(P.hair), rand),
        // Most people get no beard and no glasses.
        facialHair: rand() < 0.7 ? 'None' : pick(Object.keys(P.facialHair), rand),
        accessory: rand() < 0.7 ? 'None' : pick(Object.keys(P.accessories), rand)
      },
      colors: {
        line: LINE_SWATCHES[0],
        fill: pick(FILL_SWATCHES, rand),
        skin: pick(SKIN_SWATCHES, rand),
        // About half keep the classic ink-colored hair.
        hair: rand() < 0.5 ? LINE_SWATCHES[0] : pick(HAIR_SWATCHES, rand)
      }
    };
  },
  render(c) {
    const p = c.parts;
    const col = (id: string) => characterColor(openPeeps, c, id);
    const outfit = { [fixed(SCRUBS)]: fixed(col('scrubs')), [fixed(SCRUBS_TOP)]: fixed(col('scrubsTop')), [fixed(WHITES)]: fixed(col('whites')) };
    const head =
      `<g data-part="hair">${paint(own(P.hair, p.hair), { '{S}': col('hair'), '{B}': col('skin'), ...outfit })}</g>` +
      `<g data-part="face" transform="translate(159 186)">${paint(own(P.face, p.face), { '{S}': col('line'), '{B}': col('skin') })}</g>` +
      `<g data-part="facialHair" transform="translate(123 338)">${paint(own(P.facialHair, p.facialHair), { '{S}': col('facialHair'), '{B}': col('skin') })}</g>` +
      `<g data-part="glasses" transform="translate(47 241)">${paint(own(P.accessories, p.accessory), { '{S}': col('glasses'), '{B}': col('skin') })}</g>`;
    const body = paint(bodyMarkup(p.pose, col('skin'), col('shoes')), { '{S}': col('line'), '{B}': col('fill'), ...outfit });
    return `<g><g data-part="body">${body}</g><g transform="translate(225 0)">${head}</g></g>`;
  }
};
