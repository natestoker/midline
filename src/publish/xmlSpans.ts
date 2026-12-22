// A small reader for Storyline's XML that remembers where every element sits
// in the text. storyMerge.ts uses it to change one element of a slide and
// leave every other character as Storyline wrote it, which a parse and
// re-serialize through the DOM would not.
export interface Span {
  name: string;
  start: number;    // of "<"
  openEnd: number;  // just after the open tag's ">"
  closeStart: number; // of "</name>" (= openEnd for <name />)
  end: number;      // just after the element
  kids: Span[];
}

export function readSpans(xml: string): Span {
  const root: Span = { name: '', start: 0, openEnd: 0, closeStart: xml.length, end: xml.length, kids: [] };
  const stack: Span[] = [root];
  let i = xml.indexOf('<');
  while (i >= 0) {
    if (xml.startsWith('<!--', i)) i = endOf(xml, '-->', i);
    else if (xml.startsWith('<![CDATA[', i)) i = endOf(xml, ']]>', i);
    else if (xml[i + 1] === '?') i = endOf(xml, '?>', i);
    else if (xml[i + 1] === '/') {
      const el = stack.pop();
      const end = endOf(xml, '>', i);
      if (!el || !stack.length || xml.slice(i + 2, end - 1).trim() !== el.name) throw new Error('The XML in the Storyline file is not well formed.');
      el.closeStart = i;
      el.end = end;
      i = end;
    } else {
      let j = i + 1;
      while (j < xml.length && !/[\s/>]/.test(xml[j])) j++;
      const name = xml.slice(i + 1, j);
      // The tag ends at the first ">" outside a quoted value.
      for (; j < xml.length && xml[j] !== '>'; j++) {
        if (xml[j] === '"' || xml[j] === "'") { j = xml.indexOf(xml[j], j + 1); if (j < 0) throw new Error('The XML in the Storyline file is not well formed.'); }
      }
      const el: Span = { name, start: i, openEnd: j + 1, closeStart: j + 1, end: j + 1, kids: [] };
      stack[stack.length - 1].kids.push(el);
      if (xml[j - 1] !== '/') stack.push(el);
      i = j + 1;
    }
    i = xml.indexOf('<', i);
  }
  if (stack.length !== 1) throw new Error('The XML in the Storyline file is not well formed.');
  return root;
}
function endOf(xml: string, mark: string, from: number): number {
  const at = xml.indexOf(mark, from);
  if (at < 0) throw new Error('The XML in the Storyline file is not well formed.');
  return at + mark.length;
}

export const textOf = (xml: string, s: Span): string => xml.slice(s.start, s.end);
export const innerOf = (xml: string, s: Span): string => xml.slice(s.openEnd, s.closeStart);
export const kidOf = (s: Span | undefined, name: string): Span | undefined => s?.kids.find((k) => k.name === name);
export function walkSpans(s: Span, fn: (s: Span) => void): void {
  for (const k of s.kids) { fn(k); walkSpans(k, fn); }
}

const attrAt = (name: string) => new RegExp(`(\\s${name}=")([^"]*)"`);
// The raw (still escaped) value of an attribute on the element's open tag.
export function attrOf(xml: string, s: Span, name: string): string | undefined {
  return attrAt(name).exec(xml.slice(s.start, s.openEnd))?.[2];
}
// An open tag with one attribute set (added at the end when it has none).
export function withAttr(tag: string, name: string, value: string): string {
  const re = attrAt(name);
  if (re.test(tag)) return tag.replace(re, (_m, pre: string) => `${pre}${value}"`);
  return tag.replace(/\s*(\/?)>$/, (_m, slash: string) => ` ${name}="${value}"${slash ? ' /' : ''}>`);
}

// Replacements over one text, applied together. They must not overlap.
export class Edits {
  private list: { start: number; end: number; text: string }[] = [];
  constructor(private xml: string) {}
  replace(s: Span, text: string): void { this.list.push({ start: s.start, end: s.end, text }); }
  inner(s: Span, text: string): void {
    // <a /> has no inside: open it up.
    if (s.closeStart === s.openEnd && s.end === s.openEnd) {
      const open = this.xml.slice(s.start, s.openEnd).replace(/\s*\/>$/, '>');
      this.replace(s, text ? `${open}${text}</${s.name}>` : this.xml.slice(s.start, s.openEnd));
    } else this.list.push({ start: s.openEnd, end: s.closeStart, text });
  }
  attrs(s: Span, values: Record<string, string>): void {
    let tag = this.xml.slice(s.start, s.openEnd);
    for (const [k, v] of Object.entries(values)) tag = withAttr(tag, k, v);
    this.list.push({ start: s.start, end: s.openEnd, text: tag });
  }
  insert(at: number, text: string): void { this.list.push({ start: at, end: at, text }); }
  get size(): number { return this.list.length; }
  apply(): string {
    let out = '';
    let at = 0;
    const sorted = this.list.map((e, i) => ({ ...e, i })).sort((a, b) => a.start - b.start || a.end - b.end || a.i - b.i);
    for (const e of sorted) {
      if (e.start < at) throw new Error('overlapping edits');
      out += this.xml.slice(at, e.start) + e.text;
      at = e.end;
    }
    return out + this.xml.slice(at);
  }
}
