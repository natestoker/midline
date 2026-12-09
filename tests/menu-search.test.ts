// Course menu search: slides are found by title, on-slide text and notes.
import { slideMatches, slideSearchIndex } from '../src/runtime/menuSearch';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const text = (id: string, html: string) => ({ id, type: 'text', x: 0, y: 0, w: 1, h: 1, props: { html } });
const project: any = {
  id: 'p', title: 't', variables: [],
  slides: [
    { id: 'a', name: 'Welcome', notes: 'Say hello to the team', width: 1, height: 1, triggers: [], layers: [{ id: 'la', name: 'b', visibleByDefault: true, blocks: [text('t1', '<p>Phishing &amp; <b>spam</b> basics</p>')] }] },
    { id: 'b', name: 'Passwords', width: 1, height: 1, triggers: [], layers: [{ id: 'lb', name: 'b', visibleByDefault: true, blocks: [text('t2', '<p>Use a long passphrase</p>')] }] }
  ]
};
const idx = slideSearchIndex(project);
const find = (q: string) => project.slides.filter((s: any) => slideMatches(idx, s.id, q)).map((s: any) => s.id);

eq('by title', find('passwords'), ['b']);
eq('by text inside rich text, entities decoded', find('phishing & spam'), ['a']);
eq('by notes', find('team'), ['a']);
eq('every word has to match', find('long welcome'), []);
eq('case does not matter', find('PASSPHRASE'), ['b']);
eq('an empty query shows everything', find('  '), ['a', 'b']);
eq('tags are not searchable text', find('<b>'), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
