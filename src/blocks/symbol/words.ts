// A copy's own words for a text object, edited as plain text: one line per
// paragraph. The new words take the look of the symbol's paragraphs (the
// first run's font, color and weight), so a copy can say something else
// without being restyled.

const BLOCK = 'p,div,li,h1,h2,h3,h4,h5,h6';

// Parsed in an inert document, so nothing in the author's HTML loads or runs.
function parse(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html').body;
}

function paragraphs(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(BLOCK)].filter((el) => !el.querySelector(BLOCK));
}

export function htmlToPlain(html: string): string {
  const root = parse(html);
  root.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  const ps = paragraphs(root);
  if (!ps.length) return root.textContent ?? '';
  return ps.map((p) => p.textContent ?? '').join('\n');
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function plainIntoHtml(template: string, plain: string): string {
  const root = parse(template);
  const ps = paragraphs(root);
  const lines = plain.split(/\r?\n/);
  if (!ps.length) return lines.map(escape).join('<br>');
  return lines.map((line, i) => {
    const p = ps[Math.min(i, ps.length - 1)].cloneNode(true) as HTMLElement;
    p.querySelectorAll('br').forEach((br) => br.remove());
    const walker = p.ownerDocument.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
    if (texts.length) {
      texts[0].data = line;
      texts.slice(1).forEach((t) => t.remove());
    } else {
      p.textContent = line;
    }
    return p.outerHTML;
  }).join('');
}
