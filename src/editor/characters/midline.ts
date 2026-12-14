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
interface Arm { elbow: Pt; wrist: Pt; hand: 'fist' | 'open' | 'point' | 'thumb' | 'thumbDown' | 'stop' | 'peace' | 'ok' | 'index' | 'phone' | 'clipboard' | 'face' | 'mug' | 'hidden'; front?: boolean; fore?: boolean }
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

export const POSES: Record<string, Pose> = {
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
    // The far arm folds across the chest; the near elbow rests on it and the
    // near fist comes up under the chin.
    left: { elbow: [166, 318], wrist: [206, 218], hand: 'fist', front: true, fore: true },
    right: { elbow: [256, 388], wrist: [176, 332], hand: 'hidden', fore: true }
  },
  armsCrossed: {
    label: 'Arms crossed',
    left: { elbow: [142, 388], wrist: [246, 366], hand: 'hidden', fore: true },
    right: { elbow: [258, 388], wrist: [156, 372], hand: 'fist', fore: true }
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
  },
  thumbsUp: {
    label: 'Thumbs up',
    left: { elbow: [134, 388], wrist: [180, 334], hand: 'thumb', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  shrug: {
    label: 'Shrug',
    left: { elbow: [112, 384], wrist: [72, 330], hand: 'open', fore: true },
    right: { elbow: [288, 384], wrist: [328, 330], hand: 'open', fore: true }
  },
  raisedHand: {
    label: 'Raised hand',
    left: { elbow: [100, 184], wrist: [84, 92], hand: 'open' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  handsClasped: {
    label: 'Hands clasped',
    left: { elbow: [138, 388], wrist: [188, 440], hand: 'fist', fore: true },
    right: { elbow: [262, 388], wrist: [210, 440], hand: 'fist', fore: true }
  },
  pointLeft: {
    label: 'Pointing left',
    left: { elbow: [94, 300], wrist: [34, 280], hand: 'point' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  pointUpLeft: {
    label: 'Pointing up left',
    left: { elbow: [100, 212], wrist: [56, 132], hand: 'point' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  pointUp: {
    label: 'Pointing up',
    left: { elbow: [134, 390], wrist: [128, 498], hand: 'fist' },
    right: { elbow: [292, 160], wrist: [296, 60], hand: 'point' }
  },
  pointDown: {
    label: 'Pointing down',
    left: { elbow: [134, 390], wrist: [128, 498], hand: 'fist' },
    right: { elbow: [304, 370], wrist: [352, 446], hand: 'point' }
  },
  celebrate: {
    label: 'Celebrating',
    left: { elbow: [100, 190], wrist: [70, 100], hand: 'fist' },
    right: { elbow: [300, 190], wrist: [330, 100], hand: 'fist' }
  },
  clipboard: {
    label: 'Holding a clipboard',
    left: { elbow: [140, 388], wrist: [192, 352], hand: 'clipboard', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  stop: {
    label: 'Stop',
    left: { elbow: [64, 350], wrist: [50, 242], hand: 'stop' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  peace: {
    label: 'Peace sign',
    left: { elbow: [64, 350], wrist: [56, 240], hand: 'peace' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  okSign: {
    label: 'OK sign',
    left: { elbow: [134, 388], wrist: [176, 330], hand: 'ok', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  thumbsDown: {
    label: 'Thumbs down',
    left: { elbow: [120, 386], wrist: [170, 372], hand: 'thumbDown', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  fistPump: {
    label: 'Fist pump',
    left: { elbow: [70, 352], wrist: [62, 244], hand: 'fist' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  oneMoment: {
    label: 'One finger up',
    left: { elbow: [64, 350], wrist: [56, 240], hand: 'index' },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  pointSelf: {
    label: 'Pointing at self',
    left: { elbow: [104, 380], wrist: [156, 360], hand: 'point', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  handOnHeart: {
    label: 'Hand on heart',
    left: { elbow: [140, 390], wrist: [212, 322], hand: 'open', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  facepalm: {
    label: 'Facepalm',
    left: { elbow: [172, 262], wrist: [184, 158], hand: 'face', front: true, fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  shh: {
    label: 'Shh',
    left: { elbow: [200, 314], wrist: [214, 210], hand: 'index', front: true, fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  handsUp: {
    label: 'Hands up',
    left: { elbow: [64, 350], wrist: [50, 242], hand: 'stop' },
    right: { elbow: [336, 350], wrist: [350, 242], hand: 'stop' }
  },
  armsOpen: {
    label: 'Arms open',
    left: { elbow: [82, 360], wrist: [46, 410], hand: 'open' },
    right: { elbow: [318, 360], wrist: [354, 410], hand: 'open' },
    legs: WIDE
  },
  twoThumbs: {
    label: 'Two thumbs up',
    left: { elbow: [134, 388], wrist: [176, 334], hand: 'thumb', fore: true },
    right: { elbow: [266, 388], wrist: [224, 334], hand: 'thumb', fore: true }
  },
  pointRight: {
    label: 'Pointing right',
    left: { elbow: [134, 390], wrist: [128, 498], hand: 'fist' },
    right: { elbow: [300, 380], wrist: [340, 318], hand: 'point' }
  },
  hipPoint: {
    label: 'Hand on hip, pointing',
    left: { elbow: [92, 382], wrist: [146, 468], hand: 'hidden' },
    right: { elbow: [326, 330], wrist: [366, 238], hand: 'point' }
  },
  handToEar: {
    label: 'Listening',
    left: { elbow: [96, 240], wrist: [124, 140], hand: 'open', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  headScratch: {
    label: 'Scratching head',
    left: { elbow: [60, 200], wrist: [158, 66], hand: 'fist', front: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  salute: {
    label: 'Salute',
    left: { elbow: [62, 210], wrist: [160, 112], hand: 'open', front: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  mug: {
    label: 'Holding a mug',
    left: { elbow: [136, 386], wrist: [178, 334], hand: 'mug', fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  },
  phone: {
    label: 'On the phone',
    left: { elbow: [114, 292], wrist: [146, 190], hand: 'phone', front: true, fore: true },
    right: { elbow: [266, 390], wrist: [272, 498], hand: 'fist' }
  }
};

const EXPRESSIONS: Record<string, string> = {
  neutral: 'Neutral', happy: 'Happy', surprised: 'Surprised', concerned: 'Concerned', confused: 'Confused', angry: 'Angry',
  laughing: 'Laughing', excited: 'Excited', wink: 'Wink', smirk: 'Smirk', sad: 'Sad'
};
const BROWS: Record<string, string> = { natural: 'Natural', thin: 'Thin', thick: 'Thick', straight: 'Straight' };
const NOSES: Record<string, string> = { line: 'Long', button: 'Button', straight: 'Straight', broad: 'Broad' };
const MOUTHS: Record<string, string> = { medium: 'Medium', small: 'Small', wide: 'Wide', full: 'Full lips' };
const HAIR: Record<string, string> = {
  short: 'Short', sidePart: 'Side part', pixie: 'Pixie', bob: 'Bob', long: 'Long', ponytail: 'Ponytail', bun: 'Bun', curly: 'Curly', coily: 'Coily', locs: 'Locs',
  buzz: 'Buzz cut', receding: 'Receding', none: 'None'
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
// Mixes two colors (t = 0 gives a, 1 gives b).
function mix(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16);
  const cb = parseInt(b.slice(1), 16);
  const ch = [16, 8, 0].map((sh) => Math.round(((ca >> sh) & 255) * (1 - t) + ((cb >> sh) & 255) * t));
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
// Every arm has the same upper arm and forearm. A pose says where the hand
// goes and roughly where the elbow sits; the elbow is then worked out from
// the shoulder so the arm never stretches or shrinks between poses.
export const UPPER_ARM = 129;
export const FOREARM = 108;
// An arm marked fore reaches toward the viewer, so it is drawn shorter than
// its full length (never longer); its elbow is used as given.
export function solveArm(shoulder: Pt, arm: Arm): Arm {
  if (arm.fore) return arm;
  let dx = arm.wrist[0] - shoulder[0];
  let dy = arm.wrist[1] - shoulder[1];
  const d0 = Math.hypot(dx, dy) || 1;
  const d = Math.min(Math.max(d0, UPPER_ARM - FOREARM + 4), UPPER_ARM + FOREARM - 0.5);
  dx /= d0; dy /= d0;
  const wrist: Pt = [shoulder[0] + dx * d, shoulder[1] + dy * d];
  const a = Math.acos((UPPER_ARM * UPPER_ARM + d * d - FOREARM * FOREARM) / (2 * UPPER_ARM * d));
  const at = (sign: number): Pt => {
    const c = Math.cos(a * sign), s = Math.sin(a * sign);
    return [shoulder[0] + (dx * c - dy * s) * UPPER_ARM, shoulder[1] + (dx * s + dy * c) * UPPER_ARM];
  };
  const e1 = at(1), e2 = at(-1);
  const near = (e: Pt) => Math.hypot(e[0] - arm.elbow[0], e[1] - arm.elbow[1]);
  return { ...arm, elbow: near(e1) <= near(e2) ? e1 : e2, wrist };
}

const limb = (pts: Pt[], w: number, color: string) =>
  `<path d="M${pts.map(pt).join(' L')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// mirror: the far (right) arm, whose gestures face the other way.
function handMarkup(arm: Arm, skin: string, mirror = false): string {
  if (arm.hand === 'hidden') return '';
  const m = mirror ? -1 : 1;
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
  if (arm.hand === 'thumb') {
    // A fist with the thumb straight up.
    return limb([[c[0] - 4 * m, c[1] - 6], [c[0] - 4 * m, c[1] - 36]], 14, skin) + `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="19" ry="17" fill="${skin}"/>`;
  }
  // Gestures are drawn upright, palm toward the viewer, whatever the arm's angle.
  const palm = (rx = 17, ry = 19) => `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="${rx}" ry="${ry}" fill="${skin}"/>`;
  const finger = (x0: number, y0: number, x1: number, y1: number, w = 9.5) => limb([[c[0] + x0 * m, c[1] + y0], [c[0] + x1 * m, c[1] + y1]], w, skin);
  if (arm.hand === 'face') {
    // A hand spread over the eyes and forehead, fingers fanned up.
    return finger(-12, -8, -22, -38) + finger(-4, -10, -8, -44) + finger(4, -10, 6, -44) + finger(12, -8, 18, -38) +
      finger(16, 6, 28, -4, 10) + palm(19, 21);
  }
  if (arm.hand === 'stop') {
    // An open palm held up, four fingers together, thumb out to the side.
    return finger(-11, -6, -13, -36) + finger(-4, -8, -4, -42) + finger(4, -8, 5, -41) + finger(11, -6, 13, -34) +
      finger(-14, 6, -28, -6, 10) + palm(18, 20);
  }
  if (arm.hand === 'peace') {
    // Two fingers up in a V, the rest folded.
    return finger(-5, -8, -15, -46) + finger(5, -8, 13, -46) + palm();
  }
  if (arm.hand === 'index') {
    // One finger straight up.
    return finger(-2, -8, -2, -46, 10.5) + palm();
  }
  if (arm.hand === 'ok') {
    // Thumb and first finger in a ring, the other three fingers up.
    return finger(0, -8, 2, -38) + finger(8, -6, 11, -35) + finger(15, -2, 19, -28, 8.5) + palm() +
      `<circle cx="${r1(c[0] - 15 * m)}" cy="${r1(c[1] - 16)}" r="9" fill="none" stroke="${skin}" stroke-width="7"/>`;
  }
  if (arm.hand === 'thumbDown') {
    // A fist with the thumb straight down.
    return limb([[c[0] - 4 * m, c[1] + 6], [c[0] - 4 * m, c[1] + 36]], 14, skin) + `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="19" ry="17" fill="${skin}"/>`;
  }
  if (arm.hand === 'mug') {
    // A mug held at the chest, the hand round its near side.
    const x = c[0] + 4 * m;
    return `<rect x="${r1(mirror ? x - 34 : x)}" y="${r1(c[1] - 24)}" width="34" height="40" rx="6" fill="#ece7df"/>` +
      `<rect x="${r1(mirror ? x - 34 : x)}" y="${r1(c[1] - 24)}" width="34" height="7" rx="3" fill="#d6cfc4"/>` +
      `<path d="M${r1(x + 34 * m)} ${r1(c[1] - 14)} q${12 * m} 0 ${12 * m} 12 q0 12 ${-12 * m} 12" fill="none" stroke="#ece7df" stroke-width="6"/>` +
      palm(15, 18);
  }
  if (arm.hand === 'clipboard') {
    // A clipboard held against the chest, the hand over its lower edge.
    return `<g transform="rotate(-6 ${r1(c[0] + 14)} ${r1(c[1] - 34)})">` +
      `<rect x="${r1(c[0] - 26)}" y="${r1(c[1] - 96)}" width="80" height="104" rx="6" fill="#b98a55"/>` +
      `<rect x="${r1(c[0] - 18)}" y="${r1(c[1] - 84)}" width="64" height="86" rx="2" fill="#f3f1f0"/>` +
      `<rect x="${r1(c[0] - 2)}" y="${r1(c[1] - 102)}" width="32" height="14" rx="4" fill="#5b636b"/>` +
      `<path d="M${r1(c[0] - 8)} ${r1(c[1] - 62)} h44 M${r1(c[0] - 8)} ${r1(c[1] - 46)} h44 M${r1(c[0] - 8)} ${r1(c[1] - 30)} h30" stroke="#c9ccd1" stroke-width="4" stroke-linecap="round"/></g>` +
      `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="20" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>`;
  }
  if (arm.hand === 'phone') {
    // A phone held up to the ear, the fingers wrapped round it.
    return `<rect x="${r1(c[0] - 11)}" y="${r1(c[1] - 66)}" width="22" height="70" rx="6" fill="#1b1f24" transform="rotate(6 ${r1(c[0])} ${r1(c[1])})"/>` +
      `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="16" ry="19" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>`;
  }
  if (arm.hand === 'point') {
    const tip: Pt = [c[0] + ux * 40, c[1] + uy * 40];
    return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="20" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>` + limb([c, tip], 12.5, skin);
  }
  return `<ellipse cx="${r1(c[0])}" cy="${r1(c[1])}" rx="17" ry="20" transform="rotate(${r1(deg)} ${r1(c[0])} ${r1(c[1])})" fill="${skin}"/>`;
}

// A copy of some shapes in one color, drawn a little fatter, to sit behind
// them as an outline. Used where an arm crosses the face, so a hand in the
// same skin tone still reads as a hand.
export function outlineOf(markup: string, color: string, only: string[], extra = 6): string {
  const out: string[] = [];
  for (const [, tag, attrs] of markup.matchAll(/<(path|ellipse|circle|rect)\b([^>]*?)\/>/g)) {
    // Only the bare skin is outlined; sleeves and props are left as they are.
    const paints = [...attrs.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,8})"/g)].map((m) => m[1].toLowerCase());
    if (!paints.some((c) => only.includes(c))) continue;
    const sw = /stroke-width="([\d.]+)"/.exec(attrs);
    if (sw && /stroke="#/.test(attrs)) {
      // A limb drawn as a thick line: the same line, a little thicker.
      out.push(`<${tag}${attrs.replace(/stroke="#[0-9a-fA-F]{3,8}"/, `stroke="${color}"`).replace(/stroke-width="[\d.]+"/, `stroke-width="${+sw[1] + extra}"`)}/>`);
    } else {
      out.push(`<${tag}${attrs.replace(/fill="#[0-9a-fA-F]{3,8}"/, `fill="${color}"`)} stroke="${color}" stroke-width="${extra}" stroke-linejoin="round"/>`);
    }
  }
  return out.join('');
}

// far: the arm on the viewer's right, turned away, so one tone darker.
function armMarkup(arm: Arm, shoulder: Pt, top: string, far: boolean, colors: { top: string; skin: string }): string {
  const { elbow, wrist } = arm;
  const skin = far ? shade(colors.skin, 0.1) : colors.skin;
  const cloth = far ? shade(colors.top, 0.16) : colors.top;
  const hand = handMarkup(arm, skin, far);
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
    case 'bob':
      return `<path d="M136 120 Q130 40 204 36 Q278 40 272 122 L278 204 Q252 214 226 200 L180 200 Q150 212 128 202 Z" fill="${hair}"/>`;
    case 'ponytail':
      // Gathered at the back of the head, hanging behind the far shoulder.
      return `<path d="M244 58 Q300 70 294 150 Q290 220 272 270 Q262 214 258 160 Q254 108 232 80 Z" fill="${hair}"/>` +
        `<ellipse cx="248" cy="66" rx="16" ry="12" fill="${shade(hair, 0.25)}"/>`;
    case 'locs': {
      // Rope-like strands falling past the shoulders, side by side and one
      // tone apart, with rounded ends.
      // A darker mass behind the strands, so no gap shows beside the neck.
      let s = `<path d="M140 116 Q132 38 202 34 Q272 38 268 118 L282 252 Q204 266 126 252 Z" fill="${shade(hair, 0.3)}"/>`;
      const strands: [number, number][] = [[124, 262], [140, 292], [156, 310], [172, 318], [236, 318], [252, 310], [268, 292], [284, 262]];
      strands.forEach(([x, y], i) => {
        const top: Pt = [r1(204 + (x - 204) * 0.62), 96];
        s += `<path d="M${pt(top)} Q${r1(x + (x < 204 ? -4 : 4))} 170 ${x} ${y}" fill="none" stroke="${i % 2 ? shade(hair, 0.18) : hair}" stroke-width="16" stroke-linecap="round"/>`;
      });
      return s;
    }
    case 'curly': {
      let s = '';
      for (let a = 175; a <= 365; a += 19) {
        const rad = (a * Math.PI) / 180;
        s += `<circle cx="${r1(198 + Math.cos(rad) * 70)}" cy="${r1(116 + Math.sin(rad) * 72)}" r="27" fill="${hair}"/>`;
      }
      return s;
    }
    case 'coily': {
      // A full rounded shape with a scalloped edge.
      // The face is turned to the viewer's right, so most of the volume
      // sits on the left, at the back of the head.
      let s = `<ellipse cx="192" cy="98" rx="90" ry="77" fill="${hair}"/>`;
      for (let a = 160; a <= 380; a += 16) {
        const rad = (a * Math.PI) / 180;
        s += `<circle cx="${r1(192 + Math.cos(rad) * 88)}" cy="${r1(98 + Math.sin(rad) * 75)}" r="13" fill="${hair}"/>`;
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
    case 'pixie':
      // Short, swept forward to a point over the brow.
      return `<path d="M148 134 Q130 58 190 42 Q246 32 266 78 Q272 102 262 122 Q254 96 238 88 Q214 104 178 108 Q200 92 196 84 Q170 98 158 104 Q152 116 150 134 Z" fill="${hair}"/>`;
    case 'bob':
      return `<path d="M146 138 Q136 50 204 42 Q264 46 266 120 Q256 88 236 82 Q218 96 186 92 Q160 100 152 138 Z" fill="${hair}"/>`;
    case 'ponytail':
      return `<path d="M148 120 Q148 52 204 44 Q258 48 262 112 Q246 78 210 74 Q172 74 148 120 Z" fill="${hair}"/>`;
    case 'locs': {
      // Pulled back from the face; grooves run from the crown down each
      // side and carry on into the strands behind.
      const groove = `fill="none" stroke="${shade(hair, 0.22)}" stroke-width="3" stroke-linecap="round"`;
      return `<path d="M146 128 Q144 52 204 44 Q260 46 264 116 Q248 80 210 76 Q170 78 152 104 Q148 114 146 128 Z" fill="${hair}"/>` +
        `<path d="M196 48 Q164 60 152 104" ${groove}/><path d="M204 46 Q178 62 168 90" ${groove}/>` +
        `<path d="M214 47 Q244 58 256 98" ${groove}/><path d="M209 46 Q230 62 236 80" ${groove}/>`;
    }
    case 'receding':
      // Hair at the sides and back only.
      return `<path d="M148 140 Q140 98 160 76 Q166 96 164 118 Q158 128 156 142 Z" fill="${hair}"/>` +
        // The far side follows the head's edge, just past it.
        `<path d="M247 78 Q259 86 262.5 104 Q264 119 260.5 132 Q256 118 253 105 Q250 91 247 78 Z" fill="${hair}"/>`;
    default:
      return '';
  }
}

// Face shapes an author mixes with any expression.
export interface FaceLook { brows: string; nose: string; mouth: string }

const NOSE_PATHS: Record<string, string> = {
  // One thin open line: down the bridge and a curl at the nostril.
  line: 'M214 112 Q213 132 224 143 Q227 151 212 151',
  // A short rounded tip.
  button: 'M216 128 Q229 138 223 147 Q218 152 210 149',
  // A straight bridge to a small hook.
  straight: 'M213 110 L223 143 Q222 150 211 150',
  // A short bridge and a wide base.
  broad: 'M214 118 Q214 134 226 143 Q229 153 215 153 Q205 154 201 147'
};

function faceMarkup(expr: string, brow: string, skin: string, look: FaceLook = { brows: 'natural', nose: 'line', mouth: 'medium' }): string {
  const ink = shade(skin, 0.45);
  const eye = (x: number, rx: number, ry = 7) => `<ellipse cx="${x}" cy="124" rx="${rx}" ry="${ry}" fill="${EYE}"/>`;
  const shut = (x: number, up = true) => `<path d="M${x - 7} 125 Q${x} ${up ? 116 : 132} ${x + 7} 125" fill="none" stroke="${EYE}" stroke-width="3.5" stroke-linecap="round"/>`;
  const eyes = (ry = 7) => eye(184, 5, ry) + eye(228, 4.5, ry);
  const bw = look.brows === 'thin' ? 3.5 : look.brows === 'thick' ? 9 : 6;
  const browLine = (a: Pt, b: Pt, c: Pt) => {
    // Straight brows keep their ends but lose the arch.
    const mid: Pt = look.brows === 'straight' ? [b[0], (a[1] + c[1]) / 2 + (b[1] < Math.min(a[1], c[1]) ? -1.5 : 0)] : b;
    return `<path d="M${pt(a)} Q${pt(mid)} ${pt(c)}" fill="none" stroke="${brow}" stroke-width="${bw}" stroke-linecap="round"/>`;
  };
  const brows = (l: [Pt, Pt, Pt], r: [Pt, Pt, Pt]) => browLine(...l) + browLine(...r);
  const nose = `<path d="${NOSE_PATHS[look.nose] ?? NOSE_PATHS.line}" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const lips = shade(skin, 0.3);
  const full = look.mouth === 'full';
  // A closed mouth is a line; full lips draw it thicker in the lip tone.
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${full ? shade(mix(skin, '#9c3c3c', 0.35), 0.25) : shade(skin, 0.5)}" stroke-width="${full ? 7 : 3.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const sx = look.mouth === 'small' ? 0.8 : look.mouth === 'wide' ? 1.2 : 1;
  const mouth = (m: string) => (sx === 1 ? m : `<g transform="translate(213 167) scale(${sx} 1) translate(-213 -167)">${m}</g>`);
  // Full lips on an open mouth: a rim in the lip tone round the opening.
  const lipTone = mix(skin, '#9c3c3c', 0.35);
  const rim = (d: string) => (full ? `<path d="${d}" fill="${lipTone}" stroke="${lipTone}" stroke-width="9" stroke-linejoin="round"/>` : '');
  const grin = rim('M194 162 Q212 166 232 159 Q227 183 210 183 Q196 181 194 162 Z') +
    `<path d="M194 162 Q212 166 232 159 Q227 183 210 183 Q196 181 194 162 Z" fill="${MOUTH_DARK}"/>` +
    `<path d="M195 162.5 Q212 166.5 231 159.5 L230 165 Q212 171 196.5 168 Z" fill="#ffffff"/>`;
  switch (expr) {
    case 'happy':
      return eyes() + brows([[170, 106], [182, 98], [194, 103]], [[218, 103], [230, 98], [240, 104]]) + nose + mouth(grin);
    case 'laughing':
      return shut(184) + shut(228) + brows([[170, 102], [182, 94], [194, 100]], [[218, 100], [230, 94], [240, 101]]) + nose +
        mouth(rim('M192 160 Q212 165 234 157 Q230 192 211 192 Q195 190 192 160 Z') +
          `<path d="M192 160 Q212 165 234 157 Q230 192 211 192 Q195 190 192 160 Z" fill="${MOUTH_DARK}"/>` +
          `<path d="M193 160.5 Q212 165.5 233 157.5 L232 164 Q212 170 194.5 167 Z" fill="#ffffff"/>` +
          `<path d="M201 184 Q211 176 223 183 Q217 191 210 191 Q204 190 201 184 Z" fill="#c0504d"/>`);
    case 'excited':
      return eyes(9) + brows([[169, 99], [182, 88], [194, 96]], [[218, 96], [230, 88], [241, 98]]) + nose +
        mouth(rim('M196 160 L230 158 Q228 186 212 186 Q197 185 196 160 Z') +
          `<path d="M196 160 L230 158 Q228 186 212 186 Q197 185 196 160 Z" fill="${MOUTH_DARK}"/>` +
          `<path d="M197 160.5 L229 158.5 L228.5 164.5 L197.5 166 Z" fill="#ffffff"/>`);
    case 'wink':
      return shut(184) + eye(228, 4.5) + brows([[170, 108], [182, 103], [194, 107]], [[218, 102], [230, 96], [240, 103]]) + nose +
        mouth(line('M198 166 Q214 176 230 161'));
    case 'smirk':
      return eyes() + brows([[170, 105], [182, 101], [194, 104]], [[218, 101], [230, 95], [240, 102]]) + nose +
        mouth(line('M200 168 Q216 170 230 159'));
    case 'surprised':
      return eyes(8.5) + brows([[169, 101], [182, 90], [194, 98]], [[218, 98], [230, 90], [241, 100]]) + nose +
        mouth((full ? `<ellipse cx="212" cy="171" rx="12" ry="15" fill="${lipTone}"/>` : '') + `<ellipse cx="212" cy="171" rx="8" ry="11" fill="${MOUTH_DARK}"/>`);
    case 'concerned':
      return eyes() + brows([[170, 108], [183, 106], [194, 99]], [[218, 99], [229, 106], [240, 108]]) + nose + mouth(line('M200 171 Q213 163 226 170'));
    case 'sad':
      return eyes(6) + brows([[170, 107], [183, 104], [195, 96]], [[217, 96], [229, 104], [240, 107]]) + nose + mouth(line('M199 175 Q213 160 227 175'));
    case 'confused':
      return eyes() + brows([[170, 101], [182, 93], [194, 99]], [[218, 106], [230, 106], [240, 106]]) + nose + mouth(line('M200 168 Q207 162 213 167 Q219 172 226 165'));
    case 'angry':
      return eyes(5.5) + brows([[170, 101], [183, 103], [195, 110]], [[217, 110], [229, 103], [240, 101]]) + nose + mouth(line('M201 169 Q213 164 226 169'));
    default:
      return eyes() + brows([[170, 105], [182, 100], [194, 104]], [[218, 104], [230, 100], [240, 105]]) + nose +
        mouth(full
          // Full lips: an upper lip with a dip in the middle over a rounder lower lip.
          ? `<path d="M198 165 Q205 159 213 162 Q221 159 228 164 Q213 167.5 198 165 Z" fill="${shade(mix(skin, '#9c3c3c', 0.35), 0.15)}"/>` +
            `<path d="M200 166 Q213 168 226 165 Q221 175 213 175 Q205 175 200 166 Z" fill="${mix(skin, '#9c3c3c', 0.35)}"/>`
          : `<path d="M198 166 Q212 161 228 165 Q214 175 198 166 Z" fill="${lips}"/>`);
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
  return torso;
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
    { id: 'brows', label: 'Brows', options: opts(BROWS), thumbView: () => HEAD_VIEW },
    { id: 'nose', label: 'Nose', options: opts(NOSES), thumbView: () => HEAD_VIEW },
    { id: 'mouth', label: 'Mouth', options: opts(MOUTHS), thumbView: () => HEAD_VIEW },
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
    parts: { pose: 'standing', expression: 'happy', hair: 'short', brows: 'natural', nose: 'line', mouth: 'medium', top: 'tshirt', neckline: 'crew', bottom: 'pants', facialHair: 'none', glasses: 'none' },
    colors: { skin: SKIN[2], hair: HAIR_COLORS[2], top: TOP_COLORS[0], bottom: BOTTOM_COLORS[0], shoes: SHOE_COLORS[0] }
  }),
  random(rand = Math.random) {
    return {
      parts: {
        pose: 'standing',
        expression: pick(['happy', 'neutral'], rand),
        hair: pick(Object.keys(HAIR).filter((h) => h !== 'none'), rand),
        brows: pick(Object.keys(BROWS), rand),
        nose: pick(Object.keys(NOSES), rand),
        mouth: pick(Object.keys(MOUTHS), rand),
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
    const arm = (side: 'left' | 'right') => { const sh = side === 'left' ? SHOULDER_L : SHOULDER_R; return armMarkup(solveArm(sh, pose[side]), sh, top, side === 'right', c); };
    // The far arm (the darker one) is behind the body, unless it reaches
    // across the front of it (arms crossed, a hand to the chin).
    const farAcross = pose.right.front || pose.right.wrist[0] < 236;
    const farBehind = farAcross ? '' : arm('right');
    const backArms = pose.left.front ? '' : arm('left');
    const crossing = farAcross && !pose.right.front ? arm('right') : '';
    const front = (pose.left.front ? arm('left') : '') + (pose.right.front ? arm('right') : '');
    // Arms in front of the face get a dark outline in the skin's shadow tone.
    const frontArms = front ? outlineOf(front, shade(skin, 0.38), [skin.toLowerCase(), shade(skin, 0.1).toLowerCase()]) + front : '';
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
      `<g data-part="face">${faceMarkup(expr, brow, skin, { brows: own(BROWS, p.brows, 'natural'), nose: own(NOSES, p.nose, 'line'), mouth: own(MOUTHS, p.mouth, 'medium') })}</g>` +
      `<g data-part="hair">${hairFront(hairStyle, hair)}</g>` +
      `<g data-part="glasses">${glassesMarkup(own(GLASSES, p.glasses, 'none'), col('glasses'))}</g></g>` +
      `<g data-part="frontArms">${frontArms}</g>` +
      '</g>';
  }
};
