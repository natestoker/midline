// Character generators for Insert > Image > Character. A generator turns a
// set of picked parts and colors into SVG markup. Open Peeps is built in;
// other generators (an author's own character sets) register the same way
// and show up as a choice in the Character dialog.
//
// Editor only: the player never loads a generator. A placed character is an
// ordinary picture (an SVG data URL) that remembers its choice in
// ImageProps.character so the dialog can reopen it.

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
}

export interface CharacterChoice {
  parts: Record<string, string>;
  colors: Record<string, string>;
  flip?: boolean;   // mirror left to right
}

export interface CharacterGenerator {
  id: string;
  name: string;
  credit: string;   // written on the picture's Credit line
  slots: CharacterSlot[];
  colors: CharacterColor[];
  defaults(): CharacterChoice;
  random(rand?: () => number): CharacterChoice;
  // The character's markup, without an outer <svg> element.
  render(choice: CharacterChoice): string;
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

registerCharacterGenerator('openPeeps', 'Open Peeps', () => import('./openPeeps').then((m) => m.openPeeps));
