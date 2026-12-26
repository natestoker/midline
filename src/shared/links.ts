// Web and email addresses behind a link in text. An address with no scheme
// ("www.example.com", "me@example.com") gets the one it means. Anything that
// is not a page or an email (javascript:, file: ...) is no link: null.
export function linkAddress(raw: string | null | undefined): string | null {
  // Browsers ignore control characters and spaces around a scheme.
  // eslint-disable-next-line no-control-regex
  const s = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s) return null;
  if (/^(https?:\/\/|mailto:)[^\s]/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) || /^[#/\\.]/.test(s)) return null;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(s)) return `mailto:${s}`;
  return /^[^\s/]+\.[^\s/.]{2,}([/?#:]|$)/.test(s) ? `https://${s}` : null;
}

// A link can also lead to a slide of the course: "#slide:next",
// "#slide:previous", or "#slide:" and the slide's id.
export type SlideLink = 'next' | 'previous' | { slideId: string };
export const SLIDE_LINK = '#slide:';
export function slideLink(raw: string | null | undefined): SlideLink | null {
  const s = (raw ?? '').trim();
  if (!s.startsWith(SLIDE_LINK)) return null;
  const to = s.slice(SLIDE_LINK.length);
  return !to ? null : to === 'next' || to === 'previous' ? to : { slideId: to };
}

// The slide links in the words of a block and of the blocks inside it.
export function slideLinksIn(value: unknown): SlideLink[] {
  if (typeof value === 'string') return value.includes(SLIDE_LINK) ? [...value.matchAll(/<a\b[^>]*?\bhref="(#slide:[^"]*)"/g)].flatMap((m) => slideLink(m[1]) ?? []) : [];
  if (Array.isArray(value)) return value.flatMap(slideLinksIn);
  if (!value || typeof value !== 'object') return [];
  // Links kept beside plain text (a marker's label) name the slide in `to`.
  const to = 'words' in value && 'to' in value && typeof value.to === 'string' ? slideLink(value.to) : null;
  return [...(to ? [to] : []), ...Object.values(value).flatMap(slideLinksIn)];
}

// Links on some words of plain text, which holds no HTML of its own.
type OnWords = { words: string; to: string; nth?: number };
export interface TextPart { text: string; to?: string }
const LETTER = /[\p{L}\p{N}_]/u;

// Where a link's words are in the text, or -1.
export function wordsAt(text: string, link: { words: string; nth?: number }): number {
  const { words, nth } = link;
  if (!words.trim()) return -1;
  const places: number[] = [];
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at + words.length)) places.push(at);
  if (nth !== undefined) return places[nth] ?? -1;
  const whole = places.find((at) => !(LETTER.test(words[0]) && LETTER.test(text[at - 1] ?? '')) && !(LETTER.test(words[words.length - 1]) && LETTER.test(text[at + words.length] ?? '')));
  return whole ?? places[0] ?? -1;
}

// A label's title and text cut into plain and linked parts. The two are
// searched as one text, the title first. Links that overlap one before them
// in the text are left out.
export function linkedParts(title: string, body: string, links: OnWords[] | undefined): { title: TextPart[]; body: TextPart[] } {
  const cut = (text: string, from: number): TextPart[] => {
    const out: TextPart[] = [];
    let done = 0;
    for (const p of placed) {
      const at = p.at - from;
      if (at < done || at + p.words.length > text.length) continue;
      if (at > done) out.push({ text: text.slice(done, at) });
      out.push({ text: p.words, to: p.to });
      done = at + p.words.length;
    }
    if (done < text.length) out.push({ text: text.slice(done) });
    return out;
  };
  const all = labelText(title, body);
  const placed = (links ?? []).map((l) => ({ words: l.words, to: slideLink(l.to) ? l.to.trim() : linkAddress(l.to), at: wordsAt(all, l) }))
    .filter((l): l is { words: string; to: string; at: number } => l.at >= 0 && !!l.to)
    .sort((a, b) => a.at - b.at);
  return { title: cut(title, 0), body: cut(body, title.length + 1) };
}
export const labelText = (title: string, body: string): string => `${title}\n${body}`;

// Links the author wrote in text, made safe to follow from a course: a page
// opens beside the course instead of replacing it (which would end the
// learner's session), and an address that is not a page or an email does
// nothing. A link to a slide is left for the player to follow.
export function openLinksOutside(root: HTMLElement): void {
  root.querySelectorAll('a[href]').forEach((a) => {
    if (slideLink(a.getAttribute('href'))) { a.removeAttribute('target'); return; }
    const to = linkAddress(a.getAttribute('href'));
    if (!to) { a.removeAttribute('href'); return; }
    a.setAttribute('href', to);
    if (/^mailto:/i.test(to)) return;
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
}
