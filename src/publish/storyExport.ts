import { BACKGROUND_OFF, writeBackground } from './storyBackground';
import { RANDOM_MAX, randomRange } from '../shared/randomVariable';
import { videoMuted, videoStart } from '../blocks/video/playback';
import { picksItself } from './storyPicks';
import { LAYER_SECONDS, TRANSITION_OPTIONS, transitionPace } from '../shared/transitions';
import { linkAddress, linkedParts, slideLink, type TextPart } from '../shared/links';
import { labelSide } from '../blocks/marker/glyph';
import { REFLECTION_PRESETS, glowIn } from '../shared/shadow';
import { drawEntryXml, drawSlideXml, foldBanks, isDrawStub, writeBanks } from './storyBanks';
import { dragDropAttrs } from './storyDrag';
import { writeTabOrder } from './storyFocus';
import { courseGuides, writeGuides } from './storyGuides';
import { attrOf, readSpans } from './xmlSpans';
import { focusSorted } from '../shared/focusOrder';
import type { ReflectionSpec, SlideTransition } from '../schema/types';
import { joinWords, wordsIn } from './storyJoinWords';
import { wordsShare } from '../shared/shapeText';
import { toStoryKey } from './storyKeys';
import { coveredCells, spanOf } from '../blocks/table/tableOps';
import { autoContrast, buttonStateStyles } from '../schema/buttonLooks';
import { completionNeedsPass, isBlended, passingScoreOf, quizPassingScore, quizSlideIds, reportedQuiz } from '../engine/scoring';
import { accessibilityFor } from '../runtime/accessibility';
import { describeTrigger } from '../engine/describeTrigger';
import { resolveMasters } from '../engine/masters';
import JSZip from 'jszip';
import { cursorDataUrl } from '../blocks/cursor/glyph';
import type { ImageProps, LikertProps, PictureLook, SliderProps, VideoProps, CursorProps, TableProps, PathNode, StateDecor, SlideBackground, Action, AnimSpec, Block, Model3dProps, PanoramaProps, BlockTiming, ButtonProps, CodeProps, GroupProps, MarkerProps, MotionPath, ShapeKind, Condition, MultipleChoiceProps, Layer, Project, ShadowSpec, ShapeProps, Slide, SlideQuestion, StateStyle, Trigger, Variable } from '../schema/types';
import { STORY_SHELL_BASE64 } from './storyShell';
import { menuEntryName, readPlayer, writePlayer } from './storyPlayer';
import { writeGlossary, writeLogo } from './storyPlayerParts';
import { sceneGroups } from '../engine/scenes';
import { builtInDef } from '../engine/builtins';
import { md5 } from './md5';
import { bulletFromCss, bulletToStory } from '../shared/bullets';
import { singleLineHeight, weightFromName } from '../shared/fonts';
import { resolveThemeRefs, THEME_BODY_FONT, THEME_HEADING_FONT, THEME_SLOTS, cssRefOf, isThemeSlot, parseThemeRef, realFont, themeColorsOf, variantHex, type ThemeColorRef } from '../shared/theme';
import { DEFAULT_TAIL, SHAPE_PATHS, SHAPE_POINTS, calloutPath, nodesFromPoints, nodesFromPresetPath } from '../blocks/shape/geometry';
import { boundsOf, parsePathData } from '../blocks/shape/pathTools';
import { encodeMp3 } from '../editor/audioBake';
import { SLIDER_TPL } from './storySliderTemplate';
import { CHECKBOX_TPL, RADIO_TPL } from './storyControlTemplates';
import { DIAL_TPL } from './storyDialTemplate';
import { MARKER_TPL } from './storyMarkerTemplate';
import { LIKERT_ANSWER, LIKERT_INTR, LIKERT_KEY_NAME, LIKERT_LABEL, LIKERT_SCALE, LIKERT_SPARE_LABEL, LIKERT_STATEMENT, likertKey } from './storyLikertTemplate';
import { createBlock, defaultProps, createSlide, defaultPlayerSettings, uid, model3dDoneVariableName, panoramaDoneVariableName, sliderVariableName, textEntryVariableName, timerDoneVariableName } from '../schema/factory';
import { panoramaPage, panoramaStill } from '../blocks/panorama/shared';
import { bridgeNames, bridgeScript, dataUrl, pageBridge } from './storyBridge';
import { DRAG_DROP_INTR, FREE_TEXT_CHOICE, FREE_TEXT_INTR, HOTSPOT_INTR, PICK_MANY_INTR, PICK_ONE_INTR, RESULTS_INTR, TEXT_ENTRY_FIELD, VIDEO_OBJECT, WEB_OBJECT } from './storyQuizTemplates';
import { mailtoHref } from '../engine/mailto';
import { model3dCmdVariableName, model3dCommand, model3dHotspotVariableName, model3dPage } from './storyModel3d';
import { getEngine } from '../three/engineApi';
import { questionOf, questionWantsSubmit } from '../engine/slideQuestion';
import { knobShapeBlock } from '../blocks/slider/dial';
import { videoEmbed } from '../blocks/video/embed';
import { cleanCrop, hasVideoEdits, videoEdits } from '../blocks/video/edit';
import { ARC_DEPTH } from '../engine/motionPath';
import { paragraphStarts, startOfParagraph } from '../shared/paragraphs';
import { splitAnimations, animationScript, motionScript, storylineObjectId } from './storyAnimJs';

// Save a project as an Articulate Storyline 360 file.
//
// A .story is a zip of XML that only Storyline fully defines, so this starts
// from a blank project saved by Storyline (storyShell.ts) and swaps in the
// project's slides. Every element written here copies the shape of one seen
// in a real Storyline file; nothing is invented. What Storyline has no room
// for (quiz blocks, sliders, effects) is left out and listed in the warnings,
// with an outlined box where the object was.
//
// Written: slides, layers, text boxes, pictures, rectangles / rounded
// rectangles / ovals / triangles, lines, buttons (as rounded rectangles),
// timing, common entrance animations, notes, variables, and the triggers that
// have a confirmed Storyline form.

export interface StoryExportResult { blob: Blob; warnings: string[]; kept: string[]; slides: number; original?: StoryOriginalReport }
// What became of the slides of the .story file the course was opened from.
export interface StoryOriginalReport { fileName: string; same: number; patched: number; rebuilt: { slide: string; why: string }[]; added: number; removed: number }

export interface QuizIds { g: string; resultSlideG: string; score: string; scorePct: string; pass: string; passPct: string }
// Saving over the file a course was opened from (storyMerge.ts): the
// Storyline ids things already have there, and the slides that need writing.
// With these set, each object and trigger is marked with the Midline id it
// was written for, so the merge can take single pieces.
export interface StoryKeep {
  only: Set<string>;
  slides: Map<string, string>;
  layers: Map<string, string>;
  blocks: Map<string, string>;
  variables: Map<string, string>;
  paths: Map<string, string>;     // block id -> its motion path's g
  builtIns: Map<string, string>;  // name -> g
  quizzes: Map<string, QuizIds>;  // result slide id -> its quiz
  jumps: Map<string, string>;     // question in a bank -> its draw slide, which jumps go to
  musicG?: string;                // the background audio's playlist
  mainQuiz?: QuizIds;             // the quiz other slides' score conditions read
  asWas: Set<string>;             // ids of triggers nobody changed, and of slides whose question is as it was: the file's own copy stays
  held: Map<string, string[]>;    // slide id -> warnings about those, for a slide that ends up written new
}
export interface BuiltStory { zip: JSZip; slideFiles: Map<string, string>; result: Omit<StoryExportResult, 'blob'> }

const ZERO = '00000000-0000-0000-0000-000000000000';
const PX_TO_PT = 3 / 4;
// Storyline scales font sizes with the slide's height: a point size is defined
// on a 540-high slide, so on a 1080-high one the same number renders twice as
// big. Measured in real files (10.5pt fills a 28px line at 1920 x 1080, and
// Arial at 13.5pt a 21px line at 960 x 540 and a 23px one at 960 x 600). Set
// once per export.
let fontScale = 1;
const fontPt = (px: number) => px * PX_TO_PT * fontScale;
const BIG = '3.40282347E+38';
// Text with no font set uses the system UI font in Midline; on Windows,
// where Storyline runs, that is Segoe UI. Naming it keeps line breaks close.
const DEFAULT_FONT = 'Segoe UI';
// Layouts in the shell project: the Question layout for quiz slides, and the
// fixed id Storyline gives every object state.
const QUESTION_LAYOUT_G = 'c15aab31-6ae0-4a46-b5d4-a187bf275b6c';
const STATE_LAYOUT_G = '7f817a98-1fec-49af-97a0-9a010cd18ba4';
// Picture flags as Storyline writes them: a picture, a picture with states,
// and a state's copy of it (from pictures saved by Storyline 360).
export const PIC_PLAIN = '106567';
export const PIC_WITH_STATES = '106583';
export const PIC_STATE_COPY = '98375';
// The blank layout Storyline gives new layers in the shell project.
const LAYER_LAYOUT_G = '24c85052-eec7-4a8e-81ec-40552db6ddd0';

function guid(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function shortId(len: number, prefix = ''): string {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return prefix + Array.from(b, (v) => ALNUM[v % ALNUM.length]).join('');
}
// A part's id is not free-form: Storyline derives it from the object's GUID
// (the first eight bytes as a little-endian number, written in base 62 after
// an "R"). A picture has no other link to its file, so its file name must be
// exactly this or Storyline reports the asset as unreadable.
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export function partId(g: string): string {
  const p = g.split('-');
  let v = BigInt(`0x${p[0]}`) | (BigInt(`0x${p[1]}`) << 32n) | (BigInt(`0x${p[2]}`) << 48n);
  let out = '';
  while (v > 0n) { out = B62[Number(v % 62n)] + out; v /= 62n; }
  return `R${out}`;
}
const gv = () => `g="${guid()}" verG="${guid()}"`;
const xa = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round(v * 1000) / 1000);
// Fractions of a path's box need more places than pixels do.
const f6 = (v: number) => String(Math.round(v * 1e6) / 1e6);
// Theme references ("theme:accent1/3", or a rich-text "var(--mt-accent1-3,
// #hex)") come out as a token that themeTokensToXml turns into Storyline's
// scheme color form once the slide XML is written.
const themeToken = (r: ThemeColorRef) => `MT~${r.slot}~${r.row}`;
const hex6 = (c: string | undefined, fallback: string): string => {
  const ref = parseThemeRef(c) ?? (typeof c === 'string' && c.includes('--mt-') ? cssRefOf(c) : null);
  if (ref) return themeToken(ref);
  const m = /^#?([0-9a-f]{6})$/i.exec((c ?? '').trim()) ?? /^#?([0-9a-f]{3})$/i.exec((c ?? '').trim());
  if (!m) {
    const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(c ?? '');
    if (rgb) return [rgb[1], rgb[2], rgb[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase();
    return fallback;
  }
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return h.toUpperCase();
};

// The theme of the course being written (module state, like fontScale).
let exportTheme: Project['theme'] | undefined;
// A Midline font as Storyline names it: the theme fonts are +major (heading)
// and +minor (body), as in Storyline's own files.
function storyFont(f: string): string {
  if (f === THEME_HEADING_FONT || f.startsWith('var(--theme-heading')) return '+major';
  if (f === THEME_BODY_FONT || f === THEME_AUTO_FONT || f.startsWith('var(--theme-body')) return '+minor';
  return f;
}
// The family a font stands for, for measuring text.
function plainFont(f: string): string {
  const sf = storyFont(f);
  if (sf === '+major') return realFont(THEME_HEADING_FONT, exportTheme);
  if (sf === '+minor') return realFont(THEME_BODY_FONT, exportTheme);
  return f;
}
// Text with no font of its own: body text in the theme's body font and its
// headings in the heading font, as Midline draws it.
const THEME_AUTO_FONT = 'theme:auto';

// Storyline's form of a theme color: <schemeClr val="accent1" /> plus the
// picker variant <grad val="8" /> (rows 1 to 5 are 6 to 10) in shapes, and
// "accent1,08" in text. A color with an alpha keeps its hex (Storyline's
// pairing of a scheme color with alpha is not confirmed yet).
export function themeTokensToXml(xml: string, theme: Project['theme'] | undefined): string {
  const colors = themeColorsOf(theme);
  const hexOf = (slot: string, row: string) => (isThemeSlot(slot) ? variantHex(colors[slot], Number(row)).slice(1) : '000000');
  return xml
    .replace(/<srgbClr val="MT~([A-Za-z0-9]+)~(\d)" \/>(?!<alpha)/g, (_, slot: string, row: string) =>
      `<schemeClr val="${slot}" />${Number(row) ? `<grad val="${Number(row) + 5}" />` : ''}`)
    .replace(/#MT~([A-Za-z0-9]+)~(\d)/g, (_, slot: string, row: string) => `${slot},${String(Number(row) ? Number(row) + 5 : 0).padStart(2, '0')}`)
    .replace(/MT~([A-Za-z0-9]+)~(\d)/g, (_, slot: string, row: string) => hexOf(slot, row));
}

// The project's theme in the masters: the twelve named colors and the
// heading and body fonts. Storyline's own slots past those (control,
// custom, correct, incorrect) are kept.
export function themeMasterXml(xml: string, theme: Project['theme'] | undefined): string {
  const colors = themeColorsOf(theme);
  let out = xml.replace(/<clrLst([^>]*)>([\s\S]*?)<\/clrLst>/, (_all, attrs: string, body: string) => {
    let b = body;
    for (const slot of THEME_SLOTS) {
      const v = colors[slot].replace('#', '').toUpperCase();
      b = b.replace(new RegExp(`<${slot}><(?:srgbClr|sysClr)[^>]*\\/></${slot}>`), `<${slot}><srgbClr val="${v}" /></${slot}>`);
    }
    return `<clrLst${attrs}>${b}</clrLst>`;
  });
  const heading = theme?.fonts?.heading || theme?.fonts?.body;
  const body = theme?.fonts?.body;
  if (heading || body) {
    out = out.replace(/<fonts name="([^"]*)" major="([^"]*)" minor="([^"]*)" \/>/, (_a, name: string, major: string, minor: string) =>
      `<fonts name="${xa(body || name)}" major="${xa(heading || major)}" minor="${xa(body || minor)}" />`);
  }
  return out;
}

// ---------- fixed fragments, copied from Storyline output ----------
const LINE_STYLE_NONE = '<lineStyle w="0" scale="0.75" cap="def" join="def" dash="cstm" cmpnd="cstm"><arrow scale="0.75"><begin type="def" sz="def" /><end type="def" sz="def" /></arrow></lineStyle>';
const GRAD_NONE = `<gradOvrlyFill type="def" style="def" rot="none" angle="${BIG}" blendMode="def" alpha="-1" scale="-1" reverse="none" adjustY="-2147483648" overlayFillType="Default"><centerPt x="-1" y="-1" /><fillRect l="0" t="0" r="0" b="0" /><stops /></gradOvrlyFill>`;
const SHDW_NONE = `<shdw sz="-${BIG}" blur="-${BIG}" angle="-${BIG}" dist="-${BIG}"><preset val="cstm" mode="cstm" /><clr /></shdw>`;
const BG_DEFAULT = `<bG>${LINE_STYLE_NONE}${GRAD_NONE}${SHDW_NONE}</bG>`;
const DIAL = `<dialData dialType="None" varG="${ZERO}" defVarG="${ZERO}" updateAction="drag" increment="1" rotation="180" rotationIndicatorOffsetDegrees="0" indicatorPaintMode="Always"><values start="0" end="12" /><rotationPoint xOffset="0" yOffset="0" /></dialData>`;
const SLIDE_BG = `<lineStyle w="0" scale="1" cap="def" join="def" dash="cstm" cmpnd="cstm"><arrow scale="1"><begin type="def" sz="def" /><end type="def" sz="def" /></arrow></lineStyle><gradOvrlyFill type="def" style="def" rot="none" angle="3.4028235E+38" blendMode="def" alpha="-1" scale="-1" reverse="none" adjustY="-2147483648" overlayFillType="Default"><centerPt x="-1" y="-1" /><fillRect l="0" t="0" r="0" b="0" /><stops /></gradOvrlyFill>`;

// A block's drop shadow as Storyline writes an offset one. Sizes are slide
// pixels; opacity is alpha in thousandths of a percent.
function shadowXml(sh: ShadowSpec | undefined): string {
  if (!sh || (!sh.distance && !sh.blur)) return SHDW_NONE;
  const alpha = sh.opacity !== undefined && sh.opacity < 1 ? `<alpha val="${Math.round(Math.max(0, sh.opacity) * 100000)}" />` : '';
  return `<shdw sz="100" blur="${n(sh.blur * fontScale)}" angle="${n(sh.angle ?? 45)}" dist="${n(sh.distance * fontScale)}"><preset val="none" mode="offBr" /><clr><srgbClr val="${hex6(sh.color, '000000')}" />${alpha}</clr></shdw>`;
}
// How see-through a colour is, 0..1 (1 when it says nothing).
const alphaOf = (c: unknown): number => {
  const m = /rgba\(\s*\d+[,\s]+\d+[,\s]+\d+[,\s/]+([\d.]+)\s*\)/i.exec(String(c ?? ''));
  return m ? Math.max(0, Math.min(1, Number(m[1]))) : 1;
};
export const PANORAMA_AS_WEB = '360-degree pictures were saved as web objects: they run in the published course, not in Storyline\'s slide preview';
// Storyline's soft edges, by the name it gives each size.
const SOFT_EDGES = [1, 3, 7, 13, 33, 67];
// Its reflections: tight, half and full, each touching the object, 5 lower or
// 10 lower. "tigh5" next to "tight10" is how Storyline spells them.
const REFLECTIONS = [
  { word: 'tight', preset: 0, gap: 0, seen: true }, { word: 'tigh5', preset: 0, gap: 5, seen: true }, { word: 'tight10', preset: 0, gap: 10, seen: true },
  { word: 'half', preset: 1, gap: 0, seen: true }, { word: 'half5', preset: 1, gap: 5, seen: true }, { word: 'half10', preset: 1, gap: 10, seen: true },
  { word: 'full', preset: 2, gap: 0, seen: true }, { word: 'full5', preset: 2, gap: 5, seen: true }, { word: 'full10', preset: 2, gap: 10, seen: true }
];
// `off`: how far the word is from what the author set.
function reflectionWord(r: ReflectionSpec): { word: string; exact: boolean } {
  const scored = REFLECTIONS.map((x) => {
    const p = REFLECTION_PRESETS[x.preset].spec;
    const gap = Math.abs((r.distance - p.distance) * fontScale - x.gap);
    return { ...x, gapOff: gap, off: Math.abs(r.size - p.size) * 40 + gap, sameLook: r.size === p.size && r.opacity === p.opacity && (r.direction ?? 'below') === 'below' };
  });
  const best = scored.filter((x) => x.seen).reduce((a, x) => (x.off < a.off ? x : a));
  return { word: best.word, exact: best.sameLook && best.gapOff < 0.1 };
}
type Effects = Pick<Block, 'shadow' | 'glow' | 'softEdge' | 'reflection'>;
let otherEffects = { softEdge: 0, reflection: 0, flat: 0 }; // effects saved as the nearest one, or not at all
// `state` is the look of the state a copy is for. What a copy leaves out is as
// the object has it, so a state without the object's glow says so.
function effectsXml(b: Effects | undefined, state?: StateStyle): string {
  const { shadow, softEdge, reflection } = b ?? {};
  const glow = glowIn(b ?? {}, state);
  const shdw = shadowXml(shadow);
  if (!glow && !softEdge && !reflection && state?.glow !== null) return shdw;
  const soft = softEdge ? SOFT_EDGES.reduce((a, c) => (Math.abs(c - softEdge * fontScale) < Math.abs(a - softEdge * fontScale) ? c : a)) : 0;
  return shdw
    + (glow ? `<glow type="cstm" spread="${n(glow.size * fontScale)}"><clr><srgbClr val="${hex6(glow.color, '000000')}" />${glow.opacity < 1 ? `<alpha val="${Math.round(Math.max(0, glow.opacity) * 100000)}" />` : ''}</clr></glow>` : '<glow type="none" spread="0"><clr /></glow>')
    + (soft ? `<softEdge type="soft${soft}" spread="${soft}" />` : '<softEdge type="none" spread="0" />')
    + `<reflection type="${reflection ? reflectionWord(reflection).word : 'none'}" />`;
}
// What the report says about them, counted once for each object.
function countEffects(b: Block): void {
  const glows = b.glow || [...Object.values(b.stateStyles ?? {}), ...Object.values(b.customStates ?? {})].some((st) => st?.glow);
  if (!glows && !b.softEdge && !b.reflection) return;
  if (b.type === 'text' && !b.softEdge && !b.reflection) return;
  if (!['shape', 'button', 'image'].includes(b.type)) { otherEffects.flat++; return; }
  if (b.softEdge && !SOFT_EDGES.some((s) => Math.abs(s - b.softEdge! * fontScale) < 0.1)) otherEffects.softEdge++;
  if (b.reflection && !reflectionWord(b.reflection).exact) otherEffects.reflection++;
}
function paintBg(fill: string | null, line: string | null, lineW: number, effects?: Effects, fillAlpha = 1, state?: StateStyle): string {
  const fillXml = fill ? `<solidFill><clr><srgbClr val="${fill}" />${fillAlpha < 1 ? `<alpha val="${Math.round(fillAlpha * 100000)}" />` : ''}</clr></solidFill>` : '<noFill />';
  const lineXml = line && lineW > 0 ? `<solidLine><clr><srgbClr val="${line}" /></clr></solidLine>` : '<noLine />';
  const style = line && lineW > 0
    // Storyline draws a line w x scale slide pixels wide (w 5 scale 1
    // published at 5 px), so the width goes in as pixels at scale 1.
    ? `<lineStyle w="${n(lineW)}" scale="1" cap="flat" join="rnd" dash="sld" cmpnd="sng"><arrow scale="1"><begin type="def" sz="def" /><end type="def" sz="def" /></arrow></lineStyle>`
    : LINE_STYLE_NONE;
  return `<bG>${fillXml}${lineXml}${style}${GRAD_NONE}${effectsXml(effects, state)}</bG>`;
}

// A picture used as a fill (a slider's thumb or track, a marker's circle), as
// Storyline keeps it: its assetG is a picture in the story's media.
const pictureFill = (g: string) => `<picFill tile="false" assetG="${g}"><offset /><tile /><sourceRect l="0" t="0" r="0" b="0" /><pic><brightness /><contrast /><recolor><clr /></recolor><blend><clr /></blend></pic></picFill>`;

// ---------- text ----------
interface Run { text: string; bold: boolean; italic: boolean; underline: boolean; strike: boolean; sup: boolean; color: string; size: number; font: string; spacing?: number; link?: { to: string; id: string } }
interface Para { runs: Run[]; align: string; list: '' | 'ul' | 'ol'; before?: number; after?: number; lead?: number; bullet?: string }

// Midline's built-in score references, as the Storyline names (or plain
// numbers) they are written as on the slide being saved.
let scoreRefs: Record<string, string> = {};
let usedStandInScore = false;
// The Storyline id of a slide that a link in text leads to.
let linkedSlide: (slideId: string) => string | undefined = () => undefined;
let badLinks = 0; // links to something that is not a page, an email or a slide
let flatLinks = 0; // links in words Midline builds an object for itself
let mathCount = 0; // equations written as LaTeX text in this save
function mapScoreRefs(html: string): string {
  return html.replace(/%([A-Za-z_]\w*)%/g, (m, name: string) => {
    const to = scoreRefs[name];
    if (to === undefined) return m;
    if (to === '%Score%') usedStandInScore = true;
    return to;
  });
}

function htmlToParas(rawHtml: string, base: { color: string; size: number; font: string; align: string; bold: boolean; spacing?: number }): Para[] {
  const html = mapScoreRefs(rawHtml);
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement;
  // An equation is MathML, which Storyline text can't hold: write its LaTeX
  // between \( \) (or \[ \] on its own line) so nothing is lost.
  root.querySelectorAll('.ml-math').forEach((el) => {
    const latex = (el as HTMLElement).dataset.latex ?? el.textContent ?? '';
    const shown = (el as HTMLElement).dataset.display === '1' ? `\\[${latex}\\]` : `\\(${latex}\\)`;
    el.replaceWith(doc.createTextNode(shown));
    mathCount++;
  });
  const paras: Para[] = [];
  let cur: Para | null = null;
  let lead = 0; // the indent of the list being walked, px
  let bullet: string | null = null; // its bullet character, when not a dot
  const open = (align: string, list: Para['list'], el?: HTMLElement) => {
    const px = (v: string | undefined) => (v && v.endsWith('px') ? parseFloat(v) || 0 : 0);
    cur = { runs: [], align, list, before: px(el?.style.marginTop), after: px(el?.style.marginBottom), ...(list && lead ? { lead } : {}), ...(list === 'ul' && bullet ? { bullet } : {}) };
    paras.push(cur); return cur;
  };
  // A family that names its own weight ("Gotham Black") is not also bold.
  const heavyName = (font: string) => (weightFromName(font) ?? 400) >= 600;
  // Headings are drawn larger than the box's own size (.text-content h1 and on).
  const HEADING_EM: Record<string, number> = { H1: 2, H2: 1.6, H3: 1.3, H4: 1.1, H6: 0.85 };
  const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE']);

  const walk = (node: Node, st: Omit<Run, 'text'>, align: string, list: Para['list']) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ');
      if (!text.trim() && !(cur && cur.runs.length)) return;
      (cur ?? open(align, list)).runs.push({ ...st, text });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag === 'BR') { (cur ?? open(align, list)).runs.push({ ...st, text: '\n' }); return; }
    const next = { ...st };
    if (tag === 'STRONG' || tag === 'B' || /^H[1-6]$/.test(tag)) next.bold = true;
    if (HEADING_EM[tag]) next.size = Math.round(st.size * HEADING_EM[tag] * 100) / 100;
    if (tag === 'EM' || tag === 'I') next.italic = true;
    if (tag === 'U') next.underline = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') next.strike = true;
    if (tag === 'SUP') next.sup = true;
    const s = el.style;
    if (tag === 'A' && el.hasAttribute('href')) {
      const slide = slideLink(el.getAttribute('href'));
      const jump = slide && typeof slide === 'object' ? linkedSlide(slide.slideId) : undefined;
      const to = !slide ? linkAddress(el.getAttribute('href')) : typeof slide === 'string' ? `slide:${slide}` : jump ? `slide:${jump}` : null;
      next.underline = true;
      if (to) next.link = { to, id: guid() }; else badLinks++;
      if (!s.color) next.color = '0000EE'; // a browser's own link blue, which the course shows
    }
    if (s.color) next.color = hex6(s.color, next.color);
    if (s.fontSize && s.fontSize.endsWith('px')) next.size = parseFloat(s.fontSize);
    if (s.fontFamily) {
      const ff = s.fontFamily.trim();
      next.font = ff.startsWith('var(--theme-heading') ? THEME_HEADING_FONT : ff.startsWith('var(--theme-body') ? THEME_BODY_FONT : ff.split(',')[0].replace(/["']/g, '').trim();
    } else if (/^H[1-6]$/.test(tag) && st.font === THEME_AUTO_FONT && (exportTheme?.fonts?.heading || exportTheme?.fonts?.body)) next.font = THEME_HEADING_FONT;
    // A weight that only repeats the family's name ("Gotham Black" is 900)
    // is not bold on top; whatever bold surrounds it stays as it is.
    if (s.fontWeight && !(heavyName(next.font) && Number(s.fontWeight) === weightFromName(next.font))) next.bold = s.fontWeight === 'bold' || Number(s.fontWeight) >= 600;
    if (s.letterSpacing && s.letterSpacing.endsWith('px')) next.spacing = parseFloat(s.letterSpacing) || 0;
    const nextAlign = s.textAlign || align;
    const nextList: Para['list'] = tag === 'UL' ? 'ul' : tag === 'OL' ? 'ol' : list;
    const outerLead = lead;
    const outerBullet = bullet;
    if ((tag === 'UL' || tag === 'OL') && s.paddingLeft.endsWith('px')) lead = parseFloat(s.paddingLeft) || 0;
    if (tag === 'UL') bullet = bulletFromCss(s.listStyleType);
    if (BLOCKS.has(tag)) { cur = null; open(nextAlign, tag === 'LI' ? nextList : '', el); }
    el.childNodes.forEach((c) => walk(c, next, nextAlign, nextList));
    lead = outerLead;
    bullet = outerBullet;
    if (BLOCKS.has(tag)) cur = null;
  };
  walk(root, { bold: base.bold, italic: false, underline: false, strike: false, sup: false, color: base.color, size: base.size, font: base.font, ...(base.spacing ? { spacing: base.spacing } : {}) }, base.align, '');
  return paras.filter((p) => p.runs.length);
}

// How a paragraph's lines are spaced in the file: the rule, the line height it
// comes to and the font's own (single) one, both as a multiple of the size.
function lineOf(p: Para, lineHeight?: number): { rule: 'multiple' | 'atLeast'; line: number; single: number } {
  const single = singleLineHeight(p.runs[0]?.font ? plainFont(p.runs[0].font) : undefined);
  const ratio = (lineHeight ?? single) / single;
  // Some fonts are tall by themselves (Space Mono is 1.48), so a normal line
  // height can be well under single spacing.
  if (ratio >= 0.7 && ratio <= 1.3) return { rule: 'multiple', line: Math.abs(ratio - 1) < 0.015 ? single : lineHeight!, single };
  return lineHeight! > 1.4 ? { rule: 'atLeast', line: Math.max(lineHeight!, single), single } : { rule: 'multiple', line: single, single };
}

// lineHeight is the author's line spacing as a multiple of the font size.
// Storyline's "at least" rule takes the full line height in points, the form
// seen in real files (16.8 for 14pt text).
function documentXml(paras: Para[], lineHeight?: number): string {
  const just = (a: string) => (a === 'center' ? 'Center' : a === 'right' ? 'Right' : 'Left');
  // Single spacing in Storyline is the font's own line height, so the line
  // height is written as a multiple of that (20 = single). A height far
  // from the font's own is pinned in points instead.
  const spacing = (p: Para) => {
    const { rule, line, single } = lineOf(p, lineHeight);
    return rule === 'atLeast'
      ? `LineSpacingRule="AtLeast" LineSpacing="${n(fontPt(Math.max(1, ...p.runs.map((r) => r.size)) * line))}"`
      : `LineSpacingRule="Multiple" LineSpacing="${n((20 * line) / single)}"`;
  };
  const blocks = paras.map((p, pi) => {
    const listType = p.list === 'ul' ? 'Bullet' : p.list === 'ol' ? 'ListNumberedAsArabic' : 'None';
    const fmt = p.list === 'ol' ? 'Period' : 'Plain';
    // A list's indent: Storyline starts the text about 2/3 of the leading
    // margin in (see the importer), so the margin is 1.5 times the indent.
    const leadPt = p.lead ? n(p.lead * 1.5 * fontScale) : '0';
    const style = `<Style LeadingMargin="${leadPt}" FirstLineMargin="0" Justification="${just(p.align)}" ListLevel="1" ${spacing(p)} SpacingBefore="${n(fontPt(p.before ?? 0))}" SpacingAfter="${n(fontPt(p.after ?? 0))}"><ListStyle ListType="${listType}" ListTypeFormat="${fmt}" Start="0" Color="#000000,00" BulletChar="${xa(bulletToStory(p.bullet).char)}" BulletFont="${bulletToStory(p.bullet).font}"><BulletPicture Size="0x0" /></ListStyle></Style>`;
    // Storyline ends every paragraph but the last with a line-feed in its
    // final run; without it the paragraphs run together on one line.
    const runs = pi < paras.length - 1 && p.runs.length ? [...p.runs.slice(0, -1), { ...p.runs[p.runs.length - 1], text: `${p.runs[p.runs.length - 1].text}\n` }] : p.runs;
    const spans = runs.map((r) => {
      const c = `#${r.color}`;
      const b = (v: boolean) => (v ? 'True' : 'False');
      return `<Span Text="${xa(r.text).replace(/\n/g, '&#xA;')}"><Style FontFamily="${xa(storyFont(r.font))}" FontSize="${n(fontPt(r.size))}" FontIsBold="${b(r.bold)}" FontIsItalic="${b(r.italic)}" ${r.link ? '' : `FontIsUnderline="${b(r.underline)}" `}FontIsStrikeout="${b(r.strike)}" ForegroundColor="${c}" Elevation="${r.sup ? 'Superscript' : 'Normal'}" DisplayCase="AsIs" LinkColor="${c}"${r.link ? ` LinkId="${r.link.id}"` : ''}${r.spacing ? ` Spacing="${n(fontPt(r.spacing))}"` : ''} /></Span>`;
    }).join('');
    return `<Block>${style}${spans}</Block>`;
  }).join('');
  return `<Document xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Content>${blocks}</Content></Document>`;
}
const plainOf = (paras: Para[]) => paras.map((p) => p.runs.map((r) => r.text).join('')).join('\n');

// The small picture the Resources tab shows next to a packed file: a plain
// page. Left out where no canvas is available.
function resourceIcon(): string {
  try {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const x = c.getContext('2d');
    if (!x) return '';
    x.fillStyle = '#FFFFFF'; x.strokeStyle = '#6B7280'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(8, 3.5); x.lineTo(19, 3.5); x.lineTo(25, 9.5); x.lineTo(25, 28.5); x.lineTo(8, 28.5); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(19, 3.5); x.lineTo(19, 9.5); x.lineTo(25, 9.5); x.stroke();
    const b64 = c.toDataURL('image/png').split(',')[1];
    return b64 ? `<Icon>${b64}</Icon>` : '';
  } catch { return ''; }
}

// ---------- motion paths ----------
// A line motion path is an object of its own that draws nothing: it names the
// shape it moves, and its <loc> is the move (r - l across, b - t down). A Move
// trigger plays it.
// Storyline's own easing codes on a motion path. Each was opened in a real
// Storyline (Dec 2026): lin, quad, cubic, quar, quin, bnce, sine and circ
// open; quart, back, elastic, elas and expo make it call the whole file
// corrupt. Midline's ease families without a Storyline code are saved as the
// nearest one that opens (and reported).
const EASE_OUT: Record<string, string> = { power1: 'quad', power2: 'cubic', power3: 'quar', power4: 'quin', sine: 'sine', circ: 'circ', bounce: 'bnce', expo: 'quin' };
const EASE_NEAREST: Record<string, string> = { expo: 'a quintic one', back: 'a cubic one', elastic: 'a cubic one' };
// An arc path is a box w long and h deep that starts at its top-left corner:
// rot turns the box about its center so that corner stays on the object and
// the far top corner is where the object ends. h = b - t is signed: its sign
// picks the side the arc bows to and its size is the depth (checked against
// Storyline's published output, Dec 2026; dir is "d" in every file seen). The
// box keeps b < t for a negative depth, as Storyline's own files do.
export function arcBox(vx: number, vy: number, depth = ARC_DEPTH): { rot: number; l: number; t: number; r: number; b: number } {
  const w = Math.hypot(vx, vy) || 1, h = w * depth;
  const rot = Math.atan2(vy, vx);
  const c = Math.cos(rot), s = Math.sin(rot);
  const cx = (w / 2) * c - (h / 2) * s, cy = (w / 2) * s + (h / 2) * c;
  return { rot: rot * 180 / Math.PI, l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
// A circle path (shapePath shapeType="cir") is a w x h box turned rot
// degrees about its center. Storyline's player starts the object at the top
// of the ellipse and goes round clockwise, so the center sits h/2 down the
// turned box from the object (checked on 5 published circles, Dec 2026).
// Midline's circle starts at the object and its vector is the far side, so
// the center is half the vector away and rot turns "down" onto the vector.
export function circleBox(vx: number, vy: number): { rot: number; l: number; t: number; r: number; b: number } {
  const d = Math.hypot(vx, vy) || 1;
  let rot = Math.atan2(-vx, vy) * 180 / Math.PI;
  if (rot < 0) rot += 360;
  const cx = vx / 2, cy = vy / 2;
  return { rot, l: cx - d / 2, t: cy - d / 2, r: cx + d / 2, b: cy + d / 2 };
}
// A curve or freeform path (customPath pathType="curve" | "free"): its <loc>
// is the box round every point, the object's own spot (0, 0) included, and
// <pts> are the points as fractions of that box. Storyline plays freeform as
// straight lines through them and curve as the Catmull-Rom curve Midline
// draws (both checked against published courses, Dec 2026). The first point
// is the object, so the path starts where the object is.
export function customPathBox(points: { x: number; y: number }[]): { l: number; t: number; r: number; b: number; pts: { x: number; y: number }[] } {
  const all = [{ x: 0, y: 0 }, ...points];
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const l = Math.min(...xs), t = Math.min(...ys);
  const w = Math.max(...xs) - l || 1, h = Math.max(...ys) - t || 1;
  return { l, t, r: l + w, b: t + h, pts: all.map((p) => ({ x: (p.x - l) / w, y: (p.y - t) / h })) };
}
function linePathXml(ctx: Ctx, b: Block, pathG: string, z: number, totalMs: number): string {
  const m = b.motion!;
  const custom = m.preset === 'curve' || m.preset === 'freeform' ? customPathBox(m.points && m.points.length ? m.points : [m.vector]) : null;
  const arc = m.preset === 'arc' ? arcBox(m.vector.x, m.vector.y, m.depth ?? ARC_DEPTH) : null;
  const cir = m.preset === 'circle' ? circleBox(m.vector.x, m.vector.y) : null;
  const box = arc ?? cir ?? custom;
  const tag = arc ? 'arcPath' : cir ? 'shapePath' : custom ? 'customPath' : 'linePath';
  // Storyline writes rot="-1" for an unturned path.
  const turn = arc?.rot ?? cir?.rot ?? 0;
  const rotAttr = Math.abs(turn) > 1e-6 && Math.abs(turn - 360) > 1e-6 ? n(turn) : '-1';
  const dirAttr = custom ? `pathType="${m.preset === 'curve' ? 'curve' : 'free'}"` : cir ? 'shapeType="cir"' : `dir="${arc ? 'd' : Math.abs(m.vector.y) > Math.abs(m.vector.x) ? (m.vector.y < 0 ? 'u' : 'd') : m.vector.x < 0 ? 'l' : 'r'}"`;
  // "back.out(1.7)": the family, then the direction with its parameters.
  const [name, rawDir = ''] = (m.ease || 'power2.inOut').split('.');
  const dir = rawDir.replace(/\(.*$/, '');
  const type = EASE_OUT[name] ?? (name === 'back' || name === 'elastic' ? 'cubic' : undefined);
  if (EASE_NEAREST[name]) warn(ctx, `"${b.name ?? b.type}": its ${name} easing has no Storyline form, so its motion path was saved with ${EASE_NEAREST[name]}`);
  const ease = type ? `easingDir="${dir === 'in' ? 'in' : dir === 'out' ? 'out' : 'inOut'}" easingType="${type}"` : 'easingDir="none" easingType="lin"';
  const start = Math.max(0, Math.round((b.timing?.start ?? 0) * 1000));
  const end = b.timing?.end !== undefined ? Math.round(b.timing.end * 1000) : totalMs;
  return `<${tag} g="${pathG}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="" id="1" name="${arc ? 'Arc' : cir ? 'Circle' : custom ? (m.preset === 'curve' ? 'Curve' : 'Freeform') : 'Line'} Motion Path" state="106759" zOrder="${z}" editCtx="Normal" initState="" handCur="true" rot="${rotAttr}" acc="true" autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" shapeG="${ctx.blockG.get(b.id)}" aniDur="PT${n(m.duration || 0.5)}S" reverse="${m.reverse ? 'true' : 'false'}" autoReverse="${m.autoReverse ? 'true' : 'false'}" relativeStart="${m.relativeStart ? 'true' : 'false'}" orientShape="${m.orient ? 'true' : 'false'}" originLocked="false" ${ease} ${dirAttr}>`
    + `<tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="2"><txtTmCtx ${gv()} start="${start}" dur="${Math.max(250, end - start)}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="${b.timing?.end === undefined}" assetStart="0" name="" /></tmCtxLst><childLst /><trigLst /><stateLst />`
    + `<bG><lineStyle w="0" scale="1" cap="def" join="def" dash="cstm" cmpnd="cstm"><arrow scale="1"><begin type="def" sz="def" /><end type="def" sz="def" /></arrow></lineStyle>${GRAD_NONE}<shdw sz="-3.4028235E+38" blur="-3.4028235E+38" angle="-3.4028235E+38" dist="-3.4028235E+38"><preset val="cstm" mode="cstm" /><clr /></shdw></bG>`
    + `<sldSz w="${ctx.w}" h="${ctx.h}" />${box ? `<loc l="${n(box.l)}" t="${n(box.t)}" r="${n(box.r)}" b="${n(box.b)}" />` : `<loc l="0" t="0" r="${n(m.vector.x)}" b="${n(m.vector.y)}" />`}<animEffect />${hLink}${propBag()}${DIAL}<textMargin l="-1" t="-1" r="-1" b="-1" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><hLinkLst />${custom ? `<pts>${custom.pts.map((p) => `<pt x="${f6(p.x)}" y="${f6(p.y)}" />`).join('')}</pts>` : ''}</${tag}>`;
}

// ---------- animation ----------
// One effect, for <entr> or <exit>. Storyline names a fly or wipe by the
// side it comes from (entrance) or goes to (exit); Midline's direction is
// the way the object travels on entrance, and an exit runs it backwards, so
// the same side mapping serves both (checked by the import reading it back).
function effectXml(a: AnimSpec, exit = false): string {
  const dur = `PT${n(a.duration || 0.75)}S`;
  const common = `dur="${dur}" lvl="none" easingDir="none" easingType="lin"`;
  const side = (d: string | undefined, fallback: string) => ({ up: 'b', down: 't', left: 'r', right: 'l' } as Record<string, string>)[d ?? ''] ?? fallback;
  switch (a.type) {
    case 'slide': case 'slideUp': case 'slideDown': case 'slideLeft': case 'slideRight':
      // Storyline's own fly entrances ease out and its fly exits ease in.
      return `<fly dur="${dur}" lvl="none" easingDir="${exit ? 'in' : 'out'}" easingType="cubic" dir="${side(a.direction ?? ({ slideDown: 'down', slideLeft: 'left', slideRight: 'right' } as Record<string, string>)[a.type], 'b')}" />`;
    // Storyline's float directions are "asc" and "des"; "desc" makes it
    // call the whole file corrupt (checked in a real Storyline, Dec 2026).
    case 'rise': return `<float ${common} dir="${a.direction === 'down' ? 'des' : 'asc'}" />`;
    case 'wipe': case 'wipeUp': return `<wipe ${common} dir="none" wd="${side(a.direction, a.type === 'wipeUp' ? 'b' : 'l')}" />`;
    case 'grow': return `<growShrink ${common} dir="none" />`;
    case 'zoom': return `<zoom ${common} vp="shp" />`;
    // Storyline calls the slide invalid unless these carry dir="none" too.
    case 'spin': return `<spin ${common} dir="none" amt="full" sd="clock" />`;
    case 'bounceIn': return `<bounce ${common} />`;
    case 'swivel': return `<swivel ${common} dir="none" />`;
    default: return `<fade ${common} dir="none" />`;
  }
}

// An object's entrance and exit effects (Storyline keeps one of each).
function animXml(timing: BlockTiming | undefined, byParagraph = false): string {
  const on = (a: AnimSpec | undefined) => (a && a.type !== 'none' ? a : undefined);
  const entr = on(timing?.animIn), exit = on(timing?.animOut);
  if (!entr && !exit) return '<animEffect />';
  return `<animEffect>${entr ? `<entr>${byParagraph ? effectXml(entr).replace('lvl="none"', 'lvl="txt1"') : effectXml(entr)}</entr>` : ''}${exit ? `<exit>${effectXml(exit, true)}</exit>` : ''}</animEffect>`;
}

// ---------- export context ----------
interface Ctx {
  project: Project;
  // Built-in variable name to its g in the shell's story.xml.
  builtInG?: Map<string, string>;
  w: number; h: number;
  warnings: Map<string, number>;
  kept: Map<string, number>;
  slideG: Map<string, string>;
  layerG: Map<string, string>;
  blockG: Map<string, string>;
  varG: Map<string, string>;
  media: Map<string, { g: string; file: string; bytes: Uint8Array; hash: string; name: string }>; // by hash
  slideMedia: Set<string>; // media files used by the slide being written
  audio: Map<string, AudioAsset>; // by hash of the MP3
  blockAudio: Map<string, AudioAsset>; // audio resolved for the slide being written, by block id
  videos: Map<string, VideoAsset>; // by hash of the MP4
  webObjects: { g: string; file: string; bytes: Uint8Array; hash: string; name: string }[];
  looseFiles: Map<string, Uint8Array>; // media files with no asset entry (web object thumbnails)
  slideRelIds: Map<string, string>;    // media file -> the rel id a slide must use for it
  blockVideo: Map<string, VideoAsset>;
  webVideos: Map<string, string>;     // block id -> YouTube or Vimeo embed address
  question: { layers: string } | null; // the quiz question on the slide being written, if any
  extraLayers: string;   // layers made for tabs on this slide
  addedLayers: number;   // how many layers this slide has gained
  showOnStart: string[]; // layers to show when the slide starts (a tab set's first panel)
  // The course's one quiz, made when a result slide is written. Storyline
  // names its score variables from the quiz id.
  quiz: { g: string; resultSlideG: string; score: string; scorePct: string; pass: string; passPct: string } | null;
  hasResults: boolean;          // the project has a results block somewhere
  keep?: StoryKeep;
  questionSlides: string[];     // slide ids (ours) that hold a question, in order
  resultTrigs: string;          // result-slide triggers for the slide being written
  isResultSlide: boolean;
  bridgeVars: Set<string>; // variables this slide's web objects use
  extraVars: { g: string; name: string; dataType?: 'text' | 'num' | 'bool'; val?: string; emptyIfZero?: boolean }[];
  textTests?: number;                  // MidlineTest variables made for text conditions
  numericVarIds: Set<string>; // number variables a numeric entry field writes to // text variables that text-entry fields write to
  musicG?: string;             // the background audio's playlist, in a new file
  onResultSlide: boolean;      // the slide being written holds the results block
  needsScore: boolean;   // something shows the score, so a Score variable is kept
  scoreG: string;        // that variable's id
  questionCount: number;
  hotspotAreas: Map<string, string>; // hotspot block id -> its shape, for the slide's hotspot question
  groupKids: Map<string, string[]>; // a group's id -> the blocks written in its place
  shapeGs?: Map<string, string[]>;  // block id -> the objects written for it, on a slide with its own focus order
  slideIntrG: Map<string, string>;  // slide id -> the id of its freeform question object (Slide.question)
  jumps?: Map<string, string>;      // question in a bank -> its draw slide, which jumps go to
  currentSlideId: string;           // the slide whose triggers are being written
  // For the slide being written:
  cueNum: Map<string, { id: number; ms: number; name: string }>; // cue id -> its marker
  pathG: Map<string, string>;  // block id -> its motion path object
  emphG: Map<string, string>;  // block id -> its emphasis animation
  holding?: boolean;           // writing a trigger that is as it was in the file
}
// One narration clip as Storyline stores it: the MP3, what it decodes to, and
// an optional caption file.
interface AudioAsset {
  g: string; file: string; bytes: Uint8Array; hash: string; name: string;
  ms: number; sampleCnt: number; rate: number;
  vtt: { g: string; file: string; bytes: Uint8Array; hash: string; name: string } | null;
}
// One video as Storyline stores it: MP4 bytes in a .mpeg file, its size and
// length, a poster picture and an optional caption file.
interface VideoAsset {
  g: string; file: string; bytes: Uint8Array; hash: string; name: string;
  ms: number; w: number; h: number; thumbG: string | null;
  vtt: { g: string; file: string; bytes: Uint8Array; hash: string; name: string } | null;
}
const warn = (ctx: Ctx, msg: string) => {
  if (!ctx.holding) { ctx.warnings.set(msg, (ctx.warnings.get(msg) ?? 0) + 1); return; }
  const held = ctx.keep!.held;
  held.set(ctx.currentSlideId, [...(held.get(ctx.currentSlideId) ?? []), msg]);
};
// Things kept in another form that still works (scripts that play when
// published): listed apart from the warnings, since nothing needs fixing.
const keep = (ctx: Ctx, msg: string) => ctx.kept.set(msg, (ctx.kept.get(msg) ?? 0) + 1);

// `shown`: the size the picture is shown at. An SVG with only a viewBox
// loads tiny (Chrome gives an 850 x 1200 character 106 x 150), so an SVG is
// drawn at twice the shown size instead; a photo keeps its own pixels.
async function toPng(src: string, shown?: { w: number; h: number }): Promise<Uint8Array | null> {
  try {
    if (/^data:image\/png;base64,/.test(src)) {
      const bin = atob(src.split(',')[1]);
      return Uint8Array.from(bin, (c) => c.charCodeAt(0));
    }
    // Everything else is redrawn as PNG, the one picture type confirmed in
    // Storyline's media list.
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image')); img.src = src; });
    const c = document.createElement('canvas');
    const nw = img.naturalWidth || 300, nh = img.naturalHeight || 150;
    const svg = /^data:image\/svg\+xml/i.test(src) || /\.svg(\?|#|$)/i.test(src);
    const k = svg && shown ? Math.min(4096 / Math.max(nw, nh), Math.max(1, (2 * shown.w) / nw, (2 * shown.h) / nh)) : 1;
    c.width = Math.round(nw * k); c.height = Math.round(nh * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const bin = atob(c.toDataURL('image/png').split(',')[1]);
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

// A slide's background (colour, gradient or picture) drawn at slide size.
// Storyline keeps its own backgrounds on the slide master, so the reliable way
// to carry one across is a full-slide picture at the back of the base layer.
async function backgroundPng(bg: SlideBackground, w: number, h: number): Promise<string | null> {
  try {
    // The picture is stretched to the slide, so a flat colour or a smooth
    // gradient needs very few pixels; only a real picture is drawn full size.
    const k = bg.type === 'color' ? 64 / w : bg.type === 'gradient' ? Math.min(1, 640 / w) : Math.min(1, 1920 / w);
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    if (bg.type === 'color') {
      g.fillStyle = bg.color || '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    } else if (bg.type === 'gradient') {
      // Same geometry as CSS linear-gradient(angle).
      const a = ((bg.angle ?? 135) * Math.PI) / 180;
      const dx = Math.sin(a), dy = -Math.cos(a);
      const len = (Math.abs(c.width * dx) + Math.abs(c.height * dy)) / 2;
      const grad = g.createLinearGradient(c.width / 2 - dx * len, c.height / 2 - dy * len, c.width / 2 + dx * len, c.height / 2 + dy * len);
      grad.addColorStop(0, bg.from || '#3ddc97'); grad.addColorStop(1, bg.to || '#0b1f17');
      g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
    } else {
      if (!bg.src) return null;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image')); img.src = bg.src!; });
      const iw = img.naturalWidth || 300, ih = img.naturalHeight || 150;
      if (bg.fit === 'tile') {
        g.fillStyle = g.createPattern(img, 'repeat')!; g.scale(k, k); g.fillRect(0, 0, w, h);
      } else {
        const r = bg.fit === 'contain' ? Math.min(c.width / iw, c.height / ih) : Math.max(c.width / iw, c.height / ih);
        g.drawImage(img, (c.width - iw * r) / 2, (c.height - ih * r) / 2, iw * r, ih * r);
      }
    }
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function mediaFor(ctx: Ctx, src: string, name: string, shown?: { w: number; h: number }): Promise<string | null> {
  const bytes = await toPng(src, shown);
  if (!bytes) return null;
  const hash = md5(bytes);
  let m = ctx.media.get(hash);
  if (!m) {
    const g = guid();
    m = { g, file: `${partId(g)}.png`, bytes, hash, name: `${name.replace(/[\\/:*?"<>|]/g, '_') || 'Picture'}.png` };
    ctx.media.set(hash, m);
  }
  ctx.slideMedia.add(m.file);
  return m.g;
}

// Width and height of a PNG, from its header.
const pngSize = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return b.length > 24 ? { w: v.getUint32(16), h: v.getUint32(20) } : null; };

interface PictureXml { geom: string; crop: string; format: string; flipH: boolean; flipV: boolean }
const PIC_FORMAT_PLAIN = '<picFormat><offset /><tile /><sourceRect l="0" t="0" r="0" b="0" /><pic><brightness /><contrast /><recolor><clr /></recolor><blend><clr /></blend></pic></picFormat>';

// The part of the picture that shows, in its own pixels, and the box it
// fills. Storyline always stretches a picture to its box, so "fill the box"
// is a crop and "show all" is a smaller box.
function pictureFrame(p: ImageProps, look: PictureLook | undefined, size: { w: number; h: number } | null, box: { x: number; y: number; w: number; h: number }): { rect: [number, number, number, number] | null; box: { x: number; y: number; w: number; h: number } } {
  const c = cleanCrop(look?.crop);
  if (!size || (!c && p.fit === 'fill')) return { rect: null, box };
  let l = (c?.l ?? 0) * size.w, t = (c?.t ?? 0) * size.h, r = size.w - (c?.r ?? 0) * size.w, b = size.h - (c?.b ?? 0) * size.h;
  const shape = (r - l) / (b - t), want = box.w / box.h;
  const off = Math.abs(shape / want - 1) > 0.01;
  if (off && p.fit === 'cover') {
    if (shape > want) { const cut = ((r - l) - (b - t) * want) / 2; l += cut; r -= cut; }
    else { const cut = ((b - t) - (r - l) / want) / 2; t += cut; b -= cut; }
  } else if (off && p.fit === 'contain') {
    const w = shape > want ? box.w : box.h * shape, h = shape > want ? box.w / shape : box.h;
    box = { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }
  return { rect: c || (off && p.fit === 'cover') ? [l, t, r, b] : null, box };
}

function pictureXml(ctx: Ctx, p: ImageProps, look: PictureLook | undefined, assetG: string, box: { x: number; y: number; w: number; h: number }): PictureXml {
  const bytes = [...ctx.media.values()].find((m) => m.g === assetG)?.bytes;
  const { rect } = pictureFrame(p, look, bytes ? pngSize(bytes) : null, box);
  let crop = '';
  if (rect) {
    const [l, t, r, b] = rect;
    crop = `<crop scaleX="${n((look?.flipH ? -1 : 1) * box.w / (r - l))}" scaleY="${n((look?.flipV ? -1 : 1) * box.h / (b - t))}"><rect l="${n(l)}" t="${n(t)}" r="${n(r)}" b="${n(b)}" /></crop>`;
  }
  let geom = '';
  const corners = look?.corners;
  if (p.clipNodes?.length || p.clipPoints || (p.clipKind && p.clipKind !== 'ellipse')) warn(ctx, 'a picture clipped to a shape other than an oval or rounded corners was saved as a rectangle; use Crop to Shape in Storyline');
  else if (p.clipKind === 'ellipse') geom = '<oval vertexSet="false" />';
  else if (corners && corners[0] === corners[1]) geom = `<roundRect vertexSet="true" radius="${n(corners[0])}" />`;
  else if (corners) geom = `<roundDiagCorner vertexSet="false" l="${n(corners[0])}" r="${n(corners[1])}" />`;
  const rc = look?.recolor;
  let format = PIC_FORMAT_PLAIN;
  if (rc || look?.brightness || look?.contrast || look?.blend) {
    const clr = (c: string | undefined) => `<clr><srgbClr val="${hex6(c, '000000')}" /></clr>`;
    // Only names Storyline itself was seen to write. A dark or light preset
    // needs one of the six accents.
    const shade = rc?.kind === 'dark' ? 'Dark' : 'Light';
    const accent = /^theme:accent([1-6])$/.exec(rc?.color ?? '')?.[1];
    const name = !rc ? '' : rc.kind === 'grayscale' ? 'Grayscale' : rc.kind === 'color' ? 'Custom' : rc.preset ?? (accent ? `Accent${accent}${shade}` : 'Custom');
    if (name === 'Custom' && rc && rc.kind !== 'color') warn(ctx, 'a picture recolored in a dark or light shade that is not one of the theme accents was saved as one plain color');
    const recolor = !name ? '<recolor><clr /></recolor>' : `<recolor val="${name}">${name === 'Custom' ? clr(rc!.color) : '<clr />'}</recolor>`;
    const level = (tag: string, v: number | undefined) => (v ? `<${tag} val="Custom" level="${Math.round(v)}" />` : `<${tag} />`);
    const blend = look?.blend ? `<blend mode="${look.blend.mode === 'multiply' ? 'mult' : 'ovrly'}">${clr(look.blend.color)}</blend>` : '<blend><clr /></blend>';
    format = PIC_FORMAT_PLAIN.replace(/<pic>.*<\/pic>/, `<pic>${level('brightness', look?.brightness)}${level('contrast', look?.contrast)}${recolor}${blend}</pic>`);
  }
  return { geom: geom && `<prstGeom>${geom}</prstGeom>`, crop, format, flipH: !!look?.flipH, flipV: !!look?.flipV };
}

// A picture turned over has its box written the wrong way round.
export const flipLoc = (xml: string, h: boolean, v: boolean) => xml.replace(/<loc l="([^"]*)" t="([^"]*)" r="([^"]*)" b="([^"]*)"/, (_, l, t, r, b) => `<loc l="${h ? r : l}" t="${v ? b : t}" r="${h ? l : r}" b="${v ? t : b}"`);

// ---------- audio ----------
// Sample rate from the first MPEG audio frame header (after any ID3 tag).
function mp3Rate(b: Uint8Array): number {
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  for (; i < b.length - 3; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const version = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3, idx = (b[i + 2] >> 2) & 3;
    if (version === 1 || layer === 0 || idx === 3 || (b[i + 2] >> 4) === 15) continue;
    return [44100, 48000, 32000][idx] / (version === 3 ? 1 : version === 2 ? 2 : 4);
  }
  return 44100;
}

// Storyline keeps audio as MP3 and records what it decodes to (it works from a
// mono 16-bit WAV: sample count, byte size, a 78-byte header). Anything that
// is not MP3 already is re-encoded.
async function audioFor(ctx: Pick<Ctx, 'audio' | 'slideMedia'>, src: string, name: string, captions: string | null): Promise<AudioAsset | null> {
  try {
    const res = await fetch(src);
    const raw = new Uint8Array(await res.arrayBuffer());
    const mime = (res.headers.get('content-type') || /^data:([^;,]+)/.exec(src)?.[1] || '').toLowerCase();
    const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    let decoded: AudioBuffer;
    try { decoded = await ac.decodeAudioData(raw.slice().buffer); } finally { void ac.close(); }
    let bytes = raw;
    if (!/mpeg|mp3/.test(mime)) {
      const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 44100)), 44100);
      const node = off.createBufferSource();
      node.buffer = decoded; node.connect(off.destination); node.start();
      const mono = (await off.startRendering()).getChannelData(0);
      bytes = new Uint8Array(await encodeMp3(mono, 44100, 128).arrayBuffer());
    }
    const hash = md5(bytes);
    let a = ctx.audio.get(hash);
    if (!a) {
      const g = guid();
      const rate = mp3Rate(bytes);
      const clean = (name.replace(/[\\/:*?"<>|]/g, '_').replace(/\.mp3$/i, '') || 'Audio');
      let vtt: AudioAsset['vtt'] = null;
      const text = captions?.trim() ? captions : null;
      if (text) {
        const vb = new TextEncoder().encode(`\uFEFF${text.replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n')}`);
        const vg = guid();
        vtt = { g: vg, file: `${partId(vg)}.vtt`, bytes: vb, hash: md5(vb), name: `${clean}.vtt` };
      }
      a = { g, file: `${partId(g)}.mp3`, bytes, hash, name: `${clean}.mp3`, ms: Math.max(250, Math.round(decoded.duration * 1000)), sampleCnt: Math.round(decoded.duration * rate), rate, vtt };
      ctx.audio.set(hash, a);
    }
    ctx.slideMedia.add(a.file);
    if (a.vtt) { ctx.slideMedia.add(a.vtt.file); }
    return a;
  } catch {
    return null;
  }
}

// A clip's entry in the asset lists of story.xml and theme.xml.
function audioAssetXml(c: AudioAsset, now: string): string {
  const file = `C:\\Midline\\${xa(c.name)}`;
  const cc = c.vtt ? ` ClosedCaptionsAssetGuid="${c.vtt.g}" hasClosedCaptions="true"` : ' hasClosedCaptions="false"';
  return `<audio g="${c.g}" verG="${guid()}" type="Mp3" displayName="${xa(c.name)}" origFile="${file}" source="${file}" useCnt="0" bytes="${c.bytes.length}" modDT="${now}" addDT="${now}"${cc} origBytes="${c.bytes.length}" origModDT="${now}"><langAltText /><md5Checksum><stream>${c.hash}</stream><source>${c.hash}</source></md5Checksum><props valid="true" file="${file.replace(/\.mp3$/, '.wav')}" bytes="${c.sampleCnt * 2 + 78}" channels="1" samples="${c.rate}" bits="${c.sampleCnt * 2}" sampleCnt="${c.sampleCnt}" startPt="78" mp3="false" origFile="${file}" /></audio>`;
}

// Clips for a file that is being saved over: their entries and their bytes.
export async function audioAssets(list: { src: string; name: string }[]): Promise<({ g: string; path: string; bytes: Uint8Array; xml: string } | null)[]> {
  const ctx = { audio: new Map<string, AudioAsset>(), slideMedia: new Set<string>() };
  const now = new Date().toISOString().replace('Z', '0000+00:00');
  const out = [];
  for (const x of list) {
    const a = await audioFor(ctx, x.src, x.name, null);
    out.push(a && { g: a.g, path: `story/media/${a.file}`, bytes: a.bytes, xml: audioAssetXml(a, now) });
  }
  return out;
}

// A picture for a file that is being saved over.
export async function pictureAsset(src: string, name: string): Promise<{ g: string; name: string; path: string; bytes: Uint8Array; w: number; h: number; xml: string } | null> {
  const bytes = await toPng(src);
  if (!bytes) return null;
  const g = guid();
  const now = new Date().toISOString().replace('Z', '0000+00:00');
  return { g, name: `${name}.png`, path: `story/media/${partId(g)}.png`, bytes, ...(pngSize(bytes) ?? { w: 0, h: 0 }), xml: pictureAssetXml({ g, name: `${name}.png`, bytes, hash: md5(bytes) }, now) };
}
// A picture's entry in the asset lists of story.xml and theme.xml.
function pictureAssetXml(m: { g: string; name: string; bytes: Uint8Array; hash: string }, now: string): string {
  return `<media g="${m.g}" verG="${guid()}" type="Png" displayName="${xa(m.name)}" origFile="C:\\Midline\\${xa(m.name)}" source="C:\\Midline\\${xa(m.name)}" useCnt="0" bytes="${m.bytes.length}" modDT="${now}" addDT="${now}"><langAltText /><md5Checksum><stream>${m.hash}</stream><source>${m.hash}</source></md5Checksum></media>`;
}

// ---------- web objects ----------
// Blocks with no Storyline object of their own (code, slider, timer) are
// saved as a web object: a zipped index.html shown in a frame. The page
// reaches Storyline's variables through the player in its parent window.
const safeVar = (name: string) => name.replace(/[^A-Za-z0-9_]/g, '_');
// A widget can only set a Storyline variable that exists in the file.
function ensureVar(ctx: Ctx, name: string, dataType: 'num' | 'bool' | 'text', val: string): string | undefined {
  const own = ctx.project.variables.find((v) => v.name === name);
  if (own) return ctx.varG.get(own.id);
  const extra = ctx.extraVars.find((v) => v.name === safeVar(name));
  if (extra) return extra.g;
  const g = guid();
  ctx.extraVars.push({ g, name: safeVar(name), dataType, val });
  return g;
}

// A 3D model's web object: the page with the model inside, and the 3D engine.
async function model3dFiles(ctx: Ctx, b: Block): Promise<{ label: string; files: Record<string, string | Uint8Array>; thumb?: string } | null> {
  const p = b.props as Model3dProps;
  const threeEngineJs = (await window.__midlineEngineSource?.()) ?? '';
  if (!p.src || !threeEngineJs) return null;
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(await (await fetch(p.src)).arrayBuffer()); } catch { return null; }
  const ext = p.format ?? (p.fileName?.split('.').pop()?.toLowerCase() as Model3dProps['format']) ?? 'glb';
  const doneVar = safeVar(model3dDoneVariableName(b.id));
  const cmdVar = safeVar(model3dCmdVariableName(b.id));
  if (p.hotspots.length) ensureVar(ctx, model3dDoneVariableName(b.id), 'bool', 'False');
  ensureVar(ctx, model3dCmdVariableName(b.id), 'text', '');
  const hsVar = safeVar(model3dHotspotVariableName(b.id));
  if (p.allowLargeView) warn(ctx, 'the large view button on a 3D model was left out; Storyline shows the model at the size of its web object');
  // The editor has the engine, so the thumbnail is the model itself.
  let thumb: string | undefined;
  try {
    const engine = getEngine();
    if (engine) thumb = (await engine.renderPoster({ src: p.src, format: p.format, color: p.color, lighting: p.lighting, exposure: p.exposure, background: p.background }, p.startView, Math.max(40, b.w), Math.max(30, b.h))).url;
  } catch { /* the labelled box will do */ }
  return { label: '3D model', thumb, files: { 'index.html': model3dPage({ ...p, format: ext }, dataUrl(bytes, 'application/octet-stream'), doneVar, cmdVar, ctx.extraVars.some((v) => v.name === hsVar) || ctx.project.slides.some((s) => s.triggers.some((t) => t.sourceBlockId === b.id && t.hotspotId)) ? hsVar : ''), 'three-engine.js': threeEngineJs } };
}
// A 360-degree picture's web object: a page with the viewer and the picture.
async function panoramaFiles(ctx: Ctx, b: Block): Promise<{ label: string; files: Record<string, string | Uint8Array>; thumb?: string } | null> {
  const p = b.props as PanoramaProps;
  if (!p.src) return null;
  let bytes: Uint8Array;
  let kind = 'jpg';
  try {
    const r = await fetch(p.src);
    if (!r.ok) return null;
    kind = /png/.test(r.headers.get('content-type') ?? '') ? 'png' : /webp/.test(r.headers.get('content-type') ?? '') ? 'webp' : 'jpg';
    bytes = new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
  const doneVar = safeVar(panoramaDoneVariableName(b.id));
  if (p.pins.length) ensureVar(ctx, panoramaDoneVariableName(b.id), 'bool', 'False');
  if (p.pins.some((x) => x.slideId)) warn(ctx, 'a pin that goes to another slide was left out of a 360-degree picture; the web object it becomes cannot change slides');
  const thumb = await panoramaStill(p, b.w, b.h);
  return { label: '360-degree picture', ...(thumb ? { thumb } : {}), files: { 'index.html': panoramaPage({ ...p, alt: b.accLabel || p.alt }, dataUrl(bytes, `image/${kind === 'jpg' ? 'jpeg' : kind}`), pageBridge([doneVar]), doneVar) } };
}
const pageShell = (body: string, css: string, js: string, vars: string[]) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;font-family:"Segoe UI",system-ui,sans-serif;color:#1c211d;background:transparent}${css}</style></head><body>${body}<script>${pageBridge(vars)}\n${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;

function widgetHtml(ctx: Ctx, b: Block): { html: string; label: string } | null {
  const p = b.props as unknown as Record<string, unknown>;
  if (b.type === 'code') {
    // The block's own code, with a small stand-in for Midline's forge object.
    const forge = `var forge = { getVariable: sl.get, setVariable: sl.set, get: sl.get, set: sl.set, complete: function () {}, goToSlide: function () {}, onVariableChange: function () {} };`;
    return { label: 'Code block', html: pageShell(String(p.html ?? ''), String(p.css ?? ''), `${forge}\ntry { (function () { ${String(p.js ?? '')}\n})(); } catch (e) { console.error(e); }`, ['*']) };
  }
  if (b.type === 'slider') {
    const min = Number(p.min ?? 0), max = Number(p.max ?? 100), step = Number(p.step ?? 1) || 1, start = Number(p.defaultValue ?? min);
    // A slider bound to a course variable sets that one, as Storyline's do.
    const boundVar = ctx.project.variables.find((v) => v.id === p.variableId && v.type === 'number');
    const name = safeVar(boundVar?.name ?? sliderVariableName(b.id));
    if (!boundVar) ensureVar(ctx, sliderVariableName(b.id), 'num', String(start));
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    // A dial is written as a slider bar in its web object (Storyline's own
    // dial XML is not confirmed).
    if (p.kind === 'dial') warn(ctx, 'dials were saved as a slider bar inside a web object');
    // A slider's own artwork (thumb and track colors) and bare form carry
    // into the web object's page, drawn as in Midline's player.
    const look = p.kind === 'dial' ? undefined : (p.look as SliderProps['look']);
    const bare = p.kind !== 'dial' && p.bare === true;
    const hex = (c: unknown, d: string) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|transparent)$/i.test(c) ? c : d);
    const lw = (w: unknown) => Math.max(0, Math.min(40, Number(w) || 0));
    const lookCss = look ? `input{-webkit-appearance:none;appearance:none;background:transparent;height:${22 + lw(look.thumbLineWidth)}px;margin:0}` +
      `input::-webkit-slider-runnable-track{box-sizing:border-box;height:${12 + lw(look.trackLineWidth)}px;border-radius:999px;background:${look.trackImage && /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/.test(look.trackImage) ? `url("${look.trackImage.replace(/["\\\s<>]/g, (c) => encodeURIComponent(c))}") center/100% 100% no-repeat,` : ''}${hex(look.track, '#d9ddd9')};border:${lw(look.trackLineWidth)}px solid ${hex(look.trackLine, 'transparent')}}` +
      `input::-webkit-slider-thumb{-webkit-appearance:none;box-sizing:border-box;width:${22 + lw(look.thumbLineWidth)}px;height:${22 + lw(look.thumbLineWidth)}px;border-radius:50%;background:${look.thumbImage && /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/.test(look.thumbImage) ? `url("${look.thumbImage.replace(/["\\\s<>]/g, (c) => encodeURIComponent(c))}") center/cover no-repeat,` : ''}${hex(look.thumb, '#ffffff')};border:${lw(look.thumbLineWidth)}px solid ${hex(look.thumbLine, 'transparent')};margin-top:${(12 + lw(look.trackLineWidth) - 22 - lw(look.thumbLineWidth)) / 2 - lw(look.trackLineWidth)}px}` +
      // The Hover look, under the pointer (the Disabled look needs Storyline
      // to disable the web object, which it can't, so it stays in Midline).
      (look.hover && Object.keys(look.hover).length ? `input:hover::-webkit-slider-thumb{${look.hover.thumb ? `background-color:${hex(look.hover.thumb, '#ffffff')};` : ''}${look.hover.thumbLine ? `border-color:${hex(look.hover.thumbLine, 'transparent')};` : ''}}` +
        `input:hover::-webkit-slider-runnable-track{${look.hover.track ? `background-color:${hex(look.hover.track, '#d9ddd9')};` : ''}${look.hover.trackLine ? `border-color:${hex(look.hover.trackLine, 'transparent')};` : ''}}` : '') : '';
    return {
      label: p.kind === 'dial' ? 'Dial' : 'Slider',
      html: pageShell(
        `<div class="w">${bare ? '' : `<label for="r">${esc(String(p.label ?? ''))}</label>`}<div class="row"><input id="r" type="range" min="${min}" max="${max}" step="${step}" value="${start}"${bare ? ` aria-label="${esc(b.name || 'Slider').replace(/"/g, '&quot;')}"` : ''}>${p.showValue === false || bare ? '' : `<output id="o">${start}</output>`}</div></div>`,
        `.w{box-sizing:border-box;height:100%;padding:${bare ? '0' : '8px 12px'};display:flex;flex-direction:column;justify-content:center;gap:8px;font-size:16px}.row{display:flex;align-items:center;gap:12px}input{flex:1;accent-color:#1b7f4b}output{min-width:3ch;font-weight:700;text-align:right}${lookCss}`,
        `var r = document.getElementById('r'), o = document.getElementById('o');\nfunction push() { var v = Number(r.value); if (o) o.textContent = v; sl.set(${JSON.stringify(name)}, v); }\nr.addEventListener('input', push); push();`, [name])
    };
  }
  if (b.type === 'timer') {
    const down = p.mode === 'countdown';
    const secs = Math.max(0, Number(p.seconds ?? 60));
    const name = safeVar(timerDoneVariableName(b.id));
    ensureVar(ctx, timerDoneVariableName(b.id), 'bool', 'False');
    return {
      label: 'Timer',
      html: pageShell(
        `<div class="t" id="t" role="timer" aria-live="off"></div>`,
        `.t{height:100%;display:flex;align-items:center;justify-content:center;font-weight:700;font-variant-numeric:tabular-nums;font-size:${Math.max(14, Number(p.fontSize ?? 32))}px;color:${/^#[0-9a-f]{3,8}$/i.test(String(p.color ?? '')) ? String(p.color) : '#1c211d'}}`,
        `var el = document.getElementById('t'), down = ${down}, total = ${secs}, t0 = Date.now(), done = false;\nfunction fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }\nfunction tick() { var e = (Date.now() - t0) / 1000; var s = down ? total - e : e; el.textContent = fmt(s);\n  if (down && s <= 0 && !done) { done = true; sl.set(${JSON.stringify(name)}, true); return; }\n  setTimeout(tick, 250); }\ntick();`, [name])
    };
  }
  return null;
}

// A code block that is itself a web object: its folder as it is, or a page
// that frames the address. Storyline opens index.html at the zip's root.
function webBlockFiles(b: Block): { label: string; files: Record<string, string | Uint8Array> } | null {
  const web = (b.props as CodeProps).web;
  if (!web) return null;
  if (web.kind === 'url') {
    const url = web.url.replace(/"/g, '%22');
    return { label: 'Web page', files: { 'index.html': `<!doctype html><html><head><meta charset="utf-8"><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style></head><body><iframe src="${url}" allow="fullscreen; autoplay" allowfullscreen></iframe></body></html>` } };
  }
  const files: Record<string, string | Uint8Array> = {};
  for (const [path, url] of Object.entries(web.files)) files[path] = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (ch) => ch.charCodeAt(0));
  if (!('index.html' in files)) files['index.html'] = `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${encodeURI(web.entry)}">`;
  return { label: web.name || 'Web object', files };
}

async function webObjectXml(ctx: Ctx, b: Block, z: number, totalMs: number): Promise<string | null> {
  const w: { label: string; files: Record<string, string | Uint8Array>; thumb?: string } | null = (b.type === 'model3d' ? await model3dFiles(ctx, b) : b.type === 'panorama' ? await panoramaFiles(ctx, b) : null) ?? webBlockFiles(b) ?? (() => { const one = widgetHtml(ctx, b); return one ? { label: one.label, files: { 'index.html': one.html } as Record<string, string | Uint8Array> } : null; })();
  if (!w) return null;
  const page = w.files['index.html'];
  for (const v of bridgeNames(typeof page === 'string' ? page : new TextDecoder().decode(page)) ?? []) ctx.bridgeVars.add(v);
  const inner = new JSZip();
  for (const [path, data] of Object.entries(w.files)) inner.file(path, data);
  const bytes = await inner.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const g = guid();
  const asset = { g, file: `${partId(g)}.bin`, bytes, hash: md5(bytes), name: `${(b.name || w.label).replace(/[\\/:*?"<>|]/g, '_')}.zip` };
  ctx.webObjects.push(asset);
  ctx.slideMedia.add(asset.file);
  // The thumbnail is a loose picture named after the object's morph key and
  // referenced by its relationship id.
  const morph = shortId(11);
  const thumbFile = `R${morph}.jpg`;
  const relId = `R${guid().replace(/-/g, '').slice(0, 16)}`;
  const c = document.createElement('canvas');
  c.width = Math.max(40, Math.round(b.w)); c.height = Math.max(30, Math.round(b.h));
  const d = c.getContext('2d')!;
  d.fillStyle = '#f4f7f5'; d.fillRect(0, 0, c.width, c.height);
  const pic = w.thumb ? await new Promise<HTMLImageElement | null>((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = w.thumb!; }) : null;
  if (pic) d.drawImage(pic, 0, 0, c.width, c.height);
  else {
    d.fillStyle = '#5b6660'; d.font = '600 16px sans-serif'; d.textAlign = 'center'; d.textBaseline = 'middle';
    d.fillText(w.label, c.width / 2, c.height / 2);
  }
  ctx.looseFiles.set(thumbFile, Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.8).split(',')[1]), (ch) => ch.charCodeAt(0)));
  ctx.slideMedia.add(thumbFile);
  ctx.slideRelIds.set(thumbFile, relId);
  return timed(WEB_OBJECT
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', ctx.blockG.get(b.id)!).replace(/@@NAME@@/g, xa(b.name || w.label)).replace('@@Z@@', String(z))
    .replace('@@ASSET@@', g).replace('@@DUR@@', String(totalMs))
    .replace('@@W@@', String(ctx.w)).replace('@@H@@', String(ctx.h))
    .replace('@@L@@', n(b.x)).replace('@@T@@', n(b.y)).replace('@@R@@', n(b.x + b.w)).replace('@@B@@', n(b.y + b.h))
    .replace('@@MORPH@@', morph).replace('@@URL@@', `C:\\Midline\\${xa(asset.name.replace(/\.zip$/, ''))}\\index.html`).replace('@@THUMBREL@@', relId), b, totalMs);
}

// ---------- video ----------
// Storyline plays MP4. Other formats cannot be converted in the browser, so
// they are left for the author to re-insert.
async function videoFor(ctx: Ctx, src: string, name: string, captions: string | null): Promise<VideoAsset | null> {
  try {
    const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
    // An MP4 starts with a box whose type, at byte 4, is "ftyp".
    if (!(bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70)) return null;
    const hash = md5(bytes);
    let v = ctx.videos.get(hash);
    if (!v) {
      const el = document.createElement('video');
      el.muted = true; el.preload = 'auto'; el.playsInline = true;
      const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
      let thumb: string | null = null;
      try {
        await new Promise<void>((res, rej) => { el.onloadedmetadata = () => res(); el.onerror = () => rej(new Error('video')); el.src = url; });
        // A poster from just inside the clip, since frame 0 is often black.
        await new Promise<void>((res) => { el.onseeked = () => res(); setTimeout(res, 3000); el.currentTime = Math.min(0.5, (el.duration || 1) / 2); });
        const c = document.createElement('canvas');
        c.width = el.videoWidth || 640; c.height = el.videoHeight || 360;
        c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
        thumb = c.toDataURL('image/png');
      } finally {
        URL.revokeObjectURL(url);
      }
      const g = guid();
      const clean = name.replace(/[\\/:*?"<>|]/g, '_').replace(/\.mp4$/i, '') || 'Video';
      let vtt: VideoAsset['vtt'] = null;
      if (captions?.trim()) {
        const vb = new TextEncoder().encode(`\uFEFF${captions.replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n')}`);
        const vg = guid();
        vtt = { g: vg, file: `${partId(vg)}.vtt`, bytes: vb, hash: md5(vb), name: `${clean}.vtt` };
      }
      v = { g, file: `${partId(g)}.mpeg`, bytes, hash, name: `${clean}.mp4`, ms: Math.max(250, Math.round((el.duration || 1) * 1000)), w: el.videoWidth || 640, h: el.videoHeight || 360, thumbG: null, vtt };
      if (thumb) v.thumbG = await mediaFor(ctx, thumb, `${clean} poster`);
      ctx.videos.set(hash, v);
    } else if (v.thumbG) {
      // The poster has to be listed on every slide that uses the video.
      const poster = [...ctx.media.values()].find((m) => m.g === v!.thumbG);
      if (poster) ctx.slideMedia.add(poster.file);
    }
    ctx.slideMedia.add(v.file);
    if (v.vtt) ctx.slideMedia.add(v.vtt.file);
    return v;
  } catch {
    return null;
  }
}

// How a video starts, its volume and whether it is heard, as the file has them
// (see videoPlay in storyImport.ts). The words are Storyline's own; any other
// makes it call the file corrupt.
// `quiet`: an autoplaying video with no Muted setting counts as muted, which it
// does unless it came from a Storyline file before Midline read that setting.
export function videoPlayAttrs(b: Block, quiet = true): { play: string; vol: string; mute: string; pauseOnClick: string } {
  const p = b.props as VideoProps;
  return {
    play: ({ auto: 'auto', trigger: 'trig', click: 'clk' } as const)[videoStart(b)],
    vol: String(Math.round(videoEdits(p).gain * 50)),
    mute: (quiet || p.muted !== undefined) && videoMuted(p) ? 'true' : 'false',
    pauseOnClick: p.pauseOnClick ? 'true' : 'false'
  };
}

function videoXml(ctx: Ctx, b: Block, v: VideoAsset, z: number, trigs = ''): string {
  const p = b.props as VideoProps;
  const start = Math.max(0, Math.round((b.timing?.start ?? 0) * 1000));
  return VIDEO_OBJECT
    .replace('play="auto" vol="50" mute="false"', Object.entries(videoPlayAttrs(b, !ctx.project.storySource || (ctx.project.storySource.since ?? 0) >= 208)).filter(([k, x]) => k !== 'pauseOnClick' || x === 'true').map(([k, x]) => `${k}="${x}"`).join(' '))
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', ctx.blockG.get(b.id)!).replace(/@@NAME@@/g, xa(b.name || 'Video')).replace('@@Z@@', String(z))
    .replace('@@ASSET@@', v.g).replace('@@ANS@@', guid()).replace('@@SRC@@', v.g).replace('@@THUMB@@', v.thumbG ?? ZERO)
    .replace('@@CC@@', v.vtt ? ` ccG="${v.vtt.g}"` : '')
    .replace('@@CTRLS@@', p.controls ? 'true' : 'false').replace('@@LOOP@@', p.loop ? 'true' : 'false')
    .replace('@@START@@', String(start)).replace(/@@DUR@@/g, String(v.ms))
    .replace('@@W@@', String(ctx.w)).replace('@@H@@', String(ctx.h))
    .replace('@@L@@', n(b.x)).replace('@@T@@', n(b.y)).replace('@@R@@', n(b.x + b.w)).replace('@@B@@', n(b.y + b.h))
    .replace('@@VW@@', String(v.w)).replace('@@VH@@', String(v.h))
    .replace('<trigLst />', trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />');
}

// A video from a website (YouTube, Vimeo): Storyline's own web video, an
// iframe embed code inside a <video> with vidSrcType="online", in the form
// Storyline 360 writes it (from a course made in Storyline, Dec 2026).
// play is always "auto": play="click" made Storyline call the file
// corrupt (found with the real-open test). The site's own player waits for
// a click unless its address asks to autoplay.
const WEB_VIDEO_BG = `<bG shine="false" penAlign="Inset"><noFill /><noLine /><gradOvrlyFill type="lin" style="lin" rot="true" angle="90" blendMode="ovrly" alpha="1" scale="1" reverse="false" adjustY="0" overlayFillType="None"><centerPt x="1" y="1" /><fillRect l="0" t="0" r="0" b="0" /><stops><stop g="01507569-39d2-4d71-8784-b4d89d5ef641" verG="6ad5ecd4-9606-4c33-b3aa-b469de4522e3" pos="0"><clr><schemeClr val="accent1" /><tint val="66000" /><satMod val="160000" /></clr></stop><stop g="4529de13-d8f3-4560-9323-753bdbf9b05f" verG="c8929321-69f8-4caa-ba4b-0e08861a3d64" pos="50"><clr><schemeClr val="accent1" /><tint val="44500" /><satMod val="160000" /></clr></stop><stop g="9fd42624-5700-4636-a378-15191e10f251" verG="db0483db-920d-490c-a140-6ff3cdd15b48" pos="100"><clr><schemeClr val="accent1" /><tint val="23500" /><satMod val="160000" /></clr></stop></stops></gradOvrlyFill><shdw sz="100" blur="5" angle="90" dist="5"><preset val="noShdw" mode="noShdw" /><clr><srgbClr val="000000" /><alpha val="42745" /></clr></shdw><reflection type="none" /><glow type="none" spread="0"><clr><srgbClr val="7CA6EC" /></clr></glow><softEdge type="none" spread="0" /><foreClr><srgbClr val="000000" /></foreClr></bG>`;
const WEB_VIDEO_TEXT = `<text>&lt;Document xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"&gt;
  &lt;Content&gt;
    &lt;Block&gt;
      &lt;Style /&gt;
    &lt;/Block&gt;
  &lt;/Content&gt;
&lt;/Document&gt;</text>`;
function webVideoXml(ctx: Ctx, b: Block, url: string, z: number, totalMs: number, trigs = ''): string {
  const p = b.props as unknown as { controls?: boolean; loop?: boolean };
  const start = Math.max(0, Math.round((b.timing?.start ?? 0) * 1000));
  const w = Math.max(1, Math.round(b.w)), h = Math.max(1, Math.round(b.h));
  const iframe = `<iframe width="${w}" height="${h}" src="${url.replace(/&/g, '&amp;').replace(/"/g, '%22')}" title="${xa(b.name || 'Video')}" frameborder="0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen=""></iframe>`;
  const embed = xa(iframe);
  const fresh = (x: string) => x.replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`);
  return `<video g="${ctx.blockG.get(b.id)!}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="${xa(b.name || 'Video')}" id="-1" name="Web Video" state="107271" zOrder="${z}" editCtx="Normal" initState="" handCur="true" rot="-1" acc="true" assetG="${ZERO}" autoFit="none" shdw="false" wrap="true" scrollOverflow="false" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="t" textDir="horz" ansG="${guid()}" canDel="true" canCopy="true" codec="unk" play="auto" vol="50" mute="false" showCtrls="${p.controls === false ? 'false' : 'true'}" full="false" loop="${p.loop ? 'true' : 'false'}" rew="false" thumbType="int" mode="vid" compressOnPublish="true" vidDispMode="sld" brwsrDispMode="none" vidSrcType="online" vidG="${ZERO}" flvG="${ZERO}" srcG="${ZERO}" thumbG="${ZERO}" origThumbG="${ZERO}"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="4"><vidTmCtx ${gv()} start="${start}" dur="${Math.max(250, totalMs - start)}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="true" assetStart="0" name="" /></tmCtxLst><childLst />${trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />'}<stateLst />${fresh(WEB_VIDEO_BG)}<sldSz w="${ctx.w}" h="${ctx.h}" /><loc l="${n(b.x)}" t="${n(b.y)}" r="${n(b.x + b.w)}" b="${n(b.y + b.h)}" /><animEffect />${hLink}${WEB_VIDEO_TEXT}${propBag()}${DIAL}<langText /><langAltText /><textMargin l="10" t="5" r="10" b="5" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="+minor" fontSz="12" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><localizedPlainText /><movie dur="0" fps="-1"><sz w="${w}" h="${h}" /></movie><embed>${embed}</embed><url>${embed}</url></video>`;
}

// The sound object on a slide or layer: off-stage at the bottom left, the way
// Storyline places it.
// g: an audio block's own id, so Play / Pause / Stop media triggers can name it.
function soundXml(ctx: Ctx, a: AudioAsset, z: number, startMs: number, g?: string, trigs = ''): string {
  return soundXmlRaw(ctx, a, z, startMs, g).replace('<trigLst />', trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />');
}
function soundXmlRaw(ctx: Ctx, a: AudioAsset, z: number, startMs: number, g?: string): string {
  return `<sound ${g ? `g="${g}" verG="${guid()}"` : gv()} timeManagerVisibilityLocked="false" typeName="" id="1" name="Audio" state="106503" zOrder="${z}" editCtx="Normal" initState="" handCur="true" rot="-1" acc="true" assetG="${a.g}"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="1"><sndTmCtx ${gv()} start="${startMs}" dur="${a.ms}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="false" assetStart="0" name="" audioStart="0" /></tmCtxLst><childLst /><trigLst /><stateLst />${BG_DEFAULT}<sldSz w="${ctx.w}" h="${ctx.h}" /><loc l="-38" t="${ctx.h - 29}" r="-8" b="${ctx.h}" /><animEffect />${hLink}${propBag()}${DIAL}<langAltText /><sndProps volume="50" mute="false" loop="false" playAll="false" advMode="auto" ccG="${a.vtt ? a.vtt.g : ZERO}" /></sound>`;
}

// Resolve every clip on a layer before the slide is written, since the
// timeline has to be at least as long as its audio.
async function prepareAudio(ctx: Ctx, layer: Layer, captions: string | null): Promise<number> {
  let end = 0;
  let first = true;
  for (const b of flatBlocks(layer.blocks)) {
    const src = b.type === 'audio' ? String((b.props as unknown as { src?: string }).src ?? '') : (b.audio?.src ?? '');
    if (!src) continue;
    const label = b.type === 'audio' ? String((b.props as unknown as { label?: string }).label || b.name || 'Audio') : `${b.name || 'Block'} audio`;
    const a = await audioFor(ctx, src, label, first ? captions : null);
    first = false;
    if (!a) { warn(ctx, 'an audio clip could not be read and was left out'); continue; }
    if (b.type === 'audio' && (b.props as { transcript?: string }).transcript?.trim()) warn(ctx, 'an audio clip has a transcript, which Storyline has no place for (put the words in the slide\'s captions or notes)');
    ctx.blockAudio.set(b.id, a);
    end = Math.max(end, Math.round((b.timing?.start ?? 0) * 1000) + a.ms);
  }
  for (const b of flatBlocks(layer.blocks)) {
    if (b.type !== 'video') continue;
    const vp = b.props as unknown as { src?: string; captionsVtt?: string };
    if (!vp.src) continue;
    const ext = videoEmbed(vp.src);
    if (ext) { ctx.webVideos.set(b.id, videoEmbed(vp.src, { controls: (b.props as unknown as VideoProps).controls, autoplay: (b.props as unknown as VideoProps).autoplay, loop: (b.props as unknown as VideoProps).loop })!.url); continue; }
    const v = await videoFor(ctx, vp.src, b.name || 'Video', vp.captionsVtt ?? null);
    if (!v) { warn(ctx, 'a video is not MP4 (or could not be read) and was left as an outlined box; insert it again in Storyline'); continue; }
    ctx.blockVideo.set(b.id, v);
    if (hasVideoEdits({ ...(b.props as VideoProps), volume: undefined })) warn(ctx, 'video edits (trim, crop, brightness, contrast) are not saved to Storyline; the whole video was written, so set them again with Edit Video in Storyline');
    end = Math.max(end, Math.round((b.timing?.start ?? 0) * 1000) + v.ms);
  }
  return end;
}

// ---------- shapes ----------
function tmCtx(kind: 'tmCtx' | 'txtTmCtx', b: Block, totalMs: number): string {
  const start = Math.max(0, Math.round((b.timing?.start ?? 0) * 1000));
  const end = b.timing?.end !== undefined ? Math.round(b.timing.end * 1000) : totalMs;
  const dur = Math.max(250, end - start);
  return `<tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="2"><${kind} ${gv()} start="${start}" dur="${dur}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="${b.timing?.end === undefined}" assetStart="0" name="" /></tmCtxLst>`;
}
// The same start and end on an object written from a template.
function timed(xml: string, b: Block, totalMs: number): string {
  if (!b.timing?.start && b.timing?.end === undefined) return xml;
  const want = /start="\d+" dur="\d+"/.exec(tmCtx('tmCtx', b, totalMs))![0];
  return xml.replace(/<\w*[tT]mCtx [^>]*>/, (t) => t.replace(/start="[^"]*"/, want.split(' ')[0]).replace(/ dur="[^"]*"/, ` ${want.split(' ')[1]}`).replace(/untilEnd="[^"]*"/, `untilEnd="${b.timing?.end === undefined}"`));
}
// A button set is Storyline's grpId: objects with the same grpId take turns
// being Selected (Storyline's own Pick One answers carry grpId="Pick One").
const grpAttr = (set: string | undefined) => (set ? ` grpId="${xa(set)}"` : '');
// Storyline's initState for a block that starts in one of its own states
// (only one it has a look for, so the state exists in the file).
const initStateOut = (b: Block): string => {
  const s = b.initialState;
  if (!s || s === 'normal') return '';
  if (s.startsWith('custom:')) return b.customStates?.[s.slice(7)] ? xa(s.slice(7)) : '';
  return b.stateStyles?.[s as 'selected' | 'visited' | 'disabled'] ? STATE_OUT[s] : '';
};
const head = (b: Block, g: string, z: number, state: string, fallbackName: string) =>
  `g="${g}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="${xa(b.name?.trim() ?? '')}" id="-1" name="${xa(b.name || fallbackName)}" state="${state}" zOrder="${z}" editCtx="Normal" initState="${initStateOut(b)}" handCur="true" rot="${b.rotation ? n(((b.rotation % 360) + 360) % 360) : '-1'}" acc="true"${grpAttr(b.buttonSet)}`;
// An outline (nodes in 0..100 of the box) as Storyline's merged-shape path:
// points in EMU (12700 to the pixel) from the shape's top left, and one type
// byte per point (0 start, 1 line, 3 curve, +0x80 on the point that closes).
function mergedGeom(nodes: PathNode[], w: number, h: number, rings: PathNode[][] = [], open = false): string {
  const pts: string[] = [];
  const types: number[] = [];
  // A merged shape's other outlines (holes, separate pieces) follow as more
  // figures in the same path: each starts with a type 0 point.
  // An open line (openPath) leaves its figure unclosed: no 0x80 flag.
  const figure = (ns: PathNode[], shut = true) => {
    put(ns[0], 0);
    for (let i = 1; i < ns.length; i++) seg(ns[i - 1], ns[i]);
    if (!shut) return;
    const end = ns[ns.length - 1];
    if (end.h2 || ns[0].h1) seg(end, ns[0]);
    types[types.length - 1] |= 0x80;
  };
  const put = (q: { x: number; y: number }, t: number) => {
    pts.push(`<pt x="${Math.round((q.x / 100) * w * 12700)}" y="${Math.round((q.y / 100) * h * 12700)}" />`);
    types.push(t);
  };
  const seg = (a: PathNode, b: PathNode) => {
    if (a.h2 || b.h1) { put(a.h2 ?? a, 3); put(b.h1 ?? b, 3); put(b, 3); } else put(b, 1);
  };
  figure(nodes, !open);
  for (const r of rings) if (r.length >= 3) figure(r);
  return `<prstGeom><mergedShape vertexSet="false"><pathPoints>${pts.join('')}</pathPoints><pathTypes>${btoa(String.fromCharCode(...types))}</pathTypes></mergedShape></prstGeom>`;
}
// The outline of a shape Storyline has no confirmed preset for.
// A shape's outline plus any other outlines, for a freeform shape. Preset
// paths with arcs or several pieces go through the full path reader.
export function outlineShape(p: Record<string, unknown>): { nodes: PathNode[]; rings: PathNode[][] } | null {
  const simple = outlineNodes(p);
  if (simple && simple.length >= 2) return { nodes: simple, rings: simple === p.nodes ? (p.rings as PathNode[][] | undefined) ?? [] : [] };
  const kind = String(p.kind);
  const d = kind.startsWith('callout') ? calloutPath(kind as ShapeKind, (p.tail as { x: number; y: number } | undefined) ?? DEFAULT_TAIL)
    : SHAPE_PATHS[kind as keyof typeof SHAPE_PATHS];
  if (!d) return null;
  const closed = parsePathData(d).filter((x) => x.nodes.length >= 3);
  if (!closed.length) return null;
  const area = (ns: PathNode[]) => { const b = boundsOf(ns); return (b.maxX - b.minX) * (b.maxY - b.minY); };
  const main = closed.reduce((a, x) => (area(x.nodes) > area(a.nodes) ? x : a));
  return { nodes: main.nodes, rings: closed.filter((x) => x !== main).map((x) => x.nodes) };
}

function outlineNodes(p: Record<string, unknown>): PathNode[] | null {
  const own = p.nodes as PathNode[] | undefined;
  if (own && own.length >= 2) return own;
  if (typeof p.points === 'string' && p.points && !p.isLine) return nodesFromPoints(p.points, !!p.smooth);
  const kind = String(p.kind) as keyof typeof SHAPE_PATHS;
  const path = SHAPE_PATHS[kind];
  if (path) return nodesFromPresetPath(path);
  const poly = SHAPE_POINTS[kind];
  return poly ? nodesFromPoints(poly) : null;
}
const locXml = (ctx: Ctx, b: Block) => `<sldSz w="${ctx.w}" h="${ctx.h}" /><loc l="${n(b.x)}" t="${n(b.y)}" r="${n(b.x + b.w)}" b="${n(b.y + b.h)}" />`;
const propBag = () => `<propBag><prop><key>morphKey</key><val><str>${shortId(11)}</str></val></prop></propBag>`;
const hLink = `<hLink enabled="false" trigG="${ZERO}" />`;

// "Expand height" makes Storyline size a shape to its text, so a box drawn
// taller than its text snaps shut the first time it is touched. It is only
// switched on where the text will not fit the box as drawn; everything else
// keeps a fixed size, which is also what stops shapes shifting when selected.
function textHeight(html: string, width: number, size: number, font: string, bold: boolean, lineHeight?: number): number {
  try {
    const d = document.createElement('div');
    // Storyline spaces lines by the font's own metrics (1.33 for Segoe UI).
    d.style.cssText = `position:absolute;left:-99999px;top:0;visibility:hidden;box-sizing:content-box;width:${Math.max(1, width)}px;font:${bold ? 700 : 400} ${size}px/${lineHeight && lineHeight > 1.4 ? lineHeight : 1.36} "${font}", "Segoe UI", sans-serif;white-space:normal;overflow-wrap:break-word;`;
    d.innerHTML = html;
    d.querySelectorAll('p,ul,ol,li,h1,h2,h3').forEach((e) => {
      (e as HTMLElement).style.margin = '0';
      // An empty paragraph is still a line in Storyline.
      if (!e.textContent && !e.children.length) e.innerHTML = '&nbsp;';
    });
    document.body.appendChild(d);
    const h = d.getBoundingClientRect().height;
    d.remove();
    return h;
  } catch {
    return size * 1.36;
  }
}
// How tall the paragraphs come out in Storyline, at the fonts, sizes and
// spacing written in the file.
function parasHeight(paras: Para[], width: number, lineHeight?: number): number {
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;white-space:normal;overflow-wrap:break-word;';
  let extra = 0;
  for (const p of paras) {
    const { line, single } = lineOf(p, lineHeight);
    const el = document.createElement('div');
    el.style.width = `${Math.max(1, width - (p.list ? 40 : 0))}px`;
    for (const r of p.runs) {
      const s = document.createElement('span');
      s.style.cssText = `font:${r.italic ? 'italic ' : ''}${r.bold ? 700 : 400} ${r.size}px/${line} "${plainFont(r.font)}", "Segoe UI", sans-serif;${r.spacing ? `letter-spacing:${r.spacing}px;` : ''}`;
      s.textContent = r.text || '\u00a0';
      el.appendChild(s);
    }
    // The line box starts from the div's own font, so it takes the largest run's.
    el.style.fontSize = `${Math.max(1, ...p.runs.map((r) => r.size))}px`;
    el.style.lineHeight = String(line);
    d.appendChild(el);
    // Tight spacing still needs room for the letters of one full line.
    extra = Math.max(extra, (single - line) * Math.max(1, ...p.runs.map((r) => r.size)));
    d.append(...[p.before, p.after].filter(Boolean).map((gap) => { const e = document.createElement('div'); e.style.height = `${gap}px`; return e; }));
  }
  document.body.appendChild(d);
  const h = d.getBoundingClientRect().height;
  d.remove();
  return h + extra;
}
// A text box whose words need more room in Storyline than in Midline: the font
// there can be taller than the line height set here, and a box that is too
// short shows a scrollbar in the published course. The box has no fill or line,
// so it is written taller and the words stay where they are.
// within: the group the box belongs to, which it must not grow out of.
function withRoom(ctx: Ctx, b: Block, within?: Block): Block {
  const p = b.props as unknown as Record<string, unknown>;
  if (b.type !== 'text' || b.rotation || p.scroll || p.autofit === 'shrink' || Number(p.columns) > 1 || p.direction) return b;
  if (/%[A-Za-z_][\w.]*%/.test(String(p.html ?? ''))) return b;
  const t = textSpec(ctx, p);
  // This reading only measures. The words are read again when they are
  // written, so what the report counts is put back.
  const counted = { badLinks, mathCount, usedStandInScore };
  const paras = htmlToParas(t.html, { color: t.color, size: t.size, font: t.font, align: t.align, bold: t.bold, spacing: t.spacing });
  ({ badLinks, mathCount, usedStandInScore } = counted);
  if (!paras.length) return b;
  const need = Math.ceil(parasHeight(paras, b.w - t.inset.l - t.inset.r, t.lineHeight) * 1.03 + t.inset.t + t.inset.b);
  if (need <= b.h) return b;
  const more = need - b.h;
  const y = b.y - (t.valign === 'center' ? more / 2 : t.valign === 'bottom' ? more : 0);
  if (within && (y < within.y || y + need > within.y + within.h)) return b;
  return { ...b, y, h: need };
}
// True when the text fits the drawn box with room to spare. The margin of
// error covers a different font or wrap point in Storyline.
const fitsBox = (h: number, textH: number, t: number, b: number, size: number) => h >= textH * 1.1 + t + b || (textH <= size * 1.5 && h >= textH + t + b);

interface TextOpts { spacing?: number; lineHeight?: number; html: string; size: number; color: string; font: string; align: string; valign: string; bold: boolean; inset: { l: number; t: number; r: number; b: number } }
// An empty text document, as Storyline writes one into a shape with no words.
const EMPTY_TEXT = `<text>${xa('<Document xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><Content><Block><Style FlowDirection="LeftToRight" TrailingMargin="0" FirstLineMargin="0" Justification="Center" ListLevel="1" LineSpacingRule="Multiple" LineSpacing="20" SpacingBefore="0" SpacingAfter="0" /><Span Text=""><Style FontFamily="+major" FontSize="18" FontIsBold="False" FontIsItalic="False" FontIsUnderline="False" FontIsStrikeout="False" ForegroundColor="window" BackgroundColor="#000000,00" Elevation="Normal" Spacing="0" DisplayCase="AsIs" LinkColor="window" /></Span></Block></Content></Document>')}</text>`;
// How a text block's settings are written, on its own or inside a shape.
function textSpec(ctx: Ctx, p: Record<string, unknown>): TextOpts {
  const inset = (p.inset ?? {}) as { top?: number; right?: number; bottom?: number; left?: number };
  return {
    html: String(p.html ?? ''), size: Number(p.fontSize) || 16, color: hex6(p.color as string, '000000'), font: String(p.fontFamily || (ctx.project.theme?.fonts?.body ? THEME_AUTO_FONT : DEFAULT_FONT)),
    align: String(p.align ?? 'left'), valign: String(p.valign ?? 'top'), bold: Boolean(p.bold) || Number(p.fontWeight) >= 600,
    lineHeight: Number(p.lineHeight) || undefined, spacing: Number(p.letterSpacing) || undefined,
    // Midline pads a text block by 8px unless it has margins of its own;
    // Storyline's margin carries either.
    inset: p.inset ? { l: inset.left ?? 0, t: inset.top ?? 0, r: inset.right ?? 0, b: inset.bottom ?? 0 }
      : { l: 8, t: 8, r: 8, b: 8 }
  };
}
// A link in an object's words is three things: the run's LinkId, an item of
// the object's hLinkLst and a trigger of the object. Seen for web addresses
// in real files; an email uses the same trigger with "Send email to", and a
// slide the one with "Jump to slide".
function linkXml(paras: Para[], owner: string): { list: string; trigs: string } {
  const links = new Map(paras.flatMap((p) => p.runs).flatMap((r) => (r.link ? [[r.link.id, r.link.to] as const] : [])));
  let list = '', trigs = '';
  for (const [id, to] of links) {
    const words = paras.flatMap((p) => p.runs).filter((r) => r.link?.id === id).map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
    const g = guid();
    const mail = /^mailto:/i.test(to);
    const slide = /^slide:(.*)$/.exec(to)?.[1];
    list += `<item id="${id}"><txtHlink enabled="true" trigG="${g}" g="${id}" /></item>`;
    // The trigger panel reads "When the user clicks ..." from customData, and
    // shows unassigned when it is empty. Web and email links hold the address
    // there, a link to a slide the linked words (seen in Storyline's panel).
    const at = !mail ? to : /\?/.test(to) ? to : to.slice(7);
    trigs += trigXml(owner, slide ? { g, event: 'OnClick', cue: '0', action: 'jumpToSlide', ...(slide === 'next' ? { sub: 'next' } : slide === 'previous' ? { sub: 'prev' } : { sub: 'spec', slide: `jumpG="${slide}" ` }), custom: `<customData enumName="" data="${xa(words)}" g="${ZERO}" bool="false" />` } : { g, event: 'OnClick', action: mail ? 'sendEmail' : 'jumpToFileUrl', cue: '0', ...(mail ? { email: at } : { open: at }), custom: `<customData enumName="" data="${xa(at)}" g="${ZERO}" bool="false" />` })
      .replace(/^<trig mt="[^"]*"|^<trig/, '<hlinkTrig').replace(/<\/trig>$/, '</hlinkTrig>');
  }
  return { list: list ? `<hLinkLst>${list}</hLinkLst>` : '<hLinkLst />', trigs };
}
const withLinks = (trigLst: string, links: string) => (!links ? trigLst : trigLst === '<trigLst />' ? `<trigLst>${links}</trigLst>` : trigLst.replace(/<\/trigLst>$/, `${links}</trigLst>`));

// ownerG: the object the words are written on, which holds their links.
// The parLst of words that come in by paragraph: one entry for each paragraph
// with words, the last one first. start and end count characters in the plain
// text, and each entry repeats its paragraph at the slide's real size.
function paragraphList(b: Block, paras: Para[], lineHeight: number | undefined, starts: number[], totalMs: number): string {
  const objStart = Math.max(0, Math.round((b.timing?.start ?? 0) * 1000));
  const objEnd = Math.max(objStart + 250, b.timing?.end !== undefined ? Math.round(b.timing.end * 1000) : totalMs);
  const items: string[] = [];
  const scale = fontScale;
  let at = 0, i = 0;
  paras.forEach((p, pi) => {
    const said = p.runs.map((r) => r.text).join('');
    const words = said.replace(/\s+$/, '');
    const from = at;
    at += said.length + 1;
    if (!words.trim()) return;
    const start = objStart + Math.round(startOfParagraph(starts, i++) * 1000);
    const runs = p.runs.map(({ link, ...r }) => (link ? { ...r, underline: true } : r));
    const own = { ...p, runs };
    fontScale = 1;
    const doc = documentXml(pi < paras.length - 1 ? [own, { ...own, runs: [{ ...runs[runs.length - 1], text: '' }] }] : [own], lineHeight);
    fontScale = scale;
    const flag = ['9fe69e85-790b-45dc-a447-1e220ddc628b', '346b6c0e-9dcb-4a33-b140-97eca16b2d29', 'f79c69ae-0659-4e7e-8d68-32058c8c34fe', 'b9ca41ef-ab97-4873-a7be-073f8ae9f222'].map((id) => `<extTm id="${id}" val="true" />`).join('');
    items.unshift(`<p ${gv()} timeManagerVisibilityLocked="false" typeName="" start="${from}" end="${from + words.length}" hide="false" lock="false"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="2"><paraTmCtx ${gv()} start="${start}" dur="${Math.max(250, objEnd - start)}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="${b.timing?.end === undefined}" assetStart="0" name="" tmStartCustom="false" tmDurCustom="false" tmAlwaysCustom="false" tmUntilEndCustom="false" /></tmCtxLst><extTmLst>${flag}</extTmLst><text>${xa(words)}</text><fmtText>${xa(/<Content>.*<\/Content>/s.exec(doc)![0])}</fmtText></p>`);
  });
  return items.length ? `<parLst>${items.join('')}</parLst>` : '<parLst />';
}
function textTail(b: Block, t: TextOpts | null, ownerG?: string, starts: number[] | null = null, totalMs = 0): { text: string; tail: string; fits: boolean; links: string } {
  if (!t) {
    return { text: '', links: '', fits: true, tail: `${DIAL}<textMargin l="7" t="3" r="7" b="3" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><hLinkLst />` };
  }
  const paras = htmlToParas(t.html, { color: t.color, size: t.size, font: t.font, align: t.align, bold: t.bold, spacing: t.spacing });
  if (!ownerG) for (const r of paras.flatMap((x) => x.runs)) if (r.link) { delete r.link; flatLinks++; }
  const links = linkXml(paras, ownerG ?? '');
  const i = { l: Math.round(t.inset.l), r: Math.round(t.inset.r), t: Math.round(t.inset.t), b: Math.round(t.inset.b) };
  // A variable reference is longer than the value it shows, so measuring it
  // says nothing; those boxes keep their size.
  const fits = /%[A-Za-z_][\w.]*%/.test(t.html) || fitsBox(b.h, textHeight(t.html, b.w - i.l - i.r, t.size, plainFont(t.font), t.bold, t.lineHeight), i.t, i.b, t.size);
  return {
    fits,
    links: links.trigs,
    text: `<text>${xa(documentXml(paras, t.lineHeight))}</text>`,
    tail: `${DIAL}<textMargin l="${n(i.l)}" t="${n(i.t)}" r="${n(i.r)}" b="${n(i.b)}" /><bounds l="${n(i.l)}" t="${n(i.t)}" r="${n(Math.max(i.l + 1, b.w - i.r))}" b="${n(Math.max(i.t + 1, b.h - i.b))}" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" />${starts ? paragraphList(b, paras, t.lineHeight, starts, totalMs) : '<parLst />'}<plain>${xa(plainOf(paras))}</plain>${links.list}`
  };
}
// Text options, in a text box or a shape: right-to-left and sideways text
// have known attributes. Storyline's shrink-on-overflow, stacked text and
// columns are not known in the file yet, so they are reported.
function textDirection(ctx: Ctx, p: Record<string, unknown>): 'rot90' | 'rot270' | 'not' {
  if (p.direction === 'stacked') warn(ctx, 'stacked text was saved as horizontal text; set Text Direction > Stacked again in Storyline');
  if (p.autofit === 'shrink') warn(ctx, 'text set to shrink on overflow was saved as a fixed-size box; set Autofit > Shrink text on overflow again in Storyline');
  if (Number(p.columns) > 1) warn(ctx, 'text in columns was saved as one column; set Columns again in Storyline');
  return p.direction === 'rot90' || p.direction === 'rot270' ? p.direction : 'not';
}
const valignAttr = (v: string | undefined) => (v === 'center' ? 'm' : v === 'bottom' ? 'b' : 't');
const halignAttr = (a: string | undefined) => (a === 'center' ? 'c' : a === 'right' ? 'r' : 'l');

// Hidden from screen readers by the author: Storyline's accessibility column.
// An object written as several goes whole.
const heard = (b: Block, xml: string) => (b.aria === 'exclude' ? xml.replace(/ acc="true"/g, ' acc="false"') : xml);

// A picture with no alt text and a shape with no words are decorative: the
// player already hides them from screen readers, so the file says the same.
async function shapeXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): Promise<string> {
  const raw = await shapeXmlRaw(ctx, b, z, totalMs, trigs);
  // Alt text goes after the object's own propBag, the last one: its states'
  // copies come earlier.
  const alt = (b.accLabel ?? (b.type === 'image' ? (b.props as ImageProps).alt : ''))?.trim();
  const at = raw.lastIndexOf('</propBag>') + '</propBag>'.length;
  const xml = alt && raw.includes('</propBag>') && !raw.startsWith('<alt>', at) ? `${raw.slice(0, at)}<alt>${xa(alt)}</alt>${raw.slice(at)}` : raw;
  if ((b.type === 'image' || b.type === 'shape') && accessibilityFor(b).hidden) return xml.replace('acc="true"', 'acc="false"');
  return xml;
}

// Fade and morph are the only transitions seen in real files, so the rest
// are reported and not guessed at.
function transXml(ctx: Ctx, kind: SlideTransition | undefined, seconds: number): string {
  if (!kind || kind === 'none') return '<trans />';
  if (kind !== 'fade' && kind !== 'morph') { warn(ctx, `the "${TRANSITION_OPTIONS.find((o) => o.value === kind)?.label ?? kind}" transition was not saved; pick it again in Storyline on the Transitions tab`); return '<trans />'; }
  return `<trans dur="PT${n(seconds)}S"><${kind} dur="PT1S"${kind === 'fade' ? ' type="smooth"' : ''} /></trans>`;
}

async function shapeXmlRaw(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): Promise<string> {
  const g = ctx.blockG.get(b.id)!;
  const emph = ctx.emphG.get(b.id);
  const emphXml = emph ? `<emphAnims><teeterEmphasisAnimation g="${emph}" verG="${guid()}" dur="PT0.75S" amt="medium" eas="out" /></emphAnims>` : '';
  // Storyline has one entrance and one exit from a fixed list. Stacked
  // effects and ones it lacks are played by a JavaScript trigger instead.
  const starts = paragraphStarts(b);
  const split = splitAnimations(starts ? b.timing : b.timing && { ...b.timing, paragraphs: undefined });
  const entr = animXml(split.native, !!starts);
  if (starts && (split.native?.animIn?.type !== b.timing?.animIn?.type || b.timing?.animInStack?.some((a) => a.type !== 'none' && a.duration > 0))) warn(ctx, 'text that comes in by paragraph was saved with a plain fade or its first effect; Storyline plays one effect of its own there');
  const pose = { x: b.x, y: b.y, rotation: b.rotation ?? 0 };
  const script = animationScript(storylineObjectId(partId(g)), b.timing, split, pose);
  if (script) {
    const fx = (l: { type: string }[]) => [...new Set(l.map((a) => a.type))].join(' + ');
    const label = [split.scriptIn.length ? `${fx(split.scriptIn)} in` : '', split.scriptOut.length ? `${fx(split.scriptOut)} out` : ''].filter(Boolean).join(', ');
    trigs += trigXml(g, { name: `Animate ${b.name?.trim() || 'object'}: ${label} (starts ${n(b.timing?.start ?? 0)}s)`, event: 'OnStart', action: 'executeJavaScript', js: script.js });
    keep(ctx, 'stacked entrance and exit effects, and effects Storyline has no built-in match for');
    if (script.usesWipe) warn(ctx, 'a wipe inside a stack of effects plays as a fade (the JavaScript API cannot clip an object)');
  }
  const motion = scriptedMotion(b);
  if (motion) {
    trigs += trigXml(g, { name: `Move ${b.name?.trim() || 'object'} along its ${motion.preset ?? 'curved'} path (starts ${n(motion.start)}s)`, event: 'OnStart', action: 'executeJavaScript', js: motionScript(storylineObjectId(partId(g)), motion, Math.max(0, motion.start - (b.timing?.start ?? 0)), b.timing?.start ?? 0, pose) });
    keep(ctx, 'curved and freeform motion paths');
  }
  const trigLst = trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />';
  const anim = !emphXml ? entr : entr === '<animEffect />' ? `<animEffect>${emphXml}</animEffect>` : entr.replace('</animEffect>', `${emphXml}</animEffect>`);
  const p = b.props as unknown as Record<string, unknown>;

  if (b.type === 'text') {
    const spec = textSpec(ctx, p);
    const dir = textDirection(ctx, p);
    return withStates(ctx, b, g, z, trigLst, anim, (o, st) => {
      const t = textTail(b, st.textColor ? { ...spec, color: hex6(st.textColor, spec.color) } : spec, o.g, o.copy ? null : starts, totalMs);
      const fit = p.autofit === 'grow' ? 'resize' : p.autofit === 'shrink' || dir !== 'not' ? 'none' : t.fits ? 'none' : 'resize';
      return `<textBox ${o.head('Text')} autoFit="${fit}" shdw="none" wrap="true" scrollOverflow="none" rtl="${p.rtl ? 'true' : 'false'}" defHorzAlign="l" horzAlign="${halignAttr(p.align as string)}" vertAlign="${valignAttr(p.valign as string)}" textDir="${dir}">${tmCtx('txtTmCtx', b, totalMs)}<childLst />${withLinks(o.trigs, t.links)}${o.states}<bG>${LINE_STYLE_NONE}${GRAD_NONE}${effectsXml({ glow: b.glow }, st)}</bG>${o.loc}${o.anim}${hLink}${t.text}${propBag()}${t.tail}</textBox>`;
    });
  }

  if (b.type === 'image') {
    const pp = b.props as ImageProps;
    const assetG = await mediaFor(ctx, String(p.src ?? ''), b.name || 'Picture', { w: b.w, h: b.h });
    if (assetG) {
      // A picture's states show the same picture, unless a state has a
      // picture of its own (a character's pose or face), which Storyline
      // keeps in that state the same way. Either way a trigger can set them.
      const stateAssets = new Map<string, string>();
      for (const st of [...Object.values(b.customStates ?? {}), ...Object.values(b.stateStyles ?? {})]) {
        if (st?.src && !stateAssets.has(st.src)) {
          const a = await mediaFor(ctx, st.src, b.name || 'Picture', { w: b.w, h: b.h });
          if (a) stateAssets.set(st.src, a);
        }
      }
      // The picture flags (state="...") are the ones Storyline writes. The
      // old 110663 made a picture hard to click in Storyline's editor (it
      // took several clicks, and with states it could only be selected by
      // dragging a box round it).
      const bytes = [...ctx.media.values()].find((m) => m.g === assetG)?.bytes;
      const box = { ...b, ...pictureFrame(pp, pp.look, bytes ? pngSize(bytes) : null, b).box };
      return withStates(ctx, box, g, z, trigLst, anim, (o, st) => {
        const asset = (st.src && stateAssets.get(st.src)) || assetG;
        const px = pictureXml(ctx, pp, st.look ?? pp.look, asset, box);
        return `<pic ${o.head('Picture', o.copy ? PIC_STATE_COPY : o.hasStates ? PIC_WITH_STATES : PIC_PLAIN)} assetG="${asset}" imgSet="true" blend="srcCpy" useFileName="false" freeForm="false">${tmCtx('tmCtx', b, totalMs)}<childLst />${o.trigs}${o.states}<bG>${LINE_STYLE_NONE}${GRAD_NONE}${effectsXml(b, st)}</bG>${flipLoc(o.loc, px.flipH, px.flipV)}${o.anim}${hLink}${propBag()}${px.geom}${DIAL}<langAltText />${px.crop}${px.format}</pic>`;
      }, '2');
    }
    warn(ctx, 'a picture could not be read and was left as an outline');
  }

  if (b.type === 'shape' && p.isLine) {
    const pts = String(p.points ?? '0,50 100,50').split(/\s+/).map((s) => s.split(',').map(Number));
    const [a, c] = [pts[0] ?? [0, 50], pts[pts.length - 1] ?? [100, 50]];
    const line: Block = { ...b, x: b.x + (a[0] / 100) * b.w, y: b.y + (a[1] / 100) * b.h, w: ((c[0] - a[0]) / 100) * b.w, h: ((c[1] - a[1]) / 100) * b.h };
    const t = textTail(line, null);
    return withStates(ctx, line, g, z, trigLst, anim, (o, st) => `<line ${o.head('Line')} autoFit="none" shdw="false" wrap="true" scrollOverflow="true" rtl="false" defHorzAlign="c" horzAlign="c" vertAlign="m" textDir="horz">${tmCtx('txtTmCtx', b, totalMs)}<childLst />${o.trigs}${o.states}${paintBg(null, hex6(st.borderColor ?? (p.borderColor as string), '000000'), Number(p.borderWidth) || 1, b, 1, st)}${o.loc}${o.anim}${hLink}${propBag()}${t.tail}</line>`);
  }

  if (b.type === 'hotspot') {
    if ((b.props as { shape?: string }).shape === 'freeform') warn(ctx, 'a freeform hotspot was saved as a rectangle round its outline; redraw it in Storyline with Insert > Hotspot > Freeform');
    // Storyline's rectangular hotspot: an invisible click area. Copied from a
    // real one, including the green tint Storyline shows only while editing.
    const hotBg = `<bG shine="false"><marg l="1" t="1" r="1" b="1" /><solidFill><clr><srgbClr val="2F912F" /><alpha val="46666" /></clr></solidFill><solidLine><clr><srgbClr val="2F912F" /></clr></solidLine><lineStyle w="2" scale="1" cap="flat" join="rnd" dash="sld" cmpnd="sng"><arrow scale="1"><begin type="none" sz="size5" /><end type="none" sz="size5" /></arrow></lineStyle><gradOvrlyFill type="lin" style="lin" rot="true" angle="90" blendMode="ovrly" alpha="1" scale="1" reverse="false" adjustY="0" overlayFillType="None"><centerPt x="1" y="1" /><fillRect l="0" t="0" r="0" b="0" /><stops /></gradOvrlyFill><shdw sz="100" blur="5" angle="90" dist="5"><preset val="noShdw" mode="noShdw" /><clr><srgbClr val="000000" /><alpha val="42745" /></clr></shdw><reflection type="none" /><glow type="none" spread="0"><clr><srgbClr val="00205B" /></clr></glow><softEdge type="none" spread="0" /><foreClr><srgbClr val="FFFFFF" /></foreClr></bG>`;
    const emptyDoc = xa('<Document xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Content><Block><Style /></Block></Content></Document>');
    return withStates(ctx, b, g, z, trigLst, '<animEffect />', (o) => `<clkAreaRect ${o.head('Rectangular Hotspot', '107271')} autoFit="none" shdw="false" wrap="true" scrollOverflow="true" rtl="false" defHorzAlign="c" horzAlign="c" vertAlign="m" textDir="horz">${tmCtx('txtTmCtx', b, totalMs)}<childLst />${o.trigs}${o.states}${hotBg}${o.loc}<animEffect />${hLink}<text>${emptyDoc}</text><fmtText></fmtText>${propBag()}${DIAL}<textMargin l="10" t="5" r="10" b="5" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><hLinkLst /></clkAreaRect>`);
  }

  // Shapes and buttons. Anything else becomes an outlined box that says what
  // it was, so the slide keeps its layout and nothing vanishes unnoticed.
  let tag = 'rect';
  let geom = '';
  let fill: string | null = null;
  let line: string | null = null;
  let lineW = 0;
  let text: TextOpts | null = null;
  let extra = ''; // attributes only some shapes carry
  let fillA = 1;
  let calloutAlign = false;
  let outlined = false;
  let wordsRtl = false, wordsGrow = false, wordsFixed = false, wordsDir = 'not';
  if (b.type === 'shape') {
    const kind = String(p.kind);
    const nodes = p.nodes as PathNode[] | undefined;
    const tail = p.tail as { x: number; y: number } | undefined;
    if (kind === 'roundedRectangle') { tag = 'roundRect'; geom = `<prstGeom><roundRect vertexSet="true" radius="${n(Math.min(0.5, (p.cornerRadius === undefined ? 12 : Number(p.cornerRadius) || 0) / Math.max(1, Math.min(b.w, b.h))))}" /></prstGeom>`; }
    else if (kind === 'ellipse') { tag = 'oval'; geom = '<prstGeom><oval vertexSet="false" /></prstGeom>'; }
    else if (kind === 'triangle') { tag = 'triangle'; geom = '<prstGeom><triangle vertexSet="false" v="0.5" /></prstGeom>'; }
    else if (kind === 'star' && nodes && nodes.length >= 6 && nodes.length % 2 === 0) {
      // A star keeps its point count and how deep the notches go.
      tag = 'star';
      geom = `<prstGeom><star vertexSet="false" radius="${n(Math.max(0.1, Math.min(0.9, Math.hypot(nodes[1].x - 50, nodes[1].y - 50) / Math.max(1, Math.hypot(nodes[0].x - 50, nodes[0].y - 50)))))}" points="${nodes.length / 2}" /></prstGeom>`;
    } else if (kind === 'arrowDown' && !nodes) {
      // With its adjustments set (vertexSet="true") Storyline 360 opens an
      // arrow only when it carries a text document, even an empty one; the
      // empty document is added below (ladder test, Dec 2026).
      tag = 'downArrow'; geom = '<prstGeom><downArrow vertexSet="true" cx="0.36002" cy="0.5" /></prstGeom>';
    }
    else if (kind === 'calloutRoundRect' && tail) {
      // Midline's callout body fills the top 70% of the block; Storyline's
      // shape is the body alone, with the tip measured from its top left.
      tag = 'roundRectCallout';
      // A callout is a text shape: Storyline 360 refuses one whose alignment
      // is "not" set or that lacks defTextShadow (ladder test, Dec 2026).
      extra = ' defTextShadow="false"'; calloutAlign = true;
      geom = `<prstGeom><roundRectCallout vertexSet="true" showV="true"><v x="${n(tail.x / 100)}" y="${n(tail.y / 70)}" /></roundRectCallout></prstGeom>`;
      b = { ...b, h: b.h * 0.7 };
    } else if (kind === 'calloutRectangle' && tail) {
      // Same form as the rounded callout above; rectCallout is the element
      // Storyline uses for its rectangle callout (CourseCraft census).
      tag = 'rectCallout';
      extra = ' defTextShadow="false"'; calloutAlign = true;
      geom = `<prstGeom><rectCallout vertexSet="true" showV="true"><v x="${n(tail.x / 100)}" y="${n(tail.y / 70)}" /></rectCallout></prstGeom>`;
      b = { ...b, h: b.h * 0.7 };
    } else if ((kind === 'calloutRectangle' || kind === 'calloutRoundRect') && !tail) {
      tag = kind === 'calloutRectangle' ? 'rect' : 'roundRect';
      if (tag === 'roundRect') geom = `<prstGeom><roundRect vertexSet="true" radius="${n(Math.min(0.5, 12 / Math.max(1, Math.min(b.w, b.h))))}" /></prstGeom>`;
    } else if (kind !== 'rectangle' || nodes || (p.points && !p.isLine)) {
      // Everything else keeps its outline as a freeform shape: holes (the
      // eyes and mouth of a smiley) go in as more outlines in the same path.
      const shape = outlineShape(p);
      if (shape) { tag = 'mergedShape'; geom = mergedGeom(shape.nodes, b.w, b.h, shape.rings, !!p.openPath); extra = ' mergeAction="exclude" fromFreeformImport="true"'; }
      else warn(ctx, `shape "${kind}" has no Storyline form and was saved as a rectangle`);
    }
    fill = p.noFill || p.fill === 'transparent' ? null : hex6(p.fill as string, 'FFFFFF');
    fillA = alphaOf(p.fill);
    lineW = Number(p.borderWidth) || 0;
    line = lineW > 0 && p.borderColor !== 'transparent' ? hex6(p.borderColor as string, '000000') : null;
    const words = wordsIn(b);
    if (words) {
      text = textSpec(ctx, words); wordsRtl = words.rtl === true; wordsGrow = words.autofit === 'grow'; wordsDir = textDirection(ctx, words);
      // Sideways words can't be measured against the box; shrunk ones fit it.
      wordsFixed = words.autofit === 'shrink' || wordsDir !== 'not';
      // A callout written as one outline, tail and all: its words stay in the
      // body, clear of the tail.
      if (!calloutAlign && wordsShare(p as unknown as ShapeProps) < 1) text.inset = { ...text.inset, b: text.inset.b + b.h * (1 - wordsShare(p as unknown as ShapeProps)) };
    }
  } else if (b.type === 'button') {
    tag = 'roundRect';
    // The corner radius is a fraction of the shorter side, as Storyline keeps it.
    geom = `<prstGeom><roundRect vertexSet="true" radius="${n(Math.min(0.5, (p.radius !== undefined ? Number(p.radius) : 10) / Math.max(1, Math.min(b.w, b.h))))}" /></prstGeom>`;
    const own = hex6((p.fill as string) ?? ctx.project.theme?.accent, '3DDC97');
    fill = own;
    // An outlined button's color is its line and its words. The inside is a
    // fully see-through fill, not "no fill", which Storyline does not take
    // clicks on.
    outlined = p.variant === 'outline';
    if (outlined) {
      fillA = 0; line = own; lineW = 2;
      // Its shadow would show through the inside and sit behind the words.
      if (b.shadow) { b = { ...b, shadow: undefined }; warn(ctx, 'the shadow of an outlined button was left out, as it would show through the button'); }
    }
    text = { html: `<p>${xa(String(p.label ?? 'Button'))}</p>`, size: Number(p.fontSize) || 16, color: hex6(p.textColor as string, outlined ? own : autoContrast(`#${own}`).slice(1).toUpperCase()), font: p.fontFamily ? String(p.fontFamily).split(',')[0].replace(/["']/g, '').trim() : DEFAULT_FONT, align: 'center', valign: 'center', bold: (Number(p.fontWeight) || 600) >= 600 && (weightFromName(String(p.fontFamily ?? '')) ?? 400) < 600, spacing: Number(p.letterSpacing) || undefined, inset: { l: 7, t: 3, r: 7, b: 3 } };
  } else if (b.type === 'statement') {
    // A statement card: a light rounded panel with a bold heading and body text.
    tag = 'roundRect';
    geom = '<prstGeom><roundRect vertexSet="true" radius="0.05" /></prstGeom>';
    fill = 'F4F7F5'; line = 'C5CEC7'; lineW = 1;
    const heading = String(p.heading ?? '');
    const body = String(p.body ?? '');
    text = { html: `${heading ? `<p><strong>${xa(heading)}</strong></p>` : ''}${body ? `<p>${xa(body)}</p>` : ''}` || '<p> </p>', size: 16, color: '1C211D', font: DEFAULT_FONT, align: 'left', valign: 'top', bold: false, inset: { l: 16, t: 12, r: 16, b: 12 } };
  } else if (b.type === 'progress') {
    // Storyline has no progress bar object, but it does keep the numbers:
    // the course position as built-in variables, or the author's own variable.
    const v = ctx.project.variables.find((x) => x.id === p.variableId);
    const value = p.source === 'variable' && v ? `%${v.name.replace(/[^A-Za-z0-9_]/g, '_')}%` : 'Slide %Project.SlideNumber% of %Project.TotalSlides%';
    text = { html: `<p>${value}</p>`, size: Math.max(14, Math.min(b.h * 0.5, 22 * scaleOf(ctx))), color: '3D4A42', font: DEFAULT_FONT, align: 'center', valign: 'center', bold: true, inset: { l: 7, t: 3, r: 7, b: 3 } };
  } else if (b.type === 'varDisplay') {
    // A variable readout: Storyline shows a variable's value wherever its
    // name sits between percent signs.
    // Midline's built-in readouts map onto Storyline's own variables. The
    // score has none without a result slide, so a Score variable is added and
    // each question's Correct layer adds to it.
    const raw = String(p.reference ?? '');
    const builtIn = ({ ProgressPercent: 'Project.Progress', SlideNumber: 'Project.SlideNumber', CurrentSlide: 'Project.SlideNumber', TotalSlides: 'Project.TotalSlides', ViewedSlides: 'Project.SlidesViewed', SlideName: 'Project.SlideTitle' } as Record<string, string>)[raw];
    const isScore = raw === 'Score' || raw === 'ScorePercent';
    // The quiz's own score is only filled in once the result slide submits
    // it, so anywhere else the running Score variable is shown.
    const live = ctx.hasResults && ctx.onResultSlide;
    if (isScore && !live) ctx.needsScore = true;
    const ref = builtIn ?? (isScore ? (live ? 'Quiz1.ScorePercent' : 'Score') : raw.replace(/[^A-Za-z0-9_.]/g, '_'));
    const label = p.label ? `<p><span style="font-size: ${Math.round((Number(p.fontSize) || 32) * 0.4)}px">${xa(String(p.label))}</span></p>` : '';
    if (p.tile) { tag = 'roundRect'; geom = '<prstGeom><roundRect vertexSet="true" radius="0.1" /></prstGeom>'; fill = 'FFFFFF'; line = 'C5CEC7'; lineW = 1; }
    text = { html: `<p>${xa(String(p.prefix ?? ''))}%${ref}%${xa(String(p.suffix ?? ''))}</p>${label}`, size: Math.min(Number(p.fontSize) || 32, Math.max(14, Math.round(b.w / 5))), color: hex6(p.color as string, '0B6B45'), font: DEFAULT_FONT, align: String(p.align ?? 'center'), valign: 'center', bold: true, inset: { l: 7, t: 3, r: 7, b: 3 } };
    if (raw === 'CourseName' || raw === 'ProjectName') text.html = `<p>${xa(ctx.project.title)}</p>${label}`;
    else if (!builtIn && !isScore && !ctx.project.variables.some((v) => v.name.replace(/[^A-Za-z0-9_]/g, '_') === ref)) warn(ctx, `a value display points at "${ref}", which is not one of the course's own variables, so Storyline will show the name as text`);
  } else {
    warn(ctx, `"${b.type}" blocks have no Storyline equivalent; an outlined box marks where each one was`);
    line = 'C2410C'; lineW = 1;
    text = { html: `<p>${xa(`${b.name || b.type} (Midline ${b.type} block, not converted)`)}</p>`, size: 14, color: 'C2410C', font: DEFAULT_FONT, align: 'center', valign: 'center', bold: false, inset: { l: 7, t: 3, r: 7, b: 3 } };
  }
  const t0 = textTail(b, text, g, starts, totalMs);
  const t = tag === 'downArrow' && !t0.text ? { ...t0, text: EMPTY_TEXT } : t0;
  // One copy of the shape per state, each with that state's colours. A
  // trigger can only switch to a state the object actually has.
  // wordsOnly: a see-through copy that only carries the words, drawn above
  // a state's own shapes so a hover bar does not cover the label.
  const copy = (look: StateStyle & { solid?: boolean }, wordsOnly = false): string => {
    const cg = guid();
    // On an outlined button a state's fill is the color of its line and words.
    const st: StateStyle = outlined && !look.solid
      ? { ...look, fill: undefined, borderColor: look.fill ?? look.borderColor, textColor: look.textColor ?? (p.textColor ? undefined : look.fill) } : look;
    const tt = text && (st.textColor || t.links || starts) ? textTail(b, st.textColor ? { ...text, color: hex6(st.textColor, text.color) } : text, cg) : t;
    const f = wordsOnly ? null : st.fill ? hex6(st.fill, fill ?? 'FFFFFF') : fill;
    // A border in the state's own fill colour only makes the shape a pixel
    // bigger on that state (a hover that seems to grow), so it is left out.
    const sameAsFill = !line && st.borderColor && hex6(st.borderColor, '') === (st.fill ? hex6(st.fill, '') : fill);
    const l = wordsOnly ? null : st.borderColor && !sameAsFill ? hex6(st.borderColor, line ?? '000000') : line;
    // A state's opacity (a faded Disabled look) has no whole-object form in
    // Storyline, so it fades the fill: the shape shows see-through.
    return `<${tag} ${head({ ...b, rotation: undefined, buttonSet: undefined }, cg, 0, '110855', tag)} autoFit="${text && !wordsFixed && (wordsGrow || !tt.fits) ? 'resize' : 'none'}" shdw="none" wrap="true" scrollOverflow="none" rtl="${wordsRtl}" defHorzAlign="c" horzAlign="${text ? halignAttr(text.align) : calloutAlign ? 'l' : 'not'}" vertAlign="${text ? valignAttr(text.valign) : calloutAlign ? 't' : 'not'}" textDir="${wordsDir}"${extra}>${tmCtx('txtTmCtx', b, totalMs)}<childLst />${withLinks('<trigLst />', tt.links)}<stateLst />${paintBg(f, l, st.borderColor && !lineW ? 1 : lineW, b, (st.fill ? alphaOf(st.fill) : fillA) * (st.opacity !== undefined ? Math.max(0, Math.min(1, st.opacity)) : 1), st)}${locXml(ctx, { ...b, x: 0, y: 0 })}<animEffect />${hLink}${tt.text}${propBag()}${geom}${tt.tail}</${tag}>`;
  };
  // A styled button's extra shapes (its accent bar) are drawn inside each
  // state, next to the face, the way Storyline keeps them.
  // A state with shapes of its own (a hover bar) draws those instead, with
  // their wipe in and out.
  const decor = b.type === 'button' && Array.isArray(p.decor) ? (p.decor as StateDecor[]) : [];
  const stateDecor = b.type === 'button' && Object.values(b.stateStyles ?? {}).some((st) => st?.decor?.length);
  const wipeXml = (k: 'entr' | 'exit', side: string | undefined, dur: number | undefined) => (side ? `<${k}><wipe dur="PT${n(dur ?? 0.75)}S" lvl="none" easingDir="none" easingType="lin" dir="none" wd="${side}" /></${k}>` : '');
  const decorXml = decor.length || stateDecor ? (st: StateStyle) => (st.decor ?? decor).map((d, i) => {
    const box = { ...b, name: 'Rectangle', rotation: undefined, x: (d.x / 100) * b.w, y: (d.y / 100) * b.h, w: (d.w / 100) * b.w, h: (d.h / 100) * b.h } as Block;
    const fx = wipeXml('entr', d.wipeIn, d.dur) + wipeXml('exit', d.wipeOut, d.dur);
    return `<rect ${head(box, guid(), i + 1, '110855', 'Rectangle').replace('acc="true"', 'acc="false"')} autoFit="none" shdw="none" wrap="true" scrollOverflow="none" rtl="false" defHorzAlign="c" horzAlign="not" vertAlign="not" textDir="not">${tmCtx('txtTmCtx', b, totalMs)}<childLst /><trigLst /><stateLst />${paintBg(hex6(d.fill, '000000'), null, 0, undefined, alphaOf(d.fill))}${locXml(ctx, box)}${fx ? `<animEffect>${fx}</animEffect>` : '<animEffect />'}${hLink}${propBag()}${textTail(box, null).tail}</rect>`;
  }).join('') + (st.decor?.length && text ? copy(st, true).replace(/zOrder="0"/, `zOrder="${(st.decor ?? []).length + 1}"`) : '') : undefined;
  const states = statesXml(b, copy, decorXml);
  return `<${tag} ${head(b, g, z, '110855', tag).replace('initState=""', `initState="${states ? 'Normal' : ''}"`)} autoFit="${text && !wordsFixed && (wordsGrow || !t.fits) ? 'resize' : 'none'}" shdw="none" wrap="true" scrollOverflow="none" rtl="${wordsRtl}" defHorzAlign="c" horzAlign="${text ? halignAttr(text.align) : calloutAlign ? 'l' : 'not'}" vertAlign="${text ? valignAttr(text.valign) : calloutAlign ? 't' : 'not'}" textDir="${wordsDir}"${extra}>${tmCtx('txtTmCtx', b, totalMs)}<childLst />${withLinks(trigLst, t.links)}${states ? `<stateLst>${states}</stateLst>` : '<stateLst />'}${paintBg(fill, line, lineW, b, fillA)}${locXml(ctx, b)}${anim}${hLink}${t.text}${propBag()}${geom}${t.tail}</${tag}>`;
}

// Builds a block's XML with its states. `mk` draws the object; for each state
// it is called again with that state's look and the copy's own fields (a new
// id, no triggers, no animation, placed at 0,0), the shape Storyline keeps in
// a state's <shapeLst>.
// copy: true for a state's copy of the object; hasStates: the object has
// states (both let a picture write the flags Storyline does).
interface StateParts { g: string; head: (fallbackName: string, state?: string) => string; trigs: string; states: string; loc: string; anim: string; copy: boolean; hasStates: boolean }
function withStates(ctx: Ctx, b: Block, g: string, z: number, trigLst: string, anim: string, mk: (o: StateParts, st: StateStyle) => string, stateFlag?: string): string {
  const copy = (st: StateStyle, cg = guid()): string => mk({
    g: cg,
    // A state's copy of the object is not a set member: only the object is.
    head: (name, state = '110855') => head({ ...b, rotation: undefined, buttonSet: undefined }, cg, 0, state, name),
    trigs: '<trigLst />', states: '<stateLst />', loc: locXml(ctx, { ...b, x: 0, y: 0 }), anim: '<animEffect />', copy: true, hasStates: true
  }, st);
  const states = statesXml(b, (st) => copy(st), undefined, stateFlag);
  return mk({
    g,
    head: (name, state = '110855') => head(b, g, z, state, name).replace('initState=""', `initState="${states ? 'Normal' : ''}"`),
    trigs: trigLst, states: states ? `<stateLst>${states}</stateLst>` : '<stateLst />', loc: locXml(ctx, b), anim, copy: false, hasStates: Boolean(states)
  }, {});
}

// The <state> list for a block's built-in and custom states: Normal first,
// then each state with a look, its shape copy drawn by `copy`.
function statesXml(b: Block, copy: (st: StateStyle) => string, extra?: (st: StateStyle) => string, stateFlag = '0'): string {
  const looks: [string, StateStyle][] = [];
  for (const [k, st] of Object.entries(b.stateStyles ?? {})) if (st && STATE_OUT[k] && k !== 'normal' && k !== 'hidden') looks.push([STATE_OUT[k], st]);
  for (const [k, st] of Object.entries(b.customStates ?? {})) if (st) looks.push([xa(k), st]);
  if (!looks.length && !extra) return '';
  const one = (name: string, inner: string) => {
    const innerG = /g="([^"]+)"/.exec(inner)?.[1] ?? guid();
    return `<state ${gv()} timeManagerVisibilityLocked="false" typeName="" id="0" state="${stateFlag}" showMasterSp="false" name="${name}" role="" resetMode="auto" layoutG="${STATE_LAYOUT_G}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" defG="${innerG}"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><sz w="0" h="0" /><bg>${GRAD_NONE.replace(BIG, '3.4028235E+38')}</bg><shapeLst>${inner}</shapeLst><trigLst /><trans /><text></text><shapeSz w="0" h="0" /></state>`;
  };
  // Extra shapes (a styled button's accent bar) ride along in every state.
  return one('Normal', copy({}) + (extra?.({}) ?? '')) + looks.map(([name, st]) => one(name, copy(st) + (extra?.(st) ?? ''))).join('');
}

// ---------- triggers ----------
interface TrigParts { random?: { min: number; max: number }; click?: string[]; email?: string; seek?: string; custom?: string; drop?: string[]; intersect?: string[]; time?: number; move?: string; emph?: string; watch?: { gs: string[]; state: string; include?: string }; frameState?: string; g?: string; submitG?: string; keys?: string; js?: string; open?: string; varChange?: string; event: string; action: string; sub?: string; intent?: string; navState?: string; slide?: string; shape?: string; layer?: string; other?: string; cond?: string; name?: string; group?: string; frameAction?: string; enabled?: boolean; edit?: string; cue?: string; moveBlock?: string; media?: string }
// The Midline trigger being written, when the pieces are marked (StoryKeep).
let trigMark = '';
function trigXml(owner: string, t: TrigParts): string {
  // "When the state of" names the watched state last and lists the objects.
  // The watched all / any / none goes on the <shape> even when the action
  // brought its own attributes there (a change of state writes
  // stateInclude="all"): Storyline reads the one value for the trigger.
  const shape0 = (t.shape ?? `setStateName="" setstateop="ass" stateInclude="${t.watch?.include ?? 'all'}" statesNot="are" stateName=""`).replace(/ stateName=""$/, ` stateName="${t.watch?.state ?? ''}"`);
  const shape = t.watch ? shape0.replace(/stateInclude="[^"]*"/, `stateInclude="${t.watch.include ?? 'all'}"`) : shape0;
  const other = t.other ?? 'op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True"';
  // "When a variable changes" names the watched variable next to the target one.
  const otherAttrs = t.varChange ? (other.includes('varG=') ? other.replace(/(varG="[^"]+")/, `$1 varChangeG="${t.varChange}"`) : `varChangeG="${t.varChange}" ${other}`) : other;
  return `<trig${trigMark} g="${t.g ?? guid()}" verG="${guid()}" name="${xa(t.name ?? '')}" type="user" edit="${t.edit ?? 'all'}" group="${t.group ?? 'none'}" copiedG="${owner}"><data enabled="${t.enabled === false ? 'false' : 'true'}" event="${t.event}" action="${t.action}" actSubType="${t.sub ?? 'next'}" NavigationIntent="${t.intent ?? 'Unspecified'}" NavigationState="${t.navState ?? 'None'}"><keyPress keys="${t.keys ?? 'None'}" case="false" /><slide ${t.slide ?? ''}showNav="false" /><scene /><shape ${shape}>${t.watch ? `<stateLst>${t.watch.gs.map((x) => `<g>${x}</g>`).join('')}</stateLst>` : '<stateLst />'}${t.drop?.length ? `<dropLst>${t.drop.map((x) => `<g>${x}</g>`).join('')}</dropLst>` : '<dropLst />'}${t.intersect?.length ? `<intersectLst>${t.intersect.map((x) => `<g>${x}</g>`).join('')}</intersectLst>` : '<intersectLst />'}<stopIntersectLst /><hoverLst /></shape>${t.click?.length ? `<clickLst>${t.click.map((x) => `<g>${x}</g>`).join('')}</clickLst>` : '<clickLst />'}<sldLayer ${t.layer ?? ''}/>${t.media ?? '<video /><audio />'}<other open="${t.open ? xa(t.open) : ''}" email="${t.email ? xa(t.email) : ''}" js="${t.js ? xa(t.js).replace(/\r?\n/g, '&#xA;') : ''}" ${otherAttrs} positiveCompletion="true" ${t.move ?? ''}time="PT${t.time ? n(t.time) : '0'}S" cuePoint="${t.cue ?? '-2147483648'}" useRandom="${t.random ? 'true' : 'false'}" randomMin="${t.random?.min ?? 0}" randomMax="${t.random?.max ?? 0}"${t.open ? '><browserOptions action="new" ctrls="def" wndSz="def"><custWndSz w="800" h="600" /></browserOptions></other>' : ' />'}${t.submitG ? `<interaction submitG="${t.submitG}" />` : '<interaction />'}${t.custom ?? ''}${t.seek ?? `<SeekTimeline target="${ZERO}" timeSeconds="0" cuePoint="-1" variableReference="false" useRelativeTime="false" relativeTime="NaN" modifyPlaybackState="false" playbackState="Play" />`}${t.emph ? `<emphasisAnimationData ${t.emph} />` : ''}<frame ${t.frameState ? `frameStateG="${t.frameState}" ` : ''}${t.frameAction ? `actionG="${t.frameAction}" ` : ''}restore="true" /></data>${t.cond ? `<condLst>${t.cond}</condLst>` : '<condLst />'}</trig>`;
}
const NAV_EDIT = 'variablename, subslides, keypresskeys, actions, operators, variablevalue, variableoperators';
const defaultNext = (owner: string) => trigXml(owner, { name: 'Navigation', edit: NAV_EDIT, group: 'next', event: 'OnNextButtonClick', action: 'jumpToSlide', sub: 'next', intent: 'Next', navState: 'Button, Gesture', cue: '0', frameAction: '0ec0db78-2e1d-4919-bde6-6824587f77c4' });
// Storyline writes the Previous trigger with the player's Previous button id
// as both its own id and its frame action, the same on every slide. A
// trigger with any other id shows as "when the user clicks (unassigned)".
const defaultPrev = (owner: string, g = 'ae475cc5-601c-414e-82c1-df8dc7d39471') => trigXml(owner, { g, name: 'Previous', edit: NAV_EDIT, event: 'OnClick', action: 'jumpToSlide', sub: 'prev', intent: 'Previous', navState: 'Button, Gesture', cue: '0', frameAction: g });

const STATE_OUT: Record<string, string> = { normal: 'Normal', visited: 'Visited', selected: 'Selected', disabled: 'Disabled', hidden: 'Hidden', hover: 'Hover', down: 'Down' };
// Storyline's own ids for the player's buttons, used as frameStateG.
const PLAYER_BUTTON_G: Record<string, string> = { next: '0ec0db78-2e1d-4919-bde6-6824587f77c4', back: 'ae475cc5-601c-414e-82c1-df8dc7d39471', submit: 'ded656e9-96d2-4bb0-825c-2290fa8c4a2b' };

function actionParts(ctx: Ctx, a: Action, sourceBlockId: string | undefined): Partial<TrigParts> | string {
  const self = (id: string) => (id === 'self' ? sourceBlockId ?? '' : id);
  const variable = (id: string): Variable | undefined => ctx.project.variables.find((v) => v.id === id);
  switch (a.type) {
    case 'nextSlide': return { action: 'jumpToSlide', sub: 'next' };
    case 'prevSlide': return { action: 'jumpToSlide', sub: 'prev' };
    case 'goToScene': {
      // Storyline jumps to a scene's first slide; write it as that jump.
      const first = sceneGroups(ctx.project).find((g) => g.scene?.id === a.sceneId)?.slides[0];
      return first && ctx.slideG.has(first.id) ? { action: 'jumpToSlide', sub: 'spec', slide: `jumpG="${jumpG(ctx, first.id)}" ` } : 'a jump to a deleted scene';
    }
    case 'playAudio': case 'pauseAudio': case 'stopMedia': {
      // Storyline's Play / Pause / Stop media: the object is named on
      // <audio> or <video> (playG, pauseG, stopG), as in Nathan's files.
      const id = self(a.blockId);
      const g = ctx.blockG.get(id);
      const deep = (bs: Block[]): Block[] => bs.flatMap((x) => [x, ...(x.type === 'group' ? deep((x.props as { blocks?: Block[] }).blocks ?? []) : [])]);
      const blk = deep(ctx.project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks))).find((x) => x.id === id);
      if (!g || !blk || (blk.type !== 'audio' && blk.type !== 'video')) return 'play, pause or stop a deleted or non-media object';
      const el = blk.type === 'video' ? 'video' : 'audio';
      const verb = a.type === 'playAudio' ? 'play' : a.type === 'pauseAudio' ? 'pause' : 'stop';
      return { action: `${verb}Media`, sub: el, media: el === 'video' ? `<video ${verb}G="${g}" /><audio />` : `<video /><audio ${verb}G="${g}" />` };
    }
    case 'exitCourse': return { action: 'exitProject', sub: 'next' };
    case 'goToSlide': return ctx.slideG.has(a.slideId) ? { action: 'jumpToSlide', sub: 'spec', slide: `jumpG="${jumpG(ctx, a.slideId)}" ` } : 'a jump to a deleted slide';
    case 'showLayer': return ctx.layerG.has(a.layerId) ? { action: 'showSubSlide', sub: 'spec', layer: `showG="${ctx.layerG.get(a.layerId)}" ` } : 'show a deleted layer';
    case 'hideLayer': return ctx.layerG.has(a.layerId) ? { action: 'hideSubSlide', sub: 'spec', layer: `showG="${ctx.layerG.get(a.layerId)}" hideG="${ctx.layerG.get(a.layerId)}" ` } : 'hide a deleted layer';
    // Restart this slide: Storyline's jump to the same slide. Its slides
    // reset on revisit by default (resetMode y), as Midline's restart does.
    case 'restartSlide': {
      const sg = ctx.slideG.get(ctx.currentSlideId);
      if (!sg) return 'a restart off any slide';
      if (ctx.project.slides.find((x) => x.id === ctx.currentSlideId)?.revisit === 'resume') warn(ctx, 'a "restart this slide" action saved as a jump to the same slide, which keeps its saved state because the slide is set to resume when revisited');
      return { action: 'jumpToSlide', sub: 'spec', slide: `jumpG="${sg}" ` };
    }
    // Close lightbox: Storyline's CloseWindow action ("Close lightbox" in its
    // own English text), as in a client course; no target.
    case 'closeLightbox': return { action: 'CloseWindow', sub: 'next' };
    // Set focus: Storyline's SetFocus action, the object in the shape's
    // setFocusShapeGuid (names from Storyline's own program files).
    case 'setFocus': {
      const id = self(a.blockId);
      return ctx.blockG.has(id) ? { action: 'SetFocus', sub: 'next', shape: `setFocusShapeGuid="${ctx.blockG.get(id)}" setStateName="" setstateop="ass" stateInclude="all" statesNot="are" stateName=""` } : 'set focus on a deleted object';
    }
    // Reset an object: back to the state it starts in (a state of its own,
    // or Normal), with Storyline's change of state.
    case 'resetBlock': {
      const id = self(a.blockId);
      const blk = ctx.project.slides.flatMap((sl) => sl.layers.flatMap((l) => flatBlocks(l.blocks))).find((x) => x.id === id);
      if (!blk || !ctx.blockG.has(id)) return 'a reset of a deleted object';
      const start = initStateOut(blk) || 'Normal';
      return { action: 'changeShapeState', shape: `setStateG="${ctx.blockG.get(id)}" setStateName="${start}" setstateop="ass" stateInclude="all" statesNot="are" stateName=""` };
    }
    case 'openLightbox': return ctx.slideG.has(a.slideId) ? { action: 'LightboxSlide', sub: 'spec', slide: `lightBoxG="${ctx.slideG.get(a.slideId)}" ` } : 'a lightbox of a deleted slide';
    case 'completeCourse': return { action: 'CompleteCourse' };
    case 'setVariable': {
      const v = variable(a.variableId);
      if (!v) return 'set a deleted variable';
      const val = v.type === 'boolean' ? `varVal1="" useVar="false" dblVal="0" boolVal="${a.value ? 'True' : 'False'}"`
        : v.type === 'number' ? `varVal1="" useVar="false" dblVal="${n(Number(a.value) || 0)}" boolVal="True"`
        : `varVal1="${xa(String(a.value ?? ''))}" useVar="false" dblVal="0" boolVal="True"`;
      return { action: 'adjustVar', sub: 'spec', other: `varG="${ctx.varG.get(v.id)}" op="ass" ${val}` };
    }
    case 'adjustVariable': {
      const v = variable(a.variableId);
      if (!v) return 'adjust a deleted variable';
      return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" op="add" varVal1="" useVar="false" dblVal="${n(a.delta)}" boolVal="True"` };
    }
    case 'setPlayerButton': {
      // A player button's state: no shape named, the button's id on <frame>.
      const state = a.enabled ? 'Normal' : a.hidden ? 'Hidden' : 'Disabled';
      return { action: 'changeShapeState', shape: `setStateName="${state}" setstateop="ass" stateInclude="all" statesNot="are" stateName=""`, frameState: PLAYER_BUTTON_G[a.button] };
    }
    case 'setState': case 'showBlock': case 'hideBlock': {
      const id = self(a.blockId);
      const state = a.type === 'setState' ? (a.state.startsWith('custom:') ? xa(a.state.slice(7)) : STATE_OUT[a.state]) : a.type === 'showBlock' ? 'Normal' : 'Hidden';
      return ctx.blockG.has(id) && state ? { action: 'changeShapeState', shape: `setStateG="${ctx.blockG.get(id)}" setStateName="${state}" setstateop="ass" stateInclude="all" statesNot="are" stateName=""` } : 'a state change on a deleted block';
    }
    // Storyline scores through a question object, not a trigger, so a bare
    // "mark the answer" has nowhere to go; the trigger's other actions stay.
    case 'markCorrect': case 'markIncorrect': return 'skip';
    // An author's own Submit button for the slide's freeform question.
    case 'submitQuestion': {
      const intr = ctx.slideIntrG.get(ctx.currentSlideId);
      return intr ? { name: 'SubmitInteraction', group: 'next', action: 'submitInteraction', submitG: intr, cue: '0' } : '"submit this slide\'s question", where the question itself was not saved,';
    }
    // Submit, review and reset results name the results slide they act on
    // in <customData> (CourseCraft's catalog of real files).
    case 'submitResults': case 'reviewResults': case 'resetQuiz': {
      const enumName = a.type === 'submitResults' ? 'SubmitQuizSL' : a.type === 'reviewResults' ? 'ReviewQuizSL' : 'ResetQuizSL';
      const rs = ctx.project.slides.find((s) => s.layers.some((l) => flatBlocks(l.blocks).some((b) => b.type === 'results')));
      const g = rs ? ctx.slideG.get(rs.id) : undefined;
      if (!g) return `${a.type === 'submitResults' ? 'submitting' : a.type === 'reviewResults' ? 'reviewing' : 'resetting'} results with no results slide to name (add a results block)`;
      return { action: enumName, cue: '0', custom: `<customData enumName="${enumName}" data="" g="${g}" bool="false" />` };
    }
    case 'printResults':
      return { action: 'executeJavaScript', js: 'window.print();' };
    // Storyline's own Print slide (action="PrintSlide", from a course made in Storyline).
    case 'printSlide': return { action: 'PrintSlide', sub: 'me' };
    case 'backgroundAudio': {
      // Named like any other audio, by the playlist's g. Pause is from a course
      // made in Storyline; play and stop follow the same form as other audio.
      const g = ctx.keep ? ctx.keep.musicG : ctx.musicG;
      return g ? { action: `${a.op}Media`, sub: 'audio', media: `<video /><audio ${a.op}G="${g}" />` } : `${a.op} the background audio, which is not in the Storyline file,`;
    }
    case 'playMotion': {
      const id = self(a.blockId);
      const path = ctx.pathG.get(id);
      return path && ctx.blockG.has(id) ? { action: 'Move', sub: 'next', moveBlock: id, move: `moveG="${ctx.blockG.get(id)}" motionPathG="${path}" ` } : 'a move along a path that was not saved';
    }
    case 'pulseBlock': {
      // Storyline's emphasis effects differ from Midline's; each becomes a
      // Teeter, the one form confirmed in a real file.
      const id = self(a.blockId);
      const anim = ctx.emphG.get(id);
      return anim && ctx.blockG.has(id) ? { action: 'Emphasize', sub: 'spec', emph: `ShapeGuid="${ctx.blockG.get(id)}" EmphasisAnimationGuid="${anim}"` } : 'an emphasis on a block that cannot carry one';
    }
    // Everything below has no Storyline action, so it travels as an Execute
    // JavaScript trigger: working script where one exists, otherwise a comment
    // that says what the trigger did, so the logic is not lost.
    // Set score: Storyline has no action for it, so a script hands the score
    // to the LMS through the functions Storyline's own published SCORM/AICC
    // files define (SetScore, SetPassed, SetFailed in lms/API.js and
    // scormdriver.js, reached from the player as lms.js does: lmsAPI = parent).
    // Passed/failed is written only when finishing needs a pass, as Midline's
    // own SCORM tracking does.
    case 'setScore': {
      const score = Math.max(0, Math.min(100, Number(a.score) || 0));
      const gated = completionNeedsPass(ctx.project);
      const pass = passingScoreOf(ctx.project);
      return { action: 'executeJavaScript', js: [
        '// From Midline: set score. Reports the score to the LMS (published for LMS only).',
        'var w = window, api = null;',
        'for (var i = 0; i < 4 && w; i++) { if (typeof w.SetScore === "function") { api = w; break; } if (w === w.parent) break; w = w.parent; }',
        `if (api) { api.SetScore(${score}, 100, 0);${gated ? ` if (${score} >= ${pass}) { api.SetPassed(); } else { api.SetFailed(); }` : ''} }`,
      ].join('\n') };
    }
    case 'executeJs':
      // Scripts that use Storyline's own API travel as they are; only Midline's
      // forge object needs a note.
      return { action: 'executeJavaScript', js: /\bforge\./.test(a.code) ? `// From Midline. forge.get / forge.set calls need rewriting for Storyline: getVar / setVar.\n${a.code}` : a.code };
    case 'openUrl':
      return { action: 'jumpToFileUrl', open: a.url };
    case 'openFile': {
      // A web address travels as Jump to URL/file. A packed file can't: the
      // .story keeps only a path on the author's computer.
      const r = ctx.project.resources?.find((x) => x.id === a.resourceId);
      if (r && /^https?:/i.test(r.url)) return { action: 'jumpToFileUrl', open: r.url };
      return r ? `opening the packed file "${r.title}" (add it again in Storyline with Jump to URL/file)` : 'opening a deleted file';
    }
    case 'resetVariable': {
      const v = variable(a.variableId);
      return v ? { action: 'executeJavaScript', js: `GetPlayer().SetVar(${JSON.stringify(v.name.replace(/[^A-Za-z0-9_]/g, '_'))}, ${JSON.stringify(v.defaultValue)});` } : 'reset a deleted variable';
    }
    case 'mathVariable': {
      const v = variable(a.variableId);
      if (!v) return 'change a deleted variable';
      // Multiply and divide by a number: op="mult" and op="div", both opened
      // in Storyline from ladder files (2026-12-09). The other operations'
      // XML is not confirmed yet, so they travel as working JavaScript.
      const SLOP: Partial<Record<string, string>> = { add: 'add', subtract: 'minus', multiply: 'mult', divide: 'div' };
      const fromV = a.fromVariableId ? variable(a.fromVariableId) : undefined;
      // Add, subtract, multiply or divide by another number variable:
      // useVar with it in var1G, as in client game courses.
      if (SLOP[a.op] && fromV && fromV.type === 'number' && v.type === 'number' && ctx.varG.get(fromV.id)) {
        return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" var1G="${ctx.varG.get(fromV.id)}" op="${SLOP[a.op]}" varVal1="" useVar="true" dblVal="0" boolVal="True"` };
      }
      if ((a.op === 'add' || a.op === 'subtract') && !a.fromVariableId && v.type === 'number') {
        return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" op="${a.op === 'add' ? 'add' : 'minus'}" varVal1="" useVar="false" dblVal="${n(Number(a.value ?? 0))}" boolVal="True"` };
      }
      if ((a.op === 'multiply' || a.op === 'divide') && !a.fromVariableId && v.type === 'number' && (a.op === 'multiply' || Number(a.value ?? 0) !== 0)) {
        return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" op="${a.op === 'multiply' ? 'mult' : 'div'}" varVal1="" useVar="false" dblVal="${n(Number(a.value ?? 0))}" boolVal="True"` };
      }
      const nm = (x: Variable) => JSON.stringify(x.name.replace(/[^A-Za-z0-9_]/g, '_'));
      const cur = `p.GetVar(${nm(v)})`;
      const from = a.fromVariableId ? variable(a.fromVariableId) : undefined;
      // "Set X to the value of variable Y": Storyline's own form (useVar with
      // Y in var1G), as in a client course. Only when both have a g here.
      if (a.op === 'copy' && from && ctx.varG.get(from.id) && from.type === v.type) {
        return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" var1G="${ctx.varG.get(from.id)}" op="ass" varVal1="" useVar="true" dblVal="0" boolVal="True"` };
      }
      // "Set to a random number": Storyline's own, for the whole numbers it takes.
      if (a.op === 'random' && v.type === 'number') {
        const ends = [Number(a.value ?? 0), Number(a.max ?? a.value ?? 0)], min = Math.ceil(Math.min(...ends)), max = Math.floor(Math.max(...ends));
        if (min >= 0 && max <= RANDOM_MAX && min <= max) return { action: 'adjustVar', sub: 'next', other: `varG="${ctx.varG.get(v.id)}" op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True"`, random: { min, max } };
      }
      const by = from && a.op !== 'copy' ? `Number(p.GetVar(${nm(from)}))` : String(Number(a.value ?? 0));
      const expr = a.op === 'add' ? `${cur} + ${by}`
        : a.op === 'subtract' ? `${cur} - ${by}`
        : a.op === 'multiply' ? `${cur} * ${by}`
        : a.op === 'divide' ? (by !== '0' ? `${cur} / ${by}` : '')
        : a.op === 'modulus' ? (by !== '0' ? `${cur} % ${by}` : '')
        : a.op === 'toggle' ? `!${cur}`
        : a.op === 'random' ? randomExpr(Number(a.value ?? 0), Number(a.max ?? a.value ?? 0))
        : a.op === 'copy' && from ? `p.GetVar(${nm(from)})` : '';
      if (!expr) return 'a variable change with nothing to do';
      return { action: 'executeJavaScript', js: `var p = GetPlayer();\np.SetVar(${nm(v)}, ${expr});` };
    }
    case 'model3d': {
      // The model's web object watches a text variable for commands.
      const id = self(a.blockId);
      const blk = ctx.project.slides.flatMap((sl) => sl.layers.flatMap((l) => flatBlocks(l.blocks))).find((x) => x.id === id);
      if (!blk || blk.type !== 'model3d') return 'a 3D model action on a deleted model';
      const g = ensureVar(ctx, model3dCmdVariableName(id), 'text', '');
      return { action: 'adjustVar', sub: 'spec', other: `varG="${g}" op="ass" varVal1="${xa(model3dCommand(a, blk.props as Model3dProps))}" useVar="false" dblVal="0" boolVal="True"` };
    }
    case 'sendEmail': {
      // Storyline's own "Send email to": action sendEmail with the address,
      // or a whole mailto: link when there is a subject or body, in the
      // email attribute (both forms in client courses).
      const href = mailtoHref(a);
      if (!href) return 'an email action with no address';
      return { action: 'sendEmail', sub: 'next', email: a.subject || a.body ? href : a.to.trim().replace(/^mailto:/i, '') };
    }
    // Pause, resume and jump to a time on this slide's timeline: Storyline's
    // own actions (PauseTimeline / ResumeTimeline / SeekTimeline, with the
    // slide's g in pauseG / resumeG and the seek's target), as in 5,000+
    // Storyline files on this machine.
    case 'pauseTimeline': case 'resumeTimeline': case 'seekTimeline': {
      const sg = ctx.slideG.get(ctx.currentSlideId);
      if (!sg) return 'a timeline action off any slide';
      const base = 'op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True"';
      if (a.type === 'pauseTimeline') return { action: 'PauseTimeline', sub: 'me', other: `${base} pauseG="${sg}"` };
      if (a.type === 'resumeTimeline') return { action: 'ResumeTimeline', sub: 'me', other: `${base} resumeG="${sg}"` };
      return { action: 'SeekTimeline', sub: 'me', other: `${base} resumeG="${sg}"`, seek: `<SeekTimeline target="${sg}" timeSeconds="${n(Math.max(0, Number(a.seconds) || 0))}" cuePoint="-1" variableReference="false" useRelativeTime="false" relativeTime="NaN" modifyPlaybackState="false" playbackState="Play" />` };
    }
    // Restart the timeline: jump to 0 s and play, the "jump to time" form
    // with modifyPlaybackState="true" found in a client course.
    case 'restartTimeline': {
      const sg = ctx.slideG.get(ctx.currentSlideId);
      if (!sg) return 'a timeline restart off any slide';
      return { action: 'SeekTimeline', sub: 'me', other: `op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True" resumeG="${sg}"`, seek: `<SeekTimeline target="${sg}" timeSeconds="0" cuePoint="-1" variableReference="false" useRelativeTime="false" relativeTime="NaN" modifyPlaybackState="true" playbackState="Play" />` };
    }
    default: {
      warn(ctx, `"${a.type}" has no Storyline action; it was saved as an Execute JavaScript trigger holding a note`);
      return { action: 'executeJavaScript', js: `// Midline action with no Storyline equivalent: ${JSON.stringify(a)}` };
    }
  }
}

// Same inward rounding as the runtime: 1.5 to 3.5 draws 2 or 3.
export function randomAttrs(v: Variable): string {
  const r = randomRange(v);
  return `isRandom="${r ? 'true' : 'false'}" randomMin="${r?.min ?? 0}" randomMax="${r?.max ?? 0}"`;
}
export function randomExpr(a: number, b: number): string {
  const lo = Math.ceil(Math.min(a, b));
  const hi = Math.floor(Math.max(a, b));
  return hi < lo ? '' : `${lo} + Math.floor(Math.random() * ${hi - lo + 1})`;
}

// Text tests Storyline has no saved form for (contains, starts with, ends
// with, is empty; 18 likely op names all made it call the file corrupt,
// 2026-12-13). Each becomes a MidlineTest variable that an Execute
// JavaScript trigger, placed just before on the same event, sets to the
// test's result; the trigger itself then checks that variable. Case is
// ignored, as in Midline's player.
const TEXT_TEST_OPS = new Set(['contains', 'notContains', 'startsWith', 'endsWith', 'isEmpty', 'notEmpty']);
function textTests(ctx: Ctx, conds: Condition[]): { js: string; conds: Condition[]; extra: Variable[] } | null {
  if (!conds.some((c) => !c.blockId && !c.builtIn && !c.score && TEXT_TEST_OPS.has(c.operator ?? ''))) return null;
  const lines: string[] = [];
  const out: Condition[] = [];
  const extra: Variable[] = [];
  const get = (v: Variable) => `low(p.GetVar(${JSON.stringify(safeVar(v.name))}))`;
  for (const c of conds) {
    if (c.blockId || c.builtIn || c.score || !TEXT_TEST_OPS.has(c.operator ?? '')) { out.push(c); continue; }
    const v = ctx.project.variables.find((x) => x.id === c.variableId);
    const other = c.compareVariableId ? ctx.project.variables.find((x) => x.id === c.compareVariableId) : undefined;
    if (!v || (c.compareVariableId && !other)) return null;
    ctx.textTests = (ctx.textTests ?? 0) + 1;
    const name = `MidlineTest${ctx.textTests}`;
    const g = ensureVar(ctx, name, 'bool', 'False');
    if (!g) return null;
    const id = `__midline_test_${ctx.textTests}`;
    ctx.varG.set(id, g);
    extra.push({ id, name, type: 'boolean', defaultValue: false });
    const a = get(v);
    const b = other ? get(other) : JSON.stringify(String(c.value ?? c.equals ?? '').toLowerCase());
    const raw = `p.GetVar(${JSON.stringify(safeVar(v.name))})`;
    const test = c.operator === 'contains' ? `${a}.indexOf(${b}) !== -1`
      : c.operator === 'notContains' ? `${a}.indexOf(${b}) === -1`
      : c.operator === 'startsWith' ? `${a}.indexOf(${b}) === 0`
      : c.operator === 'endsWith' ? `ends(${a}, ${b})`
      : c.operator === 'isEmpty' ? `empty(${raw})` : `!empty(${raw})`;
    lines.push(`p.SetVar(${JSON.stringify(name)}, ${test});`);
    out.push({ variableId: id, operator: 'eq', value: true });
  }
  const js = [
    '// From Midline: works out a text test Storyline has no condition for, for the trigger after this one.',
    'var p = GetPlayer();',
    'function low(x) { return x === null || x === undefined ? "" : String(x).toLowerCase(); }',
    'function ends(a, b) { return b.length === 0 || a.slice(-b.length) === b; }',
    'function empty(x) { return x === null || x === undefined || x === "" || x === false; }',
    ...lines,
  ].join('\n');
  return { js, conds: out, extra };
}

// Storyline's own names (see storyImport OPS): noteq, lte, btw, eqIgnore and
// noteqIgnore are as it writes them (about 1,000 ignore-case text tests in
// local Storyline files).
const COND_OPS: Record<string, string> = { eq: 'eq', ne: 'noteq', lt: 'lt', gt: 'gt', gte: 'gte', lte: 'lte', between: 'btw', eqIgnoreCase: 'eqIgnore', neIgnoreCase: 'noteqIgnore' };
function condXml(ctx: Ctx, conds: Condition[], logic: 'and' | 'or', extra: Variable[] = []): string | null {
  let out = '';
  const vars = extra.length ? [...ctx.project.variables, ...extra] : ctx.project.variables;
  for (const c of conds) {
    const v = vars.find((x) => x.id === c.variableId);
    const op = COND_OPS[c.operator ?? 'eq'];
    if (c.blockId) {
      // "This object is (not) in a state": the test sits in <shapeState>.
      const shapeG = ctx.blockG.get(c.blockId);
      const st = c.blockState ?? 'visited';
      const name = st.startsWith('custom:') ? xa(st.slice(7)) : STATE_OUT[st];
      if (!shapeG || !name || (c.operator && c.operator !== 'eq' && c.operator !== 'ne')) return null;
      out += `<trigCond ${gv()} lightBox="false" op="eq" strVal1="" strVal2="" floatVal1="0" floatVal2="0" boolVal="" varG="${ZERO}" varG2="${ZERO}" dataType="state" andOr="${logic}"><shapeState shapeG="${shapeG}" op="${c.operator === 'ne' ? 'noteq' : 'eq'}" name="${name}" /></trigCond>`;
      continue;
    }
    if (c.score && !c.quizId && ctx.quiz && op && op !== 'btw') {
      // The course score: Storyline's quiz ScorePercent. Against the pass
      // mark it compares with the quiz's PassPercent, as Storyline's own
      // result slide does ("Score >= PassMark", dataType="var").
      const value = Number(c.value ?? c.equals) || 0;
      const vsPass = value === passingScoreOf(ctx.project);
      out += `<trigCond ${gv()} lightBox="false" op="${op}" strVal1="" strVal2="" floatVal1="${vsPass ? 0 : n(value)}" floatVal2="0" boolVal="" varG="${ctx.quiz.scorePct}" varG2="${vsPass ? ctx.quiz.passPct : ZERO}" dataType="${vsPass ? 'var' : 'value'}" andOr="${logic}"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>`;
      continue;
    }
    if (c.builtIn) {
      // A built-in: the shell's own variable, compared like a user variable.
      const g = ctx.builtInG?.get(c.builtIn);
      const def = builtInDef(c.builtIn);
      if (!g || !def || !op) return null;
      const value = c.value ?? c.equals;
      const num = def.type === 'number' ? Number(value) || 0 : 0;
      out += `<trigCond ${gv()} lightBox="false" op="${op}" strVal1="${def.type === 'string' ? xa(String(value ?? '')) : ''}" strVal2="" floatVal1="${n(num)}" floatVal2="0" boolVal="${def.type === 'boolean' && value ? 'True' : ''}" varG="${g}" varG2="${ZERO}" dataType="value" andOr="${logic}"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>`;
      continue;
    }
    if (!v || !op) return null;
    const other = c.compareVariableId ? vars.find((x) => x.id === c.compareVariableId) : undefined;
    if (c.compareVariableId && (!other || op === 'btw')) return null;
    const value = c.value ?? c.equals;
    const num = v.type === 'number' ? Number(value) || 0 : 0;
    const num2 = op === 'btw' ? Number(c.value2) || 0 : 0;
    const boolVal = v.type === 'boolean' && value && !other ? 'True' : '';
    out += `<trigCond ${gv()} lightBox="false" op="${op}" strVal1="${v.type === 'string' && !other ? xa(String(value ?? '')) : ''}" strVal2="" floatVal1="${other ? 0 : n(num)}" floatVal2="${n(num2)}" boolVal="${boolVal}" varG="${ctx.varG.get(v.id)}" varG2="${other ? ctx.varG.get(other.id) : ZERO}" dataType="${other ? 'var' : 'value'}" andOr="${logic}"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>`;
  }
  return out;
}

// Triggers grouped by the element that owns them in Storyline: the slide, a
// layer, or a shape.
function sortTriggers(ctx: Ctx, slide: Slide): { slideTrigs: string; layerTrigs: Map<string, string>; blockTrigs: Map<string, string>; customNext: boolean; customBack: boolean } {
  const slideG = ctx.slideG.get(slide.id)!;
  ctx.currentSlideId = slide.id;
  let slideTrigs = '';
  let customNext = false;
  let customBack = false;
  const layerTrigs = new Map<string, string>();
  const blockTrigs = new Map<string, string>();
  const push = (m: Map<string, string>, k: string, x: string) => m.set(k, (m.get(k) ?? '') + x);

  const asked = savesAsQuestion(slide);
  for (const t of slide.triggers) {
    if (asked && picksItself(slide, t)) continue; // the question object does it
    trigMark = ctx.keep ? ` mt="${xa(t.id)}"` : '';
    ctx.holding = Boolean(ctx.keep?.asWas.has(t.id));
    // A click on a 3D model's hotspot: the model is a web object, which
    // writes the hotspot's id to a text variable on each click (blank first,
    // so a second click on the same one changes it again). The trigger runs
    // when that variable changes and holds the id.
    let hsVarG: string | undefined;
    if (t.hotspotId) {
      const id = t.sourceBlockId ?? '';
      if (t.event !== 'onClick' || !ctx.blockG.get(id) || ((t.conditions?.length ?? 0) > 0 && t.conditionLogic === 'or')) {
        warn(ctx, 'a trigger on a 3D model hotspot was left out (only a click, with no "or" conditions, can be saved)');
        continue;
      }
      hsVarG = ensureVar(ctx, model3dHotspotVariableName(id), 'text', '');
    }
    const tests = textTests(ctx, t.conditions ?? []);
    if (tests) warn(ctx, 'a text test (contains, starts with, ends with or is empty) was saved as an Execute JavaScript trigger that sets a MidlineTest variable just before the trigger that checks it; it works in the published course, not in Storyline\'s preview');
    const ownCond = condXml(ctx, tests ? tests.conds : t.conditions, t.conditionLogic ?? 'and', tests?.extra);
    const cond = ownCond === null || !hsVarG ? ownCond
      : `<trigCond ${gv()} lightBox="false" op="eq" strVal1="${xa(t.hotspotId!)}" strVal2="" floatVal1="0" floatVal2="0" boolVal="" varG="${hsVarG}" varG2="${ZERO}" dataType="value" andOr="and"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>` + ownCond;
    if (cond === null) { warn(ctx, 'a trigger with a condition Storyline cannot express here (a deleted object or variable, or a text comparison such as contains) was left out'); continue; }
    // An action aimed at a group plays on each block written in its place,
    // except a motion path a group saved as a Storyline group keeps itself.
    const spread = t.actions.flatMap((a): Action[] => {
      if (a.type !== 'playMotion' && a.type !== 'pulseBlock') return [a];
      const gid = a.blockId === 'self' ? t.sourceBlockId ?? '' : a.blockId;
      if (a.type === 'playMotion' && ctx.pathG.has(gid)) return [a];
      const kids = ctx.groupKids.get(gid);
      return kids ? kids.map((blockId) => ({ ...a, blockId })) : [a];
    });
    // The text tests' script runs first, with no conditions of its own.
    const testAction: Action | null = tests ? { type: 'executeJs', code: tests.js } : null;
    if (testAction) spread.unshift(testAction);
    // Show/hide toggle: Storyline has no toggle action, so it becomes five
    // plain triggers on the same event, run in order. A number variable
    // MidlineToggle remembers which way to go: 1 when the trigger's own
    // conditions pass, 2 if the object is hidden, then hide on 1 or show on
    // 2, then back to 0.
    const steps = new Map<Action, { parts: Partial<TrigParts>; cond: string | null; step: string }>();
    for (let i = spread.length - 1; i >= 0; i--) {
      const a = spread[i];
      if (a.type !== 'toggleBlock') continue;
      const id = a.blockId === 'self' ? t.sourceBlockId ?? '' : a.blockId;
      const bg = ctx.blockG.get(id);
      const tg = bg && ensureVar(ctx, 'MidlineToggle', 'num', '0');
      if (!bg || !tg) continue;
      const setT = (v: number): Partial<TrigParts> => ({ action: 'adjustVar', sub: 'next', other: `varG="${tg}" op="ass" varVal1="" useVar="false" dblVal="${v}" boolVal="True"` });
      const isT = (v: number) => `<trigCond ${gv()} lightBox="false" op="eq" strVal1="" strVal2="" floatVal1="${v}" floatVal2="0" boolVal="" varG="${tg}" varG2="${ZERO}" dataType="value" andOr="and"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>`;
      const hidden = `<trigCond ${gv()} lightBox="false" op="eq" strVal1="" strVal2="" floatVal1="0" floatVal2="0" boolVal="" varG="${ZERO}" varG2="${ZERO}" dataType="state" andOr="and"><shapeState shapeG="${bg}" op="eq" name="Hidden" /></trigCond>`;
      const state = (name: string): Partial<TrigParts> => ({ action: 'changeShapeState', shape: `setStateG="${bg}" setStateName="${name}" setstateop="ass" stateInclude="all" statesNot="are" stateName=""` });
      const list: { parts: Partial<TrigParts>; cond: string | null; step: string }[] = [
        { parts: setT(1), cond: null, step: 'start' },
        { parts: setT(2), cond: isT(1) + hidden, step: 'it is hidden' },
        { parts: state('Hidden'), cond: isT(1), step: 'hide' },
        { parts: state('Normal'), cond: isT(2), step: 'show' },
        { parts: setT(0), cond: '', step: 'done' },
      ];
      const marks = list.map((x) => { const m = { ...a } as Action; steps.set(m, x); return m; });
      spread.splice(i, 1, ...marks);
    }
    if (steps.size) warn(ctx, 'a show/hide toggle was saved as five Storyline triggers in a row, using a number variable MidlineToggle (Storyline has no toggle action)');
    for (const a of spread) {
      const step = steps.get(a);
      const parts = step ? step.parts : actionParts(ctx, a, t.sourceBlockId);
      if (parts === 'skip') { warn(ctx, 'a "mark the answer right or wrong" action was left out: Storyline scores through its question objects (the trigger\'s other actions were kept)'); continue; }
      if (typeof parts === 'string') { warn(ctx, `a trigger was left out: ${parts} has no confirmed Storyline form`); continue; }
      // Every trigger gets a name an author can read in Storyline's list.
      const said = describeTrigger(t, slide, ctx.project).replace(/\s+/g, ' ').trim();
      const tname = (said.length > 90 ? said.slice(0, 89) + '\u2026' : said) + (spread.length > 1 ? ` (${spread.indexOf(a) + 1} of ${spread.length})` : '');
      const base = { ...parts, cond: a === testAction ? '' : step && step.cond !== null ? step.cond : cond, enabled: t.enabled, name: a === testAction ? `Midline text test for: ${tname}` : step ? `${tname} (toggle: ${step.step})` : tname } as TrigParts;
      const src = t.sourceBlockId && ctx.blockG.get(t.sourceBlockId);
      if (hsVarG) { slideTrigs += trigXml(slideG, { ...base, event: 'OnVariableValueChange', varChange: hsVarG }); continue; }
      switch (t.event) {
        case 'onClick': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnClick' })); break;
        case 'onHover': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnMouseHover' })); break;
        // Double-click and right-click: no sample in 5,000 real files, but
        // Storyline opened and published both (2026-12-12) and they fired in
        // its player.
        case 'onDoubleClick': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnDoubleClick' })); break;
        case 'onRightClick': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnRightClick' })); break;
        // "When the control loses focus": Storyline's own event for text entry fields.
        case 'onLoseFocus': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnLostFocus' })); break;
        // "When the user clicks outside" the object: on the slide or the
        // object's layer, with the object in clickLst (as in client courses).
        case 'onClickOutside': {
          if (!src) break;
          const home = slide.layers.find((l) => flatBlocks(l.blocks).some((b) => b.id === t.sourceBlockId));
          const lg = home && home !== slide.layers[0] ? ctx.layerG.get(home.id) : undefined;
          if (lg) push(layerTrigs, home!.id, trigXml(lg, { ...base, event: 'OnClicksOutSide', click: [src] }));
          else slideTrigs += trigXml(slideG, { ...base, event: 'OnClicksOutSide', click: [src] });
          break;
        }
        // "When media completes", on the audio or video object itself.
        case 'onMediaEnd': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnMediaComplete' })); break;
        case 'onDragOver':
          // Storyline rejects event="OnDragOver" (with the target in dropLst
          // or hoverLst, Nathan's ladder of 2026-12-10), and no real file
          // shows its true form yet, so it is left out and reported.
          warn(ctx, 'a "drag over" trigger was left out (its Storyline form is not known yet); add it again in Storyline');
          break;
        case 'onDropOn': {
          // Storyline keeps a drop trigger on the dragged object and names
          // its targets in shape > dropLst (confirmed 2026-12-10).
          const tg = t.targetBlockId && ctx.blockG.get(t.targetBlockId);
          if (src && tg) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnDrop', drop: [tg] }));
          else warn(ctx, 'a drag trigger with no drop target was left out');
          break;
        }
        case 'onIntersect': {
          // Storyline keeps "object intersects" on the moving object and
          // names the other one in shape > intersectLst (event name from
          // CourseCraft's census of real files; not yet opened by us).
          const tg = t.targetBlockId && ctx.blockG.get(t.targetBlockId);
          if (src && tg) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnIntersect', intersect: [tg] }));
          else warn(ctx, 'an "overlaps" trigger with no other object was left out');
          break;
        }
        case 'onEntersSlide':
          // Storyline's "object enters the slide", on the object itself
          // (event name from a course made in Storyline).
          if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnEntersSlide' }));
          break;
        case 'onIntersectEnd':
          // No real file shows "intersection ends" yet (only stopIntersectLst
          // is known), so it is left out and reported rather than guessed.
          warn(ctx, 'a "stops overlapping" trigger was left out (its Storyline form is not known yet); add it again in Storyline');
          break;
        case 'onKeyPress': {
          const k = t.key ?? '';
          const keys = toStoryKey(k);
          if (keys) slideTrigs += trigXml(slideG, { ...base, event: 'OnKeyPress', keys: xa(keys) });
          else warn(ctx, `a key-press trigger on "${k}" was left out: Storyline has no name for that key`);
          break;
        }
        case 'onAnimationComplete': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnAnimationComplete' })); break;
        case 'onBlockEnters': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnStart' })); break;
        case 'onBlockExits': if (src) push(blockTrigs, t.sourceBlockId!, trigXml(src, { ...base, event: 'OnEnd', cue: '0' })); break;
        case 'onSlideLoad': case 'onTimelineStart': {
          // Storyline keeps "play this object's motion path" on the object that
          // moves (a slide-level one ran, but the object showed and vanished).
          const mg = base.action === 'Move' && base.moveBlock ? ctx.blockG.get(base.moveBlock) : undefined;
          if (mg) push(blockTrigs, base.moveBlock!, trigXml(mg, { ...base, event: 'OnStart' }));
          else slideTrigs += trigXml(slideG, { ...base, event: 'OnStart' });
          break;
        }
        case 'onTimelineEnd': {
          const lg = t.layerId && ctx.layerG.get(t.layerId);
          if (t.layerId) { if (lg) push(layerTrigs, t.layerId, trigXml(lg, { ...base, event: 'OnEnd', cue: '0' })); }
          else slideTrigs += trigXml(slideG, { ...base, event: 'OnEnd', cue: '0' });
          break;
        }
        case 'onVariableChange': {
          const wg = t.watchVariableId && ctx.varG.get(t.watchVariableId);
          if (wg) slideTrigs += trigXml(slideG, { ...base, event: 'OnVariableValueChange', varChange: wg });
          else warn(ctx, 'a "when any variable changes" trigger was left out: Storyline needs one named variable');
          break;
        }
        case 'onNext': customNext = true; slideTrigs += trigXml(slideG, { ...base, name: 'Navigation', edit: NAV_EDIT, group: 'next', event: 'OnNextButtonClick', intent: 'Next', navState: 'Button, Gesture', cue: '0' }); break;
        // Clicks on the player's own buttons: a slide-level click naming the
        // button by its id, as Storyline 360 writes them.
        case 'onSubmit': slideTrigs += trigXml(slideG, { ...base, event: 'OnClick', frameAction: PLAYER_BUTTON_G.submit }); break;
        // Storyline names the Previous button by giving the trigger the
        // button's own id. Only the first custom Previous trigger on a slide
        // can take it (ids must be unique), so later ones would show as
        // "unassigned"; warn about those.
        case 'onBack': {
          if (customBack) warn(ctx, 'a second Previous-button trigger on one slide will show as "unassigned" in Storyline: only one can name the Previous button');
          const g = customBack ? undefined : PLAYER_BUTTON_G.back;
          customBack = true;
          slideTrigs += trigXml(slideG, { ...base, ...(g ? { g } : {}), name: 'Previous', edit: NAV_EDIT, event: 'OnClick', intent: 'Previous', navState: 'Button, Gesture', frameAction: PLAYER_BUTTON_G.back });
          break;
        }
        case 'onLayerShown': {
          const lg = t.layerId && ctx.layerG.get(t.layerId);
          if (lg) push(layerTrigs, t.layerId!, trigXml(lg, { ...base, event: 'OnStart' }));
          break;
        }
        case 'onCuePoint': {
          const cue = ctx.cueNum.get(t.cueId ?? '');
          if (cue) slideTrigs += trigXml(slideG, { ...base, event: 'OnTimelineEvent', time: cue.ms / 1000, cue: String(cue.id) });
          else warn(ctx, 'a trigger on a cue point that no longer exists was left out');
          break;
        }
        case 'onStateAll': {
          const gs = (t.watchBlockIds ?? []).flatMap((id) => ctx.groupKids.get(id) ?? [id]).map((id) => ctx.blockG.get(id)).filter((x): x is string => !!x);
          const state = t.watchState ? (t.watchState.startsWith('custom:') ? xa(t.watchState.slice(7)) : STATE_OUT[t.watchState]) : '';
          if (gs.length && state) {
            const first = (t.watchBlockIds ?? []).flatMap((id) => ctx.groupKids.get(id) ?? [id]).find((id) => ctx.blockG.has(id))!;
            push(blockTrigs, first, trigXml(gs[0], { ...base, event: 'OnStateChange', watch: { gs, state, include: t.watchMode ?? 'all' } }));
          } else warn(ctx, 'a "when these blocks are all in a state" trigger was left out: its blocks or state were not found');
          break;
        }
        default: warn(ctx, `a trigger on "${t.event}" was left out: that event has no confirmed Storyline form`);
      }
    }
  }
  trigMark = '';
  ctx.holding = false;
  return { slideTrigs, layerTrigs, blockTrigs, customNext, customBack };
}

// ---------- quiz questions ----------
// A multiple-choice block becomes a Storyline freeform question: a text box
// for the question, one rounded rectangle per choice (with Normal, Hover and
// Selected states), a Submit button, the invisible question object that says
// which choices are right, and Correct / Incorrect feedback layers. Storyline
// allows one question per slide.
const plainDoc = (text: string, size: number, color: string, bold: boolean, align: string) =>
  documentXml([{ runs: [{ text, bold, italic: false, underline: false, strike: false, sup: false, color, size, font: DEFAULT_FONT }], align, list: '' }]);

interface BoxOpts {
  tag: 'roundRect' | 'textBox' | 'rect'; g: string; name: string; z: number; x: number; y: number; w: number; h: number; totalMs: number;
  fill: string | null; line: string | null; lineW: number; text?: { value: string; size: number; color: string; bold: boolean; align: string; pad: number; parts?: TextPart[] };
  trigs?: string; states?: string; initState?: string; radius?: number;
  grow?: boolean; // the box grows to fit its text
  grpId?: string; // the button set it belongs to
}
// Text in a box that keeps its size (a card face, a choice row, a button)
// gets smaller until it fits, as Storyline would otherwise let it spill out
// of the shape. Never below 60% of the size asked for, or 10px.
function fitFixedText(o: BoxOpts): BoxOpts['text'] {
  const t = o.text;
  if (!t || o.grow || !t.value.trim()) return t;
  const pad = Math.round(t.pad);
  const room = o.h - 12; // the 6px top and bottom margins
  const min = Math.max(10, Math.round(t.size * 0.6));
  let size = t.size;
  while (size > min && textHeight(xa(t.value), o.w - pad * 2, size, DEFAULT_FONT, t.bold) * 1.05 > room) size -= 1;
  return size === t.size ? t : { ...t, size };
}
function boxShape(ctx: Ctx, o: BoxOpts): string {
  o = { ...o, text: fitFixedText(o) };
  const timing = `<tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="2"><txtTmCtx ${gv()} start="0" dur="${o.totalMs}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="true" assetStart="0" name="" /></tmCtxLst>`;
  const t = o.text;
  // Words with links in them are written as rich text, which can hold them.
  const linked = t?.parts?.some((x) => x.to) ? htmlToParas(t.parts.map((x) => { const words = xa(x.text).replace(/\n/g, '<br/>'); return x.to ? `<a href="${xa(x.to)}" style="color: inherit;">${words}</a>` : words; }).join(''), { color: t.color, size: t.size, font: DEFAULT_FONT, align: t.align, bold: t.bold }) : null;
  const links = linked ? linkXml(linked, o.g) : null;
  if (links) o.trigs = (o.trigs ?? '') + links.trigs;
  const text = t ? `<text>${xa(linked ? documentXml(linked) : plainDoc(t.value, t.size, t.color, t.bold, t.align))}</text>` : '';
  if (t) t.pad = Math.round(t.pad);
  // Choice rows, drag items and buttons sit in a fixed layout, so they keep
  // their size; only the question text may grow.
  const fits = !t || !o.grow || fitsBox(o.h, textHeight(xa(t.value), o.w - t.pad * 2, t.size, DEFAULT_FONT, t.bold), 6, 6, t.size);
  const tail = t
    ? `${DIAL}<textMargin l="${t.pad}" t="6" r="${t.pad}" b="6" /><bounds l="${t.pad}" t="6" r="${n(Math.max(t.pad + 1, o.w - t.pad))}" b="${n(Math.max(7, o.h - 6))}" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain>${xa(linked ? plainOf(linked) : t.value)}</plain>${links?.list ?? '<hLinkLst />'}`
    : `${DIAL}<textMargin l="7" t="3" r="7" b="3" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><hLinkLst />`;
  const geom = o.tag === 'roundRect' ? `<prstGeom><roundRect vertexSet="true" radius="${n(o.radius ?? 0.16667)}" /></prstGeom>` : '';
  const bg = o.tag === 'textBox' ? BG_DEFAULT : paintBg(o.fill, o.line, o.lineW);
  return `<${o.tag} g="${o.g}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="${xa(o.name)}" id="-1" name="${xa(o.name)}" state="110855" zOrder="${o.z}" editCtx="Normal" initState="${o.initState ?? ''}" handCur="true" rot="-1" acc="true"${grpAttr(o.grpId)} autoFit="${fits ? 'none' : 'resize'}" shdw="none" wrap="true" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="${t ? halignAttr(t.align) : 'not'}" vertAlign="${t ? (o.grow ? 't' : 'm') : 'not'}" textDir="not">${timing}<childLst />${o.trigs ? `<trigLst>${o.trigs}</trigLst>` : '<trigLst />'}${o.states ? `<stateLst>${o.states}</stateLst>` : '<stateLst />'}${bg}<sldSz w="${ctx.w}" h="${ctx.h}" /><loc l="${n(o.x)}" t="${n(o.y)}" r="${n(o.x + o.w)}" b="${n(o.y + o.h)}" /><animEffect />${hLink}${text}${propBag()}${geom}${tail}</${o.tag}>`;
}

function stateXml(ctx: Ctx, name: string, inner: BoxOpts): string {
  const innerG = guid();
  return `<state ${gv()} timeManagerVisibilityLocked="false" typeName="" id="0" state="0" showMasterSp="false" name="${name}" role="" resetMode="auto" layoutG="${STATE_LAYOUT_G}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" defG="${innerG}"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><sz w="0" h="0" /><bg>${GRAD_NONE.replace(BIG, '3.4028235E+38')}</bg><shapeLst>${boxShape(ctx, { ...inner, g: innerG, x: 0, y: 0, z: 0, states: undefined, trigs: undefined, initState: '' })}</shapeLst><trigLst /><trans /><text></text><shapeSz w="0" h="0" /></state>`;
}

function feedbackLayer(ctx: Ctx, o: { g: string; id: number; label: 'Correct' | 'Incorrect' | 'Try Again'; message: string; totalMs: number; survey?: boolean }): string {
  const ok = o.survey || o.label === 'Correct', again = o.label === 'Try Again';
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const w = Math.min(ctx.w - px(80), px(640)), h = px(300);
  const x = (ctx.w - w) / 2, y = (ctx.h - h) / 2;
  const btnG = guid();
  const shapes =
    boxShape(ctx, { tag: 'roundRect', g: guid(), name: 'Feedback panel', z: 0, x, y, w, h, totalMs: o.totalMs, fill: ok ? 'E6F6EE' : 'FDECEA', line: ok ? '0E9F66' : 'D6453D', lineW: Math.max(2, px(2)), radius: 0.06 }) +
    boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Feedback title', z: 1, x: x + px(36), y: y + px(24), w: w - px(72), h: px(72), totalMs: o.totalMs, fill: null, line: null, lineW: 0, text: { value: o.survey ? 'Thank you' : ok ? 'Correct' : 'Not quite', size: px(30), color: ok ? '0B6B45' : 'A3231F', bold: true, align: 'left', pad: 0 } }) +
    boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Feedback text', z: 2, x: x + px(36), y: y + px(98), w: w - px(72), h: px(104), totalMs: o.totalMs, fill: null, line: null, lineW: 0, text: { value: o.message, size: px(20), color: '1C211D', bold: false, align: 'left', pad: 0 } }) +
    boxShape(ctx, { tag: 'roundRect', g: btnG, name: again ? 'Try again' : 'Continue', z: 3, x: x + px(36), y: y + h - px(88), w: px(190), h: px(56), totalMs: o.totalMs, fill: ok ? '0B6B45' : 'A3231F', line: null, lineW: 0, radius: 0.5, text: { value: again ? 'Try again' : 'Continue', size: px(19), color: 'FFFFFF', bold: true, align: 'center', pad: px(8) }, trigs: trigXml(btnG, again ? { event: 'OnClick', action: 'hideSubSlide', sub: 'spec', layer: `showG="${o.g}" hideG="${o.g}" ` } : { event: 'OnClick', action: 'jumpToSlide', sub: 'next' }) });
  return `<feedBackLayer g="${o.g}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="" id="${o.id}" state="0" showMasterSp="false" name="" role="" resetMode="auto" layoutG="${LAYER_LAYOUT_G}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" modal="false" pause="false" stop="true" hideEnd="false" top="true" seek="n" presentAs="Layer" labeledBy="${ZERO}" describedBy="${ZERO}" seekInheritable="n" choiceG="${ZERO}" defaultName="${o.label}"><tmProps ${gv()} cur="0" min="${o.totalMs}" visible="false" hideAll="false"><markers nextId="0" /></tmProps><tmCtxLst version="1"><tmCtx ${gv()} start="0" dur="0" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="false" assetStart="0" name="" /></tmCtxLst><sz w="0" h="0" /><bg>${SLIDE_BG}</bg><shapeLst>${shapes}</shapeLst>${ok && !o.survey ? `<trigLst>${trigXml(o.g, { event: 'OnStart', action: 'adjustVar', sub: 'next', other: `varG="${ctx.scoreG}" op="add" varVal1="" useVar="false" dblVal="@@SCORE_STEP@@" boolVal="True"` })}</trigLst>` : '<trigLst />'}<localizedName /><trans /><thumbProv g="${guid()}" sz="30" /></feedBackLayer>`;
}

// The course accent, darkened until white text reads on it.
function accentForText(ctx: Ctx): string {
  const base = hex6(ctx.project.theme?.accent, '0B6B45');
  let c = [0, 2, 4].map((i) => parseInt(base.slice(i, i + 2), 16));
  const lum = () => c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (let i = 0; i < 30 && 1.05 / (lum() + 0.05) < 4.5; i++) c = c.map((v) => v * 0.92);
  return c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Slides come in different pixel sizes (1280 wide here, 1920 in Storyline's
// default). Sizes below are for a 1280-wide slide and scale with it, so text
// and outlines keep their weight.
const scaleOf = (ctx: Ctx) => Math.max(0.75, ctx.w / 1280);

const QUESTION_TYPES = new Set(['multipleChoice', 'dragDrop', 'matching', 'sequence', 'fillBlank']);

// A slide's own freeform question (Slide.question) is saved as Storyline's
// question object when it is a kind Storyline's object is known for and no
// quiz block on the slide already takes the one question a slide can hold.
function savesAsQuestion(slide: Slide): boolean {
  const q = questionOf(slide);
  if (!q || slide.lightbox || q.kind === 'shortcutKey') return false;
  if (q.kind === 'hotspot' && !hotspotAreasOk(slide, q)) return false;
  if (flatBlocks(slide.layers[0]?.blocks ?? []).some((b) => QUESTION_TYPES.has(b.type))) return false;
  if (q.kind === 'textEntry') return flatBlocks(slide.layers[0]?.blocks ?? []).some((b) => b.id === q.entryBlockId && b.type === 'textEntry');
  return q.choices.length > 0;
}
const slideHasQuestion = (s: Slide) => !s.lightbox && (flatBlocks(s.layers[0]?.blocks ?? []).some((b) => QUESTION_TYPES.has(b.type)) || savesAsQuestion(s));
// Storyline takes one through ten, or unlimited (its own AI tool's help text:
// "Attempts must be one through ten, or unlimited"). 0 means unlimited here.
const ATTEMPT_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ATTEMPTS_OUT = (n: number | undefined) => (n === undefined ? 'one' : ATTEMPT_WORDS[n - 1] ?? 'unlimited');
// A hotspot question saves as Storyline's own: its areas go inside the
// question object, so every choice must be a hotspot on the base layer.
function hotspotAreasOk(slide: Slide, q: SlideQuestion): boolean {
  const base = flatBlocks(slide.layers[0]?.blocks ?? []);
  return q.choices.length > 0 && q.choices.every((c) => base.some((b) => b.id === c.blockId && b.type === 'hotspot'));
}

const setAttrs = (tag: string, attrs: Record<string, string>) => Object.entries(attrs).reduce((x, [k, v]) => x.replace(new RegExp(`( ${k}=")[^"]*"`), `$1${v}"`), tag);

// Where a jump goes: a question in a bank has no place of its own in
// Storyline's scenes, so the jump goes to the draw.
const jumpG = (ctx: Ctx, slideId: string) => ctx.jumps?.get(slideId) ?? ctx.slideG.get(slideId);
// A draw slide moves on with Next and Previous like any slide.
export const drawTriggers = (g: string) => defaultNext(g) + defaultPrev(g);

// The question object for Slide.question: the slide's own shapes are the
// choices, and its own layers the feedback. Layers the author did not name
// are made, as for a quiz block.
function slideQuestionXml(ctx: Ctx, slide: Slide, z: number, totalMs: number, firstLayerId: number): { shapes: string; layers: string; added: number } {
  const q = questionOf(slide)!;
  const intrG = ctx.slideIntrG.get(slide.id)!;
  // A grouped choice is written as its objects; the first stands for it.
  const gOf = (id: string | undefined): string => {
    if (!id) return ZERO;
    const kids = ctx.groupKids.get(id);
    if (kids?.length && !ctx.blockG.has(id)) { warn(ctx, `slide "${slide.name}": a grouped answer is saved as its first object; regroup and pick it again in Storyline's Form view`); return ctx.blockG.get(kids[0]) ?? ZERO; }
    return ctx.blockG.get(id) ?? ZERO;
  };
  const choice = (drag: string, target: string, correct: boolean) =>
    `<intrFreeChoice ${gv()} shpG="${drag}" matchShpG="${target}" shpMainGrpG="${ZERO}" matchShpMainGrpG="${ZERO}" compType="none" numA="0" numB="0"><scoringData correct="${correct}" pts="0" feedBkG="${ZERO}" showFeedBk="false" shuffle="true" /><text></text><localizedText /></intrFreeChoice>`;
  let template = q.kind === 'pickMany' ? PICK_MANY_INTR : q.kind === 'dragDrop' ? DRAG_DROP_INTR : q.kind === 'textEntry' ? FREE_TEXT_INTR : q.kind === 'hotspot' ? HOTSPOT_INTR : PICK_ONE_INTR;
  const choiceXml: string[] = [];
  const order: string[] = [];
  if (q.kind === 'textEntry') {
    const answers = (q.answers ?? []).map((a) => a.trim()).filter(Boolean);
    if (!answers.length) warn(ctx, `slide "${slide.name}": the text entry question has no accepted answers; add them in Storyline`);
    template = template.replace('@@ENTRY@@', gOf(q.entryBlockId)).replace('case="false"', `case="${q.caseSensitive ? 'true' : 'false'}"`);
    answers.forEach((a) => choiceXml.push(FREE_TEXT_CHOICE.replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`).replace('@@TEXT@@', xa(a))));
  } else if (q.kind === 'hotspot') {
    // Each area again, as written in the slide's own list (with its mark).
    for (const c of q.choices) {
      const xml = ctx.hotspotAreas.get(c.blockId);
      if (xml) choiceXml.push(xml);
    }
  } else {
    for (const c of q.choices) {
      const g = gOf(c.blockId);
      if (g === ZERO) continue;
      choiceXml.push(choice(g, q.kind === 'dragDrop' ? gOf(c.targetId) : ZERO, q.kind === 'dragDrop' ? false : !!c.correct));
      if (q.kind === 'dragDrop') order.push(`<g>${g}</g>`);
    }
  }
  const has = (id: string | undefined) => Boolean(id && slide.layers.slice(1).some((l) => l.id === id));
  const corG = has(q.correctLayerId) ? ctx.layerG.get(q.correctLayerId!)! : guid();
  const incG = has(q.incorrectLayerId) ? ctx.layerG.get(q.incorrectLayerId!)! : guid();
  const tryG = has(q.tryAgainLayerId) ? ctx.layerG.get(q.tryAgainLayerId!)! : ZERO;
  const max = typeof q.maxAttempts === 'number' ? q.maxAttempts : ctx.project.completion?.maxAttempts || undefined;
  let shapes = template
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', intrG).replace('@@ANS@@', guid()).replace('@@INC@@', incG).replace('@@COR@@', corG).replace('@@ZERO@@', tryG).replace('@@INTRG@@', guid())
    .replace(/@@W@@/g, String(ctx.w)).replace(/@@H@@/g, String(ctx.h)).replace('@@ATTEMPTS@@', ATTEMPTS_OUT(max))
    .replace('corPts="10"', `corPts="${q.points !== undefined ? Math.max(0, Math.round(q.points)) : coursePoints(ctx)}"`)
    .replace(/zOrder="\d+"/, `zOrder="${z}"`)
    .replace('@@CHOICES@@', choiceXml.join('')).replace('@@ORDER@@', order.join(''));
  if (tryG !== ZERO) shapes = shapes.replace('showTryFb="false"', 'showTryFb="true"');
  if (q.kind === 'dragDrop') shapes = shapes.replace(/<dragDrop [^>]*>/, (tag) => setAttrs(tag, dragDropAttrs(q.drag)));
  if (q.shuffle && (q.kind === 'pickOne' || q.kind === 'pickMany' || q.kind === 'dragDrop')) shapes = shapes.replace(' shuffle="false" attempts=', ' shuffle="true" attempts=');
  let layers = '';
  let added = 0;
  // Feedback: None. Storyline still keeps layer ids in the question (the
  // UNM sample does); they point at nothing, and no layers are made.
  if (q.noFeedback) return { shapes: shapes.replace('feedbk="intr"', 'feedbk="none"'), layers, added };
  if (!has(q.correctLayerId)) layers += feedbackLayer(ctx, { g: corG, id: firstLayerId + added++, label: 'Correct', message: 'That is right.', totalMs });
  if (!has(q.incorrectLayerId)) layers += feedbackLayer(ctx, { g: incG, id: firstLayerId + added++, label: 'Incorrect', message: 'That is not right.', totalMs });
  return { shapes, layers, added };
}

// Row heights for a stack of labelled boxes: each at least minH and tall
// enough for its own text, since these boxes do not autofit and Storyline
// shows a scrollbar on one whose text overflows. The font steps down when the
// stack would not fit the space.
function stackRows(texts: string[], width: number, size: number, padX: number, minH: number, space: number, gap: number): { size: number; heights: number[] } {
  let out = { size, heights: texts.map(() => minH) };
  for (let sz = size; sz >= Math.max(10, size * 0.7); sz -= Math.max(1, size * 0.06)) {
    const heights = texts.map((t) => Math.max(minH, Math.ceil(textHeight(xa(t), width - padX * 2, sz, DEFAULT_FONT, true) * 1.12) + 16));
    out = { size: Math.round(sz * 100) / 100, heights };
    if (heights.reduce((a, h) => a + h, 0) + gap * (texts.length - 1) <= space) break;
  }
  return out;
}

function questionXml(ctx: Ctx, b: Block, zStart: number, totalMs: number, firstLayerId: number): { shapes: string; count: number; layers: string; added: number } {
  const p = b.props as unknown as Record<string, unknown>;
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  const pad = px(28);
  const gap = px(14);
  const innerW = b.w - pad * 2;
  const question = String(p.question ?? '');
  const qSize = px(24);
  // Room for the question at roughly 1.35 line height, two lines at least.
  const qLines = Math.max(1, Math.ceil((question.length * qSize * 0.55) / Math.max(1, innerW)));
  const qH = Math.max(px(64), Math.round(qLines * qSize * 1.4) + px(12));
  const submitH = px(56);
  const top = b.y + pad + qH + gap;
  const bodyH = Math.max(px(120), b.h - pad * 2 - qH - submitH - gap * 2);
  let z = zStart;
  let shapes = boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Question', z: z++, x: b.x + pad, y: b.y + pad, w: innerW, h: qH, totalMs, fill: null, line: null, lineW: 0, grow: true, text: { value: question, size: qSize, color: '1C211D', bold: true, align: 'left', pad: 0 } });
  const choiceXml: string[] = [];
  const order: string[] = [];
  const line = Math.max(2, px(2));
  const choice = (drag: string, target: string, correct: boolean) =>
    `<intrFreeChoice ${gv()} shpG="${drag}" matchShpG="${target}" shpMainGrpG="${ZERO}" matchShpMainGrpG="${ZERO}" compType="none" numA="0" numB="0"><scoringData correct="${correct}" pts="0" feedBkG="${ZERO}" showFeedBk="false" shuffle="true" /><text></text><localizedText /></intrFreeChoice>`;
  let template = PICK_ONE_INTR;

  if (b.type === 'multipleChoice') {
    const choices = (p.choices ?? []) as { id: string; text: string }[];
    const right = (p.correctChoiceIds ?? []) as string[];
    template = p.allowMultiple ? PICK_MANY_INTR : PICK_ONE_INTR;
    const count = Math.max(1, choices.length);
    const rowH = Math.max(px(60), Math.min(px(84), Math.floor((bodyH - gap * (count - 1)) / count)));
    const cPad = Math.round(px(24));
    const rows = stackRows(choices.map((c, i) => (p.shuffle ? c.text : `${String.fromCharCode(65 + (i % 26))}.   ${c.text}`)), innerW, px(20), cPad, rowH, bodyH, gap);
    let cy = top;
    // Shuffled answers carry no letters: they would show out of order.
    choices.forEach((c, i) => {
      const cg = guid();
      const letter = String.fromCharCode(65 + (i % 26));
      const base = { tag: 'roundRect' as const, g: cg, name: `Choice ${letter}`, z: 0, x: b.x + pad, y: cy, w: innerW, h: rows.heights[i], totalMs, radius: 0.22, lineW: line };
      cy += rows.heights[i] + gap;
      const label = { value: p.shuffle ? c.text : `${letter}.   ${c.text}`, size: rows.size, bold: false, align: 'left', pad: cPad };
      const states =
        stateXml(ctx, 'Normal', { ...base, fill: 'FFFFFF', line: 'C3CCC5', text: { ...label, color: '1C211D' } }) +
        stateXml(ctx, 'Hover', { ...base, fill: 'F1F8F4', line: accent, text: { ...label, color: '1C211D' } }) +
        stateXml(ctx, 'Selected', { ...base, fill: accent, line: accent, text: { ...label, color: 'FFFFFF', bold: true } });
      shapes += boxShape(ctx, { ...base, z: z++, fill: 'FFFFFF', line: 'C3CCC5', states, initState: 'Normal', grpId: p.allowMultiple ? undefined : 'Pick One' });
      choiceXml.push(choice(cg, ZERO, !!p.survey || right.includes(c.id)));
    });
  } else if (b.type === 'fillBlank') {
    // A text-entry field under the question. Storyline stores what is typed
    // in a text variable and compares it with the accepted answers.
    template = FREE_TEXT_INTR;
    const answers = ((p.correctAnswers ?? []) as string[]).map((a) => String(a).trim()).filter(Boolean);
    if (!answers.length && !p.survey) warn(ctx, 'a fill-in question has no accepted answers; add them in Storyline');
    const fieldG = guid(), varG = guid();
    const fieldH = px(64), padX = px(18), padY = px(10);
    const fx = b.x + pad, fy = top, fw = Math.min(innerW, px(560));
    const size = Math.max(px(18), Math.min(px(22), Number(p.fontSize) * k || px(20)));
    ctx.extraVars.push({ g: varG, name: `TextEntry${ctx.extraVars.length + 1}` });
    shapes += entryFieldXml(ctx, { g: fieldG, varG, name: 'Answer field', z: z++, x: fx, y: fy, w: fw, h: fieldH, totalMs, placeholder: 'Type your answer here', size, padX, padY, lineW: line });
    template = template.replace('@@ENTRY@@', fieldG).replace('case="false"', `case="${p.caseSensitive ? 'true' : 'false'}"`);
    answers.forEach((a) => choiceXml.push(FREE_TEXT_CHOICE.replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`).replace('@@TEXT@@', xa(a))));
  } else {
    // Drag and drop, matching and sequence all become a freeform drag-and-drop
    // question: drag items on the left, drop targets on the right.
    template = DRAG_DROP_INTR;
    let drags: { text: string; target: number }[] = [];
    let targets: string[] = [];
    if (b.type === 'dragDrop') {
      const ts = (p.targets ?? []) as { id: string; label: string }[];
      targets = ts.map((t) => t.label);
      drags = ((p.items ?? []) as { text: string; targetId: string }[]).map((it) => ({ text: it.text, target: ts.findIndex((t) => t.id === it.targetId) }));
    } else if (b.type === 'matching') {
      const pairs = (p.pairs ?? []) as { left: string; right: string }[];
      targets = pairs.map((x) => x.left);
      drags = pairs.map((x, i) => ({ text: x.right, target: i }));
    } else {
      const items = (p.items ?? []) as { text: string }[];
      targets = items.map((_, i) => `${i + 1}`);
      drags = items.map((x, i) => ({ text: x.text, target: i }));
    }
    // Shown in a different order from the answer, so the layout does not give it away.
    const shown = drags.map((d, i) => ({ ...d, i })).sort((a, c) => ((a.i * 7 + 3) % drags.length) - ((c.i * 7 + 3) % drags.length));
    const colW = Math.floor((innerW - gap * 2) / 2);
    const dragH = Math.max(px(52), Math.min(px(72), Math.floor((bodyH - gap * (Math.max(1, shown.length) - 1)) / Math.max(1, shown.length))));
    const tCount = Math.max(1, targets.length);
    const targetH = Math.max(px(72), Math.floor((bodyH - gap * (tCount - 1)) / tCount));
    const targetG = targets.map(() => guid());
    targets.forEach((label, i) => {
      shapes += boxShape(ctx, { tag: 'roundRect', g: targetG[i], name: `Drop target ${i + 1}`, z: z++, x: b.x + pad + colW + gap * 2, y: top + i * (targetH + gap), w: colW, h: targetH, totalMs, fill: 'F4F7F5', line: 'A9B5AC', lineW: line, radius: 0.12, text: { value: label, size: px(18), color: '3D4A42', bold: true, align: 'center', pad: px(12) } });
    });
    const dPad = Math.round(px(14));
    const dRows = stackRows(shown.map((d) => d.text), colW, px(18), dPad, dragH, bodyH, gap);
    let dy = top;
    shown.forEach((d, row) => {
      const dg = guid();
      shapes += boxShape(ctx, { tag: 'roundRect', g: dg, name: `Drag item ${row + 1}`, z: z++, x: b.x + pad, y: dy, w: colW, h: dRows.heights[row], totalMs, fill: 'FFFFFF', line: accent, lineW: line, radius: 0.25, text: { value: d.text, size: dRows.size, color: '1C211D', bold: false, align: 'center', pad: dPad } });
      dy += dRows.heights[row] + gap;
      choiceXml.push(choice(dg, targetG[d.target] ?? ZERO, false));
      order.push(`<g>${dg}</g>`);
    });
  }

  const intrG = guid(), corG = guid(), incG = guid(), submitG = guid();
  shapes += boxShape(ctx, { tag: 'roundRect', g: submitG, name: 'Submit', z: z++, x: b.x + pad, y: b.y + b.h - pad - submitH, w: px(190), h: submitH, totalMs, fill: accent, line: null, lineW: 0, radius: 0.5, text: { value: 'Submit', size: px(20), color: 'FFFFFF', bold: true, align: 'center', pad: px(8) }, trigs: trigXml(submitG, { name: 'SubmitInteraction', group: 'next', event: 'OnClick', action: 'submitInteraction', submitG: intrG, cue: '0' }) });
  // More than one attempt needs a Try Again layer, as in Storyline.
  const max = p.survey ? undefined : typeof p.maxAttempts === 'number' ? p.maxAttempts : ctx.project.completion?.maxAttempts || undefined;
  const tryG = max === undefined || max === 1 ? ZERO : guid();
  if (tryG !== ZERO) template = template.replace('showTryFb="false"', 'showTryFb="true"');
  // Fresh ids for everything inside the copied question object, then the ones it is wired by.
  shapes += template
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', intrG).replace('@@ANS@@', guid()).replace('@@INC@@', incG).replace('@@COR@@', corG).replace('@@ZERO@@', tryG).replace('@@INTRG@@', guid())
    .replace(/@@W@@/g, String(ctx.w)).replace(/@@H@@/g, String(ctx.h)).replace('@@ATTEMPTS@@', ATTEMPTS_OUT(max))
    .replace('corPts="10"', `corPts="${p.survey ? 0 : coursePoints(ctx)}"`)
    .replace(' shuffle="false" attempts=', ` shuffle="${b.type === 'multipleChoice' && p.shuffle ? 'true' : 'false'}" attempts=`)
    .replace(/zOrder="\d+"/, `zOrder="${z++}"`)
    .replace('@@CHOICES@@', choiceXml.join('')).replace('@@ORDER@@', order.join(''));
  // A survey is worth no points and thanks the learner whatever the answer.
  const survey = !!p.survey;
  const thanks = String(p.feedbackCorrect || 'Thanks, your answer was recorded.');
  const layers =
    feedbackLayer(ctx, { g: corG, id: firstLayerId, label: 'Correct', message: survey ? thanks : String(p.feedbackCorrect || 'That is right.'), totalMs, survey }) +
    feedbackLayer(ctx, { g: incG, id: firstLayerId + 1, label: 'Incorrect', message: survey ? thanks : String(p.feedbackIncorrect || 'That is not right.'), totalMs, survey }) +
    (tryG === ZERO ? '' : feedbackLayer(ctx, { g: tryG, id: firstLayerId + 2, label: 'Try Again', message: 'That is not right. Have another go.', totalMs }));
  return { shapes, count: z - zStart, layers, added: tryG === ZERO ? 2 : 3 };
}

// The most points a Storyline Likert scale can have: it keeps ten labels.
const LIKERT_POINTS = 10;

// Whether a Likert block can be Storyline's own Likert question. A slide holds
// one question, and one that is scored goes before a survey.
function likertAsQuestion(ctx: Ctx, b: Block, slide?: Slide): boolean {
  const { statements, scale } = b.props as unknown as LikertProps;
  if (ctx.question || ctx.isResultSlide || !slide || slide.lightbox || slideHasQuestion(slide)) return false;
  if (flatBlocks(slide.layers[0]?.blocks ?? []).some((x) => x.type === 'results')) return false;
  return statements.length > 0 && scale.length > 1 && scale.length <= LIKERT_POINTS;
}

function likertXml(ctx: Ctx, b: Block, zStart: number, totalMs: number, firstLayerId: number): { shapes: string; count: number; layers: string; added: number } {
  const { question, statements, scale, message } = b.props as unknown as LikertProps;
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const pad = px(28), gap = px(14);
  const left = b.x + pad, innerW = b.w - pad * 2;
  const accent = accentForText(ctx);
  const intrG = guid(), scaleG = guid(), titleG = guid();
  // With no message there is no panel, and Storyline goes on to the next slide.
  const thanks = String(message ?? '').trim();
  const thanksG = thanks ? guid() : ZERO;
  let z = zStart;
  let y = b.y + pad;
  const wordy = scale.some((s, i) => s.trim() !== String(i + 1));
  const box = (g: string, name: string, value: string, size: number, bold: boolean, lines: number) => {
    const h = Math.max(Math.round(size * 1.4 * lines) + px(12), Math.ceil(textHeight(xa(value), innerW, size, DEFAULT_FONT, bold) * 1.12) + px(12));
    const xml = boxShape(ctx, { tag: 'textBox', g, name, z: z++, x: left, y, w: innerW, h, totalMs, fill: null, line: null, lineW: 0, grow: true, text: { value, size, color: '1C211D', bold, align: 'left', pad: 0 } });
    y += h;
    return xml;
  };
  let shapes = box(titleG, 'Question', question, px(24), true, 1);
  if (wordy) shapes += box(guid(), LIKERT_KEY_NAME, likertKey(scale), px(15), false, 1);
  y += gap;

  // The columns end a little short of the rows' right edge, as Storyline has them.
  const inset = px(18);
  const colW = Math.min(px(64), Math.floor((innerW * 0.55 - inset) / scale.length));
  const colsLeft = left + innerW - inset - colW * scale.length;
  const headH = px(32);
  const submitH = px(56);
  const rowsTop = y + headH;
  const space = Math.max(px(40), b.y + b.h - pad - submitH - gap - rowsTop);
  const textW = colsLeft - left;
  const rows = stackRows(statements.map((s) => s.text), textW, px(18), px(10), Math.min(px(44), Math.floor(space / statements.length)), space, 0);
  const rowsH = rows.heights.reduce((a, h) => a + h, 0);

  const fill = (tpl: string, o: Record<string, string | number>) =>
    tpl.replace(/@@(\w+)@@/g, (_m, key: string) => (key === 'NEW' ? guid() : key === 'W' ? String(ctx.w) : key === 'H' ? String(ctx.h) : key === 'DUR' ? String(totalMs) : String(o[key])));
  const loc = (x: number, top: number, w: number, h: number) => `l="${n(x)}" t="${n(top)}" r="${n(x + w)}" b="${n(top + h)}"`;
  const words = (s: string) => plainDoc(s, px(12), '4B4B4B', false, 'left');

  const rowG = statements.map(() => guid());
  const labelG = Array.from({ length: LIKERT_POINTS }, () => guid());
  const list = (gs: string[]) => gs.map((g) => `<g>${g}</g>`).join('');
  // Rows are listed and stacked from the last statement to the first.
  shapes += fill(LIKERT_INTR, { G: intrG, THANKS: thanksG, FEEDBK: thanks ? 'intr' : 'none', SCALE: scaleG, Z: z++, TITLE: titleG, ROWS: list([...rowG].reverse()), LOC: loc(left, rowsTop, innerW, rowsH), BOUNDS: `l="10" t="5" r="${n(innerW - 10)}" b="${n(rowsH - 5)}"` });
  shapes += fill(LIKERT_SCALE, { G: scaleG, OWNER: intrG, Z: z++, LABELS: list(labelG), LOC: loc(colsLeft, y, colW * scale.length, headH), ANSWERS: scale.map((s) => fill(LIKERT_ANSWER, { TEXT: xa(words(s)) })).join('') });
  labelG.forEach((g, i) => {
    const at = { G: g, SCALE: scaleG, ID: i + 1, Z: i };
    shapes += i < scale.length
      ? fill(LIKERT_LABEL, { ...at, IDX: i, TIP: xa(words(scale[i])), LOC: loc(colsLeft + i * colW, y, colW, headH), TEXT: xa(plainDoc(String(i + 1), px(15), '1C211D', false, 'center')), PLAIN: i + 1, BOUNDS: `l="0" t="5" r="${n(colW)}" b="${n(headH - 5)}"` })
      : fill(LIKERT_SPARE_LABEL, { ...at, LOC: loc(colsLeft - colW, y, colW, headH) });
  });
  let top = rowsTop;
  statements.forEach((s, i) => {
    const h = rows.heights[i];
    shapes += fill(LIKERT_STATEMENT, { G: rowG[i], OWNER: intrG, ID: LIKERT_POINTS + 1 + i, Z: statements.length - 1 - i, LOC: loc(left, top, innerW, h), RIGHT: Math.round(innerW - textW), BOUNDS: `l="10" t="5" r="${n(textW)}" b="${n(h - 5)}"`, TEXT: xa(plainDoc(s.text, rows.size, '1C211D', false, 'left')), PLAIN: xa(s.text) });
    top += h;
  });
  const submitG = guid();
  shapes += boxShape(ctx, { tag: 'roundRect', g: submitG, name: 'Submit', z: z++, x: left, y: Math.max(top + gap, b.y + b.h - pad - submitH), w: px(190), h: submitH, totalMs, fill: accent, line: null, lineW: 0, radius: 0.5, text: { value: 'Submit', size: px(20), color: 'FFFFFF', bold: true, align: 'center', pad: px(8) }, trigs: trigXml(submitG, { name: 'SubmitInteraction', group: 'next', event: 'OnClick', action: 'submitInteraction', submitG: intrG, cue: '0' }) });
  const layers = thanks ? feedbackLayer(ctx, { g: thanksG, id: firstLayerId, label: 'Correct', message: thanks, totalMs, survey: true }) : '';
  return { shapes, count: z - zStart, layers, added: thanks ? 1 : 0 };
}

// A text-entry field. Storyline gives it a built-in trigger that copies what
// is typed into a text variable when the field loses focus.
function entryFieldXml(ctx: Ctx, o: { trigs?: string; g: string; varG: string; name: string; z: number; x: number; y: number; w: number; h: number; totalMs: number; placeholder: string; size: number; numeric?: boolean; padX: number; padY: number; padR?: number; padB?: number; lineW: number; multi?: boolean; fill?: string | null; line?: string | null; color?: string; font?: string }): string {
  return TEXT_ENTRY_FIELD
    .replace(/ verG="[0-9a-f-]{36}"/g, () => ` verG="${guid()}"`)
    .replace(/<(tmProps|txtTmCtx|textEntryTrig) g="[0-9a-f-]{36}"/g, (_m, tag) => `<${tag} g="${guid()}"`)
    .replace(/@@G@@/g, o.g).replace(/@@VARG@@/g, o.varG).replace(/@@NAME@@/g, xa(o.name)).replace('@@Z@@', String(o.z))
    .replace(/@@W@@/g, String(ctx.w)).replace(/@@H@@/g, String(ctx.h))
    .replace('@@L@@', n(o.x)).replace('@@T@@', n(o.y)).replace('@@R@@', n(o.x + o.w)).replace('@@B@@', n(o.y + o.h))
    .replace('@@BG@@', paintBg(o.fill === undefined ? 'FFFFFF' : o.fill, o.line === undefined ? 'A9B5AC' : o.line, o.lineW))
    .replace('@@TEXT@@', xa(o.font ? documentXml(htmlToParas(`<p>${xa(o.placeholder)}</p>`, { color: o.color ?? '5B6660', size: o.size, font: o.font, align: 'left', bold: false })) : plainDoc(o.placeholder, o.size, o.color ?? '5B6660', false, 'left')))
    .replace('@@ALT@@', xa(o.name)).replace('@@PLAIN@@', xa(o.placeholder))
    .replace('r="@@PAD@@" b="@@PADY@@"', `r="${Math.round(o.padR ?? o.padX)}" b="${Math.round(o.padB ?? o.padY)}"`)
    .replace(/@@PAD@@/g, String(Math.round(o.padX))).replace(/@@PADY@@/g, String(Math.round(o.padY))).replace('@@BR@@', n(o.w - (o.padR ?? o.padX))).replace('@@BB@@', n(o.h - (o.padB ?? o.padY)))
    .replace('multi="false"', `multi="${o.multi && !o.numeric ? 'true' : 'false'}"`)
    .replace('numeric="false"', `numeric="${o.numeric ? 'true' : 'false'}"`)
    .replace(/txtTmCtx ([^>]*)dur="\d+"/, `txtTmCtx $1dur="${o.totalMs}"`)
    // The field's own triggers go after its built-in one.
    .replace('</textEntryTrig></trigLst>', `</textEntryTrig>${o.trigs ?? ''}</trigLst>`);
}

// A checklist: a title and a row per item. Each row's Selected state is the
// ticked look, so Storyline toggles it on click with no trigger.
function checklistXml(ctx: Ctx, b: Block, zStart: number, totalMs: number): { shapes: string; count: number } {
  const p = b.props as unknown as { title?: string; items?: { id: string; text: string }[] };
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  const items = p.items ?? [];
  const gap = px(10);
  let z = zStart;
  let shapes = '';
  let y = b.y;
  if (p.title) {
    shapes += boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Checklist title', z: z++, x: b.x, y, w: b.w, h: px(44), totalMs, fill: null, line: null, lineW: 0, text: { value: p.title, size: px(22), color: '1C211D', bold: true, align: 'left', pad: 0 } });
    y += px(52);
  }
  const padX = Math.round(px(18));
  const rows = stackRows(items.map((it) => `[  ]   ${it.text}`), b.w, px(18), padX, px(48), Math.max(px(48), b.y + b.h - y), gap);
  items.forEach((it, i) => {
    const base = { tag: 'roundRect' as const, g: guid(), name: `Item ${i + 1}`, z: 0, x: b.x, y, w: b.w, h: rows.heights[i], totalMs, radius: 0.2, lineW: Math.max(1, px(1.5)) };
    const label = (mark: string) => ({ value: `${mark}   ${it.text}`, size: rows.size, bold: false, align: 'left', pad: padX });
    const states =
      stateXml(ctx, 'Normal', { ...base, fill: 'FFFFFF', line: 'C3CCC5', text: { ...label('[  ]'), color: '1C211D' } }) +
      stateXml(ctx, 'Hover', { ...base, fill: 'F1F8F4', line: accent, text: { ...label('[  ]'), color: '1C211D' } }) +
      stateXml(ctx, 'Selected', { ...base, fill: 'F1F8F4', line: accent, text: { ...label('[x]'), color: '1C211D', bold: true } });
    shapes += boxShape(ctx, { ...base, z: z++, fill: 'FFFFFF', line: 'C3CCC5', states, initState: 'Normal' });
    y += rows.heights[i] + gap;
  });
  return { shapes, count: z - zStart };
}

// A table as Storyline's own table object: a <table> shape drawn by its
// tableShapeRenderer, holding columns, rows and cells (each cell's words as
// a Document, its fill, borders and margins; every column, row and cell has
// its own g and verG, without which Storyline calls the file corrupt).
// Written in the form a table
// made in Storyline 360 has (a client anatomy course). A caption shown above
// the table is a text box over it.
function nativeTableXml(ctx: Ctx, b: Block, zStart: number, totalMs: number): { shapes: string; count: number } {
  const p = b.props as unknown as TableProps;
  let z = zStart;
  let shapes = '';
  let top = b.y;
  const caption = (p.caption ?? '').trim();
  if (caption && p.showCaption) {
    const ch = Math.ceil(p.fontSize * 1.6);
    shapes += boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Table caption', z: z++, x: b.x, y: top, w: b.w, h: ch, totalMs, fill: null, line: null, lineW: 0, text: { value: caption, size: p.fontSize, color: hex6(p.textColor, '1C211D'), bold: true, align: 'left', pad: 0 } });
    top += ch;
  }
  const box = { ...b, y: top, h: Math.max(1, b.y + b.h - top) };
  const total = p.cols.reduce((a, w) => a + Math.max(0.1, w), 0) || 1;
  const widths = p.cols.map((w) => (Math.max(0.1, w) / total) * box.w);
  const rowH = box.h / Math.max(1, p.rows.length);
  const pad = Math.max(0, Math.round(p.cellPad));
  const lineClr = hex6(p.borderColor, 'C3CCC5');
  const lw = Math.max(0, Math.round(p.borderWidth));
  const edge = (side: string) => `<${side} dashType="Solid" weight="${lw}"><themeColor><srgbClr val="${lineClr}" /></themeColor></${side}>`;
  const covered = coveredCells(p);
  const rows = p.rows.map((row, r) => {
    const headRow = p.headerRow && r === 0;
    const band = p.banded && !headRow && (r - (p.headerRow ? 1 : 0)) % 2 === 1;
    const cells = p.cols.map((_, c) => {
      const cell = covered.has(`${r},${c}`) ? { ...row[c], text: '' } : row[c] ?? { text: '' };
      const head = headRow || (p.headerCol && c === 0);
      const fill = hex6(cell.fill ?? (head ? p.headerFill : band ? p.bandFill : p.fill), 'FFFFFF');
      const color = hex6(cell.color ?? (head ? p.headerText : p.textColor), '1C211D');
      const paras: Para[] = (cell.text || '').split('\n').map((line) => ({
        align: cell.align ?? 'left', list: '',
        runs: [{ text: line, bold: !!cell.bold || head, italic: false, underline: false, strike: false, sup: false, color, size: p.fontSize, font: DEFAULT_FONT }]
      } as Para));
      // A covered cell stays in its row, empty, and says which way it was
      // merged: to the right of the cell that covers it, below it, or both.
      const over = covered.get(`${r},${c}`);
      const span = over ? { rows: 1, cols: 1 } : spanOf(p, r, c);
      return `<tableCell ${gv()} rowSpan="${span.rows}" columnSpan="${span.cols}" verticalMerge="${!!over && over.r < r}" horizontalMerge="${!!over && over.c < c}" isAccessible="true" text="${xa(documentXml(paras))}" textShadow="false"><style verticalAlign="Middle"><background isUserAppliedStyle="false"><fillColor><srgbClr val="${fill}" /></fillColor></background>${edge('bottomBorder')}${edge('leftBorder')}<margins l="${pad}" t="${Math.round(pad / 2)}" r="${pad}" b="${Math.round(pad / 2)}" />${edge('rightBorder')}${edge('topBorder')}</style><localizedText /><localizedAltText /></tableCell>`;
    }).join('');
    return `<tableRow ${gv()} height="${n(rowH)}"><cells>${cells}</cells></tableRow>`;
  }).join('');
  const data = `<table bandedRows="${p.banded ? 'true' : 'false'}" headerRow="${p.headerRow ? 'true' : 'false'}"${p.headerCol ? ' firstColumn="true"' : ''}><columns>${widths.map((w) => `<tableColumn ${gv()} width="${n(w)}" />`).join('')}</columns><rows>${rows}</rows><localizedAltText /></table>`;
  const g = ctx.blockG.get(b.id) ?? guid();
  shapes += `<table ${head(box, g, z++, '107271', 'Table')} autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not">${tmCtx('txtTmCtx', b, totalMs)}<childLst /><trigLst /><stateLst /><bG>${GRAD_NONE}<shdw sz="-3.4028235E+38" blur="-3.4028235E+38" angle="-3.4028235E+38" dist="-3.4028235E+38"><preset val="cstm" mode="cstm" /><clr /></shdw><foreClr><srgbClr val="000000" /></foreClr></bG>${locXml(ctx, box)}<animEffect /><hLink enabled="false" trigG="${ZERO}" />${propBag()}<prstGeom><tableShapeRenderer vertexSet="false" /></prstGeom>${DIAL}<langText /><langAltText /><textMargin l="-1" t="-1" r="-1" b="-1" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><localizedPlainText />${data}</table>`;
  return { shapes, count: z - zStart };
}

// A labelled graphic: the picture, a numbered marker for each pin, and a
// layer per pin holding its card.
async function labeledGraphicXml(ctx: Ctx, b: Block, zStart: number, totalMs: number, firstLayerId: number): Promise<{ shapes: string; count: number; layers: string; added: number }> {
  const p = b.props as unknown as { src?: string; markers?: { id: string; x: number; y: number; title: string; body: string }[] };
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  let z = zStart;
  let shapes = '';
  if (p.src) {
    const pic = { id: `lg-${guid()}`, type: 'image', name: b.name || 'Graphic', x: b.x, y: b.y, w: b.w, h: b.h, props: { src: p.src, alt: b.accLabel ?? '' } } as unknown as Block;
    ctx.blockG.set(pic.id, guid());
    shapes += await shapeXml(ctx, pic, z++, totalMs, '');
  } else {
    shapes += boxShape(ctx, { tag: 'rect', g: guid(), name: b.name || 'Graphic', z: z++, x: b.x, y: b.y, w: b.w, h: b.h, totalMs, fill: 'F4F7F5', line: 'C3CCC5', lineW: 1 });
  }
  const markers = p.markers ?? [];
  const d = px(44);
  const cardW = Math.min(b.w - px(40), px(520)), cardH = px(170);
  let layers = '';
  markers.forEach((m, i) => {
    const mg = guid(), lg = guid();
    const mx = b.x + (b.w * m.x) / 100 - d / 2, my = b.y + (b.h * m.y) / 100 - d / 2;
    shapes += boxShape(ctx, { tag: 'roundRect', g: mg, name: `Marker ${i + 1}: ${m.title}`.slice(0, 60), z: z++, x: Math.round(mx), y: Math.round(my), w: d, h: d, totalMs, fill: accent, line: 'FFFFFF', lineW: Math.max(2, px(2)), radius: 0.5, text: { value: String(i + 1), size: px(18), color: 'FFFFFF', bold: true, align: 'center', pad: 0 }, trigs: trigXml(mg, { event: 'OnClick', action: 'showSubSlide', sub: 'spec', layer: `showG="${lg}" ` }) });
    // The card sits beside its marker, kept inside the graphic.
    const cx = Math.round(Math.max(b.x + px(12), Math.min(b.x + b.w - cardW - px(12), mx + d + px(12))));
    const cy = Math.round(Math.max(b.y + px(12), Math.min(b.y + b.h - cardH - px(12), my - px(20))));
    const pad = px(18);
    const card =
      boxShape(ctx, { tag: 'roundRect', g: guid(), name: 'Card', z: 0, x: cx, y: cy, w: cardW, h: cardH, totalMs, fill: 'FFFFFF', line: accent, lineW: Math.max(2, px(2)), radius: 0.08 }) +
      boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Card title', z: 1, x: cx + pad, y: cy + pad, w: cardW - pad * 2, h: px(34), totalMs, fill: null, line: null, lineW: 0, text: { value: m.title || `Marker ${i + 1}`, size: px(19), color: '1C211D', bold: true, align: 'left', pad: 0 } }) +
      boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Card text', z: 2, x: cx + pad, y: cy + pad + px(40), w: cardW - pad * 2, h: cardH - pad * 2 - px(40), totalMs, fill: null, line: null, lineW: 0, grow: true, text: { value: m.body, size: px(16), color: '3D4A42', bold: false, align: 'left', pad: 0 } });
    layers += layerXml(ctx, { g: lg, id: firstLayerId + i, name: m.title || `Marker ${i + 1}`, shapes: `<shapeLst>${card}</shapeLst>`, trigs: '', modal: false, pause: false, ms: totalMs });
  });
  return { shapes, count: z - zStart, layers, added: markers.length };
}

// A marker as Storyline's own (MARKER_TPL), on the base layer or any other.
// Only values seen in real files are written, because an unknown one can make
// Storyline refuse the whole file: the label sits above, below or to a side
// that has a known word, and an icon without one becomes the plus sign.
const MARKER_PICTO: Partial<Record<MarkerProps['icon'], string>> = { plus: 'Plus', info: 'Information1', question: 'QuestionMark1', pin: 'Pin1', star: 'Star2', dot: 'Default', none: 'Default' };
const pictoOf = (p: MarkerProps) => (p.icon === 'number' ? `Number${Math.max(1, Math.min(10, Math.round(p.iconNumber ?? 1)))}` : MARKER_PICTO[p.icon] ?? 'Default');
async function markerXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): Promise<string> {
  const p = b.props as unknown as MarkerProps;
  const picG = p.icon === 'image' && p.iconSrc ? await mediaFor(ctx, p.iconSrc, `${b.name || 'Marker'} icon`) : null;
  if (p.icon === 'image' && p.iconSrc && !picG) warn(ctx, 'a marker picture could not be read and was left out');
  if (p.icon === 'dot') warn(ctx, 'a marker with a dot was saved as a plain circle, Storyline\'s marker with no icon');
  // "auto" is the corner Midline opens it in: Storyline centers a label under
  // the marker otherwise, which runs off the slide near an edge.
  const { right, down } = labelSide(p.labelPos, b.x, b.y, b.w, b.h, ctx.w, ctx.h);
  const pos = right && down ? 'rb' : right ? 'tr' : down ? 'bl' : 'tl';
  // The label is as tall as its words unless the author sized it.
  const size = p.fontSize ?? 15;
  const lw = Math.round(p.labelW ?? 280);
  const lh = Math.round(p.labelH ?? Math.max(40, (p.title ? size * 1.6 : 0) + 24 + (p.body ? textHeight(xa(p.body), lw - 28, size, DEFAULT_FONT, false) : 0)));
  const words = linkedParts(p.title, p.body, p.links);
  const color = hex6(p.labelText, '1C211D');
  const part = (parts: TextPart[], value: string, bold: boolean) => {
    const g = guid();
    const paras = htmlToParas(parts.map((x) => { const t = xa(x.text).replace(/\n/g, '<br/>'); return x.to ? `<a href="${xa(x.to)}" style="color: inherit;">${t}</a>` : t; }).join(''), { color, size, font: DEFAULT_FONT, align: 'left', bold });
    const links = linkXml(paras, g);
    return { g, doc: value ? xa(documentXml(paras)) : '', plain: xa(value), trigs: links.trigs ? `<trigLst>${links.trigs}</trigLst>` : '<trigLst />', links: links.list };
  };
  const title = part(words.title, p.title, true), body = part(words.body, p.body, false);
  const alt = b.accLabel?.trim();
  const marks: Record<string, string> = {
    HEAD: `${head(b, ctx.blockG.get(b.id) ?? guid(), z, '98311', 'Marker')} autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not"`,
    TM: tmCtx('txtTmCtx', b, totalMs),
    TRIGS: trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />',
    FILL: picG ? pictureFill(picG) : `<solidFill><clr><srgbClr val="${hex6(p.color, '1F6FEB')}" /></clr></solidFill>`,
    ICONCLR: hex6(p.iconColor, 'FFFFFF'),
    LOC: `${locXml(ctx, b)}${animXml(splitAnimations(b.timing).native)}`,
    ALT: alt ? `<alt>${xa(alt)}</alt>` : '',
    POS: pos, HOVER: String(p.openOn === 'hover'), LW: String(lw), LH: String(lh), PICTO: pictoOf(p),
    LFILL: hex6(p.labelFill, 'FFFFFF'), LLINE: hex6(p.labelBorder, '333333'), LTEXT: color,
    TITLE: title.doc, TTLG: title.g, TTLPLAIN: title.plain, TTLTRIGS: title.trigs, TTLLINKS: title.links,
    DESC: body.doc, DESCG: body.g, DESCPLAIN: body.plain, DESCTRIGS: body.trigs, DESCLINKS: body.links
  };
  return MARKER_TPL
    .replace(/ (g|verG|ansG)="([0-9a-f-]{36})"/g, (_m, k: string, old: string) => ` ${k}="${old === ZERO ? ZERO : guid()}"`)
    .replace(/@@(\w+?)@@/g, (_m, k: string) => (k === 'BAG' ? propBag() : marks[k]));
}

// Flashcards: one shape per card. The front is its Normal state and the back
// its Selected state, which Storyline toggles on click with no trigger.
function flashcardsXml(ctx: Ctx, b: Block, zStart: number, totalMs: number): { shapes: string; count: number } {
  const p = b.props as unknown as { cards?: { id: string; front: string; back: string }[]; columns?: number };
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  const cards = p.cards ?? [];
  const cols = Math.max(1, Math.min(cards.length || 1, Math.round(p.columns ?? 3)));
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const gap = px(16);
  const cw = Math.floor((b.w - gap * (cols - 1)) / cols), ch = Math.floor((b.h - gap * (rows - 1)) / rows);
  const line = Math.max(2, px(2));
  let z = zStart;
  let shapes = '';
  cards.forEach((card, i) => {
    const base = { tag: 'roundRect' as const, g: guid(), name: `Card ${i + 1}`, z: 0, x: b.x + (i % cols) * (cw + gap), y: b.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch, totalMs, radius: 0.08, lineW: line };
    // Midline draws the front at 15px and the back at 13.5px; a little
    // larger here, and boxShape shrinks a long back to fit the card.
    const face = (value: string, size: number) => ({ value, size: px(size), bold: true, align: 'center', pad: px(10) });
    const states =
      stateXml(ctx, 'Normal', { ...base, fill: 'FFFFFF', line: 'C3CCC5', text: { ...face(card.front, 18), color: '1C211D' } }) +
      stateXml(ctx, 'Hover', { ...base, fill: 'F1F8F4', line: accent, text: { ...face(card.front, 18), color: '1C211D' } }) +
      stateXml(ctx, 'Selected', { ...base, fill: accent, line: accent, text: { ...face(card.back, 16), color: 'FFFFFF', bold: false } });
    shapes += boxShape(ctx, { ...base, z: z++, fill: 'FFFFFF', line: 'C3CCC5', states, initState: 'Normal' });
  });
  return { shapes, count: z - zStart };
}

// A scenario: a layer per passage with a button for each choice. A choice
// shows the passage it leads to; an ending choice moves to the next slide.
function scenarioXml(ctx: Ctx, b: Block, totalMs: number, firstLayerId: number): { layers: string; onStart: string; count: number } {
  const p = b.props as unknown as { passages?: { id: string; speaker?: string; text: string; choices: { id: string; label: string; targetId: string }[] }[] };
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  const passages = p.passages ?? [];
  const layerOf = new Map(passages.map((x) => [x.id, guid()] as const));
  const pad = px(24), gap = px(12), btnH = px(54);
  let layers = '';
  passages.forEach((ps, i) => {
    const lg = layerOf.get(ps.id)!;
    const choices = ps.choices ?? [];
    const btnsH = choices.length ? choices.length * (btnH + gap) : 0;
    const panelH = Math.max(px(80), b.h - btnsH);
    let z = 0;
    let shapes = boxShape(ctx, { tag: 'roundRect', g: guid(), name: 'Passage panel', z: z++, x: b.x, y: b.y, w: b.w, h: panelH, totalMs, fill: 'FFFFFF', line: 'C3CCC5', lineW: Math.max(1, px(1.5)), radius: 0.04 });
    let ty = b.y + pad;
    if (ps.speaker) {
      shapes += boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Speaker', z: z++, x: b.x + pad, y: ty, w: b.w - pad * 2, h: px(34), totalMs, fill: null, line: null, lineW: 0, text: { value: ps.speaker, size: px(16), color: accent, bold: true, align: 'left', pad: 0 } });
      ty += px(38);
    }
    shapes += boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Passage', z: z++, x: b.x + pad, y: ty, w: b.w - pad * 2, h: Math.max(px(40), b.y + panelH - pad - ty), totalMs, fill: null, line: null, lineW: 0, grow: true, text: { value: ps.text, size: px(20), color: '1C211D', bold: false, align: 'left', pad: 0 } });
    choices.forEach((c, ci) => {
      const bg = guid();
      const target = layerOf.get(c.targetId);
      const trig = target
        ? trigXml(bg, { event: 'OnClick', action: 'showSubSlide', sub: 'spec', layer: `showG="${target}" ` })
        : trigXml(bg, { event: 'OnClick', action: 'jumpToSlide', sub: 'next', cue: '0' });
      shapes += boxShape(ctx, { tag: 'roundRect', g: bg, name: `Choice: ${c.label}`.slice(0, 60), z: z++, x: b.x, y: b.y + panelH + gap + ci * (btnH + gap), w: b.w, h: btnH, totalMs, fill: accent, line: null, lineW: 0, radius: 0.25, text: { value: c.label, size: px(17), color: 'FFFFFF', bold: true, align: 'center', pad: px(12) }, trigs: trig });
    });
    layers += layerXml(ctx, { g: lg, id: firstLayerId + i, name: `Passage ${i + 1}${ps.speaker ? `: ${ps.speaker}` : ''}`, shapes: `<shapeLst>${shapes}</shapeLst>`, trigs: '', modal: false, pause: false, ms: totalMs });
  });
  return { layers, onStart: passages[0] ? layerOf.get(passages[0].id)! : '', count: passages.length };
}

// A results block becomes a Storyline result slide: live score text, the
// invisible result object, and Success and Failure layers shown by the score.
// A Storyline result slide opened in Midline: only Storyline's result
// object, pointing at the slide's own pass / fail layers, and the quiz
// submitted as the slide starts. The slide's own text shows the score and
// its own triggers show the layers.
function quietResultsXml(ctx: Ctx, p: { passLayerId?: string; failLayerId?: string }, z: number, slideG: string, slide?: Slide): { shapes: string; count: number; layers: string; added: number } {
  const quiz = ctx.quiz ?? (ctx.quiz = { g: guid(), resultSlideG: slideG, score: guid(), scorePct: guid(), pass: guid(), passPct: guid() });
  quiz.resultSlideG = slideG;
  const own = (id?: string) => (id && slide?.layers.some((l) => l.id === id) ? ctx.layerG.get(id) ?? ZERO : ZERO);
  const shapes = RESULTS_INTR
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', guid()).replace('@@ANS@@', guid()).replace('@@QUIZ@@', quiz.g).replace('@@INTRG@@', guid())
    .replace('@@W@@', String(ctx.w)).replace('@@H@@', String(ctx.h)).replace('@@R@@', String(ctx.w - 30)).replace('@@B@@', String(ctx.h - 30))
    .replace('@@OKTRIG@@', ZERO).replace('@@OKLAYER@@', own(p.passLayerId)).replace('@@FAILTRIG@@', ZERO).replace('@@FAILLAYER@@', own(p.failLayerId))
    .replace(/zOrder="\d+"/, `zOrder="${z}"`);
  ctx.resultTrigs = trigXml(slideG, { name: 'Submit', event: 'OnStart', action: 'SubmitQuizSL', sub: 'next', cue: '0' })
    .replace('<trig ', '<submitQuizTrig ').replace('</trig>', '</submitQuizTrig>')
    .replace('<SeekTimeline ', `<customData enumName="SubmitQuizSL" data="" g="${slideG}" bool="false" /><SeekTimeline `);
  ctx.isResultSlide = true;
  return { shapes, count: 1, layers: '', added: 0 };
}

function resultsXml(ctx: Ctx, b: Block, zStart: number, totalMs: number, firstLayerId: number, slideG: string, slide?: Slide): { shapes: string; count: number; layers: string; added: number } {
  const p = b.props as unknown as { heading?: string; passMessage?: string; failMessage?: string; showPassMark?: boolean; align?: string; quiet?: boolean; passLayerId?: string; failLayerId?: string };
  if (p.quiet) return quietResultsXml(ctx, p, zStart, slideG, slide);
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const quiz = ctx.quiz ?? (ctx.quiz = { g: guid(), resultSlideG: slideG, score: guid(), scorePct: guid(), pass: guid(), passPct: guid() });
  quiz.resultSlideG = slideG;
  const align = p.align === 'left' || p.align === 'right' ? p.align : 'center';
  const pad = px(24);
  const w = b.w - pad * 2;
  let z = zStart;
  let y = b.y + pad;
  let shapes = '';
  const line = (name: string, value: string, size: number, h: number, color: string, bold: boolean) => {
    shapes += boxShape(ctx, { tag: 'textBox', g: guid(), name, z: z++, x: b.x + pad, y, w, h, totalMs, fill: null, line: null, lineW: 0, text: { value, size, color, bold, align, pad: 0 } });
    y += h + px(8);
  };
  line('Results heading', p.heading || 'Your result', px(28), px(52), '1C211D', true);
  line('Score', 'Your score: %Quiz1.ScorePercent%%', px(40), px(72), '1C211D', true);
  if (p.showPassMark !== false) line('Pass mark', 'Pass mark: %Quiz1.PassPercent%%', px(18), px(36), '5B6660', false);
  const msgY = y, msgH = Math.max(px(60), b.y + b.h - pad - y);
  const okLayer = guid(), failLayer = guid(), okTrig = guid(), failTrig = guid();
  shapes += RESULTS_INTR
    .replace(/ (g|verG)="[0-9a-f-]{36}"/g, (_m, key) => ` ${key}="${guid()}"`)
    .replace('@@G@@', guid()).replace('@@ANS@@', guid()).replace('@@QUIZ@@', quiz.g).replace('@@INTRG@@', guid())
    .replace('@@W@@', String(ctx.w)).replace('@@H@@', String(ctx.h)).replace('@@R@@', String(ctx.w - 30)).replace('@@B@@', String(ctx.h - 30))
    .replace('@@OKTRIG@@', okTrig).replace('@@OKLAYER@@', okLayer).replace('@@FAILTRIG@@', failTrig).replace('@@FAILLAYER@@', failLayer)
    .replace(/zOrder="\d+"/, `zOrder="${z++}"`);
  const message = (text: string, color: string) => `<shapeLst>${boxShape(ctx, { tag: 'textBox', g: guid(), name: 'Message', z: 0, x: b.x + pad, y: msgY, w, h: msgH, totalMs, fill: null, line: null, lineW: 0, grow: true, text: { value: text, size: px(22), color, bold: true, align, pad: 0 } })}</shapeLst>`;
  const layers =
    layerXml(ctx, { g: okLayer, id: firstLayerId, name: 'Success', shapes: message(p.passMessage || 'You passed.', '1B7F4B'), trigs: '', modal: false, pause: false, ms: totalMs }) +
    layerXml(ctx, { g: failLayer, id: firstLayerId + 1, name: 'Failure', shapes: message(p.failMessage || 'Not yet. Review the material and try again.', 'B42318'), trigs: '', modal: false, pause: false, ms: totalMs });
  // Score against the pass mark decides the layer; the quiz is submitted as the slide starts.
  const cond = (op: string) => `<trigCond ${gv()} lightBox="false" op="${op}" strVal1="" strVal2="" floatVal1="0" floatVal2="0" boolVal="" varG="${quiz.score}" varG2="${quiz.pass}" dataType="var" andOr="and"><shapeState shapeG="${ZERO}" op="eq" name="Normal" /></trigCond>`;
  const submit = trigXml(slideG, { name: 'Submit', event: 'OnStart', action: 'SubmitQuizSL', sub: 'next', cue: '0' })
    .replace('<trig ', '<submitQuizTrig ').replace('</trig>', '</submitQuizTrig>')
    .replace('<SeekTimeline ', `<customData enumName="SubmitQuizSL" data="" g="${slideG}" bool="false" /><SeekTimeline `);
  ctx.resultTrigs =
    trigXml(slideG, { g: okTrig, name: 'Success', event: 'OnStart', action: 'showSubSlide', sub: 'next', cue: '0', layer: `showG="${okLayer}" `, cond: cond('gte') }) +
    trigXml(slideG, { g: failTrig, name: 'Failure', event: 'OnStart', action: 'showSubSlide', sub: 'next', cue: '0', layer: `showG="${failLayer}" `, cond: cond('lt') }) +
    submit;
  ctx.isResultSlide = true;
  return { shapes, count: z - zStart, layers, added: 2 };
}

// Tabs and accordions: a button per panel and a layer per panel. Showing one
// layer hides the others, which is how Storyline builds tabs.
function tabsXml(ctx: Ctx, b: Block, zStart: number, totalMs: number, firstLayerId: number): { shapes: string; count: number; layers: string; onStart: string } {
  const p = b.props as unknown as { panels: { id: string; label: string; html: string }[]; accent?: string; fontSize?: number };
  const k = scaleOf(ctx);
  const px = (v: number) => Math.round(v * k);
  const accent = accentForText(ctx);
  const panels = p.panels ?? [];
  const tabH = px(52);
  const gap = px(8);
  const tabW = Math.floor((b.w - gap * Math.max(0, panels.length - 1)) / Math.max(1, panels.length));
  let z = zStart;
  let shapes = '';
  let layers = '';
  let first = '';
  panels.forEach((panel, i) => {
    const tg = guid(), lg = guid();
    if (i === 0) first = lg;
    shapes += boxShape(ctx, { tag: 'roundRect', g: tg, name: `Tab: ${panel.label}`, z: z++, x: b.x + i * (tabW + gap), y: b.y, w: tabW, h: tabH, totalMs, fill: accent, line: null, lineW: 0, radius: 0.25, text: { value: panel.label, size: px(17), color: 'FFFFFF', bold: true, align: 'center', pad: px(8) }, trigs: trigXml(tg, { event: 'OnClick', action: 'showSubSlide', sub: 'spec', layer: `showG="${lg}" ` }) });
    const body: Block = { id: `tabbody-${i}`, type: 'text', x: b.x, y: b.y + tabH + gap, w: b.w, h: Math.max(px(60), b.h - tabH - gap), props: {} } as Block;
    const paras = htmlToParas(panel.html || '<p> </p>', { color: '1C211D', size: (p.fontSize ?? 16) * k, font: DEFAULT_FONT, align: 'left', bold: false });
    const text = `<text>${xa(documentXml(paras.length ? paras : [{ runs: [], align: 'left', list: '' }]))}</text>`;
    const inset = px(18);
    const panelShape = `<roundRect g="${guid()}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="${xa(panel.label)} panel" id="-1" name="${xa(panel.label)} panel" state="110855" zOrder="0" editCtx="Normal" initState="" handCur="true" rot="-1" acc="true" autoFit="none" shdw="none" wrap="true" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="l" vertAlign="t" textDir="not"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="2"><txtTmCtx ${gv()} start="0" dur="${totalMs}" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="true" assetStart="0" name="" /></tmCtxLst><childLst /><trigLst /><stateLst />${paintBg('FFFFFF', 'C3CCC5', Math.max(1, px(1.5)))}${locXml(ctx, body)}<animEffect />${hLink}${text}${propBag()}<prstGeom><roundRect vertexSet="true" radius="0.04" /></prstGeom>${DIAL}<textMargin l="${inset}" t="${inset}" r="${inset}" b="${inset}" /><bounds l="${inset}" t="${inset}" r="${n(body.w - inset)}" b="${n(body.h - inset)}" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain>${xa(plainOf(paras))}</plain><hLinkLst /></roundRect>`;
    layers += layerXml(ctx, { g: lg, id: firstLayerId + i, name: panel.label || `Panel ${i + 1}`, shapes: `<shapeLst>${panelShape}</shapeLst>`, trigs: '', modal: false, pause: false, ms: totalMs });
  });
  const slideG = '';
  void slideG;
  return { shapes, count: z - zStart, layers, onStart: first };
}

function layerXml(ctx: Ctx, o: { g: string; id: number; name: string; shapes: string; trigs: string; modal: boolean; pause: boolean; ms: number }): string {
  void ctx;
  return `<sldLayer g="${o.g}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="" id="${o.id}" state="0" showMasterSp="false" name="${xa(o.name)}" role="" resetMode="auto" layoutG="${LAYER_LAYOUT_G}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" modal="${o.modal ? 'true' : 'false'}" pause="${o.pause ? 'true' : 'false'}" stop="true" hideEnd="false" top="true" seek="auto" presentAs="Layer" labeledBy="${ZERO}" describedBy="${ZERO}"><tmProps ${gv()} cur="0" min="${o.ms}" visible="false" hideAll="false"><markers nextId="0" /></tmProps><tmCtxLst version="1"><tmCtx ${gv()} start="0" dur="0" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="false" assetStart="0" name="" /></tmCtxLst><sz w="0" h="0" /><bg>${SLIDE_BG}</bg>${o.shapes}${o.trigs ? `<trigLst>${o.trigs}</trigLst>` : '<trigLst />'}<localizedName /><trans /><thumbProv g="${guid()}" sz="30" /></sldLayer>`;
}

// ---------- slides ----------
export function flatBlocks(blocks: Block[]): Block[] {
  // Groups are written as their children, moved to slide coordinates.
  return blocks.flatMap((b) => b.type === 'group'
    ? flatBlocks(((b.props as { blocks?: Block[] }).blocks ?? []).map((c) => ({ ...c, x: b.x + c.x, y: b.y + c.y, timing: c.timing ?? b.timing, ...(c.motion ?? b.motion ? { motion: c.motion ?? b.motion } : {}) })))
    : b.type === 'cursor' ? [cursorAsPicture(b)] : [b]);
}

// A mouse pointer is written as a picture of the pointer on a straight
// motion path from where it starts to where it ends. Storyline's own mouse
// cursor object is not written: its XML is not known.
function cursorAsPicture(b: Block): Block {
  const p = b.props as unknown as CursorProps;
  return {
    ...b, type: 'image', name: b.name || 'Mouse pointer',
    x: b.x + p.fromX, y: b.y + p.fromY,
    props: { src: cursorDataUrl(p, 128), alt: b.accLabel ?? '' },
    motion: { preset: 'line', vector: { x: -p.fromX, y: -p.fromY }, duration: Math.max(0.1, p.duration), start: b.timing?.start ?? 0, ease: 'power1.inOut' }
  } as unknown as Block;
}

function noteXml(notes: string | undefined): string {
  if (!notes?.trim()) return '<note></note>';
  const blocks = notes.split(/\r?\n/).map((line) => `<Block><Span Text="${xa(line)}" /></Block>`).join('');
  return `<note>${xa(`<Document xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><Content>${blocks}</Content></Document>`)}</note>`;
}

// Points for a right answer: the course's points per question (Storyline's
// corPts on each question, and quizMgr's default).
const coursePoints = (ctx: Ctx) => Math.max(0, Math.round(ctx.project.completion?.pointsPerQuestion ?? 10));

// A slider bar as Storyline's own slider (SLIDER_TPL): it writes its
// variable as the learner drags, as Midline's does. Its track and thumb
// colors and line widths are kept; pictures and hover or disabled looks are
// not (listed in the report).
async function sliderXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): Promise<string> {
  const p = b.props as SliderProps;
  const min = Number(p.min ?? 0), max = Number(p.max ?? 100), step = Number(p.step ?? 1) || 1;
  const start = Number(p.defaultValue ?? min);
  const bound = ctx.project.variables.find((v) => v.id === p.variableId && v.type === 'number');
  const varG = (bound ? ctx.varG.get(bound.id) : undefined) ?? ensureVar(ctx, sliderVariableName(b.id), 'num', String(start)) ?? ZERO;
  const look = p.look ?? {};
  if (!p.bare && (p.label?.trim() || p.showValue)) warn(ctx, 'slider labels and value readouts were left out: a Storyline slider draws only its track and thumb');
  const clear = (c: string | undefined) => /^(transparent|none)$/i.test((c ?? '').trim());
  const lineXml = (c: string | undefined, fallback: string) => clear(c) ? '<noLine />' : `<solidLine><clr><srgbClr val="${hex6(c, fallback)}" />${c ? '' : '<alpha val="49803" />'}</clr></solidLine>`;
  const fillXml = (c: string | undefined, fallback: string) => clear(c) ? '<noFill />' : `<solidFill><clr><srgbClr val="${hex6(c, fallback)}" /></clr></solidFill>`;
  const thumbG = look.thumbImage ? await mediaFor(ctx, look.thumbImage, `${b.name || 'Slider'} thumb`) : null;
  const trackG = look.trackImage ? await mediaFor(ctx, look.trackImage, `${b.name || 'Slider'} track`) : null;
  if ((look.thumbImage && !thumbG) || (look.trackImage && !trackG)) warn(ctx, 'a slider picture could not be read and was left out');
  const thumb = `${thumbG ? pictureFill(thumbG) : fillXml(look.thumb, 'FFFFFF')}${lineXml(look.thumbLine, '000000')}`;
  const track = trackG
    ? `${pictureFill(trackG)}${look.trackLine ? lineXml(look.trackLine, '000000') : '<solidLine><clr><srgbClr val="000000" /><alpha val="40000" /></clr></solidLine>'}`
    : look.track
    ? `${fillXml(look.track, 'BABABA')}${look.trackLine ? lineXml(look.trackLine, '000000') : '<solidLine><clr><srgbClr val="000000" /><alpha val="40000" /></clr></solidLine>'}`
    : `<gradFill type="lin" style="def" rot="none" angle="90"><centerPt x="0.5" y="0.5" /><fillRect l="0" t="0" r="0" b="0" /><stops><stop ${gv()} pos="0"><clr><srgbClr val="ACACAC" /></clr></stop><stop ${gv()} pos="20"><clr><srgbClr val="B1B1B1" /></clr></stop><stop ${gv()} pos="100"><clr><srgbClr val="BABABA" /></clr></stop></stops></gradFill>${look.trackLine ? lineXml(look.trackLine, '000000') : '<solidLine><clr><srgbClr val="000000" /><alpha val="40000" /></clr></solidLine>'}`;
  const ids = new Map<string, string>();
  const fresh = (old: string) => { if (old === ZERO || old === '7f817a98-1fec-49af-97a0-9a010cd18ba4') return old; if (!ids.has(old)) ids.set(old, guid()); return ids.get(old)!; };
  const g = ctx.blockG.get(b.id)!;
  // A slider that starts disabled (about 130 in the sample files) needs a
  // Disabled state to start in, with or without colors of its own.
  const startsOff = b.initialState === 'disabled';
  const others = [...new Set([
    ...Object.keys(look.states ?? {}),
    ...Object.keys(b.stateStyles ?? {}).filter((k) => k !== 'hover' && k !== 'disabled'),
    ...Object.keys(b.customStates ?? {}).map((k) => `custom:${k}`),
    ...(b.initialState && !startsOff ? [b.initialState] : [])
  ])].map((key) => ({ key, name: key.startsWith('custom:') ? key.slice(7) : STATE_OUT[key as keyof typeof STATE_OUT] ?? '' })).filter((s) => s.name && s.name !== 'Normal');
  const startsIn = startsOff ? 'Disabled' : others.find((s) => s.key === b.initialState)?.name ?? '';
  const head0 = head(b, g, z, '107271', 'Slider').replace(/ initState="[^"]*"/, () => ` initState="${xa(startsIn)}"`);
  // Hover and Disabled: only what changes, on that state's own slider (where
  // Storyline keeps it and where opening a file reads it back). The template
  // has a Hover state; a Disabled one is a copy of it under that name, as
  // Storyline writes it (dp_t1.story: same parts, inner slider state 40967).
  const statePics = new Map<string, string>();
  for (const l of [look.hover, look.disabled, ...Object.values(look.states ?? {})]) for (const src of [l?.thumbImage, l?.trackImage]) {
    if (!src || statePics.has(src)) continue;
    const picG = await mediaFor(ctx, src, `${b.name || 'Slider'} state`);
    if (picG) statePics.set(src, picG); else warn(ctx, 'a slider picture could not be read and was left out');
  }
  // A picture, a color, or the Normal color where a state drops its picture.
  const fillOf = (image: string | undefined, color: string | undefined, normal: string | undefined, fallback: string) =>
    image && statePics.has(image) ? pictureFill(statePics.get(image)!) : color ? fillXml(color, fallback) : image === '' ? fillXml(normal, fallback) : '';
  const paints = (l: NonNullable<SliderProps["look"]>["hover"]) => ({
    thumb: `${fillOf(l?.thumbImage, l?.thumb, look.thumb, 'FFFFFF')}${l?.thumbLine ? lineXml(l.thumbLine, '000000') : ''}`,
    track: `${fillOf(l?.trackImage, l?.track, look.track, 'BABABA')}${l?.trackLine ? lineXml(l.trackLine, '000000') : ''}`
  });
  const paintState = (state: string, pt: { thumb: string; track: string }) => {
    let out = state;
    if (pt.thumb) out = out.replace(/(<slider g="[^"]+"[\s\S]*?<bG>)/, `$1${pt.thumb}`);
    if (pt.track) out = out.replace(/(<track start="[^"]*" end="[^"]*">)<bg \/>/, `$1<bg clrSchmOvr="lt">${pt.track}</bg>`);
    return out;
  };
  const withStates = (x: string) => {
    const at = x.lastIndexOf('<state ', x.indexOf('name="Hover"'));
    if (at < 0) return x;
    const end = x.indexOf('</state>', at) + '</state>'.length;
    const hover = x.slice(at, end);
    const hp = paints(look.hover), dp = paints(look.disabled);
    let states = paintState(hover, hp);
    // Any other state is written the same way.
    const extra = (name: string, pt: { thumb: string; track: string }) => {
      const ids = new Map<string, string>();
      states += paintState(hover
        .replace(/ (g|verG|defG)="([0-9a-f-]{36})"/g, (_m, k, old) => { if (old === ZERO || old === '7f817a98-1fec-49af-97a0-9a010cd18ba4') return ` ${k}="${old}"`; if (!ids.has(old)) ids.set(old, guid()); return ` ${k}="${ids.get(old)}"`; })
        .replace(' name="Hover"', () => ` name="${xa(name)}"`)
        .replace(/(<slider g="[^"]+"[^>]*?) state="32775"/, '$1 state="40967"'), pt);
    };
    if (dp.thumb || dp.track || startsOff) extra('Disabled', dp);
    for (const s of others) extra(s.name, paints(look.states?.[s.key]));
    return x.slice(0, at) + states + x.slice(end);
  };
  return withStates(SLIDER_TPL
    .replace(/ (g|verG|defG)="([0-9a-f-]{36})"/g, (_m, k, old) => ` ${k}="${fresh(old)}"`)
    .replace('@@HEAD@@', `${head0} autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" style="def" varG="${varG}" defVarG="${varG}" action="drag"`)
    .replace('@@TM@@', tmCtx('txtTmCtx', b, totalMs))
    .replace('@@TRIGS@@', trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />')
    .replace('@@LOC@@', locXml(ctx, b))
    .replace('@@ANIM@@', animXml(splitAnimations(b.timing).native))
    .replace(/@@MIN@@/g, n(min)).replace(/@@MAX@@/g, n(max)).replace('@@STEP@@', n(step))
    .replace(/@@SW@@/g, String(ctx.w)).replace(/@@SH@@/g, String(ctx.h)).replace(/@@W@@/g, n(b.w)).replace(/@@H@@/g, n(b.h))
    .replace('@@THUMB@@', thumb).replace('@@THUMBW@@', n(Math.max(0, Math.round(look.thumbLineWidth ?? 1))))
    .replace('@@TRACK@@', track).replace('@@TRACKW@@', n(Math.max(0, Math.round(look.trackLineWidth ?? 1)))));
}

// A dial as Storyline's own (DIAL_TPL): it writes its variable as the
// learner turns it. Midline centers the turn on 12 o'clock. Storyline takes
// the dial's pointer, as drawn, to be at the variable's starting value, so
// the dial is turned to where that value sits on Midline's sweep (checked in
// Storyline's published player: a 0 to 10 dial over 180 degrees read 5 at
// 12 o'clock).
// A dial with a picture knob saves as Storyline's picture dial (Convert to
// Dial on a picture): the picture, turned to its starting value, with the
// dial's range and variable on its dialData. A dial with a shape as its knob
// saves the same way, on the shape.
async function pictureDialXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): Promise<string | null> {
  const p = b.props as SliderProps;
  const min = Number(p.min ?? 0), max = Number(p.max ?? 10), step = Number(p.step ?? 1) || 1;
  const sweep = Math.max(30, Math.min(360, Number(p.sweep ?? 270)));
  const bound = ctx.project.variables.find((v) => v.id === p.variableId && v.type === 'number');
  const start = Math.max(Math.min(min, max), Math.min(Math.max(min, max), Number(bound ? bound.defaultValue : p.defaultValue ?? min) || 0));
  const varG = (bound ? ctx.varG.get(bound.id) : undefined) ?? ensureVar(ctx, sliderVariableName(b.id), 'num', String(start)) ?? ZERO;
  const at = (sweep >= 360 ? 0 : -sweep / 2) + (max === min ? 0 : ((start - min) / (max - min)) * sweep);
  const turn = Math.round((((at + Number(p.knobTurn ?? 0)) % 360) + 360) % 360 * 1000) / 1000;
  const pic: Block = p.knobShape
    ? { ...knobShapeBlock(b, p.knobShape), rotation: turn || undefined }
    : { ...b, type: 'image', rotation: turn || undefined, props: { src: p.knobImage, fit: 'fill', alt: b.name || 'Dial' } } as Block;
  const raw = p.knobShape ? await shapeXmlRaw(ctx, pic, z, totalMs, trigs) : await shapeXml(ctx, pic, z, totalMs, trigs);
  if (!p.knobShape && !raw.startsWith('<pic ')) return null;
  // A dial knob keeps the picture flags its form was confirmed with in
  // Storyline (only the knob's own tag; its state copies keep theirs).
  const xml = raw.replace(/^(<pic [^>]*? state=")\d+"/, (_m, head: string) => `${head}110663"`);
  if (p.label?.trim() || p.showValue) warn(ctx, 'dial labels and value readouts were left out: a Storyline dial draws only its knob');
  const data = `<dialData dialType="Dial" varG="${varG}" defVarG="${varG}" updateAction="drag" increment="${n(step)}" rotation="${n(sweep)}" rotationIndicatorOffsetDegrees="0" indicatorPaintMode="Always"><values start="${n(min)}" end="${n(max)}" /><rotationPoint xOffset="0" yOffset="0" /></dialData>`;
  // The knob's own dialData is the last one (its states come first).
  const at2 = xml.lastIndexOf(DIAL);
  return at2 < 0 ? null : xml.slice(0, at2) + data + xml.slice(at2 + DIAL.length);
}

function dialXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): string {
  const p = b.props as SliderProps;
  const min = Number(p.min ?? 0), max = Number(p.max ?? 10), step = Number(p.step ?? 1) || 1;
  const sweep = Math.max(30, Math.min(360, Number(p.sweep ?? 270)));
  const bound = ctx.project.variables.find((v) => v.id === p.variableId && v.type === 'number');
  // A bound dial starts from its variable, as in Midline's player.
  const start = Math.max(Math.min(min, max), Math.min(Math.max(min, max), Number(bound ? bound.defaultValue : p.defaultValue ?? min) || 0));
  const varG = (bound ? ctx.varG.get(bound.id) : undefined) ?? ensureVar(ctx, sliderVariableName(b.id), 'num', String(start)) ?? ZERO;
  if (p.label?.trim() || p.showValue) warn(ctx, 'dial labels and value readouts were left out: a Storyline dial draws only its knob');
  const ids = new Map<string, string>();
  const fresh = (old: string) => { if (old === ZERO || old === '7f817a98-1fec-49af-97a0-9a010cd18ba4') return old; if (!ids.has(old)) ids.set(old, guid()); return ids.get(old)!; };
  const g = ctx.blockG.get(b.id)!;
  const at = (sweep >= 360 ? 0 : -sweep / 2) + (max === min ? 0 : ((start - min) / (max - min)) * sweep);
  const turn = ((Math.round(at * 1000) / 1000) % 360 + 360) % 360;
  const rot = turn === 0 ? '-1' : n(turn);
  const head0 = head(b, g, z, '107271', 'Dial').replace(/ rot="[^"]*"/, ` rot="${rot}"`);
  const data = `<dialData dialType="BuiltInDial" varG="${varG}" defVarG="${varG}" updateAction="drag" increment="${n(step)}" rotation="${n(sweep)}" rotationIndicatorOffsetDegrees="0" indicatorPaintMode="Always"><values start="${n(min)}" end="${n(max)}" /><rotationPoint xOffset="0" yOffset="0" /></dialData>`;
  return DIAL_TPL
    .replace(/ (g|verG|defG)="([0-9a-f-]{36})"/g, (_m, k, old) => ` ${k}="${fresh(old)}"`)
    .replace('@@HEAD@@', `${head0} autoFit="def" shdw="none" wrap="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" style="def"`)
    .replace('@@TM@@', tmCtx('txtTmCtx', b, totalMs))
    .replace('@@ANIM@@', animXml(splitAnimations(b.timing).native))
    .replace('@@TRIGS@@', trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst/>')
    .replace('@@LOC@@', locXml(ctx, b))
    .replace('@@DIAL@@', data)
    // Each state holds the dial again; the player reads its range and name
    // from those copies for screen readers, so they get the dial's own.
    .replace(/<dialData dialType="None"([^>]*)><values start="[^"]*" end="[^"]*"\/>/g, (_m, attrs) => `<dialData dialType="None"${attrs}><values start="${n(min)}" end="${n(max)}"/>`)
    .replace(/(<dial g="[^"]+"[^>]*?) name="Dial"/g, `$1 name="${xa(b.name || 'Dial')}"`)
    .replace(/@@SW@@/g, String(ctx.w)).replace(/@@SH@@/g, String(ctx.h)).replace(/@@W@@/g, n(b.w)).replace(/@@H@@/g, n(b.h))
    .replace(/@@CLR@@/g, hex6(p.color ?? ctx.project.theme?.accent, '3DDC97'));
}

// A check box or radio button (a Midline button drawn as one) as
// Storyline's own control (CHECKBOX_TPL / RADIO_TPL): it toggles its
// Selected state when clicked, and radios with the same button set take
// turns. The label keeps Storyline's text formatting with the block's words,
// font, size, weight and color.
function controlXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string): string {
  const p = b.props as ButtonProps;
  const radio = p.control === 'radio';
  const label = String(p.label ?? '');
  const font = p.fontFamily ? String(p.fontFamily).split(',')[0].replace(/["']/g, '').trim() : DEFAULT_FONT;
  const bold = (Number(p.fontWeight) || 400) >= 600;
  const color = `#${hex6(p.textColor as string, '1C211D')}`.replace(/^#MT~.*$/, '#1C211D');
  const ids = new Map<string, string>();
  const fresh = (old: string) => { if (old === ZERO || old === '7f817a98-1fec-49af-97a0-9a010cd18ba4') return old; if (!ids.has(old)) ids.set(old, guid()); return ids.get(old)!; };
  const g = ctx.blockG.get(b.id)!;
  const set = radio ? (b.buttonSet || 'Radio buttons') : undefined;
  const headAttrs = head({ ...b, buttonSet: set }, g, z, '111367', radio ? 'Radio Button' : 'Check Box');
  // Text placeholders sit inside escaped XML, so the values are escaped twice.
  const xx = (t: string) => xa(xa(t));
  return (radio ? RADIO_TPL : CHECKBOX_TPL)
    .replace(/ (g|verG|defG)="([0-9a-f-]{36})"/g, (_m, k, old) => ` ${k}="${fresh(old)}"`)
    .replace('@@HEAD@@', `${headAttrs} autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" style="${radio ? 'style1' : 'style3'}"`)
    .replace('@@TM@@', tmCtx('txtTmCtx', b, totalMs))
    .replace('@@TRIGS@@', trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst/>')
    .replace('@@LOC@@', locXml(ctx, b))
    .replace('@@ANIM@@', animXml(splitAnimations(b.timing).native))
    .replace(/@@SW@@/g, String(ctx.w)).replace(/@@SH@@/g, String(ctx.h)).replace(/@@W@@/g, n(b.w)).replace(/@@H@@/g, n(b.h))
    .replace(/@@BR@@/g, n(Math.max(44, b.w - 6))).replace(/@@BB@@/g, n(Math.max(12, b.h - 9)))
    .replace(/@@LABEL@@/g, xx(label)).replace(/@@PLAIN@@/g, xa(label))
    .replace(/@@FONT@@/g, xx(font)).replace(/@@SIZE@@/g, n(Number(p.fontSize) || 16)).replace(/@@BOLD@@/g, bold ? 'True' : 'False').replace(/@@COLOR@@/g, color);
}

// ---------- groups ----------
// A Midline group is written as Storyline's own group: a <group> element
// naming its children's g in <childLst>, followed by the children, whose
// zOrder starts again at 0 inside the group (Storyline made, Arcade quiz
// template v28). Only groups whose objects are each written as one plain
// shape are held this way; any other group is written as its objects.
const GROUP_LEAF = new Set(['text', 'image', 'shape', 'button', 'hotspot']);
const GROUP_BG = `<bG><noLine /><lineStyle w="8" scale="1" cap="def" join="def" dash="cstm" cmpnd="cstm"><arrow scale="1"><begin type="def" sz="def" /><end type="def" sz="def" /></arrow></lineStyle>${GRAD_NONE}<shdw sz="-3.4028235E+38" blur="-3.4028235E+38" angle="-3.4028235E+38" dist="-3.4028235E+38"><preset val="cstm" mode="cstm" /><clr /></shdw></bG>`;
function groupOk(b: Block): boolean {
  if (b.type !== 'group') return false;
  const p = b.props as GroupProps;
  // A group may move along a path (Storyline's path names the group), but a
  // group inside it may not: only top-level groups get a path written.
  const split = splitAnimations(b.timing);
  if (split.scriptIn.length || split.scriptOut.length) return false;
  const kids = p.blocks ?? [];
  const leafOk = (c: Block): boolean => c.type === 'group' ? groupOk(c) && !c.motion && !(c.props as GroupProps).scroll : GROUP_LEAF.has(c.type) && !c.motion;
  // A scrolling panel is written as Storyline's own, which may hold one
  // object, but not inside another group or panel, and not moving.
  if (p.scroll) return !b.motion && kids.length >= 1 && kids.every(leafOk);
  return kids.length >= 2 && kids.every(leafOk);
}
interface GroupPlan { flat: Block[]; starts: Map<string, { block: Block; kids: string[] }[]>; ends: Map<string, number> }
// The layer's blocks in writing order (as flatBlocks), with where each held
// group opens and closes. A held group keeps its own entrance and exit: its
// children take its times but not its effects.
function planGroups(blocks: Block[]): GroupPlan {
  const plan: GroupPlan = { flat: [], starts: new Map(), ends: new Map() };
  const walk = (list: Block[], dx: number, dy: number, inherit: { timing?: BlockTiming; motion?: Block['motion'] }) => {
    for (const raw of list) {
      const b: Block = { ...raw, x: raw.x + dx, y: raw.y + dy, timing: raw.timing ?? inherit.timing, ...(raw.motion ?? inherit.motion ? { motion: raw.motion ?? inherit.motion } : {}) };
      if (b.type === 'cursor') { plan.flat.push(cursorAsPicture(b)); continue; }
      if (b.type !== 'group') { plan.flat.push(b); continue; }
      const kids = (b.props as GroupProps).blocks ?? [];
      if (!groupOk(raw)) { walk(kids, b.x, b.y, { timing: b.timing, motion: b.motion }); continue; }
      const before = plan.flat.length;
      const t = b.timing ? { start: b.timing.start, ...(b.timing.end !== undefined ? { end: b.timing.end } : {}) } : undefined;
      walk(kids, b.x, b.y, { timing: t });
      const first = plan.flat[before], last = plan.flat[plan.flat.length - 1];
      if (!first || !last) continue;
      plan.starts.set(first.id, [...(plan.starts.get(first.id) ?? []), { block: b, kids: kids.map((k) => k.id) }]);
      plan.ends.set(last.id, (plan.ends.get(last.id) ?? 0) + 1);
    }
  };
  walk(blocks, 0, 0, {});
  return plan;
}
// The blocks a motion path can belong to: the layer's written objects, plus
// each group kept as a Storyline group (its objects do not inherit its path).
function movers(blocks: Block[]): Block[] {
  const plan = planGroups(blocks);
  return [...plan.flat, ...[...plan.starts.values()].flat().map((s) => s.block)];
}
function groupXml(ctx: Ctx, b: Block, z: number, totalMs: number, trigs: string, kids: string[]): string {
  const g = ctx.blockG.get(b.id)!;
  const acc = accessibilityFor(b);
  const alt = b.accLabel?.trim();
  const gp = b.props as GroupProps;
  if (gp.scroll) {
    // Storyline's scrolling panel (Insert > Scrolling Panel), copied from one
    // Storyline made: its box is the window, its objects follow it, each
    // naming it as parentG.
    const fill = gp.panelFill ? `<solidFill><clr><srgbClr val="${hex6(gp.panelFill, 'FFFFFF')}" /></clr></solidFill>` : '';
    const line = gp.panelBorder ? `<solidLine><clr><srgbClr val="${hex6(gp.panelBorder, '000000')}" /></clr></solidLine>` : '';
    return `<dragDropPnl ${head(b, g, z, '106887', 'Scrolling Panel')} autoFit="def" shdw="none" wrap="none" scrollOverflow="none" rtl="false" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" ansG="${guid()}" canDel="true" canCopy="true" hScroll="false" allowDrop="true">${tmCtx('txtTmCtx', b, totalMs)}<childLst>${kids.map((k) => `<g>${ctx.blockG.get(k)}</g>`).join('')}</childLst>${trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />'}<stateLst /><bG>${fill}${line}</bG>${locXml(ctx, b)}${animXml(splitAnimations(b.timing).native)}${hLink}${propBag()}${alt ? `<alt>${xa(alt)}</alt>` : ''}${DIAL}<langText /><langAltText /><textMargin l="-1" t="-1" r="-1" b="-1" /><bounds l="0" t="0" r="0" b="0" /><resize fontNm="" fontSz="0" /><margins l="0" t="0" r="0" b="0" /><parLst /><plain></plain><localizedPlainText /><autoScrollMrgn w="0" h="10" /><autoScrollPos x="0" y="0" /></dragDropPnl>`
      .replace(' acc="true"', b.aria === 'exclude' || (acc.hidden && !alt) ? ' acc="false"' : ' acc="true"');
  }
  return `<group ${head(b, g, z, '107015', 'Group')}>${tmCtx('tmCtx', b, totalMs)}<childLst>${kids.map((k) => `<g>${ctx.blockG.get(k)}</g>`).join('')}</childLst>${trigs ? `<trigLst>${trigs}</trigLst>` : '<trigLst />'}<stateLst />${GROUP_BG}${locXml(ctx, b)}${animXml(splitAnimations(b.timing).native)}${hLink}${propBag()}${alt ? `<alt>${xa(alt)}</alt>` : ''}${DIAL}<langText /><langAltText /></group>`
    .replace(' acc="true"', b.aria === 'exclude' || (acc.hidden && !alt) ? ' acc="false"' : ' acc="true"');
}

async function shapeList(ctx: Ctx, layer: Layer, totalMs: number, blockTrigs: Map<string, string>, asQuestion?: { firstLayerId: number; slideG: string; slide?: Slide }, backdrop?: SlideBackground): Promise<string> {
  let out = '';
  const plan = planGroups(layer.blocks);
  const all = plan.flat.filter((b) => !(b.type === 'audio'));
  const hasCursor = (list: Block[]): boolean => list.some((b) => b.type === 'cursor' || (b.type === 'group' && hasCursor((b.props as { blocks?: Block[] }).blocks ?? [])));
  if (hasCursor(layer.blocks)) warn(ctx, 'mouse pointers were saved as a picture on a straight motion path; the curve, the click ring and the click sound are left out');
  // A scrolling panel that can't be Storyline's own (it holds a group, a
  // question or another panel, or moves) is written as its items at full length.
  for (const b of layer.blocks) {
    if (b.type === 'group' && (b.props as GroupProps).scroll && !groupOk(b)) warn(ctx, `"${b.name ?? 'Scrolling panel'}" is saved as its items at full length; select them in Storyline and use Insert > Scrolling Panel to scroll them again`);
  }
  const empty = (b: Block) => b.type === 'image' && !!(b.props as ImageProps).placeholder && !(b.props as ImageProps).src;
  const blocks = all.filter((b) => !empty(b));
  if (blocks.length < all.length) warn(ctx, 'a picture spot with no picture in it was left out');
  let z = 0;
  if (backdrop) {
    const src = await backgroundPng(resolveThemeRefs(backdrop, ctx.project.theme), ctx.w, ctx.h);
    if (src) {
      const b = { id: `bg-${guid()}`, type: 'image', name: 'Background', x: 0, y: 0, w: ctx.w, h: ctx.h, props: { src, alt: '' }, aria: 'exclude' } as unknown as Block;
      ctx.blockG.set(b.id, guid());
      out += await shapeXml(ctx, b, z++, totalMs, '');
    } else warn(ctx, 'a slide background picture could not be read and was left out');
  }
  const stack: { z: number; group: Block }[] = [];
  const one = async (b: Block): Promise<void> => {
    if (QUESTION_TYPES.has(b.type) && asQuestion && !ctx.question) {
      const q = questionXml(ctx, b, z, totalMs, asQuestion.firstLayerId + ctx.addedLayers);
      out += q.shapes; z += q.count;
      ctx.question = { layers: q.layers };
      if (!(b.props as { survey?: boolean }).survey) ctx.questionCount++;
      ctx.questionSlides.push(asQuestion.slideG);
      ctx.addedLayers += q.added;
      return;
    }
    if (QUESTION_TYPES.has(b.type) && asQuestion) warn(ctx, 'Storyline allows one question per slide; a second quiz block on a slide was left as an outlined box');
    if (b.type === 'results' && asQuestion && !ctx.isResultSlide && !ctx.question) {
      const r = resultsXml(ctx, b, z, totalMs, asQuestion.firstLayerId + ctx.addedLayers, asQuestion.slideG, asQuestion.slide);
      out += r.shapes; z += r.count;
      ctx.extraLayers += r.layers;
      ctx.addedLayers += r.added;
      return;
    }
    const vid = ctx.blockVideo.get(b.id);
    if (vid) { out += videoXml(ctx, b, vid, z++, blockTrigs.get(b.id) ?? ''); return; }
    const webVid = ctx.webVideos.get(b.id);
    if (webVid) { out += webVideoXml(ctx, b, webVid, z++, totalMs, blockTrigs.get(b.id) ?? ''); return; }
    if (b.type === 'model3d') {
      const wx = await webObjectXml(ctx, b, z, totalMs);
      if (wx) { out += wx; z++; warn(ctx, '3D models were saved as web objects (the model, its hotspots and the 3D engine): they run in the published course, not in Storyline\'s slide preview'); return; }
    }
    if (b.type === 'panorama') {
      const wx = await webObjectXml(ctx, b, z, totalMs);
      if (wx) { out += wx; z++; warn(ctx, PANORAMA_AS_WEB); return; }
    }
    if (b.type === 'button' && (b.props as ButtonProps).control) {
      out += controlXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? '');
      return;
    }
    if (b.type === 'slider' && (b.props as SliderProps).kind === 'dial' && ((b.props as SliderProps).knobImage || (b.props as SliderProps).knobShape)) {
      const px = await pictureDialXml(ctx, b, z, totalMs, blockTrigs.get(b.id) ?? '');
      if (px) { out += px; z++; return; }
    }
    if (b.type === 'slider' && (b.props as SliderProps).kind === 'dial') {
      out += dialXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? '');
      return;
    }
    if (b.type === 'slider' && (b.props as SliderProps).kind !== 'dial') {
      out += await sliderXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? '');
      return;
    }
    if (b.type === 'code' || b.type === 'timer') {
      const wx = await webObjectXml(ctx, b, z, totalMs);
      // A web page or web folder is already a Storyline web object, so only
      // Midline's own code and timer blocks need saying.
      const isWeb = b.type === 'code' && !!(b.props as { web?: unknown }).web;
      if (wx) { out += wx; z++; if (!isWeb) warn(ctx, 'code and timer blocks were saved as web objects: they run when the course is published, not in Storyline\'s slide preview'); return; }
    }
    if (b.type === 'checklist') {
      const c = checklistXml(ctx, b, z, totalMs);
      out += c.shapes; z += c.count;
      return;
    }
    if (b.type === 'zoomRegion') {
      warn(ctx, 'zoom regions were left out: Storyline\'s XML for them is not known yet');
      return;
    }
    if (b.type === 'likert') {
      if (likertAsQuestion(ctx, b, asQuestion?.slide)) {
        const lk = likertXml(ctx, b, z, totalMs, asQuestion!.firstLayerId + ctx.addedLayers);
        out += lk.shapes; z += lk.count;
        ctx.question = { layers: lk.layers };
        ctx.addedLayers += lk.added;
        ctx.questionSlides.push(asQuestion!.slideG);
        return;
      }
      // Without a question object to hold it, it goes in as a table that looks
      // the part: the statements down, the scale across.
      const { question, statements, scale } = b.props as unknown as LikertProps;
      const row = (first: string, rest: string[]) => [{ text: first }, ...rest.map((text) => ({ text, align: 'center' as const }))];
      const props = { ...defaultProps('table'), rows: [row(question, scale), ...statements.map((st) => row(st.text, scale.map(() => '\u25CB')))], cols: [Math.max(2, scale.length * 0.7), ...scale.map(() => 1)], fontSize: 14, cellPad: 6 };
      warn(ctx, 'a Likert survey was saved as a table that shows its words but can\'t be answered: Storyline allows one question per slide and a scale of 2 to 10 points');
      const grid = nativeTableXml(ctx, { ...b, type: 'table', props } as unknown as Block, z, totalMs);
      out += grid.shapes; z += grid.count;
      return;
    }
    if (b.type === 'table') {
      const tb = nativeTableXml(ctx, b, z, totalMs);
      out += tb.shapes; z += tb.count;
      return;
    }
    if (b.type === 'marker') { out += await markerXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? ''); return; }
    if (b.type === 'labeledGraphic' && asQuestion) {
      const lgx = await labeledGraphicXml(ctx, b, z, totalMs, asQuestion.firstLayerId + ctx.addedLayers);
      out += lgx.shapes; z += lgx.count;
      ctx.extraLayers += lgx.layers;
      ctx.addedLayers += lgx.added;
      return;
    }
    if (b.type === 'textEntry') {
      // Bound to the block's own text variable when the project has it.
      const tp0 = b.props as unknown as { variableId?: string; numeric?: boolean };
      // Storyline's numeric entry is the same field with numeric="true", on a
      // number variable that starts blank (val="", defaultEmptyIfZero), as in
      // a Storyline-made numeric question (Dec 2026).
      const own = tp0.variableId ? ctx.project.variables.find((v) => v.id === tp0.variableId) : ctx.project.variables.find((v) => v.name === textEntryVariableName(b.id));
      let varG = own ? ctx.varG.get(own.id) : undefined;
      if (tp0.numeric && own && own.type !== 'number') varG = undefined;
      if (!varG) { varG = guid(); ctx.extraVars.push({ g: varG, name: `${tp0.numeric ? 'NumericEntry' : 'TextEntry'}${ctx.extraVars.length + 1}`, ...(tp0.numeric ? { dataType: 'num' as const, val: '', emptyIfZero: true } : {}) }); }
      else if (tp0.numeric && own) ctx.numericVarIds.add(own.id);
      const tp = b.props as unknown as { placeholder?: string; fontSize?: number; multiline?: boolean; fill?: string; textColor?: string; fontFamily?: string; borderColor?: string; inset?: { top: number; right: number; bottom: number; left: number } };
      const kk = scaleOf(ctx);
      // An imported field keeps its own colours, font and margins.
      const noLine = tp.borderColor === 'transparent';
      out += timed(entryFieldXml(ctx, {
        trigs: blockTrigs.get(b.id) ?? '', g: ctx.blockG.get(b.id)!, varG, name: b.name || 'Text entry', z: z++, x: b.x, y: b.y, w: b.w, h: b.h, totalMs, placeholder: tp.placeholder || 'Type here', size: Number(tp.fontSize) || 18,
        padX: tp.inset ? tp.inset.left : 12 * kk, padY: tp.inset ? tp.inset.top : 8 * kk, numeric: !!tp0.numeric, ...(tp.inset ? { padR: tp.inset.right, padB: tp.inset.bottom } : {}), lineW: noLine ? 0 : Math.max(1, Math.round(1.5 * kk)), multi: !!tp.multiline,
        ...(tp.fill ? { fill: tp.fill === 'transparent' ? null : hex6(tp.fill, 'FFFFFF') } : {}),
        ...(tp.borderColor ? { line: noLine ? null : hex6(tp.borderColor, 'A9B5AC') } : {}),
        ...(tp.textColor ? { color: hex6(tp.textColor, '5B6660') } : {}),
        ...(tp.fontFamily ? { font: tp.fontFamily.split(',')[0].replace(/["']/g, '').trim() } : {})
      }), b, totalMs);
      return;
    }
    if (b.type === 'flashcards') {
      const f = flashcardsXml(ctx, b, z, totalMs);
      out += f.shapes; z += f.count;
      return;
    }
    if (b.type === 'scenario' && asQuestion) {
      const sc = scenarioXml(ctx, b, totalMs, asQuestion.firstLayerId + ctx.addedLayers);
      ctx.extraLayers += sc.layers;
      ctx.addedLayers += sc.count;
      if (sc.onStart) ctx.showOnStart.push(sc.onStart);
      return;
    }
    if (b.type === 'tabs' && asQuestion) {
      const t = tabsXml(ctx, b, z, totalMs, asQuestion.firstLayerId + ctx.addedLayers);
      out += t.shapes; z += t.count;
      ctx.extraLayers += t.layers;
      ctx.addedLayers += ((b.props as unknown as { panels?: unknown[] }).panels ?? []).length;
      if (t.onStart) ctx.showOnStart.push(t.onStart);
      return;
    }
    // An area of the slide's hotspot question: Storyline writes it twice with
    // the same g, here (where it is drawn and clicked) and inside the question
    // object, both with its right / wrong mark (Arcade quiz template, Storyline
    // made; the copies differ only in zOrder).
    const hq = asQuestion?.slide && ctx.slideIntrG.has(asQuestion.slide.id) ? questionOf(asQuestion.slide) : null;
    const area = hq?.kind === 'hotspot' ? hq.choices.find((c) => c.blockId === b.id) : undefined;
    if (area) {
      const xml = await shapeXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? '');
      const at = xml.lastIndexOf('<dialData');
      const marked = xml.slice(0, at) + `<scoreData correct="${!!area.correct}" pts="0" feedBkG="${ZERO}" showFeedBk="false" shuffle="true" />` + xml.slice(at);
      ctx.hotspotAreas.set(b.id, marked);
      out += marked;
      return;
    }
    const own = await shapeXml(ctx, b, z++, totalMs, blockTrigs.get(b.id) ?? '');
    const host = stack[stack.length - 1]?.group;
    out += host && (host.props as GroupProps).scroll ? own.replace(/ acc="(true|false)"/, ` acc="$1" parentG="${ctx.blockG.get(host.id)}"`) : own;
    const pathG = ctx.pathG.get(b.id);
    if (pathG) out += linePathXml(ctx, b, pathG, z++, totalMs);
    };
  const marked = (id: string, xml: string) => (ctx.keep && xml ? `<!--mt:${id}-->${xml}<!--/mt-->` : xml);
  for (const b of blocks) {
    for (const gi of plan.starts.get(b.id) ?? []) {
      out += marked(gi.block.id, groupXml(ctx, gi.block, z, totalMs, blockTrigs.get(gi.block.id) ?? '', gi.kids));
      ctx.shapeGs?.set(gi.block.id, [ctx.blockG.get(gi.block.id)!]);
      stack.push({ z: z + 1, group: gi.block }); z = 0;
    }
    const before = out;
    out = '';
    await one(withRoom(ctx, b, stack[stack.length - 1]?.group));
    ctx.shapeGs?.set(b.id, readSpans(out).kids.map((s) => attrOf(out, s, 'g') ?? ''));
    out = before + marked(b.id, heard(b, out));
    for (let k = plan.ends.get(b.id) ?? 0; k > 0; k--) {
      const top = stack.pop();
      if (!top) continue;
      z = top.z;
      // A group's motion path follows the group and its objects, at the
      // group's own level (Storyline's paths name the group by shapeG).
      const pathG = ctx.pathG.get(top.group.id);
      if (pathG) out += linePathXml(ctx, top.group, pathG, z++, totalMs);
    }
  }
  // The slide's own freeform question: its question object goes on top of
  // the shapes it names.
  if (asQuestion?.slide && !ctx.question && ctx.slideIntrG.has(asQuestion.slide.id)) {
    const sq = slideQuestionXml(ctx, asQuestion.slide, z++, totalMs, asQuestion.firstLayerId + ctx.addedLayers);
    out += sq.shapes;
    ctx.question = { layers: sq.layers };
    ctx.questionCount++;
    ctx.questionSlides.push(asQuestion.slideG);
    ctx.addedLayers += sq.added;
  }
  // Sounds go last, each at its block's start time.
  for (const b of flatBlocks(layer.blocks)) {
    const a = ctx.blockAudio.get(b.id);
    if (!a) continue;
    const sound = soundXml(ctx, a, z++, Math.max(0, Math.round((b.timing?.start ?? 0) * 1000)), b.type === 'audio' ? ctx.blockG.get(b.id) : undefined, b.type === 'audio' ? blockTrigs.get(b.id) ?? '' : '');
    out += b.type === 'audio' ? marked(b.id, sound) : sound;
  }
  return out ? `<shapeLst>${out}</shapeLst>` : '<shapeLst />';
}

async function slideXml(ctx: Ctx, slide: Slide, layoutG: string): Promise<string> {
  const g = ctx.slideG.get(slide.id)!;
  ctx.onResultSlide = flatBlocks(slide.layers[0]?.blocks ?? []).some((b) => b.type === 'results');
  if (ctx.hasResults) {
    const graded = ctx.project.slides.filter(slideHasQuestion).length;
    scoreRefs = {
      Score: ctx.onResultSlide ? '%Quiz1.ScorePercent%' : '%Score%', ScorePercent: ctx.onResultSlide ? '%Quiz1.ScorePercent%' : '%Score%',
      PassPercent: '%Quiz1.PassPercent%', ScorePoints: '%Quiz1.ScorePoints%', PassPoints: '%Quiz1.PassPoints%', MaxPoints: String(graded * 10)
    };
  } else scoreRefs = {};
  ctx.blockAudio = new Map(); ctx.blockVideo = new Map();
  const autoLayerMoves = new Map<string, string>();
  const audioEnd = await prepareAudio(ctx, slide.layers[0], slide.timeline?.captionsVtt ?? null);
  const totalMs = Math.max(5000, Math.round((slide.timeline?.duration ?? 5) * 1000), audioEnd);
  // Cue points become timeline markers, numbered from 1; a trigger names its
  // marker by that number and repeats the time.
  ctx.cueNum = new Map(); ctx.pathG = new Map(); ctx.emphG = new Map();
  const markers: { id: number; ms: number; name: string }[] = [];
  const marker = (ms: number, name: string) => { const mk = { id: markers.length + 1, ms, name }; markers.push(mk); return mk; };
  let autoMoves = '';
  for (const c of slide.timeline?.cues ?? []) ctx.cueNum.set(c.id, marker(Math.max(0, Math.round(c.time * 1000)), c.name || `Cue Point ${markers.length + 1}`));
  // Motion: a straight path is an object next to its shape. One that runs on
  // the clock (not on a trigger) gets a trigger at its start time.
  const autoBlockMoves = new Map<string, string>();
  // Camera moves on a 3D model's timeline (base layer only): a "when the
  // timeline reaches" trigger writes move:<ms>:<name> to the model's command
  // variable, which its web object runs, turning over the move's own length.
  // Storyline keeps the web object loaded through Replay, so a "timeline
  // starts" trigger puts the camera back first (left out when a move starts
  // at 0, which sets the view itself).
  // On a layer, the triggers sit on the layer and use its own timeline (a
  // plain time, no cue point), so the moves play when the layer shows.
  slide.layers.forEach((layer, li) => {
    const owner = li === 0 ? g : ctx.layerG.get(layer.id);
    if (!owner) return;
    let trigs = '';
    for (const b of flatBlocks(layer.blocks)) {
      if (b.type !== 'model3d' || !ctx.blockG.get(b.id)) continue;
      const mp = b.props as Model3dProps;
      if (!mp.cameraMoves?.length) continue;
      const cmdG = ensureVar(ctx, model3dCmdVariableName(b.id), 'text', '');
      const label = b.name?.trim() || '3D model';
      if (!mp.cameraMoves.some((mv) => Math.round(mv.at * 1000) <= 0)) {
        trigs += trigXml(owner, { name: `Put the camera on ${label} back to the start view`, event: 'OnStart', action: 'adjustVar', sub: 'spec', other: `varG="${cmdG}" op="ass" varVal1="reset" useVar="false" dblVal="0" boolVal="True"` });
      }
      for (const mv of [...mp.cameraMoves].sort((x, y) => x.at - y.at)) {
        const view = mp.views.find((v) => v.id === mv.viewId);
        const at = Math.max(0, Math.round(mv.at * 1000));
        const other = `varG="${cmdG}" op="ass" varVal1="${xa(view ? `move:${Math.max(0, Math.round((mv.duration ?? 0.8) * 1000))}:${view.name}` : 'reset')}" useVar="false" dblVal="0" boolVal="True"`;
        const name = `Turn ${label} to ${view?.name ?? 'the start view'}`;
        if (li === 0) {
          const mk = markers.find((k) => k.ms === at) ?? marker(at, `Camera ${n(at / 1000)} s`);
          trigs += trigXml(owner, { name, event: 'OnTimelineEvent', action: 'adjustVar', sub: 'spec', other, time: mk.ms / 1000, cue: String(mk.id) });
        } else {
          trigs += trigXml(owner, { name, event: at > 0 ? 'OnTimelineEvent' : 'OnStart', action: 'adjustVar', sub: 'spec', other, time: at / 1000 });
        }
      }
    }
    if (li === 0) autoMoves += trigs;
    else if (trigs) autoLayerMoves.set(layer.id, (autoLayerMoves.get(layer.id) ?? '') + trigs);
  });
  const PATH_OK = new Set(['text', 'image', 'shape', 'button', 'statement', 'varDisplay', 'progress', 'hotspot', 'group']);
  slide.layers.forEach((layer, li) => {
    for (const b of movers(layer.blocks)) {
      if (!b.motion) continue;
      if (!PATH_OK.has(b.type) || ctx.blockVideo.has(b.id)) { warn(ctx, 'a motion path on a video, or on a block Storyline cannot move this way, was left out'); continue; }
      ctx.pathG.set(b.id, ctx.keep?.paths.get(b.id) ?? guid());
      const move = `moveG="${ctx.blockG.get(b.id)}" motionPathG="${ctx.pathG.get(b.id)}" `;
      // A looping path: Storyline plays it again each time it ends, by a Move
      // trigger on the object "when the animation completes" that names the
      // path as the animation it waits for (as Storyline's own files do).
      if (b.motion.loop) autoBlockMoves.set(b.id, (autoBlockMoves.get(b.id) ?? '') + trigXml(ctx.blockG.get(b.id)!, { name: `Loop ${b.name?.trim() || 'object'}`, event: 'OnAnimationComplete', action: 'Move', sub: 'next', move: `${move}animationG="${ctx.pathG.get(b.id)}" `, cue: '0' }));
      if (b.motion.trigger) continue;
      // The motion's start is already slide time, not time after the block appears.
      const at = Math.round((b.motion.start ?? 0) * 1000);
      const owner = li === 0 ? g : ctx.layerG.get(layer.id)!;
      if (li > 0 || at <= 0) {
        if (li > 0 && at > 0) warn(ctx, 'a timed motion path on a layer starts when the layer shows');
        const x = trigXml(owner, { name: `Move ${b.name?.trim() || 'object'}`, event: 'OnStart', action: 'Move', sub: 'next', move });
        if (li === 0) autoBlockMoves.set(b.id, (autoBlockMoves.get(b.id) ?? '') + trigXml(ctx.blockG.get(b.id)!, { name: `Move ${b.name?.trim() || 'object'}`, event: 'OnStart', action: 'Move', sub: 'next', move })); else autoLayerMoves.set(layer.id, (autoLayerMoves.get(layer.id) ?? '') + x);
      } else {
        const mk = markers.find((k) => k.ms === at) ?? marker(at, `Move ${n(at / 1000)} s`);
        autoMoves += trigXml(owner, { name: `Move ${b.name?.trim() || 'object'}`, event: 'OnTimelineEvent', action: 'Move', sub: 'next', move, time: mk.ms / 1000, cue: String(mk.id) });
      }
    }
  });
  const EMPH_OK = new Set(['text', 'image', 'shape', 'button', 'statement', 'varDisplay', 'progress']);
  const leaf = new Map(slide.layers.flatMap((l) => flatBlocks(l.blocks)).map((b) => [b.id, b] as const));
  for (const t of slide.triggers) for (const a of t.actions) {
    if (a.type !== 'pulseBlock') continue;
    const id = a.blockId === 'self' ? t.sourceBlockId ?? '' : a.blockId;
    for (const k of ctx.groupKids.get(id) ?? [id]) {
      const b = leaf.get(k);
      if (b && EMPH_OK.has(b.type) && !(b.type === 'shape' && (b.props as { isLine?: boolean }).isLine) && !ctx.emphG.has(k)) ctx.emphG.set(k, guid());
    }
  }
  const markersXml = markers.length ? `<markers nextId="${markers.length}">${markers.map((k) => `<marker ${gv()} t="${k.ms}" id="${k.id}" name="${xa(k.name)}" />`).join('')}</markers>` : '<markers nextId="0" />';
  const sorted = sortTriggers(ctx, slide);
  const { layerTrigs, blockTrigs, customNext, customBack } = sorted;
  autoBlockMoves.forEach((x, id) => blockTrigs.set(id, (blockTrigs.get(id) ?? '') + x));
  let slideTrigs = sorted.slideTrigs + autoMoves;
  autoLayerMoves.forEach((x, id) => layerTrigs.set(id, (layerTrigs.get(id) ?? '') + x));
  ctx.question = null; ctx.extraLayers = ''; ctx.addedLayers = 0; ctx.showOnStart = []; ctx.resultTrigs = ''; ctx.isResultSlide = false; ctx.bridgeVars = new Set();
  ctx.shapeGs = slide.focusOrder?.length ? new Map() : undefined;
  const base = await shapeList(ctx, slide.layers[0], totalMs, blockTrigs, { firstLayerId: slide.layers.length, slideG: g, slide }, slide.background);
  const inside = (bs: Block[]): string[] => bs.flatMap((b) => [...(ctx.shapeGs?.get(b.id) ?? []), ...(b.type === 'group' ? inside((b.props as { blocks?: Block[] }).blocks ?? []) : [])]);
  const question = ctx.question as { layers: string } | null;
  if (slide.question && !ctx.slideIntrG.has(slide.id)) {
    warn(ctx, slide.question.kind === 'shortcutKey' || slide.question.kind === 'hotspot'
      ? (slide.question.kind === 'hotspot'
        ? `slide "${slide.name}": the hotspot question was not saved as a question: Storyline keeps its areas inside the question, so every answer must be a hotspot on the base layer`
        : `slide "${slide.name}": the shortcut key question was not saved (no confirmed Storyline form); use Convert to Freeform there`)
      : `slide "${slide.name}": its question was not saved (a quiz block already takes the slide's one question, or the question has no answers)`);
  }
  // The player's Submit grades the slide's own question, unless the author
  // gave the slide its own Submit button.
  const playerSubmit = Boolean(question) && ctx.slideIntrG.has(slide.id) && questionWantsSubmit(slide) && slide.nav?.submit !== 'hide';
  const submitTrig = playerSubmit ? trigXml(g, { name: 'SubmitInteraction', group: 'next', event: 'OnClick', action: 'submitInteraction', submitG: ctx.slideIntrG.get(slide.id)!, cue: '0', frameAction: PLAYER_BUTTON_G.submit }) : '';
  let layers = '';
  for (const [i, layer] of slide.layers.slice(1).entries()) {
    const lg = ctx.layerG.get(layer.id)!;
    // Storyline has both settings; where its file keeps them isn't confirmed yet.
    if (layer.hideBase) warn(ctx, `layer "${layer.name}": "hide base objects" was not saved; set it in Storyline's layer properties`);
    const camEnd = Math.max(0, ...flatBlocks(layer.blocks).flatMap((b) => b.type === 'model3d' ? ((b.props as Model3dProps).cameraMoves ?? []).map((mv) => Math.round((mv.at + (mv.duration ?? 0.8)) * 1000) + 500) : []));
    const lMs = Math.max(5000, Math.round((layer.timeline?.duration ?? 5) * 1000), await prepareAudio(ctx, layer, null), camEnd);
    const shapes = await shapeList(ctx, layer, lMs, blockTrigs);
    const lt = layerTrigs.get(layer.id);
    // A layer the slide's question names as feedback is written the way
    // Storyline writes its own feedback layers; the Correct one adds to
    // the score, as a quiz block's does.
    const fbQ = ctx.slideIntrG.has(slide.id) && question ? questionOf(slide) : undefined;
    const fbName = !fbQ ? '' : fbQ.correctLayerId === layer.id ? 'Correct' : fbQ.incorrectLayerId === layer.id ? 'Incorrect' : fbQ.tryAgainLayerId === layer.id ? 'Try Again' : '';
    const fbTag = fbName ? 'feedBackLayer' : 'sldLayer';
    const fbAttrs = fbName ? ` seekInheritable="n" choiceG="${ZERO}" defaultName="${fbName}"` : '';
    const fbTrig = fbName === 'Correct' ? trigXml(lg, { event: 'OnStart', action: 'adjustVar', sub: 'next', other: `varG="${ctx.scoreG}" op="add" varVal1="" useVar="false" dblVal="@@SCORE_STEP_OWN@@" boolVal="True"` }) : '';
    layers += `<${fbTag} g="${lg}" verG="${guid()}" timeManagerVisibilityLocked="false" typeName="" id="${i + 1}" state="0" showMasterSp="false" name="${xa(layer.name)}" role="" resetMode="${layer.revisit === 'resume' ? 'n' : 'y'}" layoutG="${LAYER_LAYOUT_G}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" modal="${layer.modal || layer.blockBase ? 'true' : 'false'}" pause="${layer.pauseBase ? 'true' : 'false'}" stop="true" hideEnd="false" top="${layer.hideOthers ? 'true' : 'false'}" seek="${layer.allowSeek === false ? 'n' : layer.allowSeek ? 'y' : 'auto'}" presentAs="Layer" labeledBy="${ZERO}" describedBy="${ZERO}"${fbAttrs}><tmProps ${gv()} cur="0" min="${lMs}" visible="false" hideAll="false"><markers nextId="0" /></tmProps><tmCtxLst version="1"><tmCtx ${gv()} start="0" dur="0" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="false" assetStart="0" name="" /></tmCtxLst><sz w="0" h="0" /><bg>${SLIDE_BG}</bg>${shapes}${lt || fbTrig ? `<trigLst>${lt ?? ''}${fbTrig}</trigLst>` : '<trigLst />'}<localizedName />${transXml(ctx, layer.transition, layer.transitionSeconds ?? LAYER_SECONDS)}<thumbProv g="${guid()}" sz="30" /></${fbTag}>`;
  }
  if (ctx.bridgeVars.size) slideTrigs += trigXml(g, { name: 'Connect web objects to variables', event: 'OnStart', action: 'executeJavaScript', js: bridgeScript([...ctx.bridgeVars]) });
  // A layer the order says nothing about has none of its own.
  const tabOrder = ctx.shapeGs && slide.layers.filter((l, i) => i === 0 || l.blocks.some((b) => slide.focusOrder!.includes(b.id))).flatMap((l) => inside(focusSorted(l.blocks, slide.focusOrder)));
  ctx.shapeGs = undefined;
  const bg = SLIDE_BG;
  const kind = slide.transition ?? ctx.project.slideTransition;
  const trans = transXml(ctx, kind, (slide.transition && slide.transitionSeconds) ?? transitionPace(kind ?? 'none'));
  const nav = `${submitTrig}${customNext ? '' : defaultNext(g)}${customBack ? '' : defaultPrev(g)}`;
  // Per-slide player features. The seekbar shows unless the slide hides it;
  // Storyline's read-only value isn't confirmed yet, so it goes out as shown.
  const gesture = slide.nav?.gestures === false ? 'false' : 'true';
  const seekOut = slide.nav?.seek === 'hide' ? 'false' : 'true';
  const xml = `<?xml version="1.0" encoding="utf-8" standalone="yes"?><sld g="${g}" verG="${guid()}" timeManagerVisibilityLocked="true" typeName="" id="0" state="0" showMasterSp="false" name="${xa(slide.name)}" role="" resetMode="${slide.revisit === 'auto' ? 'auto' : slide.revisit === 'resume' ? 'n' : 'y'}" layoutG="${question ? QUESTION_LAYOUT_G : layoutG}" stateG="${ZERO}" showPlay="false" clrScheme="def" isDrawingThemeUpgraded="true" assetG="${ZERO}" backVis="trans" layoutType="${question ? 'Quiz Questions' : ctx.isResultSlide ? 'Quiz Review' : 'Content'}" hideToc="${slide.lightbox ? 'true' : 'false'}" advMode="${slide.timeline?.autoAdvance ? 'auto' : 'user'}" linkType="none" showInReview="true" includeInSlideCounts="true" zoomTransDur="1000" useNextTrans="true"><tmProps ${gv()} cur="0" min="${totalMs}" visible="true" hideAll="false">${markersXml}</tmProps><tmCtxLst version="1"><tmCtx ${gv()} start="0" dur="0" min="250" max="0" hasMax="false" alwysShw="false" untilEnd="false" assetStart="0" name="" /></tmCtxLst><sz w="0" h="0" /><bg>${bg}</bg>${base}<trigLst>${nav}${slideTrigs}${ctx.resultTrigs}${ctx.showOnStart.map((lg) => trigXml(g, { event: 'OnStart', action: 'showSubSlide', sub: 'spec', layer: `showG="${lg}" ` })).join('')}</trigLst><localizedName />${trans}${noteXml(slide.notes)}<navData prev="${slide.nav?.back === 'hide' ? 'false' : 'true'}" prevGesture="${gesture}" next="${slide.nav?.next === 'hide' ? 'false' : 'true'}" nextGesture="${gesture}" submit="${playerSubmit ? 'true' : 'false'}" default="true" menu="${slide.nav?.menu === false ? 'false' : 'true'}" res="true" glos="false" notes="${ctx.project.player?.notes && slide.nav?.notes !== false ? 'true' : 'false'}" seek="${seekOut}" replay="false" play="true" search="false" ltBxClse="true" />${layers || question || ctx.extraLayers ? `<sldLayerLst nextIdx="0">${layers}${ctx.extraLayers}${question?.layers ?? ''}</sldLayerLst>` : ''}<thumb g="${guid()}" sz="300" /><localizedNote /><panTime ${gv()} timeManagerVisibilityLocked="false" typeName="" hide="false" lock="false"><tmProps ${gv()} cur="0" min="5000" visible="true" hideAll="false" /><tmCtxLst version="0" /></panTime><panRect g="${guid()}"><rect l="0" t="0" r="0" b="0" /></panRect></sld>`;
  return tabOrder ? writeTabOrder(xml, tabOrder, partId) ?? xml : xml;
}

const BOM = '\uFEFF';
const relsXml = (items: { type: string; target: string; id: string }[]) =>
  `${BOM}<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map((r) => `<Relationship Type="${r.type}" Target="${r.target}" Id="${r.id}" />`).join('')}</Relationships>`;

// Storyline only reports a score to an LMS through a result slide. A course
// with graded questions and no results block gets one added at the end, so
// the saved file has a real quiz to track.
function withResultSlide(project: Project): Project {
  const base = (s: Slide) => flatBlocks(s.layers[0]?.blocks ?? []);
  const graded = project.slides.some(slideHasQuestion);
  if (!graded || project.slides.some((s) => base(s).some((b) => b.type === 'results'))) return project;
  const first = project.slides[0];
  const slide = createSlide('Results');
  slide.width = first.width; slide.height = first.height;
  if (first.background) slide.background = first.background;
  const w = Math.round(first.width * 0.6), h = Math.round(first.height * 0.6);
  const block = createBlock('results', Math.round((first.width - w) / 2), Math.round((first.height - h) / 2));
  block.w = w; block.h = h;
  slide.layers[0].blocks.push(block);
  return { ...project, slides: [...project.slides, slide] };
}

// Button sets are Storyline's own: each member is written with the set's
// name as its grpId, and Storyline's player keeps one member Selected at a
// time (checked in the published player, Dec 2026). A freeform Pick one
// question's answers form a set named "Pick One", as Storyline's own do.
// Members, check boxes, radio buttons and freeform answers all need a
// Selected state, which Storyline toggles on click and shows once picked.
export function withButtonSets(project: Project): { project: Project; notes: string[] } {
  const notes: string[] = [];
  let touched = false;
  const accent = project.theme?.accent ?? '#2f9e6e';
  const slides = project.slides.map((slide) => {
    const all = slide.layers.flatMap((l) => flatBlocks(l.blocks));
    const controls = all.filter((b) => b.type === 'button' && (b.props as ButtonProps).control);
    const q = slide.question;
    const pick = q && (q.kind === 'pickOne' || q.kind === 'pickMany') ? new Set(q.choices.map((c) => c.blockId)) : new Set<string>();
    const pickOne = q?.kind === 'pickOne' ? pick : new Set<string>();
    // Check boxes and radio buttons are Storyline's own controls, which have
    // their own Selected state.
    const needsSelected = all.filter((b) => !b.stateStyles?.selected && !controls.includes(b) && (b.buttonSet || (pick.has(b.id) && (b.type === 'shape' || b.type === 'button'))));
    const needsSet = all.filter((b) => pickOne.has(b.id) && !b.buttonSet);
    if (!needsSelected.length && !needsSet.length) return slide;
    touched = true;
    const lit = new Set(needsSelected.map((b) => b.id));
    const join = new Set(needsSet.map((b) => b.id));
    const fix = (blocks: Block[]): Block[] => blocks.map((b) => {
      let out = b;
      if (lit.has(b.id)) {
        const p = b.props as ButtonProps;
        // A freeform answer fills with the accent once picked: a border colour
        // alone is too faint in Storyline's player, which draws it thin. A
        // button takes its text colour as its fill.
        // An outlined one fills up instead (solid: see copy in shapeXmlRaw).
        const look: StateStyle & { solid?: boolean } = pick.has(b.id) ? { fill: accent, borderColor: accent, textColor: '#ffffff' }
          : b.type === 'button' && p.variant === 'outline' ? { fill: p.fill ?? accent, borderColor: p.fill ?? accent, textColor: autoContrast(`#${hex6(p.fill ?? accent, '3DDC97')}`) }
          : b.type === 'button' ? { fill: p.textColor ?? '#1c211d', textColor: p.fill ?? '#ffffff' } : { borderColor: '#1c211d' };
        if (b.type === 'button' && p.variant === 'outline') look.solid = true;
        out = { ...out, stateStyles: { ...out.stateStyles, selected: look } };
      }
      if (join.has(b.id)) out = { ...out, buttonSet: 'Pick One' };
      if (b.type === 'group') out = { ...out, props: { ...(out.props as object), blocks: fix((b.props as { blocks: Block[] }).blocks) } as Block['props'] };
      return out;
    });
    return { ...slide, layers: slide.layers.map((l) => ({ ...l, blocks: fix(l.blocks) })) };
  });
  return { project: touched ? { ...project, slides } : project, notes };
}

// Storyline's own buttons come with Hover, Down and Disabled states. A
// Midline button with no looks of its own for those gets the defaults its
// player shows (src/schema/buttonLooks.ts), so the saved button reacts to
// the mouse in Storyline too and a trigger can switch it to Disabled.
export function withButtonStates(project: Project): Project {
  const accent = project.theme?.accent;
  let touched = false;
  const fix = (blocks: Block[]): Block[] => blocks.map((b) => {
    if (b.type === 'group') return { ...b, props: { ...(b.props as object), blocks: fix((b.props as { blocks: Block[] }).blocks) } as Block['props'] };
    const looks = buttonStateStyles(b, accent, project.theme);
    if (looks === b.stateStyles) return b;
    touched = true;
    return { ...b, stateStyles: looks };
  });
  const slides = project.slides.map((slide) => ({ ...slide, layers: slide.layers.map((l) => ({ ...l, blocks: fix(l.blocks) })) }));
  return touched ? { ...project, slides } : project;
}

export async function exportStory(authored: Project): Promise<StoryExportResult> {
  const { zip, result } = await buildStory(authored);
  return { blob: await storyBlob(zip), ...result };
}
export const storyBlob = (zip: JSZip): Promise<Blob> => zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/octet-stream' });

export async function buildStory(authored: Project, keep?: StoryKeep): Promise<BuiltStory> {
  // Storyline's own master XML is not written yet: every slide is saved with
  // its own copy of its master's objects.
  const input = resolveMasters(authored);
  const sets = withButtonSets(withButtonStates(joinWords(input, keep && ((id) => keep.blocks.has(id)))));
  // Saved over a Storyline file, the quizzes and result slides are that file's.
  const project = keep ? sets.project : withResultSlide(sets.project);
  const zip = await JSZip.loadAsync(STORY_SHELL_BASE64, { base64: true });
  exportTheme = authored.theme;
  // No folder entries: a .story is an OPC package, and Storyline's reader
  // rejects a zip that lists directories as entries.
  const put = (path: string, data: string | Uint8Array) => zip.file(path, data, { createFolders: false });
  const read = async (p: string) => (await zip.file(p)!.async('string')).replace(/^\uFEFF/, '');
  const first = project.slides[0];
  const ctx: Ctx = {
    keep, project, w: first?.width ?? 1280, h: first?.height ?? 720, warnings: new Map(), kept: new Map(),
    slideG: new Map(), slideIntrG: new Map(), currentSlideId: '', layerG: new Map(), blockG: new Map(), varG: new Map(), media: new Map(), slideMedia: new Set(), audio: new Map(), blockAudio: new Map(), videos: new Map(), blockVideo: new Map(), webVideos: new Map(), webObjects: [], looseFiles: new Map(), slideRelIds: new Map(), groupKids: new Map(), cueNum: new Map(), pathG: new Map(), emphG: new Map(), question: null, extraLayers: '', addedLayers: 0, showOnStart: [], quiz: null, hasResults: false, questionSlides: [], resultTrigs: '', isResultSlide: false, bridgeVars: new Set(), extraVars: [], numericVarIds: new Set(), onResultSlide: false, needsScore: false, scoreG: guid(), questionCount: 0, hotspotAreas: new Map()
  };
  ctx.musicG = !keep && project.backgroundAudio?.tracks.length && !project.backgroundAudio.off ? guid() : undefined;
  if (input !== authored && authored.slides.some((x) => !x.master && (x.masterId || x.layers.some((l) => l.masterId)))) warn(ctx, 'slide masters were not saved as Storyline masters; each slide carries its own copy of its master\'s objects');
  for (const s of project.slides) {
    ctx.slideG.set(s.id, keep?.slides.get(s.id) ?? guid());
    if (savesAsQuestion(s)) ctx.slideIntrG.set(s.id, guid());
    // Scoring and feedback by choice have no known Storyline XML yet.
    const mcs = s.layers.flatMap((l) => flatBlocks(l.blocks)).filter((b) => b.type === 'multipleChoice').map((b) => b.props as MultipleChoiceProps);
    if (s.question?.scoreByChoice || mcs.some((p) => p.scoreByChoice)) warn(ctx, 'scoring by choice was not saved (the question is scored right or wrong); set it again in Storyline');
    if (s.layers.some((l) => flatBlocks(l.blocks).some((b) => (b.props as { survey?: boolean }).survey))) warn(ctx, 'survey questions were saved as questions worth no points that thank the learner for any answer; rebuild them with Storyline\'s own survey questions to see them in its survey reports');
    if (s.answerShuffle?.on && !keep) warn(ctx, `slide "${s.name}": its answers are checked by triggers, so Shuffle answers was not saved; turn it on again in Storyline`);
    if (s.question?.choices.some((c) => c.feedbackLayerId) || mcs.some((p) => p.choiceFeedback && Object.keys(p.choiceFeedback).length)) warn(ctx, 'feedback by choice was not saved; add it again in Storyline');
    for (const l of s.layers) {
      ctx.layerG.set(l.id, keep?.layers.get(l.id) ?? guid());
      for (const b of flatBlocks(l.blocks)) ctx.blockG.set(b.id, keep?.blocks.get(b.id) ?? guid());
      const groups = (bs: Block[]) => bs.forEach((b) => {
        if (b.type !== 'group') return;
        const kids = (b.props as { blocks?: Block[] }).blocks ?? [];
        // A group written as Storyline's own group has a g of its own.
        if (groupOk(b)) ctx.blockG.set(b.id, keep?.blocks.get(b.id) ?? guid());
        ctx.groupKids.set(b.id, flatBlocks(kids).map((c) => c.id));
        groups(kids);
      });
      groups(l.blocks);
    }
  }
  project.variables.forEach((v) => ctx.varG.set(v.id, keep?.variables.get(v.id) ?? guid()));
  sets.notes.forEach((m) => warn(ctx, m));
  ctx.builtInG = new Map(Array.from((await read('story/story.xml')).matchAll(/<var g="([^"]+)"[^>]* name="([^"]+)"[^>]* type="builtIn"/g)).map((m) => [m[2], m[1]]));
  keep?.builtIns.forEach((g, name) => ctx.builtInG!.set(name, g));
  // A course read by an older version holds sizes worked out from the width.
  fontScale = keep && (project.storySource?.since ?? 0) < 226 ? 960 / ctx.w : 540 / ctx.h;
  linkedSlide = (id) => (ctx.slideG.has(id) ? jumpG(ctx, id) : undefined);
  otherEffects = { softEdge: 0, reflection: 0, flat: 0 };
  // A slide that nobody changed stays as it was in the file.
  const tally = (b: Block) => { countEffects(b); if (b.type === 'group') ((b.props as { blocks?: Block[] }).blocks ?? []).forEach(tally); };
  for (const s of project.slides) if (!keep?.asWas.has(s.id)) s.layers.forEach((l) => l.blocks.forEach(tally));
  ctx.hasResults = project.slides.some((s) => flatBlocks(s.layers[0]?.blocks ?? []).some((b) => b.type === 'results'));
  if (ctx.hasResults) ctx.quiz = { g: guid(), resultSlideG: ZERO, score: guid(), scorePct: guid(), pass: guid(), passPct: guid() };
  if (project.slides.some((s) => s.width !== ctx.w || s.height !== ctx.h)) warn(ctx, 'slides of different sizes were all saved at the size of the first slide');
  // Each question bank becomes a bank of the file and one draw slide.
  const folded = keep ? null : foldBanks(project, null, ctx.slideG, guid);
  ctx.jumps = keep?.jumps ?? new Map(folded!.draws.filter((d) => !d.again).flatMap((d) => d.members.map((id) => [id, d.g])));
  // Compare with what withResultSlide was given: the button passes before it
  // always copy the project, so comparing with `input` warned on every save.
  if (project !== sets.project) warn(ctx, 'a Results slide was added at the end so Storyline can report the quiz score');

  // The shell's one slide: its layout, relationship and files go; ours come in.
  const oldSlide = await read('story/slides/slide.xml');
  const layoutG = /layoutG="([^"]+)"/.exec(oldSlide)?.[1] ?? ZERO;
  const oldG = /<sld g="([^"]+)"/.exec(oldSlide)?.[1] ?? '';
  zip.remove('story/slides/slide.xml');
  zip.remove('story/slides/_rels/slide.xml.rels');

  const shellSlideRel = /<Relationship Type="slide" Target="[^"]+" Id="([^"]+)"/.exec(await read('story/_rels/story.xml.rels'))?.[1] ?? '';
  const slideRels: { type: string; target: string; id: string }[] = [];
  const slideIds: string[] = [];
  let overrides = '';
  const slideXmls: [string, string][] = [];
  const slideFiles = new Map<string, string>();
  const ownQuiz = ctx.quiz;
  for (const [i, slide] of project.slides.entries()) {
    const name = `slide${i === 0 ? '' : (i + 1).toString(16)}.xml`;
    if (slide.drawAgain || (keep && !keep.only.has(slide.id))) continue;
    if (keep) ctx.quiz = keep.quizzes.get(slide.id) ?? (flatBlocks(slide.layers[0]?.blocks ?? []).some((b) => b.type === 'results') ? ownQuiz : keep.mainQuiz ?? ownQuiz);
    slideFiles.set(slide.id, name);
    ctx.slideMedia = new Set();
    // Last line of defence: text margins must be whole numbers everywhere.
    const xml = (await slideXml(ctx, slide, layoutG)).replace(/<textMargin [^>]*\/>/g, (m) => m.replace(/"(-?\d+\.\d+)"/g, (_, v) => `"${Math.round(Number(v))}"`));
    slideXmls.push([name, xml]);
    if (ctx.slideMedia.size) {
      put(`story/slides/_rels/${name}.rels`, relsXml([...ctx.slideMedia].flatMap((f) => (f.endsWith('.vtt') ? [f, f] : [f])).map((f) => ({ type: 'media', target: `/story/media/${f}`, id: ctx.slideRelIds.get(f) ?? `R${guid().replace(/-/g, '').slice(0, 16)}` }))));
    }
    const id = partId(ctx.slideG.get(slide.id)!);
    slideIds.push(id);
    slideRels.push({ type: 'slide', target: `/story/slides/${name}`, id });
    overrides += `<Override PartName="/story/slides/${name}" ContentType="application/slide+xml" />`;
  }
  for (const [i, d] of (folded?.draws ?? []).entries()) {
    const name = `slide${(project.slides.length + i + 1).toString(16)}.xml`;
    const made = drawSlideXml(d, folded!.ids, { layoutG, triggers: drawTriggers(d.g), xa, width: ctx.w, height: ctx.h, guid });
    made.notes.forEach((m) => warn(ctx, m));
    slideXmls.push([name, made.xml]);
    slideRels.push({ type: 'slide', target: `/story/slides/${name}`, id: partId(d.g) });
    overrides += `<Override PartName="/story/slides/${name}" ContentType="application/slide+xml" />`;
  }
  if (keep) ctx.quiz = ownQuiz;
  // The score step depends on how many questions the whole course has.
  if (usedStandInScore) ctx.needsScore = true;
  usedStandInScore = false; scoreRefs = {};
  if (mathCount) warn(ctx, `${mathCount} equation${mathCount === 1 ? ' was' : 's were'} saved as LaTeX text: Storyline's own equations can't be written yet, so rebuild ${mathCount === 1 ? 'it' : 'them'} with Insert > Equation in Storyline`);
  mathCount = 0;
  if (badLinks) warn(ctx, `${badLinks} link${badLinks === 1 ? '' : 's'} in text ${badLinks === 1 ? 'does' : 'do'} not lead to a web page, an email address or a slide, so ${badLinks === 1 ? 'it was' : 'they were'} saved as underlined words`);
  if (flatLinks) warn(ctx, `${flatLinks} link${flatLinks === 1 ? '' : 's'} inside a question, table or panel ${flatLinks === 1 ? 'was' : 'were'} saved as underlined words; add ${flatLinks === 1 ? 'it' : 'them'} again in Storyline with Insert > Hyperlink`);
  if (otherEffects.softEdge) warn(ctx, `${otherEffects.softEdge} object${otherEffects.softEdge === 1 ? '' : 's'} had soft edges of a size that Storyline doesn't have, so the nearest of its six sizes was saved`);
  if (otherEffects.reflection) warn(ctx, `${otherEffects.reflection} reflection${otherEffects.reflection === 1 ? ' was' : 's were'} saved as the nearest of Storyline's own reflections`);
  if (otherEffects.flat) warn(ctx, `a glow, soft edges or a reflection on ${otherEffects.flat} object${otherEffects.flat === 1 ? '' : 's'} was left out: only shapes, buttons and pictures keep ${otherEffects.flat === 1 ? 'it' : 'them'} in Storyline (text keeps a glow)`);
  badLinks = flatLinks = 0;
  const keepScore = ctx.needsScore && !project.variables.some((v) => v.name === 'Score');
  // Whole numbers only, shared out so a full set of right answers is 100.
  const count = Math.max(1, ctx.questionCount);
  let asked = 0;
  // Storyline's "next slide" stops at the end of a scene, and Midline's goes on
  // to the next one, so there it is written as a jump to that scene's first
  // slide. A file that is saved over keeps its own triggers.
  const course = folded?.project ?? project;
  const gOf = (s: Slide) => folded?.ids.get(s.id) ?? ctx.slideG.get(s.id)!;
  const afterScene = new Map<string, string>();
  if (!keep) exportSceneGroups(course).forEach((g, i, all) => { if (g.slides.length && all[i + 1]?.slides.length) afterScene.set(gOf(g.slides[g.slides.length - 1]), gOf(all[i + 1].slides[0])); });
  for (const [name, made] of slideXmls) {
    const onward = afterScene.get(/<(?:sld|bankSld) g="([^"]+)"/.exec(made)?.[1] ?? '');
    const xml = onward ? made.replace(/(action="jumpToSlide" actSubType=")next("[^>]*><keyPress [^>]*\/><slide )(?=showNav=)/g, `$1spec$2jumpG="${onward}" `) : made;
    const has = xml.includes('@@SCORE_STEP@@') || xml.includes('@@SCORE_STEP_OWN@@');
    const step = String(Math.floor(100 / count) + (has && asked < 100 % count ? 1 : 0));
    if (has) asked++;
    // The score trigger on an author's own feedback layer sits beside the
    // layer's other triggers, so it is taken out on its own.
    const own = (x: string) => x.replace(/<trig (?:(?!<\/trig>).)*@@SCORE_STEP_OWN@@(?:(?!<\/trig>).)*<\/trig>/g, '').replace(/<trigLst><\/trigLst>/g, '<trigLst />');
    put(`story/slides/${name}`, BOM + themeTokensToXml(keepScore
      ? xml.split('@@SCORE_STEP@@').join(step).split('@@SCORE_STEP_OWN@@').join(step)
      : own(xml).replace(/<trigLst>(?:(?!<\/trigLst>).)*@@SCORE_STEP@@(?:(?!<\/trigLst>).)*<\/trigLst>/g, '<trigLst />'), project.theme));
  }
  // The course theme goes into every master (slide and feedback masters).
  for (const path of Object.keys(zip.files).filter((f) => /^story\/slideMasters\/[^/]+\.xml$/.test(f))) {
    put(path, BOM + themeMasterXml(await read(path), authored.theme));
  }
  // Background audio belongs to the course, so story.xml's own rels name its
  // files. A save over the original adds it there instead (storyMerge.ts).
  const music = keep ? undefined : project.backgroundAudio;
  const musicAssets = new Map<string, AudioAsset>();
  if (music?.off) warn(ctx, BACKGROUND_OFF);
  else for (const t of music?.tracks ?? []) {
    const a = await audioFor(ctx, t.src, t.name, null);
    if (a) musicAssets.set(t.id, a);
    else warn(ctx, `background audio: "${t.name}" could not be read, so it was left out`);
  }
  // The player's logo and glossary. Like the music, a save over the original
  // puts them into its own files (storyMerge.ts).
  const logoSrc = keep ? undefined : project.player?.logo;
  const logoG = logoSrc ? await mediaFor(ctx, logoSrc, 'Logo') : null;
  const logoAsset = logoG ? [...ctx.media.values()].find((m) => m.g === logoG) : undefined;
  if (logoSrc && !logoAsset) warn(ctx, 'the logo could not be read, so it was left out');
  for (const m of ctx.media.values()) put(`story/media/${m.file}`, m.bytes);
  for (const a of ctx.audio.values()) { put(`story/media/${a.file}`, a.bytes); if (a.vtt) put(`story/media/${a.vtt.file}`, a.vtt.bytes); }
  for (const w of ctx.webObjects) put(`story/media/${w.file}`, w.bytes);
  for (const [file, bytes] of ctx.looseFiles) put(`story/media/${file}`, bytes);
  for (const v of ctx.videos.values()) { put(`story/media/${v.file}`, v.bytes); if (v.vtt) put(`story/media/${v.vtt.file}`, v.vtt.bytes); }

  // The Resources tab lives in playerProps.xml. A file packed into the course
  // is a media asset (stored as .bin) that story.xml's own rels point at; a
  // web link is only a url.
  const resFiles: { g: string; file: string; bytes: Uint8Array; hash: string; name: string }[] = [];
  let resItems = '';
  for (const r of project.resources ?? []) {
    const title = xa(r.title || 'Resource');
    const tail = '<localizedTitle /><localizedUrl /><localizedOriginalUrl />';
    const data = /^data:([^;,]*)[^,]*;base64,(.*)$/s.exec(r.url);
    if (data) {
      const bytes = Uint8Array.from(atob(data[2]), (ch) => ch.charCodeAt(0));
      const ext = ({ 'application/pdf': 'pdf', 'application/zip': 'zip', 'text/plain': 'txt', 'image/png': 'png', 'image/jpeg': 'jpg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx' } as Record<string, string>)[data[1]] ?? 'bin';
      const name = `${(r.title || 'Resource').replace(/[\\/:*?"<>|]/g, '_').replace(new RegExp(`\\.${ext}$`, 'i'), '')}.${ext}`;
      const g = guid();
      resFiles.push({ g, file: `${partId(g)}.bin`, bytes, hash: md5(bytes), name });
      resItems += `<item guid="${guid()}" url="${xa(name)}" originalurl="C:\\Midline\\${xa(name)}" title="${title}">${tail}${resourceIcon()}<AssetGuid>${g}</AssetGuid></item>`;
    } else if (/^https?:/i.test(r.url)) {
      resItems += `<item guid="${guid()}" url="${xa(r.url)}" originalurl="${xa(r.url)}" title="${title}">${tail}</item>`;
    } else warn(ctx, `the resource "${r.title}" is not a web link or a packed file and was left out`);
  }
  // The player's own settings: the seekbar is on, as in Midline's player
  // (or as the course asks for it), and what the author changed from
  // Midline's defaults goes in. The rest stays as a new Storyline project has it.
  let props = await read('story/playerProps.xml');
  props = props
    .replace('<option name="seekbar" value="false">', '<option name="seekbar" value="true">')
    .replace('<option name="replay" value="false">', '<option name="replay" value="true">')
    .replace(/<showseekbar>false<\/showseekbar>/g, '<showseekbar>true</showseekbar>')
    .replace(/<ShowSeekBar>false<\/ShowSeekBar>/g, '<ShowSeekBar>true</ShowSeekBar>');
  if (project.player) {
    // A course that came from Storyline has every setting spelled out.
    const set = writePlayer(props, project.storySource?.player ? readPlayer(props, (project.storySource.since ?? 0) < 211) : defaultPlayerSettings(), project.player);
    props = set.xml;
    for (const n of set.notes) warn(ctx, n);
  }
  if (logoAsset) {
    const size = pngSize(logoAsset.bytes) ?? { w: 0, h: 0 };
    props = writeLogo(props, { g: logoAsset.g, name: logoAsset.name, bytes: logoAsset.bytes, ...size }, project.player?.logoAlt) ?? props;
  }
  const terms = keep ? [] : (project.glossary ?? []).filter((t) => t.term.trim());
  if (terms.length) props = writeGlossary(props, terms, project.player?.glossaryTab !== false, guid) ?? props;
  if (resItems) {
    if (props.includes('<items /><BlockGuid>')) props = props.replace('<items /><BlockGuid>', `<items>${resItems}</items><BlockGuid>`);
    else { resFiles.length = 0; warn(ctx, 'resources were left out: the Storyline shell has no empty Resources list to fill'); }
  }
  put('story/playerProps.xml', BOM + props);
  for (const f of resFiles) put(`story/media/${f.file}`, f.bytes);

  // story.xml: variables, media list, slide order, menu entries, slide size.
  let story = await read('story/story.xml');
  const vars = project.variables.map((v) => {
    const dt = v.type === 'boolean' ? 'bool' : v.type === 'number' ? 'num' : 'text';
    const blank = ctx.numericVarIds.has(v.id) && !Number(v.defaultValue);
    const val = v.type === 'boolean' ? (v.defaultValue ? 'True' : 'False') : blank ? '' : String(v.defaultValue ?? '');
    return `<var g="${ctx.varG.get(v.id)}" verG="${guid()}" name="${xa(v.name.replace(/[^A-Za-z0-9_]/g, '_'))}" dataType="${dt}" val="${xa(val)}" type="user" propPath="" ${randomAttrs(v)} defaultEmptyIfZero="${blank ? 'true' : 'false'}" />`;
  }).join('');
  // Score: a number that each question's Correct layer adds to, so a
  // "%Score%" readout shows a real percentage in Storyline.
  const hasScoreVar = project.variables.some((v) => v.name === 'Score');
  const scoreVar = ctx.needsScore && !hasScoreVar
    ? `<var g="${ctx.scoreG}" verG="${guid()}" name="Score" dataType="num" val="0" type="user" propPath="" isRandom="false" randomMin="0" randomMax="0" defaultEmptyIfZero="false" />` : '';
  // A text-entry field needs a text variable of its own.
  const taken = new Set(project.variables.map((v) => v.name));
  const entryVars = ctx.extraVars.map((v) => {
    let name = v.name;
    while (taken.has(name)) name += '_';
    taken.add(name);
    return `<var g="${v.g}" verG="${guid()}" name="${name}" dataType="${v.dataType ?? 'text'}" val="${v.val ?? ''}" type="user" propPath="" isRandom="false" randomMin="0" randomMax="0" defaultEmptyIfZero="${v.emptyIfZero ? 'true' : 'false'}" />`;
  }).join('');
  // The quiz: Storyline reads its score through four variables whose path is
  // the quiz's own part id.
  let quizVars = '';
  if (ctx.quiz && ctx.quiz.resultSlideG !== ZERO) {
    const q = ctx.quiz;
    // Storyline tracks a quiz per result slide and this file has one: the
    // quiz the course reports, or its only quiz. Its own slides, pass mark
    // and time limit go with it.
    const main = reportedQuiz(project) ?? (project.quizzes?.length === 1 ? project.quizzes[0] : undefined);
    const others = (project.quizzes ?? []).filter((x) => x !== main);
    if (others.length) warn(ctx, main
      ? `only the quiz "${main.name}" was saved as a Storyline quiz; add a result slide in Storyline for ${others.map((x) => `"${x.name}"`).join(', ')}`
      : 'the quizzes were saved as one Storyline quiz over every question; add a result slide for each in Storyline');
    if (others.some((x) => (x.timeLimit ?? 0) > 0)) warn(ctx, 'a time limit on a quiz that was not saved was left out; set it on that quiz\'s result slide in Storyline');
    const pass = Math.max(0, Math.min(100, Math.round(main ? quizPassingScore(project, main) : project.completion?.passingScore ?? 80)));
    const limit = Math.max(0, Math.round(main?.timeLimit ?? 0));
    const iso = limit ? `PT${Math.floor(limit / 3600) ? `${Math.floor(limit / 3600)}H` : ''}${Math.floor((limit % 3600) / 60) ? `${Math.floor((limit % 3600) / 60)}M` : ''}${limit % 60 ? `${limit % 60}S` : ''}` : 'PT1H';
    const mine = main ? new Set(quizSlideIds(project, main).map((id) => ctx.slideG.get(id))) : null;
    // A blended quiz goes in as one quiz over the questions of every quiz it
    // adds up: the same score. Storyline's own blended result slide (one
    // that lists other result slides) needs those result slides saved too.
    if (main && isBlended(main)) warn(ctx, `the blended quiz "${main.name}" was saved as one quiz over all its questions; in Storyline you can set its result slide to track the other result slides instead`);
    const path = partId(q.g).slice(1);
    const qv = (g: string, name: string, prop: string) => `<var g="${g}" verG="${guid()}" name="Quiz1.${name}" dataType="num" val="0" type="prop" propPath="_player.${path}.$${prop}" isRandom="false" randomMin="0" randomMax="0" defaultEmptyIfZero="false" />`;
    quizVars = qv(q.scorePct, 'ScorePercent', 'PercentScore') + qv(q.score, 'ScorePoints', 'Score') + qv(q.pass, 'PassPoints', 'PassScore') + qv(q.passPct, 'PassPercent', 'PassPercent');
    // Further draws from a bank count too: those of this quiz, or all of them.
    const more = (folded?.draws ?? []).filter((d) => d.again && (!project.quizzes?.length || !main || quizSlideIds(project, main).includes(d.stub)) && d.members.some((id) => ctx.questionSlides.includes(ctx.slideG.get(id)!)));
    const items = [...ctx.questionSlides.filter((g) => !mine || mine.has(g)), ...more.map((d) => d.g)].map((g) => `<item>${g}</item>`).join('');
    const quizXml = `<quiz g="${q.g}" verG="${guid()}" timed="${limit ? 'true' : 'false'}" name="Quiz1" passScore="${pass}" timeLimit="${iso}" timerMode="course" passPoints="${q.pass}" passPct="${q.passPct}" scorePoints="${q.score}" scorePct="${q.scorePct}" passG="${ZERO}" totalQuizzesG="${ZERO}" passedQuizzesG="${ZERO}" failedQuizzesG="${ZERO}" resultSldG="${q.resultSlideG}" resultMode="qstn" showcorrectincorrectinreview="true" reviewincorrectquestionsonly="false" resetincorrectquestionsonly="false" mustPass="false" onlyScoreViewedQuestions="false" roundUpScorePercent="${ctx.project.completion?.exactScore ? 'false' : 'true'}">${items ? `<questionIdLst>${items}</questionIdLst>` : '<questionIdLst />'}<dataLst /></quiz>`;
    if (!story.includes('<quizLst />')) warn(ctx, 'the result slide could not be linked to a quiz in the Storyline file');
    story = story.replace('<quizLst />', `<quizLst>${quizXml}</quizLst>`);
    // Track the course by this result slide: it is what an LMS gets the
    // score and pass or fail from.
    story = story.replace(/(<quizMgr [^>]*?)lmsResultSlideG="[^"]*"/, `$1lmsResultSlideG="${q.resultSlideG}"`);
    if (!/<quizMgr[^>]*><defaults /.test(story)) story = story.replace(/(<quizMgr [^>]*>)/, `$1<defaults ${gv()} points="10" attempts="1" shuffle="true" allowSkip="false" gradFdbk="true" survFdbk="false" />`);
    // The course's points per question is Storyline's default for new questions.
    story = story.replace(/(<quizMgr[^>]*><defaults [^>]*?)points="\d+"/, `$1points="${coursePoints(ctx)}"`);
  }
  story = story.replace('</varLst>', `${vars}${scoreVar}${entryVars}${quizVars}</varLst>`);
  const now = new Date().toISOString().replace('Z', '0000+00:00');
  const pictureXml = [...ctx.media.values()].map((m) => pictureAssetXml(m, now)).join('');
  // Caption files come first, then the clips that point at them, as
  // Storyline orders them. A clip records the WAV it decodes to: mono,
  // 16-bit, at the MP3's own sample rate, with a 78-byte header.
  const clips = [...ctx.audio.values()];
  const vttXml = clips.filter((c) => c.vtt).map((c) =>
    `<media g="${c.vtt!.g}" verG="${guid()}" type="Vtt" displayName="${xa(c.vtt!.name)}" origFile="C:\\Midline\\${xa(c.vtt!.name)}" source="C:\\Midline\\${xa(c.vtt!.name)}" useCnt="0" bytes="${c.vtt!.bytes.length}" modDT="${now}" addDT="${now}"><md5Checksum><stream>${c.vtt!.hash}</stream><source>${c.vtt!.hash}</source></md5Checksum></media>`).join('');
  const audioXml = clips.map((c) => audioAssetXml(c, now)).join('');
  const vids = [...ctx.videos.values()];
  const vidVttXml = vids.filter((c) => c.vtt).map((c) =>
    `<media g="${c.vtt!.g}" verG="${guid()}" type="Vtt" displayName="${xa(c.vtt!.name)}" origFile="C:\\Midline\\${xa(c.vtt!.name)}" source="C:\\Midline\\${xa(c.vtt!.name)}" useCnt="0" bytes="${c.vtt!.bytes.length}" modDT="${now}" addDT="${now}"><md5Checksum><stream>${c.vtt!.hash}</stream><source>${c.vtt!.hash}</source></md5Checksum></media>`).join('');
  const videoXmlList = vids.map((c) => {
    const file = `C:\\Midline\\${xa(c.name)}`;
    const cc = c.vtt ? ` ClosedCaptionsAssetGuid="${c.vtt.g}" hasClosedCaptions="true"` : ' hasClosedCaptions="false"';
    return `<video g="${c.g}" verG="${guid()}" type="Mp4" displayName="${xa(c.name)}" origFile="${file}" source="${file}" useCnt="0" bytes="${c.bytes.length}" modDT="${now}" addDT="${now}"${cc} altFormatG="${ZERO}" as="as3" origModDt="${now}" origBytes="${c.bytes.length}" compressedOnInsert="false"><userState w="${c.w}" h="${c.h}" /><md5Checksum><stream>${c.hash}</stream><source>${c.hash}</source></md5Checksum></video>`;
  }).join('');
  const webXml = ctx.webObjects.map((w) => {
    const file = `C:\\Midline\\${xa(w.name)}`;
    return `<media g="${w.g}" verG="${guid()}" type="Unknown" displayName="${xa(w.name.replace(/\.zip$/, '.unknown'))}" origFile="${file}" source="${file}" useCnt="0" bytes="${w.bytes.length}" modDT="${now}" addDT="${now}"><md5Checksum><stream>${w.hash}</stream><source>${w.hash}</source></md5Checksum></media>`;
  }).join('');
  const resXml = resFiles.map((f) => {
    const file = `C:\\Midline\\${xa(f.name)}`;
    return `<media g="${f.g}" verG="${guid()}" type="Unknown" displayName="${xa(f.name.replace(/\.[^.]+$/, '.unknown'))}" origFile="${file}" source="${file}" useCnt="0" bytes="${f.bytes.length}" modDT="${now}" addDT="${now}"><langAltText /><md5Checksum><stream>${f.hash}</stream><source>${f.hash}</source></md5Checksum></media>`;
  }).join('');
  const mediaXml = pictureXml + vttXml + vidVttXml + audioXml + videoXmlList + webXml + resXml;
  story = story.replace('<mediaLst><mediaLst /></mediaLst>', mediaXml ? `<mediaLst><mediaLst>${mediaXml}</mediaLst></mediaLst>` : '<mediaLst><mediaLst /></mediaLst>');
  // Storyline lists every asset twice: in story.xml and in the theme.
  if (mediaXml) {
    const theme = await read('story/theme/theme.xml');
    put('story/theme/theme.xml', BOM + theme.replace('<assetLst><mediaLst /></assetLst>', `<assetLst><mediaLst>${mediaXml}</mediaLst></assetLst>`));
  }
  // Scenes: the shell's one scene becomes the first (story pG names it), and
  // each further Midline scene gets its own scene, toc entry and summary row.
  const shellScene = /<scene g="([^"]+)"[^>]* name="([^"]*)"/.exec(story);
  const shellSceneG = shellScene?.[1] ?? guid();
  const groups = exportSceneGroups(course).map((g, i) => ({ ...g, g: i === 0 ? shellSceneG : guid(), name: g.name ?? shellScene?.[2] ?? 'Scene 1' }));
  const sceneXml = groups.map((g) => `<scene g="${g.g}" verG="${guid()}" name="${xa(g.name)}" desc="" primaryId="${ZERO}" sceneType="scene" collapse="false"><sldIdLst>${g.slides.map((sl) => `<sldId>${partId(gOf(sl))}</sldId>`).join('')}</sldIdLst><localizedName /></scene>`).join('');
  story = story.replace(/<sceneLst>.*?<\/sceneLst>/, `<sceneLst>${sceneXml}</sceneLst>`);
  void slideIds;
  const tocScenes = groups.map((g, at) => {
    const slides = g.slides.filter((s) => !s.menu?.hidden).map((s) => isDrawStub(s) ? drawEntryXml(gOf(s), guid) : `<tocSlideEntry g="${guid()}" verG="${guid()}"${s.menu?.title?.trim() ? ` name="${xa(menuEntryName(at + 1, g.slides.indexOf(s) + 1, s.menu.title.trim()))}"` : ''} refG="${ctx.slideG.get(s.id)}" corG="${guid()}" expanded="true"><entryLst /><localizedName /></tocSlideEntry>`).join('');
    return `<tocSceneEntry g="${guid()}" verG="${guid()}" refG="${g.g}" corG="${guid()}" expanded="true"><entryLst>${slides}</entryLst><localizedName /></tocSceneEntry>`;
  }).join('');
  story = story.replace(/(<toc [^>]*>)<entryLst>.*?<\/entryLst>(<deleted \/><\/toc>)/, `$1<entryLst>${tocScenes}</entryLst>$2`);
  if (folded) story = writeBanks(story, folded, new Set(), partId, xa, guid);
  story = story.replace(/<prop id="15"><sz w="\d+" h="\d+" \/><\/prop>/, `<prop id="15"><sz w="${ctx.w}" h="${ctx.h}" /></prop>`);
  if (musicAssets.size) story = writeBackground(story, music, (t) => musicAssets.get(t.id)?.g, guid, ctx.musicG);
  const guides = courseGuides(course.slides.filter((s) => !s.master), []);
  if (guides.length) story = writeGuides(story, guides, ctx.w, ctx.h);
  put('story/story.xml', BOM + story);

  // Relationships and content types.
  const storyRels = await read('story/_rels/story.xml.rels');
  const kept = Array.from(storyRels.matchAll(/<Relationship Type="([^"]+)" Target="([^"]+)" Id="([^"]+)" \/>/g))
    .filter((m) => m[1] !== 'slide').map((m) => ({ type: m[1], target: m[2], id: m[3] }));
  const resRels = resFiles.map((f) => ({ type: 'media', target: `/story/media/${f.file}`, id: `R${guid().replace(/-/g, '').slice(0, 16)}` }));
  const musicRels = [...new Set([...musicAssets.values()].map((a) => a.file))].map((f) => ({ type: 'media', target: `/story/media/${f}`, id: `R${guid().replace(/-/g, '').slice(0, 16)}` }));
  put('story/_rels/story.xml.rels', relsXml([...slideRels, ...kept, ...resRels, ...musicRels, ...(logoAsset ? [{ type: 'media', target: `/story/media/${logoAsset.file}`, id: `R${guid().replace(/-/g, '').slice(0, 16)}` }] : [])]));
  let types = await read('[Content_Types].xml');
  types = types.replace('<Override PartName="/story/slides/slide.xml" ContentType="application/slide+xml" />', overrides);
  const addType = (ext: string, type: string) => { if (!types.includes(`Extension="${ext}"`)) types = types.replace('<Default Extension="jpg" ContentType="image/jpeg" />', `<Default Extension="jpg" ContentType="image/jpeg" /><Default Extension="${ext}" ContentType="${type}" />`); };
  if (ctx.audio.size) addType('mp3', 'audio/mp3');
  if ([...ctx.audio.values()].some((a) => a.vtt) || [...ctx.videos.values()].some((v) => v.vtt)) addType('vtt', 'text/vtt');
  if (ctx.videos.size) addType('mpeg', 'video/mpeg');
  if (ctx.webObjects.length || resFiles.length) addType('bin', 'application/unknown');
  if (ctx.media.size && !types.includes('Extension="png"')) {
    types = types.replace('<Default Extension="jpg" ContentType="image/jpeg" />', '<Default Extension="jpg" ContentType="image/jpeg" /><Default Extension="png" ContentType="image/png" />');
  }
  put('[Content_Types].xml', BOM + types);

  // The summary lists scenes and slides for Storyline's Open dialog.
  let summary = await read('docProps/summary.xml');
  const thumb = /thumbnail="([^"]*)"/.exec(summary)?.[1] ?? '';
  // The Open dialog lists the slides in scenes; the questions of a bank are not.
  const sumScenes = groups.map((g) => `<scene name="${xa(g.name)}" g="${g.g}"><slides>${g.slides.map((s) => `<slide name="${xa(s.name)}" g="${gOf(s)}" verG="${guid()}" note="" thumbnail="${thumb}" />`).join('')}</slides></scene>`).join('');
  summary = summary.replace(/<scene name="[^"]*" g="[^"]*"><slides>.*?<\/slides><\/scene>/, sumScenes).replace(/slidecount="\d+"/, `slidecount="${course.slides.length}"`);
  // The start path names the first slide by its part id.
  if (project.slides[0] && shellSlideRel) summary = summary.replace(`.${shellSlideRel.slice(1)}"`, `.${partId(gOf(course.slides[0])).slice(1)}"`);
  void oldG;
  put('docProps/summary.xml', BOM + summary);

  return { zip, slideFiles, result: { slides: project.slides.length, warnings: [...ctx.warnings].map(([m, c]) => (c > 1 ? `${m} (${c} times)` : m)), kept: [...ctx.kept].map(([m, c]) => `${m} (${c} ${c === 1 ? 'object' : 'objects'})`) } };
}

// Scenes for the export: one per Midline scene, or a single unnamed scene
// (keeping the shell's name) when the course has none.
function exportSceneGroups(project: Project): { name: string | null; slides: Slide[] }[] {
  return sceneGroups(project).map((g) => ({ name: g.scene?.name ?? null, slides: g.slides }));
}

// A motion path the saved file can't hold natively but a script can play.
const MOTION_SCRIPT_OK = new Set(['text', 'image', 'shape', 'button', 'statement', 'varDisplay', 'progress', 'hotspot']);
function scriptedMotion(b: Block): MotionPath | null {
  const m = b.motion;
  // Every preset is now a native Storyline path; no motion is scripted.
  if (!m || m.preset === 'line' || m.preset === 'arc' || m.preset === 'circle' || m.preset === 'curve' || m.preset === 'freeform' || m.trigger || !MOTION_SCRIPT_OK.has(b.type)) return null;
  return m;
}
