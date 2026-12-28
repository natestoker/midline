import { readBackground } from './storyBackground';
import { isBridgeScript } from './storyBridge';
import { fromStoryKey, plainStoryKey } from './storyKeys';
import { panoramaPins, type PinJump } from './story360';
import { LIKERT_KEY_NAME, likertKey } from './storyLikertTemplate';
import { isQuizFile, quizToStory } from './quizFile';
import { bankOf, bankPrint, drawPool, readDraw, type DrawSlide } from './storyBanks';
import { contrast } from '../shared/accent';
import { builtInDef } from '../engine/builtins';
import { bulletCss, bulletFromStory } from '../shared/bullets';
import JSZip from 'jszip';
import type { PanoramaProps, ImageProps, PictureLook, ShapeProps, TextProps, SliderProps, SliderLook, CodeProps, VideoProps,
  TableCell,
  MarkerProps, MarkerLabelPos, WordLink,
  ResourceItem, StateDecor, PathNode, ShapeKind, ButtonProps, GlowSpec, ShadowSpec,
  Action, AnimDirection, AnimSpec, Block, BlockState, BlockTiming, Condition, ConditionOperator,
  DropSnap, Layer, Project, Quiz, Slide, SlideBackground, SlideDragOptions, StateStyle, StorySource, StyledState, ThemeColors, Trigger, Variable, VariableValue, LineEnd } from '../schema/types';
import { createLayer, uid, withSeededIds } from '../schema/factory';
import { partId } from './storyExport';
import { readTabOrder } from './storyFocus';
import { readGuides } from './storyGuides';
import { fingerprint, slidePrint, variablePrint } from './storyPrint';
import { menuTitle, playerTitle, readPlayer } from './storyPlayer';
import { readGlossary, readLogo } from './storyPlayerParts';
import { labelText, linkAddress, SLIDE_LINK, wordsAt } from '../shared/links';
import { REFLECTION_PRESETS } from '../shared/shadow';
import { fontStack, singleLineHeight, substituteFont, weightFromName } from '../shared/fonts';
import { textPropsOf } from '../shared/shapeText';
import { STORYLINE_THEME_COLORS, THEME_BODY_FONT, THEME_HEADING_FONT, THEME_SLOTS, isThemeSlot, parseThemeRef, realFont, refHex, themeCssColor, themeRef, variantHex } from '../shared/theme';
import { ROUND_CORNER, cleanLook } from '../blocks/image/look';
import { PRSTGEOM_TO_KIND, SHAPE_PATHS, SHAPE_POINTS, pathFromRings } from '../blocks/shape/geometry';
import { boundsOf, normalizeNodes, parsePathData, starNodes, type Subpath } from '../blocks/shape/pathTools';
import { md5 } from './md5';
import { emfToPng } from './emfPicture';
import { videoEmbed } from '../blocks/video/embed';
import { mimeOf } from '../shared/webFolder';
import { ARC_DEPTH } from '../engine/motionPath';
import { storylinePathShape } from './storyPathShapes';
import { readAnimationScript, readMotionScript, restoreAnimations } from './storyAnimJs';
import { gradedBlockIds, quizRefName } from '../engine/scoring';

// SHA-256 as lowercase hex, for media hashed by newer Storyline builds.
async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Articulate Storyline import. A .story file is a zip of XML (the same
// package family as .pptx):
//   story/story.xml            variables, scenes (slide order), media list
//   story/slides/slideN.xml    one slide: shapes, layers, triggers, notes
//   story/slideMasters/*.xml   theme colours and fonts
//   story/media/*              pictures, audio and video
// Things worth knowing about the format:
// - Slide order comes from the scenes in story.xml, never from file names.
// - A picture points at its file by MD5: the shape carries an asset id, the
//   media list maps that id to a checksum, and the file with that checksum
//   is the picture.
// - Text is an escaped XML document (Document > Content > Block > Span).
// - Positions are slide pixels (loc l/t/r/b); times are milliseconds.
// - Each shape, layer and slide has a GUID ("g"); triggers refer to those.
// This is an editable approximation, like the PowerPoint import. Anything
// with no Midline equivalent is kept as a JavaScript trigger that says
// what the original did, and listed in the warnings.

const PT_TO_PX = 4 / 3;
// Storyline point sizes are defined on a 960-wide slide and grow with the
// slide, so a 1920-wide story renders the same number twice as large.
let fontScale = 1;
// Read the file as Midline did before 0.2.202 (see StorySource.since).
let asBefore202 = false;
let asBefore203 = false;
let asBefore205 = false;
let asBefore206 = false;
let asBefore208 = false;
let asBefore210 = false;
let asBefore211 = false;
let asBefore213 = false;
let asBefore214 = false;
let asBefore216 = false;
let asBefore217 = false;
let asBefore218 = false;
let asBefore225 = false;
let asBefore226 = false;
let asBefore227 = false;
let asBefore228 = false;
// Zoom for converted quiz blocks: 1 on a 960 slide, 2 on a 1920 one.
let blockScale = 1;
const ZERO_G = '00000000-0000-0000-0000-000000000000';

// What each Midline object was in the file, by its Storyline id (g). Only
// Save as Storyline needs these; they are worked out again from the file then.
export interface StoryMaps {
  blocks: Map<string, string>;    // block id -> shape g (a shape with words is two blocks, one g)
  layers: Map<string, string>;    // layer id -> sldLayer g
  triggers: Map<string, string>;  // trigger id -> trig g
  paths: Map<string, string>;     // block id -> its motion path's g
  inherited: Set<string>;         // blocks copied from the slide's layout and master
  tints: Set<string>;             // of those, the color a feedback layer's layout puts over the slide
}
export interface StoryImportResult {
  project: Project;
  warnings: string[];
  maps: StoryMaps;
  quizmaker?: boolean; // opened from Quizmaker's .quiz
}

// ---------- small XML helpers ----------
const kids = (el: Element | null | undefined, tag?: string): Element[] =>
  el ? Array.from(el.children).filter((c) => !tag || c.localName === tag) : [];
const kid = (el: Element | null | undefined, tag: string): Element | undefined => kids(el, tag)[0];
// A missing or empty attribute gives the fallback (Number(null) is 0, which
// used to hide every fallback but 0).
const num = (el: Element | null | undefined, attr: string, fallback = 0): number => {
  const raw = el?.getAttribute(attr);
  if (raw == null || raw.trim() === '') return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? v : fallback;
};
function parseXml(text: string): Document {
  return new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
}
async function readText(zip: JSZip, path: string): Promise<string | null> {
  const f = zip.file(path.replace(/^\//, ''));
  return f ? f.async('string') : null;
}
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// "PT0.75S" / "PT1M2S" -> seconds
function isoSeconds(v: string | null | undefined, fallback: number): number {
  const m = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(v ?? '');
  if (!m) return fallback;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

// The quizzes of the file being read, by the name text references use, when
// it has more than one (set at the start of an import).
let keepQuizRefs = new Set<string>();

// ---------- theme ----------
// <textMargin l t r b>: -1 (or missing) is Storyline's default, 10 px across
// and 5 px down on a 960-wide slide.
function insetOf(margin: Element | undefined): { top: number; right: number; bottom: number; left: number } {
  const side = (a: string, d: number) => { const v = num(margin, a, -1); return v < 0 ? Math.round(d * fontScale) : v; };
  return { top: side('t', 5), right: side('r', 10), bottom: side('b', 5), left: side('l', 10) };
}

// The parts of a styled button's look that Midline's button can show:
// corner radius, the words' font and spacing, and any extra shapes the
// Normal state draws over the face (an accent bar, say).
function buttonLook(face: Element | undefined, normal: Element | undefined, text: TextResult | null, theme: Theme): Partial<ButtonProps> {
  const look: Partial<ButtonProps> = {};
  if (face) {
    const prst = kid(face, 'prstGeom')?.getAttribute('prst') ?? 'rect';
    look.radius = prst === 'roundRect' ? 10 : prst === 'ellipse' ? 999 : 0;
  }
  if (text?.font) look.fontFamily = text.font;
  if (text?.letterSpacing) look.letterSpacing = text.letterSpacing;
  if (text) {
    const named = (text.font ? weightFromName(plainFamily(text.font, theme)) : null) ?? 400;
    look.fontWeight = /<strong>/.test(text.html) ? Math.max(700, named) : named;
  }
  const fl = Array.from(face?.getElementsByTagName('loc') ?? []).pop();
  const fw = num(fl, 'r') - num(fl, 'l');
  const fh = num(fl, 'b') - num(fl, 't');
  const decor: NonNullable<ButtonProps['decor']> = [];
  for (const sh of kids(kid(normal, 'shapeLst')).slice(1)) {
    const loc = Array.from(sh.getElementsByTagName('loc')).pop();
    const fill = paintOf(sh, theme).fill;
    if (!loc || !fw || !fh || !fill || fill === 'transparent') continue;
    const pc = (v: number, of: number) => Number(((v / of) * 100).toFixed(2));
    decor.push({ x: pc(num(loc, 'l') - num(fl, 'l'), fw), y: pc(num(loc, 't') - num(fl, 't'), fh), w: pc(num(loc, 'r') - num(loc, 'l'), fw), h: pc(num(loc, 'b') - num(loc, 't'), fh), fill });
  }
  if (decor.length) look.decor = decor;
  return look;
}

// A named text style from the slide master (<textStyle lev="H1">): what a
// paragraph with StyleKey="H1" starts from before its spans override it.
interface TextStyleDef { font?: string; size?: number; bold?: boolean; italic?: boolean; spacing?: number; align?: TextResult['align'] }
// refColors / refFonts: this master's theme is the project's theme, so its
// scheme colors and +major / +minor fonts come in as theme references
// (shared/theme.ts) instead of fixed values. A master with a theme of its
// own has its colors and fonts written out.
interface Theme { colors: Record<string, string>; major: string; minor: string; styles?: Record<string, TextStyleDef>; refColors?: boolean; refFonts?: boolean }
const DEFAULT_THEME: Theme = {
  colors: { ...STORYLINE_THEME_COLORS },
  major: 'Open Sans', minor: 'Open Sans'
};

function readTheme(master: Document | null, asBefore201 = false): Theme {
  if (!master) return DEFAULT_THEME;
  const colors = { ...DEFAULT_THEME.colors };
  const list = master.getElementsByTagName('clrLst')[0];
  for (const c of kids(list)) {
    const rgb = kid(c, 'srgbClr')?.getAttribute('val');
    if (rgb) colors[c.localName] = `#${rgb}`;
  }
  const fonts = master.getElementsByTagName('fonts')[0];
  const styles: Record<string, TextStyleDef> = {};
  for (const ts of Array.from(master.getElementsByTagName('textStyle'))) {
    const lev = ts.getAttribute('lev');
    const base = ts.getElementsByTagName('baseSpStl')[0];
    if (!lev || !base) continue;
    // An author's own style is asked for by its name; its level only says
    // where it sits in Storyline's list.
    const custom = !asBefore201 && /Custom$/.test(ts.getAttribute('typ') ?? '');
    const just = asBefore201 ? null : kid(ts, 'bStyle')?.getAttribute('just');
    styles[custom ? ts.getAttribute('name') ?? lev : lev] = {
      ...(just === 'Center' ? { align: 'center' as const } : just === 'Right' ? { align: 'right' as const } : {}),
      ...(base.getAttribute('fFam') ? { font: base.getAttribute('fFam')! } : {}),
      ...(base.getAttribute('fSize') ? { size: Number(base.getAttribute('fSize')) } : {}),
      bold: base.getAttribute('bold') === 'true',
      italic: base.getAttribute('italic') === 'true',
      spacing: Number(base.getAttribute('spc') ?? 0) || 0
    };
  }
  return {
    colors,
    major: fonts?.getAttribute('major') || DEFAULT_THEME.major,
    minor: fonts?.getAttribute('minor') || DEFAULT_THEME.minor,
    styles
  };
}

function mixHex(hex: string, to: number, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * t));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// <clr><srgbClr val/> | <schemeClr val/> then modifiers (tint, shade, alpha)
// The Office aliases for the theme's own colors.
const SCHEME_ALIAS: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
// Storyline's picker variant (<grad val="8"/>, or ",08" on text): 6 to 10 are
// the five tints and shades under a theme color, top to bottom. Anything
// else is the color itself.
const variantRow = (v: number) => (v >= 6 && v <= 10 ? v - 5 : 0);

function colorOf(clr: Element | undefined, theme: Theme): string | null {
  if (!clr) return null;
  let hex: string | null = null;
  const rgb = kid(clr, 'srgbClr')?.getAttribute('val');
  if (rgb) hex = `#${rgb}`;
  const rawScheme = kid(clr, 'schemeClr')?.getAttribute('val');
  const scheme = rawScheme ? SCHEME_ALIAS[rawScheme] ?? rawScheme : null;
  const row = variantRow(num(kid(clr, 'grad'), 'val', 0));
  if (!hex && scheme) {
    // A plain theme color (with or without a picker variant) stays a
    // reference, so the course follows the theme as it does in Storyline.
    const mods = kids(clr).filter((k) => k.localName !== 'schemeClr' && k.localName !== 'grad');
    if (theme.refColors && isThemeSlot(scheme) && !mods.length) return themeRef(scheme, row);
    hex = theme.colors[scheme] ? variantHex(theme.colors[scheme], row) : null;
  }
  if (!hex) return null;
  const tint = kid(clr, 'tint'); // percent * 1000 of the colour kept, rest white
  if (tint) hex = mixHex(hex, 255, 1 - num(tint, 'val', 100000) / 100000);
  const shade = kid(clr, 'shade');
  if (shade) hex = mixHex(hex, 0, 1 - num(shade, 'val', 100000) / 100000);
  const alpha = kid(clr, 'alpha');
  if (alpha) {
    const a = Math.max(0, Math.min(1, num(alpha, 'val', 100000) / 100000));
    if (a < 1) {
      const n = parseInt(hex.slice(1), 16);
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Number(a.toFixed(2))})`;
    }
  }
  return hex;
}

// Text colours are "#RRGGBB" or "accent1,00" (a theme colour and a variant).
// A theme color comes back as a reference ("theme:accent1/2") when the
// master's theme is the project's.
function textColor(v: string | null, theme: Theme): string | null {
  if (!v) return null;
  const [rawName, suffix] = v.split(',').map((x) => x.trim());
  if (rawName.startsWith('#')) return rawName.slice(0, 7);
  // Windows system colours.
  const SYSTEM: Record<string, string> = { windowtext: '#000000', window: '#FFFFFF', windowText: '#000000' };
  if (SYSTEM[rawName]) return SYSTEM[rawName];
  const name = SCHEME_ALIAS[rawName] ?? rawName;
  const row = variantRow(Number(suffix ?? 0) || 0);
  if (theme.refColors && isThemeSlot(name)) return themeRef(name, row);
  return theme.colors[name] ? variantHex(theme.colors[name], row) : null;
}
// A color as rich-text CSS: references as CSS variables with the hex as
// fallback (shared/theme.ts).
function cssColor(c: string, theme: Theme): string {
  const ref = parseThemeRef(c);
  return ref ? themeCssColor(ref, { accent: '', colors: theme.colors as ThemeColors }) : c;
}
// +major / +minor: the theme's heading and body fonts.
function themeFamily(family: string, theme: Theme): string {
  if (family === '+major' || family === '+mj-lt') return theme.refFonts ? THEME_HEADING_FONT : theme.major;
  if (family === '+minor' || family.startsWith('+')) return theme.refFonts ? THEME_BODY_FONT : theme.minor;
  return family;
}
const plainFamily = (family: string, theme: Theme) => realFont(family, { accent: '', fonts: { heading: theme.major, body: theme.minor } });

interface Paint { fill: string | null; fillImageG: string | null; border: string | null; borderWidth: number }
function paintOf(shape: Element, theme: Theme): Paint {
  return paintFrom(kid(shape, 'bG'), theme);
}

// The paint Storyline draws. A shape with states is drawn through its Normal
// state's copy, and a color or line set there wins; the object's own can be
// left over from an earlier theme. What the copy does not set stays.
function drawnPaintOf(shape: Element, theme: Theme): Paint {
  const own = paintOf(shape, theme);
  const face = normalFaceOf(shape);
  const bG = kid(face, 'bG');
  if (!bG || face?.localName !== shape.localName) return own;
  const top = paintOf(face, theme);
  const out = { ...own };
  if (top.fill || top.fillImageG) { out.fill = top.fill; out.fillImageG = top.fillImageG; }
  if (kid(bG, 'noLine')) { out.border = null; out.borderWidth = 0; }
  else if (top.border) { out.border = top.border; out.borderWidth = num(kid(bG, 'lineStyle'), 'w', 0) > 0 ? top.borderWidth : own.borderWidth || top.borderWidth; }
  return out;
}

// The same, from a paint element itself (a shape's bG, a slider track's bg).
function paintFrom(bG: Element | null | undefined, theme: Theme): Paint {
  const out: Paint = { fill: null, fillImageG: null, border: null, borderWidth: 0 };
  if (!bG) return out;
  const solid = kid(bG, 'solidFill');
  const grad = kid(bG, 'gradFill');
  const pic = kid(bG, 'picFill');
  if (kid(bG, 'noFill')) out.fill = 'transparent';
  else if (solid) out.fill = colorOf(kid(solid, 'clr'), theme);
  else if (grad) out.fill = colorOf(kid(kids(kid(grad, 'stops'), 'stop')[0], 'clr'), theme);
  else if (pic) out.fillImageG = pic.getAttribute('assetG');
  const line = kid(bG, 'solidLine') ?? kid(bG, 'gradLine');
  if (line && !kid(bG, 'noLine')) {
    out.border = colorOf(kid(line, 'clr'), theme) ?? colorOf(kid(kids(kid(line, 'stops'), 'stop')[0], 'clr'), theme);
    // Storyline's player draws the line w x scale slide pixels wide (a
    // client course's w 5 and w 11 lines published at 5 and 11 px).
    const ls = kid(bG, 'lineStyle');
    const w = num(ls, 'w', 0) * num(ls, 'scale', 1);
    out.borderWidth = out.border ? Math.max(1, Math.round(w || 1)) : 0;
  }
  return out;
}

// <bG><shdw blur angle dist><preset mode><clr>..<alpha val>: a shadow
// unless the mode is "noShdw". Sizes are slide pixels; alpha is opacity in
// thousandths of a percent. Unset values are the float minimum.
// Effects follow an object's outline, so an object with no fill and no line
// (a plain text box) has nothing to cast them. A glow is the exception: it
// goes around the letters.
function hasNoOutline(shape: Element): boolean {
  const bG = kid(shape, 'bG');
  if (shape.localName === 'pic' || shape.localName === 'video') return false;
  const filled = !!bG && !kid(bG, 'noFill') && !!(kid(bG, 'solidFill') || kid(bG, 'gradFill') || kid(bG, 'picFill'));
  return !filled && (!bG || !!kid(bG, 'noLine') || !(kid(bG, 'solidLine') || kid(bG, 'gradLine')));
}
// A color and how solid it is, kept apart as a shadow or a glow wants them.
function inkAndOpacity(clr: Element | undefined, theme: Theme): { color: string; opacity: number } {
  // colorOf folds alpha into rgba().
  const raw = colorOf(clr, theme) ?? '#000000';
  const m = /^rgba\((\d+), (\d+), (\d+)/.exec(raw);
  const color = m ? '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase() : raw;
  const alphaEl = clr ? Array.from(clr.getElementsByTagName('alpha'))[0] : undefined;
  return { color, opacity: Number((alphaEl ? Math.max(0, Math.min(1, num(alphaEl, 'val', 100000) / 100000)) : 1).toFixed(2)) };
}
// A <glow> as Midline keeps it; undefined when it is off.
function glowOf(el: Element | undefined | null, theme: Theme): GlowSpec | undefined {
  if (!el || /^(none|def)?$/.test(el.getAttribute('type') ?? '')) return undefined;
  const size = Number((Math.max(0, num(el, 'spread', 0)) * fontScale).toFixed(1));
  return size ? { ...inkAndOpacity(kid(el, 'clr'), theme), size } : undefined;
}
// The states whose glow is not the object's own, by lower-case name. A state's
// copy of the object only names what it changes, so what it leaves out is as
// the object has it. Storyline puts a glow on the Selected state it makes.
function stateGlowsOf(shape: Element, base: GlowSpec | undefined, theme: Theme): Map<string, GlowSpec | null> {
  const out = new Map<string, GlowSpec | null>();
  const own = kid(kid(shape, 'bG'), 'glow');
  for (const st of kids(kid(shape, 'stateLst'), 'state')) {
    const inner = kids(kid(st, 'shapeLst'))[0];
    if (!inner || inner.localName !== shape.localName) continue;
    const glow = glowOf(kid(kid(inner, 'bG'), 'glow') ?? own, theme);
    if (JSON.stringify(glow) !== JSON.stringify(base)) out.set((st.getAttribute('name') ?? '').trim().toLowerCase(), glow ?? null);
  }
  return out;
}
// Glow, soft edges and reflection, as the Normal state shows them. Each is
// "none" when it is off. A bevel has no Midline form.
function effectsOf(shape: Element, theme: Theme): Pick<Block, 'glow' | 'softEdge' | 'reflection'> & { bevel?: boolean } {
  if (asBefore213 || (asBefore214 && hasNoOutline(shape))) return {};
  const face = normalFaceOf(shape);
  const own = kid(shape, 'bG'), shown = face?.localName === shape.localName ? kid(face, 'bG') : undefined;
  const part = (name: string) => kid(shown, name) ?? kid(own, name);
  const on = (el: Element | undefined | null) => (el && !/^(none|def)?$/.test(el.getAttribute('type') ?? '') ? el : undefined);
  const flat = hasNoOutline(shape);
  const glow = glowOf(part('glow'), theme), soft = flat ? undefined : on(part('softEdge')), mirror = flat ? undefined : on(part('reflection'));
  const px = (el: Element) => Number((Math.max(0, num(el, 'spread', 0)) * fontScale).toFixed(1));
  // tight, half or full, then 5 or 10 when it sits that much lower.
  const kind = mirror?.getAttribute('type') ?? '';
  const look = REFLECTION_PRESETS[/half/i.test(kind) ? 1 : /full/i.test(kind) ? 2 : 0].spec;
  const gap = asBefore216 ? 0 : Number(/\d+$/.exec(kind)?.[0] ?? 0);
  const bevel = flat ? undefined : kid(part('frmt3d'), 'bevel');
  return {
    ...(glow ? { glow } : {}),
    ...(soft && px(soft) ? { softEdge: px(soft) } : {}),
    ...(mirror ? { reflection: { ...look, distance: Number((look.distance + gap * fontScale).toFixed(1)) } } : {}),
    ...(kids(bevel).some((s) => num(s, 'w', 0) > 0 && num(s, 'h', 0) > 0) ? { bevel: true } : {})
  };
}

function shadowOf(shape: Element, theme: Theme): ShadowSpec | null {
  const sd = kid(kid(shape, 'bG'), 'shdw');
  // Midline would shadow the letters of a text box instead.
  if (hasNoOutline(shape)) return null;
  const mode = kid(sd, 'preset')?.getAttribute('mode') ?? 'noShdw';
  if (!sd || mode === 'noShdw') return null;
  const val = (a: string) => { const v = num(sd, a, 0); return v < -1e30 ? 0 : v; };
  const dist = val('dist'), blur = val('blur');
  if (!dist && !blur) return null;
  const clr = kid(sd, 'clr');
  return {
    ...inkAndOpacity(clr, theme),
    blur: Number((blur * fontScale).toFixed(1)), distance: Number((dist * fontScale).toFixed(1)),
    angle: Math.round(val('angle'))
  };
}

// ---------- rich text ----------
interface TextResult { html: string; fontSize: number; align: 'left' | 'center' | 'right'; color: string | null; font: string | null; lineHeight: number | null; letterSpacing: number | null }

// The links in an object's words. A linked run names an item of the object's
// <hLinkLst>, which names an <hlinkTrig> among its triggers. The address is
// null for a link that does something other than open a page, an email or a
// slide.
type TextLinks = Map<string, string | null>;
function linksOf(host: Element, slideByG: Map<string, string>): TextLinks {
  const out: TextLinks = new Map();
  if (asBefore203) return out;
  const trigs = new Map(kids(kid(host, 'trigLst'), 'hlinkTrig').map((t) => [t.getAttribute('g') ?? '', t]));
  for (const item of kids(kid(host, 'hLinkLst'), 'item')) {
    const t = trigs.get(kid(item, 'txtHlink')?.getAttribute('trigG') ?? '');
    const data = kid(t, 'data');
    const other = kid(data, 'other');
    const plain = !!data && data.getAttribute('enabled') !== 'false' && !kids(kid(t, 'condLst')).length;
    const what = data?.getAttribute('action');
    const jump = slideByG.get(kid(data, 'slide')?.getAttribute('jumpG') ?? '');
    const sub = data?.getAttribute('actSubType');
    const slide = sub === 'next' ? 'next' : sub === 'prev' ? 'previous' : jump;
    const to = !plain ? null : what === 'jumpToSlide' && !asBefore213 ? (slide ? SLIDE_LINK + slide : null) : what === 'jumpToFileUrl' ? linkAddress(other?.getAttribute('open')) : what === 'sendEmail' ? linkAddress(`mailto:${(other?.getAttribute('email') ?? '').replace(/^mailto:/i, '')}`) : null;
    out.set(item.getAttribute('id') ?? '', to);
  }
  return out;
}

function parseText(escaped: string | null | undefined, theme: Theme, fonts: Set<string>, links?: TextLinks): TextResult | null {
  if (!escaped || !escaped.trim()) return null;
  const doc = parseXml(escaped);
  const blocks = Array.from(doc.getElementsByTagName('Block'));
  const parts: string[] = [];
  let firstSize = 0;
  let firstColor: string | null = null;
  let firstFont: string | null = null;
  let firstSpacing: number | null = null;
  let align: TextResult['align'] = 'left';
  let lineHeight: number | null = null;
  let lineMult = 1;
  let atLeastPt = 0;
  let exact = false; // "Exactly": the line height is that, even when tight // "at least" spacing: the whole line height in points
  let any = false;
  let listOpen: '' | 'ul' | 'ol' = '';
  let listOpenKey = '';

  blocks.forEach((block, bi) => {
    const pStyle = kid(block, 'Style');
    // The paragraph's named style (StyleKey), else Normal Text ("P").
    const base = theme.styles?.[pStyle?.getAttribute('StyleKey') ?? 'P'] ?? theme.styles?.P ?? {};
    const just = pStyle?.getAttribute('Justification');
    const pAlign = just === 'Center' ? 'center' : just === 'Right' ? 'right' : just ? 'left' : base.align ?? 'left';
    if (bi === 0) {
      align = pAlign;
      const rule = pStyle?.getAttribute('LineSpacingRule') ?? 'Single';
      if (rule === 'AtLeast' || rule === 'Exactly') { atLeastPt = num(pStyle, 'LineSpacing', 0); exact = rule === 'Exactly'; }
      else {
        // Storyline stores "Multiple" spacing as twentieths: 20 = single.
        const ls = rule === 'Multiple' ? num(pStyle, 'LineSpacing', 20) / 20 : 1;
        if (ls > 0.5 && ls < 4) lineMult = ls;
      }
    }
    const listType = kid(pStyle, 'ListStyle')?.getAttribute('ListType') ?? 'None';
    const list: '' | 'ul' | 'ol' = listType === 'None' ? '' : listType === 'Bullet' ? 'ul' : 'ol';

    const runs: string[] = [];
    let linkTo = ''; // the address of the link the last run is in
    const spans = kids(block, 'Span');
    for (const span of spans) {
      const text = span.getAttribute('Text') ?? '';
      if (!text) continue;
      const st = kid(span, 'Style');
      let css = '';
      const size = num(st, 'FontSize', 0) || base.size || 0;
      const px = size ? Math.round(size * PT_TO_PX * fontScale) : 0;
      const color = textColor(st?.getAttribute('ForegroundColor') ?? null, theme);
      let family = st?.getAttribute('FontFamily') ?? base.font ?? '';
      // Character spacing, in points (Storyline's Font > Character Spacing).
      const spPt = st?.getAttribute('Spacing') != null ? num(st, 'Spacing', 0) : base.spacing ?? 0;
      const spacing = spPt ? Number((spPt * PT_TO_PX * fontScale).toFixed(2)) : 0;
      family = themeFamily(family, theme);
      if (!firstSize && px) { firstSize = px; firstColor = color; firstFont = family || null; firstSpacing = spacing; }
      // A run with a colour but no size of its own (a button state's label
      // face) still sets the text's colour.
      else if (!firstSize && !firstColor && color) firstColor = color;
      if (px && px !== firstSize) css += `font-size: ${px}px;`;
      if (color && color !== firstColor) css += `color: ${cssColor(color, theme)};`;
      if (firstSpacing !== null && spacing !== firstSpacing) css += `letter-spacing: ${spacing}px;`;
      if (family && family !== firstFont) {
        css += `font-family: ${fontStack(family)};`;
        // Keep a weight family's weight for the stand-in ("Gotham Black").
        // Always written: the box's own weight comes from its first font.
        const named = weightFromName(plainFamily(family, theme)) ?? 400;
        const boldSpan = st?.getAttribute('FontIsBold') === 'True' || (st?.getAttribute('FontIsBold') == null && base.bold);
        css += `font-weight: ${boldSpan ? Math.max(700, named) : named};`;
      }
      if (family) { const real = plainFamily(family, theme); fonts.add(real); const sub = substituteFont(real); if (sub) fonts.add(sub); }
      // Each paragraph's last run ends in a line-feed; it is the paragraph
      // break, not an extra line.
      const isLast = span === spans[spans.length - 1];
      let part = escapeHtml(isLast ? text.replace(/\r?\n$/, '') : text).replace(/\r?\n/g, '<br/>');
      if (css) part = `<span style="${css}">${part}</span>`;
      const elev = st?.getAttribute('Elevation');
      if (elev === 'Superscript') part = `<sup>${part}</sup>`;
      else if (elev === 'Subscript') part = `<sub>${part}</sub>`;
      const boldAttr = st?.getAttribute('FontIsBold');
      const italicAttr = st?.getAttribute('FontIsItalic');
      if (boldAttr === 'True' || (boldAttr == null && base.bold)) part = `<strong>${part}</strong>`;
      if (italicAttr === 'True' || (italicAttr == null && base.italic)) part = `<em>${part}</em>`;
      if (st?.getAttribute('FontIsUnderline') === 'True') part = `<u>${part}</u>`;
      if (st?.getAttribute('FontIsStrikeout') === 'True') part = `<s>${part}</s>`;
      // A link is underlined by being one. Runs of one link make one link.
      const id = links?.size ? st?.getAttribute('LinkId') ?? '' : '';
      const to = id && links!.has(id) ? links!.get(id) : undefined;
      if (to === null) part = `<u>${part}</u>`;
      if (to && to === linkTo) runs.push(`${runs.pop()!.replace(/<\/a>$/, '')}${part}</a>`);
      else runs.push(to ? `<a href="${escapeHtml(to)}" style="color: inherit;">${part}</a>` : part);
      linkTo = to ?? '';
    }
    if (runs.length) any = true;

    // A bullet drawn in a symbol font (Wingdings "w" is a small diamond).
    // A change of bullet starts a new list.
    const ls = kid(pStyle, 'ListStyle');
    const shown = list === 'ul' ? bulletFromStory(ls?.getAttribute('BulletChar'), ls?.getAttribute('BulletFont')) : null;
    const listKey = list ? `${list}|${shown ?? ''}` : '';
    if (listKey !== listOpenKey) {
      if (listOpen) parts.push(`</${listOpen}>`);
      // The list's indent comes from the paragraph's leading margin. Measured
      // on a published course, the text starts about 2/3 of that value in.
      const lead = num(pStyle, 'LeadingMargin', 0);
      const mark = shown ? ` ${bulletCss(shown)}` : '';
      if (list) parts.push(lead > 0 ? `<${list} style="padding-left: ${Number((lead * (2 / 3) * fontScale).toFixed(1))}px; margin: 0;${mark}">` : `<${list} style="margin: 0;${mark}">`);
      listOpen = list;
      listOpenKey = listKey;
    }
    // Space before / after a paragraph, in points. The published player
    // skips the first paragraph's space before.
    const ptPx = (a: string) => Number((num(pStyle, a, 0) * PT_TO_PX * fontScale).toFixed(1));
    const before = bi === 0 ? 0 : ptPx('SpacingBefore');
    const after = bi === blocks.length - 1 ? 0 : ptPx('SpacingAfter');
    // Always written: Midline's own paragraphs carry a 0.4em gap that a
    // Storyline paragraph does not have.
    const css = (pAlign !== align ? `text-align: ${pAlign};` : '') + `margin: ${before}px 0 ${after}px;`;
    const style = css ? ` style="${css}"` : '';
    if (list) parts.push(`<li${style}>${runs.join('')}</li>`);
    else parts.push(`<p${style}>${runs.join('') || '<br/>'}</p>`);
  });
  if (listOpen) parts.push(`</${listOpen}>`);
  if (!any) return null;
  lineHeight = Number((lineMult * singleLineHeight(firstFont ? plainFamily(firstFont, theme) : firstFont)).toFixed(2));
  if (atLeastPt && firstSize) {
    const lh = (atLeastPt * PT_TO_PX * fontScale) / firstSize;
    // "At least" only matters once it beats the font's own spacing; an
    // exact height is used as it is.
    if (exact ? lh > 0.5 && lh < 4 : lh > 1.25 && lh < 4) lineHeight = Number(lh.toFixed(2));
  }
  // A result slide reads the quiz through Storyline's own variables; here
  // the score and pass mark are built-in references, both in percent.
  // A file with several quizzes keeps each quiz's own references.
  const one: Record<string, string> = { ScorePercent: 'Score', PassPercent: 'PassPercent', ScorePoints: 'ScorePoints', PassPoints: 'PassPoints' };
  const html = parts.join('').replace(/%(\w+)\.(ScorePercent|PassPercent|ScorePoints|PassPoints)%/g, (m, quiz: string, prop: string) => (keepQuizRefs.has(quiz) ? m : `%${one[prop]}%`));
  return { html, fontSize: firstSize || 16, align, color: firstColor, font: firstFont, lineHeight, letterSpacing: firstSpacing || null };
}

// ---------- animation ----------
const SIDE: Record<string, AnimDirection> = { b: 'up', t: 'down', l: 'right', r: 'left' };
function animOf(group: Element | undefined): AnimSpec | undefined {
  const fx = kids(group)[0];
  if (!fx) return undefined;
  const duration = isoSeconds(fx.getAttribute('dur'), 0.75);
  const base = { duration, ease: 'power2.out' };
  switch (fx.localName) {
    case 'fade': return { type: 'fade', ...base };
    case 'fly': return { type: 'slide', ...base, direction: SIDE[fx.getAttribute('dir') ?? 'b'] ?? 'up' };
    case 'float': return { type: 'rise', ...base, direction: fx.getAttribute('dir') === 'des' || fx.getAttribute('dir') === 'desc' ? 'down' : 'up' };
    case 'wipe': return { type: 'wipe', ...base, direction: SIDE[fx.getAttribute('wd') ?? 'l'] ?? 'right' };
    case 'growShrink': case 'grow': return { type: 'grow', ...base };
    case 'zoom': return { type: 'zoom', ...base };
    case 'spin': case 'spinGrow': case 'growTurn': return { type: 'spin', ...base };
    case 'bounce': return { type: 'bounceIn', ...base };
    case 'swivel': return { type: 'swivel', ...base };
    default: return { type: 'fade', ...base };
  }
}

// intrProps attempts: Storyline writes a word ("one", "two" ...) or
// "unlimited" (seen: one 103, two 28, unlimited 1 across the sample files).
const ATTEMPT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function attemptsOf(v: string | null | undefined): number | undefined {
  if (!v) return undefined;
  if (/^unl/i.test(v)) return 0;
  if (/^\d+$/.test(v)) return Number(v);
  const i = ATTEMPT_WORDS.indexOf(v.toLowerCase());
  return i > 0 ? i : undefined;
}

// A Storyline hotspot question. Submitted with the player's Submit (subm
// "plyr", every one in the sample files) it becomes the slide's own hotspot
// question; one graded on click keeps the click triggers.
// A fill-in or drag and drop question on the slide's own objects: it becomes
// Slide.question, so the slide keeps its design, its feedback layers and
// whatever its triggers and scripts do with them.
interface OwnQuestion {
  kind: 'textEntry' | 'dragDrop';
  entryG?: string; answers?: string[]; caseSensitive?: boolean;
  drags?: { g: string; targetG: string }[]; options?: SlideDragOptions;
  correctLayerG: string; incorrectLayerG: string; tryLayerG: string;
  attempts?: number; points?: number; noFeedback?: boolean; shuffle?: boolean;
}
// Drag & Drop Options. The words are tile, cntr, rand, off (stack offset) and
// free, and any or correct for when an item goes back.
function dragOptionsOf(intr: Element): SlideDragOptions | undefined {
  const o = kid(intr, 'dragDrop');
  if (!o) return undefined;
  const loc = (o.getAttribute('snapLoc') ?? '').toLowerCase();
  const snap: DropSnap | undefined = o.getAttribute('snapTarget') === 'false' ? 'free' : loc.includes('tile') ? 'tile' : loc.includes('cent') || (loc === 'cntr' && !asBefore205) ? 'center' : loc.includes('rand') ? 'stackRandom' : loc === 'free' && !asBefore205 ? 'free' : loc === 'off' && !asBefore216 ? 'stackOffset' : undefined;
  const back = o.getAttribute('returnStart') === 'false' ? 'never' as const : /^cor/i.test(o.getAttribute('returnMode') ?? '') ? 'correct' as const : undefined;
  const d: SlideDragOptions = {
    ...(snap ? { snap } : {}), ...(back ? { returnTo: back } : {}),
    ...(o.getAttribute('revealDrag') === 'true' ? { oneAtATime: true } : {}),
    ...(o.getAttribute('onlyOne') === 'true' ? { onePerTarget: true } : {}),
    ...(o.getAttribute('delay') === 'false' ? { dropStates: 'drop' as const } : {})
  };
  return Object.keys(d).length ? d : undefined;
}

interface HotspotQuestion { spots: { g: string; correct: boolean }[]; correctLayerG: string; incorrectLayerG: string; tryLayerG: string; attempts?: number; onClick: boolean; points?: number }

// ---------- import context ----------
// A freeform pick-one / pick-many question: which shapes are the choices,
// which are right, and which layers give the feedback.
interface PickQuestion {
  many: boolean;
  choices: { g: string; mainG: string; correct: boolean }[];
  correctLayerG: string; incorrectLayerG: string; tryLayerG: string; thanksLayerG: string;
  attempts?: number;   // intrProps attempts: "one" = 1, a number, "unl" = unlimited (0)
  noFeedback?: boolean; // intrProps feedbk="none"
  points?: number;      // intrProps corPts: points for a right answer (0 = not scored)
  shuffle: boolean;     // intrProps shuffle
}
// A question's points (intrProps corPts), kept when it differs from the
// course's points per question (quizMgr defaults points).
function questionPoints(ctx: Ctx, props: Element | undefined): { points?: number } {
  const raw = props?.getAttribute('corPts');
  if (raw === null || raw === undefined || raw === '') return {};
  const pts = Number(raw);
  return Number.isFinite(pts) && pts !== ctx.defaultPoints ? { points: Math.max(0, Math.round(pts)) } : {};
}

interface Ctx {
  splitWords: boolean; // see readStory
  asBefore201: boolean; // see StorySource.since
  musicG?: string;      // the background audio's playlist
  picks: Map<string, PickQuestion>;    // interaction g -> question
  pickSlides: Map<string, PickQuestion>; // slide id -> the pick question made its own Slide.question
  inputs: Map<string, Block>;          // text entry and slider blocks by id, for their triggers
  fileSlots: Map<string, string>;      // Jump to file name -> resource id waiting for the file
  zip: JSZip;
  warnings: string[];
  fonts: Set<string>;
  mediaByAsset: Map<string, string>;   // asset g -> zip path
  voiceScripts: Map<string, string>;   // audio asset g -> what its AI voice says
  dataUrls: Map<string, string>;       // zip path -> data url
  slideByG: Map<string, string>;       // sld g -> our slide id
  drawn: Map<string, string[]>;        // draw slide g -> its bank's slides
  layerByG: Map<string, string>;       // sldLayer g -> our layer id
  blocksByG: Map<string, string[]>;    // shape g -> our block ids
  varByG: Map<string, Variable>;
  // Built-in variables (Project.Progress ...) by g, for conditions.
  builtInByG?: Map<string, string>;
  // Every variable the file lists (g to name), built-ins included, to tell
  // a built-in apart from a reference to a deleted variable.
  varNameByG?: Map<string, string>;
  // Scene g to Midline scene id (filled before triggers are read).
  sceneByG?: Map<string, string>;
  sceneOrder?: string[];               // our scene ids, in story order
  captions: string | null;             // caption text of the last sound read (WebVTT)
  nativeIntr: Set<string>;             // questions rebuilt as a quiz block
  firstQuestionSlide: string | null;   // our id of the first slide holding a question
  deadShapes: Set<string>;             // Submit buttons those blocks make redundant
  hasResults: boolean;                 // the file has a result slide
  hotspotQuestions: HotspotQuestion[];
  ownQuestions: Map<string, OwnQuestion>; // question g -> it, made Slide.question
  layoutButtons: Element[]; // the button placeholders on the layout of the layer being read
  dragShapes: Set<string>; // drag items of those: never folded into a group
  hotspotByIntr: Map<string, HotspotQuestion>; // hotspot question g -> it, for its Submit
  resultBlocks: { block: Block; okG: string; failG: string }[];
  pinJumps: PinJump[];                 // pins on 360-degree pictures that lead to a slide
  groupIds: Set<string>; // Storyline groups that came in as Midline groups
  defaultPoints: number; // quizMgr defaults points: the course's points per question // result objects, their layers named once the slide's layers exist
  scoreVars: Map<string, 'score' | 'pass'>; // Storyline's quiz variables
  quizOfVar: Map<string, string>;      // a quiz variable's g -> our quiz id, when the file has several quizzes
  quizPass: Map<string, number>;       // our quiz id -> its pass mark
  passScore: number | null;
  droppedLayers: Set<string>;          // feedback layers those blocks replace
  // Line motion paths by their own g: which object moves, how far, how long.
  motionPaths: Map<string, { preset: 'line' | 'arc' | 'circle' | 'curve' | 'freeform'; depth?: number; points?: { x: number; y: number }[]; vector: { x: number; y: number }; duration: number; ease: string; reverse?: boolean; autoReverse?: boolean; relativeStart?: boolean; orient?: boolean }>;
  currentSlide: Slide | null;          // the slide whose triggers are being read (pass 3)
  note: (slide: string, msg: string) => void;
}

// Storyline's easing (easingType + easingDir) as a GSAP ease name. A path
// with easingDir="none" plays at an even speed whatever easingType says:
// Storyline publishes it as "linear" (36 arc and circle paths checked, Dec
// 2026), so it comes in as no easing.
function gsapEase(type: string | null, dir: string | null): string {
  if (dir === 'none') return 'none';
  // Storyline's codes, as its files write them (5,277 files scanned, Dec
  // 2026: lin, cubic, quar, quad, bnce, quin, back); the published player
  // names them linear, quadradic, cubic, quartic, quintic and bounce. A
  // cubic ease-in-out path measured in the published player fits GSAP's
  // power2.inOut within 0.2% of its length.
  const base = ({ lin: 'none', quad: 'power1', cubic: 'power2', quar: 'power3', quart: 'power3', quin: 'power4', quint: 'power4', sine: 'sine', circ: 'circ', back: 'back', bnce: 'bounce', bounce: 'bounce' } as Record<string, string>)[type ?? ''] ?? 'power2';
  if (base === 'none') return 'none';
  return `${base}.${dir === 'in' ? 'in' : dir === 'out' ? 'out' : 'inOut'}`;
}

// Every block on a slide, groups opened.
function slideBlocksDeep(slide: Slide): Block[] {
  const walk = (bs: Block[]): Block[] => bs.flatMap((b) => [b, ...(b.type === 'group' ? walk((b.props as { blocks: Block[] }).blocks) : [])]);
  return slide.layers.flatMap((l) => walk(l.blocks));
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  // Storyline keeps its MP4 video in files named .mpeg.
  mpeg: 'video/mp4'
};
// Storyline's "Set Transparent Color" (clrKey, AARRGGBB). The picture is
// redrawn as a PNG with that colour see-through. A JPEG never holds the exact
// colour, so near matches count too (each channel within 10), as Storyline
// shows them. Without a canvas (or on failure) the picture is kept as it is.
async function keyOut(src: string, clrKey: string | null): Promise<string> {
  const m = /^([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(clrKey ?? '');
  if (!m || m[1] === '00' || typeof document === 'undefined') return src;
  const [r, g, b] = [m[2], m[3], m[4]].map((h) => parseInt(h, 16));
  try {
    const bmp = await createImageBitmap(await (await fetch(src)).blob());
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d');
    if (!x) return src;
    x.drawImage(bmp, 0, 0);
    const img = x.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    let hit = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - r) <= 10 && Math.abs(d[i + 1] - g) <= 10 && Math.abs(d[i + 2] - b) <= 10) { d[i + 3] = 0; hit++; }
    }
    if (!hit) return src;
    x.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  } catch {
    return src;
  }
}

const pictureFillOf = (el: Element | undefined) => kid(kid(el, 'bG'), 'picFill');
const PICTURE_TAGS = new Set(['pic', 'svgimage', 'char']);

// Width and height of a picture file, as the browser shows it.
const pictureSizes = new Map<string, { w: number; h: number } | null>();
async function pictureSize(src: string): Promise<{ w: number; h: number } | null> {
  const known = pictureSizes.get(src);
  if (known !== undefined) return known;
  const size = typeof Image === 'undefined' ? null : await new Promise<{ w: number; h: number } | null>((res) => {
    const img = new Image();
    img.onload = () => res(img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : null);
    img.onerror = () => res(null);
    img.src = src;
  });
  pictureSizes.set(src, size);
  return size;
}

// Crop, flip, crop to shape and color changes of a picture. Like any shape
// with states, a picture is drawn from its Normal state's copy (face).
async function pictureLook(ctx: Ctx, slideName: string, shape: Element, face: Element | undefined, theme: Theme, src: string): Promise<{ look?: PictureLook; clipKind?: ShapeKind }> {
  if (asBefore202) return {};
  const el = face && PICTURE_TAGS.has(face.localName) ? face : shape;
  const look: PictureLook = {};
  const loc = kid(shape, 'loc');
  if (num(loc, 'l') > num(loc, 'r')) look.flipH = true;
  if (num(loc, 't') > num(loc, 'b')) look.flipV = true;

  // The crop is measured in the picture file's own pixels, and what is left
  // is stretched to the object's box.
  const rect = kid(kid(el, 'crop'), 'rect');
  if (rect) {
    const size = await pictureSize(src);
    const part = (v: number, of: number) => Math.min(1, Math.max(0, Math.round((v / of) * 1e5) / 1e5));
    const l = num(rect, 'l'), t = num(rect, 't'), r = num(rect, 'r'), b = num(rect, 'b');
    if (size && r > l && b > t) look.crop = { l: part(l, size.w), t: part(t, size.h), r: part(size.w - r, size.w), b: part(size.h - b, size.h), ar: Math.round((size.w / size.h) * 1e4) / 1e4 };
    else ctx.note(slideName, 'the crop of a picture could not be read; the whole picture shows');
  }

  let clipKind: ShapeKind | undefined;
  const geom = kid(el, 'prstGeom')?.firstElementChild;
  if (geom?.localName === 'oval' || geom?.localName === 'ellipse') clipKind = 'ellipse';
  else if (geom?.localName === 'roundRect') { const r = num(geom, 'radius', ROUND_CORNER); look.corners = [r, r]; }
  else if (geom?.localName === 'roundDiagCorner') look.corners = [num(geom, 'l', ROUND_CORNER), num(geom, 'r')];
  else if (geom && !/^(roundedCorners|rect)$/.test(geom.localName)) ctx.note(slideName, `a picture cropped to the shape "${geom.localName}" shows as a rectangle`);

  Object.assign(look, pictureTone(ctx, slideName, kid(kid(el, 'picFormat'), 'pic'), theme));
  const clean = cleanLook(look);
  return { ...(clean ? { look: clean } : {}), ...(clipKind ? { clipKind } : {}) };
}

// Color changes: <pic> in a picture's <picFormat> or in a shape's <picFill>.
function pictureTone(ctx: Ctx, slideName: string, pic: Element | undefined, theme: Theme): PictureLook {
  const look: PictureLook = {};
  const rc = kid(pic, 'recolor'), name = rc?.getAttribute('val') ?? 'None';
  const preset = /^(Accent[1-6]|Background|Text)(Dark|Light)$/.exec(name);
  if (name === 'Grayscale') look.recolor = { kind: 'grayscale', preset: name };
  else if (name === 'Custom') look.recolor = { kind: 'color', color: solid(colorOf(kid(rc, 'clr'), theme)), preset: name };
  else if (preset) {
    const slot = preset[1] === 'Background' ? 'lt2' : preset[1] === 'Text' ? 'dk2' : preset[1].toLowerCase();
    const color = theme.refColors && isThemeSlot(slot) ? themeRef(slot, 0) : theme.colors[slot];
    if (color) look.recolor = { kind: preset[2] === 'Dark' ? 'dark' : 'light', color, preset: name };
  } else if (name !== 'None') ctx.note(slideName, `a picture's color preset "${name}" is not known yet; it shows in its own colors`);
  const level = (tag: string) => num(kid(pic, tag), 'level');
  // "Normal" with a level left over from before is still Normal.
  if (kid(pic, 'brightness')?.getAttribute('val') === 'Custom') look.brightness = level('brightness');
  if (kid(pic, 'contrast')?.getAttribute('val') === 'Custom') look.contrast = level('contrast');
  const blend = kid(pic, 'blend'), mode = blend?.getAttribute('mode');
  if (mode === 'mult' || mode === 'ovrly') {
    const color = colorOf(kid(blend, 'clr'), theme);
    if (color) look.blend = { mode: mode === 'mult' ? 'multiply' : 'overlay', color: solid(color) };
  }
  return look;
}

// A color without its see-through part.
function solid(c: string | null): string {
  const m = /^rgba\((\d+), (\d+), (\d+)/.exec(c ?? '');
  return m ? '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase() : c ?? '#000000';
}

async function mediaDataUrl(ctx: Ctx, assetG: string | null | undefined): Promise<string | null> {
  if (!assetG) return null;
  const path = ctx.mediaByAsset.get(assetG);
  if (!path) return null;
  const hit = ctx.dataUrls.get(path);
  if (hit) return hit;
  const f = ctx.zip.file(path);
  if (!f) return null;
  const ext = path.split('.').pop()!.toLowerCase();
  // Browsers can't draw EMF: one that wraps a bitmap becomes a PNG; a vector
  // drawing gives null (mediaIsEmf tells the caller why).
  if (ext === 'emf') {
    const png = await emfToPng(await f.async('uint8array'));
    if (png) ctx.dataUrls.set(path, png);
    return png;
  }
  const url = `data:${MIME[ext] ?? 'application/octet-stream'};base64,${await f.async('base64')}`;
  ctx.dataUrls.set(path, url);
  return url;
}
// The address an embed code's first iframe opens (https only), with its
// HTML entities undone (Storyline sometimes escapes them twice).
function iframeSrc(code: string): string | null {
  const m = /<iframe\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/i.exec(code);
  if (!m) return null;
  let u = m[1];
  for (let i = 0; i < 3 && /&(amp|quot|#39|lt|gt);/.test(u); i++) u = u.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null;
}
const mediaIsEmf = (ctx: Ctx, assetG: string | null | undefined) => Boolean(assetG && /\.emf$/i.test(ctx.mediaByAsset.get(assetG) ?? ''));

// The course menu (story.xml <toc>): an entry with a name of its own, and
// slides that have no entry. Entries can sit under one another; Midline's menu
// is a flat list, and the file keeps its nesting.
function readMenu(story: Element, slideByG: Map<string, string>, slides: Slide[]): void {
  const top = kid(kid(story, 'toc'), 'entryLst');
  if (!top) return;
  const names = new Map(Array.from(top.getElementsByTagName('tocSlideEntry')).map((e) => [slideByG.get(e.getAttribute('refG') ?? ''), menuTitle(e.getAttribute('name') ?? '')]));
  if (!names.size) return;
  for (const s of slides) {
    if (s.lightbox || s.master) continue;
    const name = names.get(s.id);
    if (name === undefined) s.menu = { hidden: true };
    else if (name && name !== s.name) s.menu = { title: name };
  }
}

// The player's logo: the packed picture, or the copy inside the player settings.
async function logoData(ctx: Ctx, assetG: string, copy: string): Promise<string | null> {
  const path = ctx.mediaByAsset.get(assetG);
  const f = path ? ctx.zip.file(path) : null;
  const b64 = f ? await f.async('base64') : copy;
  // The type comes from the bytes: file names in the package can't be trusted.
  const mime = b64.startsWith('iVBOR') ? 'image/png' : b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('R0lG') ? 'image/gif' : b64.startsWith('Qk') ? 'image/bmp' : MIME[path?.split('.').pop()?.toLowerCase() ?? ''];
  return b64 && mime?.startsWith('image/') ? `data:${mime};base64,${b64}` : null;
}

// The player's Resources tab: playerProps.xml lists each one as an <item>
// with a title and a url. A file packed into the .story carries <AssetGuid>
// (its bytes are in story/media, often named .bin); anything else is a link.
// The original path on the author's computer (originalurl) is never kept.
async function importResources(ctx: Ctx): Promise<ResourceItem[]> {
  const xml = await ctx.zip.file('story/playerProps.xml')?.async('string');
  if (!xml) return [];
  // Strip the byte order mark first, as every other XML read here does:
  // some Chromium builds refuse XML whose declaration is not the very first
  // character, and then no resource is found at all.
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF+/, ''), 'application/xml');
  const out: ResourceItem[] = [];
  for (const item of Array.from(doc.getElementsByTagName('item'))) {
    const asset = item.getElementsByTagName('AssetGuid')[0]?.textContent?.trim();
    const title = item.getAttribute('title') || item.getAttribute('url') || 'Resource';
    if (asset) {
      const path = ctx.mediaByAsset.get(asset);
      const f = path ? ctx.zip.file(path) : null;
      if (!f) { ctx.warnings.push(`Resources: "${title}" is listed but its file is not in the package`); continue; }
      const bytes = await f.async('uint8array');
      // Storyline names packed files .bin; read the type from the bytes.
      const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      const ext = path!.split('.').pop()!.toLowerCase();
      const mime = pdf ? 'application/pdf' : MIME[ext] ?? 'application/octet-stream';
      out.push({ id: uid('res'), title, url: `data:${mime};base64,${await f.async('base64')}` });
    } else {
      const url = item.getAttribute('url') ?? '';
      if (/^https?:/i.test(url)) out.push({ id: uid('res'), title, url });
      else if (url) ctx.warnings.push(`Resources: "${title}" points at a file that is not in the package`);
    }
  }
  return out;
}

// Shapes whose geometry is more than a preset name:
// - mergedShape (Merge Shapes, or an imported icon): an outline as points in
//   <pathPoints> plus one GDI+ type byte per point in base64 <pathTypes>
//   (0 start, 1 line, 3 cubic Bezier, flag 0x80 closes the figure).
// - star: <star points radius>, radius being the inner/outer ratio.
// - callouts: <v x y> is the tail tip as a fraction of the size, measured
//   from the centre. A tip inside the body hides the tail entirely, so the
//   shape draws as its plain body.
// Office's two explosion outlines (irregularSeal1 and irregularSeal2), on its
// 21600 grid. Storyline's shapes of the same name are taken to be the same.
const EXPLOSION_1: Array<[number, number]> = [[10800, 5800], [14522, 0], [14155, 5325], [18380, 4457], [16702, 7315], [21097, 8137], [17607, 10475], [21600, 13290], [16837, 12942], [18145, 18095], [14020, 14457], [13247, 19737], [10532, 14935], [8485, 21600], [7715, 15627], [4762, 17617], [5667, 13937], [135, 14587], [3722, 11775], [0, 8615], [4627, 7617], [370, 2295], [7312, 6320], [8352, 2295]];
const EXPLOSION_2: Array<[number, number]> = [[11462, 4342], [14790, 0], [14525, 5777], [18007, 3172], [16380, 6532], [21600, 6645], [16985, 9402], [18270, 11290], [16380, 12310], [18877, 15632], [14640, 14350], [14942, 17370], [12180, 15935], [11612, 18842], [9872, 17370], [8700, 19712], [7527, 18125], [4917, 21600], [4805, 18240], [1285, 17825], [3330, 15370], [0, 12877], [3935, 11592], [1172, 8270], [5372, 7817], [4502, 3625], [8550, 6382], [9722, 1887]];

// The id Storyline gives an object in a published course, from its GUID.
const modelId = (g: string): string | undefined => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(g) ? partId(g).slice(1) : undefined);

function specialGeometry(tag: string, prst: Element | null, size?: { w: number; h: number }): { kind?: ShapeKind; nodes?: PathNode[]; rings?: PathNode[][]; tail?: { x: number; y: number }; calloutBody?: boolean; note?: string; open?: boolean } | null {
  const geom = prst ? kid(prst, tag) ?? prst.firstElementChild : null;
  // Shapes Midline has no preset for, drawn from the settings Storyline keeps
  // in <prstGeom>. Multiply, equal, half frame and the hexagon were matched
  // against the outlines in Storyline's published output.
  const r = (v: number) => Math.round(v * 1000) / 1000;
  if (tag === 'explosion1' || tag === 'explosion2') return { nodes: (tag === 'explosion1' ? EXPLOSION_1 : EXPLOSION_2).map(([x, y]) => ({ x: r(x / 216), y: r(y / 216) })) };
  if (tag === 'multiply' && size && size.w > 0 && size.h > 0) {
    // A square X at 45 degrees, centered and sized from the shorter side
    // (published: arm 0.7 x cy of that side thick, reaching 0.35 of it
    // from the center along each diagonal).
    const ss = Math.min(size.w, size.h), t = 0.7 * num(geom, 'cy', 0.3) * ss, L = 0.35 * ss;
    const a = L / Math.SQRT2, b = t / (2 * Math.SQRT2), e = t / Math.SQRT2;
    const u: Array<[number, number]> = [[a - b, -a - b], [0, -e], [-(a - b), -a - b], [-a - b, -(a - b)], [-e, 0], [-a - b, a - b], [-(a - b), a + b], [0, e], [a - b, a + b], [a + b, a - b], [e, 0], [a + b, -(a - b)]];
    return { nodes: u.map(([x, y]) => ({ x: r(((size.w / 2 + x) / size.w) * 100), y: r(((size.h / 2 + y) / size.h) * 100) })) };
  }
  if (tag === 'equal') {
    // Two bars, centered: each is half of equalH tall and spaceH apart (both
    // fractions of the height), spanning 14.5% to 85.5% of the width.
    const bar = num(geom, 'equalH', 0.5) / 2, gap = num(geom, 'spaceH', 0.125);
    const top = Math.max(0, (1 - 2 * bar - gap) / 2);
    const rect = (y0: number, y1: number) => [{ x: 14.5, y: r(y0 * 100) }, { x: 85.5, y: r(y0 * 100) }, { x: 85.5, y: r(y1 * 100) }, { x: 14.5, y: r(y1 * 100) }];
    return { nodes: rect(top, top + bar), rings: [rect(top + bar + gap, Math.min(1, top + 2 * bar + gap))] };
  }
  if (tag === 'halfFrame' && size && size.w > 0 && size.h > 0) {
    // An L, as PowerPoint draws it: the top leg is cy and the left leg cx
    // times the shorter side thick, and both open ends are cut along the
    // box's diagonal.
    const ss = Math.min(size.w, size.h);
    const x1 = Math.min(size.w, num(geom, 'cx', 0.33) * ss), y1 = Math.min(size.h, num(geom, 'cy', 0.33) * ss);
    const x2 = size.w - (y1 * size.w) / size.h, y2 = size.h - (x1 * size.h) / size.w;
    const px = (x: number) => r((x / size.w) * 100), py = (y: number) => r((y / size.h) * 100);
    return { nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: px(x2), y: py(y1) }, { x: px(x1), y: py(y1) }, { x: px(x1), y: py(y2) }, { x: 0, y: 100 }] };
  }
  if (tag === 'polygon') {
    const n = Math.round(num(geom, 'sides', 6));
    if (n === 6 && size && size.w > 0 && size.h > 0) {
      // A hexagon with flat top and bottom; its slanted sides start offset
      // times the height in from each end (offset 0.25 on 232 x 167
      // published 41.75).
      const o = Math.min(50, ((num(geom, 'offset', 0.25) * size.h) / size.w) * 100);
      return { nodes: [{ x: 0, y: 50 }, { x: r(o), y: 0 }, { x: r(100 - o), y: 0 }, { x: 100, y: 50 }, { x: r(100 - o), y: 100 }, { x: r(o), y: 100 }] };
    }
    const kind = ({ 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon', 10: 'decagon', 12: 'dodecagon' } as Record<number, ShapeKind>)[n];
    if (kind) return { kind };
    if (n >= 3 && n <= 40) return { nodes: Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return { x: r(50 + 50 * Math.cos(a)), y: r(50 + 50 * Math.sin(a)) }; }) };
  }
  if (tag === 'checkMark' && size && size.w > 0 && size.h > 0) {
    // Storyline's check mark (its result-slide icon), matched to its
    // published outline (31 x 26 with cx = cy = 0.25: M27.75,0 L7.75,18.2
    // 3.25,15.6 0,18.85 7.75,26 31,3.25). The bottom point sits cx across;
    // the stroke ends are cy / 2 of the height thick, measured across and
    // down; the inner corner is 0.7 down and the left end 0.6 to 0.6 + cy / 2.
    const cx = num(geom, 'cx', 0.25), t = (num(geom, 'cy', 0.25) * size.h) / 2;
    const px = (x: number) => r(Math.max(0, Math.min(100, (x / size.w) * 100))), py = (y: number) => r(Math.max(0, Math.min(100, (y / size.h) * 100)));
    return { nodes: [{ x: 0, y: py(0.6 * size.h + t) }, { x: px(t), y: 60 }, { x: r(cx * 100), y: 70 }, { x: px(size.w - t), y: 0 }, { x: 100, y: py(t) }, { x: r(cx * 100), y: 100 }] };
  }
  if (tag === 'cloudCallout') {
    // Storyline's published player draws a cloud callout as the cloud alone,
    // with no thought bubbles toward its tip, so Midline does the same with
    // the outline the player drew (scaled to the box).
    const nodes = cloudCalloutNodes();
    return nodes ? { kind: 'cloud', nodes } : { kind: 'cloud' };
  }
  if (tag === 'pentagonArrow' && size && size.w > 0 && size.h > 0) {
    // Storyline's Pentagon arrow: the point is cx times the height deep
    // (cx 0.25 on a 246 x 121 shape published a 30.25 deep point).
    const tip = Math.min(100, ((num(geom, 'cx', 0.5) * size.h) / size.w) * 100);
    return { nodes: [{ x: 0, y: 0 }, { x: 100 - tip, y: 0 }, { x: 100, y: 50 }, { x: 100 - tip, y: 100 }, { x: 0, y: 100 }] };
  }
  if ((tag === 'roundSameSideCorner' || tag === 'roundSameCorner') && size && size.w > 0 && size.h > 0) {
    // Two corner radii as fractions of the short side: r for the top pair,
    // l for the bottom pair (r="0.5" l="0" is an arch).
    const s = Math.min(size.w, size.h);
    const top = Math.min(0.5, num(geom, 'r', 0.1667)) * s;
    const bot = Math.min(0.5, num(geom, 'l', 0)) * s;
    const k = 0.5523;
    const { w, h } = size;
    const d = `M ${top} 0 L ${w - top} 0 C ${w - top + top * k} 0 ${w} ${top - top * k} ${w} ${top} L ${w} ${h - bot} C ${w} ${h - bot + bot * k} ${w - bot + bot * k} ${h} ${w - bot} ${h} L ${bot} ${h} C ${bot - bot * k} ${h} 0 ${h - bot + bot * k} 0 ${h - bot} L 0 ${top} C 0 ${top - top * k} ${top - top * k} 0 ${top} 0 Z`;
    try {
      const sub = parsePathData(d)[0];
      if (sub) return { kind: 'rectangle', nodes: normalizeNodes(sub.nodes, { minX: 0, minY: 0, maxX: w, maxY: h }) };
    } catch { /* fall through to the rounded rectangle */ }
  }
  if (tag === 'mergedShape' && geom) {
    return gdiOutline(kids(kid(geom, 'pathPoints'), 'pt').map((p) => ({ x: num(p, 'x', 0), y: num(p, 'y', 0) })), kid(geom, 'pathTypes')?.textContent?.trim() ?? '');
  }
  if (tag === 'star' && geom) {
    return { kind: 'star', nodes: starNodes(num(geom, 'points', 5), num(geom, 'radius', 0.38)) };
  }
  const callout = ({ origOvalCallout: ['ellipse', 'calloutEllipse'], origRoundRectCallout: ['roundedRectangle', 'calloutRoundRect'], roundRectCallout: ['roundedRectangle', 'calloutRoundRect'], rectCallout: ['rectangle', 'calloutRectangle'], ellipseCallout: ['ellipse', 'calloutEllipse'], wedgeRoundRectCallout: ['roundedRectangle', 'calloutRoundRect'], wedgeRectCallout: ['rectangle', 'calloutRectangle'], wedgeEllipseCallout: ['ellipse', 'calloutEllipse'] } as Record<string, [ShapeKind, ShapeKind]>)[tag];
  if (callout) {
    const v = geom ? kid(geom, 'v') : null;
    // The tip, as a fraction of the body's width and height from its top
    // left corner (checked against a published course). A tip inside the
    // body means no tail.
    const vx = num(v, 'x', 0.2), vy = num(v, 'y', 1.3);
    if (vx >= 0 && vx <= 1 && vy >= 0 && vy <= 1) return { kind: callout[0] };
    // Midline's callout body fills y 0..70 of the block, so the block is
    // made taller (calloutBody) and the tip scaled to match.
    return { kind: callout[1], tail: { x: Number((vx * 100).toFixed(2)), y: Number((vy * 70).toFixed(2)) }, calloutBody: true };
  }
  return null;
}

// An outline as GDI+ points and one type byte per point (base64): Storyline's
// merged shapes and the pieces of a picture imported as vectors
// (importedVector) both keep their outline this way.
type ShapeGeo = { kind?: ShapeKind; nodes?: PathNode[]; rings?: PathNode[][]; tail?: { x: number; y: number }; calloutBody?: boolean; note?: string; open?: boolean };
function gdiOutline(pts: { x: number; y: number }[], raw: string): ShapeGeo | null {
  {
    let types: number[] = [];
    try { types = Array.from(atob(raw), (c) => c.charCodeAt(0)); } catch { types = []; }
    if (pts.length < 2 || types.length !== pts.length) return null;
    // One open figure of straight segments (no point closes it): an open
    // line, as Midline saves one.
    if (types[0] === 0 && types.slice(1).every((t) => t === 1)) {
      const b = boundsOf(pts.map((q) => ({ x: q.x, y: q.y })));
      return { kind: 'rectangle', nodes: normalizeNodes(pts.map((q) => ({ x: q.x, y: q.y })), b), open: true };
    }
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      const t = types[i] & 0x07;
      const p = pts[i];
      if (t === 0) d += ` M ${p.x} ${p.y}`;
      else if (t === 3 && i + 2 < pts.length) { const a = pts[i], b = pts[i + 1], c = pts[i + 2]; d += ` C ${a.x} ${a.y} ${b.x} ${b.y} ${c.x} ${c.y}`; if (types[i + 2] & 0x80) d += ' Z'; i += 2; continue; }
      else d += ` L ${p.x} ${p.y}`;
      if (types[i] & 0x80) d += ' Z';
    }
    let subs: Subpath[] = [];
    try { subs = parsePathData(d.trim()); } catch { return null; }
    if (!subs.length) return null;
    // Every outline is kept: the largest as the shape's own, the others
    // (holes, separate parts) beside it, all scaled by the bounds of every
    // point so they sit where they did.
    const area = (n: PathNode[]) => { const b = boundsOf(n); return (b.maxX - b.minX) * (b.maxY - b.minY); };
    // Two nodes can still close a shape when the sides are curves (a lens
    // of two Beziers, seen in a client course's imported art).
    const closed = subs.filter((x) => x.nodes.length >= 3 || x.nodes.length === 2);
    if (!closed.length) return null;
    const main = closed.reduce((a, b) => (area(b.nodes) > area(a.nodes) ? b : a));
    const bounds = boundsOf(closed.flatMap((x) => x.nodes));
    const nodes = normalizeNodes(main.nodes, bounds);
    const rings = closed.filter((x) => x !== main).map((x) => normalizeNodes(x.nodes, bounds));
    return { kind: 'rectangle', nodes, ...(rings.length ? { rings } : {}) };
  }
}

// A freeform drawn in Storyline: <pts> holds its outline as points from 0
// to 1 across its box, straight segments only (all 2,098 freeforms in
// Nathan's files). A closed outline (last point back on the first) becomes a
// custom shape; an open one (49 in his files, none filled) becomes an open
// line through the same points.
function freeformNodes(tag: string, shape: Element): { nodes: PathNode[]; open: boolean } | null {
  if (tag !== 'freeForm') return null;
  const pts = kids(kid(shape, 'pts'), 'pt').map((pt) => ({ x: Number(pt.getAttribute('x')), y: Number(pt.getAttribute('y')) }));
  if (pts.length < 2 || pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const first = pts[0], last = pts[pts.length - 1];
  const closed = Math.abs(first.x - last.x) <= 1e-6 && Math.abs(first.y - last.y) <= 1e-6;
  if (closed && pts.length < 4) return null;
  const nodes = (closed ? pts.slice(0, -1) : pts).map((p) => ({ x: Math.round(p.x * 100000) / 1000, y: Math.round(p.y * 100000) / 1000 }));
  return { nodes, open: !closed };
}

const SHAPE_TAGS: Record<string, string> = {
  rect: 'rect', roundRect: 'roundRect', oval: 'ellipse', triangle: 'triangle', rtTriangle: 'rtTriangle', diamond: 'diamond',
  pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star5', rightArrow: 'rightArrow', leftArrow: 'leftArrow',
  upArrow: 'upArrow', downArrow: 'downArrow', chevron: 'chevron', parallelogram: 'parallelogram', trapezoid: 'trapezoid',
  heart: 'heart', cloud: 'cloud', plus: 'plus',
  // Storyline's own element names for shapes Midline has (seen in client courses).
  smileyFace: 'smiley', rightTriangle: 'rtTriangle', moon: 'moon', cloudCallout: 'cloud', stripedRightArrow: 'stripedRightArrow', notchedRightArrow: 'notchedRightArrow',
  // Corner variants with no exact match land as their nearest shape.
  snipSingleCorner: 'rect', snipSameSideCorner: 'rect', snipDiagonalCorner: 'rect',
  roundSingleCorner: 'roundRect', roundSameSideCorner: 'roundRect', roundDiagonalCorner: 'roundRect',
  snipSnglCorner: 'rect', snipSameCorner: 'rect', snipDiagCorner: 'rect', snipRoundCorner: 'rect',
  roundSnglCorner: 'roundRect', roundSameCorner: 'roundRect', roundDiagCorner: 'roundRect'
};

// Ids Storyline uses for the player's own buttons in a change-state trigger.
const PLAYER_BUTTONS: Record<string, 'next' | 'back' | 'submit'> = {
  '0ec0db78-2e1d-4919-bde6-6824587f77c4': 'next',
  'ae475cc5-601c-414e-82c1-df8dc7d39471': 'back',
  // Seen on question-style slides whose navData turns Next off and Submit on.
  'ded656e9-96d2-4bb0-825c-2290fa8c4a2b': 'submit'
};

const STATE_NAMES: Record<string, BlockState> = { normal: 'normal', visited: 'visited', selected: 'selected', disabled: 'disabled', hidden: 'hidden', hover: 'hover', down: 'down' };

// "By Paragraph": the entrance says lvl="txt1", and parLst has when each
// paragraph with words starts, in slide time, the last paragraph first.
function paragraphStartsOf(shape: Element): number[] {
  const fx = kids(kid(kid(shape, 'animEffect'), 'entr'))[0];
  if (!/^txt/.test(fx?.getAttribute('lvl') ?? '')) return [];
  return kids(kid(shape, 'parLst'))
    .map((p) => ({ at: num(p, 'start'), ctx: kids(kid(p, 'tmCtxLst'))[0] }))
    .filter((p) => p.ctx)
    .sort((a, b) => a.at - b.at)
    .map((p) => num(p.ctx, 'start'));
}

function timingOf(shape: Element): { timing?: BlockTiming; endMs: number } {
  const ctxEl = kids(kid(shape, 'tmCtxLst'))[0];
  const fx = kid(shape, 'animEffect');
  const animIn = animOf(kid(fx, 'entr'));
  const animOut = animOf(kid(fx, 'exit'));
  if (!ctxEl) return { timing: animIn || animOut ? { start: 0, animIn, animOut } : undefined, endMs: 0 };
  const start = num(ctxEl, 'start');
  const dur = num(ctxEl, 'dur');
  const untilEnd = ctxEl.getAttribute('untilEnd') !== 'false';
  const plain = start === 0 && untilEnd && !animIn && !animOut;
  const timing: BlockTiming | undefined = plain ? undefined : {
    start: start / 1000,
    ...(untilEnd ? {} : { end: (start + dur) / 1000 }),
    ...(animIn ? { animIn } : {}),
    ...(animOut ? { animOut } : {})
  };
  if (timing && animIn && !asBefore210) {
    const starts = paragraphStartsOf(shape);
    if (starts.length) timing.paragraphs = starts.map((ms) => Math.max(0, Math.round(ms - start)) / 1000);
  }
  return { timing, endMs: start + dur };
}

function locOf(shape: Element): { x: number; y: number; w: number; h: number } {
  // A shape can hold more than one <loc> (text frames have their own); the
  // direct child is the object's box.
  const loc = kid(shape, 'loc');
  let l = num(loc, 'l'), t = num(loc, 't'), r = num(loc, 'r'), b = num(loc, 'b');
  // An object turned over has its box the wrong way round. A line runs from
  // one corner to the other, so there it is the direction.
  if (!asBefore202 && !/^(line|arrow)$/i.test(shape.localName) && !/Path$|^connect/.test(shape.localName)) {
    if (l > r) [l, r] = [r, l];
    if (t > b) [t, b] = [b, t];
  }
  return { x: Math.round(l), y: Math.round(t), w: Math.max(1, Math.round(r - l)), h: Math.max(1, Math.round(b - t)) };
}

// A state name from the file: a built-in one, or the author's own.
function stateOf(name: string | null | undefined): BlockState | undefined {
  const n = (name ?? '').trim();
  if (!n) return undefined;
  return STATE_NAMES[n.toLowerCase()] ?? `custom:${n}`;
}

// The look of a state's inner shape (fill, border, text colour).
function styleOfState(st: Element, theme: Theme, fonts: Set<string>): StateStyle {
  const inner = kids(kid(st, 'shapeLst'))[0];
  const style: StateStyle = {};
  if (inner) {
    const paint = paintOf(inner, theme);
    if (paint.fill && paint.fill !== 'transparent') style.fill = paint.fill;
    if (paint.border) style.borderColor = paint.border;
    const text = parseText(kid(inner, 'text')?.textContent, theme, fonts);
    if (text?.color) style.textColor = text.color;
  }
  return style;
}

// The author's own states (anything that isn't a built-in name).
function customStatesOf(shape: Element, theme: Theme, fonts: Set<string>): Record<string, StateStyle> | undefined {
  const out: Record<string, StateStyle> = {};
  for (const st of kids(kid(shape, 'stateLst'), 'state')) {
    const name = (st.getAttribute('name') ?? '').trim();
    if (!name || STATE_NAMES[name.toLowerCase()] || name.toLowerCase() === 'normal') continue;
    if (!(name in out)) out[name] = styleOfState(st, theme, fonts);
  }
  return Object.keys(out).length ? out : undefined;
}

type StateDecorStyle = StateStyle;
// A button state's extra shapes (not the button faces), placed in percent
// of the Normal face, with their wipe in and out when they have one.
function stateDecorOf(shape: Element, st: Element, theme: Theme): StateDecor[] {
  const fl = kid(normalFaceOf(shape), 'loc');
  const fw = num(fl, 'r') - num(fl, 'l');
  const fh = num(fl, 'b') - num(fl, 't');
  if (!fw || !fh) return [];
  const out: StateDecor[] = [];
  for (const sh of kids(kid(st, 'shapeLst'))) {
    if (sh.tagName === 'btn') continue;
    const loc = kid(sh, 'loc');
    const fill = paintOf(sh, theme).fill;
    if (!loc || !fill || fill === 'transparent') continue;
    const pc = (v: number, of: number) => Number(((v / of) * 100).toFixed(2));
    const d: StateDecor = { x: pc(num(loc, 'l'), fw), y: pc(num(loc, 't'), fh), w: pc(num(loc, 'r') - num(loc, 'l'), fw), h: pc(num(loc, 'b') - num(loc, 't'), fh), fill };
    const fx = kid(sh, 'animEffect');
    const wipe = (k: string) => kid(kid(fx, k), 'wipe');
    const side = (el: Element | undefined) => { const w = el?.getAttribute('wd'); return w === 'l' || w === 'r' || w === 't' || w === 'b' ? w : undefined; };
    const win = side(wipe('entr')), wout = side(wipe('exit'));
    if (win) d.wipeIn = win;
    if (wout) d.wipeOut = wout;
    const dur = /PT([\d.]+)S/.exec(wipe('entr')?.getAttribute('dur') ?? wipe('exit')?.getAttribute('dur') ?? '');
    if ((win || wout) && dur) d.dur = Number(dur[1]);
    out.push(d);
  }
  return out;
}

function stateStylesOf(shape: Element, theme: Theme, fonts: Set<string>): Partial<Record<StyledState, StateStyle>> | undefined {
  const out: Partial<Record<StyledState, StateStyle>> = {};
  for (const st of kids(kid(shape, 'stateLst'), 'state')) {
    const key = (st.getAttribute('name') ?? '').toLowerCase();
    if (!['hover', 'down', 'visited', 'selected', 'disabled'].includes(key)) continue;
    const inner = kids(kid(st, 'shapeLst'))[0];
    const style: StateDecorStyle = {};
    if (inner) {
      const paint = paintOf(inner, theme);
      if (paint.fill && paint.fill !== 'transparent') style.fill = paint.fill;
      if (paint.border) style.borderColor = paint.border;
      // A styled button's state draws its words on a separate face, often
      // see-through, above its other shapes: the words' colour is there.
      // That face can keep its words one level deeper, in a state of its own.
      const wordsEl = shape.tagName === 'btn'
        ? kids(kid(st, 'shapeLst')).flatMap((sh) => Array.from(sh.getElementsByTagName('text'))).filter((t) => /Text="[^"]/.test(t.textContent ?? '')).pop()
        : kid(inner, 'text');
      const text = parseText(wordsEl?.textContent, theme, fonts);
      if (text?.color) style.textColor = text.color;
      if (shape.tagName === 'btn') {
        const decor = stateDecorOf(shape, st, theme);
        if (decor.length) style.decor = decor;
      }
    }
    out[key as StyledState] = style;
  }
  return Object.keys(out).length ? out : undefined;
}

// The element that carries a shape's text: the shape, or the copy of it
// inside its Normal state when the shape's own text is empty.
const hasWords = (el: Element | undefined) => /Text="[^"]/.test(kid(el, 'text')?.textContent ?? '');
function textHostOf(shape: Element): Element {
  // Storyline draws a shape that has states through its Normal state's
  // copy; when the object was resized, only that copy has the new text
  // margins (the object's own can be stale).
  const face = normalFaceOf(shape);
  if (face && hasWords(face)) return face;
  if (hasWords(shape)) return shape;
  const states = kids(kid(shape, 'stateLst'));
  const normal = states.find((st) => st.getAttribute('name') === 'Normal') ?? states[0];
  const inner = kids(kid(normal, 'shapeLst')).find(hasWords);
  return inner ?? shape;
}

function normalFaceOf(shape: Element): Element | undefined {
  const normal = kids(kid(shape, 'stateLst')).find((st) => st.getAttribute('name') === 'Normal');
  return kids(kid(normal, 'shapeLst'))[0];
}

// The object's box. When its Normal state's copy has a different size, that
// copy is what the player draws (a group resize updates the states and the
// group, not always the object's own <loc>).
function drawnBoxOf(shape: Element): { x: number; y: number; w: number; h: number } {
  const box = locOf(shape);
  const face = normalFaceOf(shape);
  const fl = face ? kid(face, 'loc') : undefined;
  if (fl) {
    const size = (v: number) => (asBefore202 ? v : Math.abs(v));
    const w = Math.round(size(num(fl, 'r') - num(fl, 'l'))), h = Math.round(size(num(fl, 'b') - num(fl, 't')));
    if (w > 1 && h > 1 && (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1)) return { ...box, w, h };
  }
  return box;
}

// ---------- questions as native blocks ----------
// Storyline's form questions (and the freeform ones that are not a plain
// pick) carry their answers as data, so they come across as Midline's own
// quiz blocks. The Storyline shapes that drew them are dropped in favour of
// the block.
const PICK_FORMS: Record<string, boolean> = { trueFalseIntr: false, multiChoiceIntr: false, whichWordIntr: false, wordBankIntr: false, multiRespIntr: true };
const SURVEY_FORMS = new Set(['pickOneIntr', 'pickManyIntr', 'likertIntr', 'rankingDrapDropIntr', 'rankingDropDownIntr', 'whichWordIntr']);

// Storyline's name for a marker's icon as Midline's.
const pictoIcon = (picto: string): MarkerProps['icon'] => (
  picto === 'Default' ? 'none' : /^Information/.test(picto) ? 'info' : /^Question/.test(picto) ? 'question' : /^Pin/.test(picto) ? 'pin' : /^Star/.test(picto) ? 'star' : /^Number([1-9]|10)$/.test(picto) ? 'number' : 'plus'
);

// The object that holds a question. Quizmaker's essay is the one without Intr.
const isQuestion = (el: Element) => el.localName.endsWith('Intr') || (!asBefore226 && el.localName === 'essay');

interface NativeQuestion { block: Block | null; consumed: Set<string>; layers: string[] }

const escText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The words in a shape: its plain copy, or the runs of its rich text.
function wordsOf(el: Element | undefined): string {
  if (!el) return '';
  const plain = kid(el, 'plain')?.textContent?.trim();
  if (plain) return plain;
  // Radio buttons and check boxes keep their label on the Normal state.
  const inner = Array.from(el.getElementsByTagName('plain')).map((x) => x.textContent?.trim() ?? '').find(Boolean);
  if (inner) return inner;
  const rich = kid(el, 'text')?.textContent ?? '';
  // An accepted answer is stored as bare words, not rich text.
  if (rich.trim() && !rich.includes('<')) return rich.trim();
  return Array.from(rich.matchAll(/Text="([^"]*)"/g)).map((m) => m[1]).join('')
    .replace(/&#xA;|&#10;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
}
function unionBox(els: (Element | undefined)[]): { x: number; y: number; w: number; h: number } {
  const boxes = els.filter((e): e is Element => !!e && !!kid(e, 'loc')).map(locOf).filter((b) => b.w > 0 && b.h > 0);
  if (!boxes.length) return { x: 80, y: 120, w: 800, h: 400 };
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

// Rough height a quiz block needs at its normal size, so its last row and
// Check button are not cut off when the Storyline shapes it replaces were shorter.
function rowsNeeded(type: string, p: Record<string, unknown>): number {
  const count = (k: string) => (Array.isArray(p[k]) ? (p[k] as unknown[]).length : 0);
  const head = p.question ? 56 : 8;
  switch (type) {
    case 'multipleChoice': return head + count('choices') * 54 + 70;
    case 'matching': return head + count('pairs') * 50 + 70;
    case 'sequence': return head + count('items') * 50 + 70;
    case 'dragDrop': return head + 70 + Math.ceil(count('items') / 3) * 44 + 120;
    case 'fillBlank': return head + 110 + (Array.isArray(p.wordBank) ? Math.ceil(((p.wordBank as unknown[]).length + 1) / 4) * 44 : 0);
    default: return 0;
  }
}

function nativeQuestion(intr: Element, all: Element[], ctx: Ctx, slideName: string): NativeQuestion | null {
  const tag = intr.localName;
  const g = intr.getAttribute('g') ?? '';
  const props = kid(intr, 'intrProps');
  const byG = (id: string | null | undefined) => (id && !id.startsWith('00000000') ? all.find((e) => e.getAttribute('g') === id) : undefined);
  const children = all.filter((e) => e.getAttribute('parentG') === g);
  const byTop = (a: Element, b: Element) => locOf(a).y - locOf(b).y || locOf(a).x - locOf(b).x;
  const title = byG(props?.getAttribute('titleBoxG'));
  const question = wordsOf(title);
  const sld = intr.parentElement?.parentElement;
  // Feedback text lives on the question's Correct and Incorrect layers.
  const feedback = (attr: string, fallback: string) => {
    const lg = props?.getAttribute(attr);
    const layer = kids(kid(sld, 'sldLayerLst')).find((l) => l.getAttribute('g') === lg);
    const boxes = kids(kid(layer, 'shapeLst')).filter((e) => e.localName === 'feedbackTextBox' || e.localName === 'textBox').map(wordsOf).filter(Boolean);
    return boxes[boxes.length - 1] || fallback;
  };
  const fb = () => ({ feedbackCorrect: feedback('corFbG', 'That is right.'), feedbackIncorrect: feedback('incFbG', 'That is not right.') });
  const tries = asBefore206 ? undefined : attemptsOf(props?.getAttribute('attempts'));
  const graded = () => ({ ...fb(), ...(tries !== undefined ? { maxAttempts: tries } : {}) });
  const layers = ['corFbG', 'incFbG', 'tryFbG'].map((a) => props?.getAttribute(a) ?? '').filter((x) => x && !x.startsWith('00000000'));
  const consumed = new Set<string>();
  const eat = (...els: (Element | undefined)[]) => els.forEach((e) => { if (e) consumed.add(e.getAttribute('g') ?? ''); });
  const make = (type: string, box: { x: number; y: number; w: number; h: number }, p: Record<string, unknown>, name: string): NativeQuestion =>
    // Quiz blocks draw at a fixed text size; zoom them to suit the slide.
    // They also need room for their rows and a Check button.
    ({ block: { id: uid('blk'), type, name, ...box, h: Math.max(box.h, Math.round(rowsNeeded(type, p) * blockScale)), props: p, ...(type !== 'text' && blockScale > 1 ? { scale: blockScale } : {}) } as unknown as Block, consumed, layers });

  const onSlide = (q: Pick<OwnQuestion, 'kind' | 'entryG' | 'answers' | 'caseSensitive' | 'drags' | 'options'>): NativeQuestion => {
    ctx.ownQuestions.set(intr.getAttribute('g') ?? '', {
      ...q, correctLayerG: props?.getAttribute('corFbG') ?? '', incorrectLayerG: props?.getAttribute('incFbG') ?? '', tryLayerG: props?.getAttribute('tryFbG') ?? '',
      attempts: attemptsOf(props?.getAttribute('attempts')), ...(props?.getAttribute('feedbk') === 'none' ? { noFeedback: true } : {}), ...(shuffle && q.kind === 'dragDrop' ? { shuffle } : {}), ...questionPoints(ctx, props)
    });
    return { block: null, consumed: new Set(), layers: [] };
  };
  const shuffle = !asBefore205 && props?.getAttribute('shuffle') === 'true';
  const onlyQuestion = !ctx.asBefore201 && all.filter((e) => e.localName.endsWith('Intr')).length === 1;

  // Which Word is the survey twin of Word Bank: no word is right, and there is
  // no feedback to show.
  const marks = children.map((e) => kid(e, 'scoreData')?.getAttribute('correct')).filter(Boolean);
  const whichWordSurvey = tag === 'whichWordIntr' && !asBefore226 && marks.length > 0 && !marks.includes('true');
  if (tag in PICK_FORMS && !whichWordSurvey && (tag !== 'wordBankIntr' || !asBefore226)) {
    const shapes = children.filter((e) => ['radio', 'checkBox', 'wordBankItem'].includes(e.localName)).sort(byTop);
    if (shapes.length < 2) return null;
    const choices = shapes.map((e, i) => ({ id: uid('c'), text: wordsOf(e) || (tag === 'trueFalseIntr' ? ['True', 'False'][i] ?? `Choice ${i + 1}` : `Choice ${i + 1}`) }));
    let right = shapes.map((e, i) => (kid(e, 'scoreData')?.getAttribute('correct') === 'true' ? choices[i].id : '')).filter(Boolean);
    // A word bank lists the right word first; it carries no per-word flag.
    if (!right.length && tag === 'whichWordIntr') right = [choices[shapes.indexOf(children.filter((e) => e.localName === 'wordBankItem')[0])]?.id ?? choices[0].id];
    if (!right.length) ctx.note(slideName, 'a question has no answer marked correct in the Storyline file; mark one in its properties');
    eat(...shapes, title, byG(intr.getAttribute('dropSpotG')));
    // A word bank becomes a fill-in-the-blank with a word bank: the right
    // word plus the other words, dragged into the blank.
    if ((tag === 'whichWordIntr' || tag === 'wordBankIntr') && right.length) {
      const word = choices.find((c) => c.id === right[0])!.text;
      return make('fillBlank', unionBox([intr, title]), { question, correctAnswers: [word], wordBank: choices.filter((c) => c.id !== right[0]).map((c) => c.text), fontSize: 18, ...graded() }, 'Word bank');
    }
    return make('multipleChoice', unionBox([intr, title]), { question, choices, correctChoiceIds: right, allowMultiple: PICK_FORMS[tag], ...(shuffle ? { shuffle } : {}), ...graded() }, 'Question');
  }

  if (tag === 'matchDragDropIntr' || tag === 'matchDropDownIntr') {
    let pairs: { id: string; left: string; right: string }[] = [];
    if (tag === 'matchDragDropIntr') {
      const rows = children.filter((e) => e.localName === 'matchDragDropItem').sort(byTop);
      pairs = rows.map((row) => {
        const kidsG = kids(kid(row, 'childLst'), 'g').map((c) => byG(c.textContent));
        eat(row, ...kidsG);
        return { id: uid('p'), left: wordsOf(kidsG.find((e) => e?.localName === 'matchDropArea')), right: wordsOf(kidsG.find((e) => e?.localName === 'matchDragItem')) };
      });
    } else {
      const labels = children.filter((e) => e.localName === 'intrLabelDropDown');
      const combos = all.filter((e) => e.localName === 'comboMatch');
      pairs = labels.map((l, i) => ({ id: uid('p'), left: wordsOf(l), right: wordsOf(combos[i]) }));
      eat(...labels, ...combos);
    }
    pairs = pairs.filter((x) => x.left || x.right);
    if (pairs.length < 2) return null;
    eat(title);
    return make('matching', unionBox([intr, title]), { question, pairs, ...graded() }, 'Matching question');
  }

  if (tag === 'seqDragDropIntr' || tag === 'seqDropDownIntr') {
    const shapes = children.filter((e) => e.localName === 'seqDragDropItem' || e.localName === 'comboSeq').sort(byTop);
    if (shapes.length < 2) return null;
    eat(...shapes, title);
    return make('sequence', unionBox([intr, title]), { question, items: shapes.map((e) => ({ id: uid('s'), text: wordsOf(e) })), ...graded() }, 'Sequence question');
  }

  // Survey fill-ins: short answer, how many (a number) and essay. Any answer
  // is accepted. (Quizmaker calls an essay <essay>.)
  if (['shortAnswerIntr', 'howManyIntr', 'essayIntr', 'essay'].includes(tag)) {
    const entry = byG(intr.getAttribute('textEntryG')) ?? all.find((e) => e.localName === 'intrTextEntryBox' || e.localName === 'textEntry');
    eat(entry, title);
    const size = Math.round(Math.max(14, Math.min(28, (entry ? locOf(entry).h : 40) * 0.45)));
    const box = unionBox([intr, title]);
    const kind = tag.startsWith('essay') ? { essay: true } : tag === 'howManyIntr' ? { numeric: { op: 'gte' as const, a: 0 } } : {};
    return make('fillBlank', box, { question, correctAnswers: [], fontSize: size, survey: true, ...kind, ...fb(), feedbackCorrect: 'Thanks, your answer was recorded.' },
      tag.startsWith('essay') ? 'Essay' : tag === 'howManyIntr' ? 'How many' : 'Short answer');
  }

  if (['textEntryIntr', 'freeTextEntryIntr', 'numericIntr'].includes(tag)) {
    const entry = byG(intr.getAttribute('textEntryG')) ?? all.find((e) => e.localName === 'intrTextEntryBox' || e.localName === 'textEntry');
    const free = kids(kid(intr, 'choices'), 'intrFreeChoice');
    let answers = free.map(wordsOf).filter(Boolean);
    if (tag === 'numericIntr') {
      answers = free.filter((c) => c.getAttribute('compType') === 'eq').map((c) => c.getAttribute('numA') ?? '').filter(Boolean);
      if (free.some((c) => c.getAttribute('compType') !== 'eq')) ctx.note(slideName, 'a numeric question uses a range or comparison; only "equal to" answers were kept');
    }
    const size = Math.round(Math.max(14, Math.min(28, (entry ? locOf(entry).h : 40) * 0.45)));
    if (!answers.length) {
      // No right answer on file: a survey field, or a question nobody filled in.
      if (!entry) return null;
      ctx.note(slideName, 'a fill-in question has no accepted answers in the Storyline file; it was kept as a plain text field');
      eat(entry);
      return { ...make('textEntry', locOf(entry), { placeholder: 'Type your answer', fontSize: size, multiline: entry.getAttribute('multi') === 'true' }, 'Answer'), layers: [] };
    }
    if (onlyQuestion && tag === 'freeTextEntryIntr' && entry?.localName === 'textEntry') return onSlide({ kind: 'textEntry', entryG: entry.getAttribute('g') ?? '', answers, caseSensitive: intr.getAttribute('case') === 'true' });
    const formTitle = tag === 'freeTextEntryIntr' ? undefined : title;
    eat(entry, formTitle);
    const box = formTitle ? unionBox([intr, formTitle]) : { ...locOf(entry!), h: Math.max(locOf(entry!).h, 150) };
    return make('fillBlank', box, { question: formTitle ? question : '', correctAnswers: answers, caseSensitive: intr.getAttribute('case') === 'true', fontSize: size, ...graded() }, 'Fill in the blank');
  }

  if (tag === 'dragDropIntr') {
    const free = kids(kid(intr, 'choices'), 'intrFreeChoice');
    const drags = free.map((c) => ({ shape: byG(c.getAttribute('shpG')), target: byG(c.getAttribute('matchShpG')) })).filter((d) => d.shape);
    const targetEls = [...new Set(drags.map((d) => d.target).filter((t): t is Element => !!t))];
    const asIs = (): NativeQuestion => {
      const place = kids(kid(intr, 'order'), 'g').map((x) => x.textContent ?? '');
      const at = (d: { shape?: Element }) => { const i = place.indexOf(d.shape!.getAttribute('g') ?? ''); return i < 0 ? place.length : i; };
      const list = [...drags].sort((a, b) => at(a) - at(b)).map((d) => ({ g: d.shape!.getAttribute('g') ?? '', targetG: d.target?.getAttribute('g') ?? '' }));
      list.forEach((d) => ctx.dragShapes.add(d.g));
      return onSlide({ kind: 'dragDrop', drags: list, options: dragOptionsOf(intr) });
    };
    if (onlyQuestion && targetEls.length) return asIs();
    // Picture-only drag items have no words to rebuild a block from.
    if (drags.length < 2 || !targetEls.length || drags.some((d) => !wordsOf(d.shape))) return null;
    // Slots often all carry the same prompt ("Drop here") and are named by a
    // label beside them. When the slots do not tell each other apart, the
    // nearest label on the same row names the slot.
    const own = targetEls.map(wordsOf);
    const distinct = new Set(own.filter(Boolean)).size === targetEls.length;
    const used = new Set<Element>([...targetEls, ...drags.map((d) => d.shape!)]);
    const labelFor = (t: Element): Element | undefined => {
      const tb = locOf(t);
      return all.filter((e) => !used.has(e) && !e.localName.endsWith('Intr') && kid(e, 'loc') && wordsOf(e) && !kids(kid(e, 'trigLst'), 'trig').length)
        .map((e) => ({ e, b: locOf(e) }))
        .filter(({ b }) => Math.abs((b.y + b.h / 2) - (tb.y + tb.h / 2)) < tb.h / 2 && b.h < tb.h * 1.6 && b.x + b.w <= tb.x + 4)
        .sort((m, n) => (tb.x - (m.b.x + m.b.w)) - (tb.x - (n.b.x + n.b.w)))[0]?.e;
    };
    // Numbered slots ("Drop step 2 here") with one item each are an ordering
    // question: the number is the item's place in the sequence.
    const slotNo = own.map((t) => Number(/\d+/.exec(t)?.[0] ?? NaN));
    const numbered = targetEls.length > 1 && slotNo.every((v) => Number.isInteger(v)) && new Set(slotNo).size === targetEls.length
      && drags.every((d) => d.target) && new Set(drags.map((d) => d.target)).size === drags.length && drags.length === targetEls.length;
    if (numbered) {
      const tiles = targetEls.map(labelFor);
      const ordered = [...drags].sort((a, c) => slotNo[targetEls.indexOf(a.target!)] - slotNo[targetEls.indexOf(c.target!)]);
      tiles.forEach((l) => { if (l) used.add(l); });
      eat(...used);
      return make('sequence', unionBox([...used]), { question: '', items: ordered.map((d) => ({ id: uid('s'), text: wordsOf(d.shape) })), ...graded() }, 'Sequence question');
    }
    const labels = distinct ? [] : targetEls.map(labelFor);
    const targets = targetEls.map((t, i) => ({ id: uid('t'), label: (labels[i] ? wordsOf(labels[i]) : own[i]) || `Target ${i + 1}` }));
    const items = drags.map((d) => ({ id: uid('i'), text: wordsOf(d.shape), targetId: d.target ? targets[targetEls.indexOf(d.target)].id : '' }));
    labels.forEach((l) => { if (l) used.add(l); });
    eat(...used);
    const box = unionBox([...used]);
    // One item for every slot is a matching question.
    const oneEach = items.length === targets.length && targets.every((t) => items.filter((it) => it.targetId === t.id).length === 1);
    if (oneEach) {
      return make('matching', box, { question: '', pairs: targets.map((t) => ({ id: uid('p'), left: t.label, right: items.find((it) => it.targetId === t.id)!.text })), ...graded() }, 'Matching question');
    }
    return make('dragDrop', box, { question: '', items, targets, ...graded() }, 'Drag and drop');
  }

  if (tag === 'rsltsIntr') {
    // The result object is invisible; the slide around it does the showing.
    // It comes in as a quiet results block, so this stays the quiz's result
    // slide (Save as Storyline used to add a second Results slide at the end,
    // which then did the reporting).
    ctx.hasResults = true;
    const block = { id: uid('blk'), type: 'results', name: 'Storyline results', x: 0, y: 0, w: 260, h: 40, props: { heading: '', passMessage: '', failMessage: '', noScoreMessage: '', showPassMark: false, fontSize: 24, align: 'center', quiet: true } } as unknown as Block;
    ctx.resultBlocks.push({ block, okG: kid(intr, 'success')?.getAttribute('g') ?? '', failG: kid(intr, 'failure')?.getAttribute('g') ?? '' });
    return { block, consumed, layers: [] };
  }

  if (tag === 'hotSpotIntr' || tag === 'freeHotSpotIntr') {
    // Click a region, get the feedback layer straight away.
    const free = kids(kid(intr, 'choices'), 'intrFreeChoice').map((c) => ({ g: c.getAttribute('shpG') ?? '', correct: kid(c, 'scoringData')?.getAttribute('correct') === 'true' }));
    const form = all.filter((e) => e.localName.startsWith('clkArea') && kid(e, 'scoreData')).map((e) => ({ g: e.getAttribute('g') ?? '', correct: kid(e, 'scoreData')?.getAttribute('correct') === 'true' }));
    const spots = (free.length ? free : form).filter((x) => x.g && !x.g.startsWith('00000000'));
    if (!spots.length) return null;
    const hq: HotspotQuestion = { spots, correctLayerG: props?.getAttribute('corFbG') ?? '', incorrectLayerG: props?.getAttribute('incFbG') ?? '', tryLayerG: props?.getAttribute('tryFbG') ?? '', attempts: attemptsOf(props?.getAttribute('attempts')), onClick: (props?.getAttribute('subm') ?? 'plyr') !== 'plyr', ...questionPoints(ctx, props) };
    ctx.hotspotQuestions.push(hq);
    ctx.hotspotByIntr.set(intr.getAttribute('g') ?? '', hq);
    return { block: null, consumed, layers: [] };
  }

  if (SURVEY_FORMS.has(tag) && (tag !== 'rankingDropDownIntr' || !asBefore226)) {
    if (tag === 'whichWordIntr') eat(byG(intr.getAttribute('dropSpotG')));
    // Ungraded: keep the wording visible instead of inventing a right answer.
    const likert = all.filter((e) => e.localName.startsWith('likert') && (e !== intr || asBefore226));
    if (tag === 'likertIntr' && !asBefore226) {
      const words = (name: string, order: (a: Element, b: Element) => number) => likert.filter((e) => e.localName === name).sort(order).map(wordsOf).filter(Boolean);
      const statements = words('likertStatement', byTop);
      // The column labels are only numbers. What each stands for is in the scale.
      const points = asBefore227 ? [] : kids(kid(likert.find((e) => e.localName === 'likertScale'), 'scaleLst'), 'answer').map(wordsOf);
      const scale = points.length > 1 && points.every(Boolean) ? points : words('likertScaleLabel', (a, b) => locOf(a).x - locOf(b).x);
      if (statements.length && scale.length > 1) {
        eat(...likert, title);
        // The line Midline adds to spell out the numbers.
        const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
        if (!asBefore227) eat(...all.filter((e) => e.getAttribute('typeName') === LIKERT_KEY_NAME && flat(wordsOf(e)) === flat(likertKey(scale))));
        // The thank you panel becomes the block's own message.
        const message = asBefore228 ? '' : feedback('thankFbG', '');
        return { ...make('likert', unionBox([intr, title]), { question, statements: statements.map((text) => ({ id: uid('st'), text })), scale, ...(message ? { message } : {}) }, 'Likert survey'), layers: message ? [...new Set([...layers, props!.getAttribute('thankFbG')!])] : [] };
      }
    }
    const shapes = (tag === 'likertIntr' ? likert.filter((e) => e.localName === 'likertStatement') : children.filter((e) => kid(e, 'loc'))).sort(byTop);
    if (tag === 'likertIntr') eat(...likert);
    const lines = shapes.map(wordsOf).filter(Boolean);
    if (!lines.length) return null;
    if (tag !== 'likertIntr' && !asBefore226 && lines.length > 1) {
      // Midline has these surveys itself: a choice question, and an order.
      eat(...shapes, title);
      const asked = { question, survey: true, feedbackCorrect: 'Thanks, your answer was recorded.', feedbackIncorrect: '' };
      const box = unionBox([intr, title]);
      return tag.startsWith('ranking')
        ? make('sequence', box, { ...asked, items: lines.map((text) => ({ id: uid('s'), text })), ...(tag === 'rankingDropDownIntr' ? { layout: 'dropdown' } : {}) }, 'Ranking survey')
        : make('multipleChoice', box, { ...asked, choices: lines.map((text) => ({ id: uid('c'), text })), correctChoiceIds: [], allowMultiple: tag === 'pickManyIntr', ...(shuffle ? { shuffle } : {}) }, 'Survey question');
    }
    ctx.note(slideName, 'a survey question (no right answer) was kept as a list of its choices');
    eat(...shapes);
    return { ...make('text', locOf(intr), { html: `<ul>${lines.map((l) => `<li>${escText(l)}</li>`).join('')}</ul>`, fontSize: 20, align: 'left' }, 'Survey choices'), layers: [] };
  }
  return null;
}

// Black or white, whichever reads better on a solid #rrggbb fill.
function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const rgb: [number, number, number] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return contrast(rgb, [255, 255, 255]) >= 4.5 || contrast(rgb, [255, 255, 255]) >= contrast(rgb, [0, 0, 0]) ? '#FFFFFF' : '#000000';
}

// A layout's or master's shapes, placed for this slide. Storyline leaves each
// one at the size of the slide it was drawn on (its sldSz) and stretches it
// when it shows: a 720-wide feedback panel is a third wider on a 960-wide
// slide. A group already moved to this slide's size can still hold members at
// the old one, so those are fitted to the group's box.
function shapesFor(list: Element | undefined, w: number, h: number): Element | undefined {
  if (!list) return undefined;
  const out = list.cloneNode(true) as Element;
  const all = kids(out);
  const sizeOf = (e: Element) => { const z = kid(e, 'sldSz'); return { w: num(z, 'w', 0) || w, h: num(z, 'h', 0) || h }; };
  type Edges = { l: number; t: number; r: number; b: number };
  const edges = (e: Element): Edges | null => { const l = kid(e, 'loc'); return l ? { l: num(l, 'l'), t: num(l, 't'), r: num(l, 'r'), b: num(l, 'b') } : null; };
  const place = (e: Element, fx: (x: number) => number, fy: (y: number) => number) => {
    const at = edges(e), loc = kid(e, 'loc');
    if (!at || !loc) return;
    loc.setAttribute('l', String(fx(at.l))); loc.setAttribute('r', String(fx(at.r)));
    loc.setAttribute('t', String(fy(at.t))); loc.setAttribute('b', String(fy(at.b)));
  };
  const visit = (e: Element, fx: (x: number) => number, fy: (y: number) => number) => {
    const members = all.filter((c) => c.getAttribute('parentG') && c.getAttribute('parentG') === e.getAttribute('g'));
    const own = sizeOf(e);
    place(e, fx, fy);
    const box = edges(e);
    const boxes = members.map(edges).filter((x): x is Edges => !!x);
    const stale = members.some((c) => sizeOf(c).w !== own.w || sizeOf(c).h !== own.h);
    if (!stale || !box || !boxes.length) { members.forEach((c) => visit(c, fx, fy)); return; }
    const l = Math.min(...boxes.map((x) => x.l)), r = Math.max(...boxes.map((x) => x.r)), t = Math.min(...boxes.map((x) => x.t)), b = Math.max(...boxes.map((x) => x.b));
    const kx = r > l ? (box.r - box.l) / (r - l) : 1, ky = b > t ? (box.b - box.t) / (b - t) : 1;
    members.forEach((c) => visit(c, (x) => box.l + (x - l) * kx, (y) => box.t + (y - t) * ky));
  };
  const gs = new Set(all.map((e) => e.getAttribute('g')));
  for (const e of all) {
    if (e.getAttribute('parentG') && gs.has(e.getAttribute('parentG'))) continue;
    const z = sizeOf(e), at = edges(e);
    if (e.localName === 'group' && at) {
      // A group (the round check mark) keeps its proportions, about its center.
      const k = Math.min(w / z.w, h / z.h), cx = (at.l + at.r) / 2, cy = (at.t + at.b) / 2;
      visit(e, (x) => (cx * w) / z.w + (x - cx) * k, (y) => (cy * h) / z.h + (y - cy) * k);
    } else visit(e, (x) => (x * w) / z.w, (y) => (y * h) / z.h);
  }
  return out;
}

// The bit of an object's state that says it has a place of its own. Without it
// Storyline draws a placeholder where its layout has it, whatever its <loc>.
const OWN_PLACE = 0x2000;

// What a feedback layer's title, words and button take from the layout, and
// from the feedback master behind it: place, margins and alignment. Written
// onto the layer's own objects, so the rest of the import reads them there.
function fillPlaceholders(list: Element | undefined, layout: Element, master: Element | undefined, w: number, h: number): void {
  const onLayout = kids(shapesFor(kid(layout, 'shapeLst'), w, h));
  const onMaster = kids(kid(master, 'shapeLst'), 'ph');
  for (const sh of kids(list)) {
    const ph = kid(sh, 'ph');
    if (!ph || !['feedbackTextBox', 'feedBackBtn', 'textBox'].includes(sh.localName)) continue;
    const own = onLayout.find((e) => e.getAttribute('g') === ph.getAttribute('g'));
    const loc = kid(sh, 'loc'), at = own && kid(own, 'loc');
    if (loc && at && sh.hasAttribute('state') && !(num(sh, 'state', 0) & OWN_PLACE)) for (const side of ['l', 't', 'r', 'b']) loc.setAttribute(side, at.getAttribute(side) ?? '0');
    if (sh.localName === 'feedBackBtn') continue;
    const base = onMaster.find((e) => kid(e, 'ph')?.getAttribute('type') === ph.getAttribute('type'));
    const from = [own, base].filter((e): e is Element => !!e);
    const unset = (v: string | null) => !v || v === 'not';
    const va = from.map((e) => e.getAttribute('vertAlign')).find((v) => !unset(v));
    if (va && unset(sh.getAttribute('vertAlign'))) sh.setAttribute('vertAlign', va);
    const margin = kid(sh, 'textMargin');
    for (const side of ['l', 't', 'r', 'b']) {
      if (num(margin, side, -1) >= 0) continue;
      const v = from.map((e) => num(kid(e, 'textMargin'), side, -1)).find((x) => x >= 0);
      if (margin && v !== undefined) margin.setAttribute(side, String(v));
    }
    // Words with no alignment of their own are centered on Storyline's stock
    // feedback master, and start at the left on a master with no placeholder.
    const said = (e: Element) => /Justification="(\w+)"/.exec(kid(e, 'text')?.textContent ?? '')?.[1];
    // A slide's own title follows its text style instead.
    if (sh.localName === 'feedbackTextBox' && unset(sh.getAttribute('horzAlign')) && !said(sh)) {
      const just = (own && said(own)) ?? (base ? 'Center' : 'Left');
      sh.setAttribute('horzAlign', just === 'Center' ? 'c' : just === 'Right' ? 'r' : 'l');
    }
  }
}

async function importShapes(
  list: Element | undefined, ctx: Ctx, theme: Theme, slideName: string
): Promise<{ blocks: Block[]; endMs: number; hidden: string[]; popups: Layer[]; popupTriggers: Trigger[]; shapeTriggers: { owner: string; el: Element }[] }> {
  const blocks: Block[] = [];
  const popups: Layer[] = [];
  const popupTriggers: Trigger[] = [];
  const hidden: string[] = [];
  const shapeTriggers: { owner: string; el: Element }[] = [];
  let endMs = 0;

  // Questions that become one native block: work out which shapes they replace.
  const everything = kids(list);
  const natives = new Map<string, NativeQuestion>();
  const replaced = new Set<string>();
  for (const el of everything) {
    if (!isQuestion(el) || el.localName.startsWith('freePick')) continue;
    const n = nativeQuestion(el, everything, ctx, slideName);
    if (!n) continue;
    natives.set(el.getAttribute('g') ?? '', n);
    n.consumed.forEach((x) => replaced.add(x));
    n.layers.forEach((x) => ctx.droppedLayers.add(x));
    ctx.nativeIntr.add(el.getAttribute('g') ?? '');
  }

  for (const shape of everything) {
    const rawTag = shape.localName;
    const selfG = shape.getAttribute('g') ?? '';
    // Shapes a native block stands in for, and anything nested in them.
    if (replaced.has(selfG) || replaced.has(shape.getAttribute('parentG') ?? '')) { ctx.blocksByG.set(selfG, []); continue; }
    const native = natives.get(selfG);
    if (native) {
      if (native.block) { native.block.storyId = modelId(selfG); blocks.push(native.block); }
      ctx.blocksByG.set(selfG, native.block ? [native.block.id] : []);
      continue;
    }
    // Feedback layers use their own tag names for an ordinary text box and button.
    const tag = ({ feedbackTextBox: 'textBox', feedBackBtn: 'btn', rsltBtn: 'btn', aisound: 'sound' } as Record<string, string>)[rawTag] ?? rawTag;
    const g = shape.getAttribute('g') ?? '';
    // Storyline shows typeName in its timeline and keeps an internal name
    // beside it; the one the author sees is the one to keep.
    const name = shape.getAttribute('typeName')?.trim() || shape.getAttribute('name') || undefined;
    // A text entry's built-in trigger (textEntryTrig) names the variable it writes.
    for (const t of [...kids(kid(shape, 'trigLst'), 'trig'), ...kids(kid(shape, 'trigLst'), 'textEntryTrig')]) shapeTriggers.push({ owner: g, el: t });

    // A group is only a wrapper: its children are separate shapes in the same
    // list, already in slide coordinates. A scrolling panel (dragDropPnl) is
    // the same, with its own box as the window its children scroll in.
    if (tag === 'group' || tag === 'dragDropPnl') {
      const children = kids(kid(shape, 'childLst'), 'g').map((c) => c.textContent ?? '');
      ctx.blocksByG.set(g, []);
      (shape as Element & { __children?: string[] }).__children = children;
      continue;
    }

    let box = drawnBoxOf(shape);
    // Storyline can turn any picture or shape into a dial (Convert to Dial).
    // It comes in as a dial that turns that picture or shape.
    const asDial = tag !== 'dial' ? kid(shape, 'dialData') : null;
    const isDial = !!asDial && !!asDial.getAttribute('dialType') && asDial.getAttribute('dialType') !== 'None';

    const rot = Number(shape.getAttribute('rot'));
    let rotation = Number.isFinite(rot) && rot > 0 ? rot : undefined;
    // Sideways text (Text Direction > Rotate 270 / 90) in a plain text box:
    // Midline turns the whole box instead, so swap its sides about the same
    // centre and add the quarter turn.
    const textDir = shape.getAttribute('textDir');
    if (rawTag === 'textBox' && (textDir === 'rot270' || textDir === 'rot90' || textDir === 'vert' || textDir === 'vert270')) {
      const turn = textDir === 'rot270' || textDir === 'vert270' ? 270 : 90;
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      box = { x: Math.round(cx - box.h / 2), y: Math.round(cy - box.w / 2), w: box.h, h: box.w };
      rotation = Number((((rotation ?? 0) + turn) % 360).toFixed(3)) || undefined;
    }
    const { timing, endMs: end } = timingOf(shape);
    endMs = Math.max(endMs, end);
    const alt = kid(shape, 'alt')?.textContent?.split('\n')[0]?.trim();
    const shadow = shadowOf(shape, theme);
    const { bevel, ...effects } = effectsOf(shape, theme);
    if (bevel) ctx.note(slideName, `"${name ?? 'Shape'}" has a bevel, which Midline doesn't draw. It stays in the Storyline file`);
    // Storyline's button set: objects sharing a grpId (its Pick One answers
    // share grpId="Pick One").
    const grpId = shape.getAttribute('grpId')?.trim();
    const common = {
      ...(name ? { name } : {}),
      ...(grpId ? { buttonSet: grpId } : {}),
      ...(shadow ? { shadow } : {}),
      ...effects,
      ...(rotation ? { rotation } : {}),
      ...(timing ? { timing } : {}),
      // Switched off in Storyline's accessibility column.
      ...(!asBefore211 && shape.getAttribute('acc') === 'false' ? { aria: 'exclude' as const } : {})
    };
    const made: Block[] = [];

    if (tag === 'ph' || (tag === 'btnPh' && !ctx.asBefore201)) continue; // an empty placeholder on a layout or master
    if (rawTag === 'freePickOneIntr' || rawTag === 'freePickManyIntr') {
      // The question itself is invisible: it only says which shapes are the
      // choices and which are right. The Submit trigger is built from it.
      const props = kid(shape, 'intrProps');
      ctx.picks.set(g, {
        many: rawTag === 'freePickManyIntr',
        choices: kids(kid(shape, 'choices'), 'intrFreeChoice').map((c) => ({
          g: c.getAttribute('shpG') ?? '', mainG: c.getAttribute('shpMainGrpG') ?? '',
          correct: kid(c, 'scoringData')?.getAttribute('correct') === 'true'
        })),
        correctLayerG: props?.getAttribute('corFbG') ?? '', incorrectLayerG: props?.getAttribute('incFbG') ?? '',
        tryLayerG: props?.getAttribute('tryFbG') ?? '', thanksLayerG: props?.getAttribute('thankFbG') ?? '',
        attempts: attemptsOf(props?.getAttribute('attempts')), shuffle: props?.getAttribute('shuffle') === 'true',
        ...(props?.getAttribute('feedbk') === 'none' ? { noFeedback: true } : {}),
        ...questionPoints(ctx, props)
      });
      ctx.blocksByG.set(g, []);
      continue;
    }
    // A Storyline character is a picture of its pose: the pose image is an
    // ordinary picture in the package (photoConfig names the character and
    // pose), so it comes in as one.
    if (tag === 'pic' || tag === 'svgimage' || tag === 'char') {
      const raw = await mediaDataUrl(ctx, shape.getAttribute('assetG'));
      // "Set Transparent Color": one colour of the picture is see-through.
      const src = raw ? await keyOut(raw, shape.getAttribute('clrKey')) : raw;
      if (src && isDial && asDial) made.push(dialFromData(ctx, slideName, { id: uid('blk'), type: 'image', ...box, ...common, name } as Block, asDial, src, rotation));
      // Storyline stretches a picture to its box; it never letterboxes.
      else if (src) made.push({ id: uid('blk'), type: 'image', ...box, ...common, props: { src, fit: 'fill', alt: alt ?? '', ...(await pictureLook(ctx, slideName, shape, normalFaceOf(shape), theme, src)) } } as Block);
      else if (mediaIsEmf(ctx, shape.getAttribute('assetG'))) {
        // A vector EMF can't be drawn here. A placeholder keeps its place,
        // its states and the triggers that click or watch it.
        ctx.note(slideName, `picture "${name ?? ''}" is a Windows EMF drawing, which browsers can't show; a placeholder marks its position`);
        made.push({ id: uid('blk'), type: 'shape', ...box, ...common, name: `${name ?? 'Picture'} (EMF drawing)`, props: { kind: 'rectangle', fill: '#ffffff', noFill: true, borderColor: '#c2410c', borderWidth: 1, cornerRadius: 4 } } as Block);
      }
      else ctx.note(slideName, `picture "${name ?? ''}" has no media file in the package`);
    } else if (tag === 'video' || tag === 'audio' || tag === 'sound') {
      const src = await mediaDataUrl(ctx, shape.getAttribute('assetG'));
      // A video from a website: Storyline keeps the site's embed code.
      // YouTube and Vimeo play in Midline's video block; any other site
      // comes in as a web object showing that address.
      const embedSrc = tag === 'video' && !src ? iframeSrc(kid(shape, 'embed')?.textContent ?? kid(shape, 'url')?.textContent ?? '') : null;
      if (embedSrc) {
        if (videoEmbed(embedSrc)) made.push({ id: uid('blk'), type: 'video', ...box, ...common, props: { src: embedSrc, controls: shape.getAttribute('showCtrls') !== 'false', autoplay: /[?&]autoplay=1\b/.test(embedSrc), loop: shape.getAttribute('loop') === 'true' || /[?&]loop=1\b/.test(embedSrc) } } as Block);
        else made.push({ id: uid('blk'), type: 'code', ...box, ...common, name: name ?? 'Web video', props: { html: '', css: '', js: '', web: { kind: 'url', url: embedSrc } } } as Block);
      }
      else if (!src) ctx.note(slideName, `${tag} "${name ?? ''}" has no media file in the package`);
      else if (tag === 'video') {
        const vcPath = ctx.mediaByAsset.get(shape.getAttribute('ccG') ?? '');
        const vc = vcPath ? await ctx.zip.file(vcPath)?.async('string') : null;
        const captionsVtt = vc && /-->/.test(vc) ? vc.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') : undefined;
        made.push({ id: uid('blk'), type: 'video', ...box, ...common, props: { src, controls: shape.getAttribute('showCtrls') === 'true', ...videoPlay(shape), loop: shape.getAttribute('loop') === 'true', ...(captionsVtt ? { captionsVtt } : {}) } } as Block);
      }
      else if (tag === 'sound') {
        // Captions travel as a WebVTT file the sound points at.
        const ccPath = ctx.mediaByAsset.get(kid(shape, 'sndProps')?.getAttribute('ccG') ?? '');
        const cc = ccPath ? await ctx.zip.file(ccPath)?.async('string') : null;
        if (cc && /-->/.test(cc)) ctx.captions = cc.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\nNOTE\n(?:.+\n)+/g, '\n');
      }
      if (src && tag !== 'video') made.push({ id: uid('blk'), type: 'audio', x: 20, y: 20, w: 240, h: 44, ...common, props: { src, controls: false, autoplay: true, label: name ?? 'Audio', hideInPlayer: true, ...(ctx.voiceScripts.has(shape.getAttribute('assetG') ?? '') ? { voiceScript: ctx.voiceScripts.get(shape.getAttribute('assetG') ?? ''), spoken: ctx.voiceScripts.get(shape.getAttribute('assetG') ?? '') } : {}) } } as Block);
    } else if (tag === 'radio' || tag === 'checkBox') {
      // A check box or radio button on its own (not part of a quiz
      // question): a button drawn as that control. Its label can sit on the
      // Normal state's shape. A radio with no grpId joins the slide's shared
      // "Radio buttons" set. Their states are checkShapeState / radioShapeState.
      const normal = kids(kid(shape, 'stateLst')).find((s) => /state$/i.test(s.localName) && s.getAttribute('name') === 'Normal');
      const face = kids(kid(normal, 'shapeLst'))[0];
      const text = parseText((kid(shape, 'text') ?? kid(face, 'text'))?.textContent, theme, ctx.fonts);
      const label = kid(shape, 'plain')?.textContent?.trim() || kid(face, 'plain')?.textContent?.trim() || name || (tag === 'radio' ? 'Option' : 'Check box');
      made.push({
        id: uid('blk'), type: 'button', ...box, ...common,
        ...(tag === 'radio' ? { buttonSet: grpId || 'Radio buttons' } : {}),
        props: { label, variant: 'outline', fontSize: text?.fontSize ?? 16, control: tag === 'radio' ? 'radio' : 'checkbox', ...(text?.color ? { textColor: text.color } : {}) }
      } as Block);
    } else if (tag === 'btn') {
      // A styled button draws through its Normal state: the first shape in
      // that state holds the fill, the words (<text> / <plain>) and the look.
      const normal = kids(kid(shape, 'stateLst'), 'state').find((s) => s.getAttribute('name') === 'Normal');
      const face = kids(kid(normal, 'shapeLst'))[0];
      const text = parseText((kid(shape, 'text') ?? kid(face, 'text') ?? kid(normal, 'text'))?.textContent, theme, ctx.fonts);
      let paint = paintOf(face ?? shape, theme);
      // A feedback button with no fill of its own wears the one on the
      // layout button it stands for. Copied layouts repeat that button's g,
      // so it is looked up on the layer's own layout.
      const worn = !paint.fill && rawTag === 'feedBackBtn' ? ctx.layoutButtons.find((b) => b.getAttribute('g') === kid(shape, 'ph')?.getAttribute('g')) ?? ctx.layoutButtons[0] : undefined;
      if (worn) paint = { ...paint, fill: paintOf(normalFaceOf(worn) ?? worn, theme).fill };
      const wornText = worn && paint.fill && /^#/.test(paint.fill) && !text?.color ? readableOn(paint.fill) : undefined;
      // A styled button keeps its words in the rich text only; <plain> is empty.
      const rich = text ? text.html.replace(/<br\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim() : '';
      const label = kid(shape, 'plain')?.textContent?.trim() || kid(face, 'plain')?.textContent?.trim() || rich || name || 'Button';
      made.push({
        id: uid('blk'), type: 'button', ...box, ...common,
        props: {
          label, variant: 'solid', fontSize: text?.fontSize ?? 16,
          ...(paint.fill && paint.fill !== 'transparent' ? { fill: paint.fill } : {}),
          ...(text?.color ? { textColor: text.color } : wornText ? { textColor: wornText } : {}),
          ...buttonLook(face, normal, text, theme)
        }
      } as Block);
    } else if (tag === 'line' || tag === 'arrow') {
      // A line runs from (l, t) to (r, b); either pair can be the larger,
      // which is what gives it a direction.
      const paint = paintOf(shape, theme);
      const loc = kid(shape, 'loc');
      const x1 = num(loc, 'l'), y1 = num(loc, 't'), x2 = num(loc, 'r'), y2 = num(loc, 'b');
      const flat = Math.abs(y2 - y1) < 1, upright = Math.abs(x2 - x1) < 1;
      const lw = paint.borderWidth || 1;
      const lx = Math.round(Math.min(x1, x2)), ly = Math.round(Math.min(y1, y2));
      const w = Math.max(2, Math.round(Math.abs(x2 - x1))), h = Math.max(2, Math.round(Math.abs(y2 - y1)));
      const px = (a: number, b2: number, thin: boolean) => (thin ? 50 : a <= b2 ? 0 : 100);
      const ends = kid(kid(kid(shape, 'bG'), 'lineStyle'), 'arrow');
      const endOf = (el: Element | null | undefined): LineEnd | undefined => {
        const type = ({ triangle: 'triangle', stealth: 'stealth', arrow: 'open', open: 'open', oval: 'oval', diamond: 'diamond' } as Record<string, LineEnd['type']>)[el?.getAttribute('type') ?? ''];
        if (!type) return undefined;
        const n = Number((el?.getAttribute('sz') ?? '').replace('size', ''));
        return { type, size: n >= 7 ? 'lg' : n >= 4 || !n ? 'md' : 'sm' };
      };
      const lineStart = endOf(kid(ends, 'begin')), lineEnd = endOf(kid(ends, 'end'));
      made.push({
        id: uid('blk'), type: 'shape', x: flat ? lx : upright ? lx - 1 : lx, y: flat ? ly - 1 : ly, w, h, ...common,
        props: {
          kind: 'rectangle', fill: 'transparent', borderColor: paint.border ?? '#000000', borderWidth: lw, cornerRadius: 0,
          points: `${px(x1, x2, upright)},${px(y1, y2, flat)} ${px(x2, x1, upright)},${px(y2, y1, flat)}`, isLine: true,
          ...(lineStart ? { lineStart } : {}), ...(lineEnd ? { lineEnd } : {})
        }
      } as Block);
    // A table: Storyline keeps rows of cells, each with its own formatted
    // text and fill. Comes in as Midline's table block, cell by cell.
    } else if (tableOf(shape)) {
      const tb = tableOf(shape)!;
      const cols = kids(kid(tb, 'columns'), 'tableColumn').map((c) => Math.max(1, num(c, 'width', 1)));
      let merged = false;
      let size = 0, pad = 10;
      const edge: { v?: { color: string; width: number } } = {};
      const rows: TableCell[][] = kids(kid(tb, 'rows'), 'tableRow').map((r) => kids(kid(r, 'cells'), 'tableCell').map((c) => {
        if (num(c, 'rowSpan', 1) > 1 || num(c, 'columnSpan', 1) > 1 || c.getAttribute('horizontalMerge') === 'true' || c.getAttribute('verticalMerge') === 'true') merged = true;
        const doc = c.getAttribute('text') ? parseXml(c.getAttribute('text')!) : null;
        const blocks = doc ? Array.from(doc.getElementsByTagName('Block')) : [];
        // Storyline ends every paragraph but the last with a line feed in its
        // last span, so that one is dropped before the paragraphs are joined.
        const text = blocks.map((b) => kids(b, 'Span').map((sp) => sp.getAttribute('Text') ?? '').join('').replace(/\r?\n$/, '')).join('\n').replace(/\s+$/, '');
        const firstSt = blocks.flatMap((b) => kids(b, 'Span')).map((sp) => kid(sp, 'Style')).find(Boolean);
        const just = kid(blocks[0], 'Style')?.getAttribute('Justification');
        if (!size && firstSt) size = num(firstSt, 'FontSize', 0);
        const st = kid(c, 'style');
        const m = kid(st, 'margins'); if (m) pad = num(m, 'l', pad);
        const tbd = kid(st, 'topBorder');
        if (!edge.v && tbd) edge.v = { color: colorOf(kid(tbd, 'themeColor') ?? kid(tbd, 'color'), theme) ?? '#c3ccc5', width: num(tbd, 'weight', 1) };
        const fill = colorOf(kid(kid(st, 'background'), 'fillColor'), theme);
        const color = textColor(firstSt?.getAttribute('ForegroundColor') ?? null, theme);
        return {
          text,
          ...(!asBefore211 && num(c, 'columnSpan', 1) > 1 ? { colSpan: num(c, 'columnSpan', 1) } : {}),
          ...(!asBefore211 && num(c, 'rowSpan', 1) > 1 ? { rowSpan: num(c, 'rowSpan', 1) } : {}),
          ...(firstSt?.getAttribute('FontIsBold') === 'True' ? { bold: true } : {}),
          ...(just === 'Center' ? { align: 'center' as const } : just === 'Right' ? { align: 'right' as const } : {}),
          ...(fill ? { fill } : {}),
          ...(color ? { color } : {})
        };
      }));
      const headerRow = tb.getAttribute('headerRow') === 'true';
      const body = rows[headerRow ? 1 : 0]?.[0];
      made.push({
        id: uid('blk'), type: 'table', ...box, ...common, name: name ?? 'Table',
        props: {
          rows, cols: cols.length ? cols : [1], headerRow, headerCol: tb.getAttribute('firstColumn') === 'true', banded: tb.getAttribute('bandedRows') === 'true',
          fontSize: size ? Math.round(size * PT_TO_PX * fontScale) : 18, cellPad: Math.round(pad * fontScale),
          textColor: body?.color ?? '#1c211d', fill: body?.fill ?? '#ffffff',
          headerFill: (headerRow && rows[0]?.[0]?.fill) || '#1f3a2c', headerText: (headerRow && rows[0]?.[0]?.color) || '#ffffff',
          bandFill: rows[headerRow ? 2 : 1]?.[0]?.fill ?? body?.fill ?? '#f1f5f2',
          borderColor: edge.v?.color ?? '#c3ccc5', borderWidth: edge.v ? Math.round(edge.v.width * fontScale * 10) / 10 : 1
        }
      } as Block);
      if (merged && asBefore211) ctx.note(slideName, `table "${name ?? 'Table'}" has merged cells; they came in as separate cells`);
    // A slider or dial also carries a prstGeom; it is not a drawn shape.
    } else if (tag !== 'slider' && tag !== 'dial' && !tag.startsWith('clkArea') && (tag === 'textBox' || SHAPE_TAGS[tag] || kid(shape, 'prstGeom') || freeformNodes(tag, shape) || tag === 'importedVector')) {
      const paint = ctx.asBefore201 ? paintOf(shape, theme) : drawnPaintOf(shape, theme);
      // Storyline sometimes keeps a shape's words only on its Normal state
      // (a styled answer button, for one). Read them from there when the
      // shape itself is empty.
      const host = textHostOf(shape);
      const said = kid(host, 'text')?.textContent;
      const links = linksOf(host, ctx.slideByG);
      let text = parseText(said, theme, ctx.fonts, links);
      if ([...links.values()].includes(null)) ctx.note(slideName, `a link in the words of "${name ?? 'Text'}" does something other than open a web page, an email or a slide. It shows underlined here and stays as it is in the Storyline file unless those words are edited`);
      // Feedback nobody has edited ("That's right! You selected the correct
      // response.") is kept as bare words, not as a text document.
      if (!text && !ctx.asBefore201 && rawTag === 'feedbackTextBox' && said?.trim() && !said.trim().startsWith('<')) {
        const size = kid(shape, 'ph')?.getAttribute('type') === 'title' ? 24 : 12;
        text = parseText(`<Document><Content><Block><Style FontSize="${size}" Justification="Center" /><Span Text="${escapeHtml(said.trim())}"><Style FontSize="${size}" /></Span></Block></Content></Document>`, theme, ctx.fonts);
      }
      const isBox = tag === 'textBox';
      const free = freeformNodes(tag, shape);
      // A picture imported as vectors arrives as pieces, each an outline in
      // <points> and <types> scaled to its own box.
      const vec = tag === 'importedVector' ? gdiOutline(kids(kid(shape, 'points'), 'point').map((p) => ({ x: num(p, 'x', 0), y: num(p, 'y', 0) })), kid(shape, 'types')?.textContent?.trim() ?? '') : null;
      const geo = free ? { nodes: free.nodes } : vec ?? (ctx.asBefore201 && tag.startsWith('explosion') ? null : specialGeometry(tag, kid(shape, 'prstGeom') ?? null, box));
      const kind = geo?.kind ?? PRSTGEOM_TO_KIND[SHAPE_TAGS[tag] ?? 'rect'] ?? 'rectangle';
      const open = !!free?.open || !!geo?.open;
      const visible = (!open && paint.fill && paint.fill !== 'transparent') || paint.borderWidth > 0 || paint.fillImageG;
      if (!isBox && !SHAPE_TAGS[tag] && !geo) ctx.note(slideName, `shape type "${tag}" imported as a rectangle`);
      if (geo?.note) ctx.note(slideName, geo.note);
      if (paint.fillImageG) {
        const src = await mediaDataUrl(ctx, paint.fillImageG);
        const face = normalFaceOf(shape);
        const look = asBefore202 ? undefined : cleanLook(pictureTone(ctx, slideName, kid(pictureFillOf(face) ?? pictureFillOf(shape), 'pic'), theme));
        if (src) made.push({ id: uid('blk'), type: 'image', ...box, ...common, props: { src, fit: 'cover', alt: alt ?? '', ...(look ? { look } : {}), ...(kind !== 'rectangle' ? { clipKind: kind } : {}) } } as Block);
      } else if (visible || (!text && kids(kid(shape, 'stateLst')).length > 1)) {
        // A shape with nothing to show in its Normal state still has to exist
        // when other states draw it (a marker that appears when selected).
        const radius = tag.startsWith('round') ? Math.round(Math.min(box.w, box.h) * Math.min(0.5, num(kid(kid(shape, 'prstGeom'), 'roundRect'), 'radius', 0.12))) : 0;
        made.push({
          id: uid('blk'), type: 'shape', ...box, ...(geo?.calloutBody ? { h: Math.round(box.h / 0.7) } : {}), ...common,
          props: {
            kind, fill: paint.fill && paint.fill !== 'transparent' ? paint.fill : '#ffffff',
            ...(paint.fill === 'transparent' || !paint.fill || open ? { noFill: true } : {}),
            ...(open ? { openPath: true } : {}),
            borderColor: paint.border ?? 'transparent', borderWidth: paint.borderWidth, cornerRadius: radius,
            ...(geo?.nodes ? { nodes: geo.nodes } : {}), ...(geo?.rings ? { rings: geo.rings } : {}), ...(geo?.tail ? { tail: geo.tail } : {})
          }
        } as Block);
      }
      if (text) {
        const margin = kid(host, 'textMargin');
        const va = host.getAttribute('vertAlign') ?? shape.getAttribute('vertAlign');
        const ha = host.getAttribute('horzAlign') ?? shape.getAttribute('horzAlign');
        const dir = isBox ? null : shape.getAttribute('textDir');
        const words: TextProps = {
            html: text.html, fontSize: text.fontSize,
            align: ha === 'c' ? 'center' : ha === 'r' ? 'right' : text.align,
            valign: va === 'm' ? 'center' : va === 'b' ? 'bottom' : va === 't' ? 'top' : isBox ? 'top' : 'center',
            lineHeight: text.lineHeight ?? 1.2,
            ...(text.color ? { color: text.color } : {}),
            ...(text.font ? { fontFamily: text.font } : {}),
            ...(text.letterSpacing ? { letterSpacing: text.letterSpacing } : {}),
            ...(shape.getAttribute('rtl') === 'true' ? { rtl: true } : {}),
            inset: insetOf(margin)
        };
        // A shape holds its own words. They are a block of their own when
        // there is no shape to hold them (a plain text box, a picture fill),
        // and for a course that was opened before shapes could hold words. A
        // shape turned into a dial takes its words along when it turns.
        const holder = made[made.length - 1];
        if (!ctx.splitWords && !(isDial && asDial && asBefore210) && holder?.type === 'shape' && !open) {
          (holder.props as ShapeProps).text = { ...words, ...(dir === 'rot90' || dir === 'vert' ? { direction: 'rot90' as const } : dir === 'rot270' || dir === 'vert270' ? { direction: 'rot270' as const } : {}) };
        } else made.push({
          // The shape block under the words carries the shadow, and the glow
          // when there is one.
          id: uid('blk'), type: 'text', ...box, w: Math.max(20, box.w), h: Math.max(16, box.h), ...common, shadow: undefined, ...(asBefore213 ? {} : { ...(asBefore214 || made.length ? { glow: undefined } : {}), softEdge: undefined, reflection: undefined }),
          ...(name ? { name: visible ? `${name} text` : name } : {}),
          props: words
        } as Block);
      }
    } else if (tag.startsWith('clkArea')) {
      // A Storyline hotspot: an invisible click area.
      made.push({ id: uid('blk'), type: 'hotspot', ...box, ...common, props: { showHint: false, tooltip: name ?? '' } } as Block);
    } else if (tag === 'linePath' || tag === 'arcPath' || tag === 'shapePath' || tag === 'turnPath' || tag === 'customPath') {
      // A motion path draws nothing: a Move trigger plays it. A line's <loc>
      // is the move (r - l, b - t). An arc's <loc> is a box w long and h deep,
      // turned by rot about its center; it starts at the box's top-left corner
      // and ends at the top-right one (so the move is w along the turned axis).
      // h is signed: it bows h deep to the turned box's down side, and a
      // negative h bows the other way. Storyline's player draws every arc on
      // one shape (ARC_SHAPE), so any depth comes in as an arc.
      const l = kid(shape, 'loc');
      let vector = { x: num(l, 'r', 0) - num(l, 'l', 0), y: num(l, 'b', 0) - num(l, 't', 0) };
      let preset: 'line' | 'arc' | 'circle' | 'curve' | 'freeform' = 'line';
      let depth: number | undefined;
      let points: { x: number; y: number }[] | undefined;
      if (tag === 'turnPath' || tag === 'customPath' || (tag === 'shapePath' && shape.getAttribute('shapeType') !== 'cir')) {
        // Turns, squares, triangles, trapezoids, freeform, scribble and curve
        // paths: see storyPathShapes.ts.
        const kind = shape.getAttribute(tag === 'turnPath' ? 'dir' : tag === 'shapePath' ? 'shapeType' : 'pathType') ?? '';
        const pts = kids(kid(shape, 'pts')).map((p) => ({ x: num(p, 'x', 0), y: num(p, 'y', 0) }));
        const made = storylinePathShape(tag, kind, { l: num(l, 'l', 0), t: num(l, 't', 0), r: num(l, 'r', 0), b: num(l, 'b', 0) }, num(shape, 'rot', 0), pts);
        if (!made) { ctx.note(slideName, `"${name ?? 'an object'}": a ${kind || tag} motion path is not supported and was left out`); continue; }
        preset = made.preset; points = made.points; vector = made.vector;
        if (made.note) ctx.note(slideName, `"${name ?? 'an object'}": ${made.note}`);
      } else if (tag === 'shapePath') {
        // A circle path (shapeType="cir") is an ellipse the size of its <loc>
        // box, its w axis turned rot degrees. As Storyline's player draws it
        // (published course, Dec 2026) the object starts at the top of the
        // ellipse and goes once round clockwise, so the centre is half the
        // height down the turned box from the object.
        const w = Math.abs(num(l, 'r', 0) - num(l, 'l', 0)), h = Math.abs(num(l, 'b', 0) - num(l, 't', 0));
        const rawRot = num(shape, 'rot', 0);
        const rot = (rawRot === -1 ? 0 : rawRot) * Math.PI / 180;
        const c = Math.cos(rot), sn = Math.sin(rot);
        // A point at angle a round the ellipse (0 = the top, clockwise), as an
        // offset from the object.
        const at = (a: number) => {
          const lx = (w / 2) * Math.sin(a), ly = (h / 2) * (1 - Math.cos(a));
          return { x: lx * c - ly * sn, y: lx * sn + ly * c };
        };
        if (Math.abs(w - h) <= Math.max(w, h) * 0.02) {
          // Round: Midline's circle starts at the object, goes clockwise, and
          // its vector is the far side of the circle.
          preset = 'circle'; vector = at(Math.PI);
        } else {
          preset = 'curve';
          points = Array.from({ length: 24 }, (_, i) => at(((i + 1) / 24) * 2 * Math.PI));
          points[points.length - 1] = { x: 0, y: 0 };
          vector = { x: 0, y: 0 };
          ctx.note(slideName, `"${name ?? 'an object'}": an oval motion path was kept as a closed curve through 24 points`);
        }
      } else if (tag === 'arcPath') {
        const w = num(l, 'r', 0) - num(l, 'l', 0), h = num(l, 'b', 0) - num(l, 't', 0);
        const rawRot = num(shape, 'rot', 0);
        const rot = (rawRot === -1 ? 0 : rawRot) * Math.PI / 180;
        vector = { x: w * Math.cos(rot), y: w * Math.sin(rot) };
        preset = 'arc';
        depth = w ? Math.round((h / w) * 100000) / 100000 : 0;
      }
      ctx.motionPaths.set(shape.getAttribute('g') ?? '', {
        preset, vector, ...(depth !== undefined && depth !== ARC_DEPTH ? { depth } : {}), ...(points ? { points } : {}),
        duration: isoSeconds(shape.getAttribute('aniDur'), 0.5),
        ease: gsapEase(shape.getAttribute('easingType'), shape.getAttribute('easingDir')),
        ...(shape.getAttribute('reverse') === 'true' ? { reverse: true } : {}),
        ...(shape.getAttribute('autoReverse') === 'true' ? { autoReverse: true } : {}),
        ...(shape.getAttribute('relativeStart') === 'true' ? { relativeStart: true } : {}),
        ...(shape.getAttribute('orientShape') === 'true' ? { orient: true } : {})
      });
    } else if (tag === 'textEntry') {
      // A standalone text entry field: it writes what the learner types into
      // the variable named by createVarG.
      // The variable its built-in trigger (textEntryTrig) sets is the one it
      // writes; createVarG is the variable Storyline first made for it.
      const own = kid(kid(kids(kid(shape, 'trigLst'), 'textEntryTrig')[0] ?? null, 'data'), 'other')?.getAttribute('varG') ?? '';
      const v = ctx.varByG.get(own) ?? ctx.varByG.get(shape.getAttribute('createVarG') ?? '');
      // The field's own words ("Type your idea here") are its starting
      // prompt; Midline shows them as the placeholder.
      const text = parseText(kid(shape, 'text')?.textContent, theme, ctx.fonts);
      const paint = paintOf(shape, theme);
      made.push({
        id: uid('blk'), type: 'textEntry', ...box, ...common, name: name ?? 'Text entry',
        props: {
          placeholder: kid(shape, 'plain')?.textContent?.trim() ?? '',
          fontSize: text?.fontSize ?? Math.round(Math.max(12, Math.min(28, box.h * 0.35))),
          multiline: shape.getAttribute('multi') === 'true', ...(v ? { variableId: v.id } : {}),
          ...(shape.getAttribute('numeric') === 'true' ? { numeric: true } : {}),
          ...(paint.fill ? { fill: paint.fill } : {}),
          ...(text?.color ? { textColor: text.color } : {}),
          ...(text?.font ? { fontFamily: text.font } : {}),
          borderColor: paint.border ?? 'transparent',
          inset: insetOf(kid(shape, 'textMargin'))
        }
      } as Block);
      ctx.inputs.set(made[made.length - 1].id, made[made.length - 1]);
      if (!v && (own || shape.getAttribute('createVarG'))) ctx.note(slideName, `"${name}": the variable it fills was not found, so it keeps its own`);
    } else if (tag === 'slider' || tag === 'dial') {
      // Sliders and dials come in as Midline's slider block (a dial is its
      // knob form), bound to the variable they write. Field names are from
      // CourseCraft's census: slider > track@start/end and @varG; dial >
      // dialData@increment/@rotation/@varG > values@start/end.
      // The dial's own dialData; each of its states holds a copy of the dial
      // with a blank one, which comes first in the file.
      const data = tag === 'dial' ? (kid(shape, 'dialData') ?? shape.getElementsByTagName('dialData')[0]) : undefined;
      const range = tag === 'dial' ? (data ? kid(data, 'values') : undefined) : kid(shape, 'track');
      const v = ctx.varByG.get((data ?? shape).getAttribute('varG') ?? '');
      const min = num(range ?? null, 'start', 0), max = num(range ?? null, 'end', 10);
      const step = tag === 'dial' ? num(data ?? null, 'increment', 1) : num(kid(shape, 'ticks') ?? null, 'step', 1);
      const start = typeof v?.defaultValue === 'number' ? v.defaultValue : min;
      made.push({
        // A dial's turn says where its pointer starts, not how it is drawn:
        // Midline's dial is always upright and centers its sweep on 12 o'clock.
        id: uid('blk'), type: 'slider', ...box, ...common, ...(tag === 'dial' ? { rotation: undefined } : {}), name: name ?? (tag === 'dial' ? 'Dial' : 'Slider'),
        props: {
          label: '', min, max, step: step > 0 ? step : 1, defaultValue: Math.max(Math.min(min, max), Math.min(Math.max(min, max), start)), showValue: false,
          ...(tag === 'dial' ? { kind: 'dial', sweep: Math.max(30, Math.min(360, num(data ?? null, 'rotation', 270))) } : {}),
          ...(v && v.type === 'number' ? { variableId: v.id } : {})
        }
      } as Block);
      ctx.inputs.set(made[made.length - 1].id, made[made.length - 1]);
      if (!v) ctx.note(slideName, `"${name ?? tag}": the variable it sets was not found, so it writes its own`);
      if (tag === 'dial' && data?.getAttribute('dialType') !== 'BuiltInDial') ctx.note(slideName, `"${name ?? tag}" came in as Midline's dial; its custom artwork was not kept`);
      else {
        // A slider draws just its track and thumb. Its own colors are on the
        // slider itself or, when it has states, on each state's inner slider:
        // the slider's fill and line paint the thumb, its track's bg paints
        // the track (checked in Storyline's published player).
        const sl = made[made.length - 1].props as SliderProps;
        sl.bare = true;
        const { look, thumbImageG, trackImageG, perState, pictures } = sliderLookOf(shape, theme);
        // A picture fill on the slider paints its thumb with that picture;
        // one on its track paints the track, stretched to it.
        const thumbImage = await mediaDataUrl(ctx, thumbImageG);
        const trackImage = await mediaDataUrl(ctx, trackImageG);
        if (look || thumbImage || trackImage) sl.look = { ...(look ?? {}), ...(thumbImage ? { thumbImage } : {}), ...(trackImage ? { trackImage } : {}) };
        const lost = [thumbImageG && !thumbImage ? 'thumb' : '', trackImageG && !trackImage ? 'track' : ''].filter(Boolean);
        if (lost.length) ctx.note(slideName, `"${name ?? 'Slider'}": its ${lost.join(' and ')} picture was not found in the file; it came in with plain colors`);
        // Pictures that only one state has ('' = that state shows its color).
        for (const pic of pictures) {
          const image = pic.g ? await mediaDataUrl(ctx, pic.g) : '';
          if (image === undefined || image === null) { ctx.note(slideName, `"${name ?? 'Slider'}": a picture for one of its states was not found in the file`); continue; }
          const whole = (sl.look = { ...(sl.look ?? {}) });
          if (pic.state === 'hover' || pic.state === 'disabled') whole[pic.state] = { ...whole[pic.state], [pic.part]: image };
          else whole.states = { ...whole.states, [pic.state]: { ...whole.states?.[pic.state], [pic.part]: image } };
        }
        if (perState) ctx.note(slideName, `"${name ?? 'Slider'}": ${asBefore210 ? 'its looks for its own states were not kept; it keeps its normal, hover and disabled looks' : 'a picture used in only one of its states was not kept'}`);
      }
    } else if (tag === 'marker') {
      // A marker: a round icon that opens a label. Comes in as Midline's own
      // marker block, so it plays and edits as a marker.
      const paint = paintOf(shape, theme);
      const icon = await mediaDataUrl(ctx, paint.fillImageG);
      const mp = kid(shape, 'markerProps');
      // The links of the title and the text sit on a shape beside each.
      const linksAt = (tag: string) => { const host = asBefore217 ? undefined : kid(mp, tag); return host && linksOf(host, ctx.slideByG); };
      const title = parseText(kid(mp, 'title')?.textContent, theme, ctx.fonts, linksAt('ttlShp'));
      const desc = parseText(kid(mp, 'desc')?.textContent, theme, ctx.fonts, linksAt('descShp'));
      if (['ttlShp', 'descShp'].some((t) => [...(linksAt(t)?.values() ?? [])].includes(null))) ctx.note(slideName, 'a link in the words of a marker that opens neither a page, an email nor a slide shows as plain text. It stays in the Storyline file unless the marker is edited');
      const links = labelLinks(title?.html, desc?.html);
      const bgEl = kid(mp, 'contentBg');
      // "rb" is to the right and down. A place with no Midline word is automatic.
      const posWord = mp?.getAttribute('pos') ?? 'auto';
      const picto = mp?.getAttribute('picto') ?? '';
      const pos = !asBefore218 && posWord === 'rb' ? 'br' : posWord;
      const lblH = num(mp, 'lblH', 0);
      const props: MarkerProps = {
        title: plainOf(title?.html),
        body: plainOf(desc?.html),
        icon: icon ? 'image' : !asBefore226 ? pictoIcon(picto) : !asBefore218 && /^Information/.test(picto) ? 'info' : 'plus',
        ...(!icon && !asBefore226 && pictoIcon(picto) === 'number' ? { iconNumber: Number(/\d+/.exec(picto)![0]) } : {}),
        ...(icon ? { iconSrc: icon } : {}),
        color: paint.fill ?? theme.colors.accent1,
        // Storyline paints the icon in the object's text color, black without one.
        iconColor: asBefore226 ? (!asBefore218 && colorOf(kid(kid(kid(shape, 'bG'), 'defaultFont'), 'clr'), theme)) || '#ffffff' : colorOf(kid(kid(shape, 'bG'), 'foreClr'), theme) ?? theme.colors.dk1 ?? '#000000',
        openOn: !asBefore218 && mp?.getAttribute('shwHvr') === 'true' ? 'hover' : 'click',
        labelPos: (['tl', 'tr', 'bl', 'br'].includes(pos) ? pos : 'auto') as MarkerLabelPos,
        labelW: Math.max(120, num(mp, 'lblW', 320)),
        ...(lblH > 0 ? { labelH: lblH } : {}),
        labelFill: colorOf(kid(kid(bgEl, 'solidFill'), 'clr'), theme) ?? '#FFFFFF',
        labelBorder: colorOf(kid(kid(bgEl, 'solidLine'), 'clr'), theme) ?? '#333333',
        labelText: (desc ?? title)?.color ?? '#1c211d',
        ...((desc ?? title)?.fontSize ? { fontSize: (desc ?? title)!.fontSize } : {}),
        ...(links.length ? { links } : {})
      };
      made.push({ id: uid('blk'), type: 'marker', ...box, ...common, ...(alt ? { accLabel: alt } : {}), props } as Block);
    } else if (tag === 'threesixtyimage' && !asBefore226) {
      // Storyline's own 360-degree picture: panoG is the whole picture, assetG
      // the flat view its editor shows. Its markers and hotspots become pins.
      const src = await mediaDataUrl(ctx, shape.getAttribute('panoG'));
      if (src) {
        const { pins, jumps, other, hotspots, color, textColor } = panoramaPins(shape, () => uid('pin'));
        ctx.pinJumps.push(...jumps);
        if (hotspots) ctx.note(slideName, 'a hotspot drawn on a 360-degree picture shows as a pin at its center');
        if (other) ctx.note(slideName, 'a trigger or media on a marker of a 360-degree picture did not come in; it stays in the Storyline file');
        const props: PanoramaProps = {
          src, alt: alt ?? '', startView: { yaw: num(shape, 'initialLon') - 90, pitch: num(shape, 'initialLat'), fov: 75 }, pins,
          allowZoom: true, autoRotate: false, showControls: true, pinColor: color ?? theme.colors.accent1, pinText: textColor ?? '#ffffff'
        };
        made.push({ id: uid('blk'), type: 'panorama', ...box, ...common, name: name ?? '360-degree picture', props } as Block);
      }
    } else if (tag === 'web') {
      // A web object: an address, or a folder Storyline packed into the file
      // as a zip (the asset). Comes in as a code block that is a web object.
      const url = kid(shape, 'url')?.textContent?.trim() ?? '';
      let web: CodeProps['web'] | undefined;
      if (/^https?:\/\//i.test(url)) web = { kind: 'url', url };
      else {
        const path = ctx.mediaByAsset.get(shape.getAttribute('assetG') ?? '');
        const bytes = path ? await ctx.zip.file(path)?.async('uint8array') : undefined;
        if (bytes) {
          try {
            const inner = await JSZip.loadAsync(bytes);
            const files: Record<string, string> = {};
            for (const f of Object.values(inner.files)) {
              if (f.dir) continue;
              files[f.name] = `data:${mimeOf(f.name)};base64,${await f.async('base64')}`;
            }
            const segs = url.split(/[\\/]/).filter(Boolean);
            const page = segs.length ? segs[segs.length - 1] : '';
            const entry = page && files[page] ? page : files['index.html'] ? 'index.html' : Object.keys(files).find((f) => /\.html?$/i.test(f)) ?? '';
            if (entry) web = { kind: 'folder', name: segs.length > 1 ? segs[segs.length - 2] : (name ?? 'Web object'), entry, files };
          } catch { /* not a zip: falls through to the note */ }
        }
      }
      if (web) made.push({ id: uid('blk'), type: 'code', ...box, ...common, name: name ?? 'Web object', props: { html: '', css: '', js: '', web } } as Block);
      else {
        ctx.note(slideName, `"${name ?? 'Web object'}": its page was not in the file, so a placeholder marks its position`);
        made.push({ id: uid('blk'), type: 'shape', ...box, ...common, name: `${name ?? tag} (not converted)`, props: { kind: 'rectangle', fill: '#ffffff', noFill: true, borderColor: '#c2410c', borderWidth: 1, cornerRadius: 4 } } as Block);
      }
    } else {
      // Web objects, sliders, dials, quiz widgets: keep a labelled
      // placeholder where the object was, so nothing silently disappears.
      ctx.note(slideName, `"${name ?? tag}" (${tag}) has no equivalent yet; a placeholder marks its position`);
      made.push({
        id: uid('blk'), type: 'shape', ...box, ...common, name: `${name ?? tag} (not converted)`,
        props: { kind: 'rectangle', fill: '#ffffff', noFill: true, borderColor: '#c2410c', borderWidth: 1, cornerRadius: 4 }
      } as Block);
    }

    const styles = stateStylesOf(shape, theme, ctx.fonts);
    const custom = customStatesOf(shape, theme, ctx.fonts);
    // A state whose words are the shape's own color follows that color.
    const ink = !ctx.splitWords && made.length === 1 && made[0].type === 'shape' ? textPropsOf(made[0])?.color : undefined;
    if (ink) for (const st of [...Object.values(styles ?? {}), ...Object.values(custom ?? {})]) if (st?.textColor === ink) delete st.textColor;
    if (styles) made.forEach((b) => { b.stateStyles = styles; });
    // A picture's state with a different picture of its own (a character's
    // pose or face) keeps that picture.
    if (!asBefore202 && made.length === 1 && made[0].type === 'image') {
      const base = made[0].props as ImageProps;
      const own = shape.getAttribute('assetG') ?? pictureFillOf(normalFaceOf(shape) ?? shape)?.getAttribute('assetG');
      for (const st of kids(kid(shape, 'stateLst'), 'state')) {
        const name = (st.getAttribute('name') ?? '').trim();
        const style = custom?.[name] ?? styles?.[name.toLowerCase() as StyledState];
        const faces = kids(kid(st, 'shapeLst'));
        const inner = faces.find((k) => PICTURE_TAGS.has(k.localName));
        const fill = inner ? undefined : pictureFillOf(faces[0]);
        if (!style || !(inner ?? fill)) continue;
        const g = (inner ?? fill)!.getAttribute('assetG');
        const raw = g && g !== own ? await mediaDataUrl(ctx, g) : null;
        const src = raw ? await keyOut(raw, inner?.getAttribute('clrKey') ?? null) : null;
        if (src) style.src = src;
        const look = inner ? (await pictureLook(ctx, slideName, inner, undefined, theme, src ?? base.src)).look : cleanLook(pictureTone(ctx, slideName, kid(fill, 'pic'), theme));
        if (JSON.stringify(look ?? {}) !== JSON.stringify(base.look ?? {})) style.look = look ?? {};
      }
    } else if (custom && shape.tagName === 'pic' && made.length === 1 && made[0].type === 'image') {
      const own = shape.getAttribute('assetG');
      for (const st of kids(kid(shape, 'stateLst'), 'state')) {
        const name = (st.getAttribute('name') ?? '').trim();
        const inner = kids(kid(st, 'shapeLst')).find((k) => k.tagName === 'pic');
        const g = inner?.getAttribute('assetG');
        if (!custom[name] || !g || g === own) continue;
        const src = await mediaDataUrl(ctx, g);
        if (src) custom[name] = { ...custom[name], src };
      }
    }
    if (custom) made.forEach((b) => { b.customStates = custom; });
    // The first block draws the object's outline, so it carries the glow.
    if (!asBefore214 && made.length && ['shape', 'text', 'image', 'button'].includes(made[0].type)) {
      const glows = stateGlowsOf(shape, made[0].glow, theme);
      const lit = (looks: Record<string, StateStyle>) => Object.fromEntries(Object.entries(looks).map(([key, look]) => {
        const glow = glows.get(key.toLowerCase());
        return [key, glow === undefined ? look : { ...look, glow }];
      }));
      if (styles && glows.size) made[0].stateStyles = lit(styles as Record<string, StateStyle>);
      if (custom && glows.size) made[0].customStates = lit(custom);
    }
    const init = shape.getAttribute('initState');
    if (init === 'Hidden') made.forEach((b) => hidden.push(b.id));
    else {
      // Starts in another of its states (Disabled, Selected, or its own).
      const st = stateOf(init);
      if (st && st !== 'normal' && st !== 'hidden' && st !== 'hover' && st !== 'down') made.forEach((b) => { b.initialState = st; });
    }
    // A shape turned into a dial (Convert to Dial): a picture dial drawing
    // that shape and its words, so it turns as in Storyline.
    if (isDial && asDial && tag !== 'pic') {
      const at = made.findIndex((b) => b.type === 'shape');
      const knob = at < 0 ? null : asBefore210 ? shapeKnobImage(made[at], theme) : (made[at].props as ShapeProps).isLine ? null : made[at].props as ShapeProps;
      if (knob) made[at] = dialFromData(ctx, slideName, made[at], asDial, knob, rotation);
      else ctx.note(slideName, `"${name ?? tag}" is a shape turned into a dial in Storyline; it came in as a still shape, without turning`);
    }
    // Its id in the published course: the main piece when it became several.
    if (made[0]) made[0].storyId = modelId(g);
    ctx.blocksByG.set(g, made.map((b) => b.id));
    blocks.push(...made);
  }

  // Storyline groups. A group of plain objects (text, pictures, shapes,
  // buttons, hotspots, and groups of them) comes in as a Midline group: its
  // name, its button set (a group is often a Pick One answer), its alt text,
  // its times and entrance / exit, and its triggers stay on the group, which
  // Save as Storyline writes back as a group. Inner groups first. Any other
  // group stays its objects, and a trigger aimed at it acts on each of them.
  const groupEls = [...kids(list, 'group'), ...kids(list, 'dragDropPnl')];
  const groupByG = new Map(groupEls.map((e) => [e.getAttribute('g') ?? '', e] as const));
  const madeGroups = new Set<string>();
  const GROUPABLE = new Set(['text', 'image', 'shape', 'button', 'hotspot', 'group']);
  const makeGroup = (el: Element): void => {
    const g = el.getAttribute('g') ?? '';
    if (madeGroups.has(g)) return;
    madeGroups.add(g);
    const children = (el as Element & { __children?: string[] }).__children ?? [];
    for (const c of children) { const inner = groupByG.get(c); if (inner) makeGroup(inner); }
    const ids = children.flatMap((c) => ctx.blocksByG.get(c) ?? []);
    const members = ids.map((id) => blocks.find((b) => b.id === id)).filter((b): b is Block => !!b);
    // A scrolling panel keeps its window whatever it holds (Midline's
    // scrolling group can hold any object), even when it is empty.
    const panel = el.localName === 'dragDropPnl';
    const plain = children.some((c) => ctx.dragShapes.has(c)) ? false : panel
      ? members.length === ids.length && new Set(ids).size === ids.length
      : members.length >= 2 && members.length === ids.length && new Set(ids).size === ids.length && members.every((b) => GROUPABLE.has(b.type) && !b.motion);
    if (!plain) { ctx.blocksByG.set(g, ids); return; }
    const box = panel ? drawnBoxOf(el) : null;
    const x = box ? box.x : Math.min(...members.map((b) => b.x)), y = box ? box.y : Math.min(...members.map((b) => b.y));
    const r = box ? box.x + box.w : Math.max(...members.map((b) => b.x + b.w)), bt = box ? box.y + box.h : Math.max(...members.map((b) => b.y + b.h));
    const name = el.getAttribute('typeName')?.trim() || el.getAttribute('name')?.trim() || undefined;
    const grpId = el.getAttribute('grpId')?.trim();
    const alt = kid(el, 'alt')?.textContent?.split('\n')[0]?.trim();
    const { timing, endMs: end } = timingOf(el);
    endMs = Math.max(endMs, end);
    const group = {
      id: uid('blk'), type: 'group', ...(name ? { name } : {}), storyId: modelId(g), x, y, w: r - x, h: bt - y,
      ...(grpId ? { buttonSet: grpId } : {}), ...(alt ? { accLabel: alt } : {}), ...(timing ? { timing } : {}),
      ...(el.getAttribute('acc') === 'false' ? { aria: 'exclude' } : {}),
      props: { blocks: members.map((b) => ({ ...b, x: b.x - x, y: b.y - y })), ...(panel ? { scroll: true } : {}) }
    } as unknown as Block;
    if (!members.length) {
      blocks.push(group);
      ctx.blocksByG.set(g, [group.id]);
      ctx.groupIds.add(group.id);
      return;
    }
    const at = Math.min(...members.map((b) => blocks.indexOf(b)));
    const keep = blocks.filter((b) => !members.includes(b));
    keep.splice(blocks.slice(0, at).filter((b) => !members.includes(b)).length, 0, group);
    blocks.splice(0, blocks.length, ...keep);
    if (el.getAttribute('initState') === 'Hidden') hidden.push(group.id);
    ctx.blocksByG.set(g, [group.id]);
    ctx.groupIds.add(group.id);
  };
  for (const el of groupEls) makeGroup(el);
  return { blocks, endMs, hidden, popups, popupTriggers, shapeTriggers };
}

// A dial made from a picture or shape (Convert to Dial): the picture turns as
// the knob, drawn as placed at its starting value and turning from there.
function dialFromData(ctx: Ctx, slideName: string, from: Block, data: Element, knob: string | ShapeProps, placedRot: number | undefined): Block {
  const range = kid(data, 'values');
  const v = ctx.varByG.get(data.getAttribute('varG') ?? '');
  const min = num(range ?? null, 'start', 0), max = num(range ?? null, 'end', 10);
  const step = num(data, 'increment', 1);
  const sweep = Math.max(30, Math.min(360, num(data, 'rotation', 270)));
  const start = Math.max(Math.min(min, max), Math.min(Math.max(min, max), typeof v?.defaultValue === 'number' ? v.defaultValue : min));
  const at = (sweep >= 360 ? 0 : -sweep / 2) + (max === min ? 0 : ((start - min) / (max - min)) * sweep);
  const knobTurn = Math.round(((((placedRot ?? 0) - at) % 360) + 360) % 360 * 1000) / 1000;
  const b = {
    ...from, type: 'slider', rotation: undefined, name: from.name ?? 'Dial',
    props: { label: '', min, max, step: step > 0 ? step : 1, defaultValue: start, showValue: false, kind: 'dial', sweep, ...(typeof knob === 'string' ? { knobImage: knob } : { knobShape: knob }), ...(knobTurn ? { knobTurn } : {}), ...(v && v.type === 'number' ? { variableId: v.id } : {}) }
  } as Block;
  ctx.inputs.set(b.id, b);
  if (!v) ctx.note(slideName, `"${b.name}": the variable it sets was not found, so it writes its own`);
  return b;
}

// A shape block drawn as a picture (SVG data URL), for a shape turned into a
// dial. Plain fills and outlines only; null when the shape can't be drawn.
function shapeKnobImage(b: Block, theme: Theme): string | null {
  const p = b.props as { kind?: string; fill?: string; noFill?: boolean; borderColor?: string; borderWidth?: number; cornerRadius?: number; nodes?: PathNode[]; rings?: PathNode[][] };
  // Theme colors are drawn as the course theme's color for that slot.
  const hex = (c: string | undefined) => {
    const ref = parseThemeRef(c);
    if (ref) return refHex(ref, { accent: "", colors: theme.colors as ThemeColors });
    return c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : null;
  };
  const fill = p.noFill ? 'none' : hex(p.fill) ?? (p.fill ? null : 'none');
  const stroke = hex(p.borderColor) ?? 'none';
  if (fill === null) return null;
  const sw = stroke === 'none' ? 0 : Math.max(0, Number(p.borderWidth) || 1);
  const paint = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}" vector-effect="non-scaling-stroke"`;
  const kind = String(p.kind ?? 'rectangle');
  let el = '';
  if (p.nodes?.length) el = `<path d="${pathFromRings(p.nodes, p.rings)}" fill-rule="evenodd" ${paint}/>`;
  else if (kind === 'rectangle') el = `<rect x="0" y="0" width="100" height="100" ${paint}/>`;
  else if (kind === 'roundedRectangle') el = `<rect x="0" y="0" width="100" height="100" rx="${(100 * (p.cornerRadius ?? 12)) / Math.max(1, b.w)}" ry="${(100 * (p.cornerRadius ?? 12)) / Math.max(1, b.h)}" ${paint}/>`;
  else if (kind === 'ellipse') el = `<ellipse cx="50" cy="50" rx="50" ry="50" ${paint}/>`;
  else if (SHAPE_POINTS[kind as keyof typeof SHAPE_POINTS]) el = `<polygon points="${SHAPE_POINTS[kind as keyof typeof SHAPE_POINTS]}" ${paint}/>`;
  else if (SHAPE_PATHS[kind as keyof typeof SHAPE_PATHS]) el = `<path d="${SHAPE_PATHS[kind as keyof typeof SHAPE_PATHS]}" ${paint}/>`;
  else return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(b.w)}" height="${Math.round(b.h)}" viewBox="0 0 100 100" preserveAspectRatio="none">${el}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

// ---------- triggers ----------
// The layer a trigger belongs to: its own layer, or the layer holding the
// object it sits on.
function ownLayerId(owner: { kind: 'slide' | 'layer' | 'shape'; g: string }, ownerBlocks: string[], ctx: Ctx): string | undefined {
  if (owner.kind === 'layer') return ctx.layerByG.get(owner.g);
  if (owner.kind !== 'shape' || !ctx.currentSlide || !ownerBlocks.length) return undefined;
  const inside = (blocks: Block[]): boolean => blocks.some((b) => ownerBlocks.includes(b.id) || (b.type === 'group' && inside((b.props as { blocks?: Block[] }).blocks ?? [])));
  return ctx.currentSlide.layers.find((l, i) => i > 0 && inside(l.blocks))?.id;
}

// Storyline writes "not equal to" as noteq and "between" as btw (counted in
// Nathan's files: noteq 10,902, btw 3).
const OPS: Record<string, ConditionOperator> = { eq: 'eq', ne: 'ne', neq: 'ne', noteq: 'ne', lt: 'lt', gt: 'gt', lte: 'lte', gte: 'gte', le: 'lte', ge: 'gte', btw: 'between', eqIgnore: 'eqIgnoreCase', noteqIgnore: 'neIgnoreCase' };

function varValue(v: Variable, other: Element | undefined, strAttr: string, numAttr: string): VariableValue {
  if (v.type === 'boolean') return (other?.getAttribute('boolVal') ?? '').toLowerCase() === 'true';
  if (v.type === 'number') return num(other, numAttr);
  return other?.getAttribute(strAttr) ?? '';
}

// "C:\\Users\\x\\Docs\\Plan.pdf" -> "Plan.pdf"; web addresses stay whole.
function fileNameOf(path: string): string {
  return /^https?:/i.test(path) ? path : path.split(/[\\/]/).pop() ?? path;
}

function describe(data: Element): string {
  const bits = [`${data.getAttribute('action')} on ${data.getAttribute('event')}`];
  const other = kid(data, 'other');
  for (const a of ['open', 'email', 'js']) {
    const v = other?.getAttribute(a);
    // A local path names the author's own folders (often their user name):
    // keep only the file name.
    if (v) bits.push(`${a}: ${a === 'open' ? fileNameOf(v) : v}`);
  }
  return bits.join('; ');
}

function convertTrigger(
  trig: Element, owner: { kind: 'slide' | 'layer' | 'shape'; g: string }, ctx: Ctx, slideName: string, slideEl: Element
): Trigger[] {
  const data = kid(trig, 'data');
  if (!data) return [];
  // Storyline's own placeholder ("fakeTrigger", type="internal": an OnStart
  // jump to the next slide on result slides and others, 11 in the sample
  // files) is not an author's trigger and does not fire in Storyline. Taken
  // as a real one it made the slide skip itself in Midline's player.
  // ("internalEdit" triggers, such as a text entry setting its variable, are
  // real and are kept.)
  if (trig.getAttribute('type') === 'internal') return [];
  const event = data.getAttribute('event') ?? '';
  const action = data.getAttribute('action') ?? '';
  const sub = data.getAttribute('actSubType') ?? '';
  const other = kid(data, 'other');
  const shapeEl = kid(data, 'shape');
  const enabled = data.getAttribute('enabled') !== 'false';
  const ownerBlocks = owner.kind === 'shape' ? ctx.blocksByG.get(owner.g) ?? [] : [];
  const field = ownerBlocks.map((id) => ctx.inputs.get(id)).find((b) => b?.type === 'textEntry');
  const unsupported = (reason: string, before201?: string): Action[] => {
    ctx.note(slideName, `trigger kept as JavaScript: ${reason}`);
    const why = (ctx.asBefore201 && before201) || reason;
    return [{ type: 'executeJs', code: `// Imported from Storyline, not converted: ${describe(data)}\n// ${why}` }];
  };

  // Why a target could not be used. One the author deleted (Storyline leaves
  // such triggers behind, "unassigned") does nothing in Storyline either, which
  // is not the same as one Midline failed to bring in.
  const missing = (g: string | null | undefined, what: string): string => {
    if (!g || g === ZERO_G) return `it names no ${what}, so it does nothing in Storyline either`;
    const here = Array.from(slideEl.getElementsByTagName('*')).find((e) => e.getAttribute('g') === g);
    return here ? `the ${what} it names is on the slide but did not come in (${here.localName})` : `the ${what} it names is not on this slide. Storyline leaves a trigger behind when its ${what} is deleted`;
  };

  // ----- actions
  let actions: Action[] = [];
  let submit: PickQuestion | null = null;
  const targets = (g: string | null | undefined) => (g && g !== ZERO_G ? ctx.blocksByG.get(g) ?? [] : []);
  switch (action) {
    case 'jumpToSlide': {
      const jump = kid(data, 'slide')?.getAttribute('jumpG');
      if (sub === 'next') actions = [{ type: 'nextSlide' }];
      else if (sub === 'prev') actions = [{ type: 'prevSlide' }];
      // A jump to the slide the trigger is on starts it over: Midline's restart.
      else if (jump && ctx.slideByG.has(jump) && ctx.slideByG.get(jump) === ctx.currentSlide?.id) actions = [{ type: 'restartSlide' }];
      else if (jump && ctx.slideByG.has(jump)) actions = [{ type: 'goToSlide', slideId: ctx.slideByG.get(jump)! }];
      else actions = unsupported('the slide it jumps to was not found');
      break;
    }
    case 'jumpToScene': {
      // "Next scene" / "previous scene" carry no target (actSubType next /
      // prev, an empty <scene />). Scenes do not move, so the one before or
      // after this slide's scene is known now.
      const order = ctx.sceneOrder ?? [];
      const here = order.indexOf(ctx.currentSlide?.sceneId ?? '');
      const jump = kid(data, 'scene')?.getAttribute('jumpG') ?? '';
      const id = sub === 'next' ? (here >= 0 ? order[here + 1] : undefined)
        : sub === 'prev' ? (here > 0 ? order[here - 1] : undefined)
        : ctx.sceneByG?.get(jump);
      actions = id ? [{ type: 'goToScene', sceneId: id }]
        : unsupported(sub === 'next' ? 'it jumps to the next scene, and this is the last one' : sub === 'prev' ? 'it jumps to the previous scene, and this is the first one' : 'the scene it jumps to was not found');
      break;
    }
    case 'showSubSlide': case 'hideSubSlide': {
      const lay = kid(data, 'sldLayer');
      const lg = lay?.getAttribute('showG') ?? lay?.getAttribute('hideG') ?? (owner.kind === 'layer' ? owner.g : null);
      // actSubType="me" is "this layer": the layer the trigger sits in. Its
      // hideG can name the slide master's copy of a feedback layer, which is
      // not imported (seen on a client course's quiz slides).
      const own = data.getAttribute('actSubType') === 'me' ? ownLayerId(owner, ownerBlocks, ctx) : undefined;
      const id = (lg ? ctx.layerByG.get(lg) : undefined) ?? own;
      actions = id ? [{ type: action === 'showSubSlide' ? 'showLayer' : 'hideLayer', layerId: id }] : unsupported(missing(lg, 'layer'), 'the layer was not found');
      break;
    }
    case 'adjustVar': {
      const v = ctx.varByG.get(other?.getAttribute('varG') ?? '');
      const op = other?.getAttribute('op') ?? 'ass';
      if (!v) { const nm = ctx.varNameByG?.get(other?.getAttribute('varG') ?? ''); actions = unsupported(nm ? `it changes Storyline's built-in ${nm}` : 'it changes a variable that is no longer in the file (deleted in Storyline)'); }
      // "Set X to the value of variable Y": useVar with Y in var1G.
      else if (op === 'ass' && other?.getAttribute('useVar') === 'true') {
        const from = ctx.varByG.get(other.getAttribute('var1G') ?? '');
        actions = from ? [{ type: 'mathVariable', variableId: v.id, op: 'copy', fromVariableId: from.id }] : unsupported(`it sets ${v.name} from a variable that was not found`);
      }
      // The field's built-in trigger (textEntryTrig, type internalEdit):
      // "set this variable to what was typed". It names the variable the
      // field writes, so the field is bound to it and no trigger is made.
      else if (field && data.parentElement?.localName === 'textEntryTrig') { (field.props as { variableId?: string }).variableId = v.id; actions = []; }
      else if (!asBefore208 && v.type === 'number' && other?.getAttribute('useRandom') === 'true') {
        actions = op === 'ass' ? [{ type: 'mathVariable', variableId: v.id, op: 'random', value: num(other, 'randomMin'), max: num(other, 'randomMax') }] : unsupported(`it changes ${v.name} by a random number`);
      }
      else if (op === 'ass') actions = [{ type: 'setVariable', variableId: v.id, value: varValue(v, other, 'varVal1', 'dblVal') }];
      // Storyline writes Subtract as "minus" (seen in a client course); "sub" kept too.
      // Add, subtract, multiply or divide by another variable: useVar with
      // the other variable in var1G (seen in client game courses).
      else if (v.type === 'number' && ['add', 'sub', 'minus', 'mult', 'div'].includes(op) && other?.getAttribute('useVar') === 'true') {
        const from = ctx.varByG.get(other.getAttribute('var1G') ?? '');
        const mop = op === 'add' ? 'add' : op === 'mult' ? 'multiply' : op === 'div' ? 'divide' : 'subtract';
        actions = from ? [{ type: 'mathVariable', variableId: v.id, op: mop, fromVariableId: from.id }] : unsupported(`it changes ${v.name} by a variable that was not found`);
      }
      else if (v.type === 'number' && (op === 'add' || op === 'sub' || op === 'minus') && other?.getAttribute('useVar') !== 'true') actions = [{ type: 'adjustVariable', variableId: v.id, delta: num(other, 'dblVal') * (op === 'add' ? 1 : -1) }];
      else if (v.type === 'number' && (op === 'mult' || op === 'div') && other?.getAttribute('useVar') !== 'true') actions = [{ type: 'mathVariable', variableId: v.id, op: op === 'mult' ? 'multiply' : 'divide', value: num(other, 'dblVal') }];
      else if (v.type === 'boolean' && (op === 'not' || op === 'tog')) actions = [{ type: 'mathVariable', variableId: v.id, op: 'toggle' }];
      else actions = unsupported(`variable operation "${op}" on ${v.name}`);
      break;
    }
    case 'changeShapeState': {
      const ids = targets(shapeEl?.getAttribute('setStateG'));
      const state = stateOf(shapeEl?.getAttribute('setStateName'));
      if (ids.length && state) actions = ids.map((blockId) => ({ type: 'setState', blockId, state } as Action));
      else if (!shapeEl?.getAttribute('setStateG') && PLAYER_BUTTONS[kid(data, 'frame')?.getAttribute('frameStateG') ?? ''] && state) {
        // No shape named: the trigger sets a player button (Next or Previous).
        actions = [{ type: 'setPlayerButton', button: PLAYER_BUTTONS[kid(data, 'frame')!.getAttribute('frameStateG')!], enabled: state !== 'disabled' && state !== 'hidden', ...(state === 'hidden' ? { hidden: true } : {}) }];
      }
      else if (state && shapeEl?.getAttribute('setStateG')) actions = unsupported('the object whose state it sets was not found');
      else if (state) actions = unsupported('the player button whose state it sets is not one Midline knows');
      else actions = unsupported(`state "${shapeEl?.getAttribute('setStateName')}" is a custom state`);
      break;
    }
    case 'LightboxSlide': {
      const id = ctx.slideByG.get(kid(data, 'slide')?.getAttribute('lightBoxG') ?? '');
      actions = id ? [{ type: 'openLightbox', slideId: id }] : unsupported('the lightbox slide was not found');
      break;
    }
    case 'submitInteraction': {
      const submitG = kid(data, 'interaction')?.getAttribute('submitG') ?? '';
      // A hotspot question made the slide's own question is graded by Submit.
      const hq = ctx.hotspotByIntr.get(submitG);
      if (hq && !hq.onClick) { actions = [{ type: 'submitQuestion' }]; break; }
      if (ctx.ownQuestions.has(submitG)) { actions = [{ type: 'submitQuestion' }]; break; }
      // A question rebuilt as a quiz block checks itself.
      if (ctx.nativeIntr.has(submitG)) { if (owner.kind === 'shape') ctx.deadShapes.add(owner.g); return []; }
      const q = ctx.picks.get(submitG);
      // "Submit interaction" naming no question, or one deleted from the
      // file, does nothing in Storyline either.
      if (!q && (!submitG || submitG === ZERO_G || !data.ownerDocument?.querySelector(`[g="${submitG}"]`))) { ctx.note(slideName, 'a "submit interaction" action that names no question (or a deleted one) was left out: it does nothing in Storyline either'); return []; }
      if (!q) { actions = unsupported('it submits a question type that is not converted yet'); break; }
      // Marked below: the one trigger becomes a "right answer" and a "wrong answer" trigger.
      actions = [{ type: 'executeJs', code: '// submit' }];
      submit = q;
      break;
    }
    case 'CloseLightbox': actions = [{ type: 'closeLightbox' }]; break;
    // "Reset results" starts the quiz over. "Review results" walks the quiz
    // again; the nearest thing here is going back to its first question.
    case 'ResetQuizSL': actions = [{ type: 'resetQuiz' }]; break;
    case 'ReviewQuizSL': actions = [{ type: 'reviewResults' }]; break;
    case 'SubmitQuizSL': actions = [{ type: 'submitResults' }]; break;
    case 'Move': {
      const path = ctx.motionPaths.get(other?.getAttribute('motionPathG') ?? '');
      const moveG = other?.getAttribute('moveG');
      const ids = targets(moveG);
      if (!path || !ids.length || !ctx.currentSlide) { actions = unsupported(path ? missing(moveG, 'object') : missing(other?.getAttribute('motionPathG'), 'motion path'), 'the motion path or the object it moves was not found'); break; }
      // "When the animation completes, move along the same path" on the
      // moving object itself is how Storyline loops a path: it comes in as a
      // looping path, not as a trigger.
      const waitsFor = other?.getAttribute('animationG');
      if (event === 'OnAnimationComplete' && waitsFor && waitsFor === other?.getAttribute('motionPathG') && ownerBlocks.length && ids.every((id) => ownerBlocks.includes(id))) {
        for (const b of slideBlocksDeep(ctx.currentSlide)) {
          if (ids.includes(b.id)) b.motion = { start: 0, trigger: true, ...path, ...b.motion, loop: true };
        }
        return [];
      }
      // The object waits at its start until this trigger plays the path.
      for (const b of slideBlocksDeep(ctx.currentSlide)) {
        if (ids.includes(b.id)) b.motion = { start: 0, trigger: true, ...path, ...(b.motion?.loop ? { loop: true } : {}) };
      }
      actions = ids.map((blockId) => ({ type: 'playMotion', blockId } as Action));
      break;
    }
    case 'CompleteCourse': actions = [{ type: 'completeCourse' }]; break;
    case 'ExitCourse': case 'exitProject': actions = [{ type: 'exitCourse' }]; break;
    // CloseWindow is Storyline's "Close lightbox" (its own English text for
    // the action, in its program files), not an exit.
    case 'closeWindow': case 'CloseWindow': actions = [{ type: 'closeLightbox' }]; break;
    // Set focus: the object is the shape's setFocusShapeGuid.
    case 'SetFocus': case 'setFocus': {
      const ids = targets(kid(data, 'shape')?.getAttribute('setFocusShapeGuid'));
      actions = ids.length ? [{ type: 'setFocus', blockId: ids[0] }] : unsupported('the object it sets focus on was not found');
      break;
    }
    // "Send email to": an address, or a whole mailto: link with a subject and
    // body (both seen in client courses).
    case 'sendEmail': {
      const raw = other?.getAttribute('email')?.trim() ?? '';
      if (!raw) { actions = unsupported('an email action with no address'); break; }
      const [addr, query = ''] = raw.replace(/^mailto:/i, '').split('?');
      const q = new URLSearchParams(query);
      const dec = (x: string | null) => { if (!x) return undefined; try { return decodeURIComponent(x); } catch { return x; } };
      actions = [{ type: 'sendEmail', to: dec(addr) ?? addr, ...(q.get('subject') ? { subject: q.get('subject')! } : {}), ...(q.get('body') ? { body: q.get('body')! } : {}) }];
      break;
    }
    case 'PrintQuizResultsSL': actions = [{ type: 'printResults' }]; break;
    case 'PrintSlide': actions = [{ type: 'printSlide' }]; break;
    // A Storyline placeholder that does nothing.
    case 'noAction': return [];
    case 'Emphasize': {
      const ids = targets(kid(data, 'emphasisAnimationData')?.getAttribute('ShapeGuid'));
      actions = ids.length ? ids.slice(0, 1).map((blockId) => ({ type: 'pulseBlock', blockId, emphasis: 'pulse' } as Action)) : [];
      break;
    }
    case 'jumpToFileUrl': case 'jumpToUrl': {
      const url = other?.getAttribute('open') ?? '';
      // Storyline packs a local file in only when it publishes, so the .story
      // has the path on the author's computer and not the file.
      if (/^https?:/i.test(url)) { actions = [{ type: 'openUrl', url }]; break; }
      if (!url) { actions = unsupported('it opens a file with no path'); break; }
      // The file itself is not in the .story, so the trigger becomes Open
      // file aimed at an empty Resources entry the author fills in.
      const name = fileNameOf(url);
      let id = ctx.fileSlots.get(name);
      if (!id) { id = uid('res'); ctx.fileSlots.set(name, id); ctx.note(slideName, `"${name}" was a file on the author's computer: attach it under Course settings, Resources`); }
      actions = [{ type: 'openFile', resourceId: id }];
      break;
    }
    case 'executeJavaScript': case 'executeJavascript': case 'ExecuteJavascript': {
      const js = other?.getAttribute('js') ?? '';
      // Written again with the web objects it serves.
      if (isBridgeScript(js)) return [];
      // Midline runs Storyline's JavaScript API (GetPlayer, getVar, object
      // and so on) and gives each object its Storyline id, so the script comes
      // in as it is.
      // Midline's own set score (0.2.166) comes back as set score.
      const ms = js.startsWith('// From Midline: set score.') ? /api\.SetScore\((\d+(?:\.\d+)?), 100, 0\)/.exec(js) : null;
      if (ms) { actions = [{ type: 'setScore', score: Number(ms[1]) }]; break; }
      actions = [{ type: 'executeJs', code: ctx.asBefore201 && /\bobject\s*\(/.test(js) ? `// Imported from Storyline. Change the ids in object('...') to the objects' names in Midline.\n${js}` : js }];
      break;
    }
    // Storyline writes these capitalized (PauseTimeline, ResumeTimeline,
    // SeekTimeline in 5,000+ files on this machine); the lower-case forms are
    // kept too. Midline's actions work on the slide's timeline.
    case 'pauseTimeline': case 'PauseTimeline': actions = [{ type: 'pauseTimeline' }]; break;
    case 'SeekTimeline': case 'seekTimeline': {
      // A seek to a cue point stores the cue's time too.
      const seek = kid(data, 'SeekTimeline');
      const secs = Math.max(0, Math.round(num(seek, 'timeSeconds', 0) * 1000) / 1000);
      // A jump to 0 s that also starts playing is Midline's "restart the timeline".
      const plays = seek?.getAttribute('modifyPlaybackState') === 'true' && seek.getAttribute('playbackState') === 'Play';
      actions = [secs === 0 && plays && seek?.getAttribute('useRelativeTime') !== 'true' ? { type: 'restartTimeline' } : { type: 'seekTimeline', seconds: secs }];
      if (seek?.getAttribute('useRelativeTime') === 'true') ctx.note(slideName, 'a "jump to time" by a relative amount came in as a jump to its stored time');
      break;
    }
    case 'playMedia': case 'pauseMedia': case 'stopMedia': {
      // <audio playG> / <video pauseG> / <audio stopG> name the object;
      // actSubType says which element. A Stop media with nothing named
      // (5,458 in Nathan's files) stops every audio and video on the slide.
      const verb = action === 'playMedia' ? 'play' : action === 'pauseMedia' ? 'pause' : 'stop';
      const el = kid(data, sub === 'video' ? 'video' : 'audio');
      const ids = targets(el?.getAttribute(`${verb}G`));
      if (!asBefore216 && ctx.musicG && el?.getAttribute(`${verb}G`) === ctx.musicG) { actions = [{ type: 'backgroundAudio', op: verb }]; break; }
      const type = verb === 'play' ? 'playAudio' : verb === 'pause' ? 'pauseAudio' : 'stopMedia';
      if (ids.length) actions = ids.map((blockId) => ({ type, blockId }) as Action);
      else if (verb === 'stop' && !el?.getAttribute('stopG') && ctx.currentSlide) {
        actions = slideBlocksDeep(ctx.currentSlide).filter((b) => b.type === 'audio' || b.type === 'video').map((b) => ({ type: 'stopMedia', blockId: b.id }) as Action);
        if (!actions.length) return [];
      } else actions = unsupported(missing(el?.getAttribute(`${verb}G`), 'audio or video'), 'the audio or video it plays was not found');
      break;
    }
    case 'resumeTimeline': case 'ResumeTimeline': actions = [{ type: 'resumeTimeline' }]; break;
    default: actions = unsupported(`action "${action}" has no equivalent`);
  }
  if (!actions.length) return [];

  // ----- conditions
  const conditions: Condition[] = [];
  let logic: 'and' | 'or' = 'and';
  for (const c of kids(kid(trig, 'condLst'), 'trigCond')) {
    if (c.getAttribute('andOr') === 'or') logic = 'or';
    const st = kid(c, 'shapeState');
    const stIds = targets(st?.getAttribute('shapeG'));
    const v = ctx.varByG.get(c.getAttribute('varG') ?? '');
    const rawOp = c.getAttribute('op') ?? 'eq';
    const operator = OPS[rawOp] ?? 'eq';
    if (!OPS[rawOp] && !kid(c, 'shapeState')) ctx.note(slideName, `a condition with the comparison "${rawOp}" was read as "equal to"`);
    // dataType="var": compared with another variable (varG2), not a value.
    const otherVar = c.getAttribute('dataType') === 'var' ? ctx.varByG.get(c.getAttribute('varG2') ?? '') : undefined;
    if (stIds.length) {
      conditions.push({ variableId: '', blockId: stIds[0], blockState: stateOf(st?.getAttribute('name')) ?? 'normal', operator: /^(ne|noteq)$/.test(st?.getAttribute('op') ?? '') ? 'ne' : 'eq' });
    } else if (v) {
      const value: VariableValue = v.type === 'boolean' ? (c.getAttribute('boolVal') ?? '').toLowerCase() === 'true' || num(c, 'floatVal1') === 1
        : v.type === 'number' ? num(c, 'floatVal1') : c.getAttribute('strVal1') ?? '';
      if (otherVar) conditions.push({ variableId: v.id, operator, compareVariableId: otherVar.id });
      else {
        if (c.getAttribute('dataType') === 'var') ctx.note(slideName, `a condition comparing ${v.name} with a Storyline built-in variable was read as a comparison with a value`);
        conditions.push({ variableId: v.id, operator, value, ...(operator === 'between' ? { value2: num(c, 'floatVal2') } : {}) });
      }
    } else if (ctx.scoreVars.get(c.getAttribute('varG') ?? '') === 'score') {
      // "Score at least the pass mark", or a score against a number.
      const againstPass = ctx.scoreVars.get(c.getAttribute('varG2') ?? '') === 'pass';
      const quizId = ctx.quizOfVar.get(c.getAttribute('varG') ?? '');
      conditions.push({ variableId: '', score: true, ...(quizId ? { quizId } : {}), operator, value: againstPass ? (quizId ? ctx.quizPass.get(quizId) : undefined) ?? ctx.passScore ?? 80 : num(c, 'floatVal1') });
    } else if (ctx.builtInByG?.has(c.getAttribute('varG') ?? '') && c.getAttribute('dataType') !== 'var') {
      const name = ctx.builtInByG.get(c.getAttribute('varG') ?? '')!;
      const type = builtInDef(name)!.type;
      const value: VariableValue = type === 'boolean' ? (c.getAttribute('boolVal') ?? '').toLowerCase() === 'true' || num(c, 'floatVal1') === 1
        : type === 'number' ? num(c, 'floatVal1') : c.getAttribute('strVal1') ?? '';
      conditions.push({ variableId: '', builtIn: name, operator, value });
    } else {
      const nm = ctx.varNameByG?.get(c.getAttribute('varG') ?? '');
      ctx.note(slideName, nm ? `a trigger condition on Storyline's built-in ${nm} was dropped` : 'a trigger condition on a variable that is no longer in the file (deleted in Storyline) was dropped');
    }
  }

  const base = { conditions, ...(logic === 'or' ? { conditionLogic: 'or' as const } : {}), ...(enabled ? {} : { enabled: false }) };
  const one = (extra: Partial<Trigger>): Trigger => ({ id: uid('trg'), event: 'onClick', ...base, actions, ...extra } as Trigger);
  const perSource = (ev: Trigger['event'], ids: string[]): Trigger[] => ids.map((id) => one({ event: ev, sourceBlockId: id }));

  // ----- events
  const built = ((): Trigger[] => { switch (event) {
    case 'OnClick': {
      // Storyline stores the Previous button as a slide-level click with a
      // "Previous" intent.
      // A slide-level click on one of the player's own buttons names the
      // button by its id in <frame actionG>. Storyline 360 writes "when the
      // user clicks Submit / Previous / Next" this way.
      const playerBtn = owner.kind === 'slide' ? PLAYER_BUTTONS[kid(data, 'frame')?.getAttribute('actionG') ?? ''] : undefined;
      if (owner.kind === 'slide' && (data.getAttribute('NavigationIntent') === 'Previous' || playerBtn === 'back')) {
        return action === 'jumpToSlide' && sub === 'prev' ? [] : [one({ event: 'onBack' })];
      }
      if (playerBtn === 'next') return action === 'jumpToSlide' && sub === 'next' ? [] : [one({ event: 'onNext' })];
      if (playerBtn === 'submit') return [one({ event: 'onSubmit' })];
      const clicked = kids(kid(data, 'clickLst'), 'g').flatMap((c) => targets(c.textContent));
      const ids = ownerBlocks.length ? ownerBlocks : clicked;
      return ids.length ? perSource('onClick', ids) : [];
    }
    case 'OnMouseOver': case 'OnHover': case 'OnMouseHover': return perSource('onHover', ownerBlocks);
    case 'OnDoubleClick': return perSource('onDoubleClick', ownerBlocks);
    case 'OnRightClick': return perSource('onRightClick', ownerBlocks);
    case 'OnLostFocus': case 'OnLoseFocus': return perSource('onLoseFocus', ownerBlocks);
    // "When the user clicks outside" an object: the trigger sits on the slide
    // or layer and names the object in clickLst.
    case 'OnClicksOutSide': {
      const ids = kids(kid(data, 'clickLst'), 'g').flatMap((c) => targets(c.textContent));
      return ids.length ? perSource('onClickOutside', ids) : [];
    }
    case 'OnMediaComplete': return perSource('onMediaEnd', ownerBlocks);
    case 'OnDrop': case 'OnDragOver': {
      // The owner is the dragged object; shape > dropLst names the targets.
      const ev = event === 'OnDrop' ? 'onDropOn' : 'onDragOver';
      const tgs = kids(kid(kid(data, 'shape'), 'dropLst'), 'g').flatMap((g) => targets(g.textContent)).filter((id, i, all) => all.indexOf(id) === i);
      return ownerBlocks.flatMap((src) => tgs.filter((tg) => tg !== src).map((tg) => one({ event: ev, sourceBlockId: src, targetBlockId: tg })));
    }
    case 'OnIntersect': case 'OnIntersectEnd': case 'OnStopIntersect': case 'OnIntersectionEnds': {
      // The owner is the moving object; shape > intersectLst names the other
      // objects for "intersects" and stopIntersectLst for "stops".
      const shape = kid(data, 'shape');
      const list = (name: string) => kids(kid(shape, name), 'g').flatMap((g) => targets(g.textContent)).filter((id, i, all) => all.indexOf(id) === i);
      const starts = event === 'OnIntersect' ? list('intersectLst') : [];
      const stops = list('stopIntersectLst');
      const out = [
        ...ownerBlocks.flatMap((src) => starts.filter((tg) => tg !== src).map((tg) => one({ event: 'onIntersect', sourceBlockId: src, targetBlockId: tg }))),
        ...ownerBlocks.flatMap((src) => stops.filter((tg) => tg !== src).map((tg) => one({ event: 'onIntersectEnd', sourceBlockId: src, targetBlockId: tg })))
      ];
      if (!out.length) ctx.note(slideName, 'an "object intersects" trigger with no other object was dropped');
      return out;
    }
    case 'OnAnimationComplete': return perSource('onAnimationComplete', ownerBlocks.slice(0, 1));
    case 'OnEntersSlide': return perSource('onEntersSlide', ownerBlocks.slice(0, 1));
    case 'OnStart':
      if (owner.kind === 'shape') return perSource('onBlockEnters', ownerBlocks.slice(0, 1));
      if (owner.kind === 'slide') return [one({ event: 'onSlideLoad' })];
      return [one({ event: 'onLayerShown', layerId: ctx.layerByG.get(owner.g) })];
    case 'OnEnd':
      if (owner.kind === 'slide') return [one({ event: 'onTimelineEnd' })];
      if (owner.kind === 'layer' && ctx.layerByG.get(owner.g)) return [one({ event: 'onTimelineEnd', layerId: ctx.layerByG.get(owner.g) })];
      if (owner.kind === 'shape') return perSource('onBlockExits', ownerBlocks.slice(0, 1));
      ctx.note(slideName, 'a "when the timeline ends" trigger on an object was switched off');
      return [one({ event: 'onTimelineEnd', enabled: false })];
    case 'OnStateChange': {
      const watch = kids(kid(shapeEl, 'stateLst'), 'g').flatMap((c) => targets(c.textContent).slice(0, 1));
      const state = stateOf(shapeEl?.getAttribute('stateName'));
      const inc = shapeEl?.getAttribute('stateInclude');
      const mode = inc === 'any' ? 'any' as const : inc === 'none' ? 'none' as const : undefined;
      if (watch.length && state) return [one({ event: 'onStateAll', watchBlockIds: watch, watchState: state, ...(mode ? { watchMode: mode } : {}) })];
      ctx.note(slideName, 'a "when state changes" trigger on a custom state was dropped');
      return [];
    }
    case 'OnSliderMoves': case 'OnDialTurns': {
      // "When the slider moves": the slider writes its variable as it moves,
      // so this is a "variable changes" trigger on that variable.
      const slider = ownerBlocks.map((id) => ctx.inputs.get(id)).find((b) => b?.type === 'slider');
      const vid = (slider?.props as { variableId?: string } | undefined)?.variableId;
      if (!vid) { ctx.note(slideName, 'a "when the slider moves" trigger was switched off: its slider\'s variable was not found'); return [one({ event: 'onSlideLoad', enabled: false })]; }
      return [one({ event: 'onVariableChange', watchVariableId: vid })];
    }
    case 'OnVarChange': case 'OnVariableChange': case 'OnVariableValueChange': {
      const g = other?.getAttribute('varChangeG') ?? other?.getAttribute('varG') ?? '';
      const v = ctx.varByG.get(g);
      if (v) return [one({ event: 'onVariableChange', watchVariableId: v.id })];
      // Without its variable the trigger would watch every variable (a
      // blank watch means "any"), so it comes in switched off.
      const nm = ctx.varNameByG?.get(g);
      ctx.note(slideName, nm ? `a "when ${nm} changes" trigger was switched off: Midline does not track that built-in variable` : 'a "when a variable changes" trigger was switched off: its variable is no longer in the file (deleted in Storyline)');
      return [one({ event: 'onVariableChange', enabled: false })];
    }
    case 'OnKeyPress': {
      const raw = kid(data, 'keyPress')?.getAttribute('keys') ?? '';
      if (!raw || raw === 'None') return [];
      const { key, unknown } = asBefore211 ? { ...plainStoryKey(raw), unknown: false } : fromStoryKey(raw);
      if (unknown) ctx.note(slideName, `a key-press trigger on "${raw}" uses a key Midline has no name for; it is kept for Save as Storyline but does not fire in Midline's player`);
      return [one({ event: 'onKeyPress', key })];
    }
    case 'OnNextButtonClick': case 'OnPrevButtonClick':
      // The player's own Next and Back already do this.
      if (action === 'jumpToSlide' && (sub === 'next' || sub === 'prev')) return [];
      return [one({ event: event === 'OnNextButtonClick' ? 'onNext' : 'onBack' })];
    case 'OnSubmitButtonClick': return [one({ event: 'onSubmit' })];
    case 'OnTimelineEvent': {
      // "When the timeline reaches" a time or cue point: a cue at that time.
      const slide = ctx.currentSlide;
      const at = isoSeconds(other?.getAttribute('time'), -1);
      if (!slide || at < 0) { ctx.note(slideName, 'a "timeline reaches" trigger has no time, so it was switched off'); return [one({ event: 'onSlideLoad', enabled: false })]; }
      const tl = slide.timeline ?? (slide.timeline = { duration: Math.max(1, at + 1), autoAdvance: false });
      tl.cues = tl.cues ?? [];
      let cue = tl.cues.find((c) => Math.abs(c.time - at) < 0.01);
      if (!cue) { cue = { id: uid('cue'), name: `${Math.round(at * 100) / 100} s`, time: at }; tl.cues.push(cue); tl.cues.sort((a, b) => a.time - b.time); }
      return [one({ event: 'onCuePoint', cueId: cue.id })];
    }
    default:
      ctx.note(slideName, `a trigger on "${event}" was switched off: that event has no equivalent`);
      void slideEl;
      return [one({ event: 'onSlideLoad', enabled: false })];
  } })();
  if (!submit) return built;

  // Submit on a pick question. Right means every correct choice is selected
  // and no wrong one is; anything else is wrong. A question with no correct
  // choice is a survey and only says thank you.
  const q: PickQuestion = submit;
  // A choice that is a group came in as a Midline group: the group is the
  // answer, as in Storyline. Otherwise the group's main object stands for it.
  const main = (c: PickQuestion['choices'][number]) => {
    const own = ctx.blocksByG.get(c.g) ?? [];
    if (own.length === 1 && ctx.groupIds.has(own[0])) return own[0];
    return (ctx.blocksByG.get(c.mainG) ?? ctx.blocksByG.get(c.g) ?? [])[0];
  };
  const layer = (g: string) => (g && g !== ZERO_G ? ctx.layerByG.get(g) : undefined);
  const show = (g: string): Action[] => { const id = layer(g); return id ? [{ type: 'showLayer', layerId: id }] : []; };
  const picked = q.choices.map((c) => ({ id: main(c), correct: c.correct })).filter((c) => c.id);
  const out: Trigger[] = [];
  for (const t of built) {
    if (!picked.some((c) => c.correct)) {
      out.push({ ...t, id: uid('trg'), conditions: [], actions: show(q.thanksLayerG).length ? show(q.thanksLayerG) : [{ type: 'nextSlide' }] });
      continue;
    }
    const right: Condition[] = picked.map((c) => ({ variableId: '', blockId: c.id, blockState: 'selected', operator: c.correct ? 'eq' : 'ne' }));
    const wrong: Condition[] = picked.map((c) => ({ variableId: '', blockId: c.id, blockState: 'selected', operator: c.correct ? 'ne' : 'eq' }));
    const no = show(q.incorrectLayerG).length ? show(q.incorrectLayerG) : show(q.tryLayerG);
    // The answer also counts toward the course score.
    // With no feedback layers at all the answer is still graded and the
    // course moves on, which is what Storyline does.
    const none = !show(q.correctLayerG).length && !no.length;
    // A question with a right answer and feedback layers becomes this
    // slide's own freeform question: Midline grades it on Submit, and Save as
    // Storyline writes Storyline's question object back, so the quiz still
    // scores there (plain "mark right/wrong" triggers have no Storyline form).
    // Feedback set to None, or no feedback layers left in the file: the
    // question is graded on Submit and the course moves on (noFeedback).
    const slide = ctx.currentSlide;
    if (slide && (!slide.question || ctx.pickSlides.get(slide.id) === q)) {
      if (!slide.question) {
        const lid = (g: string) => layer(g);
        const quiet = none || !!q.noFeedback;
        slide.question = {
          kind: q.many ? 'pickMany' : 'pickOne',
          choices: picked.map((c) => ({ blockId: c.id!, ...(c.correct ? { correct: true } : {}) })),
          ...(!quiet && lid(q.correctLayerG) ? { correctLayerId: lid(q.correctLayerG) } : {}),
          ...(!quiet && lid(q.incorrectLayerG) ? { incorrectLayerId: lid(q.incorrectLayerG) } : {}),
          ...(!quiet && lid(q.tryLayerG) ? { tryAgainLayerId: lid(q.tryLayerG) } : {}),
          ...(q.attempts !== undefined ? { maxAttempts: q.attempts } : {}),
          ...(quiet ? { noFeedback: true } : {}),
          ...(q.points !== undefined ? { points: q.points } : {}),
        };
        ctx.pickSlides.set(slide.id, q);
      }
      out.push({ ...t, id: uid('trg'), actions: t.actions.map((ac) => (ac.type === 'executeJs' && (ac as { code: string }).code === '// submit' ? { type: 'submitQuestion' } as Action : ac)) });
      continue;
    }
    const yes: Action[] = none ? [{ type: 'nextSlide' }] : show(q.correctLayerG);
    const nope: Action[] = none ? [{ type: 'nextSlide' }] : no;
    out.push({ ...t, id: uid('trg'), conditions: right, conditionLogic: 'and', actions: [{ type: 'markCorrect' }, ...yes] });
    out.push({ ...t, id: uid('trg'), conditions: wrong, conditionLogic: 'or', actions: [{ type: 'markIncorrect' }, ...nope] });
  }
  return out;
}

// Choices in a pick question select like radio buttons or checkboxes. A
// choice is often a group (button, letter badge, text), so a click on any
// part marks every part.
function pickSelectionTriggers(ctx: Ctx): Trigger[] {
  const out: Trigger[] = [];
  for (const q of ctx.picks.values()) {
    const parts = q.choices.map((c) => ctx.blocksByG.get(c.g) ?? []);
    // An answer that is a Midline group selects as one.
    if (parts.every((p) => p.length === 1 && ctx.groupIds.has(p[0]))) continue;
    parts.forEach((mine, i) => {
      const others = parts.flatMap((p, j) => (j === i ? [] : p));
      for (const b of mine) {
        if (q.many) {
          const siblings = mine.filter((x) => x !== b);
          if (!siblings.length) continue;
          out.push({ id: uid('trg'), event: 'onClick', sourceBlockId: b, conditions: [{ variableId: '', blockId: b, blockState: 'selected', operator: 'eq' }], actions: siblings.map((x) => ({ type: 'setState', blockId: x, state: 'selected' } as Action)) });
          out.push({ id: uid('trg'), event: 'onClick', sourceBlockId: b, conditions: [{ variableId: '', blockId: b, blockState: 'selected', operator: 'ne' }], actions: siblings.map((x) => ({ type: 'setState', blockId: x, state: 'normal' } as Action)) });
        } else {
          out.push({ id: uid('trg'), event: 'onClick', sourceBlockId: b, conditions: [], actions: [
            ...mine.map((x) => ({ type: 'setState', blockId: x, state: 'selected' } as Action)),
            ...others.map((x) => ({ type: 'setState', blockId: x, state: 'normal' } as Action))
          ] });
        }
      }
    });
  }
  return out;
}

function backgroundOf(bg: Element | undefined, theme: Theme): SlideBackground | undefined {
  const solid = kid(bg, 'solidFill');
  if (solid) { const c = colorOf(kid(solid, 'clr'), theme); if (c) return { type: 'color', color: c }; }
  const grad = kid(bg, 'gradFill');
  if (grad) {
    const stops = kids(kid(grad, 'stops'), 'stop');
    const from = colorOf(kid(stops[0], 'clr'), theme);
    const to = colorOf(kid(stops[stops.length - 1], 'clr'), theme);
    if (from && to) return { type: 'gradient', from, to, angle: num(grad, 'angle', 90) + 90 };
  }
  return undefined;
}

// A Storyline table's <table> (bandedRows, columns, rows), on a shape whose
// prstGeom is the table renderer.
function tableOf(shape: Element): Element | undefined {
  if (!kid(kid(shape, 'prstGeom'), 'tableShapeRenderer')) return undefined;
  return kids(shape, 'table').find((t) => kid(t, 'rows'));
}

interface StatePicture { state: string; part: 'thumbImage' | 'trackImage'; g: string }
// A slider's thumb and track colors: from the slider itself when it sets
// them, else from its Normal state's inner slider. Says too when a picture
// fill was dropped and when its states have looks of their own.
function sliderLookOf(shape: Element, theme: Theme): { look?: SliderProps['look']; thumbImageG?: string; trackImageG?: string; perState: boolean; pictures: StatePicture[] } {
  const explicit = (bG: Element | null | undefined) => Boolean(bG && (kid(bG, 'solidFill') || kid(bG, 'noFill') || kid(bG, 'gradFill') || kid(bG, 'picFill')));
  const states = kids(kid(shape, 'stateLst'), 'state');
  const innerOf = (st?: Element) => (st ? st.getElementsByTagName('slider')[0] : undefined);
  const named = (n: string) => innerOf(states.find((s) => s.getAttribute('name') === n));
  const normal = named('Normal') ?? innerOf(states[0]);
  const src = explicit(kid(shape, 'bG')) || !normal ? shape : normal;
  let trackImageG: string | undefined;
  let thumbImageG: string | undefined;
  const lookOf = (el: Element): SliderLook => {
    const thumb = paintFrom(kid(el, 'bG'), theme);
    const track = paintFrom(kid(kid(el, 'track'), 'bg'), theme);
    if (thumb.fillImageG && !thumbImageG) thumbImageG = thumb.fillImageG;
    if (track.fillImageG && !trackImageG) trackImageG = track.fillImageG;
    const l: SliderLook = {};
    if (thumb.fill) l.thumb = thumb.fill;
    if (thumb.border) { l.thumbLine = thumb.border; l.thumbLineWidth = thumb.borderWidth; }
    if (track.fill) l.track = track.fill;
    if (track.border) { l.trackLine = track.border; l.trackLineWidth = track.borderWidth; }
    return l;
  };
  const look: NonNullable<SliderProps['look']> = lookOf(src);
  // The pictures that differ from Normal's, state by state, with the color a
  // state shows in place of Normal's picture.
  const pictures: StatePicture[] = [];
  const base = [thumbImageG, trackImageG];
  const picturesOf = (el: Element, state: string, diff: SliderLook) => {
    if (asBefore218) return;
    ([['thumbImage', 'thumb', kid(el, 'bG'), base[0]], ['trackImage', 'track', kid(kid(el, 'track'), 'bg'), base[1]]] as const).forEach(([part, color, bg, normalG]) => {
      const paint = paintFrom(bg, theme);
      if (paint.fillImageG ? paint.fillImageG === normalG : !(normalG && paint.fill)) return;
      if (!paint.fillImageG) diff[color] = paint.fill ?? undefined;
      if (!pictures.some((x) => x.state === state && x.part === part)) pictures.push({ state, part, g: paint.fillImageG ?? '' });
    });
  };
  // Hover and Disabled: only what differs from Normal (colors; the outline
  // widths stay the Normal ones, since the thumb keeps its size).
  if (src !== shape) {
    for (const [st, key] of [['Hover', 'hover'], ['Disabled', 'disabled']] as const) {
      const el = named(st);
      if (!el) continue;
      const l = lookOf(el), diff: SliderLook = {};
      for (const k of ['thumb', 'thumbLine', 'track', 'trackLine'] as const) if (l[k] && l[k] !== look[k]) diff[k] = l[k];
      picturesOf(el, key, diff);
      if (Object.keys(diff).length) look[key] = diff;
    }
  }
  // Its other states the same way (Down, Selected, Visited and the author's
  // own).
  const others: Record<string, SliderLook> = {};
  let perState = false;
  if (src !== shape && !asBefore210) for (const s of states) {
    const key = stateOf(s.getAttribute('name'));
    const el = innerOf(s);
    if (!key || !el || ['normal', 'hidden', 'hover', 'disabled'].includes(key)) continue;
    const pics = [thumbImageG, trackImageG];
    const l = lookOf(el), diff: SliderLook = {};
    if (pics[0] !== thumbImageG || pics[1] !== trackImageG) { [thumbImageG, trackImageG] = pics; perState = asBefore218; }
    for (const k of ['thumb', 'thumbLine', 'track', 'trackLine'] as const) if (l[k] && l[k] !== look[k]) diff[k] = l[k];
    if (!others[key]) picturesOf(el, key, diff);
    if (Object.keys(diff).length && !others[key]) others[key] = diff;
  }
  if (Object.keys(others).length) look.states = others;
  if (asBefore210) perState = src !== shape && states.some((s) => !['Normal', 'Hover', 'Disabled'].includes(s.getAttribute('name') ?? '') && innerOf(s));
  if (!asBefore218) [thumbImageG, trackImageG] = base;
  return { look: Object.keys(look).length ? look : undefined, thumbImageG, trackImageG, perState, pictures };
}

const CLOUD_CALLOUT_D = 'M862.069946,9.601044C1065.610962,9.600998 1234.497803,87.556923 1248.813477,188.116791L1248.813477,188.116791L1238.665283,199.495834C1357.342773,208.74826 1441.165283,274.514771 1425.887939,346.389404 1413.308838,405.569946 1336.383057,452.158661 1238.665771,459.7771L1238.665771,459.7771L1246.481812,466.30307C1225.048462,509.821198 1104.996826,540.730042 970.259705,537.420044L970.259705,537.420044L945.249146,557.74115C905.510864,599.694946 824.824402,611.102295 765.030945,583.220154 731.624084,567.642273 710.337585,542.115906 707.349854,514.049927L707.349854,514.049927L645.871948,511.993164C556.081055,513.183594 474.590332,497.671753 447.265137,474.188141L447.265137,474.188141L296.47934,470.452057C132.738434,470.452087 9.2E-05,405.973999 -3.1E-05,326.436218 -0.000122,263.01004 85.423462,207.050674 210.367157,188.628616L210.367157,188.628616L181.03569,194.707092C162.515533,149.554916 226.756516,106.017967 324.521759,97.464615 381.670074,92.464745 440.529449,100.514374 482.568817,119.079185L482.568817,119.079185L533.40863,99.763786C604.278503,43.670349 728.467712,9.601089 862.069885,9.601044';
let cloudNodesMemo: PathNode[] | null | undefined;
function cloudCalloutNodes(): PathNode[] | null {
  if (cloudNodesMemo !== undefined) return cloudNodesMemo;
  try {
    const sub = parsePathData(CLOUD_CALLOUT_D)[0];
    cloudNodesMemo = sub ? normalizeNodes(sub.nodes, { minX: 0, minY: 0, maxX: 1432, maxY: 602 }) : null;
  } catch { cloudNodesMemo = null; }
  return cloudNodesMemo;
}

function notesOf(sld: Element): string {
  const raw = kid(sld, 'note')?.textContent;
  if (!raw || !raw.trim()) return '';
  const doc = parseXml(raw);
  return Array.from(doc.getElementsByTagName('Block'))
    .map((b) => kids(b, 'Span').map((s) => s.getAttribute('Text') ?? '').join(''))
    .join('\n').trim();
}

// A show/hide toggle Midline saved to Storyline comes back as five triggers
// on the same event, driven by the number variable MidlineToggle: set it to
// 1 (with the toggle's own conditions), to 2 when the object is hidden, hide
// on 1, show on 2, then 0. Folded back into one toggle here, and the helper
// variable is dropped when nothing else uses it.
function collapseMidlineToggles(slides: Slide[], variables: Variable[]): void {
  const tv = variables.find((v) => v.name === 'MidlineToggle');
  if (!tv) return;
  const setsT = (t: Trigger | undefined, n: number) => !!t && t.actions.length === 1 && t.actions[0].type === 'setVariable' && (t.actions[0] as { variableId: string }).variableId === tv.id && Number((t.actions[0] as { value: unknown }).value) === n;
  const isT = (c: Condition, n: number) => c.variableId === tv.id && !c.blockId && (c.operator ?? 'eq') === 'eq' && Number(c.value ?? c.equals) === n;
  const sets = (t: Trigger, state: string) => t.actions.length === 1 && t.actions[0].type === 'setState' && (t.actions[0] as { state: string }).state === state ? (t.actions[0] as { blockId: string }).blockId : undefined;
  let left = false;
  for (const slide of slides) {
    const out: Trigger[] = [];
    const ts = slide.triggers;
    for (let i = 0; i < ts.length; i++) {
      const [a, b, c, d, e] = ts.slice(i, i + 5);
      const same = (t?: Trigger) => !!t && t.event === a.event && t.sourceBlockId === a.sourceBlockId && t.key === a.key && t.layerId === a.layerId && t.watchVariableId === a.watchVariableId;
      const x = c && sets(c, 'hidden');
      if (setsT(a, 1) && [b, c, d, e].every(same) && x && setsT(b, 2) && setsT(e, 0) && (e.conditions?.length ?? 0) === 0
        && b.conditions?.length === 2 && b.conditions.some((k) => isT(k, 1)) && b.conditions.some((k) => k.blockId === x && k.blockState === 'hidden' && (k.operator ?? 'eq') === 'eq')
        && c.conditions?.length === 1 && isT(c.conditions[0], 1) && sets(d, 'normal') === x && d.conditions?.length === 1 && isT(d.conditions[0], 2)) {
        out.push({ ...a, actions: [{ type: 'toggleBlock', blockId: x === a.sourceBlockId ? 'self' : x }] });
        i += 4;
        continue;
      }
      out.push(ts[i]);
    }
    slide.triggers = out;
    if (out.some((t) => t.actions.some((ac) => JSON.stringify(ac).includes(tv.id)) || (t.conditions ?? []).some((k) => k.variableId === tv.id) || t.watchVariableId === tv.id)) left = true;
  }
  if (!left) variables.splice(variables.indexOf(tv), 1);
}

// Text tests Midline saved to Storyline (0.2.157): an Execute JavaScript
// trigger that sets MidlineTestN variables, then the real trigger checking
// MidlineTestN is true. Folded back into the original contains / starts
// with / ends with / empty conditions, and the script and helper variables
// are dropped.
function collapseMidlineTextTests(slides: Slide[], variables: Variable[]): void {
  const byName = (n: string) => variables.find((v) => v.name === n || v.name.replace(/[^A-Za-z0-9_]/g, '_') === n);
  const str = /"(?:[^"\\]|\\.)*"/.source;
  const getv = `low\\(p\\.GetVar\\((${str})\\)\\)`;
  const operand = `(${str}|${getv})`;
  const rules: Array<[RegExp, Condition['operator']]> = [
    [new RegExp(`^${getv}\\.indexOf\\(${operand}\\) !== -1$`), 'contains'],
    [new RegExp(`^${getv}\\.indexOf\\(${operand}\\) === -1$`), 'notContains'],
    [new RegExp(`^${getv}\\.indexOf\\(${operand}\\) === 0$`), 'startsWith'],
    [new RegExp(`^ends\\(${getv}, ${operand}\\)$`), 'endsWith'],
  ];
  const used = new Set<string>();
  for (const slide of slides) {
    const drop = new Set<Trigger>();
    slide.triggers.forEach((t, i) => {
      const code = t.actions.length === 1 && t.actions[0].type === 'executeJs' ? (t.actions[0] as { code: string }).code : '';
      if (!code.startsWith('// From Midline: works out a text test')) return;
      const tests = new Map<string, Condition>();
      for (const m of code.matchAll(/^p\.SetVar\(("MidlineTest\d+"), (.+)\);$/gm)) {
        const name = JSON.parse(m[1]) as string, expr = m[2];
        let cond: Condition | null = null;
        const em = /^(!?)empty\(p\.GetVar\(("(?:[^"\\]|\\.)*")\)\)$/.exec(expr);
        if (em) { const v = byName(JSON.parse(em[2])); if (v) cond = { variableId: v.id, operator: em[1] ? 'notEmpty' : 'isEmpty', value: '' }; }
        for (const [re, op] of rules) {
          const r = re.exec(expr);
          if (!r || cond) continue;
          const v = byName(JSON.parse(r[1]));
          const otherName = r[3];
          const other = otherName ? byName(JSON.parse(otherName)) : undefined;
          if (v && (!otherName || other)) cond = other ? { variableId: v.id, operator: op, compareVariableId: other.id } : { variableId: v.id, operator: op, value: JSON.parse(r[2]) as string };
        }
        if (!cond) return;
        tests.set(name, cond);
      }
      const next = slide.triggers[i + 1];
      const ids = new Map([...tests.keys()].map((n) => [byName(n)?.id ?? '', n]));
      if (!next || !tests.size || ids.has('') || next.event !== t.event || next.sourceBlockId !== t.sourceBlockId || next.key !== t.key) return;
      const conds = next.conditions ?? [];
      if (!conds.some((c) => ids.has(c.variableId))) return;
      next.conditions = conds.map((c) => (ids.has(c.variableId) ? tests.get(ids.get(c.variableId)!)! : c));
      drop.add(t);
      for (const id of ids.keys()) used.add(id);
    });
    if (drop.size) slide.triggers = slide.triggers.filter((t) => !drop.has(t));
  }
  // Drop a helper variable only when nothing is left pointing at it.
  // Slide by slide: a big course with its media is longer than one string can be.
  if (!used.size) return;
  const left = new Set<string>();
  for (const slide of slides) {
    const json = JSON.stringify(slide);
    for (const id of used) if (json.includes(`"${id}"`)) left.add(id);
  }
  for (const id of used) {
    if (left.has(id)) continue;
    const at = variables.findIndex((v) => v.id === id);
    if (at >= 0) variables.splice(at, 1);
  }
}

// <trans dur="PT0.5S"><fade dur="PT1S" type="smooth" /></trans>: the outer
// length is the real one. Fade and morph are the only kinds seen in files.
function readTransition(owner: Element, to: { transition?: string; transitionSeconds?: number }, ctx: Pick<Ctx, 'note'>, slideName: string): void {
  const trans = kid(owner, 'trans');
  const fx = kids(trans)[0];
  if (asBefore203 || !fx || fx.localName === 'none') return;
  if (fx.localName === 'fade' || fx.localName === 'morph') {
    to.transition = fx.localName;
    to.transitionSeconds = isoSeconds(trans!.getAttribute('dur'), 0.5);
  } else ctx.note(slideName, `the "${fx.localName}" transition was not recognized. It stays as it is in the Storyline file`);
}

// How a video starts and sounds. play is "auto", "trig" or "clk" (when
// clicked). vol is 50 in every course seen so far, which is taken as full volume.
function videoPlay(video: Element): Pick<VideoProps, 'autoplay' | 'startOn' | 'muted' | 'volume' | 'pauseOnClick'> {
  const play = video.getAttribute('play') ?? 'auto';
  if (asBefore208) return { autoplay: play !== 'click' };
  const vol = num(video, 'vol', 50);
  return {
    autoplay: play === 'auto',
    ...(play === 'auto' ? {} : { startOn: play === 'trig' ? 'trigger' as const : 'click' as const }),
    muted: video.getAttribute('mute') === 'true' || vol <= 0,
    ...(vol > 0 && vol < 50 ? { volume: Math.round(vol * 2) / 100 } : {}),
    ...(video.getAttribute('pauseOnClick') === 'true' ? { pauseOnClick: true } : {})
  };
}

export async function importStory(file: File | Blob, fileName = 'course.story', seed = Math.random().toString(36).slice(2, 9), opts: { splitWords?: boolean; asBefore201?: boolean; asBefore202?: boolean; asBefore203?: boolean; asBefore205?: boolean; asBefore206?: boolean; asBefore208?: boolean; asBefore210?: boolean; asBefore211?: boolean; asBefore213?: boolean; asBefore214?: boolean; asBefore216?: boolean; asBefore217?: boolean; asBefore218?: boolean; asBefore225?: boolean; asBefore226?: boolean; asBefore227?: boolean; asBefore228?: boolean } = {}): Promise<StoryImportResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  pictureSizes.clear();
  asBefore202 = !!(opts.asBefore201 || opts.asBefore202);
  asBefore203 = asBefore202 || !!opts.asBefore203;
  asBefore205 = asBefore203 || !!opts.asBefore205;
  asBefore206 = asBefore205 || !!opts.asBefore206;
  asBefore208 = asBefore206 || !!opts.asBefore208;
  asBefore210 = asBefore208 || !!opts.asBefore210;
  asBefore211 = asBefore210 || !!opts.asBefore211;
  asBefore213 = asBefore211 || !!opts.asBefore213;
  asBefore214 = asBefore213 || !!opts.asBefore214;
  asBefore216 = asBefore214 || !!opts.asBefore216;
  asBefore217 = asBefore216 || !!opts.asBefore217;
  asBefore218 = asBefore217 || !!opts.asBefore218;
  asBefore225 = asBefore218 || !!opts.asBefore225;
  asBefore226 = asBefore225 || !!opts.asBefore226;
  asBefore227 = asBefore226 || !!opts.asBefore227;
  asBefore228 = asBefore227 || !!opts.asBefore228;
  const { sourceOf, ...result } = await withSeededIds(seed, () => readStory(bytes, fileName, !!opts.splitWords, !!opts.asBefore201));
  // The browser's hashing is off on a page served without https; the course
  // still opens, but Save as Storyline can't find its way back to the file.
  // A .quiz can't be saved over: it is saved as a new Storyline file.
  if (globalThis.crypto?.subtle && !result.quizmaker) result.project.storySource = { hash: await sha256(bytes), fileName, seed, ...(opts.splitWords ? {} : { words: 'inside' as const }), ...(opts.asBefore201 ? {} : { since: opts.asBefore202 ? 201 as const : opts.asBefore203 ? 202 as const : opts.asBefore205 ? 203 as const : opts.asBefore206 ? 205 as const : opts.asBefore208 ? 206 as const : opts.asBefore210 ? 208 as const : opts.asBefore211 ? 210 as const : opts.asBefore213 ? 211 as const : opts.asBefore214 ? 213 as const : opts.asBefore216 ? 214 as const : opts.asBefore217 ? 216 as const : opts.asBefore218 ? 217 as const : opts.asBefore225 ? 218 as const : opts.asBefore226 ? 225 as const : opts.asBefore227 ? 226 as const : opts.asBefore228 ? 227 as const : 228 as const }), ...sourceOf };
  return result;
}

type SourceParts = Omit<StorySource, 'hash' | 'fileName' | 'seed'>;
// splitWords: read a shape with words as a shape and a text block over it, as
// Midline did before 0.2.200, to compare with a course opened back then.
async function readStory(file: Uint8Array, fileName: string, splitWords: boolean, asBefore201: boolean): Promise<StoryImportResult & { sourceOf: SourceParts }> {
  const zip = await JSZip.loadAsync(file);
  let storyText = await readText(zip, 'story/story.xml');
  if (!storyText) throw new Error('This does not look like a Storyline file (story/story.xml is missing).');
  // Quizmaker's files are rearranged into Storyline's form first.
  const quizmaker = isQuizFile(storyText);
  if (quizmaker) storyText = await quizToStory(zip, storyText);
  const story = parseXml(storyText).documentElement;
  const warnings: string[] = [];
  // No course seen so far has a second language in it, so its form is unknown.
  const tongues = [...story.getElementsByTagName('lang')].filter((l) => l.parentElement?.tagName === 'languages').length;
  if (tongues > 1) warnings.push(`This course has ${tongues} languages in Storyline. Midline shows the original one; the others stay in the Storyline file.`);
  if (quizmaker) warnings.push('This is a Quizmaker file. Save as Storyline makes a new .story from it; Midline can\'t save a .quiz.');
  const perSlide = new Map<string, Map<string, number>>();
  const ctx: Ctx = {
    splitWords, asBefore201, zip, warnings, fileSlots: new Map(), fonts: new Set(), mediaByAsset: new Map(), voiceScripts: new Map(), dataUrls: new Map(), motionPaths: new Map(), currentSlide: null,
    pinJumps: [], picks: new Map(), pickSlides: new Map(), inputs: new Map(), slideByG: new Map(), drawn: new Map(), layerByG: new Map(), blocksByG: new Map(), varByG: new Map(), captions: null, nativeIntr: new Set(), ownQuestions: new Map(), layoutButtons: [], dragShapes: new Set(), firstQuestionSlide: null, deadShapes: new Set(), droppedLayers: new Set(), hasResults: false, hotspotQuestions: [], hotspotByIntr: new Map(), resultBlocks: [], groupIds: new Set(), defaultPoints: num(kid(Array.from(story.getElementsByTagName('quizMgr'))[0], 'defaults'), 'points', 10), scoreVars: new Map(), quizOfVar: new Map(), quizPass: new Map(), passScore: null,
    note: (slide, msg) => {
      const m = perSlide.get(slide) ?? new Map<string, number>();
      m.set(msg, (m.get(msg) ?? 0) + 1);
      perSlide.set(slide, m);
    }
  };

  // Slide size
  let width = 960, height = 540;
  for (const sz of Array.from(kid(story, 'propLst')?.getElementsByTagName('sz') ?? [])) {
    if (num(sz, 'w') > 0 && num(sz, 'h') > 0) { width = Math.round(num(sz, 'w')); height = Math.round(num(sz, 'h')); break; }
  }

  // Up to 0.2.225 the width counted, which made type on a 4:3 slide a quarter too small.
  fontScale = asBefore226 ? width / 960 : height / 540;
  blockScale = Math.max(1, Math.min(2.5, Math.round((width / 960) * 4) / 4));

  // Variables: only the author's own. Built-ins (Player., Project. ...) stay behind.
  const variables: Variable[] = [];
  for (const v of kids(kid(story, 'varLst'), 'var')) {
    (ctx.varNameByG ??= new Map()).set(v.getAttribute('g') ?? '', v.getAttribute('name') ?? '');
    if (v.getAttribute('type') === 'builtIn') {
      const name = v.getAttribute('name') ?? '';
      if (builtInDef(name)) (ctx.builtInByG ??= new Map()).set(v.getAttribute('g') ?? '', name);
      continue;
    }
    if (v.getAttribute('type') !== 'user') continue;
    const dt = v.getAttribute('dataType');
    const raw = v.getAttribute('val') ?? '';
    const type: Variable['type'] = dt === 'bool' ? 'boolean' : dt === 'num' ? 'number' : 'string';
    const variable: Variable = {
      id: uid('var'), name: v.getAttribute('name') ?? 'variable', type,
      defaultValue: type === 'boolean' ? raw.toLowerCase() === 'true' : type === 'number' ? Number(raw) || 0 : raw,
      ...(!asBefore208 && type === 'number' && v.getAttribute('isRandom') === 'true' ? { random: { min: num(v, 'randomMin'), max: num(v, 'randomMax') } } : {})
    };
    variables.push(variable);
    ctx.varByG.set(v.getAttribute('g') ?? '', variable);
  }

  // Quizzes: which built-in variables hold the score and the pass mark.
  // A file with one untimed quiz is a course with one score, as before.
  // Several quizzes, or a time limit, come in as quizzes of their own.
  const quizEls = Array.from(story.getElementsByTagName('quiz'));
  const quizzesIn = quizEls.length > 1 || quizEls.some((q) => q.getAttribute('timed') === 'true')
    ? quizEls.map((el, i) => ({ el, id: uid('quiz'), name: el.getAttribute('name') || `Quiz${i + 1}` })) : [];
  keepQuizRefs = new Set(quizEls.length > 1 ? quizzesIn.map((q) => quizRefName({ id: '', name: q.name, slideIds: [] })) : []);
  for (const quiz of quizEls) {
    const mine = quizEls.length > 1 ? quizzesIn.find((q) => q.el === quiz) : undefined;
    for (const a of ['scorePct', 'scorePoints']) { ctx.scoreVars.set(quiz.getAttribute(a) ?? '', 'score'); if (mine) ctx.quizOfVar.set(quiz.getAttribute(a) ?? '', mine.id); }
    for (const a of ['passPct', 'passPoints']) ctx.scoreVars.set(quiz.getAttribute(a) ?? '', 'pass');
    if (mine && quiz.hasAttribute('passScore')) ctx.quizPass.set(mine.id, num(quiz, 'passScore', 80));
    if (ctx.passScore === null && quiz.hasAttribute('passScore')) ctx.passScore = num(quiz, 'passScore', 80);
  }
  // Storyline cuts the score percent to two decimals unless "round score up"
  // is on (read from its player, Dec 2026). Midline rounds unless told not to.
  const exactScore = quizEls.length > 0 && quizEls[0].getAttribute('roundUpScorePercent') === 'false';
  const points = num(kid(Array.from(story.getElementsByTagName('quizMgr'))[0], 'defaults'), 'points', 10);

  // Media: checksum -> file, then asset id -> checksum. Older Storyline
  // builds write md5Checksum/stream (MD5); newer builds write
  // checksum/stream (SHA-256), so both are indexed. A few entries carry no
  // hash at all; those fall back to the one media file of the same size.
  // (SHA-256 and the size fallback per CourseCraft's format notes,
  // github.com/ad1-kamath/coursecraft docs/formats/story/package.md.)
  const byHash = new Map<string, string>();
  const bySize = new Map<number, string[]>();
  for (const path of Object.keys(zip.files)) {
    if (!/^story\/media\/[^/]+\.(png|jpe?g|gif|svg|webp|bmp|emf|mp3|m4a|wav|ogg|mp4|mpeg|webm|mov|vtt|bin|pdf)$/i.test(path)) continue;
    const bytes = await zip.file(path)!.async('uint8array');
    byHash.set(md5(bytes), path);
    byHash.set(await sha256(bytes), path);
    bySize.set(bytes.length, [...(bySize.get(bytes.length) ?? []), path]);
  }
  const mediaEls = ['media', 'svgasset', 'audio', 'video'].flatMap((tag) => Array.from(story.getElementsByTagName(tag)));
  for (const m of mediaEls) {
    const g = m.getAttribute('g');
    if (!g) continue;
    const script = kid(m, 'aiAudioTts')?.getAttribute('text')?.trim();
    if (script) ctx.voiceScripts.set(g, script);
    const hash = (kid(kid(m, 'md5Checksum'), 'stream') ?? kid(kid(m, 'checksum'), 'stream'))?.textContent?.trim().toLowerCase();
    if (hash && byHash.has(hash)) { ctx.mediaByAsset.set(g, byHash.get(hash)!); continue; }
    const same = bySize.get(num(m, 'bytes', -1));
    if (same?.length === 1) ctx.mediaByAsset.set(g, same[0]);
  }

  const background = asBefore208 ? undefined : await readBackground(story, (g) => mediaDataUrl(ctx, g),
    (g) => (mediaEls.find((m) => m.getAttribute('g') === g)?.getAttribute('displayName') ?? '').replace(/\.[^.]+$/, ''), (msg) => warnings.push(msg));
  if (background) ctx.musicG = story.getElementsByTagName('bgPlaylist')[0]?.getAttribute('g') ?? undefined;

  // Slide order: scenes in story.xml hold relationship ids; the rels file maps them to parts.
  const relsText = await readText(zip, 'story/_rels/story.xml.rels');
  const relTarget = new Map<string, string>();
  if (relsText) {
    for (const r of Array.from(parseXml(relsText).getElementsByTagName('Relationship'))) {
      relTarget.set(r.getAttribute('Id') ?? '', (r.getAttribute('Target') ?? '').replace(/^\//, ''));
    }
  }
  let ordered: { path: string; scene: string; sceneG: string; draw?: DrawSlide; again?: DrawSlide }[] = [];
  for (const scene of kids(kid(story, 'sceneLst'), 'scene')) {
    for (const id of kids(kid(scene, 'sldIdLst'), 'sldId')) {
      const path = relTarget.get(id.textContent ?? '');
      if (path && zip.file(path)) ordered.push({ path, scene: scene.getAttribute('name') ?? '', sceneG: scene.getAttribute('g') ?? scene.getAttribute('name') ?? '' });
    }
  }
  // Question banks: the questions of a bank stand where its draw slide is.
  const bankEls = asBefore205 ? [] : kids(kid(kid(story, 'quizMgr'), 'bankLst'), 'scene').map((el) => ({ el, g: el.getAttribute('g') ?? '', name: el.getAttribute('name') || el.getAttribute('desc') || 'Question bank', paths: kids(kid(el, 'sldIdLst'), 'sldId').map((x) => relTarget.get((x.textContent ?? '').trim()) ?? '').filter((p) => p && zip.file(p)) }));
  if (!asBefore205) {
    const used = new Map<string, string[]>(); // bank -> its questions here, in its order
    const out: typeof ordered = [];
    // What every draw from a bank can give: a question only a later draw shows
    // stands with the others, where the first draw is.
    const pools = new Map<string, Set<string>>();
    if (!asBefore217) for (const o of ordered) {
      const text = await readText(zip, o.path);
      if (!text || !/<bankSld[\s>]/.test(text.slice(0, 1000))) continue;
      const draw = readDraw(parseXml(text).documentElement);
      const all: string[] = [];
      for (const p of bankEls.find((b) => b.g === draw.bankG)?.paths ?? []) all.push(/<sld [^>]*?\bg="([^"]+)"/.exec((await readText(zip, p)) ?? '')?.[1] ?? '');
      pools.set(draw.bankG, new Set([...(pools.get(draw.bankG) ?? []), ...drawPool(draw, all)]));
    }
    for (const o of ordered) {
      const text = await readText(zip, o.path);
      if (!text || !/<bankSld[\s>]/.test(text.slice(0, 1000))) { out.push(o); continue; }
      const draw = readDraw(parseXml(text).documentElement);
      const bank = bankEls.find((b) => b.g === draw.bankG);
      if (!bank?.paths.length) { warnings.push(`"${draw.name}" draws from a question bank with no questions, so it was left out; it stays in the Storyline file.`); continue; }
      if (used.has(bank.g)) {
        if (asBefore217) warnings.push(`The question bank "${bank.name}" is drawn from more than once. Midline shows the first draw; "${draw.name}" stays in the Storyline file.`);
        else if (!drawPool(draw, used.get(bank.g)!).length) warnings.push(`"${draw.name}" never shows a question, so it was left out; it stays in the Storyline file.`);
        else out.push({ ...o, again: draw });
        continue;
      }
      const at = new Map<string, string>();
      for (const p of bank.paths) at.set(/<sld [^>]*?\bg="([^"]+)"/.exec((await readText(zip, p)) ?? '')?.[1] ?? '', p);
      const pool = asBefore217 ? drawPool(draw, [...at.keys()]) : [...at.keys()].filter((g) => pools.get(bank.g)!.has(g));
      used.set(bank.g, pool);
      const out1 = at.size - pool.length;
      if (out1) warnings.push(`${out1} question${out1 === 1 ? '' : 's'} in the bank "${bank.name}" never show${out1 === 1 ? 's' : ''}, so ${out1 === 1 ? 'it was' : 'they were'} left out; ${out1 === 1 ? 'it stays' : 'they stay'} in the Storyline file.`);
      if (asBefore218 && draw.linked.size) warnings.push(`In the bank "${bank.name}" some questions are locked to the one above. Midline mixes them freely; the lock stays in the Storyline file.`);
      for (const g of pool) out.push({ path: at.get(g)!, scene: o.scene, sceneG: o.sceneG, draw });
    }
    for (const b of bankEls) if (b.paths.length && !used.has(b.g)) warnings.push(`The question bank "${b.name}" is not used on any slide, so its ${b.paths.length} question${b.paths.length === 1 ? '' : 's'} did not come in; ${b.paths.length === 1 ? 'it stays' : 'they stay'} in the Storyline file.`);
    ordered = out;
  }
  if (!ordered.length) throw new Error('No slides found in this Storyline file.');

  // Layouts and masters. A slide names its layout by the layout's
  // "internalG"; each master lists its layouts in its rels file. Masters carry
  // the theme colours and fonts, and both can carry artwork (logos, footers)
  // and a background that slides inherit.
  interface Master { el: Element; theme: Theme }
  const layouts = new Map<string, { el: Element; master: Master | null }>();
  // A copy: refColors / refFonts are set on it below.
  const DEFAULT_COPY: Theme = { ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors } };
  let theme = DEFAULT_COPY;
  for (const path of Object.keys(zip.files).filter((p) => /^story\/slideMasters\/[^/]+\.xml$/.test(p)).sort()) {
    const t = await readText(zip, path);
    if (!t) continue;
    const doc = parseXml(t);
    const master: Master = { el: doc.documentElement, theme: readTheme(doc, asBefore201) };
    if (theme === DEFAULT_COPY && t.includes('<clrLst')) theme = master.theme;
    const rels = await readText(zip, path.replace(/([^/]+)$/, '_rels/$1.rels'));
    if (!rels) continue;
    for (const r of Array.from(parseXml(rels).getElementsByTagName('Relationship'))) {
      const lt = await readText(zip, r.getAttribute('Target') ?? '');
      if (!lt) continue;
      const lel = parseXml(lt).documentElement;
      const key = lel.getAttribute('internalG') ?? lel.getAttribute('g') ?? '';
      layouts.set(key, { el: lel, master });
      layouts.set(lel.getAttribute('g') ?? key, { el: lel, master });
    }
  }

  // Pass 1: parse every slide and reserve ids, so triggers can point anywhere.
  const parsed: { el: Element; slide: Slide; scene: string; sceneG: string }[] = [];
  // Further draws from a bank, each a slide that only stands for its questions.
  const agains: { d: DrawSlide; slide: Slide; scene: string; sceneG: string }[] = [];
  const inOrder: { slide: Slide; scene: string; sceneG: string }[] = [];
  const drawSlides = new Map<DrawSlide, { id: string; g: string }[]>();
  for (const { path, scene, sceneG, draw, again } of ordered) {
    if (again) {
      const slide: Slide = { id: uid('sld'), name: again.name, width, height, layers: [createLayer('Base layer', true)], triggers: [] };
      ctx.slideByG.set(again.g, slide.id);
      ctx.drawn.set(again.g, [slide.id]);
      agains.push({ d: again, slide, scene, sceneG });
      inOrder.push({ slide, scene, sceneG });
      continue;
    }
    const text = await readText(zip, path);
    if (!text) continue;
    const el = parseXml(text).documentElement;
    const slide: Slide = { id: uid('sld'), name: el.getAttribute('name') || 'Untitled slide', width, height, layers: [], triggers: [] };
    ctx.slideByG.set(el.getAttribute('g') ?? '', slide.id);
    parsed.push({ el, slide, scene, sceneG });
    inOrder.push({ slide, scene, sceneG });
    if (draw) {
      drawSlides.set(draw, [...(drawSlides.get(draw) ?? []), { id: slide.id, g: el.getAttribute('g') ?? '' }]);
      // A jump to the draw lands on its first question (engine/runtime.ts
      // turns that into the first one this learner gets).
      if (!ctx.slideByG.has(draw.g)) ctx.slideByG.set(draw.g, slide.id);
      ctx.drawn.set(draw.g, drawSlides.get(draw)!.map((x) => x.id));
    }
  }

  const bankName = (d: DrawSlide) => bankEls.find((b) => b.g === d.bankG)!.name;
  const banks = [...drawSlides].map(([d, members]) => ({ d, bank: bankOf(d, bankName(d), members, uid, asBefore217 ? undefined : drawPool(d, members.map((m) => m.g)), !asBefore218) }));
  for (const { d, slide } of agains) {
    const first = banks.find((b) => b.d.bankG === d.bankG)!;
    const members = drawSlides.get(first.d)!;
    const { id: _id, name: _name, slideIds: _all, ...rest } = bankOf(d, '', members, uid, drawPool(d, members.map((m) => m.g)));
    slide.drawAgain = { bankId: first.bank.id, ...rest };
  }

  // The course theme: the one on the master most slides use. Masters that
  // share its colors (or fonts) keep theme references; others are written
  // out as fixed values.
  {
    const uses = new Map<Theme, number>();
    for (const { el } of parsed) {
      const t = layouts.get(el.getAttribute('layoutG') ?? '')?.master?.theme;
      if (t) uses.set(t, (uses.get(t) ?? 0) + 1);
    }
    const best = [...uses.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best) theme = best;
    const sameColors = (t: Theme) => THEME_SLOTS.every((k) => (t.colors[k] ?? '').toUpperCase() === (theme.colors[k] ?? '').toUpperCase());
    const all = new Set<Theme>([theme, ...[...layouts.values()].map((l) => l.master?.theme).filter((t): t is Theme => !!t)]);
    for (const t of all) {
      t.refColors = sameColors(t);
      t.refFonts = t.major === theme.major && t.minor === theme.minor;
    }
    ctx.fonts.add(theme.major); ctx.fonts.add(theme.minor);
    for (const f of [theme.major, theme.minor]) { const sub = substituteFont(f); if (sub) ctx.fonts.add(sub); }
  }

  // Scenes: kept when the file has more than one (a single scene is just
  // Storyline's default container). Made before triggers so Jump to scene
  // can name them.
  const scenes: { id: string; name: string }[] = [];
  ctx.sceneByG = new Map();
  for (const { slide, scene, sceneG } of inOrder) {
    if (!ctx.sceneByG.has(sceneG)) { const id = uid('scene'); ctx.sceneByG.set(sceneG, id); scenes.push({ id, name: scene || `Scene ${scenes.length + 1}` }); }
    slide.sceneId = ctx.sceneByG.get(sceneG);
  }
  ctx.sceneOrder = scenes.map((x) => x.id);

  const maps: StoryMaps = { blocks: new Map(), layers: new Map(), triggers: new Map(), paths: new Map(), inherited: new Set(), tints: new Set() };
  const varG = new Map(variables.map((v) => [v.id, [...ctx.varByG].find(([, x]) => x === v)?.[0] ?? '']));
  const sourceScenes: SourceParts['scenes'] = [...ctx.sceneByG].map(([g, id]) => ({ id, g, name: scenes.find((x) => x.id === id)?.name ?? '' }));

  const seenPicks = new Set<string>();
  // Pass 2: shapes and layers.
  const pending: { slide: Slide; name: string; el: Element; triggers: { owner: { kind: 'slide' | 'layer' | 'shape'; g: string }; el: Element }[] }[] = [];
  for (const { el, slide } of parsed) {
    const triggers: { owner: { kind: 'slide' | 'layer' | 'shape'; g: string }; el: Element }[] = [];
    const base = createLayer('Base layer', true);
    const layout = layouts.get(el.getAttribute('layoutG') ?? '');
    const slideTheme = layout?.master?.theme ?? theme;
    // Artwork inherited from the master and the layout sits under the slide's
    // own objects, locked so it is not dragged by accident.
    const inherited: Block[] = [];
    const inheritFrom = async (owner: Element | undefined) => {
      if (!owner) return;
      // Stretched to the slide when it was drawn for another size.
      const list = kid(owner, 'shapeLst');
      const res = await importShapes(asBefore225 ? list : shapesFor(list, slide.width, slide.height), ctx, slideTheme, slide.name);
      res.blocks.forEach((b) => { b.locked = true; b.timing = undefined; });
      inherited.push(...res.blocks);
      res.blocks.forEach((b) => maps.inherited.add(b.id));
    };
    // showMasterSp="true" is Storyline's "Hide background graphics", on a layout
    // (hides the master's objects) and on a slide (hides the layout's too). Read
    // off the slide thumbnails of 16 courses: master pictures show on the
    // layouts that say "false" and on none that say "true".
    const hides = (x: Element | undefined) => x?.getAttribute('showMasterSp') === 'true';
    if (asBefore225 || !hides(el)) {
      if (hides(layout?.el) === asBefore225) await inheritFrom(layout?.master?.el);
      await inheritFrom(layout?.el);
    }
    readTransition(el, slide, ctx, slide.name);
    ctx.captions = null;
    if (layout && !ctx.asBefore201) fillPlaceholders(kid(el, 'shapeLst'), layout.el, layout.master?.el, slide.width, slide.height);
    const main = await importShapes(kid(el, 'shapeLst'), ctx, slideTheme, slide.name);
    const slideCaptions = ctx.captions as string | null;
    if (!ctx.firstQuestionSlide && kids(kid(el, 'shapeLst')).some((x) => isQuestion(x) && x.localName !== 'rsltsIntr')) ctx.firstQuestionSlide = slide.id;
    base.blocks = [...inherited, ...main.blocks];
    const startHidden = [...main.hidden];
    main.shapeTriggers.forEach((t) => triggers.push({ owner: { kind: 'shape', g: t.owner }, el: t.el }));
    for (const t of kids(kid(el, 'trigLst'), 'trig')) triggers.push({ owner: { kind: 'slide', g: el.getAttribute('g') ?? '' }, el: t });
    slide.layers.push(base);
    // What a feedback layer shows from its layout and the feedback master: the
    // tint over the slide, the panel, the icon. On these layouts
    // showMasterSp="true" is the box that hides the master's objects (read off
    // Storyline's own thumbnails of a client course's layers).
    const feedbackBackdrop = async (lay: Element, on: Slide, look: Theme): Promise<Block[]> => {
      const from = ctx.asBefore201 || lay.localName !== 'feedBackLayer' ? undefined : layouts.get(lay.getAttribute('layoutG') ?? '');
      if (!from || from.master?.el.getAttribute('role') !== 'Feedback') return [];
      const out: Block[] = [];
      const bg = kid(lay, 'bg');
      const tint = backgroundOf(['solidFill', 'gradFill', 'noFill'].some((k) => kid(bg, k)) ? bg : kid(from.el, 'bg'), look);
      if (tint?.type === 'color') out.push({ id: uid('blk'), type: 'shape', name: 'Feedback background', x: 0, y: 0, w: on.width, h: on.height, props: { kind: 'rectangle', fill: tint.color, borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 } } as Block);
      for (const b of out) maps.tints.add(b.id);
      const owners = !asBefore225 && hides(lay) ? [] : [...(hides(from.el) ? [] : [from.master.el]), from.el];
      for (const owner of owners) out.push(...(await importShapes(shapesFor(kid(owner, 'shapeLst'), on.width, on.height), ctx, look, on.name)).blocks);
      for (const b of out) { b.locked = true; b.timing = undefined; maps.inherited.add(b.id); }
      return out;
    };
    const popups: Layer[] = [...main.popups];
    slide.triggers.push(...main.popupTriggers);

    let endMs = main.endMs;
    const feedbackNames = new Map<string, string>();
    for (const intr of Array.from(el.getElementsByTagName('intrProps'))) {
      for (const [attr, label] of [['corFbG', 'Correct'], ['incFbG', 'Incorrect'], ['tryFbG', 'Try again'], ['thankFbG', 'Thank you']] as const) {
        feedbackNames.set(intr.getAttribute(attr) ?? '', label);
      }
    }
    for (const lay of kids(kid(el, 'sldLayerLst')).filter((l) => (l.localName === 'sldLayer' || l.localName === 'feedBackLayer') && !ctx.droppedLayers.has(l.getAttribute('g') ?? ''))) {
      const layer: Layer = createLayer(lay.getAttribute('name') || feedbackNames.get(lay.getAttribute('g') ?? '') || 'Layer', false);
      // Storyline's layer properties. "Prevent clicking on the base layer"
      // (modal) does not dim the slide, so it is Midline's block base.
      if (lay.getAttribute('modal') === 'true') layer.blockBase = true;
      if (lay.localName === 'sldLayer' && lay.getAttribute('top') === 'true') layer.hideOthers = true;
      if (lay.getAttribute('resetMode') === 'n') layer.revisit = 'resume';
      readTransition(lay, layer, ctx, slide.name);
      const seek = lay.getAttribute('seek');
      if (seek === 'n') layer.allowSeek = false;
      else if (seek === 'y') layer.allowSeek = true;
      const layout = ctx.asBefore201 || lay.localName !== 'feedBackLayer' ? undefined : layouts.get(lay.getAttribute('layoutG') ?? '');
      ctx.layoutButtons = kids(kid(layout?.el, 'shapeLst'), 'btnPh');
      if (layout) fillPlaceholders(kid(lay, 'shapeLst'), layout.el, layout.master?.el, slide.width, slide.height);
      const res = await importShapes(kid(lay, 'shapeLst'), ctx, slideTheme, slide.name);
      layer.blocks = [...(await feedbackBackdrop(lay, slide, slideTheme)), ...res.blocks];
      startHidden.push(...res.hidden);
      if (res.blocks.some((b) => b.timing)) {
        layer.timeline = { duration: Math.max(1, res.endMs / 1000), autoAdvance: false };
        if (lay.getAttribute('pause') === 'true') layer.pauseBase = true;
      }
      const lg = lay.getAttribute('g') ?? '';
      ctx.layerByG.set(lg, layer.id);
      res.shapeTriggers.forEach((t) => triggers.push({ owner: { kind: 'shape', g: t.owner }, el: t.el }));
      for (const t of kids(kid(lay, 'trigLst'), 'trig')) triggers.push({ owner: { kind: 'layer', g: lg }, el: t });
      slide.layers.push(layer);
      popups.push(...res.popups);
      slide.triggers.push(...res.popupTriggers);
    }

    slide.layers.push(...popups);

    // "When revisiting": auto, y (reset) or n (resume saved state).
    const resetMode = el.getAttribute('resetMode');
    if (resetMode === 'n') slide.revisit = 'resume';
    else if (resetMode === 'auto') slide.revisit = 'auto';
    // A script that reads the seekbar needs the slide's length, even when
    // nothing on the slide is timed.
    const readsSeekbar = !ctx.asBefore201 && triggers.some((t) => kid(t.el, 'data')?.getAttribute('enabled') !== 'false' && kid(kid(t.el, 'data'), 'other')?.getAttribute('js')?.includes('progressBar'));
    if (base.blocks.some((b) => b.timing) || el.getAttribute('advMode') === 'auto' || slideCaptions || readsSeekbar) {
      endMs = Math.max(endMs, num(kid(el, 'tmProps'), 'min', 0));
      slide.timeline = { duration: Math.max(1, endMs / 1000), autoAdvance: el.getAttribute('advMode') === 'auto' , ...(slideCaptions ? { captionsVtt: slideCaptions } : {}) };
    }
    // Objects whose initial state is Hidden start hidden here too.
    if (startHidden.length) {
      slide.triggers.push({ id: uid('trg'), event: 'onSlideLoad', conditions: [], actions: startHidden.map((blockId) => ({ type: 'hideBlock', blockId } as Action)) });
    }
    const notes = notesOf(el);
    if (notes) slide.notes = notes;
    const bg = backgroundOf(kid(el, 'bg'), slideTheme) ?? backgroundOf(kid(layout?.el, 'bg'), slideTheme) ?? backgroundOf(kid(layout?.master?.el, 'bg'), slideTheme);
    slide.background = bg ?? { type: 'color', color: '#FFFFFF' };
    const nav = kid(el, 'navData');
    if (nav) {
      // Per-slide player features. seek is "true" or "false": Storyline's
      // read-only seekbar is a player setting, not a per-slide one.
      const seek = nav.getAttribute('seek');
      const swipeOff = nav.getAttribute('nextGesture') === 'false' && nav.getAttribute('prevGesture') === 'false';
      const n: NonNullable<Slide['nav']> = {
        ...(nav.getAttribute('next') === 'false' ? { next: 'hide' as const } : {}),
        ...(nav.getAttribute('prev') === 'false' ? { back: 'hide' as const } : {}),
        ...(seek === 'false' ? { seek: 'hide' as const } : {}),
        ...(swipeOff ? { gestures: false } : {}),
        ...(nav.getAttribute('menu') === 'false' ? { menu: false } : {}),
        ...(nav.getAttribute('notes') === 'false' && slide.notes ? { notes: false } : {})
      };
      if (seek && seek !== 'true' && seek !== 'false') ctx.note(slide.name, `the seekbar setting "${seek}" was not recognized; the seekbar is shown`);
      if (Object.keys(n).length) slide.nav = n;
    }
    // Every block that is part of a choice needs a Selected state to toggle.
    const choiceIds = new Set([...ctx.picks.entries()].filter(([g]) => !seenPicks.has(g)).flatMap(([, q]) => q.choices.flatMap((c) => ctx.blocksByG.get(c.g) ?? [])));
    for (const layer of slide.layers) for (const b of layer.blocks) if (choiceIds.has(b.id)) b.stateStyles = { ...(b.stateStyles ?? {}), selected: b.stateStyles?.selected ?? {} };
    for (const rb of ctx.resultBlocks.splice(0)) {
      const p = rb.block.props as unknown as Record<string, unknown>;
      const ok = rb.okG && rb.okG !== ZERO_G ? ctx.layerByG.get(rb.okG) : undefined;
      const fail = rb.failG && rb.failG !== ZERO_G ? ctx.layerByG.get(rb.failG) : undefined;
      if (ok) p.passLayerId = ok;
      if (fail) p.failLayerId = fail;
    }
    for (const hq of ctx.hotspotQuestions.splice(0)) {
      const lid = (g: string) => (g && g !== ZERO_G ? ctx.layerByG.get(g) : undefined);
      const areas = hq.spots.map((sp) => ({ blockId: (ctx.blocksByG.get(sp.g) ?? [])[0], correct: sp.correct })).filter((a) => a.blockId);
      if (!hq.onClick && !slide.question && areas.some((a) => a.correct) && (lid(hq.correctLayerG) || lid(hq.incorrectLayerG))) {
        slide.question = {
          kind: 'hotspot',
          choices: areas.map((a) => ({ blockId: a.blockId!, ...(a.correct ? { correct: true } : {}) })),
          ...(lid(hq.correctLayerG) ? { correctLayerId: lid(hq.correctLayerG) } : {}),
          ...(lid(hq.incorrectLayerG) ? { incorrectLayerId: lid(hq.incorrectLayerG) } : {}),
          ...(lid(hq.tryLayerG) ? { tryAgainLayerId: lid(hq.tryLayerG) } : {}),
          ...(hq.attempts !== undefined ? { maxAttempts: hq.attempts } : {}),
          ...(hq.points !== undefined ? { points: hq.points } : {}),
        };
        continue;
      }
      // Graded on click (or no feedback layers to show): each area grades
      // itself when clicked.
      hq.onClick = true;
      for (const spot of hq.spots) {
        const blockId = (ctx.blocksByG.get(spot.g) ?? [])[0];
        const layerId = ctx.layerByG.get(spot.correct ? hq.correctLayerG : hq.incorrectLayerG);
        if (blockId && layerId) slide.triggers.push({ id: uid('trg'), event: 'onClick', sourceBlockId: blockId, conditions: [], actions: [{ type: spot.correct ? 'markCorrect' : 'markIncorrect' }, { type: 'showLayer', layerId }] });
      }
    }
    for (const intr of kids(kid(el, 'shapeLst'))) {
      const oq = ctx.ownQuestions.get(intr.getAttribute('g') ?? '');
      if (!oq || slide.question) continue;
      const lid = (g: string) => (g && g !== ZERO_G ? ctx.layerByG.get(g) : undefined);
      const block = (g: string | undefined) => (ctx.blocksByG.get(g ?? '') ?? [])[0];
      const [right, wrong, again] = oq.noFeedback ? [] : [lid(oq.correctLayerG), lid(oq.incorrectLayerG), lid(oq.tryLayerG)];
      slide.question = {
        kind: oq.kind,
        choices: (oq.drags ?? []).filter((d) => block(d.g)).map((d) => ({ blockId: block(d.g)!, ...(block(d.targetG) ? { targetId: block(d.targetG) } : {}) })),
        ...(oq.kind === 'textEntry' ? { entryBlockId: block(oq.entryG), answers: oq.answers, ...(oq.caseSensitive ? { caseSensitive: true } : {}) } : {}),
        ...(oq.options ? { drag: oq.options } : {}), ...(oq.shuffle ? { shuffle: true } : {}),
        ...(right ? { correctLayerId: right } : {}), ...(wrong ? { incorrectLayerId: wrong } : {}), ...(again ? { tryAgainLayerId: again } : {}),
        ...(oq.attempts !== undefined ? { maxAttempts: oq.attempts } : {}), ...(oq.points !== undefined ? { points: oq.points } : {}),
        ...(right || wrong ? {} : { noFeedback: true })
      };
    }
    const fresh = new Map([...ctx.picks].filter(([g]) => !seenPicks.has(g)));
    slide.triggers.push(...pickSelectionTriggers({ ...ctx, picks: fresh }));
    if (!asBefore205 && fresh.size === 1) {
      const [pick] = fresh.values();
      const answers = pick.choices.map((c) => ctx.blocksByG.get(c.g) ?? []).filter((a) => a.length);
      if (answers.length > 1) slide.answerShuffle = { answers, on: pick.shuffle };
    }
    fresh.forEach((_, g) => seenPicks.add(g));
    pending.push({ slide, name: slide.name, el, triggers });
  }

  // Pass 3: triggers, now that every slide, layer and block has an id.
  const lightboxed = new Set<string>();
  const jumpedTo = new Set<string>();
  for (const p of pending) {
    ctx.currentSlide = p.slide;
    for (const t of p.triggers) {
      for (const trig of convertTrigger(t.el, t.owner, ctx, p.name, p.el)) {
        p.slide.triggers.push(trig);
        maps.triggers.set(trig.id, t.el.getAttribute('g') ?? '');
        for (const a of trig.actions) {
          if (a.type === 'openLightbox') lightboxed.add(a.slideId);
          if (a.type === 'goToSlide') jumpedTo.add(a.slideId);
        }
      }
    }
  }
  // Animations Midline's export wrote as JavaScript (stacked effects and ones
  // Storyline lacks) come back as the animations, not as a script.
  for (const p of pending) {
    const find = (blocks: Block[], id: string): Block | undefined => {
      for (const b of blocks) {
        if (b.id === id) return b;
        const kids = (b.props as { blocks?: Block[] }).blocks;
        const hit = b.type === 'group' && kids ? find(kids, id) : undefined;
        if (hit) return hit;
      }
      return undefined;
    };
    p.slide.triggers = p.slide.triggers.filter((t) => {
      if (t.event !== 'onBlockEnters' || !t.sourceBlockId || t.actions.length !== 1 || t.conditions.length) return true;
      const a = t.actions[0];
      const read = a.type === 'executeJs' ? readAnimationScript(a.code) : null;
      const motion = a.type === 'executeJs' && !read ? readMotionScript(a.code) : null;
      const block = (read || motion) && p.slide.layers.map((l) => find(l.blocks, t.sourceBlockId!)).find(Boolean);
      if (!block) return true;
      if (read) block.timing = restoreAnimations(block.timing ?? { start: 0 }, read);
      if (motion) block.motion = motion;
      return false;
    });
  }
  // A Submit button whose question now checks itself has nothing left to do.
  const dead = new Set([...ctx.deadShapes].flatMap((g) => ctx.blocksByG.get(g) ?? []));
  if (dead.size) {
    for (const p of pending) {
      for (const layer of p.slide.layers) layer.blocks = layer.blocks.filter((b) => !dead.has(b.id));
      p.slide.triggers = p.slide.triggers
        .filter((t) => !(t.sourceBlockId && dead.has(t.sourceBlockId)))
        .map((t) => ({ ...t, actions: t.actions.filter((x) => !('blockId' in x && dead.has((x as { blockId: string }).blockId))) }))
        .filter((t) => t.actions.length);
    }
  }
  // A slide that is only ever opened as a lightbox becomes a lightbox slide,
  // so it drops out of Next/Back and the menu as it did in Storyline.
  const slides = agains.length ? inOrder.map((x) => x.slide) : pending.map((p) => p.slide);
  const guides = readGuides(storyText, width, height);
  if (guides.length) for (const s of slides) s.guides = guides.map((g) => ({ ...g }));
  slides.forEach((s, i) => { if (i > 0 && lightboxed.has(s.id) && !jumpedTo.has(s.id)) s.lightbox = true; });

  for (const [slide, notes] of perSlide) {
    for (const [msg, count] of notes) warnings.push(`${slide}: ${msg}${count > 1 ? ` (${count} times)` : ''}`);
  }

  if (scenes.length < 2) {
    // One scene: Jump to scene is a jump to the first slide.
    for (const s of slides) for (const t of s.triggers) t.actions = t.actions.map((a) => (a.type === 'goToScene' && slides[0] ? { type: 'goToSlide', slideId: slides[0].id } : a));
    for (const s of slides) delete s.sceneId;
    scenes.length = 0;
  }

  const resources = await importResources(ctx);
  // Jump to file names that match a packed resource use that file; the rest
  // become empty entries waiting for the file.
  const remap = new Map<string, string>();
  for (const [name, id] of ctx.fileSlots) {
    const match = resources.find((r) => r.title === name || r.title === name.replace(/\.[^.]+$/, ''));
    if (match) remap.set(id, match.id);
    else resources.push({ id, title: name, url: '' });
  }
  if (remap.size) for (const s of slides) for (const t of s.triggers) for (const a of t.actions) {
    if (a.type === 'openFile' && remap.has(a.resourceId)) a.resourceId = remap.get(a.resourceId)!;
  }

  // Quizzes: each one's question slides, pass mark, time limit and result
  // slide; the one the LMS is sent is the quiz manager's result slide.
  const quizzes: Quiz[] = quizzesIn.map(({ el, id, name }) => {
    const listed = new Set(kids(kid(el, 'questionIdLst'), 'item').map((x) => (x.textContent ?? '').trim()).flatMap((g) => ctx.drawn.get(g) ?? ctx.slideByG.get(g) ?? []));
    const limit = el.getAttribute('timed') === 'true' ? Math.round(isoSeconds(el.getAttribute('timeLimit'), 0)) : 0;
    const result = ctx.slideByG.get(el.getAttribute('resultSldG') ?? '');
    if (!listed.size && quizzesIn.length > 1) warnings.push(`The questions of the quiz "${name}" could not be told apart; pick its slides in Course settings, Quizzes.`);
    return {
      id, name,
      // A lone timed quiz with no list covers every question.
      slideIds: slides.filter((s) => (listed.size ? listed.has(s.id) : quizzesIn.length === 1 && gradedBlockIds({ slides: s.drawAgain ? slides.filter((x) => banks.find((b) => b.bank.id === s.drawAgain!.bankId)!.bank.slideIds.includes(x.id)) : [s] } as Project).length > 0)).map((s) => s.id),
      ...(el.hasAttribute('passScore') ? { passingScore: Math.max(0, Math.min(100, num(el, 'passScore', 80))) } : {}),
      ...(limit > 0 ? { timeLimit: limit } : {}),
      ...(result ? { resultSlideId: result } : {})
    };
  });
  // A result slide that tracks other result slides (blended results): its
  // list names those result slides (or their quizzes) instead of questions.
  // Inferred from how the list works; not yet seen in a file Storyline saved.
  for (const quiz of quizzes) {
    const el = quizzesIn.find((q) => q.id === quiz.id)!.el;
    const raw = kids(kid(el, 'questionIdLst'), 'item').map((x) => (x.textContent ?? '').trim());
    const listed = raw.map((g) => ctx.slideByG.get(g));
    const gOf = (o: Quiz) => quizzesIn.find((q) => q.id === o.id)!.el.getAttribute('g') ?? '';
    const parts = quizzes.filter((o) => o !== quiz && ((o.resultSlideId && listed.includes(o.resultSlideId)) || raw.includes(gOf(o))));
    if (!parts.length) continue;
    quiz.blend = parts.map((o) => o.id);
    quiz.slideIds = [];
    delete quiz.timeLimit;
  }
  const lmsSlide = ctx.slideByG.get(Array.from(story.getElementsByTagName('quizMgr'))[0]?.getAttribute('lmsResultSlideG') ?? '');
  const lmsQuiz = quizzes.length === 1 ? quizzes[0] : quizzes.find((q) => lmsSlide && q.resultSlideId === lmsSlide);

  collapseMidlineToggles(slides, variables);
  collapseMidlineTextTests(slides, variables);

  for (const { el, slide } of pending) {
    // Plain objects first: a group that did not become a Midline group lists
    // its members' blocks, which belong to the members.
    const shapes = [el, ...kids(kid(el, 'sldLayerLst'))].flatMap((o) => kids(kid(o, 'shapeLst')));
    const isGroup = (e: Element) => e.localName === 'group' || e.localName === 'dragDropPnl';
    for (const e of [...shapes.filter((x) => !isGroup(x)), ...shapes.filter(isGroup)]) {
      const g = e.getAttribute('g') ?? '';
      for (const id of ctx.blocksByG.get(g) ?? []) if (!maps.blocks.has(id)) maps.blocks.set(id, g);
    }
    for (const e of shapes) {
      const id = /Path$/.test(e.localName) ? ctx.blocksByG.get(e.getAttribute('shapeG') ?? '')?.[0] : undefined;
      if (id && !maps.paths.has(id)) maps.paths.set(id, e.getAttribute('g') ?? '');
    }
    const order = asBefore216 ? new Map<string, number>() : readTabOrder(el, partId, !asBefore218);
    if (order.size) {
      // An object that came in as a group goes by the first of its parts.
      const place = (b: Block): number => Math.min(order.get(modelId(maps.blocks.get(b.id) ?? '') ?? '') ?? Infinity, ...((b.props as { blocks?: Block[] }).blocks ?? []).map(place));
      const placed = (asBefore218 ? slide.layers.slice(0, 1) : slide.layers).flatMap((l) => l.blocks).map((b) => ({ id: b.id, at: place(b) })).filter((x) => x.at < Infinity);
      if (placed.length) slide.focusOrder = placed.sort((a, b) => a.at - b.at).map((x) => x.id);
    }
  }
  for (const [g, id] of ctx.layerByG) maps.layers.set(id, g);
  const passingScore = ctx.passScore ?? undefined;
  // Pins on 360-degree pictures that lead to a slide, now that all are here.
  for (const { pin, to } of ctx.pinJumps) {
    const at = slides.findIndex((s) => slideBlocksDeep(s).some((b) => b.type === 'panorama' && (b.props as PanoramaProps).pins.includes(pin)));
    const goal = typeof to === 'object' ? ctx.slideByG.get(to.g) : slides[at + (to === 'next' ? 1 : -1)]?.id;
    if (goal) pin.slideId = goal;
    else warnings.push('A marker on a 360-degree picture leads to a slide that is not in the course, so it opens its label instead.');
  }
  // Quizmaker leaves its slides without a name, so each takes its question's.
  if (quizmaker) {
    for (const s of slides) {
      if (s.name !== 'Untitled slide') continue;
      const blocks = s.layers[0].blocks;
      const asked = (blocks.map((b) => (b.props as { question?: string }).question).find(Boolean) ?? blocks.map((b) => (b.type === 'text' ? (b.props as TextProps).html.replace(/<[^>]*>/g, ' ') : '')).find((t) => t.trim()) ?? '').replace(/\s+/g, ' ').trim();
      if (blocks.some((b) => b.type === 'results')) s.name = 'Results';
      else if (asked) s.name = asked.length > 60 ? `${asked.slice(0, 57).trimEnd()}...` : asked;
    }
  }
  readMenu(story, ctx.slideByG, slides);
  const playerXml = (await zip.file('story/playerProps.xml')?.async('string'))?.replace(/^\uFEFF+/, '');
  const player = playerXml ? readPlayer(playerXml, asBefore211) : undefined;
  const found = playerXml ? readLogo(playerXml) : null;
  const logo = found ? await logoData(ctx, found.assetG, found.data) : null;
  if (found && !logo) warnings.push('The player logo is not in the package, so it was left out');
  if (player && logo) { player.logo = logo; if (found?.alt) player.logoAlt = found.alt; }
  const glossary = playerXml ? readGlossary(playerXml) : { terms: [], shown: false };
  if (player && glossary.terms.length && !glossary.shown) {
    player.glossaryTab = false;
    warnings.push(`The glossary has ${glossary.terms.length} term${glossary.terms.length === 1 ? '' : 's'}, but its tab is turned off in the Storyline player, so learners won't see it here either; turn it on in Course settings, Glossary`);
  }
  const title = (playerXml && playerTitle(playerXml)) || fileName.replace(/\.(story|quiz)$/i, '');
  const courseTheme = {
    accent: (theme.colors.accent1 ?? '#4F81BD').toLowerCase(),
    colors: Object.fromEntries(THEME_SLOTS.map((k) => [k, (theme.colors[k] ?? STORYLINE_THEME_COLORS[k]).toUpperCase()])) as ThemeColors,
    fonts: { heading: theme.major, body: theme.minor }
  };
  const sourceOf: SourceParts = {
    slides: pending.map((p) => ({ id: p.slide.id, g: p.el.getAttribute('g') ?? '', print: slidePrint(p.slide) })),
    variables: variables.map((v) => ({ id: v.id, g: varG.get(v.id) ?? '', print: variablePrint(v) })),
    scenes: scenes.length > 1 ? sourceScenes : sourceScenes.slice(0, 1).map((x) => ({ ...x, id: null })),
    theme: fingerprint(courseTheme),
    resources: fingerprint(resources),
    guides: guides.map(({ axis, pos }) => ({ axis, pos })),
    ...(asBefore208 ? {} : { background: fingerprint(background ?? null) }),
    ...(passingScore !== undefined ? { passingScore } : {}),
    ...(banks.length ? { banks: banks.map(({ d, bank }) => ({ id: bank.id, g: d.g, bankG: d.bankG, name: bank.name, slideIds: [...bank.slideIds], print: bankPrint(bank) })).concat(agains.map(({ d, slide }) => { const { bank } = banks.find((b) => b.d.bankG === d.bankG)!; return { id: slide.id, g: d.g, bankG: d.bankG, name: slide.name, slideIds: [...bank.slideIds], print: bankPrint({ ...slide.drawAgain!, id: slide.id, name: bank.name, slideIds: bank.slideIds }), again: true }; })) } : {}),
    ...(player ? { player: structuredClone({ ...player, logo: undefined }), title, logo: logo ? fingerprint(logo) : '', glossary: fingerprint(glossary.terms) } : {})
  };
  return {
    ...(quizmaker ? { quizmaker } : {}),
    sourceOf,
    maps,
    project: {
      id: uid('prj'),
      title,
      ...(player ? { player } : {}),
      ...(quizzes.length ? { quizzes } : {}),
      ...(resources.length ? { resources } : {}),
      ...(glossary.terms.length ? { glossary: glossary.terms } : {}),
      ...(background ? { backgroundAudio: background } : {}),
      ...(scenes.length > 1 ? { scenes } : {}),
      ...(banks.length ? { banks: banks.map((b) => b.bank) } : {}),
      slides,
      variables,
      // Graded questions or a result slide: score the course and keep the pass mark.
      // The file's theme colors and fonts, so references follow them and
      // changing the theme here recolors the course as Storyline would.
      theme: courseTheme,
      completion: { mode: 'allSlides', ...(ctx.nativeIntr.size || ctx.hasResults || ctx.picks.size ? { autoScore: true, passingScore: ctx.passScore ?? 80, ...(points !== 10 ? { pointsPerQuestion: points } : {}), ...(exactScore ? { exactScore: true } : {}) } : {}), ...(lmsQuiz ? { quizId: lmsQuiz.id } : {}) },
      fonts: [...ctx.fonts]
    },
    warnings
  };
}

// The links in a label's title and text, as words of its plain text.
function labelLinks(title: string | undefined, body: string | undefined): WordLink[] {
  const all = labelText(plainOf(title), plainOf(body));
  // Each link's words between two characters no text has, to see where they
  // are once the HTML is gone.
  const marked = [title, body].map((html) => plainOf((html ?? '').replace(/<a\b[^>]*>/g, '$&\uE000').replace(/<\/a>/g, '\uE001$&'))).join('\n');
  const tos = [...`${title ?? ''}${body ?? ''}`.matchAll(/<a\b[^>]*?\bhref="([^"]*)"/g)].map((m) => new DOMParser().parseFromString(m[1], 'text/html').body.textContent ?? '');
  const out: WordLink[] = [];
  let at = 0;
  marked.split(/([\uE000\uE001])/).forEach((piece, i, list) => {
    if (piece === '\uE000' || piece === '\uE001') return;
    if (list[i - 1] === '\uE000') {
      const to = tos.shift() ?? '', words = piece.trim();
      if (words && to) {
        const start = at + piece.indexOf(words);
        const link: WordLink = { id: uid('lnk'), words, to };
        if (wordsAt(all, link) !== start) link.nth = [...Array(all.length).keys()].findIndex((n) => { const p = wordsAt(all, { words, nth: n }); return p === start || p < 0; });
        out.push(link);
      }
    }
    at += piece.length;
  });
  return out;
}

// Rich text from parseText as plain lines: a label's title and text.
function plainOf(html: string | undefined): string {
  if (!html) return '';
  const withBreaks = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n');
  const el = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (el.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}
