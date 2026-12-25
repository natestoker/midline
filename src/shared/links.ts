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
  return value && typeof value === 'object' ? Object.values(value).flatMap(slideLinksIn) : [];
}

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
