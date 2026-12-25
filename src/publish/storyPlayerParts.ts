// The player's logo and glossary in a .story file (story/playerProps.xml),
// both ways. Form taken from a file saved by Storyline 360 (3.132).
//
// The logo is kept in four places: <logo> with the asset's guid and a copy of
// the picture itself, the logo_enabled option with the picture's size, the
// alternative text, and the media lists of story.xml and theme.xml (which the
// callers fill, as for any other asset).
//
// The glossary's terms stay in the file when its tab is off, so the tab and
// the terms are read apart.
import type { GlossaryTerm } from '../schema/types';
import { unxa } from './storyPlayer';
import { Edits, attrOf, innerOf, kidOf, readSpans, textOf, walkSpans, withAttr, type Span } from './xmlSpans';

const ZERO = '00000000-0000-0000-0000-000000000000';
// A line break in an attribute has to be a code, or XML reads it as a space.
const xa = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r\n?|\n/g, '&#xA;').replace(/\t/g, '&#x9;');

const playerOf = (xml: string): Span | undefined => readSpans(xml).kids.find((s) => s.name === 'player');
function optionOf(xml: string, root: Span | undefined, name: string): Span | undefined {
  let found: Span | undefined;
  const controls = kidOf(root, 'control_options');
  if (controls) walkSpans(controls, (s) => { if (!found && (s.name === 'option' || s.name === 'listitem') && attrOf(xml, s, 'name') === name) found = s; });
  return found;
}

export interface StoryLogo {
  assetG: string;
  data: string;  // the copy of the picture inside the player settings, base64
  alt?: string;  // only when the author wrote one: Storyline fills in the file name
}
export function readLogo(xml: string): StoryLogo | null {
  const root = playerOf(xml);
  const logo = kidOf(root, 'logo');
  const on = optionOf(xml, root, 'logo_enabled');
  const assetG = (logo && attrOf(xml, logo, 'assetguid')) ?? ZERO;
  const asset = kidOf(logo, 'asset');
  const data = asset ? innerOf(xml, asset).trim() : '';
  if (!on || attrOf(xml, on, 'value') !== 'true' || (assetG === ZERO && !data)) return null;
  const alts = kidOf(root, 'logoAltTextOptions');
  const alt = alts && attrOf(xml, alts, 'enabled') !== 'false' ? unxa(attrOf(xml, alts, 'altText') ?? '').trim() : '';
  const stock = alts ? unxa(attrOf(xml, alts, 'defaultAltText') ?? '').trim() : '';
  return { assetG, data, ...(alt && alt !== stock ? { alt } : {}) };
}

export interface NewLogo { g: string; name: string; bytes: Uint8Array; w: number; h: number }
// null takes the logo out. The answer is null when the file has no place for one.
export function writeLogo(xml: string, logo: NewLogo | null, alt?: string): string | null {
  const root = playerOf(xml);
  const el = kidOf(root, 'logo');
  const on = optionOf(xml, root, 'logo_enabled');
  if (!el || !on) return null;
  const e = new Edits(xml);
  e.replace(el, logo
    ? `<logo assetguid="${logo.g}" AssetName="${xa(logo.name)}" imageSourceType="mediaLibrary"><asset>${base64(logo.bytes)}</asset></logo>`
    : `<logo assetguid="${ZERO}" AssetName="" imageSourceType="" />`);
  e.attrs(on, { value: logo ? 'true' : 'false' });
  for (const name of ['logo_url', 'html5_logo_url']) {
    const o = optionOf(xml, root, name);
    if (!o) continue;
    if (name === 'html5_logo_url') {
      const tag = xml.slice(o.start, o.openEnd);
      const next = logo ? withAttr(tag, 'value', `story_content\\${xa(logo.name)}`) : tag.replace(/\svalue="[^"]*"/, '');
      if (next !== tag) e.replace({ ...o, end: o.openEnd }, next);
    }
    const props = kidOf(o, 'properties');
    // A file that never had a logo leaves the size out.
    if (props && !props.kids.length && logo) {
      e.replace(props, `<properties><property name="width" value="${logo.w}" /><property name="height" value="${logo.h}" /></properties>`);
    }
    for (const p of props?.kids ?? []) {
      const side = attrOf(xml, p, 'name');
      if (side === 'width' || side === 'height') e.attrs(p, { value: String(logo ? (side === 'width' ? logo.w : logo.h) : 0) });
    }
  }
  const alts = kidOf(root, 'logoAltTextOptions');
  if (alts) e.attrs(alts, { altText: xa(logo ? alt?.trim() || logo.name : ''), defaultAltText: xa(logo?.name ?? '') });
  return e.apply();
}
// Only the words that describe the logo. Null when the file has no place for them.
export function writeLogoAlt(xml: string, alt: string | undefined): string | null {
  const alts = kidOf(playerOf(xml), 'logoAltTextOptions');
  if (!alts) return null;
  const e = new Edits(xml);
  e.attrs(alts, { altText: alt?.trim() ? xa(alt.trim()) : attrOf(xml, alts, 'defaultAltText') ?? '', enabled: 'true' });
  return e.apply();
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const TERM_ID = 'gls_';
export function readGlossary(xml: string): { terms: GlossaryTerm[]; shown: boolean } {
  const root = playerOf(xml);
  const tab = optionOf(xml, root, 'glossary');
  const terms = (kidOf(kidOf(root, 'glossary'), 'terms')?.kids ?? []).filter((t) => t.name === 'term').map((t, i) => ({
    id: `${TERM_ID}${attrOf(xml, t, 'TranslationGuid') ?? i}`,
    term: unxa(attrOf(xml, t, 'name') ?? ''),
    definition: unxa(attrOf(xml, t, 'definition') ?? '')
  }));
  return { terms, shown: !!tab && attrOf(xml, tab, 'value') === 'true' };
}

// A term that was in the file keeps its guid and any translations it has.
export function writeGlossary(xml: string, terms: GlossaryTerm[], shown: boolean, guid: () => string): string | null {
  const root = playerOf(xml);
  const box = kidOf(root, 'glossary');
  const tab = optionOf(xml, root, 'glossary');
  if (!box || !tab) return null;
  const old = new Map((kidOf(box, 'terms')?.kids ?? []).map((t, i) => [`${TERM_ID}${attrOf(xml, t, 'TranslationGuid') ?? i}`, t]));
  const list = terms.filter((t) => t.term.trim()).map((t) => {
    const was = old.get(t.id);
    if (was) {
      const text = textOf(xml, was);
      const open = xml.slice(was.start, was.openEnd);
      const same = unxa(attrOf(xml, was, 'name') ?? '') === t.term && unxa(attrOf(xml, was, 'definition') ?? '') === t.definition;
      return same ? text : withAttr(withAttr(open, 'name', xa(t.term)), 'definition', xa(t.definition)) + text.slice(open.length);
    }
    const g = guid();
    return `<term name="${xa(t.term)}" definition="${xa(t.definition)}" TranslationGuid="${g}"><localizedTerm /><localizedDefinition /><TranslationGuid>${g}</TranslationGuid></term>`;
  }).join('');
  const e = new Edits(xml);
  e.inner(box, list ? `<terms>${list}</terms>` : '<terms />');
  if (attrOf(xml, tab, 'value') !== String(shown)) e.attrs(tab, { value: String(shown) });
  return e.apply();
}
