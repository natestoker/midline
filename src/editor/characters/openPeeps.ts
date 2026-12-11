// Open Peeps (openpeeps.com) by Pablo Stanley, released under CC0. The part
// data is built from the react-peeps package by scripts/build-open-peeps.mjs.
import parts from './openPeepsParts.json';
import type { CharacterChoice, CharacterGenerator, CharacterOption } from './generators';

type Parts = {
  pose: Record<'standing' | 'sitting' | 'bust', Record<string, string>>;
  hair: Record<string, string>;
  face: Record<string, string>;
  facialHair: Record<string, string>;
  accessories: Record<string, string>;
};
const P = parts as Parts;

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

const fill = (svg: string, c: CharacterChoice) =>
  svg.split('{S}').join(c.colors.line || '#1b1b1b').split('{B}').join(c.colors.fill || '#ffffff');

function poseMarkup(id: string): string {
  const [kind, name] = id.split('/') as [keyof Parts['pose'], string];
  return P.pose[kind]?.[name] ?? '';
}

export const LINE_SWATCHES = ['#1b1b1b', '#3b2a20', '#1f2f5c', '#4a1f4f', '#0f5246', '#7a1f1f'];
export const FILL_SWATCHES = ['#ffffff', '#f6dcc0', '#d9a273', '#8d5a3b', '#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0'];

const pick = <T,>(list: T[], rand: () => number) => list[Math.floor(rand() * list.length) % list.length];

export const openPeeps: CharacterGenerator = {
  id: 'openPeeps',
  name: 'Open Peeps',
  credit: 'Open Peeps by Pablo Stanley (openpeeps.com), CC0',
  slots: [
    { id: 'pose', label: 'Body', options: poseOptions, thumbView: (_c, o) => KIND_VIEW[o.split('/')[0]] ?? KIND_VIEW.standing },
    { id: 'face', label: 'Face', options: opts(P.face), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'hair', label: 'Hair', options: opts(P.hair), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'facialHair', label: 'Facial hair', options: opts(P.facialHair, true), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] },
    { id: 'accessory', label: 'Glasses', options: opts(P.accessories, true), thumbView: () => HEAD_VIEW, thumbHide: ['pose'] }
  ],
  colors: [
    { id: 'line', label: 'Lines', swatches: LINE_SWATCHES },
    { id: 'fill', label: 'Fill', swatches: FILL_SWATCHES }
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
      colors: { line: LINE_SWATCHES[0], fill: pick(FILL_SWATCHES, rand) }
    };
  },
  render(c) {
    const p = c.parts;
    const head =
      `<g>${P.hair[p.hair] ?? ''}</g>` +
      `<g transform="translate(159 186)">${P.face[p.face] ?? ''}</g>` +
      `<g transform="translate(123 338)">${P.facialHair[p.facialHair] ?? ''}</g>` +
      `<g transform="translate(47 241)">${P.accessories[p.accessory] ?? ''}</g>`;
    return fill(`<g>${poseMarkup(p.pose)}<g transform="translate(225 0)">${head}</g></g>`, c);
  }
};
