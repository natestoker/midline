// Bullet characters from symbol fonts. Storyline (like PowerPoint) stores a
// bullet as a character plus the font it is drawn in; in Wingdings "w" is a
// small diamond. Midline shows the Unicode look-alike and maps it back on
// save so Storyline draws the original glyph.
const WINGDINGS: Record<string, string> = {
  l: '\u25CF', n: '\u25A0', o: '\u25A1', q: '\u2751', u: '\u25C6', v: '\u2756', w: '\u2B25',
  '\u00A7': '\u25AA', '\u00D8': '\u27A2', '\u00FC': '\u2714', '\u00E0': '\u2794', '\u00E8': '\u2794', '\u009F': '\u2022'
};
const SYMBOL: Record<string, string> = { '\u00B7': '\u2022', '\u00A8': '\u2666' };

// The Unicode character a Storyline bullet shows, or null for the plain dot.
export function bulletFromStory(char: string | null | undefined, font: string | null | undefined): string | null {
  if (!char) return null;
  const f = (font ?? '').toLowerCase();
  const c = f.startsWith('wingdings') ? WINGDINGS[char] ?? null : f === 'symbol' ? SYMBOL[char] ?? null : char;
  return !c || c === '\u2022' ? null : c;
}

// The Storyline character and font for a bullet Midline shows.
export function bulletToStory(shown: string | null | undefined): { char: string; font: string } {
  if (!shown || shown === '\u2022') return { char: '\u2022', font: 'Arial' };
  const wd = Object.entries(WINGDINGS).find(([, u]) => u === shown);
  return wd ? { char: wd[0], font: 'Wingdings' } : { char: shown, font: 'Arial' };
}

// CSS for a <ul> that draws `shown` as its bullet, and the reverse.
export const bulletCss = (shown: string) => `list-style-type: '${shown}\u2002';`;
export function bulletFromCss(listStyleType: string | null | undefined): string | null {
  const m = /^["']([^"'])/.exec((listStyleType ?? '').trim());
  return m ? m[1] : null;
}
