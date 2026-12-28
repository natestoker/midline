// A curated set of Google Fonts. Loading is on demand: when a family is
// first used, a <link> is injected. The list is deliberately short and
// covers display, serif, sans, and mono needs for course design.

export const SYSTEM_FONTS: { family: string; category: string }[] = [
  { family: 'Arial', category: 'system sans' },
  { family: 'Helvetica', category: 'system sans' },
  { family: 'Verdana', category: 'system sans' },
  { family: 'Trebuchet MS', category: 'system sans' },
  { family: 'Times New Roman', category: 'system serif' },
  { family: 'Georgia', category: 'system serif' },
  { family: 'Garamond', category: 'system serif' },
  { family: 'Courier New', category: 'system mono' },
  { family: 'Impact', category: 'system display' },
  { family: 'Arial Black', category: 'system display' }
];

export const GOOGLE_FONTS: { family: string; category: string }[] = [
  { family: 'Inter', category: 'sans' },
  { family: 'Roboto', category: 'sans' },
  { family: 'Open Sans', category: 'sans' },
  { family: 'Montserrat', category: 'sans' },
  { family: 'Poppins', category: 'sans' },
  { family: 'Nunito', category: 'sans' },
  { family: 'Work Sans', category: 'sans' },
  { family: 'Lato', category: 'sans' },
  { family: 'Merriweather', category: 'serif' },
  { family: 'Playfair Display', category: 'serif' },
  { family: 'Lora', category: 'serif' },
  { family: 'Bitter', category: 'serif' },
  { family: 'Oswald', category: 'display' },
  { family: 'Bebas Neue', category: 'display' },
  { family: 'Archivo Black', category: 'display' },
  { family: 'Bangers', category: 'display' },
  { family: 'Fredoka', category: 'display' },
  { family: 'Josefin Sans', category: 'display' },
  { family: 'Patrick Hand', category: 'handwriting' },
  { family: 'Comic Neue', category: 'handwriting' },
  { family: 'JetBrains Mono', category: 'mono' },
  { family: 'Fira Code', category: 'mono' },
  { family: 'Space Mono', category: 'mono' }
];

const loaded = new Set<string>();

// The <link> href for a set of families (weights 400 and 700).
export function googleFontsHref(families: string[]): string {
  const fams = families
    .filter((f) => GOOGLE_FONTS.some((g) => g.family === f))
    .map((f) => `family=${encodeURIComponent(f)}:wght@400;700`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${fams}&display=swap`;
}

// Inject (once) a stylesheet link for a family into the given document,
// so both the editor and an exported course can call it.
export function ensureFont(family: string, doc: Document = document): void {
  if (!family || loaded.has(family) || !GOOGLE_FONTS.some((g) => g.family === family)) return;
  loaded.add(family);
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = googleFontsHref([family]);
  doc.head.appendChild(link);
}

// Inject @font-face rules for fonts embedded from an imported PowerPoint, so
// the deck's own typefaces render even when they aren't Google fonts.
const embeddedInjected = new Set<string>();
export function ensureEmbeddedFonts(
  fonts: { family: string; dataUrl: string; weight?: number; italic?: boolean }[] | undefined,
  doc: Document = document
): void {
  if (!fonts) return;
  for (const f of fonts) {
    const key = `${f.family}:${f.weight ?? 400}:${f.italic ? 'i' : 'n'}`;
    if (embeddedInjected.has(key)) continue;
    embeddedInjected.add(key);
    const style = doc.createElement('style');
    style.textContent =
      `@font-face{font-family:'${f.family}';src:url(${f.dataUrl});` +
      `font-weight:${f.weight ?? 400};font-style:${f.italic ? 'italic' : 'normal'};font-display:swap;}`;
    doc.head.appendChild(style);
  }
}

// ---------- fallbacks for fonts that aren't on the viewer's computer ----------
// Imported courses name fonts like Gotham or Proxima Nova that Midline can't
// ship. The stack tries the font itself (and the family names its separate
// weights install under), then a close free font, then a generic family of
// the same kind. Never monospace unless the font is.

// Close free stand-ins, all in GOOGLE_FONTS so they can be loaded.
const SUBSTITUTES: [RegExp, string][] = [
  [/^gotham|^proxima nova|^museo sans|^avenir|^futura|^brandon|^circular|^gilroy|^sofia pro/i, 'Montserrat'],
  [/^helvetica neue|^univers|^frutiger|^segoe|^aptos|^calibri|^source sans|^myriad/i, 'Open Sans'],
  [/^din|^bebas|^league gothic|^impact/i, 'Oswald'],
  [/^georgia|^garamond|^minion|^caslon|^baskerville|^cambria|^palatino|^book antiqua/i, 'Lora']
];

export function substituteFont(family: string): string | null {
  const f = family.trim();
  if (!f || GOOGLE_FONTS.some((g) => g.family === f) || SYSTEM_FONTS.some((s) => s.family === f)) return null;
  return SUBSTITUTES.find(([re]) => re.test(f))?.[1] ?? null;
}

// "Gotham Black" -> 900, "Gotham Bold" -> 700 ... for the stand-in, so a
// heavy weight stays heavy when the real font is missing.
export function weightFromName(family: string): number | null {
  const m = /\b(thin|hairline|extra ?light|ultra ?light|light|book|regular|medium|semi ?bold|demi ?bold|extra ?bold|ultra ?bold|bold|black|heavy)\b/i.exec(family);
  if (!m) return null;
  const k = m[1].toLowerCase().replace(/\s/g, '');
  return ({ thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, book: 400, regular: 400, medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900 } as Record<string, number>)[k] ?? null;
}

function generic(family: string): string {
  if (/mono|courier|consol|code/i.test(family)) return 'monospace';
  if (/serif|georgia|garamond|times|minion|caslon|baskerville|cambria|palatino|lora|merriweather|playfair|bitter/i.test(family) && !/sans/i.test(family)) return 'serif';
  return 'sans-serif';
}

// The CSS font-family value for `family`, quoted with single quotes so it
// can sit inside a style="" attribute.
export function fontStack(family: string): string {
  // Theme font references follow the course's heading or body font (the
  // variables themeFontVars sets on the stage and the player).
  if (family === 'theme:heading') return 'var(--theme-heading, var(--theme-body, var(--content, sans-serif)))';
  if (family === 'theme:body') return 'var(--theme-body, var(--content, sans-serif))';
  const f = family.trim().replace(/'/g, '');
  if (!f) return 'sans-serif';
  const names = [f];
  // A weight family ("Gotham Book") may be installed as the base family
  // ("Gotham") and the other way round.
  const base = f.replace(/\s+(thin|hairline|extra ?light|ultra ?light|light|book|regular|medium|semi ?bold|demi ?bold|extra ?bold|ultra ?bold|bold|black|heavy)$/i, '');
  if (base !== f) names.push(base);
  else if (substituteFont(f)) names.push(`${f} Book`);
  const sub = substituteFont(f);
  if (sub) names.push(sub);
  return [...names.map((n) => `'${n}'`), generic(f)].join(', ');
}

// Line height of Storyline's "Single" spacing, as a multiple of the font
// size. Storyline sets lines by the font's own ascent + descent, so it
// varies by family: Gotham measures about 1.05 in published output, Open
// Sans about 1.36. Unknown families get a typical 1.17.
const SINGLE: [RegExp, number][] = [
  // Google fonts, from each font file's own ascent and descent.
  [/^space mono/i, 1.48], [/^oswald/i, 1.48], [/^poppins/i, 1.4], [/^source serif/i, 1.37], [/^nunito/i, 1.36],
  [/^patrick hand/i, 1.35], [/^playfair/i, 1.33], [/^lora/i, 1.28], [/^merriweather/i, 1.26], [/^montserrat/i, 1.22],
  [/^(fredoka|inter)\b/i, 1.21], [/^(bebas|lato)/i, 1.2], [/^(roboto|raleway|work sans)$/i, 1.17], [/^comic neue/i, 1.15],
  [/^archivo/i, 1.09], [/^bangers/i, 1.06], [/^josefin sans/i, 1],
  [/gotham|montserrat|proxima|avenir|futura|century gothic/i, 1.05],
  [/open sans|noto sans|segoe/i, 1.36],
  [/arial|helvetica|liberation sans|roboto|inter|calibri|aptos/i, 1.15],
  [/georgia|times|lora|merriweather|garamond|cambria/i, 1.14],
  [/verdana|tahoma/i, 1.21]
];
export function singleLineHeight(family: string | null | undefined): number {
  if (!family) return 1.17;
  for (const [re, v] of SINGLE) if (re.test(family)) return v;
  return 1.17;
}

// CSS variables that carry the course's theme fonts to every text block
// with no font of its own (see .text-block in styles.css). Loads them too.
export function themeFontVars(fonts: { heading?: string; body?: string } | undefined, doc: Document | null = typeof document === 'undefined' ? null : document): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, family] of [['--theme-body', fonts?.body], ['--theme-heading', fonts?.heading]] as const) {
    if (!family) continue;
    if (doc) ensureFont(family, doc);
    out[key] = fontStack(family);
  }
  return out;
}
