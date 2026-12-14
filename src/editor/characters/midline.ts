// Midline people: Midline's own character set, drawn in code. Flat color
// shapes with no outlines, so every part (skin, hair, top, bottom, shoes)
// takes its own color cleanly on any slide.
//
// One figure in several poses and expressions. Poses and expressions are
// also written as the picture's states (generator.stateSlots), so a trigger
// can make the character point, wave or look surprised, the way Storyline's
// characters work. Every pose shares one frame (generator.viewBox), so a
// state never changes the picture's size.
//
// Units: a 400 by 890 frame, the figure about 860 tall, facing the viewer.
// "Left" and "right" below are the viewer's.
import { characterColor, type CharacterChoice, type CharacterGenerator, type CharacterOption } from './generators';

type Pt = [number, number];
interface Arm { elbow: Pt; wrist: Pt; hand: 'fist' | 'open' | 'point' | 'hidden'; front?: boolean }
interface Leg { knee: Pt; ankle: Pt }
interface Pose { label: string; left: Arm; right: Arm; legs?: [Leg, Leg] }

const SHOULDER_L: Pt = [150, 262];
const SHOULDER_R: Pt = [250, 262];
const HIP_L: Pt = [174, 505];
const HIP_R: Pt = [226, 505];
const LEGS: [Leg, Leg] = [
  { knee: [172, 668], ankle: [170, 826] },
  { knee: [228, 668], ankle: [230, 826] }
];
const WIDE: [Leg, Leg] = [
  { knee: [163, 668], ankle: [152, 826] },
  { knee: [237, 668], ankle: [248, 826] }
];
// The head and everything on it is drawn 12% larger, around the chin.
const HEAD = 'translate(200 190) scale(1.12) translate(-200 -190)';

const POSES: Record<string, Pose> = {
  standing: {
    label: 'Standing',
    left: { elbow: [134, 390], wrist: [128, 498], hand: 'fist' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  pointing: {
    label: 'Pointing',
    left: { elbow: [134, 390], wrist: [128, 498], hand: 'fist' },
    right: { elbow: [326, 330], wrist: [366, 238], hand: 'point' }
  },
  waving: {
    label: 'Waving',
    left: { elbow: [76, 318], wrist: [62, 208], hand: 'open' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  thinking: {
    label: 'Thinking',
    left: { elbow: [142, 400], wrist: [244, 404], hand: 'hidden' },
    right: { elbow: [262, 404], wrist: [214, 200], hand: 'fist', front: true }
  },
  armsCrossed: {
    label: 'Arms crossed',
    left: { elbow: [140, 392], wrist: [246, 366], hand: 'hidden' },
    right: { elbow: [260, 392], wrist: [156, 372], hand: 'fist' }
  },
  presenting: {
    label: 'Presenting',
    left: { elbow: [104, 372], wrist: [44, 352], hand: 'open' },
    right: { elbow: [296, 372], wrist: [356, 352], hand: 'open' },
    legs: WIDE
  },
  handsOnHips: {
    label: 'Hands on hips',
    left: { elbow: [92, 382], wrist: [146, 468], hand: 'hidden' },
    right: { elbow: [308, 382], wrist: [254, 468], hand: 'hidden' },
    legs: WIDE
  }
};

const EXPRESSIONS: Record<string, string> = {
  neutral: 'Neutral', happy: 'Happy', surprised: 'Surprised', concerned: 'Concerned', confused: 'Confused', angry: 'Angry'
};
const HAIR: Record<string, string> = {
  short: 'Short', sidePart: 'Side part', long: 'Long', bun: 'Bun', curly: 'Curly', buzz: 'Buzz cut', none: 'None'
};
const TOPS: Record<string, string> = { tshirt: 'T-shirt', longSleeve: 'Long sleeves', blazer: 'Blazer' };
const BOTTOMS: Record<string, string> = { pants: 'Pants', skirt: 'Skirt', shorts: 'Shorts' };
const FACIAL: Record<string, string> = { none: 'None', beard: 'Beard', mustache: 'Mustache' };
const GLASSES: Record<string, string> = { none: 'None', round: 'Round', square: 'Square' };

export const SKIN = ['#f9dcc4', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e'];
export const HAIR_COLORS = ['#2b2118', '#4a3121', '#7a4a26', '#b5702d', '#e3c07a', '#9aa0a6', '#d9d9d9', '#9b2c2c'];
export const TOP_COLORS = ['#2f6fdf', '#1f9d74', '#e0673a', '#7c4dcc', '#e6b422', '#e5484d', '#ffffff', '#2d3142'];
export const BOTTOM_COLORS = ['#2d3142', '#3b4a6b', '#5b4636', '#7a8699', '#1f5f4a', '#c9b79c'];
export const SHOE_COLORS = ['#2b2b33', '#ffffff', '#7a4a26', '#e5484d', '#2f6fdf', '#c9b79c'];
export const GLASSES_COLORS = ['#2b2b33', '#7a4a26', '#9b2c2c', '#2f6fdf', '#c0c4cc'];

// The features (eyes, mouths) are one fixed dark color, so a face reads the
// same on any skin.
const INK = '#2b2b33';
const MOUTH = '#8a3b3b';

// Mixes a color toward black (amt > 0) or white (amt < 0). Soft shading.
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const t = amt > 0 ? 0 : 255;
  const k = Math.abs(amt);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * k));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

const r1 = (v: number) => Math.round(v * 10) / 10;
const pt = (p: Pt) => `${r1(p[0])} ${r1(p[1])}`;
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// A limb: a thick round-capped line through the points.
const limb = (pts: Pt[], w: number, color: string) =>
  `<path d="M${pts.map(pt).join(' L')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

function handMarkup(arm: Arm, skin: string): string {
  if (arm.hand === 'hidden') return '';
  const [ex, ey] = arm.elbow;
  const [wx, wy] = arm.wrist;
  const len = Math.hypot(wx - ex, wy - ey) || 1;
  const ux = (wx - ex) / len;
  const uy = (wy - ey) / len;
  const c: Pt = [wx + ux * 12, wy + uy * 12];
  const deg = (Math.atan2(uy, ux) * 180) / Math.PI - 90;
  if (arm.hand === 'open') {
    // An open palm, longer along the forearm, with a thumb.
    const thumb: Pt = [c[0] - uy * 16, c[1] + ux * 16];
    return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="19" ry="25" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>` +
      `<circle cx="${r1(thumb[0])}" cy="${r1(thumb[1])}" r="9" fill="${skin}"/>`;
  }
  if (arm.hand === 'point') {
    const tip: Pt = [c[0] + ux * 40, c[1] + uy * 40];
    return `<circle cx="${r1(c[0])}" cy="${r1(c[1])}" r="19" fill="${skin}"/>` + limb([c, tip], 11, skin);
  }
  return `<circle cx="${r1(c[0])}" cy="${r1(c[1])}" r="19" fill="${skin}"/>`;
}

function armMarkup(arm: Arm, shoulder: Pt, top: string, skin: string, colors: { top: string; skin: string }): string {
  const { elbow, wrist } = arm;
  const hand = handMarkup(arm, colors.skin);
  if (top === 'tshirt') {
    // Bare arm with a short sleeve over the top of it.
    return limb([shoulder, elbow, wrist], 34, skin) + limb([shoulder, lerp(shoulder, elbow, 0.55)], 46, colors.top) + hand;
  }
  // Long sleeves down to a cuff at the wrist.
  const cuff = lerp(elbow, wrist, 0.9);
  return limb([lerp(elbow, wrist, 0.85), wrist], 30, skin) + limb([shoulder, elbow, cuff], 40, colors.top) +
    limb([lerp(elbow, wrist, 0.82), cuff], 40, shade(colors.top, 0.12)) + hand;
}

function hairBack(style: string, hair: string): string {
  switch (style) {
    case 'long':
      return `<path d="M134 122 Q130 38 200 36 Q270 38 266 122 L282 300 Q242 318 200 304 Q158 318 118 300 Z" fill="${hair}"/>`;
    case 'bun':
      return `<circle cx="200" cy="38" r="30" fill="${hair}"/>`;
    case 'curly': {
      let s = '';
      for (let a = 190; a <= 350; a += 20) {
        const rad = (a * Math.PI) / 180;
        s += `<circle cx="${r1(200 + Math.cos(rad) * 64)}" cy="${r1(118 + Math.sin(rad) * 70)}" r="26" fill="${hair}"/>`;
      }
      return s;
    }
    default:
      return '';
  }
}

function hairFront(style: string, hair: string): string {
  switch (style) {
    case 'short':
      return `<path d="M141 126 Q136 50 200 44 Q264 50 259 126 Q254 92 232 82 Q200 98 162 84 Q146 100 141 126 Z" fill="${hair}"/>`;
    case 'sidePart':
      return `<path d="M141 132 Q134 46 206 42 Q266 46 261 122 Q257 90 244 80 Q212 68 176 96 Q156 108 141 132 Z" fill="${hair}"/>`;
    case 'long':
      return `<path d="M142 128 Q140 48 200 44 Q260 48 258 128 Q240 78 200 76 Q168 78 142 128 Z" fill="${hair}"/>`;
    case 'bun':
      return `<path d="M143 116 Q146 52 200 48 Q254 52 257 116 Q240 78 200 74 Q160 78 143 116 Z" fill="${hair}"/>`;
    case 'curly': {
      let s = '';
      for (const [x, y] of [[160, 74], [184, 62], [210, 60], [236, 70], [254, 92], [146, 96]] as Pt[]) s += `<circle cx="${x}" cy="${y}" r="19" fill="${hair}"/>`;
      return s;
    }
    case 'buzz':
      return `<path d="M144 112 Q146 54 200 52 Q254 54 256 112 Q232 76 200 74 Q168 76 144 112 Z" fill="${hair}"/>`;
    default:
      return '';
  }
}

function faceMarkup(expr: string, brow: string, skin: string): string {
  const eye = (x: number, rx = 6, ry = 8) => `<ellipse cx="${x}" cy="122" rx="${rx}" ry="${ry}" fill="${INK}"/>`;
  const browLine = (a: Pt, b: Pt, c: Pt) => `<path d="M${pt(a)} Q${pt(b)} ${pt(c)}" fill="none" stroke="${brow}" stroke-width="6" stroke-linecap="round"/>`;
  const nose = `<ellipse cx="200" cy="141" rx="7" ry="5" fill="${shade(skin, 0.14)}"/>`;
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${MOUTH}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const blush = `<circle cx="164" cy="146" r="11" fill="#f08080" opacity="0.35"/><circle cx="236" cy="146" r="11" fill="#f08080" opacity="0.35"/>`;
  switch (expr) {
    case 'happy':
      return blush + eye(178) + eye(222) + browLine([166, 102], [177, 94], [188, 100]) + browLine([212, 100], [223, 94], [234, 102]) + nose +
        `<path d="M181 152 Q200 178 219 152 Z" fill="${MOUTH}"/>`;
    case 'surprised':
      return eye(178, 7, 10) + eye(222, 7, 10) + browLine([165, 98], [177, 86], [189, 95]) + browLine([211, 95], [223, 86], [235, 98]) + nose +
        `<ellipse cx="200" cy="162" rx="9" ry="12" fill="${MOUTH}"/>`;
    case 'concerned':
      return eye(178) + eye(222) + browLine([166, 106], [178, 104], [189, 97]) + browLine([211, 97], [222, 104], [234, 106]) + nose +
        line('M186 163 Q200 153 214 163');
    case 'confused':
      return eye(178) + eye(222) + browLine([166, 98], [177, 90], [188, 97]) + browLine([212, 104], [223, 104], [234, 104]) + nose +
        line('M186 160 Q193 154 200 159 Q207 164 214 157');
    case 'angry':
      return eye(178, 6, 6) + eye(222, 6, 6) + browLine([166, 99], [178, 101], [190, 108]) + browLine([210, 108], [222, 101], [234, 99]) + nose +
        line('M187 162 Q200 156 213 162');
    default:
      return eye(178) + eye(222) + browLine([166, 102], [177, 98], [188, 101]) + browLine([212, 101], [223, 98], [234, 102]) + nose +
        line('M188 157 Q200 161 212 157');
  }
}

function facialHairMarkup(style: string, hair: string): string {
  if (style === 'beard') {
    return `<path d="M144 126 Q146 204 200 200 Q254 204 256 126 Q250 150 240 160 Q226 146 200 146 Q174 146 160 160 Q150 150 144 126 Z" fill="${hair}"/>`;
  }
  if (style === 'mustache') {
    return `<path d="M180 152 Q190 144 200 149 Q210 144 220 152 Q210 156 200 153 Q190 156 180 152 Z" fill="${hair}"/>`;
  }
  return '';
}

function glassesMarkup(style: string, color: string): string {
  if (style === 'none' || !style) return '';
  const lens = 'fill="#ffffff" fill-opacity="0.25"';
  const frame = `stroke="${color}" stroke-width="4"`;
  const pair = style === 'square'
    ? `<rect x="160" y="110" width="36" height="26" rx="5" ${lens} ${frame}/><rect x="204" y="110" width="36" height="26" rx="5" ${lens} ${frame}/>`
    : `<circle cx="178" cy="123" r="17" ${lens} ${frame}/><circle cx="222" cy="123" r="17" ${lens} ${frame}/>`;
  return pair + `<path d="M195 120 Q200 116 205 120" fill="none" ${frame}/><path d="M160 120 L143 116 M240 120 L257 116" fill="none" ${frame} stroke-linecap="round"/>`;
}

function torsoMarkup(top: string, c: { top: string; shirt: string; skin: string }): string {
  const torso = `<path d="M128 272 Q130 240 166 236 L234 236 Q270 240 272 272 L262 470 Q260 490 240 490 L160 490 Q140 490 138 470 Z" fill="${c.top}"/>`;
  if (top === 'blazer') {
    return torso +
      `<path d="M177 237 L200 330 L223 237 Z" fill="${c.shirt}"/>` +
      `<path d="M176 238 L200 330 L184 262 Z" fill="${shade(c.top, 0.18)}"/><path d="M224 238 L200 330 L216 262 Z" fill="${shade(c.top, 0.18)}"/>` +
      `<circle cx="200" cy="372" r="5" fill="${shade(c.top, 0.3)}"/><circle cx="200" cy="412" r="5" fill="${shade(c.top, 0.3)}"/>`;
  }
  return torso;
}

function legsMarkup(bottom: string, legs: [Leg, Leg], c: { bottom: string; skin: string; shoes: string }): string {
  const hips: Pt[] = [HIP_L, HIP_R];
  let out = '';
  // Shoes first, under the legs.
  for (const leg of legs) {
    const [x, y] = leg.ankle;
    out += `<path d="M${x - 32} ${y + 24} Q${x - 32} ${y - 4} ${x} ${y - 6} Q${x + 26} ${y - 4} ${x + 28} ${y + 24} Z" fill="${c.shoes}"/>` +
      `<rect x="${x - 34}" y="${y + 20}" width="64" height="9" rx="4.5" fill="${shade(c.shoes, 0.3)}"/>`;
  }
  legs.forEach((leg, i) => {
    const hip = hips[i];
    const ankle: Pt = [leg.ankle[0], leg.ankle[1] - 8];
    if (bottom === 'pants') {
      out += limb([hip, leg.knee, ankle], 52, c.bottom);
    } else {
      out += limb([hip, leg.knee, ankle], 42, c.skin);
      if (bottom === 'shorts') out += limb([hip, lerp(hip, leg.knee, 0.55)], 56, c.bottom);
    }
  });
  if (bottom === 'skirt') {
    out += `<path d="M142 462 L258 462 L288 650 Q200 668 112 650 Z" fill="${c.bottom}"/>`;
  } else {
    out += `<path d="M138 462 L262 462 L264 530 L136 530 Z" fill="${c.bottom}"/>` +
      `<path d="M200 500 L200 560" stroke="${shade(c.bottom, 0.2)}" stroke-width="4" stroke-linecap="round"/>`;
  }
  // A belt line where the top meets the bottom.
  out += `<path d="M139 474 L261 474" stroke="${shade(c.bottom, 0.25)}" stroke-width="6"/>`;
  return out;
}

const opts = (rec: Record<string, string>): CharacterOption[] => Object.entries(rec).map(([id, label]) => ({ id, label }));
const own = (rec: Record<string, unknown>, key: string | undefined, fallback: string) =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(rec, key) ? key : fallback;
const pick = <T,>(list: T[], rand: () => number) => list[Math.floor(rand() * list.length) % list.length];

const HEAD_VIEW = '110 10 180 200';
export const MIDLINE_VIEW = '0 -20 400 890';

export const midlinePeople: CharacterGenerator = {
  id: 'midline',
  name: 'Midline people',
  credit: 'Midline people, drawn for Midline (MPL-2.0)',
  viewBox: MIDLINE_VIEW,
  stateSlots: ['pose', 'expression'],
  slots: [
    { id: 'pose', label: 'Pose', options: Object.entries(POSES).map(([id, p]) => ({ id, label: p.label })) },
    { id: 'expression', label: 'Face', options: opts(EXPRESSIONS), thumbView: () => HEAD_VIEW },
    { id: 'hair', label: 'Hair', options: opts(HAIR), thumbView: () => '100 -20 200 230' },
    { id: 'top', label: 'Top', options: opts(TOPS), thumbView: () => '20 200 360 340' },
    { id: 'bottom', label: 'Bottom', options: opts(BOTTOMS), thumbView: () => '60 440 280 430' },
    { id: 'facialHair', label: 'Facial hair', options: opts(FACIAL), thumbView: () => HEAD_VIEW },
    { id: 'glasses', label: 'Glasses', options: opts(GLASSES), thumbView: () => HEAD_VIEW }
  ],
  colors: [
    { id: 'skin', label: 'Skin', swatches: SKIN, fallback: SKIN[1] },
    { id: 'hair', label: 'Hair', swatches: HAIR_COLORS, fallback: HAIR_COLORS[1], applies: (c) => c.parts.hair !== 'none' || (c.parts.facialHair ?? 'none') !== 'none' },
    { id: 'top', label: 'Top', swatches: TOP_COLORS, fallback: TOP_COLORS[0] },
    { id: 'shirt', label: 'Shirt', swatches: ['#ffffff', '#dbeafe', '#fde68a', '#2d3142'], fallback: '#ffffff', applies: (c) => c.parts.top === 'blazer' },
    { id: 'bottom', label: 'Bottom', swatches: BOTTOM_COLORS, fallback: BOTTOM_COLORS[0] },
    { id: 'shoes', label: 'Shoes', swatches: SHOE_COLORS, fallback: SHOE_COLORS[0] },
    { id: 'glasses', label: 'Glasses', swatches: GLASSES_COLORS, fallback: GLASSES_COLORS[0], applies: (c) => (c.parts.glasses ?? 'none') !== 'none' }
  ],
  defaults: () => ({
    parts: { pose: 'standing', expression: 'happy', hair: 'short', top: 'tshirt', bottom: 'pants', facialHair: 'none', glasses: 'none' },
    colors: { skin: SKIN[1], hair: HAIR_COLORS[1], top: TOP_COLORS[0], bottom: BOTTOM_COLORS[0], shoes: SHOE_COLORS[0] }
  }),
  random(rand = Math.random) {
    return {
      parts: {
        pose: 'standing',
        expression: pick(['happy', 'neutral'], rand),
        hair: pick(Object.keys(HAIR).filter((h) => h !== 'none'), rand),
        top: pick(Object.keys(TOPS), rand),
        bottom: pick(Object.keys(BOTTOMS), rand),
        // Most people get no beard and no glasses.
        facialHair: rand() < 0.75 ? 'none' : pick(['beard', 'mustache'], rand),
        glasses: rand() < 0.7 ? 'none' : pick(['round', 'square'], rand)
      },
      colors: {
        skin: pick(SKIN, rand),
        hair: pick(HAIR_COLORS, rand),
        top: pick(TOP_COLORS, rand),
        shirt: '#ffffff',
        bottom: pick(BOTTOM_COLORS, rand),
        shoes: pick(SHOE_COLORS, rand)
      }
    };
  },
  render(choice: CharacterChoice) {
    const p = choice.parts;
    const col = (id: string) => characterColor(midlinePeople, choice, id);
    // Slots left empty (a thumbnail that hides a part) draw nothing.
    const pose = POSES[own(POSES, p.pose, 'standing')];
    const expr = own(EXPRESSIONS, p.expression, 'neutral');
    const hairStyle = p.hair === '' ? 'none' : own(HAIR, p.hair, 'short');
    const top = own(TOPS, p.top, 'tshirt');
    const bottom = own(BOTTOMS, p.bottom, 'pants');
    const skin = col('skin');
    const hair = col('hair');
    const c = { top: col('top'), shirt: col('shirt'), skin, bottom: col('bottom'), shoes: col('shoes') };
    // Brows follow the hair, darkened so light hair still shows a brow.
    const brow = shade(hair, lum(hair) > 0.55 ? 0.45 : 0.15);
    const backArms = (pose.left.front ? '' : armMarkup(pose.left, SHOULDER_L, top, skin, c)) + (pose.right.front ? '' : armMarkup(pose.right, SHOULDER_R, top, skin, c));
    const frontArms = (pose.left.front ? armMarkup(pose.left, SHOULDER_L, top, skin, c) : '') + (pose.right.front ? armMarkup(pose.right, SHOULDER_R, top, skin, c) : '');
    const neckline = top === 'blazer' ? '' : `<path d="M178 234 Q200 262 222 234 Z" fill="${skin}"/>`;
    return '<g>' +
      `<g data-part="hairBack" transform="${HEAD}">${hairBack(hairStyle, hair)}</g>` +
      `<g data-part="legs">${legsMarkup(bottom, pose.legs ?? LEGS, c)}</g>` +
      `<g data-part="top">${torsoMarkup(top, c)}</g>` +
      `<g data-part="neck"><rect x="180" y="168" width="40" height="72" fill="${skin}"/><path d="M180 176 L220 176 L220 190 Q200 210 180 190 Z" fill="${shade(skin, 0.14)}"/>${neckline}</g>` +
      `<g data-part="arms">${backArms}</g>` +
      `<g transform="${HEAD}"><g data-part="head"><circle cx="142" cy="126" r="13" fill="${shade(skin, 0.06)}"/><circle cx="258" cy="126" r="13" fill="${shade(skin, 0.06)}"/>` +
      `<ellipse cx="200" cy="120" rx="58" ry="68" fill="${skin}"/></g>` +
      `<g data-part="facialHair">${facialHairMarkup(own(FACIAL, p.facialHair, 'none'), hair)}</g>` +
      `<g data-part="face">${faceMarkup(expr, brow, skin)}</g>` +
      `<g data-part="hair">${hairFront(hairStyle, hair)}</g>` +
      `<g data-part="glasses">${glassesMarkup(own(GLASSES, p.glasses, 'none'), col('glasses'))}</g></g>` +
      `<g data-part="frontArms">${frontArms}</g>` +
      '</g>';
  }
};
