// Character generators for Insert > Image > Character. A generator turns a
// set of picked parts and colors into SVG markup. Open Peeps is built in;
// other generators (an author's own character sets) register the same way
// and show up as a choice in the Character dialog.
//
// Editor only: the player never loads a generator. A placed character is an
// ordinary picture (an SVG data URL) that remembers its choice in
// ImageProps.character so the dialog can reopen it.
//
// Theme colors: a color other than skin may be a course theme reference
// ("theme:accent2"). It is kept as the reference in the choice and turned
// into the theme's hex just before drawing (resolveCharacterColors), so a
// new theme recolors the character (characters/theme.ts). Skin tones are
// always the character's own colors, never the theme's.
import type { Project } from '../../schema/types';
import { parseThemeRef, refHex } from '../../shared/theme';

export interface CharacterOption {
  id: string;
  label: string;
  group?: string; // shown as a heading in the picker (e.g. Standing, Sitting)
}

export interface CharacterSlot {
  id: string;       // key in CharacterChoice.parts
  label: string;    // tab name in the dialog
  options: CharacterOption[];
  // viewBox that frames this slot's thumbnails (the generator's own units).
  thumbView?: (choice: CharacterChoice, optionId: string) => string;
  // Parts left out of this slot's thumbnails (e.g. the body behind a face).
  thumbHide?: string[];
}

export interface CharacterColor {
  id: string;       // key in CharacterChoice.colors
  label: string;
  swatches: string[];
  // When the choice has no value for this color: follow another color (its
  // id) or use a fixed color. Characters saved before a color existed keep
  // their old look this way.
  fallback?: string;
  // Hidden when it would change nothing (no beard, a body without scrubs).
  applies?: (choice: CharacterChoice) => boolean;
  // A skin tone: picked from the character's own tones, never from the
  // course theme.
  skin?: boolean;
}

export interface CharacterChoice {
  parts: Record<string, string>;
  colors: Record<string, string>;
  flip?: boolean;   // mirror left to right
  // false = leave out the pose and face states (generators with stateSlots).
  states?: boolean;
}

export interface CharacterGenerator {
  id: string;
  name: string;
  credit: string;   // written on the picture's Credit line
  creditUrl?: string; // the artist's page, linked wherever an author picks a character
  slots: CharacterSlot[];
  colors: CharacterColor[];
  // One frame for every picture (generator units). A generator whose poses
  // become states needs it, so a state never changes the picture's size.
  // Without it each picture is framed to fit what it draws.
  viewBox?: string;
  // Slots whose other options become the picture's states (a pose, a face):
  // each option gets a state of its own, named by its label, showing the
  // character with just that part changed.
  stateSlots?: string[];
  defaults(): CharacterChoice;
  random(rand?: () => number): CharacterChoice;
  // The character's markup, without an outer <svg> element.
  render(choice: CharacterChoice): string;
}

// The color a choice uses for one of the generator's colors, following
// fallbacks when the choice leaves it unset.
// Only plain #rrggbb colors ever reach the markup: a project file is
// untrusted, and the builder shows the markup as HTML.
const HEX = /^#[0-9a-fA-F]{6}$/;
export function characterColor(gen: Pick<CharacterGenerator, 'colors'>, choice: CharacterChoice, id: string, seen: string[] = []): string {
  const v = choice.colors?.[id];
  if (typeof v === 'string' && HEX.test(v)) return v;
  const fb = gen.colors.find((c) => c.id === id)?.fallback;
  if (!fb || seen.includes(id)) return '#000000';
  if (fb.startsWith('#')) return HEX.test(fb) ? fb : '#000000';
  return characterColor(gen, choice, fb, [...seen, id]);
}

type Theme = Project['theme'] | undefined;

// The choice with every theme reference turned into the theme's hex. A
// reference on a skin color is dropped (the color falls back). A choice
// with no references comes back as it is.
export function resolveCharacterColors(gen: Pick<CharacterGenerator, 'colors'>, choice: CharacterChoice, theme: Theme): CharacterChoice {
  if (!usesThemeColors(choice)) return choice;
  const colors: Record<string, string> = {};
  for (const [id, v] of Object.entries(choice.colors ?? {})) {
    const ref = parseThemeRef(v);
    if (!ref) { colors[id] = v; continue; }
    if (gen.colors.find((c) => c.id === id)?.skin) continue;
    colors[id] = refHex(ref, theme).toLowerCase();
  }
  return { ...choice, colors };
}
export const usesThemeColors = (choice: Pick<CharacterChoice, 'colors'>): boolean =>
  Object.values(choice.colors ?? {}).some((v) => parseThemeRef(v) !== null);

// The colors an author can change for this choice.
export function characterColorsFor(gen: CharacterGenerator, choice: CharacterChoice): CharacterColor[] {
  return gen.colors.filter((c) => !c.applies || c.applies(choice));
}

// The finished picture for a choice: its markup, a viewBox that fits it and
// the SVG data URL a picture block shows (editor, player, publish and the
// PNG written into a .story all come from this URL).
export function characterPicture(gen: CharacterGenerator, choice: CharacterChoice, theme?: Theme): { markup: string; view: string; src: string } {
  const markup = gen.render(resolveCharacterColors(gen, choice, theme));
  const view = characterView(gen, markup);
  return { markup, view, src: svgDataUrl(svgDocument(markup, view, choice.flip)) };
}

// The frame for a character's markup: the generator's own, or one that fits.
export function characterView(gen: Pick<CharacterGenerator, 'viewBox'>, markup: string): string {
  return gen.viewBox ?? fitViewBox(markup, '0 0 850 1200');
}

// The pictures for a character's states: for each slot in stateSlots, every
// option but the one picked, drawn with only that part changed. Keyed by
// state name (the option's label), in slot order. Empty when the choice
// turns states off or the generator has none.
export function characterStates(gen: CharacterGenerator, picked: CharacterChoice, view?: string, theme?: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  if (picked.states === false || !gen.stateSlots?.length) return out;
  const choice = resolveCharacterColors(gen, picked, theme);
  for (const slotId of gen.stateSlots) {
    const slot = gen.slots.find((s) => s.id === slotId);
    if (!slot) continue;
    for (const o of slot.options) {
      if (o.id === choice.parts[slotId] || out[o.label]) continue;
      const trial = { ...choice, parts: { ...choice.parts, [slotId]: o.id } };
      const markup = gen.render(trial);
      out[o.label] = svgDataUrl(svgDocument(markup, view ?? characterView(gen, markup), choice.flip));
    }
  }
  return out;
}

// Writes a character onto a picture block: its picture, the record the
// builder reopens, and its pose and face states. States made for the
// character before are replaced; the author's own states are kept.
export function applyCharacter(
  b: { props: unknown; customStates?: Record<string, { src?: string }>; initialState?: string },
  gen: CharacterGenerator, choice: CharacterChoice, src: string, view: string, theme?: Theme
) {
  const p = b.props as { src: string; character?: { generator: string; parts: Record<string, string>; colors: Record<string, string>; flip?: boolean; states?: string[] } };
  const old = p.character?.states ?? [];
  const states = characterStates(gen, choice, view, theme);
  const names = Object.keys(states);
  p.src = src;
  p.character = {
    generator: gen.id, parts: { ...choice.parts }, colors: { ...choice.colors },
    ...(choice.flip ? { flip: true } : {}),
    ...(gen.stateSlots?.length ? { states: names } : {})
  };
  const custom = { ...(b.customStates ?? {}) };
  for (const n of old) if (!(n in states)) delete custom[n];
  for (const [n, s] of Object.entries(states)) custom[n] = { ...(custom[n] ?? {}), src: s };
  b.customStates = Object.keys(custom).length ? custom : undefined;
  // A start state that no longer exists goes back to Normal.
  if (b.initialState?.startsWith('custom:') && !custom[b.initialState.slice(7)]) b.initialState = undefined;
}

const registry = new Map<string, () => Promise<CharacterGenerator>>();

export function registerCharacterGenerator(id: string, name: string, load: () => Promise<CharacterGenerator>) {
  registry.set(id, load);
  names.set(id, name);
}
const names = new Map<string, string>();

export function characterGenerators(): { id: string; name: string }[] {
  return [...names].map(([id, name]) => ({ id, name }));
}

export async function loadCharacterGenerator(id: string): Promise<CharacterGenerator | null> {
  const load = registry.get(id);
  return load ? load() : null;
}

// Every generator that draws one of these ids, loaded.
export async function loadCharacterGenerators(ids: Iterable<string>): Promise<Map<string, CharacterGenerator>> {
  const out = new Map<string, CharacterGenerator>();
  for (const id of new Set(ids)) {
    const g = await loadCharacterGenerator(id).catch(() => null);
    if (g) out.set(id, g);
  }
  return out;
}

// Wraps rendered markup in an <svg> sized to the given viewBox.
export function svgDocument(inner: string, viewBox: string, flip = false): string {
  const [x, , w] = viewBox.split(/\s+/).map(Number);
  const body = flip ? `<g transform="translate(${2 * x + w} 0) scale(-1 1)">${inner}</g>` : inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
}

// Base64 data URL for an SVG document (safe for any characters).
export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}

// Measures markup in the page and returns a viewBox that fits it with a
// small margin. Falls back to the given box where measuring isn't possible.
export function fitViewBox(inner: string, fallback: string, pad = 12): string {
  if (typeof document === 'undefined') return fallback;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('style', 'position:absolute;left:-99999px;top:0;width:10px;height:10px;visibility:hidden');
  svg.innerHTML = inner;
  document.body.appendChild(svg);
  try {
    const r = svg.getBBox();
    if (!r.width || !r.height) return fallback;
    return [r.x - pad, r.y - pad, r.width + pad * 2, r.height + pad * 2].map((n) => Math.round(n)).join(' ');
  } catch {
    return fallback;
  } finally {
    svg.remove();
  }
}

registerCharacterGenerator('midline', 'Midline people', () => import('./midline').then((m) => m.midlinePeople));
registerCharacterGenerator('openPeeps', 'Open Peeps', () => import('./openPeeps').then((m) => m.openPeeps));
