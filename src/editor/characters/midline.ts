// Midline people: Midline's own character set, drawn in code in Nathan's
// persona style (see the nathan-art-style skill): flat color, no outlines,
// a second darker tone for the side turned away, dot eyes, a nose drawn as
// one line, matched by a line inside the ear. Every part (skin, hair, top, bottom,
// shoes) takes its own color.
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
  short: 'Short', sidePart: 'Side part', long: 'Long', bun: 'Bun', curly: 'Curly', coily: 'Coily', buzz: 'Buzz cut', none: 'None'
};
const TOPS: Record<string, string> = { tshirt: 'T-shirt', longSleeve: 'Long sleeves', blazer: 'Blazer' };
const NECKLINES: Record<string, string> = { crew: 'Crew', vneck: 'V-neck', scoop: 'Scoop', collar: 'Collar' };
const BOTTOMS: Record<string, string> = { pants: 'Pants', skirt: 'Skirt', shorts: 'Shorts' };
const FACIAL: Record<string, string> = { none: 'None', beard: 'Beard', mustache: 'Mustache' };
const GLASSES: Record<string, string> = { none: 'None', round: 'Round', square: 'Square' };

// The palette is Nathan's own, measured from his persona illustrations.
export const SKIN = ['#f2d1ae', '#d09a6f', '#cf9068', '#bf8561', '#ae7758', '#825f43', '#5c3a1e'];
export const HAIR_COLORS = ['#1b1209', '#341e09', '#4c321d', '#7a4a26', '#c9a06a', '#9f9f9f', '#d9d9d9', '#6e0f15'];
export const TOP_COLORS = ['#2b7a77', '#387fab', '#879499', '#662d91', '#c5d561', '#e2ad52', '#6e0f15', '#f3f1f0', '#353535'];
export const BOTTOM_COLORS = ['#1b5c85', '#353535', '#7f8d9f', '#4c321d', '#c9b79c', '#2b7a77'];
export const SHOE_COLORS = ['#17242a', '#4c321d', '#f3f1f0', '#6e0f15', '#9f9f9f', '#c9b79c'];
export const GLASSES_COLORS = ['#1b1209', '#d2d2d2', '#4c321d', '#6e0f15', '#387fab'];

// Eyes are one fixed near-black, so a face reads the same on any skin.
const EYE = '#1b1209';
const MOUTH_DARK = '#4a1210';

// Mixes a color toward black (amt > 0) or white (amt < 0). A second flat
// tone of the same hue is all the shading this style uses.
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
    const thumb: Pt = [c[0] - uy * 15, c[1] + ux * 15];
    return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="24" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>` +
      `<ellipse cx="${r1(thumb[0])}" cy="${r1(thumb[1])}" rx="7" ry="10" transform="rotate(${r1(deg + 30)} ${r1(thumb[0])} ${r1(thumb[1])})" fill="${skin}"/>`;
  }
  if (arm.hand === 'point') {
    const tip: Pt = [c[0] + ux * 38, c[1] + uy * 38];
    return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="20" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>` + limb([c, tip], 10, skin);
  }
  return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="20" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>`;
}

// far: the arm on the viewer's right, turned away, so one tone darker.
function armMarkup(arm: Arm, shoulder: Pt, top: string, far: boolean, colors: { top: string; skin: string }): string {
  const { elbow, wrist } = arm;
  const skin = far ? shade(colors.skin, 0.1) : colors.skin;
  const cloth = far ? shade(colors.top, 0.16) : colors.top;
  const hand = handMarkup(arm, skin);
  if (top === 'tshirt') {
    // Bare arm with a short sleeve over it.
    return limb([shoulder, elbow, wrist], 30, skin) + limb([shoulder, lerp(shoulder, elbow, 0.5)], 44, cloth) + hand;
  }
  // Long sleeves: the elbow stays inside the sleeve down to the cuff.
  const cuff = lerp(elbow, wrist, 0.9);
  return limb([lerp(elbow, wrist, 0.85), wrist], 27, skin) + limb([shoulder, elbow, cuff], 38, cloth) +
    limb([lerp(elbow, wrist, 0.8), cuff], 39, shade(cloth, 0.12)) + hand;
}

// Units for the head: the face is turned a little toward the viewer's right,
// chin near (214, 192); the near ear is on the left.
const FACE = 'M196 52 C246 52 264 90 260 128 C257 160 242 186 214 192 C188 196 160 180 149 152 C140 126 142 62 196 52 Z';

function hairBack(style: string, hair: string): string {
  switch (style) {
    case 'long':
      return `<path d="M140 112 Q132 36 204 34 Q274 40 268 118 L284 300 Q246 318 208 302 Q166 316 126 298 Z" fill="${hair}"/>`;
    case 'bun':
      return `<circle cx="216" cy="36" r="30" fill="${hair}"/>`;
    case 'curly': {
      let s = '';
      for (let a = 175; a <= 365; a += 19) {
        const rad = (a * Math.PI) / 180;
        s += `<circle cx="${r1(204 + Math.cos(rad) * 68)}" cy="${r1(116 + Math.sin(rad) * 72)}" r="27" fill="${hair}"/>`;
      }
      return s;
    }
    case 'coily': {
      // A full rounded shape with a scalloped edge.
      let s = `<ellipse cx="206" cy="98" rx="86" ry="76" fill="${hair}"/>`;
      for (let a = 160; a <= 380; a += 16) {
        const rad = (a * Math.PI) / 180;
        s += `<circle cx="${r1(206 + Math.cos(rad) * 84)}" cy="${r1(98 + Math.sin(rad) * 74)}" r="13" fill="${hair}"/>`;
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
      return `<path d="M148 132 Q132 62 182 46 Q196 36 210 42 Q222 32 238 42 Q264 52 266 84 Q270 102 262 124 Q258 96 246 86 Q224 98 198 86 Q176 96 164 90 Q154 104 152 132 Z" fill="${hair}"/>`;
    case 'sidePart':
      return `<path d="M148 138 Q128 60 182 42 Q240 30 264 70 Q273 96 262 126 Q256 94 238 80 Q206 70 176 96 Q160 110 152 138 Z" fill="${hair}"/>`;
    case 'long':
      return `<path d="M146 134 Q138 48 202 40 Q262 44 264 120 Q254 84 226 74 Q212 100 172 98 Q154 108 148 134 Z" fill="${hair}"/>`;
    case 'bun':
      return `<path d="M148 118 Q150 52 204 46 Q256 50 260 114 Q244 78 206 74 Q170 76 148 118 Z" fill="${hair}"/>`;
    case 'curly': {
      let s = '';
      for (const [x, y] of [[162, 76], [186, 62], [212, 58], [238, 66], [256, 88], [150, 100]] as Pt[]) s += `<circle cx="${x}" cy="${y}" r="20" fill="${hair}"/>`;
      return s;
    }
    case 'buzz':
      return `<path d="M150 112 Q150 56 204 50 Q256 52 260 110 Q238 78 204 74 Q170 76 150 112 Z" fill="${hair}"/>`;
    default:
      return '';
  }
}

function faceMarkup(expr: string, brow: string, skin: string): string {
  const eye = (x: number, rx: number, ry = 7) => `<ellipse cx="${x}" cy="124" rx="${rx}" ry="${ry}" fill="${EYE}"/>`;
  const eyes = (ry = 7) => eye(184, 5, ry) + eye(228, 4.5, ry);
  const browLine = (a: Pt, b: Pt, c: Pt) => `<path d="M${pt(a)} Q${pt(b)} ${pt(c)}" fill="none" stroke="${brow}" stroke-width="6" stroke-linecap="round"/>`;
  const brows = (l: [Pt, Pt, Pt], r: [Pt, Pt, Pt]) => browLine(...l) + browLine(...r);
  // The nose is one thin open line: down the bridge and a curl at the nostril.
  const nose = `<path d="M214 112 Q213 132 224 143 Q227 151 212 151" fill="none" stroke="${shade(skin, 0.45)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const lips = shade(skin, 0.3);
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${shade(skin, 0.5)}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (expr) {
    case 'happy':
      return eyes() + brows([[170, 106], [182, 98], [194, 103]], [[218, 103], [230, 98], [240, 104]]) + nose +
        `<path d="M194 162 Q212 166 232 159 Q227 183 210 183 Q196 181 194 162 Z" fill="${MOUTH_DARK}"/>` +
        `<path d="M195 162.5 Q212 166.5 231 159.5 L230 165 Q212 171 196.5 168 Z" fill="#ffffff"/>`;
    case 'surprised':
      return eyes(8.5) + brows([[169, 101], [182, 90], [194, 98]], [[218, 98], [230, 90], [241, 100]]) + nose +
        `<ellipse cx="212" cy="171" rx="8" ry="11" fill="${MOUTH_DARK}"/>`;
    case 'concerned':
      return eyes() + brows([[170, 108], [183, 106], [194, 99]], [[218, 99], [229, 106], [240, 108]]) + nose + line('M200 171 Q213 163 226 170');
    case 'confused':
      return eyes() + brows([[170, 101], [182, 93], [194, 99]], [[218, 106], [230, 106], [240, 106]]) + nose + line('M200 168 Q207 162 213 167 Q219 172 226 165');
    case 'angry':
      return eyes(5.5) + brows([[170, 101], [183, 103], [195, 110]], [[217, 110], [229, 103], [240, 101]]) + nose + line('M201 169 Q213 164 226 169');
    default:
      return eyes() + brows([[170, 105], [182, 100], [194, 104]], [[218, 104], [230, 100], [240, 105]]) + nose +
        `<path d="M198 166 Q212 161 228 165 Q214 175 198 166 Z" fill="${lips}"/>`;
  }
}

function facialHairMarkup(style: string, hair: string): string {
  if (style === 'beard') {
    return `<path d="M150 132 Q150 172 172 186 Q192 200 214 194 Q246 186 256 140 Q250 156 240 162 Q226 150 210 152 Q190 150 176 162 Q158 152 150 132 Z" fill="${hair}"/>`;
  }
  if (style === 'mustache') {
    return `<path d="M194 159 Q204 151 213 156 Q222 151 231 157 Q222 162 213 159 Q204 163 194 159 Z" fill="${hair}"/>`;
  }
  return '';
}

function glassesMarkup(style: string, color: string): string {
  if (style === 'none' || !style) return '';
  const lens = 'fill="#ffffff" fill-opacity="0.22"';
  const frame = `stroke="${color}" stroke-width="3.5"`;
  const pair = style === 'square'
    ? `<rect x="166" y="113" width="34" height="24" rx="4" ${lens} ${frame}/><rect x="212" y="113" width="30" height="24" rx="4" ${lens} ${frame}/>`
    : `<circle cx="184" cy="125" r="16" ${lens} ${frame}/><circle cx="228" cy="125" r="14.5" ${lens} ${frame}/>`;
  return pair + `<path d="M200 121 Q206 117 212 121" fill="none" ${frame}/><path d="M166 121 L150 118" fill="none" ${frame} stroke-linecap="round"/>`;
}

// The opening at the neck of a t-shirt or long sleeves: skin showing
// through, edged with a band one tone darker than the top. A collar adds
// two flat points in the top's color.
function necklineMarkup(neck: string, c: { top: string; skin: string }): string {
  const band = `fill="none" stroke="${shade(c.top, 0.22)}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`;
  switch (neck) {
    case 'vneck':
      return `<path d="M178 236 L205 292 L232 236 Z" fill="${c.skin}"/><path d="M178 237 L205 292 L232 237" ${band}/>`;
    case 'scoop':
      return `<path d="M160 237 Q205 306 250 237 Z" fill="${c.skin}"/><path d="M160 238 Q205 306 250 238" ${band}/>`;
    case 'collar':
      return `<path d="M181 236 Q205 262 229 236 Z" fill="${c.skin}"/><path d="M181 237 Q205 262 229 237" ${band}/>` +
        `<path d="M234 229 L207 261 L244 272 Q247 246 234 229 Z" fill="${shade(c.top, -0.08)}"/>` +
        `<path d="M176 229 L203 261 L166 272 Q163 246 176 229 Z" fill="${shade(c.top, -0.2)}"/>`;
    default:
      return `<path d="M181 236 Q205 258 229 236 Z" fill="${c.skin}"/><path d="M181 237 Q205 258 229 237" ${band}/>`;
  }
}

function torsoMarkup(top: string, c: { top: string; shirt: string; skin: string }): string {
  const far = shade(c.top, 0.16);
  // The front, then the side turned away in a darker tone.
  const torso = `<path d="M128 272 Q130 240 166 236 L234 236 Q270 240 272 272 L262 470 Q260 490 240 490 L160 490 Q140 490 138 470 Z" fill="${c.top}"/>` +
    `<path d="M236 237 Q270 241 272 272 L262 470 Q260 490 240 490 L234 490 Q248 372 236 237 Z" fill="${far}"/>`;
  if (top === 'blazer') {
    return torso +
      `<path d="M179 237 L204 330 L227 237 Z" fill="${c.shirt}"/>` +
      `<path d="M178 238 L204 330 L186 262 Z" fill="${shade(c.top, 0.2)}"/><path d="M228 238 L204 330 L220 262 Z" fill="${shade(c.top, 0.28)}"/>` +
      `<circle cx="204" cy="372" r="5" fill="${shade(c.top, 0.32)}"/><circle cx="204" cy="412" r="5" fill="${shade(c.top, 0.32)}"/>`;
  }
  // A thin white seam down the front, the style's one light line.
  return torso + `<path d="M150 300 Q146 380 154 460" fill="none" stroke="#ffffff" stroke-opacity="0.7" stroke-width="2.5" stroke-linecap="round"/>`;
}

function legsMarkup(bottom: string, legs: [Leg, Leg], c: { bottom: string; skin: string; shoes: string }): string {
  const hips: Pt[] = [HIP_L, HIP_R];
  let out = '';
  legs.forEach((leg, i) => {
    const hip = hips[i];
    const ankle: Pt = [leg.ankle[0], leg.ankle[1] - 8];
    const cloth = i ? shade(c.bottom, 0.16) : c.bottom;
    const skin = i ? shade(c.skin, 0.1) : c.skin;
    if (bottom === 'pants') {
      out += limb([hip, leg.knee, ankle], 52, cloth);
    } else {
      out += limb([hip, leg.knee, ankle], 40, skin);
      if (bottom === 'shorts') out += limb([hip, lerp(hip, leg.knee, 0.55)], 56, cloth);
    }
  });
  if (bottom === 'skirt') {
    out += `<path d="M142 462 L258 462 L288 650 Q200 668 112 650 Z" fill="${c.bottom}"/>` +
      `<path d="M224 462 L258 462 L288 650 Q262 657 236 660 Z" fill="${shade(c.bottom, 0.16)}"/>`;
  } else {
    out += `<path d="M138 462 L262 462 L264 530 L136 530 Z" fill="${c.bottom}"/>` +
      `<path d="M228 462 L262 462 L264 530 L232 530 Z" fill="${shade(c.bottom, 0.16)}"/>`;
  }
  out += `<path d="M139 474 L261 474" stroke="${shade(c.bottom, 0.3)}" stroke-width="6"/>`;
  // Shoes in three-quarter view, in front of the legs, toes pointing the
  // way the body is turned (the viewer's right). The far shoe goes first so
  // the near toe overlaps its heel, and is one tone darker.
  for (const i of [1, 0]) {
    const [x, y] = legs[i].ankle;
    const shoe = i ? shade(c.shoes, 0.18) : c.shoes;
    out += `<path d="M${x - 27} ${y - 16} Q${x - 29} ${y + 16} ${x - 24} ${y + 22} L${x + 40} ${y + 22} Q${x + 49} ${y + 20} ${x + 45} ${y + 8} Q${x + 37} ${y - 2} ${x + 21} ${y - 7} L${x + 22} ${y - 16} Z" fill="${shoe}"/>` +
      `<rect x="${x - 30}" y="${y + 18}" width="79" height="9" rx="4.5" fill="${shade(c.shoes, 0.38)}"/>`;
  }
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
    { id: 'neckline', label: 'Neckline', options: opts(NECKLINES), thumbView: () => '110 150 190 170' },
    { id: 'bottom', label: 'Bottom', options: opts(BOTTOMS), thumbView: () => '60 440 280 430' },
    { id: 'facialHair', label: 'Facial hair', options: opts(FACIAL), thumbView: () => HEAD_VIEW },
    { id: 'glasses', label: 'Glasses', options: opts(GLASSES), thumbView: () => HEAD_VIEW }
  ],
  colors: [
    { id: 'skin', label: 'Skin', swatches: SKIN, fallback: SKIN[1], skin: true },
    { id: 'hair', label: 'Hair', swatches: HAIR_COLORS, fallback: HAIR_COLORS[1], applies: (c) => c.parts.hair !== 'none' || (c.parts.facialHair ?? 'none') !== 'none' },
    { id: 'top', label: 'Top', swatches: TOP_COLORS, fallback: TOP_COLORS[0] },
    { id: 'shirt', label: 'Shirt', swatches: ['#e0ecf5', '#f3f1f0', '#e2ad52', '#353535'], fallback: '#e0ecf5', applies: (c) => c.parts.top === 'blazer' },
    { id: 'bottom', label: 'Bottom', swatches: BOTTOM_COLORS, fallback: BOTTOM_COLORS[0] },
    { id: 'shoes', label: 'Shoes', swatches: SHOE_COLORS, fallback: SHOE_COLORS[0] },
    { id: 'glasses', label: 'Glasses', swatches: GLASSES_COLORS, fallback: GLASSES_COLORS[0], applies: (c) => (c.parts.glasses ?? 'none') !== 'none' }
  ],
  defaults: () => ({
    parts: { pose: 'standing', expression: 'happy', hair: 'short', top: 'tshirt', neckline: 'crew', bottom: 'pants', facialHair: 'none', glasses: 'none' },
    colors: { skin: SKIN[2], hair: HAIR_COLORS[2], top: TOP_COLORS[0], bottom: BOTTOM_COLORS[0], shoes: SHOE_COLORS[0] }
  }),
  random(rand = Math.random) {
    return {
      parts: {
        pose: 'standing',
        expression: pick(['happy', 'neutral'], rand),
        hair: pick(Object.keys(HAIR).filter((h) => h !== 'none'), rand),
        top: pick(Object.keys(TOPS), rand),
        neckline: pick(Object.keys(NECKLINES), rand),
        bottom: pick(Object.keys(BOTTOMS), rand),
        // Most people get no beard and no glasses.
        facialHair: rand() < 0.75 ? 'none' : pick(['beard', 'mustache'], rand),
        glasses: rand() < 0.7 ? 'none' : pick(['round', 'square'], rand)
      },
      colors: {
        skin: pick(SKIN, rand),
        hair: pick(HAIR_COLORS, rand),
        top: pick(TOP_COLORS, rand),
        shirt: '#e0ecf5',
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
    const brow = shade(hair, lum(hair) > 0.55 ? 0.5 : 0.15);
    const arm = (side: 'left' | 'right') => armMarkup(pose[side], side === 'left' ? SHOULDER_L : SHOULDER_R, top, side === 'right', c);
    // The far arm (the darker one) is behind the body, unless it reaches
    // across the front of it (arms crossed, a hand to the chin).
    const farAcross = pose.right.front || pose.right.wrist[0] < 236;
    const farBehind = farAcross ? '' : arm('right');
    const backArms = pose.left.front ? '' : arm('left');
    const crossing = farAcross && !pose.right.front ? arm('right') : '';
    const frontArms = (pose.left.front ? arm('left') : '') + (pose.right.front ? arm('right') : '');
    const neckline = top === 'blazer' ? '' : necklineMarkup(own(NECKLINES, p.neckline, 'crew'), { top: c.top, skin });
    return '<g>' +
      `<g data-part="hairBack" transform="${HEAD}">${hairBack(hairStyle, hair)}</g>` +
      `<g data-part="farArm">${farBehind}</g>` +
      `<g data-part="legs">${legsMarkup(bottom, pose.legs ?? LEGS, c)}</g>` +
      `<g data-part="top">${torsoMarkup(top, c)}</g>` +
      // The neck, with the jaw's shadow across its full width (drawn here on
      // the neck, not on the larger head, so its edges match the neck's).
      `<g data-part="neck"><path d="M184 168 L226 168 L228 242 L182 242 Z" fill="${skin}"/>` +
      `<path d="M184 170 L226 170 L226.6 214 Q206 222 184.5 206 Z" fill="${shade(skin, 0.16)}"/>${neckline}</g>` +
      `<g data-part="arms">${crossing}${backArms}</g>` +
      `<g transform="${HEAD}"><g data-part="head">` +
      `<ellipse cx="149" cy="128" rx="13" ry="18" fill="${shade(skin, 0.05)}"/>` +
      `<path d="${FACE}" fill="${skin}"/>` +
      // The ear's inner line, in the nose's darker skin tone.
      `<path d="M145 120 Q135 129 143 139" fill="none" stroke="${shade(skin, 0.45)}" stroke-width="2.6" stroke-linecap="round"/></g>` +
      `<g data-part="facialHair">${facialHairMarkup(own(FACIAL, p.facialHair, 'none'), hair)}</g>` +
      `<g data-part="face">${faceMarkup(expr, brow, skin)}</g>` +
      `<g data-part="hair">${hairFront(hairStyle, hair)}</g>` +
      `<g data-part="glasses">${glassesMarkup(own(GLASSES, p.glasses, 'none'), col('glasses'))}</g></g>` +
      `<g data-part="frontArms">${frontArms}</g>` +
      '</g>';
  }
};
