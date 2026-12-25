import { tabOrderOf, writeTabOrder } from '../src/publish/storyFocus';
import { partId } from '../src/publish/storyExport';

// A slide's focus order in a .story file: written, changed and taken out.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const g = (n: number) => `0000000${n}-1111-2222-3333-444444444444`;
const [SLD, A, B, C, PATH, OTHER] = [1, 2, 3, 4, 5, 6].map(g);
const slide = (bag: string) => `<?xml version="1.0" encoding="utf-8"?><sld g="${SLD}" name="One"><shapeLst><rect g="${A}" /><linePath g="${PATH}" shapeG="${A}" /><button g="${B}"><stateLst><rect g="${OTHER}" /></stateLst></button><rect g="${C}" /></shapeLst><trigLst /><trans type="none" />${bag}<note /></sld>`;
const key = (s: string, o: string) => `TabOrderShape_${partId(s).slice(1)}${partId(o).slice(1)}`;
const prop = (s: string, o: string, at: number) => `<prop><key>${key(s, o)}</key><val int="${at}" /></prop>`;

const none = slide('');
const made = writeTabOrder(none, [C, A, B], partId)!;
eq('the entries go after the transition, counted from 0', made, slide(`<propBag>${prop(SLD, C, 0)}${prop(SLD, A, 1)}${prop(SLD, B, 2)}</propBag>`));
eq('and read back in that order', tabOrderOf(made, partId), [C, A, B]);
eq('objects left out of the list come last, as they are stacked', tabOrderOf(writeTabOrder(none, [B], partId)!, partId), [B, A, C]);
eq('an object that is not on the slide is passed over', tabOrderOf(writeTabOrder(none, [OTHER, C, C], partId)!, partId), [C, A, B]);
eq('a new order replaces the old one', writeTabOrder(made, [A, B, C], partId), slide(`<propBag>${prop(SLD, A, 0)}${prop(SLD, B, 1)}${prop(SLD, C, 2)}</propBag>`));
eq('no order takes the entries out', writeTabOrder(made, undefined, partId), slide('<propBag />'));
eq('a slide with none stays as it was', writeTabOrder(none, undefined, partId), none);

// A slide made from a template can carry the template's entries, and other properties.
const foreign = `<prop><key>Something</key><val int="4" /></prop>${prop(OTHER, A, 0)}`;
const mixed = slide(`<propBag>${foreign}</propBag>`);
eq('entries of another slide are not this one\'s order', tabOrderOf(mixed, partId), []);
eq('and stay when an order is added', writeTabOrder(mixed, [B, A, C], partId), slide(`<propBag>${foreign}${prop(SLD, B, 0)}${prop(SLD, A, 1)}${prop(SLD, C, 2)}</propBag>`));
eq('and when it is taken out again', writeTabOrder(writeTabOrder(mixed, [B, A, C], partId)!, undefined, partId), mixed);
eq('with no transition to follow, nothing is written', writeTabOrder(none.replace('<trans type="none" />', ''), [A], partId), null);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
