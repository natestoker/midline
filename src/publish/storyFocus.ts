// A slide's custom focus order in a .story file. Storyline keeps it in the
// slide's <propBag>, after <trans>, one entry for each object:
//   <prop><key>TabOrderShape_<slide id><object id></key><val int="0" /></prop>
// The ids are the base 62 part ids without their R, and the numbers count from
// 0. (From a slide ordered in Storyline 360, December 2026.) A slide made from
// a template can carry entries of the slide it was copied from; those name
// another slide, so they are passed over and left alone.
// An object on a layer has the layer's id first, in the same count:
//   TabOrderShape_<layer id><slide id><object id>
// (from entries Storyline left in six real courses).
import { Edits, attrOf, kidOf, readSpans, textOf, type Span } from './xmlSpans';

type PartId = (g: string) => string;
const KEY = 'TabOrderShape_';
const idOf = (g: string | null | undefined, partId: PartId): string => (g && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(g) ? partId(g).slice(1) : '');

// Object id -> its place, for the slide's own entries (and its layers').
export function readTabOrder(slide: Element, partId: PartId, layers = true): Map<string, number> {
  const kid = (e: Element | undefined, name: string) => Array.from(e?.children ?? []).find((c) => c.localName === name);
  const own = idOf(slide.getAttribute('g'), partId);
  const starts = [KEY + own, ...(layers ? Array.from(kid(slide, 'sldLayerLst')?.children ?? []).map((l) => KEY + idOf(l.getAttribute('g'), partId) + own) : [])];
  const out = new Map<string, number>();
  for (const p of Array.from(kid(slide, 'propBag')?.children ?? [])) {
    const key = kid(p, 'key')?.textContent?.trim() ?? '';
    const at = Number(kid(p, 'val')?.getAttribute('int'));
    const start = starts.find((s) => key.startsWith(s) && key.length > s.length);
    if (start && Number.isFinite(at)) out.set(key.slice(start.length), at);
  }
  return out;
}

// Things in a slide's list of objects that nobody can move to.
const NOT_A_STOP = /(Path|Intr)$|^(sound|aisound)$/;
const slideOf = (xml: string): Span => readSpans(xml).kids.find((k) => !k.name.startsWith('?'))!;

// The slide's own list of objects, then each layer's, with how their keys start.
function listsOf(xml: string, sld: Span, partId: PartId): { start: string; gs: string[] }[] {
  const own = idOf(attrOf(xml, sld, 'g'), partId);
  const gs = (o: Span) => [...new Set((kidOf(o, 'shapeLst')?.kids ?? []).filter((s) => !NOT_A_STOP.test(s.name)).map((s) => attrOf(xml, s, 'g') ?? ''))].filter(Boolean);
  return [
    { start: KEY + own, gs: gs(sld) },
    ...(kidOf(sld, 'sldLayerLst')?.kids ?? []).map((l) => ({ start: KEY + idOf(attrOf(xml, l, 'g'), partId) + own, gs: gs(l) }))
  ];
}

// Writes the order into a slide: the objects of `order` (their g's) that are on
// it, then the others as they are stacked. A layer with no object in `order`
// keeps the entries it has. No order takes the entries out.
export function writeTabOrder(xml: string, order: string[] | undefined, partId: PartId): string | null {
  const sld = slideOf(xml);
  const own = idOf(attrOf(xml, sld, 'g'), partId);
  const lists = listsOf(xml, sld, partId);
  const written = lists.filter((l, i) => i === 0 || !order || order.some((g) => l.gs.includes(g)));
  const left = lists.filter((l) => !written.includes(l));
  const bag = kidOf(sld, 'propBag');
  const rest = (bag?.kids ?? []).map((p) => textOf(xml, p)).filter((p) => {
    const key = /<key>([^<]*)</.exec(p)?.[1] ?? '';
    // Its own entries, and those of a layer that is gone.
    return !key.startsWith(KEY) || !key.includes(own, KEY.length) || left.some((l) => key.startsWith(l.start));
  });
  const mine: string[] = [];
  if (order) for (const { start, gs } of written) {
    const named = [...new Set(order)].filter((g) => gs.includes(g));
    for (const g of [...named, ...gs.filter((x) => !named.includes(x))]) mine.push(`<prop><key>${start}${idOf(g, partId)}</key><val int="${mine.length}" /></prop>`);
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

// The g's of a slide this version wrote, in its focus order, layer by layer.
export function tabOrderOf(xml: string, partId: PartId): string[] {
  const sld = slideOf(xml);
  const at = new Map((kidOf(sld, 'propBag')?.kids ?? []).map((p) => {
    const m = /<key>([^<]*)<\/key><val int="(\d+)"/.exec(textOf(xml, p));
    return [m?.[1] ?? '', Number(m?.[2])];
  }));
  return listsOf(xml, sld, partId).flatMap(({ start, gs }) => {
    const place = (g: string) => at.get(start + idOf(g, partId));
    return gs.filter((g) => place(g) !== undefined).sort((a, b) => place(a)! - place(b)!);
  });
}
