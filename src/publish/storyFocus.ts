// A slide's custom focus order in a .story file. Storyline keeps it in the
// slide's <propBag>, after <trans>, one entry for each object:
//   <prop><key>TabOrderShape_<slide id><object id></key><val int="0" /></prop>
// The ids are the base 62 part ids without their R, and the numbers count from
// 0. (From a slide ordered in Storyline 360, December 2026.) A slide made from
// a template can carry entries of the slide it was copied from; those name
// another slide, so they are passed over and left alone.
import { Edits, attrOf, kidOf, readSpans, textOf, type Span } from './xmlSpans';

type PartId = (g: string) => string;
const KEY = 'TabOrderShape_';
const idOf = (g: string | null | undefined, partId: PartId): string => (g && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(g) ? partId(g).slice(1) : '');

// Object id -> its place, for the slide's own entries.
export function readTabOrder(slide: Element, partId: PartId): Map<string, number> {
  const own = KEY + idOf(slide.getAttribute('g'), partId);
  const out = new Map<string, number>();
  const bag = Array.from(slide.children).find((c) => c.localName === 'propBag');
  for (const p of Array.from(bag?.children ?? [])) {
    const key = Array.from(p.children).find((c) => c.localName === 'key')?.textContent?.trim() ?? '';
    const at = Number(Array.from(p.children).find((c) => c.localName === 'val')?.getAttribute('int'));
    if (key.startsWith(own) && key.length > own.length && Number.isFinite(at)) out.set(key.slice(own.length), at);
  }
  return out;
}

// Things in a slide's list of objects that nobody can move to.
const NOT_A_STOP = /(Path|Intr)$|^(sound|aisound)$/;
const slideOf = (xml: string): Span => readSpans(xml).kids.find((k) => !k.name.startsWith('?'))!;

// Writes the order into a slide: the objects of `order` (their g's) that are on
// it, then the others as they are stacked. No order takes the entries out.
export function writeTabOrder(xml: string, order: string[] | undefined, partId: PartId): string | null {
  const sld = slideOf(xml);
  const own = KEY + idOf(attrOf(xml, sld, 'g'), partId);
  const bag = kidOf(sld, 'propBag');
  const rest = (bag?.kids ?? []).map((p) => textOf(xml, p)).filter((p) => !p.includes(`<key>${own}`));
  let mine: string[] = [];
  if (order) {
    const here = [...new Set((kidOf(sld, 'shapeLst')?.kids ?? []).filter((s) => !NOT_A_STOP.test(s.name)).map((s) => attrOf(xml, s, 'g') ?? ''))].filter(Boolean);
    const named = [...new Set(order)].filter((g) => here.includes(g));
    mine = [...named, ...here.filter((g) => !named.includes(g))].map((g, i) => `<prop><key>${own}${idOf(g, partId)}</key><val int="${i}" /></prop>`);
  }
  const all = [...rest, ...mine].join('');
  const e = new Edits(xml);
  if (bag) e.replace(bag, all ? `<propBag>${all}</propBag>` : '<propBag />');
  else if (all) {
    const after = kidOf(sld, 'trans');
    if (!after) return null;
    e.insert(after.end, `<propBag>${all}</propBag>`);
  } else return xml;
  return e.apply();
}

// The g's of a slide this version wrote, in its focus order.
export function tabOrderOf(xml: string, partId: PartId): string[] {
  const sld = slideOf(xml);
  const own = KEY + idOf(attrOf(xml, sld, 'g'), partId);
  const at = new Map((kidOf(sld, 'propBag')?.kids ?? []).map((p) => {
    const m = /<key>([^<]*)<\/key><val int="(\d+)"/.exec(textOf(xml, p));
    return [m?.[1] ?? '', Number(m?.[2])];
  }));
  return (kidOf(sld, 'shapeLst')?.kids ?? []).map((s) => attrOf(xml, s, 'g') ?? '')
    .filter((g) => at.has(own + idOf(g, partId)))
    .sort((a, b) => at.get(own + idOf(a, partId))! - at.get(own + idOf(b, partId))!);
}
